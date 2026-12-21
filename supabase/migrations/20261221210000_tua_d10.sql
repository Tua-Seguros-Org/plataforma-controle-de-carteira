-- D-10: snapshot diário dos contratos ativos cuja fatura vence em até 10 dias (Moltrio).
begin;

create table tua_private.d10_rodadas (
  data_ref date primary key,
  janela_de date not null,
  janela_ate date not null,
  dias integer not null check (dias between 0 and 30),
  contratos_ativos integer not null default 0,
  candidatos integer not null default 0,
  total integer not null default 0,
  gerado_em timestamptz not null default now(),
  origem text not null default 'moltrio'
);

create table tua_private.d10_contratos (
  data_ref date not null,
  contrato_id bigint not null,
  apolice_id bigint,
  policy_number text not null default '',
  cliente text not null default '',
  subestipulante text not null default '',
  operadora text not null default '',
  produto text not null default '',
  due_date date not null,
  dias_restantes integer not null,
  emite_pendente boolean not null default false,
  competencia integer,
  salvo_em timestamptz not null default now(),
  primary key (data_ref, contrato_id, due_date)
);
create index d10_contratos_data on tua_private.d10_contratos(data_ref, due_date);

alter table tua_private.d10_rodadas enable row level security;
alter table tua_private.d10_contratos enable row level security;
revoke all on tua_private.d10_rodadas, tua_private.d10_contratos from public, anon, authenticated;

-- Grava o snapshot do dia (service_role apenas; a Edge Function tua-d10 chama depois de consultar o Moltrio).
create function public.tua_worker_d10_salvar(p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d date := (p_dados->>'dataRef')::date;
  v_de date := (p_dados->'janela'->>'de')::date;
  v_ate date := (p_dados->'janela'->>'ate')::date;
  v_dias integer := coalesce((p_dados->'janela'->>'dias')::integer, 10);
  item jsonb; total integer := 0;
begin
  if d is null or v_de is null or v_ate is null then
    raise sqlstate 'PT422' using message = 'Snapshot inválido';
  end if;
  delete from tua_private.d10_contratos where data_ref = d;
  for item in select value from jsonb_array_elements(coalesce(p_dados->'contratos', '[]'::jsonb)) loop
    insert into tua_private.d10_contratos(data_ref, contrato_id, apolice_id, policy_number, cliente, subestipulante,
      operadora, produto, due_date, dias_restantes, emite_pendente, competencia)
    values (d, (item->>'contratoId')::bigint, (item->>'apoliceId')::bigint, coalesce(item->>'policyNumber',''),
      coalesce(item->>'cliente',''), coalesce(item->>'subestipulante',''), coalesce(item->>'operadora',''),
      coalesce(item->>'produto',''), (item->>'dueDate')::date, coalesce((item->>'diasRestantes')::integer, 0),
      coalesce((item->>'emitePendente')::boolean, false), (item->>'competencia')::integer)
    on conflict (data_ref, contrato_id, due_date) do update set
      apolice_id = excluded.apolice_id, policy_number = excluded.policy_number, cliente = excluded.cliente,
      subestipulante = excluded.subestipulante, operadora = excluded.operadora, produto = excluded.produto,
      dias_restantes = excluded.dias_restantes, emite_pendente = excluded.emite_pendente,
      competencia = excluded.competencia, salvo_em = now();
    total := total + 1;
  end loop;
  insert into tua_private.d10_rodadas(data_ref, janela_de, janela_ate, dias, contratos_ativos, candidatos, total, gerado_em)
  values (d, v_de, v_ate, v_dias, coalesce((p_dados->>'contratosAtivos')::integer, 0),
          coalesce((p_dados->>'candidatos')::integer, 0), total, now())
  on conflict (data_ref) do update set janela_de = excluded.janela_de, janela_ate = excluded.janela_ate,
    dias = excluded.dias, contratos_ativos = excluded.contratos_ativos, candidatos = excluded.candidatos,
    total = excluded.total, gerado_em = now();
  return jsonb_build_object('dataRef', d, 'total', total);
end;
$$;
revoke all on function public.tua_worker_d10_salvar(jsonb) from public, anon, authenticated;
grant execute on function public.tua_worker_d10_salvar(jsonb) to service_role;

-- Leitura pela Plataforma (owner/admin TUA).
create function public.tua_d10(p_op text, p_args jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); d date;
begin
  if actor is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false' then
    raise sqlstate 'PT401' using message = 'Sessão obrigatória';
  end if;
  if not tua_private.portal_gestor(actor) then
    raise sqlstate 'PT403' using message = 'Sem permissão para os D-10';
  end if;
  select data_ref into d from tua_private.d10_rodadas order by data_ref desc limit 1;
  if p_op = 'resumo' then
    return coalesce((select to_jsonb(r) from tua_private.d10_rodadas r where r.data_ref = d), 'null'::jsonb);
  end if;
  if p_op = 'listar' then
    return coalesce((select jsonb_agg(jsonb_build_object('contratoId', c.contrato_id, 'cliente', c.cliente,
        'subestipulante', c.subestipulante, 'operadora', c.operadora, 'produto', c.produto,
        'policyNumber', c.policy_number, 'dueDate', c.due_date, 'diasRestantes', c.dias_restantes,
        'emitePendente', c.emite_pendente, 'competencia', c.competencia) order by c.due_date, c.cliente)
      from tua_private.d10_contratos c where c.data_ref = d), '[]'::jsonb);
  end if;
  raise sqlstate 'PT422' using message = 'Operação desconhecida';
end;
$$;
revoke all on function public.tua_d10(text, jsonb) from public, anon, authenticated;
grant execute on function public.tua_d10(text, jsonb) to authenticated;

commit;
