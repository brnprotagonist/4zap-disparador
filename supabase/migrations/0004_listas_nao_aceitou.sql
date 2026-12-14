-- Aba Listas: tabela "Não aceitou contato" por Conta (CONTEXT.md) e a
-- marcação MEI das Empresas. Quem entra em nao_aceitou_contato nunca mais
-- entra numa campanha; a entrada é silenciosa (nenhuma mensagem sai).

create table public.nao_aceitou_contato (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.contas (id) on delete cascade,
  -- Celular brasileiro em E.164 (+55 + DDD + 9...), único por Conta.
  telefone_e164 text not null check (telefone_e164 ~ '^\+55[1-9][0-9]9[0-9]{8}$'),
  motivo text not null default '',
  criado_em timestamptz not null default now(),
  unique (conta_id, telefone_e164)
);

-- MEI entra como coluna (não existia em 0002): a lista limpa exclui MEI.
-- null = MEI não checado (a origem não trouxe natureza jurídica nem
-- SIMEI, ou a planilha não tem a coluna `mei`); a empresa segue na lista.
alter table public.empresas
  add column eh_mei boolean;

create index nao_aceitou_contato_conta_id_idx
  on public.nao_aceitou_contato (conta_id);

alter table public.nao_aceitou_contato enable row level security;

grant select, insert, update, delete on public.nao_aceitou_contato to authenticated;
revoke all on public.nao_aceitou_contato from anon;

-- Mesmo padrão de 0001/0002: só linhas da própria Conta (conta_usuarios).
create policy nao_aceitou_contato_select_da_sua_conta
  on public.nao_aceitou_contato
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = nao_aceitou_contato.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy nao_aceitou_contato_insert_da_sua_conta
  on public.nao_aceitou_contato
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = nao_aceitou_contato.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy nao_aceitou_contato_update_da_sua_conta
  on public.nao_aceitou_contato
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = nao_aceitou_contato.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = nao_aceitou_contato.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy nao_aceitou_contato_delete_da_sua_conta
  on public.nao_aceitou_contato
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = nao_aceitou_contato.conta_id
        and vinculo.user_id = auth.uid()
    )
  );
