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

O cadastro público precisa ficar desligado no projeto Supabase: em **Authentication → Sign In / Providers**, deixe **Allow new users to sign up** desligado. A chave anon é pública, e com o cadastro ligado qualquer pessoa cria uma sessão `authenticated`. O vínculo usuário–Conta (`conta_usuarios`) é só leitura para o usuário (migration `0010`): ele nasce pelo SQL Editor ou pela `service_role`, como no passo 2 abaixo.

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

### Admin da plataforma

O admin da plataforma é uma pessoa (um usuário do Supabase Auth), não uma Conta. Ele fica em `public.admins_plataforma`, que só a `service_role` lê (migration `0012`). Para cadastrar o seu usuário, rode no SQL Editor do Supabase, trocando o e-mail:

```sql
insert into public.admins_plataforma (user_id) select id from auth.users where email = '<email>';
```

A aba Empresas (Busca de CNPJ por IA) só existe para Contas com o recurso `busca_cnpj`, que o admin liga em `/admin`. Para rodar `e2e/empresas.e2e.ts`, a Conta do `E2E_EMAIL` precisa do recurso; sem ele o cenário pula. Para conceder direto no SQL Editor:

```sql
insert into public.conta_recursos (conta_id, recurso) values ('<conta>', 'busca_cnpj');
```

### Fila de envio: segredos do pg_cron no Vault

O pg_cron chama `POST <PAINEL_URL>/api/fila/processar` a cada minuto, com o cabeçalho `x-fila-segredo`. A função `disparar_fila_painel()` lê a URL e o segredo do Supabase Vault, porque no Supabase gerenciado `set_config` vale só na sessão e `ALTER DATABASE ... SET app.*` exige superusuário. Depois de aplicar as migrations, rode uma vez no SQL Editor, com os mesmos valores de `PAINEL_URL` e `FILA_SEGREDO` do painel:

```sql
select vault.create_secret('https://<url-publica-do-painel>', 'painel_url');
select vault.create_secret('<mesmo-valor-de-FILA_SEGREDO>', 'fila_segredo');
```

Para trocar um valor depois, use `vault.update_secret(<id>, '<novo-valor>')` com o `id` de `select id, name from vault.secrets`. Sem os dois segredos, o cron não chama o painel e registra a cada minuto o aviso `fila de envio parada: crie os segredos painel_url e fila_segredo no Supabase Vault` nos logs do Postgres (**Logs → Postgres**).

Para conferir as migrations sem Postgres instalado, rode `pnpm db:check`: ele aplica `supabase/migrations/*.sql` em ordem num Postgres em memória (PGlite) e testa a fila, os grants e o RLS do vínculo.

Para rodar o painel e os testes:

```bash
pnpm install
pnpm --filter @4zap/painel dev
pnpm test:e2e # define E2E_EMAIL e E2E_PASSWORD para o login completo; sem eles, esse teste é pulado
```

## Limitações conhecidas

- **Sandbox e regra dos 90 dias.** O sandbox também respeita a regra dos 90 dias. Depois da primeira campanha da demo, os números de `WHATSAPP_NUMEROS_TESTE` saem de toda lista limpa por 90 dias. Para repetir a demo, use números de teste novos ou um banco de demo limpo. A regra não tem exceção de propósito, porque é ela que impede contato repetido em produção.
- **"Histórico da coexistência" é um substituto.** Na aba Número, o sinal de histórico conta só os envios feitos pelo próprio 4zap, e esse número é 0 num Número recém-conectado. O `@4zap/whatsapp` não lê o histórico da coexistência da Kapso, então, na prática, só a resposta da Meta e a pergunta "novo ou usado" decidem a trajetória.
- **O limite de aquecimento é do Número.** `limite_aquecimento()` (`supabase/migrations/0009_aquecimento.sql`) é o menor limite entre as trajetórias. Hoje o 4zap usa um Número só, o do `.env`, então todas as Contas enviam pelo mesmo Número e dividem o mesmo limite. Uma Conta que responde "novo" segura a fila de todas por 8 dias. Quando cada Conta tiver o próprio Número, o limite deve passar a ser por Número.
- **Mesmo telefone em duas Contas.** Todas as Contas usam o mesmo Número. Quando um status ou uma resposta chega só com o telefone, sem o id da mensagem, e esse telefone tem Envios em mais de uma Conta, o webhook registra o evento sem atribuí-lo a nenhum Envio. Assim ele nunca marca a Conta errada. Com Envios de uma Conta só, vale o mais recente dela.
- **Releitura de Modelos quando a Meta cai.** Com a Meta fora do ar, a fila tenta reler cada Modelo no máximo a cada 15 minutos, sem derrubar o envio. O status gravado não muda até uma leitura dar certo.
- **Ordem das migrations.** As migrations 0002 em diante nunca foram aplicadas no Supabase remoto, onde só a 0001 está. Aplique todas em ordem numérica. Se algum banco já tiver uma migration de número maior que outra ainda não aplicada, o `supabase db push` só aplica com `--include-all`.

## Documentos

- [`docs/ideia.md`](docs/ideia.md): visão, riscos, sugestões e perguntas em aberto.
- [`docs/specs/2026-12-12-4zap-primeira-versao.md`](docs/specs/2026-12-12-4zap-primeira-versao.md): decisões fechadas para a primeira versão e a demo.
