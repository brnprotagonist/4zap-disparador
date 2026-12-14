-- Modelo (CONTEXT.md): mensagem pré-aprovada pela Meta, com categoria
-- marketing ou utilidade. Foto no topo, texto na legenda (até 1.024
-- caracteres), sem botões, terminando com a frase discreta de saída.
-- 2º e 3º balão opcionais ficam guardados para a Campanha enviar depois/cada
-- um é cobrado separado.
create table public.modelos (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.contas (id) on delete cascade,
  nome text not null,
  categoria text not null check (categoria in ('marketing', 'utilidade')),
  categoria_aprovada text check (
    categoria_aprovada is null
    or categoria_aprovada in ('marketing', 'utilidade', 'autenticacao', 'desconhecida')
  ),
  status text not null default 'pendente' check (
    status in ('pendente', 'aprovado', 'reprovado', 'desconhecido')
  ),
  -- Verdadeiro quando a criação foi só simulada no Modo sandbox (KAPSO_MODO=sandbox):
  -- nenhuma chamada de rede à Kapso/Meta aconteceu.
  simulado boolean not null default false,
  id_externo text,
  idioma text not null default 'pt_BR',
  imagem_url text not null,
  legenda text not null check (char_length(legenda) <= 1024),
  balao_2 text check (balao_2 is null or char_length(balao_2) <= 1024),
  balao_3 text check (balao_3 is null or char_length(balao_3) <= 1024),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (balao_3 is null or balao_2 is not null),
  -- A legenda sempre termina com a frase discreta de saída (spec Modelos).
  check (
    legenda like '%Se não for do seu interesse, é só me avisar.'
  ),
  unique (conta_id, nome)
);

create index modelos_conta_id_idx on public.modelos (conta_id);

alter table public.modelos enable row level security;

grant select, insert, update, delete on public.modelos to authenticated;
revoke all on public.modelos from anon;

-- Cada usuário só vê e altera Modelos da sua Conta (mesmo vínculo de 0001).
create policy modelos_select_da_sua_conta
  on public.modelos
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = modelos.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy modelos_insert_da_sua_conta
  on public.modelos
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = modelos.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy modelos_update_da_sua_conta
  on public.modelos
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = modelos.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = modelos.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy modelos_delete_da_sua_conta
  on public.modelos
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = modelos.conta_id
        and vinculo.user_id = auth.uid()
    )
  );
