-- Proteções do Número (issue #10): Qualidade que pausa ou para a Campanha,
-- o limite da Meta de 250 empresas diferentes por 24 horas dentro da fila,
-- o histórico diário da Qualidade para o relatório e o checklist manual de
-- perfil completo (o @4zap/whatsapp não lê o perfil comercial do Número).

-- `parada`: Qualidade vermelha. O claim só reivindica campanhas `ativa`,
-- então nada sai até a pessoa retomar ou cancelar a Campanha.
alter table public.campanhas
  drop constraint campanhas_status_check;

alter table public.campanhas
  add constraint campanhas_status_check check (
    status in ('ativa', 'pausada', 'parada', 'cancelada', 'concluida')
  );

-- Checklist de perfil completo: uma linha por Conta, marcada à mão.
create table public.perfis_numero (
  conta_id uuid primary key references public.contas (id) on delete cascade,
  logo boolean not null default false,
  descricao boolean not null default false,
  horario boolean not null default false,
  endereco boolean not null default false,
  site boolean not null default false,
  atualizado_em timestamptz not null default now()
);

-- Pior Qualidade do Número lida em cada dia (fuso de Brasília), gravada
-- pela fila e pela aba Número. A Meta só informa a Qualidade de agora.
create table public.qualidade_numero_diaria (
  conta_id uuid not null references public.contas (id) on delete cascade,
  dia date not null,
  qualidade text not null check (qualidade in ('verde', 'amarela', 'vermelha', 'desconhecida')),
  atualizado_em timestamptz not null default now(),
  primary key (conta_id, dia)
);

alter table public.perfis_numero enable row level security;
alter table public.qualidade_numero_diaria enable row level security;

grant select, insert, update on public.perfis_numero to authenticated;
grant select on public.qualidade_numero_diaria to authenticated;
revoke all on public.perfis_numero, public.qualidade_numero_diaria from anon;
grant select, insert, update, delete on public.perfis_numero, public.qualidade_numero_diaria
  to service_role;

create policy perfis_numero_select_da_sua_conta
  on public.perfis_numero
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = perfis_numero.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy perfis_numero_insert_da_sua_conta
  on public.perfis_numero
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = perfis_numero.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy perfis_numero_update_da_sua_conta
  on public.perfis_numero
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = perfis_numero.conta_id
        and vinculo.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = perfis_numero.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

create policy qualidade_numero_diaria_select_da_sua_conta
  on public.qualidade_numero_diaria
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = qualidade_numero_diaria.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

-- Grava a leitura do dia mantendo a pior: uma amarela de manhã não some
-- com uma verde à tarde. `desconhecida` nunca apaga uma leitura real.
create or replace function public.registrar_qualidade_numero(
  p_conta_id uuid,
  p_qualidade text,
  p_agora timestamptz default now()
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.qualidade_numero_diaria as q (conta_id, dia, qualidade, atualizado_em)
  values (p_conta_id, (p_agora at time zone 'America/Sao_Paulo')::date, p_qualidade, p_agora)
  on conflict (conta_id, dia) do update
  set qualidade = case
        when array_position(array['desconhecida', 'verde', 'amarela', 'vermelha'], excluded.qualidade)
          > array_position(array['desconhecida', 'verde', 'amarela', 'vermelha'], q.qualidade)
        then excluded.qualidade
        else q.qualidade
      end,
      atualizado_em = excluded.atualizado_em;
$$;

revoke all on function public.registrar_qualidade_numero(uuid, text, timestamptz) from public;
revoke execute on function public.registrar_qualidade_numero(uuid, text, timestamptz)
  from anon, authenticated;
grant execute on function public.registrar_qualidade_numero(uuid, text, timestamptz)
  to service_role;

-- A contagem das últimas 24 horas procura os envios que já saíram.
create index envios_saida_24h_idx
  on public.envios (coalesce(enviado_em, atualizado_em))
  where status in ('enviando', 'enviada', 'entregue', 'lida', 'respondida', 'incerto');

-- Telefones distintos que receberam (ou podem ter recebido) nas últimas
-- 24 horas. Na primeira versão há um Número só por ambiente
-- (KAPSO_PHONE_NUMBER_ID), e o limite da Meta é por Número: a contagem
-- soma todas as Contas e Campanhas.
create or replace function public.contar_telefones_24h(p_agora timestamptz default now())
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(distinct e.telefone_e164)::integer
  from public.envios as e
  where e.status in ('enviando', 'enviada', 'entregue', 'lida', 'respondida', 'incerto')
    and coalesce(e.enviado_em, e.atualizado_em) > p_agora - interval '24 hours';
$$;

revoke all on function public.contar_telefones_24h(timestamptz) from public;
revoke execute on function public.contar_telefones_24h(timestamptz) from anon, authenticated;
grant execute on function public.contar_telefones_24h(timestamptz) to service_role;

-- Mesmas regras de 0005 (janela seg–sex 9h–17h de Brasília, cancelamento
-- de "não aceitou contato" e dos 90 dias, um envio por telefone no lote,
-- teto de 100, SKIP LOCKED) e mais o limite da Meta: no máximo 250
-- telefones distintos nas últimas 24 horas. Telefone já contado não gasta
-- vaga; o que passa do restante fica na fila para a próxima rodada. O
-- advisory lock serializa os claims concorrentes: sem ele, dois
-- processadores leriam o mesmo restante e somariam mais de 250.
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
  v_restante integer;
begin
  if extract(isodow from v_local) not between 1 and 5
    or v_local::time < time '09:00'
    or v_local::time >= time '17:00'
  then
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext('public.claim_envios_vencidos'));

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

  v_restante := 250 - public.contar_telefones_24h(p_agora);

  return query
  with recentes as (
    select distinct r.telefone_e164
    from public.envios as r
    where r.status in ('enviando', 'enviada', 'entregue', 'lida', 'respondida', 'incerto')
      and coalesce(r.enviado_em, r.atualizado_em) > p_agora - interval '24 hours'
  ),
  candidatos as (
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
  unicos as (
    select
      candidatos.id,
      candidatos.agendado_para,
      candidatos.criado_em,
      exists (
        select 1 from recentes where recentes.telefone_e164 = candidatos.telefone_e164
      ) as ja_contado
    from (
      select
        candidatos.*,
        row_number() over (
          partition by candidatos.telefone_e164
          order by candidatos.agendado_para, candidatos.criado_em
        ) as ordem
      from candidatos
    ) as candidatos
    where candidatos.ordem = 1
  ),
  vencidos as (
    select unicos.id
    from (
      select
        unicos.id,
        unicos.ja_contado,
        row_number() over (
          partition by unicos.ja_contado
          order by unicos.agendado_para, unicos.criado_em
        ) as vaga
      from unicos
    ) as unicos
    where unicos.ja_contado or unicos.vaga <= v_restante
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

revoke all on function public.claim_envios_vencidos(integer, timestamptz) from public;
revoke execute on function public.claim_envios_vencidos(integer, timestamptz)
  from anon, authenticated;
grant execute on function public.claim_envios_vencidos(integer, timestamptz) to service_role;
