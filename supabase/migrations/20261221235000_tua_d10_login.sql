-- D-10 x login: listar contratos com a situação de login da credencial vinculada (d10_acessos).
begin;
CREATE OR REPLACE FUNCTION public.tua_d10(p_op text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

commit;
