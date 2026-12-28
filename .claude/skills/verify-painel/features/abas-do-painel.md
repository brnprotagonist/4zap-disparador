# Abas do painel

As seis telas do painel novo (`apps/painel/lib/abas.ts`) e os quatro pop-ups
principais, visitados pela navegação de cada viewport.

## Sub-features

- `ABAS-01` — desktop: `aside` "Menu principal" com nav "Páginas" e os links
  Hoje (`/hoje`), Disparos (`/campanhas`), Operações (`/listas`), Mensagens
  (`/modelos`), Respostas (`/respostas`) e Número (`/numero`).
- `ABAS-02` — mobile (390 px): nav "Navegação" com Hoje, Disparos, Operações e
  Respostas; o botão **Mais** abre a folha com Mensagens, Número e Sair.
- `ABAS-03` — cada tela tem URL própria e `<h1>` com o rótulo da aba, exceto
  `/hoje`, cujo `<h1>` começa com `Bom dia`, `Boa tarde` ou `Boa noite`.
- `ABAS-04` — pop-ups principais: `/hoje?pendencias=1` (dialog **Esperando
  você**), `/campanhas?novo=1` (dialog **Novo disparo**), botão **Nova
  operação** em `/listas` (dialog **Nova operação**) e botão **Nova mensagem**
  em `/modelos` (formulário na página).
- Nenhuma dessas telas ou pop-ups pode ter rolagem horizontal
  (`document.scrollingElement.scrollWidth <= window.innerWidth`).

## How to get to it (user POV)

- Desktop: links da lateral "Menu principal".
- Mobile: links da barra inferior; **Mais** abre a folha com Mensagens,
  Número e Sair.
- Login leva a `/hoje`. `/empresas` não está mais no menu: redireciona para
  `/listas?buscar=1`.

## Driving it with Playwright (via `node scripts/verify-painel.mjs`)

1. Loga e confere a navegação da viewport (lateral no desktop; barra + **Mais**
   no mobile).
2. Para cada aba na ordem de `ABAS`: clica o link pelo papel+nome (no mobile,
   Mensagens e Número pelo **Mais**), espera a URL terminar no `href`, espera
   o `<h1>` (saudação em `/hoje`, rótulo exato nas demais), confere a rolagem
   horizontal e tira `<slug>-<viewport>.png` (`hoje`, `disparos`, `operacoes`,
   `mensagens`, `respostas`, `numero`).
3. Depois de cada tela, fotografa o pop-up dela: `hoje-pendencias` (por URL),
   `disparos-novo` (por URL), `operacoes-nova` (pelo botão **Nova operação**)
   e `mensagens-nova` (pelo botão **Nova mensagem**, formulário na página).
   Fecha os dialogs antes de seguir.

Resultado esperado: 6 prints de tela + 4 de pop-up por viewport; com o login
(`00-login`), 11 por viewport e 22 no total.

## Gotchas

- O `<h1>` de `/hoje` é a saudação com frase (`Boa tarde. ...`): use regex no
  início, não nome exato "Hoje". As demais usam nome exato com
  `getByRole('heading', { level: 1, name, exact: true })`.
- O link de Respostas pode ter badge numérico no nome acessível; a spec casa
  `Respostas` com sufixo numérico opcional.
- Não dependa do conteúdo interno de `/hoje`, `/respostas`, `/numero` e
  `/campanhas`: a prova é papel, `<h1>`, URL e rolagem.
- Mobile e desktop renderizam as duas navegações no DOM, mas só uma fica
  visível pelo CSS (breakpoint 900 px); use `getByRole` sem esconder.
- A spec cai para foco + Enter se o clique for interceptado, mas nunca força
  clique por coordenada.
- Pop-ups têm botão **Fechar**; a spec usa Escape como reserva. Sem fechar o
  dialog, o `showModal` bloqueia os cliques seguintes.
