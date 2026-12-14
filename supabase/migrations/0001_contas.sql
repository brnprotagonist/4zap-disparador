-- Conta (CONTEXT.md): negócio que usa o 4zap. Na primeira versão há uma Conta só.
create table public.contas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  criado_em timestamptz not null default now()
);

-- Vínculo do usuário do Supabase Auth com a Conta.
create table public.conta_usuarios (
  conta_id uuid not null references public.contas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (conta_id, user_id)
);

create index conta_usuarios_user_id_idx on public.conta_usuarios (user_id);

alter table public.contas enable row level security;
alter table public.conta_usuarios enable row level security;

grant select, insert, update, delete on public.contas to authenticated;
grant select, insert, update, delete on public.conta_usuarios to authenticated;
revoke all on public.contas, public.conta_usuarios from anon;

-- Cada usuário só vê a própria Conta: a que aparece no seu vínculo.
-- A política de conta_usuarios usa só user_id = auth.uid(), então consultar
-- conta_usuarios dentro da política de contas não entra em recursão de RLS.
create policy contas_select_da_sua_conta
  on public.contas
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = contas.id
        and vinculo.user_id = auth.uid()
    )
  );

create policy contas_update_da_sua_conta
  on public.contas
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = contas.id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = contas.id
        and vinculo.user_id = auth.uid()
    )
  );

-- O usuário só vê os vínculos dele.
create policy conta_usuarios_select_do_usuario
  on public.conta_usuarios
  for select
  to authenticated
  using (user_id = auth.uid());

create policy conta_usuarios_insert_do_usuario
  on public.conta_usuarios
  for insert
  to authenticated
  with check (user_id = auth.uid());

create policy conta_usuarios_update_do_usuario
  on public.conta_usuarios
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy conta_usuarios_delete_do_usuario
  on public.conta_usuarios
  for delete
  to authenticated
  using (user_id = auth.uid());
