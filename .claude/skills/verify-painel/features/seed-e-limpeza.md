# Seed e limpeza

A Conta descartável da execução recebe dados fictícios suficientes para todas
as telas e pop-ups; tudo é apagado pelo id dessa Conta e conferido com
contagem 0.

## Sub-features

- `SEED-01` — `montarSeed(contaId, now)` em `scripts/verify-painel-dados.mjs`
  é pura e preenche só a Conta pedida: 8 Empresas `Padaria Exemplo N`
  (telefones `+55119000000NN`), 2 Listas com vínculos, 2 Modelos aprovados
  (marketing e utilidade) + 1 em análise, 1 Campanha `concluida` e 1 `pausada`
  com `aviso_pausa`, Envios em `entregue`, `lida`, `respondida`, `falhou`,
  `incerto` e `na_fila` (só na pausada), 3 Respostas (2 com `lida_em` nulo, 1
  lida, uma `"sair"`) e 1 telefone em Não aceitou contato. Datas perto de
  `now`, para as métricas de hoje não nascerem vazias.
- `SEED-02` — a fila de produção (`claim_envios_vencidos`, chamada pelo
  `pg_cron` todo minuto) não pode reivindicar nada: nenhuma Campanha é
  `'ativa'`. As duas entram no INSERT já com o status final, antes dos
  Envios; o claim só considera `c.status = 'ativa'`
  (`supabase/migrations/0013_claim_modelo_aprovado.sql:64` e `:129`).
- `LIMPEZA-01` — apaga estritamente por `conta_id` (e `id` da Conta), na ordem
  filha→mãe das FKs: respostas, envios, campanhas, lista_empresas, listas,
  modelos, nao_aceitou_contato, empresas; depois `contas` e o usuário do Auth.
- `LIMPEZA-02` — depois de apagar, conta de volta cada tabela semeada (mais
  `contas` e Auth) e exige 0; se sobrar algo, o script sai diferente de 0.

## How to get to it (user POV)

- Não há tela: o seed é criado depois do usuário/Conta e antes do Playwright;
  a limpeza roda no `finally` e também em Ctrl+C/SIGTERM.

## Driving it with Playwright (via `node scripts/verify-painel.mjs`)

- O orquestrador insere cada tabela na ordem `TABELAS_SEED` pela REST com a
  `service_role` (grants da migration 0006), após conferir que nenhuma
  Campanha está `ativa` e que `na_fila` só aparece em Campanha `pausada`.
- O teste `scripts/verify-painel-dados.test.ts` prova a função pura, aplica
  todas as migrations no PGlite e insere o seed (colunas e valores aceitos,
  incluindo `respostas.lida_em` da 0015), confirma que o claim não pega nada
  e que a exclusão em `ORDEM_EXCLUSAO` zera só a Conta pedida.

## Gotchas

- **Nunca** mude o status de uma Campanha semeada para `ativa` e nunca insira
  Envio `na_fila` em Campanha ativa: em até um minuto o número real receberia
  mensagens. Envios `na_fila` ficam só na Campanha `pausada`.
- Telefones são fictícios no padrão `+55119000000NN` (conferido no teste);
  o telefone de Não aceitou contato não pode ser o mesmo de um Envio
  `na_fila` (o trigger da 0005 cancelaria o Envio).
- Serviço de limpeza não conhece outra Conta: todo DELETE filtra pelo id da
  Conta criada nesta execução; falha na REST cai para `psql` com o mesmo
  filtro. Ordem errada esbarra nas FKs `restrict` de Campanha→Lista/Modelo.
