# @4zap/whatsapp

Única parte do código que fala com a Kapso. Expõe a interface própria
`CanalWhatsApp` (vocabulário de `CONTEXT.md`: Modelo, Balão, Envio,
Resposta, Qualidade, Modo sandbox), sem vazar tipos da Kapso ou da
Meta. A ideia é trocar a Kapso pela Meta direto no futuro sem mexer
em quem consome esta interface.

## O que faz

- Enviar Modelo com imagem no cabeçalho e variáveis do corpo.
- Enviar texto ou imagem livre — só no Modo sandbox.
- Criar Modelo, ler status e categoria aprovada do Modelo.
- Ler qualidade e limite (tier) do Número.
- Ler o uso do mês (mensagens faturáveis e custo).
- Ler webhooks: verifica a assinatura HMAC e converte status, erro e
  mensagem recebida para tipos próprios.
- Trava de sandbox: com `KAPSO_MODO=sandbox`, só envia para os números
  de `WHATSAPP_NUMEROS_TESTE`; qualquer outro destino falha antes da
  chamada de rede.
- Idempotência: cada envio recebe uma `chaveIdempotencia`; a mesma
  chave nunca sai duas vezes (loja injetável em
  `LojaIdempotenciaMemoria` para testes; o painel vai usar o banco).
  A chave também vai no `biz_opaque_callback_data`, que a Kapso ecoa
  nos webhooks. A Meta não deduplica por ela: quando o POST sai e a
  resposta é ambígua (rede, tempo esgotado de 15 s, 5xx, 4xx sem erro
  da API, resposta sem ID ou prova não guardada), o envio lança
  `ErroEnvioIncerto` e quem chama não deve reenviar. Só uma rejeição
  explícita da API (4xx com corpo de erro) garante que nada saiu.
- Erros mapeados da Meta: 131026 (número sem WhatsApp), 131048
  (limite de envios) e 131049 (limite de marketing por pessoa) com
  sinal `pausarCampanha`, e 131050 (parou de receber marketing), cada
  um com erro tipado próprio e significado em português.

## Configuração

```ts
import { criarCanalKapso, configuracaoKapsoDeAmbiente } from '@4zap/whatsapp';

const canal = criarCanalKapso({
  ...configuracaoKapsoDeAmbiente(process.env),
  idNumeroTelefone: process.env.KAPSO_PHONE_NUMBER_ID,
  idContaWhatsApp: process.env.KAPSO_WABA_ID,
});
```

`configuracaoKapsoDeAmbiente` lê `KAPSO_API_KEY`, `KAPSO_MODO` e
`WHATSAPP_NUMEROS_TESTE`. `KAPSO_MODO` precisa ser exatamente `sandbox`
ou `producao`: ausente ou com outro valor, a configuração lança erro e
nada é enviado. Os IDs do número
e da conta (WABA) vêm da configuração explícita porque não estão no
`.env` atual. O `fetch` é injetável para testes; por padrão usa o
`fetch` global do Node.

## Webhook

```ts
const eventos = lerEventosWebhookKapso({
  corpoBruto: requestBodyBruto, // bytes como chegaram, sem re-serializar
  assinatura: req.headers['x-webhook-signature'],
  segredo: process.env.WEBHOOK_SECRET,
  nomeEvento: req.headers['x-webhook-event'],
});
```

Assinatura (HMAC-SHA256 em hex sobre o corpo bruto, comparação em
tempo constante) é verificada antes de qualquer conversão.

## Documentação da Kapso consultada

- Índice: https://docs.kapso.ai/llms.txt
- Enviar mensagem (API): https://docs.kapso.ai/api/meta/whatsapp/messages/send-a-message.md
- Enviar texto: https://docs.kapso.ai/docs/whatsapp/send-messages/text.md
- Enviar imagem: https://docs.kapso.ai/docs/whatsapp/send-messages/image.md
- Modelo com cabeçalho de mídia (criar e enviar):
  https://docs.kapso.ai/docs/whatsapp/templates/media-header.md
- Criar ou atualizar modelo (API):
  https://docs.kapso.ai/api/meta/whatsapp/templates/create-or-update-message-template.md
- Listar modelos (API):
  https://docs.kapso.ai/api/meta/whatsapp/templates/list-message-templates.md
- Detalhes do número (qualidade e tier):
  https://docs.kapso.ai/api/meta/whatsapp/phone-numbers/get-phone-number-details.md
- Uso na WABA (Platform API):
  https://docs.kapso.ai/api/platform/v1/whatsapp-funding/get-waba-usage.md
- Segurança do webhook (assinatura HMAC):
  https://docs.kapso.ai/docs/platform/webhooks/security.md
- Eventos de mensagem do webhook:
  https://docs.kapso.ai/docs/platform/webhooks/message-events.md
- Sandbox da Kapso: https://docs.kapso.ai/docs/how-to/whatsapp/use-sandbox-for-testing.md

## Testes

Respostas gravadas em `test/fixtures/` (formato documentado acima);
nenhum teste toca a rede.

```sh
pnpm exec vitest run packages/whatsapp
```
