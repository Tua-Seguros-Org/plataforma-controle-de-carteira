-- Acessos aos portais das operadoras: credenciais em texto (decisão do usuário em 17/12/2026),
-- edição pela Plataforma e leitura pelo worker de login com chave de serviço.
-- Plano: specs/acessos-portais/plano-login-boletos.md
begin;

create table tua_private.portal_urls (
  id text primary key check (id ~ '^U[0-9]{1,3}$'),
  nome text not null check (length(nome) between 1 and 160),
  operadora text not null default '' check (length(operadora) <= 100),
  url text not null check (url ~* '^https://' and length(url) <= 2048),
  situacao_script text not null default 'sem_script'
    check (situacao_script in ('sem_script', 'rascunho', 'ativo', 'impedido')),
  versao_script text not null default '' check (length(versao_script) <= 40),
  observacao text not null default '' check (length(observacao) <= 1000),
  atualizado_em timestamptz not null default now()
);

create table tua_private.portal_acessos (
  id uuid primary key default gen_random_uuid(),
  url_id text references tua_private.portal_urls(id),
  cliente text not null default '' check (length(cliente) <= 300),
  url text not null default '' check (length(url) <= 2048),
  codigo_empresa text not null default '' check (length(codigo_empresa) <= 200),
  usuario text not null default '' check (length(usuario) <= 300),
  senha text not null default '' check (length(senha) <= 300),
  ativo boolean not null default true,
  situacao_login text not null default 'nao_testado' check (situacao_login in
    ('nao_testado', 'logado', 'recusado', 'impedido', 'inconclusivo', 'dados_pendentes', 'erro')),
  detalhe_login text not null default '' check (length(detalhe_login) <= 500),
  testado_em timestamptz,
  teste_pedido_em timestamptz,
  origem_aba text check (length(origem_aba) <= 100),
  origem_linha integer check (origem_linha between 2 and 1048576),
  versao integer not null default 1,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  unique (origem_aba, origem_linha)
);
create index portal_acessos_url on tua_private.portal_acessos(url_id, situacao_login);
create index portal_acessos_pedido on tua_private.portal_acessos(teste_pedido_em) where teste_pedido_em is not null;

create table tua_private.portal_acessos_historico (
  id bigint generated always as identity primary key,
  acesso_id uuid not null references tua_private.portal_acessos(id),
  ator uuid,
  origem text not null check (origem in ('plataforma', 'importacao', 'worker')),
  acao text not null check (length(acao) <= 40),
  campos text[] not null default '{}',
  detalhe text not null default '' check (length(detalhe) <= 500),
  em timestamptz not null default now()
);
create index portal_historico_acesso on tua_private.portal_acessos_historico(acesso_id, id desc);

create table tua_private.portal_tentativas (
  id bigint generated always as identity primary key,
  acesso_id uuid not null references tua_private.portal_acessos(id),
  url_id text,
  worker text not null default '' check (length(worker) <= 80),
  versao_script text not null default '' check (length(versao_script) <= 40),
  iniciado_em timestamptz not null,
  concluido_em timestamptz not null default now(),
  resultado text not null,
  detalhe text not null default '' check (length(detalhe) <= 500),
  reaproveitado_de uuid
);
create index portal_tentativas_acesso on tua_private.portal_tentativas(acesso_id, id desc);

alter table tua_private.portal_urls enable row level security;
alter table tua_private.portal_acessos enable row level security;
alter table tua_private.portal_acessos_historico enable row level security;
alter table tua_private.portal_tentativas enable row level security;
revoke all on tua_private.portal_urls, tua_private.portal_acessos,
  tua_private.portal_acessos_historico, tua_private.portal_tentativas from public, anon, authenticated;

-- Quem pode ver e editar acessos: membros ativos da TUA com papel de gestão.
create function tua_private.portal_gestor(actor uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.tua_memberships m
    where m.user_id = actor and m.organization = 'tua' and m.status = 'active'
      and m.management_role in ('owner', 'admin')
  )
$$;
revoke all on function tua_private.portal_gestor(uuid) from public, anon, authenticated;

create function tua_private.portal_item(a tua_private.portal_acessos) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'urlId', a.url_id, 'cliente', a.cliente, 'url', a.url,
    'codigoEmpresa', a.codigo_empresa, 'usuario', a.usuario, 'senha', a.senha, 'ativo', a.ativo,
    'situacaoLogin', a.situacao_login, 'detalheLogin', a.detalhe_login, 'testadoEm', a.testado_em,
    'testePedidoEm', a.teste_pedido_em, 'origemAba', a.origem_aba, 'origemLinha', a.origem_linha,
    'versao', a.versao, 'atualizadoEm', a.atualizado_em)
