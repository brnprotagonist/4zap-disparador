# 4zap

O 4zap é um painel de disparo de mensagens pelo WhatsApp oficial. Ele busca empresas por CNPJ, monta campanhas com modelos aprovados pela Meta e envia pelo número do próprio cliente, em coexistência com o app WhatsApp Business. O Brian é o dono do produto e tem a palavra final.

## Memória do projeto

Decisões, restrições, preferências do Brian e fatos operacionais datados ficam em `memory/events/`, mantidos pela skill `project-wiki`. Antes de decidir, consulte o wiki (`index` ou `search`). Para registrar ou revisar uma conclusão, use `add` ou `supersede`. IDs da Kapso e da Meta, endpoints e estado dos ambientes são registros datados ali, não regras deste arquivo.

`CONTEXT.md` define o vocabulário canônico: use esses termos no código, nos testes e nos docs. A issue da tarefa define requisitos e critérios de aceite. A especificação da primeira versão está em `docs/specs/2026-12-12-4zap-primeira-versao.md`.

## Mapa do repositório

- `apps/painel` (`@4zap/painel`): painel em Next.js, rotas de API, webhook da Kapso e processamento da fila de envio.
- `packages/whatsapp` (`@4zap/whatsapp`): camada da Kapso (cliente, webhooks, modelos). Nenhum outro código chama a Kapso direto.
- `packages/empresas` (`@4zap/empresas`): busca e limpeza de empresas por CNPJ (CNPJá).
- `supabase/`: migrations numeradas, RLS e a fila com pg_cron.
- `e2e/`: cenários Playwright do painel.
- `scripts/`: prova local, verificação e utilitários.
- `docs/specs/`: especificações aprovadas. `docs/product/`: contratos do produto. `docs/engineering/`: runbooks e evidências.

As pastas `apps/` e `packages/` nascem com a demo. Até lá, o mapa descreve o destino.

## Stack

- Canal: WhatsApp Business Platform / Cloud API oficial da Meta, pela Kapso (Tech Provider), com coexistência.
- Painel: Next.js + TypeScript na Vercel, pnpm 11 (workspace `apps/*` e `packages/*`), Node 24–26.
- Banco: Supabase (PostgreSQL com RLS) e fila de envio com pg_cron.
- Empresas: API do CNPJá, plano grátis.
- IA: DeepSeek via OpenCode Go (`https://opencode.ai/zen/go/v1`, cabeçalho `x-opencode-session`), no plano econômico da Pulso (raciocínio desligado, limite de saída e teto de custo por chamada).

## Regras de produto invioláveis

- o envio usa só a API oficial da Meta; nenhum envio por WhatsApp Web, QR Code ou automação do app;
- nada de "maturadores" ou engajamento falso para aquecer números;
- primeiro contato só por modelo aprovado; o painel não envia texto livre;
- marketing nunca se disfarça de utilidade;
- quem entra na lista "não aceitou contato" nunca mais entra numa campanha;
- a campanha pausa sozinha com qualidade amarela ou com os erros 131048 e 131049, e para com qualidade vermelha;
- cada disparo mostra o custo previsto antes de sair;
- o modo `sandbox` envia só para os números de `WHATSAPP_NUMEROS_TESTE`;
- autorização no backend e RLS em toda tabela com dados de cliente;
- idempotência de webhooks e de cada envio.

## Prova

- `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm format:check` passam em toda mudança.
- Mudança observável no painel inclui o cenário Playwright correspondente em `e2e/`, rodando com `pnpm test:e2e`.
- Mudança de prompt ou de modelo da IA mostra o custo por chamada antes e depois.
- O GitHub Actions não faz parte da prova. Antes do merge, rode `scripts/local-ci.sh <head>` no Git Bash e publique o resumo num comentário da PR.
- Rode um arquivo de teste só com `pnpm exec vitest run <arquivo>`, na raiz.

## Ritmo e orchestrator

- Em toda tarefa, acompanhe o ritmo de uso da janela semanal do Claude. Se o ritmo passar do previsto, reduza o trabalho antes de esgotar a janela.
- Use o orchestrator para trabalho com várias partes. Siga o PAUSE à risca e não lance nada sob PAUSE.
- Ao reportar o ritmo, diga quanto sobra, quanto dá por dia até o reset e quanto a tarefa ainda gasta.

## Autorização

Pedem autorização explícita do Brian:

- merge na `main`, force push e reescrita de histórico publicado;
- deploy de produção e migration em banco real;
- mensagem real de WhatsApp fora do modo `sandbox`;
- mudança em conta Meta ou Kapso;
- criação de modelo na Meta;
- limpeza destrutiva de branches ou worktrees.

Repositório `brnprotagonist/4zap-disparador`, commits em Conventional Commits. Segredos ficam fora do Git.

## Segredos e banco

- Os segredos locais ficam em `~/.4zap/.env`, com os nomes de `.env.example`. Um worktree lê desse caminho. Nunca imprima um valor.
- Até a primeira campanha real, o projeto Supabase `4zap` (`bdixxbivccwhshdevtnk`, sa-east-1) é o banco de construção e de demo. Migrations nele são permitidas. Depois da primeira campanha real, ele passa a ser banco real e segue a regra de autorização acima.
- Toda chamada ao OpenCode Go envia o cabeçalho `x-opencode-session`.
