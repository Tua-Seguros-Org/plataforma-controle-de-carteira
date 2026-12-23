-- Inspector de acessos (V2): op acessos.obter (um acesso por id) e edição da credencial libera novo teste.
begin;
CREATE OR REPLACE FUNCTION public.tua_acessos(p_op text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  registro tua_private.portal_acessos%rowtype;
  alterados text[] := '{}';
  novo jsonb;
  v_cliente text; v_url text; v_codigo text; v_usuario text; v_senha text;
  busca text;
  v_qtd integer;
begin
  if actor is null or coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'false' then
    raise sqlstate 'PT401' using message = 'Sessão obrigatória';
  end if;
  if not tua_private.portal_gestor(actor) then
    raise sqlstate 'PT403' using message = 'Sem permissão para acessos aos portais';
  end if;
  if jsonb_typeof(p_args) is distinct from 'object' then
    raise sqlstate 'PT422' using message = 'Parâmetros inválidos';
  end if;

  if p_op = 'urls.listar' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'id', u.id, 'nome', u.nome, 'operadora', u.operadora, 'url', u.url,
      'situacaoScript', u.situacao_script, 'observacao', u.observacao,
      'acessos', (select count(*) from tua_private.portal_acessos a where a.url_id = u.id and a.ativo),
      'logados', (select count(*) from tua_private.portal_acessos a where a.url_id = u.id and a.ativo and a.situacao_login = 'logado'))
      order by length(u.id), u.id) from tua_private.portal_urls u), '[]'::jsonb);
  end if;

  if p_op = 'acessos.listar' then
    busca := lower(coalesce(tua_private.portal_texto(p_args, 'busca', 200), ''));
    return coalesce((select jsonb_agg(tua_private.portal_item(a) order by a.cliente, a.origem_linha nulls last, a.id)
      from tua_private.portal_acessos a
      where (busca = '' or lower(a.cliente) like '%' || busca || '%' or lower(a.codigo_empresa) like '%' || busca || '%'
             or lower(a.usuario) like '%' || busca || '%')
        and (p_args->>'urlId' is null or a.url_id = p_args->>'urlId' or (p_args->>'urlId' = 'sem_url' and a.url_id is null))
        and (p_args->>'situacao' is null or a.situacao_login = p_args->>'situacao')
        and (coalesce((p_args->>'incluirInativos')::boolean, false) or a.ativo)), '[]'::jsonb);
  end if;

  if p_op = 'acessos.historico' then
    return coalesce((select jsonb_agg(jsonb_build_object('em', h.em, 'origem', h.origem, 'acao', h.acao,
        'campos', h.campos, 'detalhe', h.detalhe, 'ator', h.ator) order by h.id desc)
      from (select * from tua_private.portal_acessos_historico
            where acesso_id = (p_args->>'id')::uuid order by id desc limit 50) h), '[]'::jsonb);
  end if;

  if p_op = 'acessos.obter' then
    if nullif(p_args->>'id', '') is null then
      raise sqlstate 'PT422' using message = 'id obrigatório';
    end if;
    select * into registro from tua_private.portal_acessos a where a.id = (p_args->>'id')::uuid;
    if not found then raise sqlstate 'PT404' using message = 'Acesso inexistente'; end if;
    return tua_private.portal_item(registro);
  end if;

  if p_op = 'acessos.salvar' then
    v_cliente := tua_private.portal_texto(p_args, 'cliente', 300);
    v_url := tua_private.portal_texto(p_args, 'url', 2048);
    v_codigo := tua_private.portal_texto(p_args, 'codigoEmpresa', 200);
    v_usuario := tua_private.portal_texto(p_args, 'usuario', 300);
    v_senha := tua_private.portal_texto(p_args, 'senha', 300);
    if p_args ? 'id' then
      select * into registro from tua_private.portal_acessos where id = (p_args->>'id')::uuid for update;
      if not found then raise sqlstate 'PT404' using message = 'Acesso inexistente'; end if;
      if registro.versao <> coalesce((p_args->>'versao')::integer, -1) then
        raise sqlstate 'PT409' using message = 'O acesso mudou. Recarregue antes de salvar.';
      end if;
      if v_cliente is not null and v_cliente <> registro.cliente then alterados := alterados || 'cliente'::text; registro.cliente := v_cliente; end if;
      if v_url is not null and v_url <> registro.url then alterados := alterados || 'url'::text; registro.url := v_url; end if;
      if v_codigo is not null and v_codigo <> registro.codigo_empresa then alterados := alterados || 'codigo_empresa'::text; registro.codigo_empresa := v_codigo; end if;
      if v_usuario is not null and v_usuario <> registro.usuario then alterados := alterados || 'usuario'::text; registro.usuario := v_usuario; end if;
      if v_senha is not null and v_senha <> registro.senha then alterados := alterados || 'senha'::text; registro.senha := v_senha; end if;
      if p_args ? 'ativo' and (p_args->>'ativo')::boolean <> registro.ativo then alterados := alterados || 'ativo'::text; registro.ativo := (p_args->>'ativo')::boolean; end if;
      if cardinality(alterados) = 0 then return tua_private.portal_item(registro); end if;
      update tua_private.portal_acessos set
        cliente = registro.cliente, url = registro.url, url_id = tua_private.portal_resolver_url(registro.url),
        codigo_empresa = registro.codigo_empresa, usuario = registro.usuario, senha = registro.senha, ativo = registro.ativo,
        situacao_login = case when alterados && array['url', 'codigo_empresa', 'usuario', 'senha'] then 'nao_testado' else situacao_login end,
        detalhe_login = case when alterados && array['url', 'codigo_empresa', 'usuario', 'senha'] then '' else detalhe_login end,
        teste_pedido_em = case when alterados && array['url', 'codigo_empresa', 'usuario', 'senha'] then null else teste_pedido_em end,
        versao = versao + 1, atualizado_em = now(), atualizado_por = actor
      where id = registro.id returning * into registro;
      insert into tua_private.portal_acessos_historico(acesso_id, ator, origem, acao, campos)
        values (registro.id, actor, 'plataforma', 'editar', alterados);
    else
      insert into tua_private.portal_acessos(cliente, url, url_id, codigo_empresa, usuario, senha, atualizado_por)
        values (coalesce(v_cliente, ''), coalesce(v_url, ''), tua_private.portal_resolver_url(v_url),
                coalesce(v_codigo, ''), coalesce(v_usuario, ''), coalesce(v_senha, ''), actor)
        returning * into registro;
      insert into tua_private.portal_acessos_historico(acesso_id, ator, origem, acao, campos)
        values (registro.id, actor, 'plataforma', 'criar', array['cliente', 'url', 'codigo_empresa', 'usuario', 'senha']);
    end if;
    return tua_private.portal_item(registro);
  end if;

  if p_op = 'acessos.testar' then
    select * into registro from tua_private.portal_acessos where id = (p_args->>'id')::uuid for update;
    if not found then raise sqlstate 'PT404' using message = 'Acesso inexistente'; end if;
    if registro.teste_pedido_em is not null and registro.teste_pedido_em > now() - interval '10 minutes' then
      raise sqlstate 'PT429' using message = 'Já existe um teste pedido para este acesso.';
    end if;
    update tua_private.portal_acessos set teste_pedido_em = now() where id = registro.id returning * into registro;
    insert into tua_private.portal_acessos_historico(acesso_id, ator, origem, acao)
      values (registro.id, actor, 'plataforma', 'pedir_teste');
    return tua_private.portal_item(registro);
  end if;

  if p_op = 'eventos' then
    return coalesce((
      select jsonb_agg(x order by x->>'em' desc) from (
        select jsonb_build_object(
          'em', h.em, 'origem', h.origem, 'acao', h.acao, 'campos', h.campos, 'detalhe', h.detalhe,
          'ator', (select au.email from auth.users au where au.id = h.ator),
          'cliente', a.cliente, 'usuario', a.usuario, 'urlId', a.url_id, 'portal', u.nome,
          'situacao', a.situacao_login) x
        from tua_private.portal_acessos_historico h
        join tua_private.portal_acessos a on a.id = h.acesso_id
        left join tua_private.portal_urls u on u.id = a.url_id
        where (p_args->>'tipo' is null
            or (p_args->>'tipo' = 'login' and h.acao = 'resultado_login')
            or (p_args->>'tipo' = 'edicao' and h.acao in ('editar', 'criar', 'pedir_teste'))
            or (p_args->>'tipo' = 'sistema' and h.acao = 'importar'))
          and (coalesce(p_args->>'busca', '') = '' or a.cliente ilike '%' || (p_args->>'busca') || '%'
               or a.usuario ilike '%' || (p_args->>'busca') || '%' or coalesce(u.nome, '') ilike '%' || (p_args->>'busca') || '%')
        order by h.id desc
        limit least(greatest(coalesce((p_args->>'limite')::integer, 200), 1), 500)
      ) z), '[]'::jsonb);
  end if;

  if p_op = 'acessos.enviar_galt' then
    update tua_private.portal_acessos
       set teste_pedido_em = now()
     where ativo and situacao_login <> 'logado'
       and (teste_pedido_em is null or teste_pedido_em < now() - interval '10 minutes');
    get diagnostics v_qtd = row_count;
    insert into public.tua_galt_pedidos(contrato, contexto)
    values ('resolver_logins', jsonb_build_object('enviados', v_qtd, 'por', actor));
    return jsonb_build_object('enviados', v_qtd);
  end if;

  raise sqlstate 'PT422' using message = 'Operação desconhecida';
end;
$function$;

commit;
