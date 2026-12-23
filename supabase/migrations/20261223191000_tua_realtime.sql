-- V4 Realtime: aviso por broadcast privado quando o D-10, os acessos ou as tentativas mudam.
-- As tabelas continuam em tua_private (fechadas ao navegador) e o aviso não leva dado sensível:
-- o navegador só recebe {tabela, op} e relê pelo RPC já autorizado (tua_d10 / tua_acessos).
begin;

create or replace function tua_private.tua_realtime_aviso() returns trigger
language plpgsql security definer set search_path = '' as $fn$
begin
  begin
    perform realtime.send(
      jsonb_build_object('tabela', TG_TABLE_NAME, 'op', TG_OP),
      'evento', 'tua:d10', true);
  exception when others then
    null; -- aviso em tempo real é best-effort: nunca bloqueia a gravação do domínio
  end;
  return null;
end;
$fn$;
revoke all on function tua_private.tua_realtime_aviso() from public, anon, authenticated;

-- No Supabase hospedado existem o schema realtime (realtime.send) e realtime.messages; no Postgres
-- local dos testes (pglite) não. Gatilhos e política só são criados quando o Realtime existe.
do $bloco$
begin
  if exists (select 1 from pg_namespace where nspname = 'realtime') then
    execute $sql$drop trigger if exists tua_rt_d10_login_itens on tua_private.d10_login_itens$sql$;
    execute $sql$create trigger tua_rt_d10_login_itens after insert or update or delete on tua_private.d10_login_itens
      for each statement execute function tua_private.tua_realtime_aviso()$sql$;
    execute $sql$drop trigger if exists tua_rt_d10_login_eventos on tua_private.d10_login_eventos$sql$;
    execute $sql$create trigger tua_rt_d10_login_eventos after insert or update or delete on tua_private.d10_login_eventos
      for each statement execute function tua_private.tua_realtime_aviso()$sql$;
    execute $sql$drop trigger if exists tua_rt_d10_execucoes on tua_private.d10_execucoes$sql$;
    execute $sql$create trigger tua_rt_d10_execucoes after insert or update or delete on tua_private.d10_execucoes
      for each statement execute function tua_private.tua_realtime_aviso()$sql$;
    execute $sql$drop trigger if exists tua_rt_portal_acessos on tua_private.portal_acessos$sql$;
    execute $sql$create trigger tua_rt_portal_acessos after insert or update or delete on tua_private.portal_acessos
      for each statement execute function tua_private.tua_realtime_aviso()$sql$;
    execute $sql$drop trigger if exists tua_rt_portal_tentativas on tua_private.portal_tentativas$sql$;
    execute $sql$create trigger tua_rt_portal_tentativas after insert or update or delete on tua_private.portal_tentativas
      for each statement execute function tua_private.tua_realtime_aviso()$sql$;

    -- Só quem é gestor ativo da Tua (owner/admin) assina o canal privado tua:d10.
    if to_regclass('realtime.messages') is not null then
      execute $sql$drop policy if exists tua_d10_broadcast_leitura on realtime.messages$sql$;
      execute $sql$create policy tua_d10_broadcast_leitura on realtime.messages
        for select to authenticated
        using (
          realtime.messages.topic = 'tua:d10'
          and realtime.messages.extension = 'broadcast'
          and exists (
            select 1 from public.tua_memberships m
            where m.user_id = (select auth.uid())
              and m.organization = 'tua'
              and m.status = 'active'
              and m.management_role in ('owner', 'admin')
          )
        )$sql$;
    end if;
  end if;
end;
$bloco$;
commit;
