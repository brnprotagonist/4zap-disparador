-- Empresas encontradas na Busca de empresas, Listas e o vínculo entre
-- elas (CONTEXT.md: Empresa, Lista limpa). Cada linha pertence a uma
-- Conta; o CNPJ é único por Conta. A aba Listas e a lista "Não aceitou
-- contato" serão construídas sobre estas tabelas depois.

create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.contas (id) on delete cascade,
  cnpj text not null check (cnpj ~ '^\d{14}$'),
  razao_social text not null,
  nome_fantasia text,
  atividade_codigo text not null default '',
  atividade_descricao text not null default '',
  cidade text not null default '',
  uf text not null default '',
  situacao_codigo text not null default '',
  situacao text not null default '',
  -- Celular em E.164 do Brasil (+55...), quando a empresa tem celular.
  celular text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (conta_id, cnpj)
);

create table public.listas (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.contas (id) on delete cascade,
  nome text not null,
  criado_em timestamptz not null default now()
);

create table public.lista_empresas (
  conta_id uuid not null references public.contas (id) on delete cascade,
  lista_id uuid not null references public.listas (id) on delete cascade,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (lista_id, empresa_id)
);

create index empresas_conta_id_idx on public.empresas (conta_id);
create index listas_conta_id_idx on public.listas (conta_id);
create index lista_empresas_conta_id_idx on public.lista_empresas (conta_id);
create index lista_empresas_empresa_id_idx on public.lista_empresas (empresa_id);

alter table public.empresas enable row level security;
alter table public.listas enable row level security;
alter table public.lista_empresas enable row level security;

grant select, insert, update, delete on public.empresas, public.listas, public.lista_empresas to authenticated;
revoke all on public.empresas, public.listas, public.lista_empresas from anon;

-- Mesmo padrão de 0001: o usuário só acessa linhas da própria Conta, a
-- que aparece no seu vínculo em conta_usuarios (user_id = auth.uid()).
create policy empresas_select_da_sua_conta
  on public.empresas
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy empresas_insert_da_sua_conta
  on public.empresas
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy empresas_update_da_sua_conta
  on public.empresas
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy empresas_delete_da_sua_conta
  on public.empresas
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy listas_select_da_sua_conta
  on public.listas
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = listas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy listas_insert_da_sua_conta
  on public.listas
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = listas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy listas_update_da_sua_conta
  on public.listas
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = listas.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = listas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy listas_delete_da_sua_conta
  on public.listas
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = listas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy lista_empresas_select_da_sua_conta
  on public.lista_empresas
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = lista_empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy lista_empresas_insert_da_sua_conta
  on public.lista_empresas
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = lista_empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy lista_empresas_update_da_sua_conta
  on public.lista_empresas
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = lista_empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = lista_empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy lista_empresas_delete_da_sua_conta
  on public.lista_empresas
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = lista_empresas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );
