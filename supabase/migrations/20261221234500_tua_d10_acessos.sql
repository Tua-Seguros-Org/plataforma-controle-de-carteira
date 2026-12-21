-- Vínculo D-10 ↔ credencial do portal (contrato do snapshot -> acesso em portal_acessos).
begin;
create table if not exists tua_private.d10_acessos (
  data_ref date not null,
  contrato_id integer not null,
  acesso_id uuid not null,
  score numeric(4,2),
  primary key (data_ref, contrato_id)
);
revoke all on tua_private.d10_acessos from public, anon, authenticated;
commit;
