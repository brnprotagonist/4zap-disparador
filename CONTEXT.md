# Glossário do domínio — 4zap

## 4zap

Painel de disparo de mensagens pelo WhatsApp oficial, com busca de empresas por CNPJ. O nome é provisório.

## Conta

Negócio que usa o 4zap. Na primeira versão existe uma Conta só, com um login. Dados de uma Conta nunca atravessam para outra.

## Número

Número de WhatsApp da Conta, ligado à Kapso por coexistência. O app WhatsApp Business continua funcionando no celular.

## Coexistência

Modo em que o mesmo Número funciona no app WhatsApp Business e na API oficial ao mesmo tempo. As respostas feitas no app não passam pelo painel.

## Número novo

Número com pouco uso, detectado por três sinais: pouco histórico na coexistência, dados da Meta sem qualidade medida e a resposta da pessoa na conexão. Um Número novo segue a Trajetória de aquecimento.

## Trajetória de aquecimento

Sequência de etapas que um Número novo cumpre antes de disparar para empresas novas: uso humano no app, conexão, primeiro disparo para clientes atuais e Degraus. Cada etapa só abre quando a anterior termina.

## Degrau

Quantidade máxima de empresas por dia numa fase da Trajetória: 30, 60, 120 e 250. O painel sobe um Degrau com qualidade verde e mais de 10% de respostas, e desce um Degrau com qualidade amarela.

## Empresa

Pessoa jurídica encontrada pela busca por CNPJ ou importada por planilha. Tem CNPJ, razão social, nome fantasia, atividade, cidade e celular.

## Busca de empresas

Filtro do painel. A pessoa descreve o público numa frase, a IA converte em atividades (CNAE) e cidades, e a pessoa confere antes de buscar no CNPJá.

## Lista limpa

Resultado da busca depois dos filtros de proteção: só empresas ativas e com celular, sem MEI, sem telefone repetido em vários CNPJs, sem quem recebeu nos últimos 90 dias e sem quem está em Não aceitou contato. A exclusão por Envio olha o celular atual e a própria Empresa, então trocar de celular não libera quem já recebeu ou não aceitou contato.

## Não aceitou contato

Lista de Empresas que nunca mais entram numa campanha, mesmo que troquem de celular: entra quem recebe o erro 131050, quem responde "sair", "parar", "não tenho interesse" ou algo parecido, e a Empresa que já recebeu num telefone que está na lista.

## Modelo

Mensagem pré-aprovada pela Meta, com categoria marketing ou utilidade. O primeiro contato sempre usa um Modelo.

## Balão

Uma mensagem entregue no WhatsApp. Foto com texto na legenda é um Balão só. Cada Balão de marketing é cobrado separado.

## Campanha

Disparo de um ou mais Modelos para uma lista de Empresas, com quantidade, Balões e Ritmo definidos antes do envio. Vira concluída quando tem ao menos um Envio e nenhum na fila, enviando ou incerto.

## Rodada

Conjunto de até 250 Empresas de uma Campanha.

## Ritmo

Configuração da Campanha que divide uma Rodada em dias e define quantas Empresas saem por dia. O envio sai só de segunda a sexta, exceto feriados nacionais, das 9h às 17h, espalhado ao longo do dia. Começando dentro da janela, o primeiro dia recebe só a fração do teto que cabe no tempo restante, espalhada do início até as 17h.

## Envio

Uma tentativa de entregar os Balões de uma Campanha a uma Empresa. Tem status: na fila, enviado, entregue, lido, falhou, respondeu ou não enviado (modo teste).

## Resposta

Mensagem que a Empresa manda depois de um Envio. Aparece no painel só para leitura. Quem responde é a pessoa, pelo app.

## Qualidade

Classificação que a Meta dá ao Número e a cada Modelo: verde, amarela ou vermelha. Ela mede bloqueios e denúncias dos últimos dias.

## Modo sandbox

Modo de teste (`KAPSO_MODO=sandbox`) em que o painel envia imagem e texto livres pelo número de teste da Kapso, só para `WHATSAPP_NUMEROS_TESTE`. As outras Empresas ficam como "não enviado (modo teste)".

## Rótulos do painel

A tela usa rótulos próprios: Disparos (Campanha), Operações (Lista), Mensagens (Modelo), prontas (Lista limpa) e bloqueados (Não aceitou contato). O código mantém os termos deste glossário. A tabela completa está em `docs/product/painel-novo/README.md`.
