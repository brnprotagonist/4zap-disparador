-- Campanhas e fila de envio (CONTEXT.md: Campanha, Rodada, Ritmo, Envio).
-- Uma linha por mensagem em `envios`, com chave de idempotência única: a
-- mesma mensagem nunca sai duas vezes, mesmo com nova tentativa do
-- processador. O pg_cron chama o painel todo minuto (POST
-- /api/fila/processar, com o segredo FILA_SEGREDO); quem reivindica as
-- linhas vencidas é a função `claim_envios_vencidos`, atômica com
-- FOR UPDATE SKIP LOCKED, para dois processadores nunca pegarem a mesma
-- linha. Campanhas pausadas ou canceladas são ignoradas na reivindicação.
-- Status entregue/lida/respondida serão gravados pelo webhook (tarefa #9);
-- as pausas automáticas por qualidade/erros são da tarefa #10 e usam o
-- campo `status` da campanha.

create table public.campanhas (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.contas (id) on delete cascade,
  nome text not null,
  lista_id uuid not null references public.listas (id) on delete restrict,
  modelo_id uuid not null references public.modelos (id) on delete restrict,
  -- Quantidade da Rodada (máx. 250) e o Ritmo escolhido.
  quantidade integer not null check (quantidade between 1 and 250),
  dias integer not null check (dias >= 1),
  empresas_por_dia integer not null check (empresas_por_dia >= 1),
  -- Balões escolhidos (1º sempre; 2º/3º só com modelo aprovado próprio).
  baloes integer[] not null default '{1}',
  status text not null default 'ativa' check (
    status in ('ativa', 'pausada', 'cancelada', 'concluida')
  ),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.envios (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.contas (id) on delete cascade,
  campanha_id uuid not null references public.campanhas (id) on delete cascade,
  empresa_id uuid references public.empresas (id) on delete set null,
  -- Telefone E.164 (+55...) e razão social guardados na hora da criação:
  -- a fila não depende de a empresa continuar na lista depois.
  telefone_e164 text not null,
  razao_social text not null default '',
  agendado_para timestamptz not null,
  status text not null default 'na_fila' check (
    status in (
      'na_fila', 'enviando', 'enviada', 'entregue',
      'lida', 'respondida', 'falhou', 'cancelada'
    )
  ),
  -- Chave de idempotência passada ao canal (biz_opaque_callback_data):
  -- única por mensagem, então uma nova tentativa nunca duplica o envio.
  chave_idempotencia text not null unique,
  id_mensagem_externo text,
  tentativas integer not null default 0 check (tentativas >= 0),
  ultimo_erro text,
  enviado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index campanhas_conta_id_idx on public.campanhas (conta_id);
create index envios_conta_id_idx on public.envios (conta_id);
create index envios_campanha_id_idx on public.envios (campanha_id);
-- A fila procura as vencidas em ordem de agendamento.
create index envios_fila_idx on public.envios (status, agendado_para);
-- A regra dos 90 dias da lista limpa lê os telefones já enviados.
create index envios_telefone_enviado_idx on public.envios (conta_id, telefone_e164, enviado_em);

alter table public.campanhas enable row level security;
alter table public.envios enable row level security;

grant select, insert, update, delete on public.campanhas, public.envios to authenticated;
revoke all on public.campanhas, public.envios from anon;

-- Cada usuário só vê e altera linhas da sua Conta (mesmo vínculo de 0001).
create policy campanhas_select_da_sua_conta
  on public.campanhas
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = campanhas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy campanhas_insert_da_sua_conta
  on public.campanhas
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = campanhas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy campanhas_update_da_sua_conta
  on public.campanhas
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = campanhas.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = campanhas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy campanhas_delete_da_sua_conta
  on public.campanhas
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = campanhas.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy envios_select_da_sua_conta
  on public.envios
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = envios.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy envios_insert_da_sua_conta
  on public.envios
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = envios.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy envios_update_da_sua_conta
  on public.envios
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = envios.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = envios.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy envios_delete_da_sua_conta
  on public.envios
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = envios.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

-- Reivindica atomicamente o próximo lote da fila: só linhas vencidas de
-- campanhas ativas, marcadas `enviando`. SKIP LOCKED garante que dois
-- processadores peguem lotes diferentes. Devolve os dados do modelo para
-- o painel enviar sem outra consulta.
create or replace function public.claim_envios_vencidos(p_limite integer default 10)
returns table (
  envio_id uuid,
  conta_id uuid,
  campanha_id uuid,
  campanha_status text,
  telefone_e164 text,
  chave_idempotencia text,
  tentativas integer,
  nome_modelo text,
  idioma_modelo text,
  imagem_url_modelo text
)
language sql
security definer
set search_path = public
as $$
  with vencidos as (
    select e.id
    from public.envios as e
    join public.campanhas as c on c.id = e.campanha_id
    where e.status = 'na_fila'
      and e.agendado_para <= now()
      and c.status = 'ativa'
    order by e.agendado_para, e.criado_em
    for update of e skip locked
    limit greatest(p_limite, 1)
  )
  update public.envios as e
  set status = 'enviando',
      tentativas = e.tentativas + 1,
      atualizado_em = now()
  from vencidos
  join public.campanhas as c on c.id = e.campanha_id
  join public.modelos as m on m.id = c.modelo_id
  where e.id = vencidos.id
  returning
    e.id as envio_id,
    e.conta_id,
    e.campanha_id,
    c.status as campanha_status,
    e.telefone_e164,
    e.chave_idempotencia,
    e.tentativas,
    m.nome as nome_modelo,
    m.idioma as idioma_modelo,
    m.imagem_url as imagem_url_modelo;
$$;

revoke all on function public.claim_envios_vencidos(integer) from public;
grant execute on function public.claim_envios_vencidos(integer) to service_role;

-- Toda hora... não: todo minuto o cron acorda o painel, que reivindica o
-- lote e envia. A URL e o segredo vivem em configurações do banco
-- (PAINEL_URL e FILA_SEGREDO no .env do painel; no banco, via
-- `select set_config('app.painel_url', '...', false)` etc.), nunca no SQL.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.disparar_fila_painel()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text := current_setting('app.painel_url', true);
  v_segredo text := current_setting('app.fila_segredo', true);
begin
  if v_url is null or v_url = '' or v_segredo is null or v_segredo = '' then
    return;
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/api/fila/processar',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-fila-segredo', v_segredo
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
end;
$$;

revoke all on function public.disparar_fila_painel() from public;
grant execute on function public.disparar_fila_painel() to service_role;

select cron.schedule(
  'fila-envios-um-minuto',
  '* * * * *',
  $cron$select public.disparar_fila_painel();$cron$
);
