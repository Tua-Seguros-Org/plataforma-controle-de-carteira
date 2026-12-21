-- D-10: execuções com log em tempo real (disparo manual pela plataforma).
begin;

create table tua_private.d10_execucoes (
  id bigserial primary key,
  data_ref date not null,
  status text not null default 'pendente' check (status in ('pendente', 'rodando', 'concluida', 'erro')),
  origem text not null default 'app',
  iniciado_por uuid,
  iniciado_em timestamptz not null default now(),
  concluido_em timestamptz,
  erro text,
  dias integer not null default 10,
  janela_de date,
  janela_ate date,
  contratos_ativos integer,
  candidatos integer,
  total integer
);
create index d10_execucoes_data on tua_private.d10_execucoes(data_ref desc, id desc);

create table tua_private.d10_logs (
  id bigserial primary key,
  execucao_id bigint not null references tua_private.d10_execucoes(id) on delete cascade,
  em timestamptz not null default now(),
  nivel text not null default 'info',
  mensagem text not null
);
create index d10_logs_execucao on tua_private.d10_logs(execucao_id, id);

alter table tua_private.d10_execucoes enable row level security;
alter table tua_private.d10_logs enable row level security;
revoke all on tua_private.d10_execucoes, tua_private.d10_logs from public, anon, authenticated;

create function public.tua_worker_d10_nova(p_origem text, p_dias integer, p_iniciado_por uuid default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dias integer := least(greatest(coalesce(p_dias, 10), 0), 30);
begin
  insert into tua_private.d10_execucoes(data_ref, origem, iniciado_por, dias, janela_de, janela_ate)
  values (v_hoje, coalesce(p_origem, 'app'), p_iniciado_por, v_dias, v_hoje, v_hoje + v_dias)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.tua_worker_d10_nova(text, integer, uuid) from public, anon, authenticated;
grant execute on function public.tua_worker_d10_nova(text, integer, uuid) to service_role;

create function public.tua_worker_d10_logo(p_execucao bigint, p_mensagem text, p_nivel text default 'info') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  insert into tua_private.d10_logs(execucao_id, nivel, mensagem)
  values (p_execucao, coalesce(p_nivel, 'info'), left(coalesce(p_mensagem, ''), 500))
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;
revoke all on function public.tua_worker_d10_logo(bigint, text, text) from public, anon, authenticated;
grant execute on function public.tua_worker_d10_logo(bigint, text, text) to service_role;

create function public.tua_worker_d10_status(p_execucao bigint, p_status text, p_erro text default null, p_totais jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r tua_private.d10_execucoes;
begin
  update tua_private.d10_execucoes set
    status = p_status,
    erro = coalesce(p_erro, erro),
    concluido_em = case when p_status in ('concluida', 'erro') then now() else concluido_em end,
    contratos_ativos = coalesce((p_totais->>'contratosAtivos')::integer, contratos_ativos),
    candidatos = coalesce((p_totais->>'candidatos')::integer, candidatos),
    total = coalesce((p_totais->>'total')::integer, total),
    janela_de = coalesce((p_totais->>'janelaDe')::date, janela_de),
    janela_ate = coalesce((p_totais->>'janelaAte')::date, janela_ate)
  where id = p_execucao
  returning * into r;
  if r.id is null then raise sqlstate 'PT404' using message = 'Execução não encontrada'; end if;
  return to_jsonb(r);
end;
$$;
revoke all on function public.tua_worker_d10_status(bigint, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.tua_worker_d10_status(bigint, text, text, jsonb) to service_role;

create or replace function public.tua_d10(p_op text, p_args jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); d date; v_id bigint; j jsonb;
begin
  if actor is null or coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'false' then
    raise sqlstate 'PT401' using message = 'Sessão obrigatória';
  end if;
  if not tua_private.portal_gestor(actor) then
    raise sqlstate 'PT403' using message = 'Sem permissão para os D-10';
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
