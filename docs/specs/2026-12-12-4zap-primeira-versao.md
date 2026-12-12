# Decisões do 4zap (grill de 11 e 12/12/2026)

Este documento substitui as partes de `docs/ideia.md` que conflitam com ele.

## Contexto

- O 4zap começa como um teste para um único cliente: um vendedor de embalagens.
- Ele vai disparar algumas rodadas de cerca de 250 empresas, sem recorrência fixa.
- Se der resultado, ele indica o 4zap a outras pessoas. Só então o produto ganha cadastro de clientes, planos e cobrança.

## Escopo da primeira versão

- **Contatos:** importação por planilha (CSV) e busca de empresas por CNPJ (CNPJá, plano grátis).
- **Busca por CNPJ:** é um filtro do painel. A pessoa descreve o público numa frase. A IA converte a frase em atividades (CNAE) e cidades. A pessoa confere os filtros antes de buscar.
- **Modelos de mensagem:** a pessoa cria o modelo no painel e o painel envia para aprovação da Meta.
- **Campanhas:** envio em fila, status de cada mensagem e uma caixa de entrada só de leitura com as respostas.
- **Um cliente só:** sem cobrança, planos ou cadastro de clientes. O banco já separa os dados por conta.

## Integração com a Meta

- **Ponte:** a Kapso, que é Tech Provider da Meta. O código isola a Kapso numa camada própria, para trocar pela Meta direto quando o 4zap tiver CNPJ.
- **Plano da Kapso:** grátis (2.000 mensagens por mês, somando enviadas e recebidas). O Pro só entra se o teste der resultado.
- **Conexão do número:** coexistência pelo link de cadastro da Kapso, em português. A Meta cobra no cartão do cliente (`meta_billing_mode: customer_managed`).
- **Limite da Meta:** 250 empresas diferentes por 24 horas. A verificação da empresa fica para depois.
- **Contador da Kapso:** o painel mostra as mensagens usadas no mês e avisa antes de passar do limite.

## Tipos de mensagem

- **Marketing:** primeiro contato e ofertas, cerca de R$ 0,32 por mensagem entregue.
- **Utilidade:** só assuntos de pedido (orçamento enviado, pedido confirmado, entrega), cerca de R$ 0,035.
- **O painel não envia texto livre.** A pessoa responde pelo app WhatsApp Business no celular.
- O painel mostra a categoria que a Meta aprovou e o custo previsto antes de cada disparo.

## Modelo e sequência

- **Sem botões.**
- **Padrão de 1 balão:** foto no topo e o texto completo na legenda (até 1.024 caracteres).
- **2º e 3º balão são opcionais.** Cada balão é cobrado separado. Para quem nunca respondeu, o 2º balão pode voltar com o erro 131049 (limite de marketing por pessoa). O painel mostra quantos voltaram assim.
- **Sem lembrete automático** na primeira versão.
- **Saída:** o texto termina com uma frase discreta, por exemplo "Se não for do seu interesse, é só me avisar."

## Campanha e ritmo

- A pessoa escolhe a lista, o modelo, os balões e a quantidade (até 250).
- **Ritmo programável:** a pessoa define em quantos dias a rodada se divide e quantas empresas saem por dia. O padrão sugerido é 3 dias (cerca de 85 por dia).
- O envio sai só de segunda a sexta, das 9h às 17h, espalhado ao longo do dia.

## Lista "não aceitou contato"

- Entram na lista:
  - quem recebe o erro 131050 (a pessoa parou de receber marketing da empresa);
  - quem responde "sair", "parar", "não tenho interesse" ou algo parecido.
- Uma IA barata identifica as respostas parecidas.
- Quem está na lista nunca mais entra numa campanha.

## Proteções do número

1. **Lista limpa:**
   - só empresas ativas e com celular;
   - sem MEI;
   - sem telefone que aparece em vários CNPJs (costuma ser do contador);
   - sem quem recebeu nos últimos 90 dias;
   - sem quem está na lista "não aceitou contato".
2. **Qualidade:** o painel lê a qualidade do número e de cada modelo. Com qualidade amarela, ele pausa a campanha. Com vermelha, ele para a campanha e avisa.
3. **Erros:**
   - 131048 e 131049: pausa e aviso.
   - 131026 (sem WhatsApp): o número sai da lista. A Meta não cobra.
4. **Perfil completo:** logo, descrição, horário, endereço e site.
5. **Relatório diário:** entregues, lidas, respostas, saídas e qualidade.

## Trajetória de aquecimento

- O painel detecta um número novo por três sinais:
  - o histórico da coexistência;
  - os dados da Meta (qualidade, limite e restrições);
  - uma pergunta na conexão.
- Número novo segue a trajetória de 14 dias:

| Dias | Etapa |
|---|---|
| 0 | Chip físico ou eSIM no nome da empresa, WhatsApp Business atualizado, perfil completo, 20 a 50 contatos reais salvos. |
| 1–7 | Uso humano por 10 a 20 minutos por dia. Os outros puxam conversa. Áudio, foto, ligação e status. Sem links e sem envio em massa. No máximo 10 contatos novos por dia. |
| 7–8 | Conexão por coexistência. O painel lê o histórico, a qualidade, o limite e o status. |
| 8–10 | Primeiro disparo para 30 a 50 clientes atuais. Meta: mais de 10% de respostas. |
| 10–14+ | Empresas novas em degraus de 30 → 60 → 120 → 250. Sobe com qualidade verde e mais de 10% de respostas. Volta um degrau com qualidade amarela. Para tudo com vermelha. |

- Número já usado pula para o dia 8 e começa com um lote de teste de 30 empresas.
- O painel mostra três sinais: limite diário, dias seguidos de envio e qualidade.
- O 4zap não usa "maturadores" (robôs que conversam entre chips próprios). Isso é engajamento falso e viola os termos do WhatsApp.

## Demo

- Usa o sandbox da Kapso e dados reais de empresas do CNPJá.
- Envia imagem e texto livres, sem modelo aprovado, só para os números de teste (`KAPSO_MODO=sandbox`, igual ao Raquetada).
- Roteiro: buscar empresas → ver a lista → criar o modelo com foto → disparar → a mensagem chega no celular de teste → a resposta aparece no painel.

## Stack e contas

- Next.js + TypeScript, Supabase (RLS e fila com pg_cron), Vercel.
- IA: DeepSeek pelo OpenCode Go, com a mesma chave da Pulso durante o teste, no plano econômico da Pulso (raciocínio desligado, limite de saída e teto de custo por chamada).
- Contas novas: Kapso, CNPJá, Vercel e Supabase. As chaves chegam por cartão seguro.
- Repositório: `brnprotagonist/4zap-disparador`.

## Fase seguinte

- IA que continua o atendimento, junto com a Pulso.
- Verificação da empresa na Meta, para passar de 250.
- Plano Pro da Kapso, cadastro de clientes e cobrança.
