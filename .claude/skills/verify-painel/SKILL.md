---
name: verify-painel
description: Prova mudanças no painel 4zap (apps/painel) de verdade, pelo navegador: sobe o painel local contra o Supabase 4zap lendo ~/.4zap/.env, aplica migrations pendentes, faz login com usuário fictício descartável, visita as seis abas e salva screenshots desktop (1440×900) e mobile (390×844) fora do Git, com limpeza completa. Use ao terminar qualquer mudança observável no painel, antes de declarar a tarefa pronta.
---

# verify-painel

Prova o painel real (`apps/painel`, Next.js) pelo navegador, com evidência que
sobrevive ao fim da execução. O caminho feliz tem um comando só; o resto deste
arquivo é o porquê de cada guarda. Mapa de fluxos: [features/README.md](features/README.md).

## Comando exato

Da raiz do repositório, no Git Bash:

```bash
node scripts/verify-painel.mjs
```

Saída esperada, em ordem: `doctor:` (projeto/porta), `migrations:` ok,
`teste:` usuário fictício criado, saída do Playwright (`list`), `playwright:
código de saída 0`, `cleanup:` contagens **0** e porta livre, e por último:

```
evidência: C:\Users\<usuário>\.local\4zap-evidencias\<carimbo>
screenshots: 14 em <o mesmo caminho>
```

Código de saída 0 = passou. Outro código = falhou, mas a limpeza já rodou e o
`resumo.txt` da evidência diz o quê. Nunca rode a spec solta
(`e2e/verify-painel/painel.verify.ts`): ela depende do usuário que o script
cria. O nome dela não casa `**/*.e2e.ts`, então o `pnpm test:e2e` normal a
ignora de propósito.

## Launch (o que o script faz, nesta ordem)

1. Lê `~/.4zap/.env` (nomes em [.env.example](../../../.env.example)) sem
   imprimir valor nenhum — nem em log, nem em evidência, nem em commit.
   Variável já definida no ambiente tem prioridade sobre o arquivo.
2. Confere que `NEXT_PUBLIC_SUPABASE_URL` aponta para o projeto `4zap`
   (ref `bdixxbivccwhshdevtnk`). Se apontar para outro projeto, **para** —
   esta skill nunca mira outro banco.
3. Confere que a porta está livre (padrão `3110`; outra com
   `VERIFY_PAINEL_PORT=<porta>`). Porta ocupada = aborta. Nunca dirige nem
   derruba um servidor que já estava rodando.
