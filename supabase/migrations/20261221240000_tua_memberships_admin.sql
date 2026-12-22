-- Permite o cargo 'admin' em tua_memberships (pessoas adicionadas na plataforma: Admin, sem permissões finas).
begin;
alter table public.tua_memberships drop constraint if exists tua_memberships_management_role_check;
alter table public.tua_memberships add constraint tua_memberships_management_role_check check (management_role in ('owner', 'member', 'admin'));
commit;
