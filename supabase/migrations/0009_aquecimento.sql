-- Trajetória de aquecimento do Número (issue #11). O painel calcula a
-- etapa e o Degrau de cada dia (apps/painel/lib/aquecimento) e grava aqui o
-- limite diário; o claim da fila nunca passa dele.

create table public.aquecimento_numero (
  conta_id uuid primary key references public.contas (id) on delete cascade,
  -- Resposta da pergunta na conexão e a classificação final dos três sinais.
  resposta_conexao text not null check (resposta_conexao in ('novo', 'usado')),
  origem text not null check (origem in ('novo', 'usado')),
  -- Dia 0 da trajetória em Brasília. Número usado começa no dia 8.
  inicio date not null,
  degrau integer not null default 30 check (degrau in (30, 60, 120, 250)),
  degrau_desde date not null,
  parado boolean not null default false,
  limite_diario integer not null default 0 check (limite_diario between 0 and 250),
  avaliado_em date,
  desceu_em date,
  atualizado_em timestamptz not null default now()
);

alter table public.aquecimento_numero enable row level security;

grant select on public.aquecimento_numero to authenticated;
revoke all on public.aquecimento_numero from anon;
grant select, insert, update, delete on public.aquecimento_numero to service_role;

create policy aquecimento_numero_select_da_sua_conta
  on public.aquecimento_numero
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = aquecimento_numero.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

-- Na primeira versão há um Número só por ambiente: vale o menor limite
-- entre as Contas. Sem trajetória registrada (pergunta da conexão sem
-- resposta), o Número pode ser novo: limite 0, a fila não libera nada.
create or replace function public.limite_aquecimento()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(min(a.limite_diario), 0)::integer from public.aquecimento_numero as a;
$$;

revoke all on function public.limite_aquecimento() from public;
revoke execute on function public.limite_aquecimento() from anon, authenticated;
grant execute on function public.limite_aquecimento() to service_role;

-- Mesmo claim da 0008 (janela seg–sex 9h–17h de Brasília, cancelamento de
-- "não aceitou contato" e dos 90 dias, um envio por telefone no lote, teto
-- de 100, SKIP LOCKED, advisory lock), com o teto das 24 horas trocado pelo
-- menor entre 250 e o limite diário da Trajetória de aquecimento. Limite 0
-- (sem trajetória, antes do primeiro disparo ou com Qualidade vermelha) não
-- libera nem telefone já contado: para tudo.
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
  v_limite integer;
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

  v_limite := least(250, public.limite_aquecimento());
  if v_limite <= 0 then
    return;
  end if;
  v_restante := v_limite - public.contar_telefones_24h(p_agora);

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
