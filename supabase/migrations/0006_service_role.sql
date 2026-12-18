-- O backend do painel usa a service_role (só no servidor). Neste projeto as
-- tabelas novas não recebem grant automático para ela (REST 403, 42501).
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
