# Responsivo e evidência

As mesmas telas do painel em tamanho de computador e de celular, com print datado fora do Git.

## Sub-features

- `RESP-01` — desktop 1440×900 (`desktop-1440x900`): login + seis abas legíveis sem corte horizontal esperado.
- `RESP-02` — mobile 390×844 com touch (`mobile-390x844`, `isMobile`): o mesmo fluxo completo em tela de celular.
- `RESP-03` — cada execução deixa uma pasta de evidência nova com todos os prints e um resumo legível.

## How to get to it (user POV)

- Não é uma tela: é o mesmo painel aberto em dois tamanhos. O "caminho" é redimensionar/trocar de aparelho.
- A pasta da evidência é impressa na última linha da saída do comando.

## Driving it with Playwright (via `node scripts/verify-painel.mjs`)

1. A config própria (`e2e/verify-painel/playwright.verify.config.ts`) declara os dois projetos com `viewport` explícito; um worker só, para os dois printarem do mesmo servidor.
2. O servidor é o da própria execução (`next dev` na porta da skill, `reuseExistingServer: false`): se a porta estiver ocupada, a suíte falha em vez de fotografar o servidor de outra pessoa.
3. A spec grava `<nome>-<projeto>.png` e `console-erros-<projeto>.txt` em `VERIFY_EVIDENCE_DIR`; o orquestrador fecha com `resumo.txt` (exit, lista de prints, contagens de limpeza).

Resultado esperado: 14 PNGs em `~/.local/4zap-evidencias/<carimbo>/` — 7 (`00-login` + 6 abas) por viewport.

## Gotchas

- Print em viewport mobile com `isMobile` pode diferir do desktop sobretudo na barra de abas; confira os dois antes de concluir "quebrou o layout".
- Evidência dentro do repo (`test-results/`, `playwright-report/`) não conta: some no próximo checkout e não é o caminho impresso.
- Erro de console de dev (HMR etc.) vai para `console-erros-*.txt` sem reprovar; reprova é título/URL errados ou login que não abre — se o print mostrar a tela certa mas o teste falhar, leia o resumo antes de mexer no painel.
