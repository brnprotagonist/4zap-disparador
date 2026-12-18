# Abas do painel

As seis abas da navegação do painel, visitadas pelos links visíveis, uma a uma.

## Sub-features

- `ABAS-01` — a navegação mostra os seis links: Empresas, Listas, Modelos, Campanhas, Respostas, Número (fonte `apps/painel/lib/abas.ts`).
- `ABAS-02` — cada link abre a sua URL (`/empresas`, `/listas`, `/modelos`, `/campanhas`, `/respostas`, `/numero`) com o `<h1>` de mesmo nome.

## How to get to it (user POV)

- Depois do login, a barra de abas no topo (`nav` com `aria-label="Abas do painel"`) tem um link por aba, na ordem acima.
- Não há menu escondido nem atalho de teclado hoje.

## Driving it with Playwright (via `node scripts/verify-painel.mjs`)

1. Loga (ver [login-e-sair.md](login-e-sair.md)) e confere os seis links visíveis por papel+nome.
2. Para cada aba, na ordem da fonte: clica o link pelo nome acessível, espera a URL terminar no `href` da aba e o `<h1>` com o rótulo ficar visível.
3. Tira ` <slug-da-aba>-<viewport>.png` (ex.: `numero-mobile-390x844.png`).

Resultado esperado: 6 prints por viewport, 12 no total, cada um com a sua aba aberta.

## Gotchas

- As abas já têm formulários e listas, mas esta feature prova só navegação e título, **não** conteúdo: os fluxos de dentro de cada aba ficam nos cenários `e2e/*.e2e.ts`. Não presuma cobertura de conteúdo por aqui.
- O título é conferido com `getByRole('heading', { level: 1, name, exact: true })`. Sem `exact`, o nome casa substring sem diferenciar maiúsculas: "Listas" casaria também "Minhas listas", "Modelos" casaria "Modelos guardados", "Campanhas" casaria "Campanhas criadas" (strict mode violation).
- Listas e Respostas só compilam com webpack: o servidor da skill sobe pelo script `dev` do painel (`next dev --webpack`). Com Turbopack, elas abrem com `Can't resolve './cnpja.js'`.
- `Número` tem acento: o nome acessível é `Número`, mas o arquivo do print é `numero-*.png` (slug sem diacríticos).
- No mobile a barra pode quebrar em mais de uma linha; visibilidade do link continua sendo o critério, não a posição.
- Achado real a 390px (2026-12-14): o link **Número** fica sobreposto pelos vizinhos e o tap é interceptado (`<a href="/campanhas"> intercepts pointer events`). A spec cai para foco + Enter nesse caso; o conserto do layout é tarefa do painel, não desta skill — se o print `numero-mobile-390x844.png` mostrar a barra sobreposta, esse é o bug, não a prova.
