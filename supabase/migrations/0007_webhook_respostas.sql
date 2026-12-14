-- Webhook da Kapso e aba Respostas (tarefa #9).
-- eventos_webhook guarda a chave de cada evento já processado: a mesma
-- entrega repetida pela Kapso não muda nada (idempotência). respostas é
-- a caixa de entrada só de leitura das mensagens recebidas, já com o
-- rótulo da IA barata ("sair", "parar", "não tenho interesse" ou
-- "outro"); rótulo de saída põe o contato em nao_aceitou_contato sem
-- nenhuma mensagem de volta. campanhas ganha aviso_pausa para o painel
-- mostrar por que uma campanha pausou sozinha (erros 131048 e 131049).

create table public.eventos_webhook (
  id uuid primary key default gen_random_uuid(),
  -- Conta resolvida pelo Envio ligado ao evento; pode ser nula quando o
  -- evento não casa com nenhum Envio conhecido.
  conta_id uuid references public.contas (id) on delete cascade,
  -- Chave estável do evento, só com campos do corpo assinado (id da
  -- mensagem + status/erro): única no sistema inteiro. Gravada depois
  -- dos efeitos; a entrega repetida de um evento concluído é ignorada.
  chave_evento text not null unique,
  nome_evento text not null default '',
  tipo text not null default '',
  id_mensagem text not null default '',
  status_novo text,
  codigo_erro integer,
  detalhe text not null default '',
  criado_em timestamptz not null default now()
);

create table public.respostas (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.contas (id) on delete cascade,
  envio_id uuid references public.envios (id) on delete set null,
  campanha_id uuid references public.campanhas (id) on delete set null,
  empresa_id uuid references public.empresas (id) on delete set null,
  telefone_e164 text not null,
  razao_social text not null default '',
  texto text not null default '',
  tipo_mensagem text not null default '',
  -- wamid da mensagem recebida: a mesma resposta nunca entra duas vezes.
  id_mensagem_externo text,
  -- Rótulo da IA; nulo enquanto a classificação não aconteceu.
  classificacao text check (
    classificacao in ('sair', 'parar', 'nao_tenho_interesse', 'outro')
  ),
  -- Custo da chamada da IA que classificou (opencode.list_cost, quando
  -- veio na resposta; senão a estimativa pelos tokens de uso).
  custo_ia_usd numeric(12, 8),
  recebida_em timestamptz not null default now(),
  criado_em timestamptz not null default now()
);

create unique index respostas_mensagem_externa_idx
  on public.respostas (conta_id, id_mensagem_externo)
  where id_mensagem_externo is not null;

create index eventos_webhook_conta_id_idx on public.eventos_webhook (conta_id);
create index respostas_conta_id_idx on public.respostas (conta_id);
-- A aba Respostas lê as respostas da Conta da mais recente para a mais antiga.
create index respostas_recebida_em_idx on public.respostas (conta_id, recebida_em desc);

-- Aviso visível da pausa automática: o painel mostra o motivo na
-- Campanha e na aba Respostas (erros 131048 e 131049 pausam sozinhos).
alter table public.campanhas
  add column aviso_pausa text,
  add column erro_pausa_codigo integer,
  add column pausa_em timestamptz;

alter table public.eventos_webhook enable row level security;
alter table public.respostas enable row level security;

grant select, insert, update, delete on public.eventos_webhook, public.respostas to authenticated;
revoke all on public.eventos_webhook, public.respostas from anon;
-- O webhook grava com a service_role (0006 já concede por padrão; explícito aqui).
grant select, insert, update, delete on public.eventos_webhook, public.respostas to service_role;

-- Mesmo padrão de 0001/0002: só linhas da própria Conta (conta_usuarios).
create policy eventos_webhook_select_da_sua_conta
  on public.eventos_webhook
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = eventos_webhook.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy eventos_webhook_insert_da_sua_conta
  on public.eventos_webhook
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = eventos_webhook.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy eventos_webhook_update_da_sua_conta
  on public.eventos_webhook
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = eventos_webhook.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = eventos_webhook.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy eventos_webhook_delete_da_sua_conta
  on public.eventos_webhook
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = eventos_webhook.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy respostas_select_da_sua_conta
  on public.respostas
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = respostas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy respostas_insert_da_sua_conta
  on public.respostas
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = respostas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy respostas_update_da_sua_conta
  on public.respostas
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = respostas.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = respostas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy respostas_delete_da_sua_conta
  on public.respostas
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = respostas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );
