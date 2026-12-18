-- Campanhas e fila de envio (CONTEXT.md: Campanha, Rodada, Ritmo, Envio).
-- Uma linha por mensagem em `envios`, com chave de idempotência única: a
-- mesma mensagem nunca sai duas vezes, mesmo com nova tentativa do
-- processador. O pg_cron chama o painel todo minuto (POST
-- /api/fila/processar, com o segredo FILA_SEGREDO); quem reivindica as
-- linhas vencidas é a função `claim_envios_vencidos`, atômica com
-- FOR UPDATE SKIP LOCKED, para dois processadores nunca pegarem a mesma
-- linha. Campanhas pausadas ou canceladas são ignoradas na reivindicação,
-- e o claim é a única porta de saída: confere janela de horário, "não
-- aceitou contato" e a regra dos 90 dias na hora de enviar.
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
  -- `incerto`: falha ambígua do canal (a mensagem pode ter saído); não
  -- volta para a fila sozinha.
  status text not null default 'na_fila' check (
    status in (
      'na_fila', 'enviando', 'enviada', 'entregue',
      'lida', 'respondida', 'falhou', 'cancelada', 'incerto'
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

-- Quem entra em "não aceitou contato" sai da fila na hora: os envios ainda
-- na fila daquele telefone, na mesma Conta, viram `cancelada`.
create or replace function public.cancelar_envios_nao_aceitou()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.envios
  set status = 'cancelada',
      ultimo_erro = 'nao_aceitou_contato',
      atualizado_em = now()
  where envios.conta_id = new.conta_id
    and envios.telefone_e164 = new.telefone_e164
    and envios.status = 'na_fila';
  return null;
end;
$$;

revoke all on function public.cancelar_envios_nao_aceitou() from public;
revoke execute on function public.cancelar_envios_nao_aceitou() from anon, authenticated;

create trigger nao_aceitou_contato_cancela_envios
  after insert or update of conta_id, telefone_e164 on public.nao_aceitou_contato
  for each row
  execute function public.cancelar_envios_nao_aceitou();

-- Única porta de saída da fila. Reivindica atomicamente o próximo lote
-- (no máximo 100): só linhas vencidas de campanhas ativas, e só de segunda
-- a sexta, das 9h às 17h de Brasília. Antes, cancela as vencidas cujo
-- telefone está em "não aceitou contato" ou já tem envio de outra campanha
-- da Conta nos últimos 90 dias; no mesmo lote sai no máximo um envio por
-- telefone. SKIP LOCKED garante que dois processadores peguem lotes
-- diferentes. `p_agora` existe para os testes; o painel não o passa.
create or replace function public.claim_envios_vencidos(
  p_limite integer default 10,
  p_agora timestamptz default now()
)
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
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_local timestamp := p_agora at time zone 'America/Sao_Paulo';
begin
  if extract(isodow from v_local) not between 1 and 5
    or v_local::time < time '09:00'
    or v_local::time >= time '17:00'
  then
    return;
  end if;

  with bloqueados as (
    select
      e.id,
      case
        when exists (
          select 1
          from public.nao_aceitou_contato as n
          where n.conta_id = e.conta_id
            and n.telefone_e164 = e.telefone_e164
        ) then 'nao_aceitou_contato'
        else 'enviado_nos_90_dias'
      end as motivo
    from public.envios as e
    join public.campanhas as c on c.id = e.campanha_id
    where e.status = 'na_fila'
      and e.agendado_para <= p_agora
      and c.status = 'ativa'
      and (
        exists (
          select 1
          from public.nao_aceitou_contato as n
          where n.conta_id = e.conta_id
            and n.telefone_e164 = e.telefone_e164
        )
        or exists (
          select 1
          from public.envios as o
          where o.conta_id = e.conta_id
            and o.telefone_e164 = e.telefone_e164
            and o.campanha_id <> e.campanha_id
            and o.status in ('enviando', 'enviada', 'entregue', 'lida', 'respondida', 'incerto')
            and coalesce(o.enviado_em, o.atualizado_em) >= p_agora - interval '90 days'
        )
      )
    for update of e skip locked
  )
  update public.envios as e
  set status = 'cancelada',
      ultimo_erro = bloqueados.motivo,
      atualizado_em = p_agora
  from bloqueados
  where e.id = bloqueados.id;

  return query
  with candidatos as (
    select e.id, e.conta_id, e.telefone_e164, e.agendado_para, e.criado_em
    from public.envios as e
    join public.campanhas as c on c.id = e.campanha_id
    where e.status = 'na_fila'
      and e.agendado_para <= p_agora
      and c.status = 'ativa'
    order by e.agendado_para, e.criado_em
    for update of e skip locked
    limit least(greatest(p_limite, 1), 100)
  ),
  vencidos as (
    select candidatos.id
    from (
      select
        candidatos.id,
        row_number() over (
          partition by candidatos.conta_id, candidatos.telefone_e164
          order by candidatos.agendado_para, candidatos.criado_em
        ) as ordem
      from candidatos
    ) as candidatos
    where candidatos.ordem = 1
  )
  update public.envios as e
  set status = 'enviando',
      tentativas = e.tentativas + 1,
      atualizado_em = p_agora
  from vencidos, public.campanhas as c, public.modelos as m
  where e.id = vencidos.id
    and c.id = e.campanha_id
    and m.id = c.modelo_id
  returning
    e.id,
    e.conta_id,
    e.campanha_id,
    c.status,
    e.telefone_e164,
    e.chave_idempotencia,
    e.tentativas,
    m.nome,
    m.idioma,
    m.imagem_url;
end;
$$;

-- O Supabase dá execute em toda função nova do schema public para anon e
-- authenticated (default privileges); `from public` não tira esses grants.
revoke all on function public.claim_envios_vencidos(integer, timestamptz) from public;
revoke execute on function public.claim_envios_vencidos(integer, timestamptz)
  from anon, authenticated;
grant execute on function public.claim_envios_vencidos(integer, timestamptz) to service_role;

-- Todo minuto o cron acorda o painel, que reivindica o lote e envia. A URL
-- e o segredo (PAINEL_URL e FILA_SEGREDO no .env do painel) ficam no
-- Supabase Vault, com os nomes `painel_url` e `fila_segredo`: no Supabase
-- gerenciado, `set_config` vale só na sessão e `ALTER DATABASE SET app.*`
-- exige superusuário. Sem os dois segredos, o cron avisa nos logs do
-- Postgres e não chama o painel. Passo a passo no README.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.disparar_fila_painel()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_segredo text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets
  where name = 'painel_url';

  select decrypted_secret into v_segredo
  from vault.decrypted_secrets
  where name = 'fila_segredo';

  if coalesce(v_url, '') = '' or coalesce(v_segredo, '') = '' then
    raise warning 'fila de envio parada: crie os segredos painel_url e fila_segredo no Supabase Vault (README, seção do painel)';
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
revoke execute on function public.disparar_fila_painel() from anon, authenticated;
grant execute on function public.disparar_fila_painel() to service_role;

select cron.schedule(
  'fila-envios-um-minuto',
  '* * * * *',
  $cron$select public.disparar_fila_painel();$cron$
);
