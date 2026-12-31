// Testes da busca de preços e do robô, com lojas e banco simulados: node --test testes/precos.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { daMao, daEscolha, termoDoTitulo, outraMedida, comReferencia, ignorada, porEmbalagem, vezes, buscaPreco, outroNome, temModelo, avisoVale, numero, ofertaServe, filtrar, buscarOfertas, consolidar, conferirCom, compararCom, fontesProntas, resumirErros } from '../js/precos.js';
import { DIRETAS, acharLink, lerLink, lerPagina, ofertaVtex, ondeProcurar, robotsPermite } from '../js/lojas.js';
import { BASICO, contaMudanca, etapaDe, jaCoberto, oQueConferir, textoLista, assinatura, paresDe, repetidosParaDecidir } from '../js/plano.js';
import { TIPOS, COMODOS } from '../js/config.js';
import { linhas, planilha, pagina, texto, somar } from '../js/exportar.js';
import { escolherMelhores, conferirOfertas, extrairJson, compararFoto, perguntar, separarItens, acharRepetidos } from '../js/ia.js';
import { passar, abrirBanco, paraFs, deFs, semanaPar } from '../robo/robo.mjs';

const of = (titulo, preco, x = {}) => ({ fonte: 'google', id: titulo, titulo, preco, loja: 'Magalu', link: 'https://www.magazineluiza.com.br/x', ...x });
const chaves = { mlId: '1', mlSegredo: 'a', shopeeId: '2', shopeeSegredo: 'b', serpapi: 'c' };

test('lê preços em formato brasileiro', () => {
  assert.equal(numero('R$ 1.299,90'), 1299.9); assert.equal(numero('1.299'), 1299); assert.equal(numero('1299.90'), 1299.9);
  assert.equal(numero('4000'), 4000); assert.equal(numero(''), null); assert.equal(numero(null), null);
});
test('aceita o produto e recusa peça, acessório, usado e loja de fora', () => {
  const g = { nome: 'Geladeira inox', termo: 'geladeira inox frost free' };
  assert.ok(ofertaServe(g, of('Geladeira Consul Frost Free Inox 342L', 3000)));
  assert.ok(!ofertaServe(g, of('Borracha geladeira inox frost free', 90)));
  assert.ok(!ofertaServe(g, of('Adesivo para geladeira inox', 90)));
  assert.ok(!ofertaServe(g, of('Geladeira inox frost free usada', 900)));
  assert.ok(!ofertaServe(g, of('Fogão inox 4 bocas', 900)));
  assert.ok(!ofertaServe(g, of('Geladeira inox frost free', 900, { loja: 'AliExpress' })));
  assert.ok(!ofertaServe(g, of('Geladeira inox frost free', 900, { loja: 'Amazon.com' })));
  assert.ok(ofertaServe(g, of('Geladeira inox frost free', 900, { loja: 'Amazon.com.br' })));
  assert.ok(!ofertaServe(g, of('Geladeira inox frost free', 900, { link: 'javascript:alert(1)' })));
  const s = { nome: 'Sofá retrátil', termo: 'sofá retrátil 3 lugares' };
  assert.ok(ofertaServe(s, of('Sofá Retrátil 3 Lugares com capa removível', 2000)));
  assert.ok(!ofertaServe(s, of('Capa para sofá retrátil 3 lugares', 80)));
  assert.ok(ofertaServe({ nome: 'Guarda-roupa' }, of('Guarda-Roupa Casal 6 portas com puxador', 900)));
  assert.ok(ofertaServe({ nome: 'Capa para sofá', termo: 'capa para sofá' }, of('Capa para sofá 3 lugares', 80)));
});
test('tira repetidas e preços fora do normal', () => {
  const r = filtrar({ nome: 'Liquidificador' }, [of('Liquidificador A', 100), of('Liquidificador A', 100), ...[110, 120, 130, 140].map(p => of('Liquidificador ' + p, p)), of('Liquidificador barato demais', 9)]);
  assert.deepEqual(r.map(o => o.preco), [100, 110, 120, 130, 140]);
});

const lojas = (mudar = {}) => {
  const vistos = [];
  const f = async p => {
    vistos.push(p); const u = new URL(p.url), j = (o, status = 200) => ({ status, texto: JSON.stringify(o) });
    if (mudar[u.hostname]) return mudar[u.hostname](p);
    if (u.pathname === '/oauth/token') return j({ access_token: 't', expires_in: 21600 });
    if (u.pathname === '/products/search') return j({ results: [{ id: 'MLB1', name: 'Air Fryer 4L preta', pictures: [{ url: 'http://http2.mlstatic.com/a.jpg' }] }, { id: 'MLB2', name: 'Air fryer 5L' }, { id: 'MLB3', name: 'Forma de silicone' }] });
    if (u.pathname === '/products/MLB1/items') return j({ results: [{ price: 350, condition: 'new', currency_id: 'BRL' }, { price: 300, condition: 'new', currency_id: 'BRL', shipping: { free_shipping: true } }, { price: 100, condition: 'used' }] });
    if (u.pathname === '/products/MLB2/items') return j({}, 404);
    if (u.hostname.includes('shopee')) return j({ data: { productOfferV2: { nodes: [{ itemId: 9, productName: 'Air fryer 4 litros', priceMin: '289.90', productLink: 'https://shopee.com.br/x-i.1.9', imageUrl: 'https://cf.shopee.com.br/a', shopName: 'Loja' }] } } });
    if (u.hostname === 'serpapi.com') return j({ shopping_results: [{ title: 'Air Fryer 4L', price: 'R$ 319,00', extracted_price: 319, source: 'Magalu', product_id: 'g1', product_link: 'https://www.google.com.br/shopping/product/1' }, { title: 'Air Fryer', price: '$50.00', extracted_price: 50, source: 'X', link: 'https://x.com/' }] });
    throw new Error('inesperado ' + p.url);
  };
  return Object.assign(f, { vistos });
};
test('busca nas três fontes e ordena pelo preço', async () => {
  const http = lojas(), r = await buscarOfertas({ nome: 'Air fryer', termo: 'air fryer 4l' }, chaves, { http });
  assert.deepEqual(r.ofertas.map(o => [o.fonte, o.preco]), [['shopee', 289.9], ['ml', 300], ['google', 319]]);
  assert.deepEqual([...r.ok].sort(), ['google', 'ml', 'shopee']); assert.equal(r.ofertas[1].link, 'https://www.mercadolivre.com.br/p/MLB1');
  assert.ok(!http.vistos.some(p => p.url.includes('MLB3/items')), 'não gasta consulta com produto diferente');
  const s = http.vistos.find(p => p.url.includes('shopee')), [, ts, sig] = s.headers.Authorization.match(/Timestamp=(\d+), Signature=(\w+)/);
  assert.equal(sig, createHash('sha256').update('2' + ts + s.body + 'b').digest('hex'));
});
test('uma loja fora do ar não derruba as outras', async () => {
  const r = await buscarOfertas({ nome: 'Air fryer' }, chaves, { http: lojas({ 'serpapi.com': () => ({ status: 429, texto: '{}' }), 'open-api.affiliate.shopee.com.br': () => { throw new Error('rede'); } }) });
  assert.deepEqual(r.ok, ['ml']); assert.match(r.erros.google, /acabaram/); assert.match(r.erros.shopee, /não respondeu/);
});
test('só usa a loja que tem as duas chaves', () => assert.deepEqual(fontesProntas({ mlId: '1', serpapi: 'x' }), ['google']));

