# Instruções para o Claude

- O app se chama **Compras do Apê**. Segue o modelo do Academia e do Finanças: telas no GitHub Pages (`main`), dados no Firestore (projeto `compras-dados`), app Android em `android/` (pacote `br.marcelo.compras`).
- Ao mudar arquivos das telas, aumente a versão do cache em `sw.js` (`compras-vN`).
- `js/precos.js`, `js/lojas.js` e `js/ia.js` são usados pelo app **e** pelo robô (`robo/robo.mjs`, no Node): não usar nada do navegador neles.
- Preço só vem das APIs das lojas, nunca da IA nem da busca do Google dentro do Gemini (os termos não deixam guardar esses resultados).
- Loja direta nova (`DIRETAS`, em `js/lojas.js`): antes, conferir se o robots.txt dela permite `/api/catalog_system`. Não contornar bloqueio nem CAPTCHA, e manter o nome do app no User-Agent.
- Loja nova em `precos.js` ou `lojas.js` precisa entrar também na lista `LOJAS` do `MainActivity.java`, que só deixa a página falar com esses endereços.
- O robô roda no repositório privado `compras-robo`, que baixa o código daqui. Os registros não podem mostrar itens, preços ou chaves.
- A chave do APK tem o alias `compras`; não trocar, senão as atualizações não instalam por cima. Nunca gravar a chave neste repositório.
- Este repositório é público: nenhum dado, e-mail autorizado ou chave aqui.
- Rodar `npm test` e `node testes/telas.mjs` antes de publicar.
