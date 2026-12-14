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

## Painel: login, usuário único e migrations

O painel (`apps/painel`) tem login por e-mail e senha do Supabase Auth, sem cadastro público. Na primeira versão existe um usuário só, o do cliente.

Para criar esse usuário:

1. No painel do Supabase do projeto `4zap`, em **Authentication → Users → Add user**, crie o usuário com e-mail e senha (sem confirmação de e-mail).
2. Crie a Conta e vincule o usuário a ela no SQL Editor (ou via migration/`supabase db` local), trocando os UUIDs:

   ```sql
   insert into public.contas (nome) values ('Cliente') returning id;

   insert into public.conta_usuarios (conta_id, user_id)
   values ('<id-da-conta>', '<id-do-usuario-auth>');
   ```

   O `id-do-usuario-auth` é o UUID do usuário criado no passo 1. O RLS das tabelas limita cada usuário à sua Conta.

Para aplicar as migrations de `supabase/migrations/` (em ordem) no banco demo `4zap`:

```bash
supabase link --project-ref bdixxbivccwhshdevtnk
supabase db push
```

ou rode o SQL de cada arquivo, em ordem, no SQL Editor do Supabase. Os segredos locais ficam em `~/.4zap/.env` (fora do Git); o painel e o Playwright carregam esse arquivo quando presente.

Para rodar o painel e os testes:

```bash
pnpm install
pnpm --filter @4zap/painel dev
pnpm test:e2e # define E2E_EMAIL e E2E_PASSWORD para o login completo; sem eles, esse teste é pulado
```

## Documentos

- [`docs/ideia.md`](docs/ideia.md): visão, riscos, sugestões e perguntas em aberto.
- [`docs/specs/2026-12-12-4zap-primeira-versao.md`](docs/specs/2026-12-12-4zap-primeira-versao.md): decisões fechadas para a primeira versão e a demo.
