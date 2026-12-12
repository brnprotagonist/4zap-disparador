# 4zap - disparador

Painel para uma empresa disparar mensagens pelo próprio número de WhatsApp.
O número fica em coexistência: a equipe continua a conversar no app WhatsApp Business, e o painel envia as campanhas pela API oficial da Meta (Cloud API).

## Origem

O 4zap generaliza o Envio do Passaporte da Raquetada (`brnprotagonist/raquetada-projects`).
Lá, o painel já conecta o número pela Kapso em coexistência, põe as mensagens numa fila com ritmo fixo e lê o status pelo webhook.
O 4zap leva esse fluxo para qualquer cliente, com vários números e várias contas.

## Fluxo principal

1. O cliente cria a conta no painel.
2. O cliente conecta o número pelo Embedded Signup (Kapso), na opção de coexistência com o app WhatsApp Business.
3. O cliente importa os contatos (planilha) e marca a origem do consentimento.
4. O cliente escolhe ou cria um modelo de mensagem e espera a aprovação da Meta.
5. O cliente monta a campanha: lista, modelo, variáveis, mídia e horário.
6. O painel mostra o custo estimado e o limite diário antes do envio.
7. A fila envia uma mensagem por vez, no ritmo definido.
8. O painel mostra o status de cada mensagem: na fila, enviada, entregue, lida, respondida ou falhou.
9. As respostas chegam no app WhatsApp Business do cliente, como sempre.

## Stack proposta

Igual à da Raquetada, para reaproveitar código:

- Canal: WhatsApp Cloud API pela Kapso, em coexistência.
- Painel: Next.js com TypeScript, na Vercel.
- Banco: Supabase (PostgreSQL), com RLS por organização e fila por `pg_cron`.

## Documentos

- [`docs/ideia.md`](docs/ideia.md): visão, riscos, sugestões e perguntas em aberto.
- [`docs/specs/2026-12-12-4zap-primeira-versao.md`](docs/specs/2026-12-12-4zap-primeira-versao.md): decisões fechadas para a primeira versão e a demo.
