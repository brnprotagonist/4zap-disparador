-- claim_envios_vencidos só libera envio de Modelo aprovado.
--
-- Definição da 0012 inteira, com um filtro a mais nos dois pontos do claim (o
-- cancelamento e a liberação): `m.status = 'aprovado'`. Se a Meta pausa ou
-- desativa o Modelo (o painel o guarda como `desconhecido`) ou ele volta a
-- `pendente`, os envios da campanha nem são liberados nem cancelados nem
-- contados em teto: ficam `na_fila` e saem pelas regras normais quando o
-- Modelo volta a `aprovado`. Mesma decisão da Conta bloqueada na 0012. Lock,
-- regras, revokes e grants iguais à 0012.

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
    join public.modelos as m on m.id = c.modelo_id
    join public.contas as ct on ct.id = e.conta_id
    where e.status = 'na_fila'
      and e.agendado_para <= p_agora
      and c.status = 'ativa'
      and not ct.bloqueada
      and m.status = 'aprovado'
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
    join public.modelos as m on m.id = c.modelo_id
    join public.contas as ct on ct.id = e.conta_id
    left join liberados_hoje on liberados_hoje.campanha_id = e.campanha_id
    where e.status = 'na_fila'
      and e.agendado_para <= p_agora
      and c.status = 'ativa'
      and not ct.bloqueada
      and m.status = 'aprovado'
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