test('guarda histórico, queda de preço e a oferta escolhida', () => {
  const item = { id: 'i', nome: 'Air fryer', alvo: 300, melhor: { preco: 340 }, precoEm: '2027-01-01', escolhida: { fonte: 'ml', id: 'MLB1', preco: 340 } };
  const res = { ok: ['ml'], erros: { google: 'x' }, ofertas: [of('a', 295, { fonte: 'ml', id: 'MLB9' }), of('b', 310, { fonte: 'ml', id: 'MLB1' })] };
  const antes = { lista: [of('g', 330, { em: '2027-01-01' }), of('velha', 200, { em: '2026-11-01' }), of('ml antiga', 100, { fonte: 'ml', em: '2027-01-01' })] };
  const g = consolidar(item, antes, res, '2027-01-08');
  assert.deepEqual(g.oferta.lista.map(o => o.preco), [295, 310, 330]);
  assert.equal(g.item.melhor.preco, 295); assert.equal(g.item.anterior, 340); assert.equal(g.item.escolhida.preco, 310);
  assert.deepEqual(g.ponto, { p: 295, l: 'Magalu', e: 310 }); assert.equal(g.aviso.alvo, true);
});
test('sem resposta de ninguém não mexe nos preços', () => {
  const g = consolidar({ id: 'i', melhor: { preco: 10 } }, { em: '2027-01-01', lista: [of('a', 10, { em: '2027-01-01' })] }, { ok: [], erros: { ml: 'x' }, ofertas: [] }, '2027-01-08');
  assert.equal(g.item, null); assert.equal(g.ponto, null); assert.equal(g.oferta.lista.length, 1); assert.equal(g.oferta.em, '2027-01-01');
});

test('robô: atualiza só o que falta comprar e registra a passada', async () => {
  const docs = { itens: [{ id: 'a', nome: 'Air fryer', termo: 'air fryer 4l', status: 'falta', melhor: { preco: 400 }, precoEm: '2027-01-01' }, { id: 'b', nome: 'Air fryer', status: 'comprado' }] }, gravou = [];
  const banco = { ler: async (c, id) => c === 'config' && id === 'chaves' ? chaves : null, listar: async c => docs[c] || [], gravar: async g => gravou.push(...g) };
  const r = await passar(banco, { hoje: '2027-01-04', espera: 0, rede: lojas(), log: () => {} });
  assert.equal(r.itens, 1); assert.equal(r.quedas, 1);
  assert.deepEqual(gravou.map(g => g.col), ['itens', 'ofertas', 'historico', 'avisos', 'config']);
  assert.deepEqual(gravou[2].campos, ['pontos.`2027-01-04`']); assert.ok(gravou.every(g => g.id !== 'b')); assert.ok(gravou[0].existente);
});
test('robô: Google Shopping entra uma semana sim, outra não', () => { assert.notEqual(semanaPar('2027-01-04'), semanaPar('2027-01-11')); assert.equal(semanaPar('2027-01-04'), semanaPar('2027-01-10')); });
test('robô: conversa com o Firestore', async () => {
  const o = { a: 1, b: 1.5, c: 'x', d: null, e: [1, { f: true }], g: { h: 'i' } }; assert.deepEqual(deFs(paraFs(o)), o);
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const pedidos = [], rede = async (u, op) => { pedidos.push([u, op]); return { ok: true, status: 200, json: async () => u.includes('oauth2') ? { access_token: 't' } : u.includes('pageToken') ? { documents: [{ name: 'x/itens/2', fields: { n: { integerValue: '2' } } }] } : { documents: [{ name: 'x/itens/1', fields: { n: { integerValue: '1' } } }], nextPageToken: 'p' } }; };
  const b = await abrirBanco({ client_email: 'e', private_key: privateKey, project_id: 'compras-dados' }, rede);
  assert.deepEqual(await b.listar('itens'), [{ n: 1, id: '1' }, { n: 2, id: '2' }]);
  await b.gravar([{ col: 'itens', id: '1', dados: { n: 3 }, campos: ['n'], existente: true }]);
  const w = JSON.parse(pedidos.at(-1)[1].body).writes[0]; assert.equal(w.update.name, 'projects/compras-dados/databases/(default)/documents/itens/1'); assert.deepEqual(w.updateMask, { fieldPaths: ['n'] });
});
test('IA: acha o JSON mesmo com texto em volta', () => { assert.deepEqual(extrairJson('Claro!\n```json\n[{"a":1}]\n```'), [{ a: 1 }]); assert.equal(extrairJson('nada'), undefined); });
test('Mercado Livre: mostra o motivo da recusa', async () => {
  const erro = async (status, corpo) => (await buscarOfertas({ nome: 'Sofá' }, { mlId: '77', mlSegredo: 'segredo-x' }, { http: async () => ({ status, texto: corpo }) })).erros.ml;
  assert.match(await erro(400, '{"error":"invalid_client","message":"invalid client_id or client_secret"}'), /não conferem.*\(invalid_client\)/);
  assert.match(await erro(403, '{"error":"unauthorized_client"}'), /autorização.*\(unauthorized_client\)/);
  assert.match(await erro(403, '{"message":"blocked","code":"PA_X"}'), /recusou o acesso: blocked \(PA_X\)/);
  assert.match(await erro(403, '<html>'), /recusou o acesso \(403\)/); assert.equal(await erro(503, ''), 'fora do ar');
});
test('outras lojas: troca o endereço pelo nome da loja', async () => {
  const nomes = ['shopee.com.br', 'Shopee', 'Amazon.com.br', 'www.leroymerlin.com.br'];
  const r = await buscarOfertas({ nome: 'Lixeira' }, { serpapi: 'x' }, { http: async () => ({ status: 200, texto: JSON.stringify({ shopping_results: nomes.map((source, i) => ({ title: 'Lixeira inox', product_id: 'p' + i, source, extracted_price: 100 + i, link: 'https://x.com.br/' + i })) }) }) });
  assert.deepEqual(r.ofertas.map(o => o.loja), ['Shopee', 'Shopee', 'Amazon.com.br', 'Leroy Merlin']);
});
test('robô: não deixa a semana passar em branco', async () => {
  const roda = async (n, mlFunciona) => {
    const itens = Array.from({ length: n }, (_, i) => ({ id: 'i' + i, nome: 'Lixeira inox', status: 'falta' })), usos = { google: 0 };
    const banco = { ler: async (c, id) => c === 'config' && id === 'chaves' ? { mlId: 'z' + n + mlFunciona, mlSegredo: 's', serpapi: 'x' } : null, listar: async () => itens, gravar: async () => {} };
    const rede = async ({ url }) => { if (url.includes('serpapi')) { usos.google++; return { status: 200, texto: JSON.stringify({ shopping_results: [{ title: 'Lixeira inox', source: 'Magalu', extracted_price: 90, link: 'https://m.com.br/1', product_id: '1' }] }) }; }
      return mlFunciona ? { status: 200, texto: JSON.stringify(url.includes('oauth') ? { access_token: 't' } : { results: [] }) } : { status: 400, texto: '{"error":"bad_request"}' }; };
    const r = await passar(banco, { hoje: '2027-01-04', espera: 0, rede, log() {} }); return { ...r, ...usos };
  };
  assert.equal(semanaPar('2027-01-04'), false);
  assert.deepEqual((({ itens, google }) => ({ itens, google }))(await roda(7, false)), { itens: 7, google: 7 });   // lista pequena: toda semana
  assert.equal((await roda(30, true)).google, 0);                                                                  // lista grande: semana sim, outra não
  assert.equal((await roda(30, false)).google, 29);                                                                // o Mercado Livre falhou no 1º item: o Google cobre os outros
});

