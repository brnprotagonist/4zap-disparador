# Painel novo (desenho aprovado)

Exportado do Claude Design em 2026-12-27. O Brian entregou este desenho como o novo painel.

- `Pulso.dc.html`: todas as telas e todos os pop-ups. A marcação vem antes do `<script type="text/x-dc">`; a lógica de exemplo vem dentro dele.
- `pulso.css`: o design system (`--ui-*`, `.ui-*`, `.app-*`, `.mobile-*`). O tema usado é o `azul`.

Os dados do arquivo são fictícios (Aurora Embalagens, preços, datas). O painel usa os dados reais da Conta.

## Rótulos

O desenho muda os rótulos da tela. O código, as rotas e o banco mantêm os termos de `CONTEXT.md`.

| Rótulo na tela | Termo do domínio | Rota |
| --- | --- | --- |
| Hoje | resumo do dia e pendências | `/hoje` |
| Disparos | Campanha | `/campanhas` |
| Operações | Lista (e Busca de empresas) | `/listas` |
| Mensagens | Modelo | `/modelos` |
| Respostas | Resposta | `/respostas` |
| Número | Número | `/numero` |
| Bloqueadas, bloqueados | Não aceitou contato | dentro de `/listas` |
| prontas | Lista limpa | dentro de `/listas` |
