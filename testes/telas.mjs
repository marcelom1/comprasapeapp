// Teste das telas no navegador (precisa do Playwright): node testes/telas.mjs
// Login, banco, Gemini e lojas são simulados; nenhum dado real é usado.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PW || import.meta.url)('playwright');
const raiz = new URL('..', import.meta.url).pathname, tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = createServer(async (q, r) => { let p = new URL(q.url, 'http://x').pathname; if (p === '/') p = '/index.html'; if (p === '/vendor/firebase.js') p = '/testes/firebase-falso.js'; try { const b = await readFile(raiz + p); r.writeHead(200, { 'Content-Type': tipos[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const url = `http://localhost:${srv.address().port}/`, nav = await chromium.launch(), pg = await (await nav.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' })).newPage(), erros = [];
pg.on('pageerror', e => erros.push(e.message)); pg.on('console', m => m.type() === 'error' && !/404|Failed to load/.test(m.text()) && erros.push(m.text()));
await pg.addInitScript(() => {
  const resp = p => { const u = new URL(p.url), j = o => JSON.stringify(o), q = u.searchParams.get('q');
    if (u.pathname === '/oauth/token') return [200, j({ access_token: 't', expires_in: 999 })];
    if (u.pathname === '/products/search' && /bro78ak|gaveteiro/i.test(q)) return [200, j({ results: Array.from({ length: 5 }, (_, n) => ({ id: 'MLB1' + n, name: `${q} modelo ${n}` })) })];
    if (u.pathname === '/products/search') return [200, j({ results: [{ id: 'MLB1', name: q + ' modelo A', pictures: [{ url: 'https://img.lojaboa.com.br/a1.jpg' }] }, { id: 'MLB2', name: q + ' modelo B', pictures: [{ url: 'https://img.lojaboa.com.br/b1.jpg' }] }] })];
    if (/items$/.test(u.pathname)) return [200, j({ results: [{ price: u.pathname.includes('MLB1') ? window.__preco || 500 : 650.5, condition: 'new', currency_id: 'BRL' }] })];
    return [404, '{}']; };
  window.Android = { version: () => '1.0.1', ready() {}, googleSignIn() { setTimeout(() => onGoogleToken('tok'), 5); }, http(id, s) { const p = JSON.parse(s); (window.__http ||= []).push(p.url); setTimeout(() => onHttp(id, ...resp(p)), 5); },
    pagina(id, s) { const u = new URL(JSON.parse(s).url); setTimeout(() => onHttp(id, ...(u.pathname === '/robots.txt' ? [404, ''] : u.hostname === 'www.fechada.com.br' ? [403, ''] : [200, '<meta property="og:site_name" content="Loja Boa"><script type="application/ld+json">{"@type":"Product","name":"Pendente de vidro <b>âmbar</b>","image":"https://img.lojaboa.com.br/a.jpg","offers":{"price":"199.90","priceCurrency":"BRL"}}</script>'])), 5); },
    compartilhado() { const t = window.__link || ''; window.__link = ''; return t; } };
});
await pg.route('https://generativelanguage.googleapis.com/**', async r => {
  const t = r.request().postData() || '', foto = t.includes('inline_data');
  if (t.includes('Anúncio 0:')) { globalThis.comparou = (globalThis.comparou || 0) + 1; return r.fulfill({ json: { candidates: [{ content: { parts: [{ text: '{"notas":{"0":0,"1":2}}' }] } }] } }); }
  if (foto && globalThis.modoFoto === 'vazia') return r.fulfill({ json: { candidates: [{ content: { parts: [{ text: '[]' }] } }] } });
  if (foto && globalThis.modoFoto === 'lenta') return;
  if (foto && globalThis.modoFoto === 'print') return r.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify([{ nome: 'Geladeira Brastemp', termo: 'geladeira Brastemp BRO78AK' }, { nome: 'Gaveteiro', termo: 'gaveteiro branco' }]) }] } }] } });
  if (foto) (globalThis.fotos ||= []).push(JSON.parse(t));
  if (globalThis.semLimite) return r.fulfill({ status: 429, json: { error: { message: 'quota' } } });
  if (t.includes('Indique os melhores produtos')) { globalThis.pediuMelhor = t; (globalThis.pedidosMelhor ||= []).push(t); const l = globalThis.melhorSemLoja ? [{ nome: 'Taça Zeta ZX999', marca: 'Zeta', modelo: 'ZX999', termo: 'taça Zeta', porque: 'Boa.' }] : [{ nome: 'Copos de <b>vidro</b> modelo A', marca: null, modelo: null, termo: 'copos vidro', porque: 'Vidro grosso aguenta o uso do dia a dia.', atencao: 'Confira se vai à lava-louças.', anuncio: 0 }, { nome: 'Copos Marca Rara RR77', marca: 'Rara', modelo: 'RR77', termo: 'copos', porque: 'Mais leves.', atencao: null, anuncio: null }]; return r.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ resumo: 'O material é o que mais importa.', produtos: l }) }] } }] } }); }
  if (t.includes('parecem repetidos')) { globalThis.revisou = (globalThis.revisou || 0) + 1; const n = nome => +(new RegExp('(\\d+): \\{\\\\"nome\\\\":\\\\"' + nome).exec(t)?.[1] ?? -1), a = n('Forno de embutir'), b = n('Fogão com forno'); return r.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(a >= 0 && b >= 0 ? [{ itens: [a, b], tipo: 'funcao', motivo: 'O fogão já tem <b>forno</b>.' }] : []) }] } }] } }); }
  const v = foto ? [{ nome: 'Espelho <b>redondo</b>', termo: 'espelho redondo preto', descricao: 'Moldura preta', quantidade: 1, comodo: 'inexistente', tipo: 'decoracao', caixa: [100, 100, 500, 500] }, { nome: 'Gabinete', termo: 'gabinete banheiro madeira', descricao: 'Duas gavetas', quantidade: 2, comodo: 'banheiro', tipo: 'xx', caixa: 'ruim' }]
    : t.includes('escreveu o que quer comprar') ? { nome: 'Geladeira inox', termo: 'geladeira inox', comodo: 'cozinha', tipo: 'eletro', alvo: 4000, quantidade: 1 } : t.includes('servem') ? { servem: [0, 1, 2, 3, 4] } : { ok: true };
  await r.fulfill({ json: { candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(v) + '\n```' }] } }] } });
});
await pg.route('https://img.lojaboa.com.br/**', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path fill="#b98" d="M1 1h7v7H1z"/></svg>' }));
await pg.route('https://api.github.com/**', r => r.fulfill({ status: 404, json: {} }));
const doc = (c, id) => pg.evaluate(([c, id]) => id ? globalThis.__docs[c]?.[id] : globalThis.__docs[c] || {}, [c, id]), ate = (f, m) => pg.waitForFunction(f, null, { timeout: 8000 }).catch(() => { throw new Error('não aconteceu: ' + m); });

await pg.goto(url);
// login recusado: o motivo aparece, nunca em silêncio
for (const [err, re] of [['cancelado', /fechou a janela/], ['cancelado: [16] Account reauth failed', /Detalhe: \[16\]/], ['x.TYPE_NO_CREDENTIAL: x', /não encontrou uma conta/], ['google 10 | x', /SHA-1/], ['google 12500 | x', /recusou o login/], ['outro erro', /Não deu para entrar: outro erro/]]) {
  await pg.evaluate(m => { Android.__login ??= Android.googleSignIn; Android.googleSignIn = () => setTimeout(() => onGoogleToken(null, m), 5); document.querySelector('#loginMsg').textContent = ''; }, err);
  await pg.click('[data-a=entrar]'); await pg.waitForFunction(() => document.querySelector('#loginMsg').textContent); assert.match(await pg.textContent('#loginMsg'), re);
}
await pg.evaluate(() => { Android.googleSignIn = Android.__login; }); await pg.click('[data-a=entrar]'); await pg.waitForSelector('.planta');
// chaves
await pg.click('#nav [data-t=ajustes]'); await pg.fill('[name=gemini]', 'AIza-chave-de-teste-1234567890'); await pg.click('#fIA .pri'); await ate(() => localStorage.getItem('compras-gemini'), 'salvar a chave');
assert.equal((await doc('config', 'chaves')).gemini, null, 'sem marcar a opção, a chave da IA não vai para o banco');
await pg.fill('[name=mlId]', '123'); await pg.fill('[name=mlSegredo]', 'segredo'); await pg.click('#fLojas .pri'); await ate(() => /Mercado Livre: funcionando/.test(document.querySelector('#rLojas')?.textContent), 'testar a loja');
await pg.click('#nav [data-t=lista]'); await pg.click('#nav [data-t=ajustes]'); assert.match(await pg.textContent('#rLojas'), /funcionando/, 'o resultado continua na tela');
// cadastro com IA e busca automática
await pg.click('#nav .mais'); await pg.fill('[name=livre]', 'geladeira inox até R$ 4.000'); await pg.click('[data-a=entender]'); await ate(() => document.querySelector('[name=nome]').value === 'Geladeira inox', 'preencher com a IA');
assert.equal(await pg.inputValue('[name=alvo]'), '4000'); await pg.click('#fi > .pri');
await ate(() => Object.values(globalThis.__docs.itens || {}).some(i => i.melhor?.preco === 500), 'buscar o preço');
let [id, it] = Object.entries(await doc('itens'))[0]; assert.equal(it.comodo, 'cozinha'); assert.equal((await doc('ofertas', id)).lista.length, 2);
// nova busca mais barata, acompanhar oferta e comprar
await pg.evaluate(() => window.__preco = 440); await pg.click('[data-a=buscar]'); await ate(() => Object.values(globalThis.__docs.itens)[0].melhor.preco === 440, 'atualizar o preço');
await pg.locator('[data-a=escolher]').nth(1).click(); await ate(() => Object.values(globalThis.__docs.itens)[0].escolhida?.id === 'MLB2', 'acompanhar a oferta');
assert.match(await pg.textContent('.melhor'), /650,50/);
await pg.click('[data-a=comprei]'); await pg.fill('#perg [name=v]', '1.234,56'); await pg.click('#pOk'); await ate(() => Object.values(globalThis.__docs.itens)[0].pago === 1234.56, 'marcar como comprado');
await pg.click('[data-a=fechar]');
// foto: separa, busca parecidos e só entra na lista o que for aprovado
await pg.click('#nav [data-t=fotos]'); const [esc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('[data-a=foto]:not([data-c])')]); await esc.setFiles(raiz + 'icon-512.png');
// a leitura roda em segundo plano: a tela fica livre, o topo mostra o andamento e o motivo da falha fica na foto
const foto1 = n => process.env.FOTO ? pg.screenshot({ path: process.env.FOTO + n + '.png' }) : null, cartao = re => pg.waitForFunction(s => new RegExp(s).test(document.querySelector('.analise')?.textContent), re.source);
globalThis.modoFoto = 'vazia'; await pg.click('#pOk'); await cartao(/não achou nenhum item/); assert.ok(!await pg.evaluate(() => document.querySelector('#folha').open), 'nada abre sozinho');
await pg.click('[data-a=analise]'); assert.match(await pg.textContent('#folha .erro'), /não achou nenhum item/); await foto1('-erro');
globalThis.modoFoto = 'lenta'; await pg.click('[data-a=lerDeNovo]'); await pg.waitForSelector('#folha .gira'); await foto1('-lendo'); await pg.click('[data-a=fechar]'); await cartao(/está separando/); assert.match(await pg.textContent('#trabalho'), /Lendo a foto/); await foto1('-cartao');
await pg.click('#nav [data-t=lista]'); assert.ok(await pg.isVisible('#trabalho')); await pg.click('#trabalho'); assert.ok(await pg.isVisible('.analise'), 'o indicador leva para as fotos');
// apagar no meio cancela, e nada volta depois
await pg.click('[data-a=analise]'); await pg.click('[data-a=apagarAnalise]'); await pg.click('#pOk'); await pg.waitForTimeout(300); assert.ok(await pg.isHidden('#trabalho')); for (const c of ['analises', 'sugestoes', 'fotos']) assert.equal(Object.keys(await doc(c)).length, 0, c);
globalThis.modoFoto = ''; globalThis.fotos = []; { const [e2] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('[data-a=foto]:not([data-c])')]); await e2.setFiles(raiz + 'icon-512.png'); }
await pg.click('#pOk'); await cartao(/2 itens/); await pg.click('[data-a=analise]'); await pg.waitForSelector('.sug'); assert.equal(await pg.locator('.sug').count(), 2); assert.equal(await pg.locator('.marca').count(), 1); assert.equal(await pg.locator('.sug h3 b').count(), 0, 'o texto da IA não vira HTML');
await ate(() => Object.values(globalThis.__docs.sugestoes).every(s => s.ofertas?.length), 'buscar parecidos'); assert.equal(Object.keys(await doc('itens')).length, 1, 'nada entra na lista sozinho');
assert.ok(globalThis.fotos[0].contents[0].parts[0].inline_data.data.length > 1000);
{ // foto em WebP, tamanho anotado e medidor em Ajustes (inclusive para foto antiga, sem o tamanho)
  const part = globalThis.fotos[0].contents[0].parts[0].inline_data, [idF, f] = Object.entries(await doc('fotos'))[0], kb = (await doc('analises', idF)).kb;
  assert.equal(part.mime_type, 'image/webp'); assert.ok(!part.data.includes(',')); assert.ok(f.img.startsWith('data:image/webp')); assert.equal(kb, Math.max(1, Math.round(f.img.length / 1024)));
  await pg.click('[data-a=fechar]'); await pg.click('#nav [data-t=ajustes]'); assert.match(await pg.textContent('#espaco'), /^1 foto ocupa menos de 0,1 MB, menos de 1% do espaço grátis/);
  await pg.click('#nav [data-t=lista]'); await pg.evaluate(async id => { const fb = await import('/vendor/firebase.js'), d = { ...globalThis.__docs.analises[id] }; delete d.kb; await fb.setDoc(fb.doc(0, 'analises', id), d); }, idF); await pg.waitForTimeout(100);
  await pg.click('#nav [data-t=ajustes]'); await ate(() => Object.values(globalThis.__docs.analises)[0].kb > 0 && /1 foto ocupa/.test(document.querySelector('#espaco')?.textContent), 'medir a foto antiga'); assert.equal((await doc('analises', idF)).kb, kb);
  await pg.click('#nav [data-t=fotos]'); await pg.click('[data-a=analise]'); await pg.waitForSelector('.sug');
}
await pg.locator('[data-a=aprovar]').first().click(); await ate(() => Object.keys(globalThis.__docs.itens).length === 2 && Object.keys(globalThis.__docs.sugestoes).length === 1, 'aprovar');
await pg.click('[data-a=verSug]'); await pg.locator('[data-a=aprovarCom]').first().click(); await ate(() => Object.keys(globalThis.__docs.itens).length === 3, 'aprovar com oferta'); assert.ok(Object.values(await doc('itens')).some(i => i.escolhida));
// link: vem do Compartilhar, cria o item e acompanha; depois entra em item que já existe; loja fechada explica
{
  await pg.evaluate(() => onAndroidBack()); const antes = Object.keys(await doc('itens')).length;
  await pg.evaluate(() => { window.__link = 'Olha: https://www.lojaboa.com.br/pendente?utm_source=x'; onCompartilhado(); }); await pg.waitForSelector('#fLink'); assert.equal(await pg.locator('#folha .oferta b').count(), 1, 'o título da página não vira HTML');
  await pg.selectOption('#fLink [name=item]', ''); await pg.fill('#fLink [name=nome]', 'Pendente'); await pg.click('#fLink .pri'); await pg.waitForSelector('#folha .oferta.minha');
  const n = Object.values(await doc('itens')).find(i => i.nome === 'Pendente'), idN = Object.entries(await doc('itens')).find(([, i]) => i.nome === 'Pendente')[0]; assert.equal(Object.keys(await doc('itens')).length, antes + 1);
  assert.deepEqual(n.links, ['https://www.lojaboa.com.br/pendente']); assert.equal(n.escolhida.preco, 199.9); assert.equal(n.melhor.loja, 'Loja Boa');
  await pg.click('[data-a=buscar]'); await ate(() => Object.values(globalThis.__docs.itens).find(i => i.nome === 'Pendente').melhor && !document.querySelector('[data-a=buscar]').disabled, 'buscar com link'); assert.equal((await doc('itens', idN)).escolhida.preco, 199.9);
  assert.deepEqual(await pg.locator('.procurar a').evaluateAll(l => l.map(a => a.textContent + ' ' + a.href)), ['Magalu https://www.magazineluiza.com.br/busca/Pendente/', 'Angeloni https://www.angeloni.com.br/eletro/Pendente?map=ft', 'Casa & Vídeo https://www.casaevideo.com.br/s?q=Pendente', 'Tok&Stok https://www.tokstok.com.br/resultado-busca/pendente', 'Leroy Merlin https://www.leroymerlin.com.br/search?term=Pendente']);
  // o app 1.0.3 não conhece as lojas novas; o 1.0.4 diz quais aceita
  const pediu = async () => { await pg.evaluate(() => { window.__http = []; }); await pg.click('[data-a=buscar]'); await pg.waitForFunction(() => window.__http.length && !document.querySelector('[data-a=buscar]').disabled); return pg.evaluate(() => window.__http.join(' ')); };
  assert.doesNotMatch(await pediu(), /obramax/); await pg.evaluate(() => { Android.lojas = () => 'www.americanas.com.br,www.obramax.com.br'; }); const v = await pediu(); assert.match(v, /obramax/); assert.doesNotMatch(v, /telhanorte/); await pg.evaluate(() => { delete Android.lojas; });
  if (process.env.FOTO) { await pg.locator('.procurar').scrollIntoViewIfNeeded(); await pg.screenshot({ path: process.env.FOTO + '1.png' }); }
  // app 1.0.5: a IA compara a foto do item com a de cada oferta
  const comp = async () => { await pg.click('[data-a=buscar]'); await pg.waitForFunction(() => !document.querySelector('[data-a=buscar]').disabled); return doc('ofertas', idN); };
  assert.equal((await comp()).lista.some(o => 'foto' in o), false, 'app antigo não compara');
  await pg.evaluate(() => { Android.imagem = (id, u) => { (window.__img ||= []).push(u); setTimeout(() => onHttp(id, 200, 'data:image/jpeg;base64,QUE='), 5); }; });
  const c1 = await comp(); assert.equal(globalThis.comparou, 1); assert.deepEqual(c1.lista.map(o => o.foto ?? null), [null, 2, 0]); assert.match(await pg.textContent('#folha summary'), /Diferentes da foto \(1\), a partir de R\$/);
  assert.match(await pg.textContent('.comfoto'), /Muito parecido com a foto/); await comp(); assert.equal(globalThis.comparou, 1, 'não compara de novo o que já tem nota');
  if (process.env.FOTO) { await pg.locator('#folha summary').last().click(); await pg.locator('#folha details').last().scrollIntoViewIfNeeded(); await pg.screenshot({ path: process.env.FOTO + '3.png' }); }
  await pg.evaluate(() => { delete Android.imagem; });
  await pg.locator('.oferta.minha [data-a=escolher]').click(); await ate(() => { const i = Object.values(globalThis.__docs.itens).find(i => i.nome === 'Pendente'); return !i.links.length && !i.escolhida; }, 'deixar de acompanhar');
  await pg.click('#folha [data-a=link]'); await pg.fill('#perg [name=u]', 'https://www.fechada.com.br/x'); await pg.click('#pOk'); await ate(() => /fechada\.com\.br bloqueia a leitura/.test(document.querySelector('#folha')?.textContent), 'explicar a loja fechada'); await pg.click('#folha .linha [data-a=fechar]');
  await pg.evaluate(() => { window.__link = 'https://www.lojaboa.com.br/pendente'; onCompartilhado(); }); await pg.waitForSelector('#fLink'); if (process.env.FOTO) await pg.screenshot({ path: process.env.FOTO + '2.png' }); await pg.selectOption('#fLink [name=item]', idN); await pg.click('#fLink .pri'); await ate(() => Object.values(globalThis.__docs.itens).find(i => i.nome === 'Pendente').links.length === 1, 'link em item que já existe');
  const p = await pg.evaluate(() => { const f = Android.pagina; delete Android.pagina; document.querySelector('#folha [data-a=link]').click(); const t = document.querySelector('#aviso').textContent; Android.pagina = f; return t; }); assert.match(p, /Atualize o app/);
  await pg.click('[data-a=fechar]'); await pg.evaluate(async id => { const fb = await import('/vendor/firebase.js'); await fb.deleteDoc(fb.doc(0, 'itens', id)); }, idN);
}
// print com o modelo exato: consulta também o Google Shopping, mesmo com ofertas de sobra; sem o modelo, poupa a busca
{
  await pg.evaluate(async () => { const fb = await import('/vendor/firebase.js'); await fb.setDoc(fb.doc(0, 'config', 'chaves'), { ...globalThis.__docs.config.chaves, serpapi: 'k' }); window.__http = []; });
  const velhas = Object.keys(await doc('analises')); await pg.click('#nav [data-t=fotos]'); globalThis.modoFoto = 'print';
  const [e3] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('[data-a=foto]:not([data-c])')]); await e3.setFiles(raiz + 'icon-512.png'); await pg.click('#pOk'); await cartao(/2 itens/); await pg.locator('.analise').first().click(); await pg.waitForSelector('.sug'); await foto1('-itens');
  await ate(() => Object.values(globalThis.__docs.sugestoes).filter(s => /Geladeira B|Gaveteiro/.test(s.nome) && s.buscado).length === 2, 'buscar o modelo');
  await pg.waitForFunction(() => document.querySelector('#trabalho').hidden); assert.equal(Object.values(await doc('analises')).filter(a => a.estado === 'pronta').length, 2);
  assert.deepEqual(await pg.evaluate(() => window.__http.filter(u => u.includes('serpapi')).map(u => new URL(u).searchParams.get('q'))), ['geladeira Brastemp BRO78AK']);
  globalThis.modoFoto = ''; await pg.click('[data-a=fechar]');
  await pg.evaluate(async velhas => { const fb = await import('/vendor/firebase.js'), D = globalThis.__docs; for (const id of Object.keys(D.analises)) if (!velhas.includes(id)) { for (const s of Object.keys(D.sugestoes)) if (D.sugestoes[s].analise === id) await fb.deleteDoc(fb.doc(0, 'sugestoes', s)); await fb.deleteDoc(fb.doc(0, 'fotos', id)); await fb.deleteDoc(fb.doc(0, 'analises', id)); } await fb.setDoc(fb.doc(0, 'config', 'chaves'), { ...D.config.chaves, serpapi: null }); }, velhas);
}
// cadastro de item com foto: escolhe entre os itens achados, não apaga o que a pessoa escreveu e guarda só o recorte do produto
{
  const manda = async () => { const [e] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('[data-a=fotoItem]:not([data-c])')]); await e.setFiles(raiz + 'icon-512.png'); };
  await pg.click('#nav .mais'); await foto1('-form'); globalThis.modoFoto = 'vazia'; await manda(); await pg.waitForSelector('[data-a=lerItemDeNovo]'); assert.match(await pg.textContent('#leitura'), /não achou/);
  globalThis.modoFoto = 'lenta'; await pg.click('[data-a=lerItemDeNovo]'); await pg.waitForSelector('#leitura .gira'); await pg.fill('[name=obs]', 'Precisa ser 220V'); await foto1('-formlendo');
  globalThis.modoFoto = ''; await manda(); await pg.waitForSelector('#perg[open]'); await pg.selectOption('#perg [name=n]', '0'); await pg.click('#pOk'); await pg.waitForFunction(() => /Preenchido/.test(document.querySelector('#leitura').textContent)); await foto1('-formpronto');
  assert.equal(await pg.inputValue('[name=nome]'), 'Espelho <b>redondo</b>'); assert.equal(await pg.inputValue('[name=termo]'), 'espelho redondo preto'); assert.equal(await pg.inputValue('[name=tipo]'), 'decoracao'); assert.equal(await pg.inputValue('[name=obs]'), 'Precisa ser 220V');
  await pg.click('#fi > .pri'); await ate(() => Object.values(globalThis.__docs.itens).some(i => i.termo === 'espelho redondo preto' && i.temFoto && i.obs === 'Precisa ser 220V' && i.melhor), 'cadastrar com a foto');
  const id = Object.entries(await doc('itens')).find(([, i]) => i.temFoto && i.obs === 'Precisa ser 220V')[0]; await pg.waitForFunction(() => document.querySelector('#trabalho').hidden);
  await pg.click('[data-a=editar]'); await pg.click('[data-a=apagarItem]'); await pg.click('#pOk'); await pg.waitForTimeout(200); assert.ok(!(await doc('itens'))[id]);
}
// repetidos: a IA confere sozinha quando a lista muda; a pessoa tira um ou mantém, e a escolha vale para sempre
{
  const poe = l => pg.evaluate(async l => { const fb = await import('/vendor/firebase.js'); for (const [id, nome] of l) await fb.setDoc(fb.doc(0, 'itens', id), { nome, termo: nome, comodo: 'cozinha', tipo: 'eletro', qtd: 1, prioridade: 2, status: 'falta', criado: 1 }); }, l);
  await pg.click('#nav [data-t=inicio]'); await poe([['r1', 'Forno de embutir'], ['r2', 'Fogão com forno'], ['r3', 'Liquidificador'], ['r4', 'Liquidificador']]);
  await pg.waitForFunction(() => /2 possíveis repetições/.test(document.querySelector('#t-inicio .faixa')?.textContent), null, { timeout: 12000 }); await foto1('-repfaixa');
  await pg.click('[data-a=verRepetidos]'); assert.equal(await pg.locator('.rep').count(), 2); assert.equal(await pg.locator('.rep .nota b').count(), 0); await foto1('-rep');
  await pg.click('[data-ids="r1 r2"]'); await pg.waitForFunction(() => document.querySelectorAll('.rep').length === 1); assert.deepEqual((await doc('config', 'geral')).mantidos, ['r1+r2']);
  await pg.click('[data-a=tirarRepetido][data-id=r4]'); await pg.click('#pOk'); await pg.waitForFunction(() => /Tudo decidido/.test(document.querySelector('.corpo').textContent)); assert.ok(!(await doc('itens')).r4 && (await doc('itens')).r1); await pg.click('#folha .corpo [data-a=fechar]');
  // anterior e próximo: a ordem é a da lista na tela, com o filtro
  await pg.click('#nav [data-t=lista]'); const nomes = await pg.locator('#lst .item .nome').allTextContents(), titulo = () => pg.textContent('#folha h2'), limpa = s => s.replace(/ \(\d+\)$/, ''); assert.ok(nomes.length >= 3);
  await pg.locator('#lst .item').first().click(); assert.ok(await pg.isDisabled('[data-v=antes]')); assert.match(await pg.textContent('.passar'), new RegExp(`1 de ${nomes.length}`)); await foto1('-passar'); await pg.click('#folha [data-a=buscar]'); await pg.waitForFunction(() => { const e = document.querySelector('#aviso'); return !e.hidden && /ofertas? encontrada|Nada encontrado/.test(e.textContent) && e.matches(':popover-open'); }); await pg.waitForFunction(() => document.querySelector('#trabalho').hidden);
  for (const n of nomes.slice(1)) { await pg.click('[data-v=depois]'); assert.equal(await titulo(), limpa(n)); } assert.ok(await pg.isDisabled('[data-v=depois]'));
  const desliza = (x1, x2) => pg.evaluate(([x1, x2]) => { const d = document.querySelector('#folha .corpo'), t = x => new Touch({ identifier: 1, target: d, clientX: x, clientY: 300 }); d.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(x1)], changedTouches: [t(x1)] })); d.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(x2)] })); }, [x1, x2]);
  await desliza(100, 300); assert.equal(await titulo(), limpa(nomes.at(-2))); await desliza(300, 100); assert.equal(await titulo(), limpa(nomes.at(-1))); await desliza(5, 300); assert.equal(await titulo(), limpa(nomes.at(-1)), 'a borda é do Android'); await pg.click('[data-a=fechar]');
  const v = globalThis.revisou; await pg.click('[data-a=repetidos]'); await pg.waitForFunction(() => /Nenhum item repetido/.test(document.querySelector('#aviso').textContent)); assert.equal(globalThis.revisou, v + 1); assert.equal(await pg.locator('#t-lista .faixa').count(), 0, 'mantidos não voltam');
  await pg.evaluate(async () => { const fb = await import('/vendor/firebase.js'); for (const id of ['r1', 'r2', 'r3']) await fb.deleteDoc(fb.doc(0, 'itens', id)); });
}
// etapas, lista básica, já temos, conferência, data da mudança e WhatsApp
{
  const antes = Object.keys(await doc('itens')).length, um = async nome => Object.entries(await doc('itens')).find(([, i]) => i.nome === nome), marca = (nome, v) => pg.click(`[aria-label="${nome}: ${v}"]`);
  await pg.evaluate(async () => { const fb = await import('/vendor/firebase.js'); await fb.setDoc(fb.doc(0, 'config', 'chaves'), { ...globalThis.__docs.config.chaves, serpapi: 'k' }); window.__http = []; });
  await pg.click('#nav [data-t=inicio]'); assert.equal(await pg.locator('.etapa').count(), 3); await pg.click('[data-a=basico]'); assert.ok(await pg.isDisabled('[data-a=porBasico]'));
  assert.equal(await pg.locator('[aria-label="Geladeira: Falta"]').count(), 0, 'a geladeira já está na lista');
  await marca('Fogão 4 bocas', 'Falta'); await marca('Copos', 'Falta'); await marca('Tábua de corte', 'Já temos'); await marca('Sofá', 'Falta'); await marca('Sofá', 'Falta');
  assert.match(await pg.textContent('[data-a=porBasico]'), /Pôr 3/); await pg.click('[data-a=porBasico]'); assert.equal(Object.keys(await doc('itens')).length, antes + 3);
  // busca o preço na hora só do que é acompanhado, e sem gastar o Google Shopping
  await ate(() => Object.values(globalThis.__docs.itens).some(i => i.nome === 'Fogão 4 bocas' && i.melhor && i.precoEm), 'preço do item da lista básica'); await pg.waitForFunction(() => document.querySelector('#trabalho').hidden);
  assert.ok((await um('Copos'))[1].precoEm, 'as miudezas também'); assert.equal(await pg.evaluate(() => window.__http.filter(u => u.includes('serpapi')).length), 0);
  const [idF, fogao] = await um('Fogão 4 bocas'); assert.deepEqual([fogao.status, fogao.prioridade, fogao.comodo, fogao.acompanhar], ['falta', 1, 'cozinha', true]); assert.equal((await um('Copos'))[1].acompanhar, false); assert.equal((await um('Tábua de corte'))[1].status, 'tenho');
  await pg.click('[data-a=etapa][data-id="1"]'); assert.equal(await pg.locator('#lst .item').count(), 2); const zap = decodeURIComponent(await pg.getAttribute('[data-zap]', 'href')); assert.match(zap, /^https:\/\/wa\.me\/\?text=Lista do apê/); assert.match(zap, /- Copos \(6\)/); assert.doesNotMatch(zap, /R\$/);
  await pg.click(`#lst [data-id="${idF}"]`); await pg.locator('.conferir input').nth(1).click(); await ate(() => Object.values(globalThis.__docs.itens).some(i => i.conferido?.includes('gas')), 'conferir'); await pg.waitForFunction(() => /1 de 2/.test(document.querySelector('.conferir').textContent));
  await pg.click('[data-a=editar]'); await pg.fill('[name=alvo]', '1000'); assert.ok(await pg.isChecked('[name=acompanhar]')); await pg.uncheck('[name=acompanhar]'); await pg.click('#fi > .pri'); await ate(() => Object.values(globalThis.__docs.itens).some(i => i.alvo === 1000 && i.acompanhar === false && i.conferido.length === 1), 'editar sem perder a conferência'); await pg.click('[data-a=fechar]');
  await pg.click('#nav [data-t=inicio]'); await pg.click('[data-a=planejar]'); const d = new Date(); d.setDate(d.getDate() + 125); const data = d.toLocaleDateString('sv-SE');
  await pg.fill('#perg [name=data]', data); await pg.fill('#perg [name=guardado]', '300'); await pg.click('#pOk'); await ate(() => globalThis.__docs.config.geral?.plano?.guardado === 300, 'guardar o plano'); await pg.waitForFunction(() => /R\$\s772 por mês/.test(document.querySelector('.faixa')?.textContent));
  await pg.click('[data-a=etapa][data-id="1"]'); await pg.click(`#lst [data-id="${idF}"]`); await pg.click('[data-a=jaTemos]'); await ate(() => Object.values(globalThis.__docs.itens).some(i => i.nome === 'Fogão 4 bocas' && i.status === 'tenho'), 'já temos'); await pg.waitForFunction(() => /já têm/.test(document.querySelector('.melhor').textContent)); assert.equal(await pg.locator('.conferir').count(), 0); await pg.click('[data-a=fechar]');
  // atualizar todos: inclui os que estão fora da atualização semanal, mas o Google só para os acompanhados
  await pg.evaluate(async id => { const fb = await import('/vendor/firebase.js'); await fb.setDoc(fb.doc(0, 'itens', id), { precoEm: '2020-01-01' }, { merge: true }); window.__http = []; }, (await um('Copos'))[0]);
  await pg.click('#nav [data-t=ajustes]'); await pg.click('#t-ajustes [data-a=todos]'); await pg.waitForFunction(() => /Preços atualizados: \d+ de \d+ itens com oferta/.test(document.querySelector('#aviso').textContent)); assert.notEqual((await um('Copos'))[1].precoEm, '2020-01-01');
  { const g = await pg.evaluate(() => window.__http.filter(u => u.includes('serpapi')).map(u => new URL(u).searchParams.get('q'))); assert.ok(g.length > 0 && !g.includes('Copos')); }
  // lojas fora do ar: tenta de novo, e o motivo fica na Lista; com o app fora da tela, espera em vez de falhar; e o que faltava continua ao abrir
  {
    const total = Object.values(await doc('itens')).filter(i => i.status === 'falta').length; await pg.waitForFunction(() => document.querySelector('#trabalho').hidden);
    await pg.evaluate(() => { window.__volta = Android.http; window.__pagina = Android.pagina; window.__n = 0; Android.http = id => { window.__n++; setTimeout(() => onHttp(id, 0, ''), 1); }; window.__st = window.setTimeout; window.setTimeout = (f, ms, ...a) => window.__st(f, ms >= 2500 && ms <= 12000 ? 5 : ms, ...a); });
    await pg.click('#t-ajustes [data-a=todos]'); await pg.click('#nav [data-t=lista]'); await pg.waitForFunction(() => /sem resposta das lojas/.test(document.querySelector('#lst .faixa')?.textContent)); assert.match(await pg.textContent('#lst .faixa'), /não respondeu/); await foto1('-semresposta');
    await pg.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); Android.http = window.__volta; window.__http = []; }); await pg.click('[data-a=tentarFila]'); await pg.waitForTimeout(400);
    assert.equal(await pg.evaluate(() => window.__http.length), 0, 'fora da tela, espera'); assert.match(await pg.textContent('#lst'), /Buscando o preço/); assert.equal(JSON.parse(await pg.evaluate(() => localStorage.getItem('compras-fila'))).l.length, total);
    // com o app novo (Android.trabalho), a mesma fila anda mesmo fora da tela, e o resultado vai para a notificação
    await pg.evaluate(() => { window.__trab = []; window.__not = []; Android.trabalho = t => window.__trab.push(t); Android.ativo = () => true; Android.notificar = t => window.__not.push(t); }); await pg.waitForFunction(() => window.__not.some(t => /Preços atualizados/.test(t)) && window.__trab.at(-1) === ''); assert.ok(await pg.evaluate(() => window.__trab.some(t => /^Preços, \d+ de \d+$/.test(t)) && window.__http.length > 0));
    await pg.evaluate(() => { delete Android.trabalho; delete Android.ativo; delete Android.notificar; delete document.hidden; window.setTimeout = window.__st; }); await pg.waitForFunction(() => document.querySelector('#trabalho').hidden && !/não responderam|Buscando o preço/.test(document.querySelector('#lst').textContent)); assert.equal(await pg.evaluate(() => localStorage.getItem('compras-fila')), null);
  }
  // ignorar um anúncio e usar outro como referência
  {
    const [idC] = await um('Copos'), it = () => doc('itens', idC), vis = () => pg.locator('#folha .oferta .t').allTextContents(); await pg.click('#nav [data-t=lista]'); await pg.locator('.item', { hasText: 'Copos' }).click(); await pg.waitForSelector('#folha [data-a=ignorar]');
    const n = (await vis()).length; assert.equal(n, 2); await pg.locator('#folha .oferta').first().scrollIntoViewIfNeeded(); await foto1('-anuncios');
    await pg.locator('#folha [data-a=ignorar]').first().click(); await ate(() => /Ignorados \(1\)/.test(document.querySelector('.ignorados')?.textContent) && document.querySelectorAll('#folha .oferta').length === 1, 'ignorar o anúncio'); assert.equal((await it()).melhor.preco, 650.5);
    await pg.click('[data-a=buscar]'); await pg.waitForFunction(() => !document.querySelector('[data-a=buscar]').disabled); assert.equal((await vis()).length, 1, 'não volta na próxima busca'); assert.equal((await it()).melhor.preco, 650.5);
    await pg.click('.ignorados summary'); await foto1('-ignorados'); await pg.click('[data-a=mostrarDeNovo]'); await ate(() => !document.querySelector('.ignorados'), 'desfazer');
    await pg.click('[data-a=buscar]'); await pg.waitForFunction(() => !document.querySelector('[data-a=buscar]').disabled); assert.equal((await it()).melhor.preco, 440);
    await pg.evaluate(() => { window.__http = []; }); await pg.locator('#folha .oferta', { hasText: 'modelo B' }).locator('[data-a=iguais]').click(); await pg.waitForSelector('#perg[open]'); assert.equal(await pg.inputValue('#perg [name=termo]'), 'Copos modelo B'); await foto1('-iguais'); await pg.fill('#perg [name=termo]', 'copos modelo'); await pg.click('#pOk');
    await pg.waitForFunction(() => /parecido/.test(document.querySelector('#aviso').textContent)); const x = await it(); assert.equal(x.modelo.id, 'MLB2'); assert.equal(x.termo, 'Copos', 'o pedido original fica guardado'); assert.equal(x.melhor.preco, 440); assert.ok((await pg.evaluate(() => window.__http)).some(u => /q=copos(\+|%20)modelo/.test(u)));
    assert.match(await pg.textContent('.ref'), /copos modelo/); await pg.locator('.ref').scrollIntoViewIfNeeded(); await foto1('-referencia');
    await pg.click('[data-a=tirarRef]'); await ate(() => !document.querySelector('.ref'), 'tirar a referência'); await pg.waitForFunction(() => document.querySelector('#trabalho').hidden); assert.equal((await it()).modelo, null);
    // a IA indica os melhores: nada muda se nenhuma loja tiver; se tiver, a busca segue só eles
    globalThis.melhorSemLoja = true; await pg.click('#folha [data-a=melhorIA]'); await foto1('-melhor'); await pg.fill('#perg [name=pedido]', 'cabe na prateleira'); await pg.click('#pOk'); await pg.waitForFunction(() => /nenhuma loja consultada tem agora/.test(document.querySelector('#aviso').textContent)); assert.ok(!(await it()).escolhas); assert.equal((await it()).melhor.preco, 440); assert.match(await pg.textContent('.escolhas'), /Zeta ZX999[\s\S]*Procurar no Google[\s\S]*continua pelo nome/, 'a opinião fica no item'); await foto1('-semloja'); assert.match(globalThis.pediuMelhor, /cabe na prateleira/); assert.equal(globalThis.pedidosMelhor.length, 2, 'pede outros uma vez'); assert.match(globalThis.pedidosMelhor[1], /as lojas não têm agora[\s\S]*ZX999/); assert.ok(!globalThis.pedidosMelhor.some(t => /modelo B/.test(t)), 'não mostra os anúncios à IA'); globalThis.melhorSemLoja = false;
    await pg.evaluate(() => { window.__http = []; }); await pg.click('#folha [data-a=melhorIA]'); await pg.selectOption('#perg [name=modo]', 'anuncios'); await pg.click('#pOk'); await pg.waitForFunction(() => /vidro/.test(document.querySelector('.escolhas')?.textContent)); assert.equal((await it()).opiniao, null); assert.match(globalThis.pediuMelhor, /modelo B/, 'na outra opção ela vê'); assert.match(await pg.textContent('.escolhas'), /a partir dos anúncios encontrados/); { const x = await it(); assert.equal(x.escolhas.lista.length, 2); assert.equal(x.melhor.preco, 440); assert.equal(x.termo, 'Copos'); }
    assert.equal(await pg.evaluate(() => window.__http.filter(u => u.includes('serpapi')).length), 1, 'uma busca do Google'); assert.match(await pg.textContent('.escolhas'), /<b>vidro<\/b>[\s\S]*Vidro grosso[\s\S]*Nenhuma loja consultada tem este agora/); await pg.waitForFunction(() => document.querySelector('#trabalho').hidden); await pg.evaluate(() => document.querySelector('.escolhas').scrollIntoView()); await foto1('-escolhas');
    await pg.click('[data-a=buscar]'); await pg.waitForFunction(() => !document.querySelector('[data-a=buscar]').disabled); assert.ok((await it()).escolhas); assert.ok(await pg.evaluate(() => window.__http.some(u => /q=copos(\+|%20)vidro/.test(u))));
    await pg.click('.escolhas [data-a=tirarRef]'); await ate(() => !document.querySelector('.escolhas'), 'voltar à busca pelo nome'); await pg.waitForFunction(() => document.querySelector('#trabalho').hidden); await pg.click('#folha header [data-a=fechar]'); await pg.click('#nav [data-t=ajustes]');
  }
  // a IA escolhe para todos, em fila e sem o Google; o resultado fica reunido na Lista
  {
    const falta = async () => Object.values(await doc('itens')).filter(i => i.status === 'falta'); await pg.click('#nav [data-t=lista]'); await pg.evaluate(() => { window.__http = []; }); await pg.click('#lst [data-a=melhorTodos]'); assert.match(await pg.textContent('#perg [name=quais] option'), /^Todos os itens/); await foto1('-todos'); await pg.click('#pOk');
    await pg.waitForFunction(() => /A IA escolheu para \d+ ite/.test(document.querySelector('#aviso').textContent)); const l = await falta(), com = l.filter(i => i.escolhas); assert.ok(com.length >= 2); assert.ok(l.every(i => i.escolhas || i.opiniao || i.modelo || i.escolhida || i.links?.length)); assert.equal(await pg.evaluate(() => window.__http.filter(u => u.includes('serpapi')).length), 0);
    assert.equal(await pg.locator('#folha .escolha').count(), l.filter(i => i.escolhas || i.opiniao).length); await foto1('-escolhastodos');
    // nome de loja comprido não pode espremer o nome do item, em nenhuma das listas
    { const largo = () => pg.evaluate(() => [...document.querySelectorAll('.item')].filter(b => b.offsetParent).map(b => [b.querySelector('.nome').parentElement.clientWidth, b.scrollWidth - b.clientWidth])), certo = async () => { const l = await largo(); assert.ok(l.length && l.every(([w, sobra]) => w > 120 && sobra <= 0), JSON.stringify(l)); };
      await pg.evaluate(async () => { const fb = await import('/vendor/firebase.js'); for (const [id, i] of Object.entries(globalThis.__docs.itens)) if (i.escolhas) await fb.setDoc(fb.doc(0, 'itens', id), { melhor: { ...i.melhor, preco: 12345.67, loja: 'WebContinental, Casa Sul Materiais e Utilidades Domésticas LTDA' } }, { merge: true }); }); await pg.waitForFunction(() => /Casa Sul/.test(document.querySelector('#folha').textContent)); await certo(); await foto1('-lojalonga'); await pg.click('#folha header [data-a=fechar]'); await certo(); assert.match(await pg.locator('#lst .item', { hasText: 'Copos' }).locator('.preco').textContent(), /^R\$\s74\.074R\$\s12\.346 cada$/, 'total e unitário'); await foto1('-listalonga'); await pg.click('#nav [data-t=inicio]'); await foto1('-iniciolongo'); await pg.click('#nav [data-t=lista]'); await pg.click('#lst [data-a=verEscolhas]'); }
    await pg.locator('#folha .escolha .item').first().click(); await pg.waitForSelector('#folha .escolhas'); await foto1('-item'); assert.equal(await pg.evaluate(() => onAndroidBack()), true); assert.equal(await pg.textContent('#folha h2'), 'Análises da IA', 'voltar leva às escolhas'); await pg.click('#folha header [data-a=fechar]');
    assert.match(await pg.textContent('#lst'), /Analisar todos com a IA[\s\S]*Ver análises \(\d+\)[\s\S]*Escolha da IA, /); await foto1('-listaia');
    assert.ok(com.every(i => i.escolhas.livre)); await pg.click('#lst [data-a=verEscolhas]'); await pg.click('#folha [data-a=melhorTodos]'); { const q = com[0].escolhas.quando; await pg.click('#pOk'); await pg.waitForFunction(q => Object.values(globalThis.__docs.itens).filter(i => i.escolhas).every(i => i.escolhas.quando > q) && document.querySelector('#trabalho').hidden, Math.max(...com.map(i => i.escolhas.quando))); } await pg.click('#folha header [data-a=fechar]');
    // limite do Gemini: para, conta o motivo e guarda o que já foi feito; o toque seguinte continua
    await pg.evaluate(async () => { const fb = await import('/vendor/firebase.js'); for (const [id, i] of Object.entries(globalThis.__docs.itens)) if (i.escolhas) await fb.setDoc(fb.doc(0, 'itens', id), { escolhas: null }, { merge: true }); window.__st = window.setTimeout; window.setTimeout = (f, ms, ...a) => window.__st(f, ms === 45000 ? 5 : ms, ...a); }); await pg.waitForSelector('#lst [data-a=melhorTodos]');
    globalThis.semLimite = true; await pg.click('#lst [data-a=melhorTodos]'); await pg.click('#pOk'); await pg.waitForFunction(() => /A IA parou antes do fim[\s\S]*limite grátis/.test(document.querySelector('#folha').textContent)); globalThis.semLimite = false; await foto1('-limite'); { const p = JSON.parse(await pg.evaluate(() => localStorage.getItem('compras-pendentes'))); assert.ok(p.length >= 2 && p.every(x => x.ia)); }
    await pg.click('#folha [data-a=continuarIA]'); await pg.waitForFunction(() => document.querySelector('#trabalho').hidden && /À venda agora/.test(document.querySelector('#folha').textContent) && !/parou antes/.test(document.querySelector('#folha').textContent)); await pg.evaluate(() => { window.setTimeout = window.__st; }); assert.equal(await pg.evaluate(() => localStorage.getItem('compras-pendentes')), null); await pg.click('#folha header [data-a=fechar]');
    await pg.evaluate(async () => { const fb = await import('/vendor/firebase.js'); for (const [id, i] of Object.entries(globalThis.__docs.itens)) await fb.setDoc(fb.doc(0, 'itens', id), { escolhas: null, opiniao: null }, { merge: true }); });
  }
  // exportar com links e valores
  {
    await pg.click('#nav [data-t=lista]'); await pg.click('#lst [data-a=exportar]'); assert.match(await pg.textContent('#exInfo'), /precisa da versão nova/); await pg.selectOption('#fEx [name=formato]', 'texto'); assert.ok(await pg.isVisible('[data-a=exCopiar]')); await pg.click('#folha header [data-a=fechar]');
    await pg.evaluate(() => { window.__env = []; Object.assign(Android, { enviarArquivo: (...a) => window.__env.push(['mandar', ...a]), salvarArquivo: (...a) => window.__env.push(['salvar', ...a]), enviarTexto: t => window.__env.push(['texto', t]) }); });
    await pg.click('#lst [data-a=exportar]'); await foto1('-exportar'); assert.match(await pg.textContent('#exInfo'), /\d+ ite[\s\S]*R\$/); await pg.click('[data-a=exMandar]'); await pg.click('[data-a=exSalvar]'); await pg.selectOption('#fEx [name=formato]', 'html'); await pg.click('[data-a=exSalvar]'); await pg.selectOption('#fEx [name=formato]', 'texto'); await pg.click('[data-a=exMandar]');
    const env = await pg.evaluate(() => window.__env); assert.deepEqual(env.map(e => e[0]), ['mandar', 'salvar', 'salvar', 'texto']); assert.match(env[0][1], /^lista-do-ape-\d{4}-\d\d-\d\d\.xlsx$/); assert.equal(Buffer.from(env[0][2], 'base64').subarray(0, 2).toString(), 'PK'); assert.match(Buffer.from(env[2][2], 'base64').toString(), /mercadolivre\.com\.br\/p\//); assert.match(env[3][1], /Total: R\$/);
    await pg.evaluate(() => { for (const k of ['enviarArquivo', 'salvarArquivo', 'enviarTexto']) delete Android[k]; }); await pg.click('#folha header [data-a=fechar]');
  }
  // Ajustes continua salvando cômodos sem apagar o plano
  await pg.click('#nav [data-t=ajustes]'); await pg.locator('[data-a=salvarGeral]').first().click(); await ate(() => globalThis.__docs.config.geral.comodos?.length && globalThis.__docs.config.geral.plano?.guardado === 300, 'plano continua');
  await pg.evaluate(async () => { const fb = await import('/vendor/firebase.js'); for (const [id, i] of Object.entries(globalThis.__docs.itens)) if (['Fogão 4 bocas', 'Copos', 'Tábua de corte'].includes(i.nome)) await fb.deleteDoc(fb.doc(0, 'itens', id)); });
  await pg.click('#nav [data-t=lista]'); await pg.click('[data-a=por][data-v=comodo]');
}
// voltar do Android, apagar item e sair
assert.equal(await pg.evaluate(() => onAndroidBack()), true); await pg.click('#nav [data-t=lista]'); await pg.click('#lst .item'); await pg.click('[data-a=editar]'); await pg.click('[data-a=apagarItem]'); await pg.click('#pOk'); await ate(() => Object.keys(globalThis.__docs.itens).length === 2, 'apagar');
await pg.click('#nav [data-t=ajustes]'); await pg.click('[data-a=sair]'); await pg.waitForSelector('#login:not([hidden])');
// o app fechou no meio: ao abrir, continua a leitura e os preços desta conta, e só avisa sobre a foto interrompida da outra pessoa
{
  const mini = 'data:image/webp;base64,' + (await readFile(raiz + 'icon-192.png')).toString('base64').slice(0, 40), img = 'data:image/png;base64,' + (await readFile(raiz + 'icon-192.png')).toString('base64');
  globalThis.modoFoto = ''; await pg.evaluate(([mini, img]) => sessionStorage.setItem('semente', JSON.stringify({ fotos: { f1: { img } }, config: {}, itens: {}, avisos: {},
    analises: { f1: { em: '2027-01-03', mini, por: 'Teste', estado: 'lendo', lendoEm: 1, kb: 1 }, f2: { em: '2027-01-02', mini, por: 'Teste', estado: 'pronta', kb: 1 }, f3: { em: '2027-01-01', mini, por: 'Outra', estado: 'lendo', lendoEm: 1, kb: 1 } },
    sugestoes: { 'f2-0': { analise: 'f2', ordem: 1, nome: 'Vaso', termo: 'vaso', descricao: '', comodo: 'sala', tipo: 'decoracao', qtd: 1 } } })), [mini, img]);
  await pg.addInitScript(() => { const s = sessionStorage.getItem('semente'); if (s) globalThis.__docs = JSON.parse(s); });
  await pg.reload(); await pg.click('[data-a=entrar]'); await pg.waitForSelector('#nav:not([hidden])');
  await ate(() => globalThis.__docs.analises.f1.estado === 'pronta' && Object.values(globalThis.__docs.sugestoes).filter(s => s.analise === 'f1' && s.buscado).length === 2 && globalThis.__docs.sugestoes['f2-0'].buscado, 'continuar de onde parou');
  await pg.click('#nav [data-t=fotos]'); assert.match(await pg.locator('.analise').nth(2).textContent(), /interrompida/); assert.equal((await doc('analises', 'f3')).estado, 'lendo');
}
assert.deepEqual(erros, []); console.log('Telas: tudo certo'); await nav.close(); srv.close();