$$;
revoke all on function tua_private.portal_item(tua_private.portal_acessos) from public, anon, authenticated;

-- Liga uma URL cadastrada ao portal. Regras iguais às de worker/portais/catalogo.cjs.
create function tua_private.portal_resolver_url(u text) returns text
language sql immutable set search_path = '' as $$
  select case
    when u is null or u !~* '^https?://' then null
    when u ~* 'www\.amil\.com\.br/empresa/#/login' then 'U12'
    when u ~* 'hapvidaadb2bprd\.b2clogin\.com/.+/oauth2/' then 'U8'
    when u ~* 'saude\.sulamericaseguros\.com\.br/empresa' then 'U1'
    when u ~* 'corretor\.sulamericaseguros\.com\.br' then 'U2'
    when u ~* 'wwwn\.bradescoseguros\.com\.br' then 'U3'
    when u ~* 'corretor\.portoseguro\.com\.br' then 'U4'
    when u ~* 'segurosunimed\.com\.br' then 'U5'
    when u ~* 'www\.amil\.com\.br/empresa/?$' then 'U6'
    when u ~* 'empresa\.allcare\.com\.br' then 'U7'
    when u ~* 'portal\.bdconnect\.com\.br' then 'U9'
    when u ~* 'empresa\.odontoprev\.com\.br' then 'U10'
    when u ~* 'uniodontocampinas\.com\.br' then 'U11'
    when u ~* 'portalcorretor\.amil\.com\.br' then 'U13'
    when u ~* 'hapvidaadb2bprd\.b2clogin\.com/?(https:.*)?$' then 'U14'
    when u ~* 'omint\.com\.br' then 'U15'
    when u ~* 'login\.metlife\.com\.br' then 'U16'
    when u ~* 'wsodonto\.sulamerica\.com\.br' then 'U17'
    when u ~* 'bradescosaude\.com\.br' then 'U18'
    when u ~* 'bradescodental\.com\.br' then 'U19'
    when u ~* 'careplus\.com\.br' then 'U20'
  end
$$;
revoke all on function tua_private.portal_resolver_url(text) from public, anon, authenticated;

create function tua_private.portal_texto(args jsonb, chave text, maximo integer) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if not args ? chave or args->chave = 'null'::jsonb then return null; end if;
  if jsonb_typeof(args->chave) <> 'string' or length(args->>chave) > maximo then
    raise sqlstate 'PT422' using message = 'Campo inválido: ' || chave;
  end if;
  return btrim(args->>chave);
end;
$$;
revoke all on function tua_private.portal_texto(jsonb, text, integer) from public, anon, authenticated;

