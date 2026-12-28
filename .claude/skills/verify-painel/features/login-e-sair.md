# Login e sair

Entrar no painel com e-mail e senha do Supabase Auth, ser barrado sem sessão e
voltar ao login ao sair pelo controle certo de cada viewport.

## Sub-features

- `LOGIN-01` — sem sessão, `GET /empresas` volta para `/login` (proteção em
  `apps/painel/proxy.ts`).
- `LOGIN-02` — e-mail/senha válidos abrem o painel em `/hoje` (Aba Hoje).
- `LOGIN-03` — **Sair** encerra a sessão e volta para `/login`. Desktop: botão
  **Perfil** → menuitem **Sair**. Mobile (390 px): botão **Mais** → folha
  **Mais** → **Sair**.
- `/empresas` saiu do menu; a rota antiga redireciona para
  `/listas?buscar=1` (quando a Conta tem o recurso `busca_cnpj`).

## How to get to it (user POV)

- Página `/login`: campos **E-mail** e **Senha**, botão **Entrar**, título
  `Entrar no 4zap`. Não há cadastro público na primeira versão.
- Depois do login, o `<h1>` de `/hoje` começa com `Bom dia`, `Boa tarde` ou
  `Boa noite` (conforme a hora).

## Driving it with Playwright (via `node scripts/verify-painel.mjs`)

1. Abre `/empresas` deslogado; espera URL `/login` e o título `Entrar no 4zap`
   visível. Print `00-login-<viewport>.png` antes de digitar qualquer senha;
   confere que o login não tem rolagem horizontal.
2. Preenche `E-mail` e `Senha` com o usuário fictício da execução
   (`VERIFY_EMAIL`/`VERIFY_PASSWORD`, só em memória), clica **Entrar**.
3. Espera URL `/hoje` e `<h1>` casando
   `/^(Bom dia|Boa tarde|Boa noite)/`.
4. Ao fim do fluxo, sai pelo controle da viewport (Perfil→Sair no desktop;
   Mais→Sair no mobile); espera `/login` e o título de novo.

Resultado esperado: os comportamentos acima verdadeiros nas duas viewports
(desktop e mobile rodam o fluxo inteiro).

## Gotchas

- A senha do usuário fictício nunca vai a arquivo: trace do Playwright
  desligado (`trace: 'off'`) e print do login tirado antes do preenchimento.
- Rodar a spec solta falha de propósito: sem `VERIFY_EMAIL`/`VERIFY_PASSWORD`/
  `VERIFY_EVIDENCE_DIR` ela não sabe quem é o usuário. Use o orquestrador.
- Não procure botão **Sair** solto no desktop: ele fica no menu do **Perfil**.
  No mobile fica na folha do **Mais**.
- **Não verificado:** e-mail/senha errados, recuperação de senha — não existem
  na UI atual; se surgirem, estender esta feature.
