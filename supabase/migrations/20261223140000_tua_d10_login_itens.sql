-- D-10 x logins: um item por contrato da execução (kanban) com linha do tempo, e as ops de login na tua_d10.
-- O worker externo (Galt) lê os casos e devolve o resultado pelas ops login_casos / login_resultado_acesso,
-- que exigem a chave de serviço (JWT service_role).
begin;

create table tua_private.d10_login_itens (
  id bigserial primary key,
  execucao_id bigint not null references tua_private.d10_execucoes(id) on delete cascade,
  data_ref date,
  contrato_id bigint not null,
  acesso_id uuid,
  status text not null default 'pendente'
    check (status in ('pendente', 'enviado', 'logado', 'falha', 'sem_credencial', 'concluido')),
  motivo text,
  tentativa_id bigint,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (execucao_id, contrato_id)
);
create index d10_login_itens_execucao on tua_private.d10_login_itens(execucao_id, status);
create index d10_login_itens_acesso on tua_private.d10_login_itens(acesso_id);

create table tua_private.d10_login_eventos (
  id bigserial primary key,
  item_id bigint not null references tua_private.d10_login_itens(id) on delete cascade,
  em timestamptz not null default now(),
  etapa text not null
    check (etapa in ('elegivel', 'credencial_vinculada', 'reaproveitado', 'enviado', 'tentativa', 'resultado')),
  detalhe text,
  ator text
);
create index d10_login_eventos_item on tua_private.d10_login_eventos(item_id, id);

alter table tua_private.d10_login_itens enable row level security;
alter table tua_private.d10_login_eventos enable row level security;
revoke all on tua_private.d10_login_itens, tua_private.d10_login_eventos from public, anon, authenticated;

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
  r record;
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

    v_exec := (select max(i.execucao_id) from tua_private.d10_login_itens i where i.acesso_id = v_acesso_id);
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

    for r in
      select distinct on (c.contrato_id) c.contrato_id, m.acesso_id
        from tua_private.d10_contratos c
        left join tua_private.d10_acessos m on m.data_ref = c.data_ref and m.contrato_id = c.contrato_id
       where c.data_ref = v_ref
       order by c.contrato_id, c.due_date
    loop
      insert into tua_private.d10_login_itens(execucao_id, data_ref, contrato_id, acesso_id)
        values (v_exec, v_ref, r.contrato_id, r.acesso_id) returning id into v_item;
      insert into tua_private.d10_login_eventos(item_id, etapa, detalhe, ator)
        values (v_item, 'elegivel', 'Contrato no snapshot D-10 de ' || to_char(v_ref, 'DD/MM/YYYY'), 'plataforma');

      if r.acesso_id is null then
        update tua_private.d10_login_itens
           set status = 'sem_credencial', motivo = 'Sem credencial vinculada', atualizado_em = now()
         where id = v_item;
      else
        select * into v_acesso from tua_private.portal_acessos a where a.id = r.acesso_id;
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

    if cardinality(v_acessos) > 0 and not exists (
      select 1 from public.tua_galt_pedidos p
       where p.contrato = 'd10_logins' and p.concluido is null
         and (p.contexto->>'execucao_id')::bigint = v_exec
    ) then
      insert into public.tua_galt_pedidos(contrato, contexto)
        values ('d10_logins', jsonb_build_object('execucao_id', v_exec, 'acesso_ids', to_jsonb(v_acessos)))
        returning id into v_pedido;
    end if;

    return jsonb_build_object('execucaoId', v_exec, 'dataRef', v_ref, 'reaproveitado', false, 'itens', v_total,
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
  raise sqlstate 'PT422' using message = 'Operação desconhecida';
end;
$function$;

revoke all on function public.tua_d10(text, jsonb) from public, anon, authenticated;
grant execute on function public.tua_d10(text, jsonb) to authenticated;
grant execute on function public.tua_d10(text, jsonb) to service_role;

commit;
