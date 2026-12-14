# Mapa de features observáveis do painel

O que a skill `verify-painel` (../SKILL.md) enxerga, do ponto de vista de
quem usa o painel. Cada arquivo traz sub-features, como chegar lá como
usuário, como o Playwright dirige e os tropeços conhecidos.

## Pré-condições de base

- Comando único, da raiz, no Git Bash: `node scripts/verify-painel.mjs`.
- O script sobe o seu próprio `next dev` (porta `3110`, ou
  `VERIFY_PAINEL_PORT`), nunca reutiliza servidor alheio.
- Usuário e Conta fictícios são criados e apagados pela própria execução
  (`verify-painel-<timestamp>@example.invalid`); nada pré-existente é tocado.
- Evidência em `~/.local/4zap-evidencias/<carimbo>/` (14 PNGs + textos),
  fora do Git; o caminho é a última linha da saída.

## Convenções de direção

- Só nomes acessíveis (papel + nome): link, botão, `getByLabel`, título.
  Nada de seletor por classe ou coordenada.
- Navegação sempre pelo link da aba; nunca `goto` direto para a segunda aba.
- Esperar URL e `<h1>` visível antes do print (`toHaveURL`, `toBeVisible`).

## Como reportar

- **Verificado** = o fluxo abaixo rodou de ponta a ponta nesta skill.
- **Não verificado** = existe na UI mas a skill não dirige ainda; nomear
  explicitamente, nunca deixar implícito.

## Features

- [Login e sair](login-e-sair.md) — entrar com e-mail/senha, voltar ao login
  sem sessão, sair. Verificado.
- [Abas do painel](abas-do-painel.md) — as seis abas pelos links da navegação.
  Verificado quando as páginas eram cascas. Depois que ganharam formulários,
  não foi rodado de novo: o título ambíguo (strict mode) e o servidor sem
  `--webpack` foram corrigidos, mas falta uma execução de ponta a ponta.
  Conteúdo das abas: não verificado aqui (é dos cenários `e2e/`).
- [Responsivo e evidência](responsivo-evidencia.md) — as mesmas telas em
  1440×900 e 390×844, com print por viewport. Verificado.