4. Migrations pendentes: `supabase migration list --remote=bdixxbivccwhshdevtnk`
   compara `supabase/migrations/` com o histórico do banco. Pendente é a versão
   que só tem a coluna Local. Sem pendência, segue; com pendência, imprime as
   versões e roda `supabase db push --yes --remote=bdixxbivccwhshdevtnk`.
   A senha do banco vai só por `SUPABASE_DB_PASSWORD` no ambiente do processo
   filho, nunca em argv (`--password` apareceria no `ps`), e o script redige a
   saída. Saída da CLI sem a tabela de versões = falha, sem push às cegas.
   - **Guarda inviolável:** isso só é permitido enquanto o `4zap` for o banco
     de construção/demo, até a primeira campanha real (AGENTS.md, "Segredos e
     banco"). Depois disso, aplicar migration em banco real pede autorização
     explícita do Brian: pare e reporte `class: sensitive` em vez de rodar.
   - Sem a CLI `supabase` no PATH, o script falha neste passo (corrija o
     ambiente; não improvise com SQL avulso — perderia o histórico).
5. Cria o usuário fictício pela API admin do Supabase Auth (service_role,
   chave só em memória): e-mail `verify-painel-<timestamp>@example.invalid`,
   senha aleatória que vive só na memória do script e no ambiente do processo
   filho. Cria a Conta `Verify Painel <carimbo>` e o vínculo `conta_usuarios`
   pela REST com a service_role: a migration 0006 dá à service_role grant em
   todas as tabelas e sequências do schema `public` (e nas futuras). O SQL
   pelo `psql` do pooler fica só como reserva, se a REST responder 403
   (banco sem a 0006).
6. Sobe o painel com o Playwright como dono do processo
   (`pnpm --filter @4zap/painel dev --port <porta>`, o script `dev` do painel,
   que já leva `--webpack`: o Turbopack não resolve os imports `.js` dos
   pacotes do workspace e Listas e Respostas não compilam sem ele;
   `reuseExistingServer: false` em
   [e2e/verify-painel/playwright.verify.config.ts](../../../e2e/verify-painel/playwright.verify.config.ts)):
   quem sobe é quem derruba, ao fim da suíte.

Pré-requisitos únicos da máquina: `pnpm install` na raiz, navegadores do
Playwright (`pnpm exec playwright install chromium`), CLI `supabase` no PATH
e `~/.4zap/.env` completo.

## Doctor

Não há comando doctor separado: as três checagens do passo 1–3 do Launch
(formam o par `doctor:` da saída) rodam antes de qualquer escrita no banco.
Se a porta estiver ocupada, escolha outra com `VERIFY_PAINEL_PORT` — não mate
o processo alheio para liberar a sua.

## Drive

A spec [e2e/verify-painel/painel.verify.ts](../../../e2e/verify-painel/painel.verify.ts)
dirige só pelo caminho do usuário (nomes acessíveis, sem seletor de classe):

1. `GET /empresas` sem login → volta para `/login`; print `00-login-<viewport>.png`.
2. Preenche E-mail/Senha, clica **Entrar** → URL `/empresas`, título `Empresas`.
3. Confere os seis links (Empresas, Listas, Modelos, Campanhas, Respostas,
   Número — a fonte é `apps/painel/lib/abas.ts`, importada pela spec).
4. Clica cada link, confere URL + `<h1>` da aba, print `<aba>-<viewport>.png`.
5. Clica **Sair** → volta para `/login`.

Duas viewports, um fluxo cada: `desktop-1440x900` e `mobile-390x844`
(`isMobile` + touch). Total: 14 screenshots + 2 `console-erros-*.txt`.
Erros de console são registrados, não reprovam a suíte (o painel pode logar
ruído de dev); falha de navegação/título reprova.

O título conferido é o `<h1>` da aba com nome exato
(`getByRole('heading', { level: 1, name, exact: true })`): sem `exact`, o
Playwright casa substring sem diferenciar maiúsculas, e "Listas" casaria
também o `<h2>` "Minhas listas" (strict mode violation).

Fora do escopo, de propósito: nenhuma ação de envio, cadastro ou clique dentro
das abas. As abas já têm formulários (busca de empresas, importação de CSV,
modelos, campanhas, caixa de respostas), mas esta skill só prova navegação e
render; os fluxos dentro de cada aba são dos cenários de `e2e/*.e2e.ts`
(`pnpm test:e2e`). Nunca dispare WhatsApp por esta skill — nem em `sandbox`.

## Evidence

Fora do Git, sempre: `~/.local/4zap-evidencias/<carimbo-ISO>/` contendo os
14 PNGs nomeados `<nome>-desktop-1440x900.png` / `<nome>-mobile-390x844.png`,
`console-erros-*.txt` e `resumo.txt` (projeto, porta, exit do Playwright,
lista de screenshots, contagens de limpeza, porta livre ao final). O caminho
é impresso na última linha da saída; reporte esse caminho ao concluir a
tarefa — é a prova. Erro de digitação comum: salvar print dentro do repo ou
em `test-results/` e perder no próximo checkout.

## Cleanup

No `finally`, mesmo se o Playwright falhar, e também em Ctrl+C (SIGINT) ou
SIGTERM, que repassam o sinal ao processo filho e rodam a mesma limpeza antes
de sair com 130/143: apaga a linha em `contas` (o
vínculo `conta_usuarios` cai por `on delete cascade`), apaga o usuário no
Auth admin, remove `supabase/.temp/` se o push o criou, e **não toca em mais
nada** — nem outros usuários, nem outras Contas, nem o `~/.4zap/.env`.
O servidor dev é encerrado pelo dono (Playwright). A senha fictícia não vai
a arquivo nenhum. Verificação independente pós-limpeza, impressa na saída e
no `resumo.txt`: `cleanup contas restantes=0 usuário restante=0` (o script
consulta de volta: a Conta por id e o usuário no Auth, que deve responder
404) e `porta <n> livre=true`.

## Helpers

- `scripts/verify-painel.mjs` — o orquestrador acima (Node puro + fetch; sem
  dependência nova). É o único comando a decorar.
- `e2e/verify-painel/playwright.verify.config.ts` — config própria (porta,
  viewports, servidor dedicado, `trace: 'off'` para a sessão não virar
  artefato). Não editar a config raiz do Playwright por causa desta skill.
