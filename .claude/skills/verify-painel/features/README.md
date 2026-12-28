# Mapa de features observáveis do painel

O que a skill `verify-painel` (../SKILL.md) enxerga, do ponto de vista de
quem usa o painel novo. Cada arquivo traz sub-features, como chegar lá como
usuário, como o Playwright dirige e os tropeços conhecidos.

## Pré-condições de base

- Comando único, da raiz, no Git Bash: `node scripts/verify-painel.mjs`.
- O script sobe o seu próprio `next dev --webpack` (porta `3110`, ou
  `VERIFY_PAINEL_PORT`), nunca reutiliza servidor alheio.
- Usuário, Conta e dados fictícios são criados e apagados pela própria
  execução (`verify-painel-<timestamp>@example.invalid`); nada pré-existente é
  tocado. A Conta recebe seed só com Campanhas `concluida`/`pausada`.
- Evidência em `~/.local/4zap-evidencias/<carimbo>/` (22 PNGs + textos),
  fora do Git; o caminho é a última linha da saída.

## Convenções de direção

- Só nomes acessíveis (papel + nome): link, botão, `getByLabel`, título,
  dialog. Nada de seletor por classe ou coordenada; clique nunca é forçado.
- Navegação pelo controle de cada viewport: no desktop `aside` "Menu
  principal" / nav "Páginas"; no mobile nav "Navegação" + botão **Mais**.
- Esperar URL e `<h1>` visível antes do print; conferir que não há rolagem
  horizontal (`scrollWidth <= innerWidth`).

## Como reportar

- **Verificado** = o fluxo abaixo rodou de ponta a ponta nesta skill.
- **Não verificado** = existe na UI mas a skill não dirige ainda; nomear
  explicitamente, nunca deixar implícito.

## Features

- [Login e sair](login-e-sair.md) — entrar com e-mail/senha, cair em `/hoje`,
  sair pelo menu certo de cada viewport. Verificado.
- [Abas do painel](abas-do-painel.md) — as seis telas e os quatro pop-ups
  principais, pelas rotas e links novos. Verificado no desenho novo.
- [Responsivo e evidência](responsivo-evidencia.md) — as mesmas telas em
  1440×900 e 390×844, sem rolagem horizontal, com print por viewport.
- [Seed e limpeza](seed-e-limpeza.md) — dados fictícios da Conta descartável,
  regra de perigo da fila e contagens finais 0.
