-- fix: login_resultado_acesso fecha os itens 'enviado' da execução com pendência do acesso (não só a última execução do acesso).

begin;

CREATE OR REPLACE FUNCTION public.tua_d10(p_op text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  d date;
  v_id bigint;
  j jsonb;
  v_service boolean := coalesce(auth.jwt()->>'role', '') = 'service_role';
  v_exec bigint;
  v_exec_row tua_private.d10_execucoes%rowtype;
  v_ref date;
  v_mapa date;
  v_item bigint;
  v_acesso_id uuid;
  v_acesso tua_private.portal_acessos%rowtype;
  v_resultado text;
  v_status text;
  v_motivo text;
  v_detalhe text;
  v_worker text;
  v_script text;
  v_inicio timestamptz;
  v_tentativa bigint;
  v_qtd integer;
  v_total integer := 0;
  v_pedido uuid;
  v_acessos uuid[] := '{}';
  v_limite integer;
  v_pend integer; v_logado integer; v_falha integer; v_concluido integer; v_enviado integer; v_sem integer; v_geral integer;
  v_linha record;
  v_tent_em timestamptz;
  v_evento timestamptz;
  v_duracao integer;
  v_ac_total integer; v_ac_logados integer; v_ac_pend integer; v_ac_recusados integer;
  v_ac_impedidos integer; v_ac_dados integer; v_ac_nao integer; v_ultimo_teste timestamptz;
begin
  if p_args is null then p_args := '{}'::jsonb; end if;
  if jsonb_typeof(p_args) is distinct from 'object' then
    raise sqlstate 'PT422' using message = 'Parâmetros inválidos';
  end if;

  -- Ops do worker externo (Galt): só com a chave de serviço.
  if p_op in ('login_casos', 'login_resultado_acesso') then
    if not v_service then
      raise sqlstate 'PT403' using message = 'Operação do worker exige service_role';
    end if;

    if p_op = 'login_casos' then
      v_exec := nullif(p_args->>'execucao_id', '')::bigint;
      if v_exec is null then
        select max(execucao_id) into v_exec from tua_private.d10_login_itens where status = 'enviado';
      end if;
      if v_exec is null then return '[]'::jsonb; end if;
      v_limite := least(greatest(coalesce((p_args->>'limite')::integer, 50), 1), 200);
      return coalesce((
        select jsonb_agg(jsonb_build_object(
            'acessoId', x.acesso_id, 'urlId', x.url_id, 'cliente', x.cliente, 'url', x.url,
            'codigoEmpresa', x.codigo_empresa, 'usuario', x.usuario, 'senha', x.senha,
            'itemIds', x.item_ids, 'contratoIds', x.contrato_ids) order by x.ordem)
          from (
            select i.acesso_id, a.url_id, a.cliente, a.url, a.codigo_empresa, a.usuario, a.senha,
                   min(i.id) as ordem,
                   jsonb_agg(i.id order by i.id) as item_ids,
                   jsonb_agg(i.contrato_id order by i.id) as contrato_ids
              from tua_private.d10_login_itens i
              join tua_private.portal_acessos a on a.id = i.acesso_id
             where i.execucao_id = v_exec and i.status = 'enviado' and i.acesso_id is not null
             group by i.acesso_id, a.url_id, a.cliente, a.url, a.codigo_empresa, a.usuario, a.senha
             order by min(i.id)
             limit v_limite
          ) x), '[]'::jsonb);
    end if;

    -- login_resultado_acesso: aplica o resultado no portal_acessos e fecha os itens 'enviado' do acesso.
    v_acesso_id := nullif(p_args->>'acesso_id', '')::uuid;
    v_resultado := coalesce(p_args->>'resultado', '');
    if v_acesso_id is null then
      raise sqlstate 'PT422' using message = 'acesso_id obrigatório';
    end if;
    if v_resultado not in ('logado', 'recusado', 'impedido', 'inconclusivo', 'dados_pendentes', 'erro') then
      raise sqlstate 'PT422' using message = 'Resultado inválido';
    end if;
    v_detalhe := left(coalesce(p_args->>'detalhe', ''), 500);
    v_worker := nullif(left(coalesce(p_args->>'worker', ''), 80), '');
    v_script := nullif(left(coalesce(p_args->>'versao_script', ''), 40), '');
    v_inicio := coalesce(nullif(p_args->>'iniciado_em', '')::timestamptz, now());

    perform public.tua_worker_resultado(v_acesso_id, v_resultado, v_detalhe, v_inicio, v_worker, v_script, null);
    select max(t.id) into v_tentativa from tua_private.portal_tentativas t where t.acesso_id = v_acesso_id;

    -- Fecha primeiro os itens 'enviado' da execução mais recente que ainda os tem (pode não ser a última execução do acesso).
    v_exec := (select max(i.execucao_id) from tua_private.d10_login_itens i where i.acesso_id = v_acesso_id and i.status = 'enviado');
    if v_exec is null then
      v_exec := (select max(i.execucao_id) from tua_private.d10_login_itens i where i.acesso_id = v_acesso_id);
    end if;
    if v_exec is null then
      return jsonb_build_object('acessoId', v_acesso_id, 'resultado', v_resultado, 'itensFechados', 0);
    end if;

    if v_resultado = 'logado' then
      v_status := 'logado';
      v_motivo := nullif(v_detalhe, '');
    else
      v_status := 'falha';
      v_motivo := case v_resultado
        when 'recusado' then 'Credencial desatualizada — usuário/senha recusados pelo portal'
        when 'impedido' then 'Portal bloqueou (captcha/robô)'
        when 'inconclusivo' then 'Não deu para confirmar'
        when 'dados_pendentes' then 'Portal pediu dado pendente'
        else 'Erro técnico na tentativa' end;
    end if;

    update tua_private.d10_login_itens
       set status = v_status, motivo = v_motivo, tentativa_id = v_tentativa, atualizado_em = now()
     where execucao_id = v_exec and acesso_id = v_acesso_id and status = 'enviado';
    get diagnostics v_qtd = row_count;

    if v_qtd > 0 then
      insert into tua_private.d10_login_eventos(item_id, etapa, detalhe, ator)
        select i.id, 'tentativa',
               left(concat_ws(' · ', 'Tentativa do worker', v_worker, v_script,
                 'em ' || to_char(v_inicio at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')), 500),
               coalesce(v_worker, 'galt')
          from tua_private.d10_login_itens i where i.tentativa_id = v_tentativa;
      insert into tua_private.d10_login_eventos(item_id, etapa, detalhe, ator)
        select i.id, 'resultado',
               left(v_resultado || coalesce(': ' || nullif(v_detalhe, ''), '')
                 || case when v_status = 'falha' then ' — ' || coalesce(v_motivo, '') else '' end, 500),
               coalesce(v_worker, 'galt')
          from tua_private.d10_login_itens i where i.tentativa_id = v_tentativa;
    end if;

    return jsonb_build_object('acessoId', v_acesso_id, 'resultado', v_resultado, 'status', v_status,
      'motivo', v_motivo, 'tentativaId', v_tentativa, 'execucaoId', v_exec, 'itensFechados', v_qtd);
  end if;

  -- Ops da plataforma: owner/admin (ou a chave de serviço, para a Edge function disparar os logins).
  if not v_service then
    if actor is null or coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'false' then
      raise sqlstate 'PT401' using message = 'Sessão obrigatória';
    end if;
    if not tua_private.portal_gestor(actor) then
      raise sqlstate 'PT403' using message = 'Sem permissão para os D-10';
    end if;
  end if;

  if p_op = 'iniciar' then
    select id into v_id from tua_private.d10_execucoes
     where status in ('pendente', 'rodando') and iniciado_em > now() - interval '4 minutes'
     order by id desc limit 1;
    if v_id is not null then
      return jsonb_build_object('execucaoId', v_id, 'reaproveitada', true);
    end if;
    v_id := public.tua_worker_d10_nova('app', coalesce((p_args->>'dias')::integer, 10), actor);
    return jsonb_build_object('execucaoId', v_id, 'reaproveitada', false);
  end if;

  if p_op = 'execucao' then
    select to_jsonb(e) into j from tua_private.d10_execucoes e where e.id = (p_args->>'id')::bigint;
    if j is null then raise sqlstate 'PT404' using message = 'Execução não encontrada'; end if;
    return jsonb_build_object('execucao', j, 'logs', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'em', l.em, 'nivel', l.nivel, 'mensagem', l.mensagem) order by l.id)
        from tua_private.d10_logs l where l.execucao_id = (p_args->>'id')::bigint), '[]'::jsonb));
  end if;

  if p_op = 'execucoes' then
    return coalesce((select jsonb_agg(to_jsonb(e) order by e.id desc) from (
      select * from tua_private.d10_execucoes order by id desc limit 10) e), '[]'::jsonb);
  end if;

  -- login_iniciar: monta os itens de login da execução (idempotente) e enfileira um pedido ao Galt.
  if p_op = 'login_iniciar' then
    v_exec := nullif(p_args->>'execucao_id', '')::bigint;
    if v_exec is null then
      raise sqlstate 'PT422' using message = 'execucao_id obrigatório';
    end if;
    select * into v_exec_row from tua_private.d10_execucoes e where e.id = v_exec;
    if v_exec_row.id is null then
      raise sqlstate 'PT404' using message = 'Execução não encontrada';
    end if;

    select count(*) into v_geral from tua_private.d10_login_itens i where i.execucao_id = v_exec;
    if v_geral > 0 then
      return jsonb_build_object('execucaoId', v_exec, 'reaproveitado', true, 'itens', v_geral,
        'porStatus', coalesce((select jsonb_object_agg(s.status, s.n) from (
          select i.status, count(*) n from tua_private.d10_login_itens i where i.execucao_id = v_exec group by i.status) s), '{}'::jsonb),
        'acessosUnicos', (select count(distinct i.acesso_id) from tua_private.d10_login_itens i
          where i.execucao_id = v_exec and i.status = 'enviado' and i.acesso_id is not null),
        'acessosVinculados', (select count(distinct i.acesso_id) from tua_private.d10_login_itens i
          where i.execucao_id = v_exec and i.acesso_id is not null));
    end if;

    v_ref := coalesce(
      (select c.data_ref from tua_private.d10_contratos c where c.data_ref = v_exec_row.data_ref limit 1),
      (select max(c.data_ref) from tua_private.d10_contratos c where c.data_ref <= v_exec_row.data_ref));
    if v_ref is null then
      raise sqlstate 'PT422' using message = 'Sem snapshot do D-10 para esta execução';
    end if;

    -- O vínculo contrato -> credencial não depende do dia: se o snapshot ainda não tem mapa próprio,
    -- vale o último mapa de d10_acessos até a data do snapshot.
    v_mapa := coalesce(
      (select m.data_ref from tua_private.d10_acessos m where m.data_ref = v_ref limit 1),
      (select max(m.data_ref) from tua_private.d10_acessos m where m.data_ref <= v_ref));

    for v_linha in
      select distinct on (c.contrato_id) c.contrato_id, m.acesso_id
        from tua_private.d10_contratos c
        left join tua_private.d10_acessos m on m.data_ref = v_mapa and m.contrato_id = c.contrato_id
       where c.data_ref = v_ref
       order by c.contrato_id, c.due_date
    loop
      insert into tua_private.d10_login_itens(execucao_id, data_ref, contrato_id, acesso_id)
        values (v_exec, v_ref, v_linha.contrato_id, v_linha.acesso_id) returning id into v_item;
      insert into tua_private.d10_login_eventos(item_id, etapa, detalhe, ator)
        values (v_item, 'elegivel', 'Contrato no snapshot D-10 de ' || to_char(v_ref, 'DD/MM/YYYY'), 'plataforma');

      if v_linha.acesso_id is null then
        update tua_private.d10_login_itens
           set status = 'sem_credencial', motivo = 'Sem credencial vinculada', atualizado_em = now()
         where id = v_item;
      else
        select * into v_acesso from tua_private.portal_acessos a where a.id = v_linha.acesso_id;
        if v_acesso.id is null then
          update tua_private.d10_login_itens
             set status = 'sem_credencial', motivo = 'Credencial vinculada não encontrada', atualizado_em = now()
           where id = v_item;
        else
          insert into tua_private.d10_login_eventos(item_id, etapa, detalhe, ator)
            values (v_item, 'credencial_vinculada',
              left(concat_ws(' · ', coalesce((select u.nome from tua_private.portal_urls u where u.id = v_acesso.url_id), 'Portal'),
                nullif(v_acesso.usuario, '')), 300), 'plataforma');
          if v_acesso.situacao_login = 'logado' and v_acesso.testado_em is not null
             and v_acesso.testado_em > now() - interval '7 days' then
            update tua_private.d10_login_itens
               set status = 'logado',
                   motivo = 'Login confirmado em ' || to_char(v_acesso.testado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'),
                   atualizado_em = now()
             where id = v_item;
            insert into tua_private.d10_login_eventos(item_id, etapa, detalhe, ator)
              values (v_item, 'reaproveitado', 'Login confirmado nos últimos 7 dias — novo login dispensado', 'plataforma');
          else
            update tua_private.d10_login_itens set status = 'enviado', atualizado_em = now() where id = v_item;
            update tua_private.portal_acessos set teste_pedido_em = now() where id = v_acesso.id;
            if not (v_acesso.id = any(v_acessos)) then v_acessos := v_acessos || v_acesso.id; end if;
            insert into tua_private.d10_login_eventos(item_id, etapa, detalhe, ator)
              values (v_item, 'enviado', 'Login pedido ao Galt', 'plataforma');
          end if;
        end if;
      end if;
      v_total := v_total + 1;
    end loop;

    -- Um pedido aberto por contrato (índice tua_galt_aberto): se já existe um d10_logins aberto,
    -- ele passa a apontar para a execução nova e mantém a união dos acessos pendentes.
    if cardinality(v_acessos) > 0 then
      select p.id, p.contexto into v_pedido, j
        from public.tua_galt_pedidos p
       where p.contrato = 'd10_logins' and p.resultado is null
       order by p.criado desc
       limit 1
       for update;
      if v_pedido is null then
        insert into public.tua_galt_pedidos(contrato, contexto)
          values ('d10_logins', jsonb_build_object('execucao_id', v_exec, 'acesso_ids', to_jsonb(v_acessos)))
          returning id into v_pedido;
      else
        update public.tua_galt_pedidos
           set contexto = jsonb_build_object('execucao_id', v_exec, 'acesso_ids', coalesce((
                 select jsonb_agg(distinct x.value)
                   from jsonb_array_elements(coalesce(j->'acesso_ids', '[]'::jsonb) || to_jsonb(v_acessos)) x),
                 '[]'::jsonb))
         where id = v_pedido;
      end if;
    end if;

    return jsonb_build_object('execucaoId', v_exec, 'dataRef', v_ref, 'mapaRef', v_mapa, 'reaproveitado', false, 'itens', v_total,
      'porStatus', coalesce((select jsonb_object_agg(s.status, s.n) from (
        select i.status, count(*) n from tua_private.d10_login_itens i where i.execucao_id = v_exec group by i.status) s), '{}'::jsonb),
      'acessosUnicos', (select count(distinct i.acesso_id) from tua_private.d10_login_itens i
        where i.execucao_id = v_exec and i.status = 'enviado' and i.acesso_id is not null),
      'acessosVinculados', (select count(distinct i.acesso_id) from tua_private.d10_login_itens i
        where i.execucao_id = v_exec and i.acesso_id is not null),
      'pedidoId', v_pedido);
  end if;

  -- login_itens: cartões do kanban + linha do tempo e totais por coluna.
  if p_op = 'login_itens' then
    v_exec := nullif(p_args->>'execucao_id', '')::bigint;
    if v_exec is null then
      select max(i.execucao_id) into v_exec from tua_private.d10_login_itens i;
    else
      if not exists (select 1 from tua_private.d10_execucoes e where e.id = v_exec) then
        raise sqlstate 'PT404' using message = 'Execução não encontrada';
      end if;
    end if;
    if v_exec is null then
      return jsonb_build_object('execucaoId', null, 'status', null, 'dataRef', null, 'itens', '[]'::jsonb,
        'totais', jsonb_build_object('pendente', 0, 'logado', 0, 'falha', 0, 'concluido', 0,
          'enviado', 0, 'semCredencial', 0, 'total', 0));
    end if;

    select count(*) filter (where i.status in ('pendente', 'enviado', 'sem_credencial')),
           count(*) filter (where i.status = 'logado'),
           count(*) filter (where i.status = 'falha'),
           count(*) filter (where i.
status = 'concluido'),
           count(*) filter (where i.status = 'enviado'),
           count(*) filter (where i.status = 'sem_credencial'),
           count(*)
      into v_pend, v_logado, v_falha, v_concluido, v_enviado, v_sem, v_geral
      from tua_private.d10_login_itens i where i.execucao_id = v_exec;

    return jsonb_build_object(
      'execucaoId', v_exec,
      'status', (select e.status from tua_private.d10_execucoes e where e.id = v_exec),
      'dataRef', (select i.data_ref from tua_private.d10_login_itens i where i.execucao_id = v_exec limit 1),
      'itens', coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', i.id, 'contratoId', i.contrato_id, 'acessoId', i.acesso_id, 'status', i.status,
            'motivo', i.motivo, 'tentativaId', i.tentativa_id, 'criadoEm', i.criado_em, 'atualizadoEm', i.atualizado_em,
            'cliente', coalesce(c.cliente, ''), 'operadora', coalesce(c.operadora, ''), 'produto', coalesce(c.produto, ''),
            'policyNumber', coalesce(c.policy_number, ''), 'dueDate', c.due_date,
            'diasRestantes', c.due_date - (now() at time zone 'America/Sao_Paulo')::date,
            'portal', u.nome, 'usuario', a.usuario,
            'eventos', coalesce((select jsonb_agg(jsonb_build_object('id', ev.id, 'em', ev.em, 'etapa', ev.etapa,
              'detalhe', ev.detalhe, 'ator', ev.ator) order by ev.id)
              from tua_private.d10_login_eventos ev where ev.item_id = i.id), '[]'::jsonb)
          ) order by c.due_date nulls last, c.cliente, i.contrato_id)
          from tua_private.d10_login_itens i
          left join lateral (
            select c2.cliente, c2.operadora, c2.produto, c2.policy_number, c2.due_date
              from tua_private.d10_contratos c2
             where c2.data_ref = i.data_ref and c2.contrato_id = i.contrato_id
             order by c2.due_date limit 1) c on true
          left join tua_private.portal_acessos a on a.id = i.acesso_id
          left join tua_private.portal_urls u on u.id = a.url_id
         where i.execucao_id = v_exec), '[]'::jsonb),
      'totais', jsonb_build_object('pendente', v_pend, 'logado', v_logado, 'falha', v_falha,
        'concluido', v_concluido, 'enviado', v_enviado, 'semCredencial', v_sem, 'total', v_geral));
  end if;

  select data_ref into d from tua_private.d10_rodadas order by data_ref desc limit 1;

  -- Busca global (V3): contratos do D-10 e credenciais dos portais (sem senha), até 20 resultados.
  if p_op = 'busca' then
    declare
      v_q text := lower(btrim(coalesce(p_args->>'q', '')));
      v_lim integer := least(greatest(coalesce((p_args->>'limite')::integer, 10), 1), 20);
      v_contratos jsonb;
      v_credenciais jsonb;
    begin
      if length(v_q) < 2 then
        return jsonb_build_object('q', '', 'total', 0, 'itens', '[]'::jsonb);
      end if;

      select coalesce(jsonb_agg(x order by (x->>'titulo')), '[]'::jsonb) into v_contratos from (
        select jsonb_build_object(
          'tipo', 'contrato',
          'id', c.contrato_id::text,
          'titulo', c.cliente,
          'subtitulo', concat_ws(' · ', nullif(btrim(coalesce(c.operadora, '')), ''),
            nullif(btrim(coalesce(c.produto, '')), ''), nullif(btrim(coalesce(c.policy_number, '')), ''),
            case when c.due_date is not null then 'vence ' || to_char(c.due_date, 'DD/MM') end),
          'tela', 'd10',
          'termo', coalesce(nullif(btrim(coalesce(c.policy_number, '')), ''), c.cliente),
          'rota', '/plataforma?secao=d10') as x
        from tua_private.d10_contratos c
        where c.data_ref = d
          and (strpos(lower(coalesce(c.cliente, '')), v_q) > 0
            or strpos(lower(coalesce(c.operadora, '')), v_q) > 0
            or strpos(lower(coalesce(c.produto, '')), v_q) > 0
            or strpos(lower(coalesce(c.policy_number, '')), v_q) > 0
            or strpos(lower(coalesce(c.subestipulante, '')), v_q) > 0)
        limit v_lim
      ) z;

      select coalesce(jsonb_agg(x order by (x->>'titulo')), '[]'::jsonb) into v_credenciais from (
        select jsonb_build_object(
          'tipo', 'credencial',
          'id', a.id::text,
          'titulo', a.cliente,
          'subtitulo', concat_ws(' · ', nullif(btrim(coalesce(a.usuario, '')), ''), nullif(btrim(coalesce(u.nome, '')), ''),
            case a.situacao_login when 'logado' then 'login confirmado' when 'recusado' then 'login recusado'
              when 'impedido' then 'login impedido' when 'dados_pendentes' then 'dados pendentes'
              when 'inconclusivo' then 'inconclusivo' when 'erro' then 'erro no teste' else 'não testado' end),
          'situacao', a.situacao_login,
          'tela', 'portais',
          'termo', a.cliente,
          'rota', '/plataforma?secao=portais') as x
        from tua_private.portal_acessos a
        left join tua_private.portal_urls u on u.id = a.url_id
        where a.ativo
          and (strpos(lower(coalesce(a.cliente, '')), v_q) > 0
            or strpos(lower(coalesce(a.usuario, '')), v_q) > 0
            or strpos(lower(coalesce(a.codigo_empresa, '')), v_q) > 0
            or strpos(lower(coalesce(u.nome, '')), v_q) > 0
            or strpos(lower(coalesce(a.url, '')), v_q) > 0)
        limit v_lim
      ) z;

      return jsonb_build_object('q', v_q,
        'total', jsonb_array_length(v_contratos) + jsonb_array_length(v_credenciais),
        'itens', v_contratos || v_credenciais);
    end;
  end if;
  if p_op = 'resumo' then
    return coalesce((select to_jsonb(r) from tua_private.d10_rodadas r where r.data_ref = d), 'null'::jsonb);
  end if;
  if p_op = 'listar' then
    return coalesce((select jsonb_agg(jsonb_build_object('contratoId', c.contrato_id, 'cliente', c.cliente,
        'subestipulante', c.subestipulante, 'operadora', c.operadora, 'produto', c.produto,
        'policyNumber', c.policy_number, 'dueDate', c.due_date, 'diasRestantes', c.dias_restantes,
        'emitePendente', c.emite_pendente, 'competencia', c.competencia,
        'acessoId', a.id, 'loginSituacao', a.situacao_login, 'loginDetalhe', a.detalhe_login,
        'loginUsuario', a.usuario, 'loginPortal', u.nome) order by c.due_date, c.cliente)
      from tua_private.d10_contratos c
      left join tua_private.d10_acessos m on m.data_ref = c.data_ref and m.contrato_id = c.contrato_id
      left join tua_private.portal_acessos a on a.id = m.acesso_id
      left join tua_private.portal_urls u on u.id = a.url_id
      where c.data_ref = d), '[]'::jsonb);
  end if;
  -- hoje: resumo do cockpit (última execução com itens, última tentativa de login e acessos aos portais).
  if p_op = 'hoje' then
    select max(i.execucao_id) into v_exec from tua_private.d10_login_itens i;

    if v_exec is not null then
      select count(*) filter (where i.status = 'pendente'),
             count(*) filter (where i.status = 'logado'),
             count(*) filter (where i.status = 'falha'),
             count(*) filter (where i.status = 'concluido'),
             count(*) filter (where i.status = 'enviado'),
             count(*) filter (where i.status = 'sem_credencial'),
             count(*)
        into v_pend, v_logado, v_falha, v_concluido, v_enviado, v_sem, v_geral
        from tua_private.d10_login_itens i where i.execucao_id = v_exec;

      select * into v_exec_row from tua_private.d10_execucoes e where e.id = v_exec;
    end if;

    v_duracao := null;
    if v_exec_row.id is not null and v_exec_row.concluido_em is not null then
      v_duracao := greatest(0, round(extract(epoch from (v_exec_row.concluido_em - v_exec_row.iniciado_em))))::integer;
    end if;

    select max(ev.em) into v_tent_em from tua_private.d10_login_eventos ev where ev.etapa = 'tentativa';
    select max(ev.em) into v_evento from tua_private.d10_login_eventos ev where ev.etapa in ('tentativa', 'resultado');
    select greatest(v_evento, (select max(t.concluido_em) from tua_private.portal_tentativas t)) into v_evento;

    select count(*),
           count(*) filter (where a.situacao_login = 'logado'),
           count(*) filter (where a.situacao_login in ('recusado', 'impedido', 'inconclusivo', 'dados_pendentes', 'erro')),
           count(*) filter (where a.situacao_login = 'recusado'),
           count(*) filter (where a.situacao_login = 'impedido'),
           count(*) filter (where a.situacao_login = 'dados_pendentes'),
           count(*) filter (where a.situacao_login = 'nao_testado'),
           max(a.testado_em)
      into v_ac_total, v_ac_logados, v_ac_pend, v_ac_recusados, v_ac_impedidos, v_ac_dados, v_ac_nao, v_ultimo_teste
      from tua_private.portal_acessos a where a.ativo;

    return jsonb_build_object(
      'execucao', case when v_exec_row.id is null then null else jsonb_build_object(
        'id', v_exec_row.id,
        'status', v_exec_row.status,
        'dataRef', v_exec_row.data_ref,
        'iniciadoEm', v_exec_row.iniciado_em,
        'concluidoEm', v_exec_row.concluido_em,
        'duracaoSegundos', v_duracao,
        'total', v_exec_row.total,
        'itens', v_geral,
        'porStatus', jsonb_build_object('pendente', v_pend, 'enviado', v_enviado, 'logado', v_logado,
          'falha', v_falha, 'semCredencial', v_sem, 'concluido', v_concluido)
      ) end,
      'ultimaTentativaEm', v_tent_em,
      'ultimoEventoEm', v_evento,
      'acessos', jsonb_build_object(
        'total', v_ac_total, 'logados', v_ac_logados, 'pendentes', v_ac_pend,
        'recusados', v_ac_recusados, 'impedidos', v_ac_impedidos, 'dadosPendentes', v_ac_dados,
        'naoTestados', v_ac_nao, 'ultimoTesteEm', v_ultimo_teste),
      'geradoEm', now());
  end if;

  -- login_reenviar: devolve um item em falha para 'enviado' e reenfileira a credencial no pedido aberto do Galt.
  if p_op = 'login_reenviar' then
    v_item := nullif(p_args->>'item_id', '')::bigint;
    if v_item is null then
      raise sqlstate 'PT422' using message = 'item_id obrigatório';
    end if;

    select i.id as item_id, i.execucao_id, i.acesso_id, i.status
      into v_linha
      from tua_private.d10_login_itens i
     where i.id = v_item
     for update;
    if not found then
      raise sqlstate 'PT404' using message = 'Item não encontrado';
    end if;
    if v_linha.status <> 'falha' then
      raise sqlstate 'PT409' using message = 'O item mudou. Recarregue o kanban.';
    end if;
    if v_linha.acesso_id is null then
      raise sqlstate 'PT422' using message = 'Item sem credencial vinculada';
    end if;

    v_exec := v_linha.execucao_id;
    v_acesso_id := v_linha.acesso_id;

    update tua_private.d10_login_itens
       set status = 'enviado', motivo = null, atualizado_em = now()
     where id = v_item;
    insert into tua_private.d10_login_eventos(item_id, etapa, detalhe, ator)
      values (v_item, 'enviado', 'Reenvio do login pedido após corrigir a credencial', 'plataforma');
    update tua_private.portal_acessos set teste_pedido_em = now() where id = v_acesso_id;

    select p.id, p.contexto into v_pedido, j
      from public.tua_galt_pedidos p
     where p.contrato = 'd10_logins' and p.resultado is null
     order by p.criado desc
     limit 1
     for update;
    if v_pedido is null then
      insert into public.tua_galt_pedidos(contrato, contexto)
        values ('d10_logins', jsonb_build_object('execucao_id', v_exec, 'acesso_ids', jsonb_build_array(v_acesso_id)))
        returning id into v_pedido;
    else
      update public.tua_galt_pedidos
         set contexto = jsonb_build_object('execucao_id', v_exec,
               'acesso_ids', coalesce((
                 select jsonb_agg(distinct x.value)
                   from jsonb_array_elements(coalesce(j->'acesso_ids', '[]'::jsonb) || jsonb_build_array(v_acesso_id)) x),
                 '[]'::jsonb))
       where id = v_pedido;
    end if;

    return jsonb_build_object('itemId', v_item, 'execucaoId', v_exec, 'status', 'enviado', 'pedidoId', v_pedido);
  end if;

  raise sqlstate 'PT422' using message = 'Operação desconhecida';
end;
$function$;

revoke all on function public.tua_d10(text, jsonb) from public, anon, authenticated;
grant execute on function public.tua_d10(text, jsonb) to authenticated;
grant execute on function public.tua_d10(text, jsonb) to service_role;

commit;