// ---------------- lojas diretas e links ----------------
const vtex = (o = {}) => ({ productId: '57', productName: 'Lixeira Inox 3L Tramontina', linkText: 'lixeira-inox-3l', items: [{ images: [{ imageUrl: 'http://americanas.vteximg.com.br/arquivos/ids/27287219/a.jpg?v=1' }], sellers: [
  { sellerId: 'X1', sellerName: 'FRIOPEÇAS', commertialOffer: { Price: 79, IsAvailable: true, AvailableQuantity: 1, Installments: [{ PaymentSystemName: 'Visa', NumberOfInstallments: 1, Value: 79 }, { PaymentSystemName: 'Pix', NumberOfInstallments: 1, Value: 69.52 }] } },
  { sellerId: '1', sellerName: 'AMERICANAS SA', commertialOffer: { Price: 0, IsAvailable: false, AvailableQuantity: 0 } }] }], ...o });
test('loja direta: preço à vista, Pix, vendedor e link da própria loja', () => {
  const o = ofertaVtex(DIRETAS[0], vtex());
  assert.deepEqual([o.fonte, o.id, o.preco, o.pix, o.loja], ['americanas', '57', 79, 69.52, 'Americanas, FRIOPEÇAS']);
  assert.equal(o.link, 'https://www.americanas.com.br/lixeira-inox-3l/p'); assert.equal(o.img, 'https://americanas.vteximg.com.br/arquivos/ids/27287219-200-200/a.jpg?v=1');
  assert.equal(ofertaVtex(DIRETAS[0], vtex({ 'Condição do Item': ['Usado'] })), null); assert.equal(ofertaVtex(DIRETAS[0], vtex({ items: [] })), null);
});
test('lojas diretas: só pergunta a loja de eletro sobre eletro, aceita 206 e encurta pedido comprido', async () => {
  const vistos = [], http = async ({ url }) => { const u = new URL(url); vistos.push(u); return { status: 206, texto: JSON.stringify(u.hostname.includes('americanas') && u.searchParams.get('ft').split(' ').length <= 3 ? [vtex()] : []) }; };
  const r = await buscarOfertas({ nome: 'Lixeira', termo: 'lixeira inox tramontina com pedal dourada' }, {}, { http, diretas: true });
  assert.deepEqual([...new Set(vistos.map(u => u.hostname))].sort(), DIRETAS.filter(d => !d.so).map(d => d.host).sort()); assert.equal(r.ofertas[0].preco, 79, 'achou com o pedido encurtado');
  vistos.length = 0; await buscarOfertas({ nome: 'Geladeira inox' }, {}, { http, diretas: true }); assert.equal(new Set(vistos.map(u => u.hostname)).size, 20, 'as gerais e as de eletro');
  const so = async nome => { vistos.length = 0; await buscarOfertas({ nome }, {}, { http, diretas: true }); return new Set(vistos.map(u => u.hostname)); }, tem = async (nome, loja) => (await so(nome)).has(`www.${loja}.com.br`);
  assert.ok(await tem('Mesa de jantar 6 lugares', 'casatema')); assert.ok(await tem('Cama box casal', 'casatema')); assert.ok(!await tem('Jogo de cama queen', 'casatema')); assert.ok(!await tem('Luminária de mesa', 'casatema'));
  assert.ok(await tem('Luminária de mesa', 'zonacriativa')); assert.ok(await tem('Chuveiro elétrico', 'docol')); assert.ok(await tem('Vaso sanitário', 'docol')); assert.ok(!await tem('Vaso sanitário', 'zonacriativa')); assert.ok(await tem('Edredom', 'teka'));
  vistos.length = 0; await buscarOfertas({ nome: 'Jogo de lençol queen' }, {}, { http, diretas: ['www.karsten.com.br', 'www.oster.com.br', 'www.outra.com.br'] }); assert.deepEqual([...new Set(vistos.map(u => u.hostname))], ['www.karsten.com.br'], 'só as que o app instalado aceita');
  const semDireta = await buscarOfertas({ nome: 'Geladeira' }, {}, { http }); assert.deepEqual(semDireta.ok, [], 'app antigo não tenta');
  assert.deepEqual(resumirErros({ brastemp: 'não respondeu', consul: 'não respondeu', ml: 'x' }), ['Brastemp e Consul: não respondeu', 'Mercado Livre: x']);
});
test('as lojas do app Android são as mesmas de lojas.js', async () => {
  const j = await (await import('node:fs/promises')).readFile(new URL('../android/app/src/main/java/br/marcelo/compras/MainActivity.java', import.meta.url), 'utf8'), lista = /LOJAS = [^;]+;/.exec(j)[0];
  for (const d of DIRETAS) assert.ok(lista.includes(`"${d.host}"`), d.host);
});
test('procurar também em: endereço com a busca pronta, conforme o produto', () => {
  const n = t => ondeProcurar({ nome: t }).map(l => l.nome);
  assert.deepEqual(n('Liquidificador'), ['Magalu', 'Angeloni', 'Casa & Vídeo', 'Philco', 'Leroy Merlin']); assert.deepEqual(n('Mesa de jantar'), ['Magalu', 'Angeloni', 'Casa & Vídeo', 'Tok&Stok', 'Leroy Merlin']); assert.deepEqual(ondeProcurar({}), []);
  assert.equal(ondeProcurar({ nome: 'Sofá 2/3 lugares & chaise' })[3].url, 'https://www.tokstok.com.br/resultado-busca/sofa-2-3-lugares-chaise'); assert.equal(ondeProcurar({ nome: 'Sofá & chaise' })[2].url, 'https://www.casaevideo.com.br/s?q=Sof%C3%A1%20%26%20chaise');
  assert.equal(ondeProcurar({ nome: 'Sofá & chaise' })[0].url, 'https://www.magazineluiza.com.br/busca/Sof%C3%A1+%26+chaise/'); assert.equal(ondeProcurar({ nome: 'Sofá cama' })[1].url, 'https://www.angeloni.com.br/eletro/Sof%C3%A1%20cama?map=ft');
});
test('peça de reposição não passa por produto', () => {
  const o = (titulo, preco) => ({ fonte: 'obramax', id: titulo, titulo, preco, loja: 'L', link: 'https://l.com.br/x' });
  assert.deepEqual(filtrar({ nome: 'Torneira' }, [o('Kit de Vedantes para Registro e Torneira NBR Censi', 11), o('Torneira de mesa cromada', 120)]).map(x => x.preco), [120]);
  assert.deepEqual(filtrar({ nome: 'Geladeira' }, [o('Motoventilador Geladeira 220V', 109), o('Geladeira Electrolux 400L', 3200)]).map(x => x.preco), [3200]);
});
test('acha o link no texto compartilhado e recusa rede interna', () => {
  assert.equal(acharLink('Olha isso! http://www.loja.com.br/sofa?utm_source=app&cor=1#x'), 'https://www.loja.com.br/sofa?cor=1');
  for (const u of ['https://192.168.0.1/a', 'https://localhost/a', 'https://tv.local/', 'https://a.com:8080/', 'https://[::1]/', 'file:///etc', 'sem link', 'https://u:s@a.com/']) assert.equal(acharLink(u), null, u);
});
test('robots.txt: grupo certo e regra mais comprida', () => {
  const t = 'User-agent: *\nDisallow: /api\nAllow: /api/publica\nDisallow: /*?ordem=\nDisallow: /fim$\n\nUser-agent: MauBot\nDisallow: /';
  assert.ok(robotsPermite(t, '/sofa/p')); assert.ok(!robotsPermite(t, '/api/x')); assert.ok(robotsPermite(t, '/api/publica/1')); assert.ok(!robotsPermite(t, '/a?ordem=1')); assert.ok(!robotsPermite(t, '/fim')); assert.ok(robotsPermite(t, '/fim2')); assert.ok(robotsPermite('', '/x'));
  assert.ok(!robotsPermite('User-agent: ComprasDoApe\nUser-agent: Outro\nDisallow: /\nUser-agent: *\nAllow: /', '/x'));
});
test('lê o preço da página: JSON-LD, metas, moeda e estoque', () => {
  const ld = o => `<html><title>T</title><meta property="og:site_name" content="Loja &amp; Cia"><script type="application/ld+json">${JSON.stringify(o)}</script>`, u = 'https://www.lojax.com.br/p1';
  const p = { '@type': 'Product', name: 'Sofá 3 lugares', image: ['https://i.com/a.jpg'], offers: { '@type': 'AggregateOffer', lowPrice: '1299.90', priceCurrency: 'BRL', offers: [{ price: 1500, availability: 'https://schema.org/InStock' }, { price: '1399.00' }, { price: 900, availability: 'http://schema.org/OutOfStock' }] } };
  assert.deepEqual(lerPagina(ld({ '@graph': [{ '@type': 'BreadcrumbList' }, p] }), u), { titulo: 'Sofá 3 lugares', preco: 1399, loja: 'Loja & Cia', img: 'https://i.com/a.jpg' });
  assert.throws(() => lerPagina(ld({ '@type': 'Product', name: 'x', offers: { price: 10, availability: 'OutOfStock' } }), u), /sem estoque/);
  assert.throws(() => lerPagina(ld({ '@type': 'Product', name: 'x', offers: { price: 10, priceCurrency: 'USD' } }), u), /não mostra o preço/);
  assert.equal(lerPagina('<meta content="1.299,90" property="product:price:amount"><meta property="og:title" content="Mesa">', u).preco, 1299.9);
  assert.equal(lerPagina('<meta property="og:title" content="Mesa"><span itemprop="price" content="89.5">', u).preco, 89.5); assert.throws(() => lerPagina('<b>R$ 10,00</b>', u), /não mostra o preço/);
});
test('link: segue atalho, respeita robots e bloqueio, e a oferta fica se um dia falhar', async () => {
  const pag = '<script type="application/ld+json">{"@type":"Product","name":"Pendente","offers":{"price":"200.00"}}</script>';
  let modo = 200; const http = async ({ url }) => { const u = new URL(url); if (u.pathname === '/robots.txt') return { status: 200, texto: u.hostname === 'proibe.com.br' ? 'User-agent: *\nDisallow: /' : '' }; if (u.hostname === 'curto.co') return { status: 301, texto: 'https://www.lojay.com.br/pendente' }; return { status: modo, texto: pag }; };
  assert.equal((await lerLink('https://curto.co/x', http)).id, 'https://www.lojay.com.br/pendente'); await assert.rejects(lerLink('https://proibe.com.br/a', http), /robôs/); await assert.rejects(lerLink('https://shopee.com.br/a', http), /não deixa/);
  const u = 'https://www.lojay.com.br/pendente', item = { id: 'a', nome: 'Luminária', links: [u], escolhida: { fonte: 'link', id: u, preco: 220 } };
  const so = { fontes: [], diretas: true, http }, r1 = await buscarOfertas(item, {}, so), g1 = consolidar(item, null, r1, '2027-01-04'); assert.equal(g1.item.escolhida.preco, 200); assert.equal(g1.ponto.e, 200);
  modo = 403; const r2 = await buscarOfertas(item, {}, so); assert.match(r2.erros.link, /lojay\.com\.br bloqueia/); const g2 = consolidar(item, g1.oferta, { ...r2, ok: ['ml'] }, '2027-01-11'); assert.equal(g2.oferta.lista.length, 1);
  assert.equal(consolidar({ ...item, links: [] }, g1.oferta, { ofertas: [], ok: ['ml'], erros: {} }, '2027-01-11').oferta.lista.length, 0, 'link que a pessoa tirou some');
  assert.equal((await conferirCom(async () => [], r1.ofertas)).length, 1, 'a IA não descarta o link escolhido');
});

