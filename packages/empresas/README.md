# @4zap/empresas

Busca de empresas do 4zap: cliente do CNPJá (busca por CNAE, cidade/UF
e situação) e conversão da frase do público em filtros pela IA.
Vocabulário de `CONTEXT.md` (Empresa, Busca de empresas); nenhum tipo
do CNPJá sai daqui. Só o painel consome este pacote.

## O que faz

- `ClienteCnpja.pesquisar(filtros)`: pesquisa em
  `GET /v2/establishments` do CNPJá com atividade principal
  (`primaryActivity.code.in`), situação (`status.code.in`,
  padrão só ativas), UF (`address.state.in`), município por código
  IBGE (`address.municipality.in`; o nome da cidade vira código pela
  API de localidades do IBGE, em `src/ibge.ts`) e telefones móveis
  (`phones.type.code.some=MOBILE`). Pagina por cursor, deduplica pelo
  CNPJ e devolve razão social, atividade, cidade/UF, situação e
  celular em E.164 do Brasil (só celular; fixo é descartado). Com
  `cursor` (validado por `ehCursorCnpjaValido`), pede só o cursor ao
  CNPJá e devolve `nextCursor` quando há próxima página.
- MEI (`ehMei` de cada empresa, em `src/mei.ts`): `true` para optante
  do SIMEI (`company.simei.optant`); sem o SIMEI, a natureza jurídica
  (`company.nature.id`) 213-5, Empresário Individual, conta como MEI e
  qualquer outra natureza como não MEI; sem nenhum dos dois, `null`
  (MEI não checado), e a lista limpa do painel mostra quantas ficaram
  assim.
  **Suposições, sem resposta real gravada:** os nomes e o formato
  desses campos vêm da documentação de consulta de CNPJ do CNPJá; a
  pesquisa (`/v2/establishments`) pode não trazer o SIMEI, e nem todo
  Empresário Individual é MEI. A fixture `test/fixtures/busca-mei.json`
  foi montada à mão nesse formato. As respostas gravadas da pesquisa
  (`busca-pagina-*.json`) não trazem nenhum dos dois campos, só
  `company.size`, que não distingue MEI.
- Ritmo: o cliente espaça as requisições para no máximo 5 por segundo
  (limite do plano grátis) e conta o uso estimado. A API do CNPJá não
  devolve saldo nem cota nas respostas; o consumo oficial aparece no
  painel do CNPJá (Ajustes > Consumo). `lerUso()` expõe os limites do
  plano grátis (100 consultas em tempo real e 1.000 em cache por mês)
  e a estimativa desta sessão.
- `ClienteIaFiltros.converter(frase)`: DeepSeek
  (`deepseek-v4.1-flash`) pelo OpenCode Go em
  `https://opencode.ai/zen/go/v1`, com o cabeçalho
  `x-opencode-session`, raciocínio desligado
  (`thinking: { type: 'disabled' }`), `temperature: 0`, limite de
  300 tokens de saída e teto de custo por chamada. Devolve CNAEs
  (código de 7 dígitos + descrição), cidades (nome + UF) e situações
  validadas. A pessoa confere e edita os filtros antes de buscar —
  nada roda no CNPJá a partir da frase sem essa revisão.

## Configuração

```ts
import {
  criarClienteCnpja,
  criarClienteIaFiltros,
  configuracaoCnpjaDeAmbiente,
  configuracaoIaDeAmbiente,
} from '@4zap/empresas';

const cnpja = criarClienteCnpja(configuracaoCnpjaDeAmbiente(process.env)); // CNPJA_API_KEY
const ia = criarClienteIaFiltros(configuracaoIaDeAmbiente(process.env)); // OPENCODE_GO_API_KEY
```

O fetch é injetável para testes; por padrão usa o `fetch` global.

## Custo da IA por chamada (estimativa)

Preços de pico do OpenCode Go para o `deepseek-v4.1-flash`, por milhão
de tokens: entrada US$ 0,30; saída US$ 1,20 (fora do pico, metade).
Fonte: https://opencode.ai/docs/console/go, consultado em 2026-12-14.

Chamada típica desta conversão (resposta gravada em
`test/fixtures/ia-resposta.json`): ~165 tokens de entrada e ~183 de
saída. Uma chamada real de validação em 2026-12-14 (prompt reduzido,
60 de entrada e 183 de saída, `reasoning_tokens: 0`) custou
US$ 0,00012 de lista fora do pico, coerente com a conta abaixo.

- Entrada: 165 × US$ 0,30 / 1.000.000 = US$ 0,000050
- Saída: 183 × US$ 1,20 / 1.000.000 = US$ 0,000220
- **Total estimado: ~US$ 0,00027 por chamada em horário de pico**
  (~US$ 0,00013 fora do pico), abaixo do teto de US$ 0,001 por
  chamada aplicado no código a partir dos tokens de uso da resposta.

## Limites do CNPJá que pesam no uso

A pesquisa consome consultas em cache **por registro retornado**
(mínimo de 1 por página), não por requisição: uma página de 50
empresas gasta ~50 das 1.000 consultas em cache do mês grátis. Por
isso a busca pede `limit` igual ao que a pessoa quer ver e para de
paginar ao atingir esse número. O saldo oficial só aparece no painel
do CNPJá; aqui mostramos a estimativa da sessão e os limites do
plano.

## Documentação consultada

- Pesquisa de empresas: https://cnpja.com/docs/api/cnpj-search.md
- Consulta de CNPJ (telefones, atividades): https://cnpja.com/docs/api/cnpj-lookup.md
- Limites e erros: https://cnpja.com/docs/api/limits-and-errors
- Planos e cotas: https://cnpja.com/docs/billing/plans e https://cnpja.com/pricing
- Consumo: https://cnpja.com/docs/billing/usage
- OpenCode Go (preços): https://opencode.ai/docs/console/go

## Testes

Respostas gravadas em `test/fixtures/` (formato documentado acima);
nenhum teste toca a rede.

```sh
pnpm exec vitest run packages/empresas
```
