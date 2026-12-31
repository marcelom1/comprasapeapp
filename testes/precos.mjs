// Testes da busca de preços e do robô, com lojas e banco simulados: node --test testes/precos.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { numero, ofertaServe, filtrar, buscarOfertas, consolidar, fontesProntas } from '../js/precos.js';
import { extrairJson } from '../js/ia.js';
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
