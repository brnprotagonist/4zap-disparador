# 4zap - ideia e próximos passos

> As decisões do grill de 11 e 12/12/2026 estão em [specs/2026-12-12-4zap-primeira-versao.md](specs/2026-12-12-4zap-primeira-versao.md) e valem sobre este documento quando houver conflito.

Data: 11/12/2026. Rascunho para decidir o escopo do MVP.

## Proposta de valor

"Dispare campanhas pelo seu próprio número de WhatsApp, sem perder o app e sem risco de banimento por automação não oficial."

Os disparadores comuns usam conexões não oficiais (QR code, WhatsApp Web).
Esses números caem com frequência.
O 4zap usa só a API oficial da Meta, e o cliente continua a atender no app WhatsApp Business.

## O que já existe na Raquetada

| Peça | Onde está | Uso no 4zap |
| --- | --- | --- |
| Cliente da Kapso (mídia, imagem, modelo) | `packages/whatsapp/src/kapso.js` | Copiar e adaptar para vários números |
| Leitura do webhook (assinatura, status, SAIR) | `packages/whatsapp/src/webhook.js` | Copiar quase igual |
| Fila com ritmo fixo e limite diário | `apps/painel/lib/envio/processar.ts`, `pg_cron` | Base do motor de campanhas |
| Regra "só 4xx da Kapso é falha reenviável" | wiki da Raquetada, PR #29 | Manter: evita mensagem duplicada |
| Importação de planilha | `packages/importacao` | Generalizar para CSV/XLSX qualquer |

## Riscos principais

1. **Banimento.** A WABA da Pulso foi banida pela Meta em 20/11/2026 (erro 141014). Um disparador atrai clientes com listas frias. Se as contas dividirem a mesma WABA ou o mesmo portfólio, um cliente ruim derruba todos.
2. **Coexistência exige parceiro da Meta.** A conexão passa pelo Embedded Signup de um Tech Provider. Hoje esse parceiro é a Kapso. O 4zap depende do plano e dos termos da Kapso para vários clientes.
3. **Custo por mensagem.** A Meta cobra cada mensagem de modelo. No estudo da Raquetada, marketing custou cerca de 9 vezes mais que utilidade. Um modelo com chamada para venda vira marketing.
4. **Limite diário.** Número novo começa com limite baixo de conversas iniciadas pela empresa. O limite só sobe com volume e boa qualidade.
5. **LGPD.** Mensagem de marketing precisa de base legal. O cliente tem de provar o consentimento.

## Sugestões para amadurecer a ideia

### Produto

1. **Uma WABA por cliente, no portfólio do próprio cliente.** O cliente conecta o próprio portfólio Meta pelo Embedded Signup. Assim um banimento atinge só aquele cliente. O cliente também paga a Meta direto, no cartão dele.
2. **Proteção de qualidade como recurso de venda.** O painel mostra a nota de qualidade e o limite do número. O painel pausa a campanha sozinho se a taxa de bloqueio ou de falha subir. Chame isso de "piloto automático anti-ban".
3. **SAIR automático.** Reaproveite a regra da Raquetada: quem pede para sair nunca mais recebe nada daquele cliente. Ponha um botão "Parar de receber" nos modelos de marketing.
4. **Prévia de custo e de categoria.** Antes de enviar, o painel mostra quantas mensagens saem hoje, quantas ficam para amanhã e o custo estimado. O painel avisa quando o texto do modelo tende a virar marketing.
5. **Respostas com botão viram etiqueta.** Um botão "Quero" ou "Não tenho interesse" marca o contato. A próxima campanha usa essas etiquetas para segmentar.
6. **Segmentação por comportamento.** Exemplos: "leu e não respondeu", "não abriu as últimas 3", "respondeu nos últimos 30 dias".
7. **Agendamento e janela de horário.** O cliente escolhe o dia e a faixa de horário. A fila nunca envia de madrugada.

### Mercado

1. **Comece por um nicho que você já conhece.** Arenas e organizadores de torneio de beach tennis já usam LetzPlay e planilhas. O 4zap pode importar a planilha do LetzPlay direto, como a Raquetada. Esse nicho dá um caso real, depoimentos e uma integração que nenhum disparador genérico tem.
2. **Depois, nichos com recorrência e consentimento claro:** academias, clínicas, escolas, eventos. Nesses nichos a base de contatos é de clientes reais, não de listas compradas.
3. **Evite o público de lista fria.** Esse cliente traz banimento, suporte caro e churn. Os termos de uso devem proibir lista comprada.

### Modelo de negócio

1. **Mensalidade por número conectado**, com faixas por contatos ou campanhas.
2. **Custo da Meta pago pelo cliente**, direto na WABA dele. O 4zap não revende crédito no MVP: menos risco financeiro e fiscal.
3. **Plano de entrada com a configuração feita por você** (conectar número, aprovar primeiro modelo). A conexão da Meta é a etapa em que o cliente desiste.

### Técnico

1. **Multi-tenant desde o início:** tabela `organizacoes`, RLS no Supabase por organização, segredos por número.
2. **Um webhook para todos os números**, com roteamento pelo `phone_number_id`.
3. **Fila por número**, com o limite de cada número. Um cliente grande não atrasa os outros.
4. **Monorepo pnpm como na Raquetada**, com `packages/whatsapp` extraído e compartilhado entre os dois projetos mais tarde.

## Pontos a confirmar com a Kapso e a Meta

- A Kapso permite que clientes finais conectem o próprio número pelo nosso painel (link de configuração por cliente)? Qual o preço por número?
- Regras atuais da coexistência no Brasil: requisitos do app WhatsApp Business, funções que o app perde, e prazo para abrir o app e manter a conexão.
- Como está o limite diário hoje: por número ou por portfólio?
- Tabela de preços da Meta em vigor para o Brasil (marketing, utilidade, autenticação).

## Perguntas em aberto para o Brian

1. Qual o primeiro público: arenas de beach tennis, outro nicho, ou público geral?
2. O cliente paga a Meta direto (recomendado) ou o 4zap revende créditos?
3. Quem opera o 4zap: só a Pulso, ou uma empresa nova? Isso define o portfólio Meta, a conta Kapso e o CNPJ.
4. O MVP precisa de caixa de entrada no painel, ou as respostas ficam só no app (coexistência)?
5. O nome "4zap" já foi conferido no INPI e no registro de domínio?

## Proposta de MVP (4 a 6 semanas)

1. Login e organização.
2. Conectar número pela Kapso (coexistência).
3. Importar contatos por planilha, com origem do consentimento.
4. Listar modelos aprovados e criar modelo novo.
5. Campanha com modelo, variáveis, mídia e agendamento.
6. Fila com ritmo, limite diário e pausa automática.
7. Status por mensagem e relatório da campanha.
8. SAIR automático.