-- RPC das pessoas (Edge Function tua-acessos, JWT do usuário).
create function public.tua_acessos(p_op text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  registro tua_private.portal_acessos%rowtype;
  alterados text[] := '{}';
  novo jsonb;
  v_cliente text; v_url text; v_codigo text; v_usuario text; v_senha text;
  busca text;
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

  raise sqlstate 'PT422' using message = 'Operação desconhecida';
end;
$$;
revoke all on function public.tua_acessos(text, jsonb) from public, anon, authenticated;
grant execute on function public.tua_acessos(text, jsonb) to authenticated;

-- RPCs do worker. Somente a chave de serviço (service_role) executa.
create function public.tua_worker_registrar_urls(p_urls jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare item jsonb; total integer := 0;
begin
  if jsonb_typeof(p_urls) <> 'array' or jsonb_array_length(p_urls) > 200 then
    raise sqlstate 'PT422' using message = 'Lista de URLs inválida';
  end if;
  for item in select value from jsonb_array_elements(p_urls) loop
    insert into tua_private.portal_urls(id, nome, operadora, url, situacao_script, versao_script, observacao)
    values (item->>'id', item->>'nome', coalesce(item->>'operadora', ''), item->>'url',
            coalesce(item->>'situacaoScript', 'sem_script'), coalesce(item->>'versaoScript', ''), coalesce(item->>'observacao', ''))
    on conflict (id) do update set nome = excluded.nome, operadora = excluded.operadora, url = excluded.url,
      situacao_script = excluded.situacao_script, versao_script = excluded.versao_script,
      observacao = excluded.observacao, atualizado_em = now();
    total := total + 1;
  end loop;
  return total;
end;
$$;

-- Importa linhas da planilha. Linha já importada não é sobrescrita: a Plataforma passa a ser a fonte.
create function public.tua_worker_importar(p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare item jsonb; novo uuid; inseridos integer := 0; existentes integer := 0;
begin
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) not between 1 and 500 then
    raise sqlstate 'PT422' using message = 'Envie de 1 a 500 linhas por lote';
  end if;
  for item in select value from jsonb_array_elements(p_linhas) loop
    insert into tua_private.portal_acessos(cliente, url, url_id, codigo_empresa, usuario, senha, origem_aba, origem_linha)
    values (coalesce(item->>'cliente', ''), coalesce(item->>'url', ''), tua_private.portal_resolver_url(item->>'url'),
            coalesce(item->>'codigoEmpresa', ''), coalesce(item->>'usuario', ''), coalesce(item->>'senha', ''),
            item->>'aba', (item->>'linha')::integer)
    on conflict (origem_aba, origem_linha) do nothing
    returning id into novo;
    if novo is null then existentes := existentes + 1;
    else
      inseridos := inseridos + 1;
      insert into tua_private.portal_acessos_historico(acesso_id, origem, acao, detalhe)
        values (novo, 'importacao', 'importar', (item->>'aba') || ' linha ' || (item->>'linha'));
    end if;
    novo := null;
  end loop;
  return jsonb_build_object('inseridos', inseridos, 'existentes', existentes);
end;
$$;

-- Casos para a rodada: pedidos da Plataforma primeiro, depois não testados, distribuídos entre URLs.
create function public.tua_worker_casos(p_limite integer, p_url_id text default null, p_somente_pedidos boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  with base as (
    select a.*, row_number() over (partition by a.url_id order by
        (a.teste_pedido_em is null), a.teste_pedido_em,
        (a.situacao_login <> 'nao_testado'), a.testado_em nulls first, a.origem_linha) as ordem
    from tua_private.portal_acessos a
    join tua_private.portal_urls u on u.id = a.url_id
    where a.ativo and (p_url_id is null or a.url_id = p_url_id)
      and (not p_somente_pedidos or a.teste_pedido_em is not null)
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'urlId', b.url_id, 'cliente', b.cliente, 'url', b.url,
      'codigoEmpresa', b.codigo_empresa, 'usuario', b.usuario, 'senha', b.senha, 'origemLinha', b.origem_linha,
      'pedido', b.teste_pedido_em is not null) order by (b.teste_pedido_em is null), b.ordem, b.url_id), '[]'::jsonb)
  from (select * from base order by (teste_pedido_em is null), ordem, url_id limit least(greatest(p_limite, 1), 1000)) b
$$;

create function public.tua_worker_resultado(p_acesso_id uuid, p_resultado text, p_detalhe text, p_iniciado_em timestamptz,
  p_worker text, p_versao_script text, p_reaproveitado_de uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_resultado not in ('logado', 'recusado', 'impedido', 'inconclusivo', 'dados_pendentes', 'erro') then
    raise sqlstate 'PT422' using message = 'Resultado inválido';
  end if;
  insert into tua_private.portal_tentativas(acesso_id, url_id, worker, versao_script, iniciado_em, resultado, detalhe, reaproveitado_de)
    select a.id, a.url_id, left(coalesce(p_worker, ''), 80), left(coalesce(p_versao_script, ''), 40), p_iniciado_em,
           p_resultado, left(coalesce(p_detalhe, ''), 500), p_reaproveitado_de
    from tua_private.portal_acessos a where a.id = p_acesso_id;
  if not found then raise sqlstate 'PT404' using message = 'Acesso inexistente'; end if;
  update tua_private.portal_acessos set situacao_login = p_resultado, detalhe_login = left(coalesce(p_detalhe, ''), 500),
    testado_em = now(), teste_pedido_em = null where id = p_acesso_id;
  insert into tua_private.portal_acessos_historico(acesso_id, origem, acao, detalhe)
    values (p_acesso_id, 'worker', 'resultado_login', p_resultado || coalesce(': ' || nullif(p_detalhe, ''), ''));
end;
$$;

revoke all on function public.tua_worker_registrar_urls(jsonb) from public, anon, authenticated;
revoke all on function public.tua_worker_importar(jsonb) from public, anon, authenticated;
revoke all on function public.tua_worker_casos(integer, text, boolean) from public, anon, authenticated;
revoke all on function public.tua_worker_resultado(uuid, text, text, timestamptz, text, text, uuid) from public, anon, authenticated;
grant execute on function public.tua_worker_registrar_urls(jsonb) to service_role;
grant execute on function public.tua_worker_importar(jsonb) to service_role;
grant execute on function public.tua_worker_casos(integer, text, boolean) to service_role;
grant execute on function public.tua_worker_resultado(uuid, text, text, timestamptz, text, text, uuid) to service_role;

commit;