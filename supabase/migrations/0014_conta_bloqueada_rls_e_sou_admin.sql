-- Conta bloqueada também no RLS, e a pergunta "sou admin?" para o proxy.
--
-- 1. `sou_admin_plataforma()`: o proxy do painel pergunta ao banco, com o JWT do
--    usuário, se ele é admin. `admins_plataforma` não tem grant para
--    authenticated (0012), então a função é security definer. Só authenticated
--    executa; anon e public não.
-- 2. Policy restritiva `<tabela>_conta_nao_bloqueada` em toda tabela de public
--    com coluna `conta_id`: com a Conta bloqueada, o usuário não lê nem escreve
--    os próprios dados pelo PostgREST. Policy restritiva se soma (AND) às
--    permissivas existentes, que não mudam. Ficam de fora `contas` (sem coluna
--    `conta_id`) e `conta_usuarios`: o layout precisa lê-las para mostrar o
--    aviso de Conta bloqueada. `conta_recursos` entra: o layout lê os recursos
--    com o cliente admin (lib/conta/acesso.ts), que ignora RLS.

create function public.sou_admin_plataforma()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins_plataforma where user_id = auth.uid())
$$;

revoke all on function public.sou_admin_plataforma() from public;
revoke execute on function public.sou_admin_plataforma() from anon;
grant execute on function public.sou_admin_plataforma() to authenticated;

do $$
declare
  v_tabela text;
begin
  for v_tabela in
    select c.table_name
    from information_schema.columns as c
    join information_schema.tables as t
      on t.table_schema = c.table_schema
      and t.table_name = c.table_name
      and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public'
      and c.column_name = 'conta_id'
      and c.table_name <> 'conta_usuarios'
    order by c.table_name
  loop
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated '
      'using (not exists (select 1 from public.contas as c '
      'where c.id = %I.conta_id and c.bloqueada)) '
      'with check (not exists (select 1 from public.contas as c '
      'where c.id = %I.conta_id and c.bloqueada))',
      v_tabela || '_conta_nao_bloqueada', v_tabela, v_tabela, v_tabela
    );
  end loop;
end;
$$;
