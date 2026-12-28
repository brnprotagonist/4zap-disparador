---
name: verify-painel
description: Prova mudanças no painel 4zap (apps/painel) de verdade, pelo navegador: sobe o painel local contra o Supabase 4zap lendo ~/.4zap/.env, aplica migrations pendentes, cria uma Conta descartável com dados fictícios, faz login, caminha pelas telas e pop-ups em desktop (1440×900) e mobile (390×844) e salva screenshots fora do Git, com limpeza completa. Use ao terminar qualquer mudança observável no painel, antes de declarar a tarefa pronta.
---

# verify-painel

Prova o painel real (`apps/painel`, Next.js) pelo navegador, com dados
fictícios, evidência datada e limpeza conferida. Mapa de fluxos:
[features/README.md](features/README.md).

## Comando exato

Da raiz do repositório, no Git Bash:

```bash
node scripts/verify-painel.mjs
```

Saída esperada, em ordem: `doctor:` (projeto/porta), `migrations:` ok,
`teste:` usuário e Conta fictícios criados, `seed:` contagens dos dados
fictícios, saída do Playwright (`list`), `playwright: código de saída 0`,
`cleanup:` cada tabela semeada com **0** (e contas, usuário e porta livre) e:

```
evidência: C:\Users\<usuário>\.local\4zap-evidencias\<carimbo>
screenshots: 22 em <o mesmo caminho>
```

Código de saída 0 = passou. Outro código = falhou (ou sobrou linha na
limpeza), mas a limpeza já rodou e o `resumo.txt` da evidência diz o quê.
Nunca rode a spec solta (`e2e/verify-painel/painel.verify.ts`): ela depende do
usuário e dos dados que o script cria. O nome dela não casa `**/*.e2e.ts`,
então o `pnpm test:e2e` normal a ignora de propósito.

## Launch (o que o script faz, nesta ordem)

1. Lê `~/.4zap/.env` (nomes em [.env.example](../../../.env.example)) sem
   imprimir valor nenhum — nem em log, nem em evidência, nem em commit.
   Variável já definida no ambiente tem prioridade sobre o arquivo.
2. Confere que `NEXT_PUBLIC_SUPABASE_URL` aponta para o projeto `4zap`
   (ref `bdixxbivccwhshdevtnk`) e que a porta (padrão `3110`, ou
   `VERIFY_PAINEL_PORT`) está livre. Outro projeto ou porta ocupada = para.
3. Migrations pendentes: `supabase migration list --remote=...` compara
   `supabase/migrations/` com o histórico. Pendente é a versão que só tem a
   coluna Local; com pendência roda `supabase db push --yes --remote=...`
   (senha só em `SUPABASE_DB_PASSWORD` no ambiente do filho, nunca em argv).
   - **Guarda inviolável:** isso só é permitido enquanto o `4zap` for o banco
     de construção/demo, até a primeira campanha real (AGENTS.md). Depois,
     migration em banco real pede autorização explícita do Brian.
4. Cria o usuário fictício pela API admin do Supabase Auth (service_role) e a
   Conta `Verify Painel <carimbo>` + vínculo `conta_usuarios` pela REST; o
   `psql` do pooler é só reserva. A service_role precisa dos grants da
   migration 0006.
5. Semeia pela REST (service_role) só linhas dessa Conta, montadas pela função
   pura `montarSeed(contaId, now)` de
   [scripts/verify-painel-dados.mjs](../../../scripts/verify-painel-dados.mjs):
   8 Empresas (`Padaria Exemplo N`, telefones fictícios `+55119000000NN`),
   2 Listas com vínculos, 2 Modelos aprovados (marketing e utilidade) + 1 em
   análise, 1 Campanha `concluida` e 1 `pausada` com `aviso_pausa`, Envios em
   `entregue`, `lida`, `respondida`, `falhou`, `incerto` e `na_fila` (só na
   pausada), 3 Respostas (2 novas com `lida_em` nulo, 1 lida, uma `"sair"`) e
   1 telefone em Não aceitou contato. Datas perto de `now`.
   - **Regra de perigo:** o `pg_cron` chama a fila de produção todo minuto.
     Nenhuma Campanha nasce `ativa` — cada uma é inserida já com o status final
     (`concluida`/`pausada`) ANTES dos Envios; o claim só olha `c.status =
     'ativa'` (`supabase/migrations/0013_claim_modelo_aprovado.sql:64` e `:129`).
     `na_fila` só existe na Campanha pausada; telefone bloqueado não é o de
     Envio `na_fila`.
