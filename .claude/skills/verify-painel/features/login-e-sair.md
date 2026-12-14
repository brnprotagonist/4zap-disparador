# Login e sair

Entrar no painel com e-mail e senha do Supabase Auth, ser barrado sem sessão e voltar ao login ao sair.

## Sub-features

- `LOGIN-01` — sem sessão, `GET /empresas` volta para `/login` (proteção em `apps/painel/proxy.ts`).
- `LOGIN-02` — e-mail/senha válidos abrem o painel em `/empresas`.
- `LOGIN-03` — **Sair** encerra a sessão e volta para `/login`.

## How to get to it (user POV)

- Página `/login`: campos **E-mail** e **Senha**, botão **Entrar**, título `Entrar no 4zap`.
- Sem caminho alternativo: não há cadastro público na primeira versão.

## Driving it with Playwright (via `node scripts/verify-painel.mjs`)

1. Abre `/empresas` deslogado; espera URL `/login` e o título `Entrar no 4zap` visível. Print `00-login-<viewport>.png` — é aqui que o print do login é capturado, antes de digitar qualquer senha.
2. Preenche `E-mail` e `Senha` com o usuário fictício da execução (`VERIFY_EMAIL`/`VERIFY_PASSWORD`, só em memória), clica **Entrar**.
3. Espera URL `/empresas` e título `Empresas` visível.
4. Ao fim do fluxo, clica **Sair**; espera URL `/login` e o título de novo.

Resultado esperado: os três comportamentos acima verdadeiros nas duas viewports (desktop e mobile rodam o fluxo inteiro).

## Gotchas

- A senha do usuário fictício nunca vai a arquivo: trace do Playwright desligado (`trace: 'off'`) e print do login tirado antes do preenchimento.
- Rodar a spec solta falha de propósito: sem `VERIFY_EMAIL`/`VERIFY_PASSWORD`/`VERIFY_EVIDENCE_DIR` ela não sabe quem é o usuário. Use sempre o orquestrador.
- **Não verificado:** e-mail/senha errados, recuperação de senha — não existem na UI atual; se surgirem, estender esta feature.