// ---------------- comparação com a foto ----------------
test('foto: as diferentes vão para o fim, não viram melhor preço e a nota fica guardada', async () => {
  const item = { id: 'i', nome: 'Luminária', melhor: { preco: 50 }, precoEm: '2027-01-01' }, o = (id, preco) => of(id, preco, { fonte: 'telhanorte', id, img: 'https://i.com.br/' + id }), foto = 'data:image/webp;base64,AA';
  const res = { ok: ['telhanorte'], erros: {}, ofertas: [o('a', 40), o('b', 90), o('c', 120), of('l', 200, { fonte: 'link', id: 'l' })] }; let vistas = [];
  const f = async (ft, l) => { vistas = l.map(x => x.id); return l.map(x => ({ a: 0, b: 2, c: 7 })[x.id]); };
  const r1 = await compararCom(item, res, null, foto, f), g1 = consolidar(item, null, r1, '2027-01-04');
  assert.deepEqual(vistas, ['a', 'b', 'c'], 'o link escolhido não passa pela IA'); assert.deepEqual(g1.oferta.lista.map(x => [x.id, x.foto]), [['b', 2], ['c', undefined], ['l', undefined], ['a', 0]]);
  assert.equal(g1.item.melhor.preco, 90); assert.equal(g1.ponto.p, 90); assert.equal(g1.aviso, null, 'a mais barata é diferente: não avisa queda');
  const r2 = await compararCom(item, res, g1.oferta, foto, f); assert.deepEqual(vistas, ['c'], 'só compara o que falta'); assert.equal(r2.ofertas[0].id, 'b');
  assert.equal((await compararCom(item, res, g1.oferta, foto, null)).ofertas.at(-1).id, 'a', 'sem IA aproveita a nota guardada');
  await compararCom(item, res, g1.oferta, foto + 'BB', f); assert.equal(vistas.length, 3, 'foto nova: compara tudo de novo');
  const g3 = consolidar(item, g1.oferta, { ok: ['americanas'], erros: {}, ofertas: [], fotoV: r1.fotoV, notas: {} }, '2027-01-11'); assert.equal(g3.oferta.lista.at(-1).foto, 0); assert.deepEqual(g3.oferta.notas, g1.oferta.notas);
  assert.ok(!('foto' in consolidar(item, g1.oferta, { ok: ['americanas'], erros: {}, ofertas: [] }, '2027-01-11').oferta.lista.at(-1)), 'sem foto, as notas somem');
  assert.equal((await compararCom(item, res, null, foto, async () => { throw new Error('limite'); })).ofertas.length, 4, 'IA fora do ar não atrapalha');
  assert.deepEqual((await compararCom(item, res, null, null, f)).ofertas, res.ofertas, 'item sem foto fica como antes');
});
test('foto: a que a pessoa acompanha não sai da lista', () => {
  const lista = Array.from({ length: 30 }, (_, i) => of('x' + i, 100 + i, { id: 'x' + i })), alvo = of('z', 10, { id: 'z', foto: 0 });
  const g = consolidar({ id: 'i', escolhida: { fonte: 'google', id: 'z', preco: 11 } }, null, { ok: ['google'], erros: {}, ofertas: [...lista, { ...alvo, fonte: 'google' }].map(o => ({ ...o, fonte: 'google' })) }, '2027-01-04');
  assert.equal(g.oferta.lista.length, 24); assert.equal(g.item.escolhida.preco, 10);
});
test('foto: monta o pedido com as imagens e entende as notas', async () => {
  const antes = globalThis.fetch, pedidos = []; globalThis.fetch = async (u, op) => { pedidos.push(JSON.parse(op.body)); return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"notas":{"0":2,"1":"0","2":9}}' }] } }] }) }; };
  try {
    const n = await compararFoto('k', { nome: 'Vaso' }, 'https://i.com.br/ref', ['a', 'ruim', 'b', 'c'].map(x => ({ img: 'https://i.com.br/' + x })), async u => u.endsWith('ruim') ? null : 'data:image/jpeg;base64,QUE=');
    assert.deepEqual(n, [2, null, 0, null]); assert.equal(pedidos.length, 1); assert.equal(pedidos[0].contents[0].parts.filter(p => p.inline_data).length, 4);
    assert.ok(!/R\$/.test(JSON.stringify(pedidos)), 'a IA não vê preço'); assert.deepEqual(await compararFoto('k', {}, null, [{ img: 'https://x.com.br' }], async () => null), [null]);
  } finally { globalThis.fetch = antes; }
});