6. Roda o Playwright, dono do `next dev --webpack` na porta da skill
   (`reuseExistingServer: false`; Turbopack não resolve os imports `.js` dos
   pacotes). Quem sobe é quem derruba.

Pré-requisitos: `pnpm install`, `pnpm exec playwright install chromium`, CLI
`supabase` no PATH e `~/.4zap/.env` completo.

## Drive

A spec [e2e/verify-painel/painel.verify.ts](../../../e2e/verify-painel/painel.verify.ts)
dirige só pelo caminho do usuário (papel + nome acessível; sem classe nem
coordenada):

1. `GET /empresas` sem login → `/login`; print `00-login-<viewport>.png`.
2. Login → `/hoje`; o `<h1>` começa com `Bom dia`, `Boa tarde` ou `Boa noite`.
3. Desktop: `aside` "Menu principal" com nav "Páginas" e os links de
   `apps/painel/lib/abas.ts`: Hoje, Disparos, Operações, Mensagens, Respostas,
   Número. Mobile (390 px): nav "Navegação" com Hoje, Disparos, Operações,
   Respostas e o botão **Mais**, que abre a folha com Mensagens, Número e
   Sair.
4. Clica cada link (no mobile, Mensagens e Número saem do **Mais**), confere
   URL, `<h1>` (o rótulo da aba; `/hoje` é a saudação) e
   `document.scrollingElement.scrollWidth <= window.innerWidth`, e tira
   `<slug>-<viewport>.png`.
5. Fotografa os pop-ups: `/hoje?pendencias=1` (dialog **Esperando você**),
   `/campanhas?novo=1` (dialog **Novo disparo**), `/listas` no botão **Nova
   operação** (dialog **Nova operação**) e `/modelos` no botão **Nova
   mensagem** (formulário na página).
6. Sai pelo controle de cada viewport: desktop no botão **Perfil** →
   menuitem **Sair**; mobile em **Mais** → **Sair**. Volta para `/login`.

Duas viewports, um fluxo cada: `desktop-1440x900` e `mobile-390x844`
(`isMobile` + touch). Total: 22 PNGs (11 por viewport: login + 6 telas + 4
pop-ups) + 2 `console-erros-*.txt`. Erros de console são registrados, não
reprovam; URL, `<h1>`, rolagem horizontal ou pop-up ausente reprovam.

Fora do escopo de propósito: nenhuma ação de envio, cadastro ou clique dentro
das telas; esta skill prova navegação, render e dados fictícios. Nunca dispare
WhatsApp por esta skill — nem em `sandbox`.

## Evidence

Fora do Git, sempre: `~/.local/4zap-evidencias/<carimbo-ISO>/` com os 22 PNGs
`<nome>-desktop-1440x900.png` / `<nome>-mobile-390x844.png`,
`console-erros-*.txt` e `resumo.txt` (projeto, porta, exit, screenshots,
contagem de cada tabela semeada, contas, usuário, porta livre). O caminho é
impresso na última linha da saída; reporte-o ao concluir a tarefa.

## Cleanup

No `finally`, e também em Ctrl+C (SIGINT) ou SIGTERM (que repassam o sinal ao
filho e rodam a mesma limpeza antes de sair com 130/143): apaga **só pelo id da
Conta criada**, na ordem filha→mãe (`ORDEM_EXCLUSAO`: respostas, envios,
campanhas, lista_empresas, listas, modelos, nao_aceitou_contato, empresas),
depois `contas` (o vínculo `conta_usuarios` cai por cascade) e o usuário no
Auth admin; `psql` é reserva se a REST recusar. Remove `supabase/.temp/` se o
push o criou e não toca em mais nada. Verificação independente pós-limpeza,
impressa e no `resumo.txt`: `cleanup` com **0** para cada tabela semeada,
`contas restantes=0`, `usuário restante=0` e `porta <n> livre=true`. Se sobrar
qualquer linha, o script sai com código diferente de 0.

## Helpers

- `scripts/verify-painel.mjs` — orquestrador (Node puro + fetch; sem
  dependência nova).
- `scripts/verify-painel-dados.mjs` — `montarSeed(contaId, now)` pura; teste
  em `scripts/verify-painel-dados.test.ts` inclui PGlite com todas as
  migrations.
- `e2e/verify-painel/playwright.verify.config.ts` — config própria (porta,
  viewports, servidor dedicado, `trace: 'off'`). Não editar a config raiz.
