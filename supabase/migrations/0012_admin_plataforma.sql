-- Admin da plataforma: bloqueio de Conta, recursos por Conta e quem é admin.
--
-- 1. `admins_plataforma`: o admin é uma pessoa (usuário do Supabase Auth), não
--    uma Conta. RLS ligada, sem policy, sem grant para anon e authenticated:
--    só a service_role lê. O dono se cadastra por SQL (README).
-- 2. `contas.bloqueada` e `bloqueada_em`. A policy `contas_update_da_sua_conta`
--    (0001) deixa o usuário atualizar a própria Conta, então ele poderia se
--    desbloquear. O update passa a ser por coluna: o usuário só muda `nome`.
-- 3. `conta_recursos`: recursos liberados por Conta (hoje só `busca_cnpj`). O
--    usuário só lê os da própria Conta; quem escreve é a service_role.
-- 4. `claim_envios_vencidos` (definição da 0011, inteira) ganha um join em
--    `public.contas`: envio de Conta bloqueada nem é liberado nem cancelado nem
--    contado, fica `na_fila` e sai pelas regras normais quando a Conta é
--    desbloqueada. Lock, regras, revokes e grants iguais à 0011.

create table public.admins_plataforma (
  user_id uuid primary key references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);

alter table public.admins_plataforma enable row level security;
revoke all on public.admins_plataforma from anon, authenticated;
grant select on public.admins_plataforma to service_role;

alter table public.contas
  add column bloqueada boolean not null default false,
  add column bloqueada_em timestamptz;

revoke update on public.contas from authenticated;
grant update (nome) on public.contas to authenticated;

create table public.conta_recursos (
  conta_id uuid not null references public.contas (id) on delete cascade,
  recurso text not null check (recurso in ('busca_cnpj')),
  concedido_em timestamptz not null default now(),
  primary key (conta_id, recurso)
);

alter table public.conta_recursos enable row level security;
revoke all on public.conta_recursos from anon, authenticated;
grant select on public.conta_recursos to authenticated;
grant select, insert, update, delete on public.conta_recursos to service_role;

create policy conta_recursos_select_da_sua_conta
  on public.conta_recursos
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = conta_recursos.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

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
    join public.contas as ct on ct.id = e.conta_id
    where e.status = 'na_fila'
      and e.agendado_para <= p_agora
      and c.status = 'ativa'
      and not ct.bloqueada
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
  liberados_hoje as (
    select h.campanha_id, count(*)::integer as total
    from public.envios as h
    where h.status in ('enviando', 'enviada', 'entregue', 'lida', 'respondida', 'falhou', 'incerto')
      and (coalesce(h.enviado_em, h.atualizado_em) at time zone 'America/Sao_Paulo')::date
        = v_local::date
    group by h.campanha_id
  ),
  dentro_do_teto as (
    select
      e.id,
      row_number() over (
        partition by e.campanha_id
        order by e.agendado_para, e.criado_em
      ) as posicao,
      c.empresas_por_dia - coalesce(liberados_hoje.total, 0) as vagas
    from public.envios as e
    join public.campanhas as c on c.id = e.campanha_id
    join public.contas as ct on ct.id = e.conta_id
    left join liberados_hoje on liberados_hoje.campanha_id = e.campanha_id
    where e.status = 'na_fila'
      and e.agendado_para <= p_agora
      and c.status = 'ativa'
      and not ct.bloqueada
  ),
  candidatos as (
    select e.id, e.conta_id, e.telefone_e164, e.agendado_para, e.criado_em
    from public.envios as e
    join dentro_do_teto on dentro_do_teto.id = e.id
    where dentro_do_teto.posicao <= dentro_do_teto.vagas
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
