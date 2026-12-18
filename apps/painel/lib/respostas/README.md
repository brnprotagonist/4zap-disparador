# Respostas — classificador de saída

A aba Respostas é só de leitura: o painel nunca envia texto livre. Quem
responde é a pessoa, pelo app WhatsApp Business no celular.

Cada mensagem recebida (webhook da Kapso) passa por uma IA barata que a
marca como `sair`, `parar`, `nao_tenho_interesse` (“não tenho interesse”)
ou `outro`. Os três rótulos de saída põem o contato em
“não aceitou contato” sem nenhuma mensagem de volta.

## IA e custo por chamada

- Modelo: `deepseek-v4.1-flash` pelo OpenCode Go
  (`https://opencode.ai/zen/go/v1/chat/completions`, chave em
  `OPENCODE_GO_API_KEY`, cabeçalho `x-opencode-session` em toda chamada).
- Plano econômico: `thinking: { type: 'disabled' }`, `max_tokens: 50`,
  temperatura 0 e teto de custo de US$ 0,001 por chamada.
- Custo estimado por chamada: cerca de US$ 0,00007 em horário de pico
  (~150 tokens de entrada + ~15 de saída a US$ 0,30/1M e US$ 1,20/1M),
  metade fora do pico. A chamada real devolve o custo em
  `opencode.list_cost`; sem esse campo, o classificador estima pelos
  tokens de uso e aborta acima do teto.

Prompt do sistema: ver `PROMPT_SISTEMA` em `classificador.ts`.
