-- Respostas lidas pelo painel: a coluna lida_em marca quando a pessoa abriu
-- a resposta. As respostas que já existiam entram como lidas (lida_em =
-- recebida_em) para a caixa nova não começar com todo o histórico pendente.
-- Respostas novas nascem com lida_em nulo (novas).
alter table public.respostas
  add column lida_em timestamptz;

update public.respostas
  set lida_em = recebida_em
  where lida_em is null;

-- Contagem e lista das respostas novas da Conta.
create index respostas_nao_lidas_idx
  on public.respostas (conta_id, recebida_em desc)
  where lida_em is null;

-- A caixa de entrada continua só de leitura para o usuário (políticas de RLS
-- da 0007 preservadas); marcar como lida é escrito pelo servidor com a
-- service_role, que ignora o RLS.
revoke insert, update, delete on public.respostas from authenticated, anon;
