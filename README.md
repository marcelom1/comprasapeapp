# Compras do Apê

Lista de compras de móveis, eletrodomésticos e tudo mais do apartamento, com preços de lojas brasileiras.
Mesmo esquema dos apps Academia, Finanças e Ordens de Serviço: telas no **GitHub Pages**, dados no **Firebase (Firestore)** com login Google
e um **app Android** que se atualiza sozinho.

## O que faz

- **Planta**: cada cômodo acende conforme os itens são comprados, com o que falta gastar e o orçamento de cada um.
- **Etapas**: Para mudar, Primeiro mês e Pode esperar, com quanto falta em cada uma. A etapa é o campo `prioridade` do item (1, 2 e 3).
- **Lista básica** pronta, por cômodo: a pessoa marca o que falta e o que já tem. Fica em `js/plano.js`. Os itens principais têm o preço buscado na hora, só nas lojas diretas; o Google Shopping entra com o robô. As miudezas ficam fora da atualização semanal, e o **Atualizar todos** busca o preço delas também só nas lojas diretas. Kits contam pela quantidade: um pacote com 6 cobre 6.
- **Já temos**: conta como resolvido, sem virar gasto nem gastar busca.
- **Antes de comprar**: o que conferir em cada tipo de produto (medida, voltagem, gás, elevador).
- **Até a mudança**: com a data, a margem de frete e o que já foi guardado, mostra quanto guardar por mês.
- **Itens repetidos**: quando a lista muda, a IA aponta o que parece repetido ou desnecessário e explica o motivo. A pessoa decide se tira ou mantém.
- **Lista** por cômodo, tipo ou etapa, com foto, preço máximo e quantidade. Dá para mandar no WhatsApp, sem preços, ou **exportar com links e preços**: planilha, página para imprimir ou mensagem de texto. Dentro de um item, Anterior e Próximo (ou deslizar) seguem a ordem da tela.
- **Cadastro por foto**: a IA separa os itens de um ambiente, ou lê o print de um produto numa loja, e busca parecidos. Tudo roda em segundo plano, com o andamento no topo e, no app Android, em uma notificação: continua com o app fora da tela; se o app fechar no meio, continua ao abrir. Os itens ficam em **Fotos**, fora da lista, até você aprovar.
- **Preencher com foto** no cadastro de um item: a foto do produto ou o print de uma loja preenche os campos.
- **Busca de preços** no Mercado Livre, na Shopee e em outras lojas brasileiras, com conferência da IA para tirar peças e acessórios.
- **Descobrir o melhor**: a IA indica até 3 produtos e explica por quê, sem ver os anúncios já encontrados (ou entre eles, se a pessoa preferir); o app confere quais as lojas têm e, daí em diante, a busca e o robô seguem só esses. Na Lista e em Ajustes, **Analisar todos com a IA** faz isso em fila, sem gastar o Google Shopping, e **Ver análises** reúne os resultados. É opinião da IA, sem consultar avaliações.
- **Nas ofertas de um item**: **Ignorar** esconde um anúncio (dá para desfazer em Ignorados); **Procurar iguais** faz dele a referência, e o app e o robô passam a buscar só produtos como aquele; **Acompanhar esta** segue o preço daquele anúncio.
- **Acompanhar pelo link**: na loja, use Compartilhar e escolha o Compras do Apê, ou cole o link no item.
- **Procurar também em**: botões que abrem Magalu, Angeloni, Casa & Vídeo, Philco, Tok&Stok e Leroy Merlin no navegador, com a busca do item pronta. O robô não faz busca nessas lojas. Conferido em 30/12/2026: o link de produto da Philco funciona no robô; o do Angeloni também (31/12/2026); o Magalu recusa robôs e só aparece pelo Google Shopping; o da Casa & Vídeo é bloqueado, e a página de busca dela só carrega os produtos por endereços que o robots.txt parece proibir.
- **Atualização semanal** automática, com histórico e aviso de queda de preço dentro do app.
- Abre sem internet e tem uma demonstração com dados inventados (`?demo`).

## De onde vêm os preços

| Fonte | Como | Limite |
|---|---|---|
| Mercado Livre | API oficial de catálogo | não mostra anúncios fora do catálogo |
| Shopee | API oficial de afiliados | depende da aprovação do cadastro de afiliado |
| Americanas, Telhanorte, Compra Certa, Brastemp, Consul, Electrolux, Obramax, WebContinental, Lojas MM, Oster, Cadence, Karsten, Preçolândia, Sam's Club (preço de sócio), Casa Tema, Zona Criativa, Docol, Altenburg, Döhler, Teka, Trussardi, Panasonic, Elgin, Esmaltec, KitchenAid, Walita, Multilaser, WAP | busca pública da própria loja (plataforma VTEX), sem chave | só entram lojas cujo robots.txt permite; ver `js/lojas.js` |
| Qualquer loja, pelo link | lê o preço que a página publica (JSON-LD), só do produto que você escolheu | lojas que bloqueiam ou pedem para robôs não lerem ficam de fora |
| Outras lojas | Google Shopping do Brasil, pela SerpApi | plano grátis de 250 buscas por mês; o robô usa toda semana com até 25 itens; acima disso, a cada 15 dias. Quando vem pouca oferta, tenta uma segunda busca com outro nome do produto (geladeira e refrigerador) |

A IA (Gemini) nunca informa preço: só lê fotos, entende pedidos, confere títulos e compara a foto do item com a de cada oferta (as de aparência diferente vão para o fim e não contam como melhor preço). Frete, cupom e Pix podem mudar o valor na loja.

## Dados e chaves

- Projeto Firebase `compras-dados`. Só as contas listadas nas **regras do Firestore** leem e gravam. Os valores de `js/config.js` não são secretos.
- Chave do **Gemini**: fica no aparelho; só vai para o banco se a opção do robô for marcada em Ajustes.
- Chaves das **lojas**: ficam em `config/chaves`, no Firestore, para o celular e o robô usarem as mesmas. Não entram no backup nem neste repositório.
- Fotos vão comprimidas para o Firestore (cada documento aceita até 1 MiB), então não precisa do plano pago.

## O que falta configurar (uma vez)

1. **Settings → General → Change visibility → Public**, e **Settings → Pages → Deploy from a branch → main / (root)**.
2. **Settings → Secrets and variables → Actions**: `ANDROID_KEYSTORE_B64` e `ANDROID_KEYSTORE_PASSWORD`. Depois, em **Actions → Gerar APK Android → Run workflow**.
3. Repositório **privado** `compras-robo` com o arquivo `robo/compras-robo.yml` em `.github/workflows/semanal.yml` e o segredo `FIREBASE_SERVICE_ACCOUNT`
   (Firebase → Configurações do projeto → Contas de serviço → Gerar nova chave privada; cole o conteúdo do arquivo).
4. No app, em **Ajustes**: chave do Gemini e das lojas.

## Testes

```
npm test                 # busca de preços, histórico e robô (sem internet)
node testes/telas.mjs    # telas no navegador, precisa do Playwright; tudo simulado
```