test('geladeira e refrigerador são a mesma coisa, mas peça continua fora', () => {
  const o = titulo => ({ titulo, preco: 3000, link: 'https://l.com.br/x' }), serve = (nome, t) => ofertaServe({ nome }, o(t));
  assert.ok(serve('Geladeira frost free', 'Refrigerador Consul Frost Free 340L')); assert.ok(serve('Refrigerador inox', 'Geladeira Inox 400L')); assert.ok(serve('Geladeira', 'Refrigeradores Brastemp 2 portas'));
  assert.ok(!serve('Geladeira', 'Borracha para Refrigerador Consul')); assert.ok(!serve('Geladeira', 'Fogão 4 bocas'));
});
test('aviso de queda some quando o preço volta a subir ou fica velho', () => {
  const a = { de: 100, para: 80, em: '2027-01-04' }, i = (preco, alvo) => ({ melhor: { preco }, alvo });
  assert.ok(avisoVale(a, i(80), '2027-01-11')); assert.ok(avisoVale(a, i(90), '2027-01-11'), 'subiu um pouco, ainda é queda');
  assert.ok(!avisoVale(a, i(98), '2027-01-11')); assert.ok(!avisoVale(a, i(120), '2027-01-11')); assert.ok(!avisoVale(a, i(80), '2027-02-10')); assert.ok(!avisoVale(a, { melhor: null }, '2027-01-11'));
  assert.ok(avisoVale({ ...a, alvo: true }, i(98, 99), '2027-01-11'), 'chegou no preço máximo'); assert.ok(!avisoVale({ ...a, alvo: true }, i(99.5, 99), '2027-01-11'));
});

