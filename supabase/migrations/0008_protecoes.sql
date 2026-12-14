-- Proteções do Número (tarefa #10): qualidade que pausa/para campanhas,
-- limite da Meta de 250 empresas diferentes por 24h na fila, e checklist
-- manual de perfil completo (o pacote @4zap/whatsapp não lê o perfil
-- comercial; a conferência fica guardada por Conta).
--
-- `parada` é o novo status da Campanha com qualidade vermelha: o claim
-- só reivindica campanhas `ativa`, então uma campanha parada não envia
-- mais nada até a pessoa retomar explicitamente (aba Campanhas).

alter table public.campanhas
  drop constraint campanhas_status_check;

alter table public.campanhas
  add constraint campanhas_status_check check (
    status in ('ativa', 'pausada', 'parada', 'cancelada', 'concluida')
  );

-- Checklist manual de perfil completo: uma linha por Conta.
create table public.perfis_numero (
  conta_id uuid primary key references public.contas (id) on delete cascade,
  logo boolean not null default false,
  descricao boolean not null default false,
  horario boolean not null default false,
  endereco boolean not null default false,
  site boolean not null default false,
  atualizado_em timestamptz not null default now()
);

alter table public.perfis_numero enable row level security;

grant select, insert, update, delete on public.perfis_numero to authenticated;
revoke all on public.perfis_numero from anon;
-- O painel grava com a service_role (0006 já concede por padrão; explícito aqui).
grant select, insert, update, delete on public.perfis_numero to service_role;

-- Mesmo padrão de 0001/0002/0007: só linhas da própria Conta (conta_usuarios).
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

create policy perfis_numero_delete_da_sua_conta
  on public.perfis_numero
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.conta_usuarios as vinculo
      where vinculo.conta_id = perfis_numero.conta_id
        and vinculo.user_id = auth.uid()
    )
  );

-- A contagem das últimas 24h lê os envios já saídos (e os reivindicados
-- `enviando` contam como reservados, para corridas concorrentes não
-- somarem vagas duas vezes).
create index envios_status_enviado_em_idx
  on public.envios (status, enviado_em);

-- Reivindicação da fila com o teto da Meta: no máximo 250 telefones
-- distintos nas últimas 24h por Número — na primeira versão há um único
-- Número configurado (KAPSO_PHONE_NUMBER_ID), então a contagem é sobre a
-- fila inteira. Telefone já contado nas últimas 24h (ou repetido no lote)
-- não consome vaga nova. O que passa do restante simplesmente não é
-- reivindicado e espera a próxima rodada do cron. SKIP LOCKED segue
-- valendo: dois processadores nunca pegam a mesma linha.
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
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limite_diario constant integer := 250;
  v_telefones_ja text[];
  v_restante integer;
  v_novos text[] := '{}';
  v_escolhidos uuid[] := '{}';
  v_registro record;
begin
  select coalesce(array_agg(distinct e.telefone_e164), '{}')
    into v_telefones_ja
  from public.envios as e
  where (e.status in ('enviada', 'entregue', 'lida', 'respondida')
         and e.enviado_em >= now() - interval '24 hours')
     or (e.status = 'enviando'
         and e.atualizado_em >= now() - interval '24 hours');

  v_restante := greatest(v_limite_diario - coalesce(cardinality(v_telefones_ja), 0), 0);

  for v_registro in
    select e.id, e.telefone_e164
    from public.envios as e
    join public.campanhas as c on c.id = e.campanha_id
    where e.status = 'na_fila'
      and e.agendado_para <= now()
      and c.status = 'ativa'
    order by e.agendado_para, e.criado_em
    for update of e skip locked
    limit greatest(p_limite, 1) + v_limite_diario
  loop
    if cardinality(v_escolhidos) >= greatest(p_limite, 1) then
      exit;
    end if;
    if v_registro.telefone_e164 = any (v_telefones_ja)
       or v_registro.telefone_e164 = any (v_novos) then
      v_escolhidos := v_escolhidos || v_registro.id;
    elsif cardinality(v_novos) < v_restante then
      v_novos := v_novos || v_registro.telefone_e164;
      v_escolhidos := v_escolhidos || v_registro.id;
    end if;
    -- Linha de empresa nova além do restante: não reivindica; espera.
  end loop;

  if cardinality(v_escolhidos) = 0 then
    return;
  end if;

  return query
    update public.envios as e
    set status = 'enviando',
        tentativas = e.tentativas + 1,
        atualizado_em = now()
    from public.campanhas as c
    join public.modelos as m on m.id = c.modelo_id
    where e.campanha_id = c.id
      and e.id = any (v_escolhidos)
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
end;
$$;

revoke all on function public.claim_envios_vencidos(integer) from public;
grant execute on function public.claim_envios_vencidos(integer) to service_role;