test('outro nome do produto: aceita o sinônimo inteiro, não o parente', () => {
  assert.equal(outroNome('Geladeira inox').termo, 'refrigerador inox'); assert.equal(outroNome('Máquina de lavar 12 kg').termo, 'lavadora de roupas 12 kg'); assert.equal(outroNome('Lava-louças 8 serviços').termo, 'lavadora de loucas 8 servicos'); assert.equal(outroNome('Tábua de corte'), null);
  const serve = (nome, titulo) => ofertaServe({ nome }, of(titulo, 900));
  assert.ok(serve('Guarda-roupa casal', 'Roupeiro Casal 6 Portas')); assert.ok(serve('Máquina de lavar 12kg', 'Lavadora de Roupas Electrolux 12kg')); assert.ok(serve('Air fryer 4L', 'Fritadeira sem Óleo Mondial 4L'));
  assert.ok(!serve('Máquina de lavar', 'Lavadora de Louças 8 Serviços')); assert.ok(!serve('Máquina de lavar', 'Lavadora de Alta Pressão')); assert.ok(!serve('Geladeira', 'Borracha para refrigerador'));
});
test('Google: segunda busca só quando vem pouco, há outro nome e foi pedida', async () => {
  const vistos = [], http = quantas => async ({ url }) => { const q = new URL(url).searchParams.get('q'); vistos.push(q); return { status: 200, texto: JSON.stringify({ shopping_results: Array.from({ length: quantas }, (_, n) => ({ product_id: q + n, title: `${q} modelo ${n}`, extracted_price: 3000 + n, price: 'R$ 3.000', source: 'Loja ' + n, product_link: 'https://l.com.br/' + n })) }) }; };
  const busca = async (nome, quantas, segunda) => { vistos.length = 0; const r = await buscarOfertas({ nome }, { serpapi: 'c' }, { http: http(quantas), fontes: ['google'], segunda }); assert.equal(r.google, vistos.length); return [r.ofertas.length, ...vistos]; };
  assert.deepEqual(await busca('Geladeira', 2, true), [4, 'Geladeira', 'refrigerador']); assert.deepEqual(await busca('Geladeira', 6, true), [6, 'Geladeira']);
  assert.deepEqual(await busca('Geladeira', 2, false), [2, 'Geladeira']); assert.deepEqual(await busca('Tábua', 2, true), [2, 'Tábua']);
  const falha = await buscarOfertas({ nome: 'Geladeira' }, { serpapi: 'c' }, { segunda: true, http: async () => ({ status: 429, texto: '{}' }) }); assert.equal(falha.google, 1, 'busca que falhou também conta'); assert.ok(falha.erros.google);
});
test('só busca preço do que falta e é acompanhado', () => {
  assert.deepEqual([{ status: 'falta' }, { status: 'falta', acompanhar: true }, { status: 'falta', acompanhar: false }, { status: 'comprado' }, { status: 'tenho' }].map(buscaPreco), [true, true, false, false, false]);
});
test('lista básica: cômodos e tipos existem, e reconhece o que já está na lista', () => {
  for (const b of BASICO) { assert.ok(COMODOS.some(c => c.id === b.comodo), b.nome); assert.ok(TIPOS.some(t => t.id === b.tipo), b.nome); assert.ok([1, 2, 3].includes(b.prioridade) && b.qtd > 0); }
  assert.equal(new Set(BASICO.map(b => b.nome)).size, BASICO.length); assert.ok(BASICO.filter(b => b.acompanhar).length <= 25, 'cabe na busca semanal do Google');
  const b = nome => BASICO.find(x => x.nome === nome), cobre = (nome, ...l) => !!jaCoberto(b(nome), l.map(n => ({ nome: n })));
  assert.ok(cobre('Geladeira', 'Geladeira inox')); assert.ok(cobre('Geladeira', 'Refrigerador 400L')); assert.ok(cobre('TV', 'TV 55 polegadas')); assert.ok(!cobre('TV', 'Rack para TV')); assert.ok(!cobre('Pratos', 'Panos de prato')); assert.ok(!cobre('Sofá'));
  assert.equal(etapaDe({}), '2'); assert.equal(etapaDe({ prioridade: 1 }), '1');
});
test('antes de comprar: pergunta o que importa para cada produto', () => {
  const ids = nome => oQueConferir({ nome }).map(c => c.id);
  assert.deepEqual(ids('Geladeira inox'), ['medida', 'passa', 'volts']); assert.deepEqual(ids('Fogão 4 bocas'), ['medida', 'gas']); assert.ok(ids('Máquina de lavar').includes('agua')); assert.ok(ids('Chuveiro elétrico').includes('fio'));
  assert.deepEqual(ids('Jogo de cama queen'), ['colchao']); assert.deepEqual(ids('Toalha de mesa'), []); assert.deepEqual(ids('Bancada com Cuba Esculpida'), ['apoio']); assert.deepEqual(ids('Cuba de apoio'), ['bancada']); assert.deepEqual(ids('Torneira de bancada'), ['bancada']); assert.deepEqual(ids('Tábua de corte'), []); assert.ok(ids('Sofá de 3 lugares').includes('montagem'));
});
test('quanto guardar por mês, com margem e o que já tem', () => {
  assert.deepEqual(contaMudanca({ soma: 6000, margem: 10, guardado: 600, data: '2027-07-05' }, '2027-01-01'), { precisa: 6600, falta: 6000, dias: 185, meses: 6, porMes: 1000 });
  assert.equal(contaMudanca({ soma: 1000, margem: 0, data: '2027-01-15' }, '2027-01-01').porMes, null); assert.equal(contaMudanca({ soma: 1000, guardado: 5000, data: '2027-06-01' }, '2027-01-01').falta, 0); assert.ok(contaMudanca({ soma: 1, data: '2026-12-01' }, '2027-01-01').dias < 0);
});
test('lista para mandar: nomes e quantidades, sem preço', () => {
  assert.equal(textoLista([['Cozinha', [{ nome: 'Copos', qtd: 6, melhor: { preco: 9 }, alvo: 50 }, { nome: 'Fogão', qtd: 1 }]]]), 'Lista do apê\n\n*Cozinha*\n- Copos (6)\n- Fogão');
});
test('foto: aceita produto solto ou lista dentro de outro campo, e guarda a marca e o modelo', async () => {
  const antes = globalThis.fetch, um = { nome: 'Geladeira Brastemp 486L', termo: 'geladeira Brastemp BRO78AK', comodo: 'cozinha', tipo: 'eletro', caixa: [300, 300, 400, 600] };
  try {
    for (const v of [um, [um], { itens: [um] }, { items: [um] }]) {
      globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(v) }] } }] }) });
      const l = await separarItens('k', 'data:image/webp;base64,QUE=', COMODOS, TIPOS, null); assert.equal(l.length, 1); assert.equal(l[0].termo, um.termo); assert.equal(l[0].comodo, 'cozinha'); assert.deepEqual(l[0].caixa, um.caixa);
    }
  } finally { globalThis.fetch = antes; }
  assert.ok(ofertaServe(um, of('Refrigerador Brastemp Frost Free Inverse 486 Litros Inox BRO78AK 220V', 6000)));
});
test('IA lenta: passa para o próximo modelo, respeita o prazo e para quando a pessoa cancela', async () => {
  const antes = globalThis.fetch, vistos = [], trava = op => new Promise((_, nao) => { const f = () => nao(new Error('aborted')); op.signal.aborted ? f() : op.signal.addEventListener('abort', f); });
  try {
    globalThis.fetch = async (u, op) => { vistos.push(u); return vistos.length === 1 ? trava(op) : { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }) }; };
    assert.deepEqual(await perguntar('k', [], { prazo: 6400 }), { ok: true }); assert.equal(vistos.length, 2);
    globalThis.fetch = async (u, op) => trava(op); const t = Date.now(); await assert.rejects(perguntar('k', [], { prazo: 3200 }), /demorou demais/); assert.ok(Date.now() - t < 5000);
    const c = new AbortController(); setTimeout(() => c.abort(), 50); const t2 = Date.now(); await assert.rejects(perguntar('k', [], { prazo: 60000, sinal: c.signal })); assert.ok(Date.now() - t2 < 1000, 'cancelar é na hora');
  } finally { globalThis.fetch = antes; }
});
test('modelo exato: reconhece o código e não confunde com medida', () => {
  for (const t of ['geladeira Brastemp BRO78AK 486L inox', 'TV Samsung UN55DU7700', 'cooktop BDD62AE']) assert.ok(temModelo(t), t);
  for (const t of ['geladeira inox 486L 220V', 'sofá 3 lugares', 'TV 55 polegadas', 'air fryer 4L', 'guarda-roupa 6 portas']) assert.ok(!temModelo(t), t);
});
test('foto: pensa pouco para responder rápido, e repete sem a opção se o modelo não aceitar', async () => {
  const antes = globalThis.fetch, cfg = []; globalThis.fetch = async (u, op) => { const g = JSON.parse(op.body).generationConfig; cfg.push(g.thinkingConfig?.thinkingLevel || null); return g.thinkingConfig ? { ok: false, status: 400, json: async () => ({ error: { message: 'Thinking level is not supported for this model.' } }) } : { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '[]' }] } }] }) }; };
  try { assert.deepEqual(await perguntar('k', [], { foto: true }), []); assert.deepEqual(cfg, ['low', null]); cfg.length = 0; await perguntar('k', []); assert.deepEqual(cfg, [null], 'nas perguntas de texto nada muda'); } finally { globalThis.fetch = antes; }
});
test('repetidos: junta o que a IA achou com os de mesmo nome e respeita o que a pessoa decidiu', () => {
  const i = (id, nome, x = {}) => ({ id, nome, comodo: 'cozinha', status: 'falta', ...x }), l = [i('a', 'Geladeira inox'), i('b', 'Refrigerador Brastemp'), i('c', 'Copos'), i('d', 'Copo medidor'), i('e', 'Copos', { comodo: 'sala' }), i('f', 'Fogão', { status: 'tenho' }), i('g', 'Cooktop')];
  const ia = [{ ids: ['a', 'b'], tipo: 'repetido', motivo: 'x' }, { ids: ['g', 'sumiu'], tipo: 'funcao' }, { ids: ['f', 'g'], tipo: 'funcao' }];
  assert.deepEqual(repetidosParaDecidir(ia, l).map(g => g.ids.join()), ['a,b', 'f,g']);
  assert.deepEqual(repetidosParaDecidir([], [...l, i('h', 'Copos')]).map(g => g.ids.join()), ['c,h'], 'mesmo nome e mesmo cômodo');
  assert.deepEqual(repetidosParaDecidir(ia, l, paresDe(['b', 'a'])).map(g => g.ids.join()), ['f,g'], 'mantidos não voltam'); assert.deepEqual(repetidosParaDecidir(ia, l.map(x => ({ ...x, status: 'comprado' }))), []);
  assert.equal(repetidosParaDecidir([{ ids: ['a', 'b', 'c'], tipo: 'repetido' }], l, paresDe(['a', 'b'])).length, 1, 'item novo no grupo volta a perguntar');
  assert.equal(assinatura(l), assinatura([...l].reverse())); assert.notEqual(assinatura(l), assinatura(l.slice(1))); assert.equal(assinatura(l), assinatura(l.map(x => ({ ...x, melhor: { preco: 1 }, status: 'comprado' }))), 'preço novo não gasta IA');
});
test('IA acha repetidos: devolve os ids, sem preço no pedido, e ignora resposta torta', async () => {
  const antes = globalThis.fetch; let pedido, resp; globalThis.fetch = async (u, op) => { pedido = op.body; return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(resp) }] } }] }) }; };
  const l = [{ id: 'a', nome: 'Geladeira', comodo: 'cozinha', melhor: { preco: 4321 }, alvo: 4321 }, { id: 'b', nome: 'Refrigerador', comodo: 'cozinha' }];
  try {
    resp = [{ itens: [0, 1], tipo: 'repetido', motivo: 'São a mesma coisa.' }, { itens: [0, 0], tipo: 'repetido' }, { itens: [1, 99] }, 'x', null]; assert.deepEqual(await acharRepetidos('k', l, COMODOS), [{ ids: ['a', 'b'], tipo: 'repetido', motivo: 'São a mesma coisa.' }]); assert.ok(!pedido.includes('4321'));
    resp = { itens: ['0', '1'], tipo: 'outro' }; assert.deepEqual(await acharRepetidos('k', l, COMODOS), [{ ids: ['a', 'b'], tipo: 'funcao', motivo: '' }]); resp = { grupos: [] }; assert.deepEqual(await acharRepetidos('k', l, COMODOS), []);
  } finally { globalThis.fetch = antes; }
});
test('kits: conta as unidades do anúncio, e não confunde com medida', () => {
  for (const [t, n] of [['Kit 10 Cabides de Veludo', 10], ['Jogo de Copos Long Drink 300ml 6 peças', 6], ['Conjunto com 6 Pratos Rasos', 6], ['Panos de Prato c/ 5', 5], ['Lâmpada LED 9W 6500K', 1], ['Copo com 300 ml', 1], ['Kit 2,5 m extensão', 1], ['Travesseiro 50x70', 1], ['Toalha de Banho 70 cm x 1,40 m', 1], ['Cabide 50 unidades', 50], ['Jogo de Copos 300ml', 1], ['Fogão com 4 bocas', 1], ['Toalha 500 g/m2', 1], ['', 1]]) assert.equal(porEmbalagem(t), n, t);
  const v = (nome, qtd, titulo) => vezes({ nome, qtd, melhor: { titulo } });
  assert.equal(v('Cabides', 30, 'Kit 10 Cabides'), 3); assert.equal(v('Copos', 6, 'Jogo de Copos 6 peças'), 1); assert.equal(v('Copos', 7, 'Jogo de Copos 6 peças'), 2); assert.equal(v('Copos', 6, 'Copo avulso'), 6); assert.equal(v('Jogo de lençol de casal', 2, 'Jogo de lençol casal 4 peças'), 2); assert.equal(vezes({ nome: 'x', qtd: 3 }), 3); assert.equal(vezes({ nome: 'x' }), 1);
});
test('referência: o título vira busca, e medidas diferentes ficam de fora', () => {
  assert.equal(termoDoTitulo('Mor Varal De Chão Dobrável (Frete Grátis) Novo 6009', 'Varal de chão'), 'Varal De Chão Dobrável 6009 Mor');
  assert.equal(termoDoTitulo('Panela Elétrica 4.5 Litros 110V', 'Panela'), 'Panela Elétrica 4,5 Litros 110V'); assert.equal(termoDoTitulo('', 'x'), '');
  for (const [a, b, r] of [['Fogão 4 bocas', 'Fogão 5 bocas inox', true], ['Panela 4,5L', 'Panela 4.5 litros', false], ['Copo 500ml', 'Copo 0,5L', false], ['Colchão 138x188', 'Colchão queen 158x198', true], ['Varal', 'Varal 1,5m', false], ['Tapete 1,5x2m', 'Tapete 150x200', false]]) assert.equal(outraMedida(a, b), r, a + ' / ' + b);
});
test('ignorar e referência valem na busca, na gravação e no que sobrou das lojas fora do ar', async () => {
  const o = (id, titulo, preco, fonte = 'ml') => ({ fonte, id, titulo, preco, loja: fonte === 'ml' ? 'Mercado Livre' : 'Loja G', link: 'https://l.com.br/' + id, img: 'https://i.com.br/' + id });
  const l = [o('a', 'Fogão 4 bocas', 400), o('b', 'Fogão 5 bocas', 500), o('c', 'Fogão 4 bocas inox', 450), o('d', 'Fogareiro a gás', 90)];
  const item = { id: 'i', nome: 'Fogão', ignoradas: [{ fonte: 'google', id: 'velho', titulo: 'Fogão 4 Bocas', loja: 'Loja G' }, { fonte: 'ml', id: 'a', titulo: 'x', loja: 'y' }] };
  assert.ok(ignorada(item, o('novo', 'fogao 4 bocas', 1, 'google')), 'o Google trocou o código'); assert.ok(!ignorada(item, l[2]));
  assert.deepEqual(filtrar(item, l).map(x => x.id), ['c', 'b']);
  const g = consolidar(item, { lista: [{ ...l[0], em: '2027-01-03' }, { ...l[2], em: '2027-01-03' }] }, { ok: ['google'], erros: {}, ofertas: [] }, '2027-01-04'); assert.deepEqual(g.oferta.lista.map(x => x.id), ['c']); assert.equal(g.item.melhor.preco, 450); assert.ok(!('ignoradas' in g.item), 'não regrava o que a pessoa decide');
  // com referência
  const com = { ...item, ignoradas: [], temFoto: true, mini: 'data:x', modelo: { ...l[2], termo: 'fogão 4 bocas inox', em: '2027-01-04' } }, b = comReferencia(com);
  assert.equal(b.termo, 'fogão 4 bocas inox'); assert.equal(b.mini, l[2].img); assert.equal(b.temFoto, false); assert.equal(b.escolhida.id, 'c'); assert.equal(comReferencia(item), item);
  assert.deepEqual(filtrar(b, l).map(x => x.id), ['a', 'c'], 'tira o de 5 bocas');
  assert.deepEqual((await conferirCom(async () => [], filtrar(b, l), b.modelo)).map(x => x.id), ['c'], 'a IA não tira a referência');
  const v = await compararCom(b, { ok: ['ml'], erros: {}, ofertas: filtrar(b, l) }, null, b.mini, async (_, n) => n.map(() => 0)); assert.deepEqual(v.ofertas.map(x => [x.id, x.foto]), [['c', 2], ['a', 0]]);
  const h = consolidar(com, null, v, '2027-01-04'); assert.equal(h.item.melhor.preco, 450); assert.ok(!('escolhida' in h.item), 'referência não é a oferta acompanhada');
});
test('a IA recebe a referência e o que já foi recusado', async () => {
  const real = globalThis.fetch; let corpo = ''; globalThis.fetch = async (u, op) => { corpo = op.body; return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"servem":[1]}' }] } }] }) }; };
  try { const l = [{ titulo: 'A', preco: 1 }, { titulo: 'B', preco: 2 }]; assert.deepEqual((await conferirOfertas('k', { nome: 'Varal', modelo: { titulo: 'Varal Slim' }, ignoradas: [{ titulo: 'Varal de teto' }] }, l)).map(x => x.titulo), ['B']); assert.match(corpo, /Varal Slim/); assert.match(corpo, /Varal de teto/); } finally { globalThis.fetch = real; }
});
test('escolhas da IA: só o produto indicado, e uma busca do Google por item', async () => {
  const e = { nome: 'Geladeira Brastemp BRO78AK', marca: 'Brastemp', modelo: 'BRO78AK', termo: 'geladeira Brastemp BRO78AK' };
  for (const [t, r] of [['Geladeira Brastemp Inverse BRO78AKANA 486L', true], ['Geladeira Brastemp BRO 78 AK', true], ['Geladeira Brastemp BRM56', false], ['Geladeira Consul BRO78AK', false]]) assert.equal(daEscolha(e, { titulo: t }), r, t);
  assert.ok(!daEscolha({ nome: 'Fogão 4 bocas', termo: 'fogão 4 bocas' }, { titulo: 'Fogão 5 bocas' }));
  const qs = []; const http = async ({ url }) => { const u = new URL(url); if (u.hostname !== 'serpapi.com') { const q = decodeURIComponent(u.search); if (u.hostname === 'www.americanas.com.br') qs.push(q); return { status: 200, texto: '[]' }; } qs.push('g:' + u.searchParams.get('q')); return { status: 200, texto: JSON.stringify({ shopping_results: [['1', 'Geladeira Brastemp BRO78AK Inox', 5000], ['2', 'Geladeira Brastemp BRM56', 3000]].map(([id, title, p]) => ({ product_id: id, title, extracted_price: p, price: 'R$ ' + p, source: 'Loja', link: 'https://l.com.br/' + id })) }) }; };
  const item = { id: 'i', nome: 'Geladeira', termo: 'geladeira', temFoto: true, mini: 'data:x', escolhas: { lista: [e, { nome: 'Geladeira Consul CRM50', marca: 'Consul', modelo: 'CRM50', termo: 'geladeira Consul CRM50' }] } };
  const b = comReferencia(item); assert.equal(b.temFoto, false); assert.equal(b.mini, null);
  const r = await buscarOfertas(b, { serpapi: 'k' }, { http, diretas: true, segunda: true }); assert.equal(r.google, 1); assert.deepEqual(qs.filter(q => q.startsWith('g:')), ['g:geladeira Brastemp BRO78AK']); assert.ok(qs.some(q => /CRM50/.test(q))); assert.deepEqual(r.ofertas.map(o => [o.id, o.e]), [['1', 0]]);
  assert.equal(consolidar(item, null, r, '2027-01-04').item.melhor.preco, 5000);
  assert.equal(consolidar(item, null, r, '2027-01-04').item.melhor.e, 0);
  const mao = [['x', 'Geladeira Brastemp BRO78AK', 4800], ['y', 'Geladeira Consul CRM50 Branca', 3000], ['z', 'Geladeira Midea', 2000]].map(([id, titulo, preco]) => ({ fonte: 'google', id, titulo, preco, loja: 'L', link: 'https://l.com.br/' + id }));
  assert.deepEqual(daMao(item, item.escolhas, mao).map(o => [o.id, o.e]), [['x', 0], ['y', 1]]);
});
test('a IA explica a escolha sem inventar preço, e resposta torta não quebra', async () => {
  const real = globalThis.fetch; let resp, corpo = ''; globalThis.fetch = async (u, op) => { corpo = op.body; return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(resp) }] } }] }) }; };
  try {
    resp = { resumo: 'Veja o tamanho. Custa R$ 100.', produtos: [{ nome: 'Varal Mor', marca: 'null', modelo: null, termo: 'varal de chão', porque: 'É firme. Sai por R$ 99.', atencao: 'nenhum', anuncio: 0 }, { nome: 'Repetido', termo: 'Varal de Chão', porque: 'x' }, { termo: 'sem nome' }, null] };
    const r = await escolherMelhores('k', { nome: 'Varal' }, [{ fonte: 'ml', id: 'a', titulo: 'Varal A', loja: 'L', preco: 99 }], { peso: 'qualidade', pedido: 'cabe em 60 cm' });
    assert.equal(r.resumo, 'Veja o tamanho.'); assert.equal(r.lista.length, 1); assert.equal(r.lista[0].porque, 'É firme.'); assert.equal(r.lista[0].marca, null); assert.equal(r.lista[0].atencao, null); assert.equal(r.lista[0].ref.id, 'a'); assert.match(corpo, /durabilidade/); assert.match(corpo, /cabe em 60 cm/);
    assert.match(corpo, /Varal A/); const livre = await escolherMelhores('k', { nome: 'Varal' }, null, { semLoja: ['Varal Raro'] }); assert.equal(livre.lista[0].ref, null, 'escolha livre não aponta anúncio'); assert.ok(!/an[uú]ncio/i.test(corpo), 'nem fala em anúncios'); assert.match(corpo, /Varal Raro/);
    for (resp of [{}, { produtos: 'x' }, []]) await assert.rejects(escolherMelhores('k', { nome: 'V' }, []), /sem indicar nenhum produto/); assert.match(corpo, /veio sem nenhum produto/, 'insiste uma vez');
    resp = { resumo: 'Isso não existe.', produtos: [] }; await assert.rejects(escolherMelhores('k', { nome: 'V' }, null), /Ela disse: Isso não existe/);
    const c = { nome: 'Cooktop indução 5 bocas', termo: 'cooktop indução 5 bocas', porque: 'Custa menos de 2 mil reais.' };
    for (resp of [{ produtos: [c] }, [{ resumo: 'x', produtos: [c] }], { produtos: c }, { indicacoes: [c] }, [c], c]) { const z = (await escolherMelhores('k', { nome: 'Fogão indução 5 bocas' }, null)).lista; assert.equal(z[0]?.nome, c.nome, JSON.stringify(resp)); assert.ok(z[0].porque && !/reais/.test(z[0].porque)); }
  } finally { globalThis.fetch = real; }
});
test('exportar: link, valor e total certos nos três formatos, sem deixar passar código', () => {
  const o = (preco, titulo, link) => ({ preco, titulo, loja: 'Loja & Cia', link, em: '2026-12-31' }), cs = [{ id: 'q', nome: 'Quarto' }, { id: 'c', nome: 'Cozinha' }];
  const l = linhas([{ nome: 'Copos', qtd: 12, comodo: 'c', status: 'falta', melhor: o(40.5, 'Jogo 6 peças', 'https://l.com.br/b?a=1&b=2') }, { nome: 'Cama <b>x</b>', comodo: 'q', status: 'falta', alvo: 900, obs: '=1+1' }, { nome: 'TV', comodo: 'q', status: 'tenho' }, { nome: 'Mesa', comodo: 'c', status: 'comprado', pago: 300, melhor: o(1, 'M', 'https://l.com.br/m') }, { nome: 'Vaso', comodo: 'c', status: 'falta', escolhida: o(10, 'V', 'javascript:alert(1)'), melhor: o(5, 'W', 'https://l.com.br/w') }], cs);
  assert.deepEqual(l.map(i => [i.nome, i.total, i.link]), [['Cama <b>x</b>', 900, ''], ['Copos', 81, 'https://l.com.br/b?a=1&b=2'], ['Mesa', 300, 'https://l.com.br/m'], ['Vaso', 10, '']]); assert.equal(somar(l), 1291);
  const t = texto(l, '2027-01-04'); assert.match(t, /Copos \(12\): R\$ 81,00, Loja & Cia\nhttps:\/\/l\.com\.br\/b\?a=1&b=2/); assert.match(t, /Total: R\$ 1\.291,00/); assert.match(t, /Mesa: R\$ 300,00, comprado/);
  const h = pagina(l, '2027-01-04'); assert.ok(!h.includes('<b>x</b>') && !h.includes('javascript:')); assert.ok(h.includes('href="https://l.com.br/b?a=1&amp;b=2"')); assert.match(h, /2 pacotes de R\$ 40,50/);
  const b = Buffer.from(planilha(l)), s = b.toString(); assert.equal(b.readUInt32LE(0), 0x04034b50); assert.match(s, /Target="https:\/\/l\.com\.br\/b\?a=1&amp;b=2" TargetMode="External"/); assert.match(s, /<f>SUM\(H2:H5\)<\/f><v>1291<\/v>/); assert.ok(s.includes('>=1+1</t>'), 'vai como texto, não como fórmula'); assert.ok(planilha([]).length > 500);
});
