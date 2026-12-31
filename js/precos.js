// Busca de preços nas lojas brasileiras. Usado pelo app (no celular) e pelo robô semanal (robo/robo.mjs).
// Não toca na tela nem no banco: recebe o item e as chaves, devolve as ofertas.
//
// Fontes:
//   ml      Mercado Livre, pela API oficial de catálogo (a busca de anúncios é fechada para terceiros)
//   shopee  Shopee Brasil, pela API oficial de afiliados
//   lojas diretas (js/lojas.js): Americanas, Telhanorte e outras, sem chave
//   link    páginas que a pessoa mandou acompanhar
//   google  as outras lojas (Magalu, Casas Bahia, Amazon.com.br...), pelo Google Shopping do Brasil via SerpApi
//
// http({url, method, headers, body}) => {status, texto}   (o app usa a parte nativa; o robô usa o fetch do Node)

import { DIRETAS, ErroFonte, seguro, semAcento, buscarDireta, lerLink, acharLink } from './lojas.js';
export { semAcento, acharLink };

export const FONTES = { ml: 'Mercado Livre', shopee: 'Shopee', google: 'Outras lojas', link: 'Link', ...Object.fromEntries(DIRETAS.map(d => [d.id, d.nome])) };
export const listaDiretas = (diretas = true) => quais(diretas).map(d => d.nome).join(', ').replace(/, ([^,]*)$/, ' e $1');
export const ehDireta = f => DIRETAS.some(d => d.id === f);
export const DIAS_VALIDADE = 21;           // oferta de uma fonte que não respondeu continua valendo por este tempo

/** Itens que o robô e o "Atualizar todos" consultam: os que faltam, menos os que a pessoa pediu para não acompanhar. */
export const buscaPreco = i => i.status !== 'comprado' && i.status !== 'tenho' && i.acompanhar !== false;
export const temChaves = c => fontesProntas(c).length > 0;
/** diretas: true = todas as lojas que não pedem chave (o robô); lista de endereços = só essas (o app, conforme a versão instalada) */
const quais = d => d === true ? DIRETAS : DIRETAS.filter(x => (d || []).includes(x.host));
export function fontesProntas(c = {}, { diretas = false } = {}) {
  const r = quais(diretas).map(d => d.id);
  if (c.mlId && c.mlSegredo) r.push('ml');
  if (c.shopeeId && c.shopeeSegredo) r.push('shopee');
  if (c.serpapi) r.push('google');
  return r;
}

// ---------------- texto ----------------
const VAZIAS = new Set('de da do das dos com sem para por em no na e ou a o as os um uma ate tipo cor novo nova'.split(' '));
export const palavras = s => (semAcento(s).match(/[a-z0-9]+/g) || []).filter(p => !VAZIAS.has(p) && (p.length > 1 || /\d/.test(p)));
const raiz = p => /^refrigerador(es)?$/.test(p) ? 'geladeira' : p.length > 4 ? p.replace(/(oes|aes)$/, 'ao').replace(/s$/, '') : p;

/** "R$ 1.299,90", "1299.90" ou 1299.9 => 1299.9 */
export function numero(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let t = String(v ?? '').replace(/[^\d.,]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

// ---------------- validação ----------------
// Peças e acessórios que aparecem na busca de um produto ("capa para sofá", "borracha geladeira")
const ACESSORIO = /\b(capas?|peliculas?|adesivos?|manual|refil|refis|pecas?|reposicao|borracha|gaxeta|resistencia|placa|controle|miniaturas?|brinquedos?|casinha|suportes?|kit reparo|conserto|conector|mangueira|filtro|puxador(?:es)?|parafusos?|rodizios?|rodinhas?|pes?|forro|protetor|organizador|projeto|motor|motoventilador|compressor|termostato|vedantes?|vedacao|reparo)\b/g;
const USADO = /\b(usad[oa]s?|seminov[oa]s?|recondicionad[oa]s?|mostruario|avariad[oa]s?|avaria|defeito|sucata|aluguel)\b/;
// Lojas de fora do Brasil que o Google às vezes mostra
const FORA = /\b(aliexpress|alibaba|ebay|temu|banggood|wish|ubuy|dhgate|shein us|gearbest|tiendamia|desertcart|walmart|etsy)\b|amazon\.com(?!\.br)/i;

/** Nota de 0 a 1: quantas palavras do que foi pedido aparecem no título. */
export function parecido(pedido, titulo) {
  const q = [...new Set(palavras(pedido).map(raiz))], t = new Set(palavras(titulo).map(raiz));
  if (!q.length) return 0;
  return q.filter(p => t.has(p)).length / q.length;
}
/** Quantas unidades vêm no anúncio: "Kit 10 Cabides" ou "Copos 300ml 6 peças" => 10 e 6. Sem indicação clara, 1. */
export function porEmbalagem(titulo) {
  const s = semAcento(titulo).replace(/(\d)[.,]\d+/g, '$1x');           // "2,5 m" não é quantidade
  const n = +(/\b(\d{1,3})\s*(?:pecas?|pcs?|pç?s?|unidades?|unids?|unds?|uns?)\b/.exec(s) || /(?:\b(?:kit|jogo|conjunto|pack|pacote|caixa|com)|\bc\/)\s*(?:de |com |c\/)?\s*(\d{1,3})\b(?!\s*(?:ml|l|litros?|cm|mm|m|mt|metros?|w|watts|v|volts|k?g|gramas|fios|lugares|bocas|portas|gavetas|polegadas|velocidades|x|em|anos?|%|\/)(?![a-z]))/.exec(s) || [])[1];
  return n > 1 && n <= 200 ? n : 1;
}
/** Quantas vezes comprar a oferta para chegar na quantidade do item. Quem pede "Jogo de..." já conta em jogos. */
export function vezes(item) {
  const q = item.qtd || 1, o = item.escolhida || item.melhor; if (q < 2 || !o?.titulo || /\b(jogo|kit|conjunto|pacote|par)\b/.test(semAcento(item.nome))) return q;
  return Math.ceil(q / porEmbalagem(o.titulo));
}
// O mesmo produto com outro nome nas lojas: [como a pessoa escreve, o outro nome]
const NOMES = [
  [/\bgeladeira\b/, 'refrigerador'], [/\brefrigerador\b/, 'geladeira'], [/\bguarda-?\s?roupas?\b/, 'roupeiro'], [/\broupeiro\b/, 'guarda-roupa'],
  [/\b(?:lava-?\s?loucas?|maquina de lavar loucas?)\b/, 'lavadora de loucas'], [/\bmaquina de lavar(?: roupas?)?\b(?! loucas?)/, 'lavadora de roupas'], [/\blavadora de roupas?\b/, 'maquina de lavar'],
  [/\bair ?fryer\b/, 'fritadeira sem oleo'], [/\bfritadeira (?:eletrica )?sem oleo\b/, 'air fryer'], [/\bcriado-?\s?mudo\b/, 'mesa de cabeceira'], [/\bmesa de cabeceira\b/, 'criado mudo'],
  [/\bjogo de panelas\b/, 'conjunto de panelas'], [/\bconjunto de panelas\b/, 'jogo de panelas'], [/\bescrivaninha\b/, 'mesa de escritorio'],
];
/** "geladeira inox" => { termo: 'refrigerador inox', nome: 'refrigerador' }; null quando não há outro nome comum. */
export function outroNome(termo) {
  const s = semAcento(termo).trim(), n = NOMES.find(([re]) => re.test(s));
  return n ? { termo: s.replace(n[0], n[1]), nome: n[1] } : null;
}
export function ofertaServe(item, o) {
  if (!(o.preco > 0) || !o.titulo || !/^https:\/\//.test(o.link || '')) return false;
  if (FORA.test(o.loja || '') || FORA.test(hostDe(o.link))) return false;
  const pedido = item.termo || item.nome, outro = outroNome(pedido);
  // com o outro nome, ele precisa aparecer inteiro: "lavadora de roupas" não aceita lavadora de louças
  return combina(pedido, o.titulo) || !!outro && parecido(outro.nome, o.titulo) === 1 && combina(outro.termo, o.titulo);
}
function combina(pedido, titulo) {
  const sp = semAcento(pedido), st = semAcento(titulo);
  if (USADO.test(st) && !USADO.test(sp)) return false;
  // a primeira palavra diz o que o produto é (sofá, geladeira...): sem ela não serve
  const chave = raiz(palavras(pedido)[0] || '');
  if (chave) {
    const achou = [...st.matchAll(/[a-z0-9]+/g)].find(m => raiz(m[0]) === chave);
    if (!achou) return false;
    // o que vem antes dela mostra se é peça ou acessório: "capa para sofá" não serve, "sofá com capa" serve
    const antes = st.slice(0, achou.index);
    for (const m of antes.matchAll(ACESSORIO)) if (!sp.includes(m[1])) return false;
    if (/\b(para|p)\W+(?:\w+\W+)?$/.test(antes) && !/\bpara\b/.test(sp)) return false;
  }
  return parecido(pedido, titulo) >= 0.5;
}
const hostDe = u => { try { return new URL(u).hostname; } catch { return ''; } };

/** Tira as que não servem, as repetidas e os preços muito abaixo do normal (quase sempre peça ou erro). */
export function filtrar(item, lista) {
  const vistos = new Set();
  let r = lista.filter(o => mesma(o, item.modelo) ? o.preco > 0 && /^https:\/\//.test(o.link || '') : !ignorada(item, o) && ofertaServe(item, o) && !(item.escolha && !daEscolha(item.escolha, o)) && !(item.modelo && outraMedida(item.modelo.titulo, o.titulo))).filter(o => {
    const k = o.fonte + '|' + (o.id || o.link); if (vistos.has(k)) return false; vistos.add(k); return true;
  }).sort((a, b) => a.preco - b.preco);
  if (r.length >= 5) { const meio = r[Math.floor(r.length / 2)].preco; r = r.filter(o => o.preco >= meio * 0.35 || mesma(o, item.escolhida) || mesma(o, item.modelo)); }
  return r;
}
export const mesma = (o, e) => !!(o && e && o.fonte === e.fonte && String(o.id) === String(e.id));

// ---------------- anúncio de referência e anúncios ignorados ----------------
/** A pessoa mandou ignorar? O Google às vezes troca o código do anúncio, então o mesmo título na mesma loja também conta. */
export const ignorada = (item, o) => !!item.ignoradas?.some(x => mesma(o, x) || (x.loja === o.loja && semAcento(x.titulo) === semAcento(o.titulo)));
export const semIgnoradas = (item, l) => (l || []).filter(o => !ignorada(item, o));
/** Título de anúncio => o que digitar nas lojas: sem propaganda e repetição, começando pelo tipo do produto. */
export function termoDoTitulo(titulo, nome = '') {
  const vistos = new Set(), tipo = raiz(palavras(nome)[0] || '');
  let l = String(titulo || '').replace(/\([^)]*\)/g, ' ').replace(/(\d),(\d)/g, '$1.$2').split(/[^\p{L}\p{N}.]+/u).map(p => p.replace(/^\.+|\.+$/g, '').replace(/(\d)\.(\d)/g, '$1,$2')).filter(Boolean)
    .filter(p => { const s = semAcento(p); if (/^(novo|nova|original|promocao|oferta|lancamento|envio|imediato|frete|gratis|barato|top|super|garantia|pronta|entrega|ref|cod)$/.test(s) || vistos.has(s) && !VAZIAS.has(s)) return false; vistos.add(s); return true; });
  const k = tipo ? l.findIndex(p => raiz(semAcento(p)) === tipo) : -1; if (k > 0) l = [...l.slice(k), ...l.slice(0, k)];   // "Mor Varal de Chão" => "Varal de Chão Mor"
  let n = 0; l = l.filter(p => VAZIAS.has(semAcento(p)) ? n < 7 : ++n <= 7);
  while (l.length && VAZIAS.has(semAcento(l.at(-1)))) l.pop();
  return l.join(' ').slice(0, 120);
}
/** O item como a busca deve ver: com referência, valem o nome e a foto do anúncio que a pessoa escolheu. */
export function comReferencia(item) {
  if (item.escolhas) return { ...item, temFoto: false, mini: null };       // a foto era do pedido antigo, não destes produtos
  const m = item.modelo; if (!m) return item;
  return { ...item, termo: m.termo, escolhida: item.escolhida || m, ...(m.img ? { mini: m.img, temFoto: false } : {}) };
}
/** O anúncio é mesmo o produto que a IA indicou? Com marca e modelo, os dois precisam aparecer no título. */
export function daEscolha(e, o) {
  const junto = s => semAcento(s).replace(/[^a-z0-9]/g, ''), t = new Set(semAcento(o.titulo).match(/[a-z0-9]+/g) || []);
  if (e.marca && !(semAcento(e.marca).match(/[a-z0-9]+/g) || []).every(p => t.has(p))) return false;
  const m = junto(e.modelo || ''); if (m && !(m.length > 3 ? junto(o.titulo).includes(m) : t.has(m))) return false;
  return !outraMedida(`${e.nome} ${e.termo}`, o.titulo);
}
const UNIDADES = [['l', /^(l|lts?|litros?)$/], ['ml', /^ml$/], ['w', /^(w|watts?)$/], ['bocas', /^bocas?$/], ['portas', /^portas?$/], ['gavetas', /^gavetas?$/], ['lugares', /^lugares?$/], ['fios', /^fios$/], ['pol', /^(pol|polegadas?)$/], ['un', /^(pecas?|pcs?|unidades?|un)$/]];
/** Medidas escritas no título: "Panela 4,5L 1500W" => { ml: [4500], w: [1500] }. */
function medidas(titulo) {
  const s = semAcento(titulo), r = {};
  for (const m of s.matchAll(/(\d+(?:[.,]\d+)?)\s*([a-z]+)\b/g)) { let u = UNIDADES.find(([, re]) => re.test(m[2]))?.[0], n = +m[1].replace(',', '.'); if (!u) continue; if (u === 'l') { u = 'ml'; n *= 1000; } (r[u] ||= []).push(n); }
  for (const m of s.matchAll(/(\d+(?:[.,]\d+)?(?:\s*(?:cm|m)?\s*x\s*\d+(?:[.,]\d+)?)+)/g)) r.dim = [...(r.dim || []), ...m[1].match(/\d+(?:[.,]\d+)?/g).map(x => +x.replace(',', '.')).map(x => x < 4 ? x * 100 : x)];
  return r;
}
/** Os dois títulos dizem medidas que não batem (4 bocas e 5 bocas)? Quando um deles não diz, não dá para recusar. */
export function outraMedida(a, b) {
  const x = medidas(a), y = medidas(b);
  return Object.keys(x).some(u => y[u] && !x[u].some(n => y[u].some(k => Math.abs(n - k) <= Math.max(n, k) * .03)));
}

// ---------------- fontes ----------------
const lerJson = r => { try { return JSON.parse(r.texto); } catch { return {}; } };

/** O motivo que o Mercado Livre deu, com o código dele, para saber o que corrigir. */
function recusaML(status, j) {
  const cod = String(j.error || j.code || status).slice(0, 60);
  const m = {
    invalid_client: 'o ID ou a chave secreta não conferem. Copie a chave de novo e salve',
    unauthorized_client: 'o aplicativo ainda não tem autorização na sua conta',
    unauthorized_application: 'o aplicativo está bloqueado ou aguardando aprovação',
    unsupported_grant_type: 'falta marcar Client Credentials no cadastro do aplicativo',
  }[cod] || 'recusou o acesso' + (j.message ? ': ' + String(j.message).slice(0, 140) : '');
  return `${m} (${cod})`;
}
const tokensML = new Map();
async function tokenML(c, http) {
  const g = tokensML.get(c.mlId);
  if (g && g.ate > Date.now()) return g.t;
  const r = await http({
    url: 'https://api.mercadolibre.com/oauth/token', method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.mlId, client_secret: c.mlSegredo }).toString(),
  });
  const j = lerJson(r);
  if (!j.access_token) throw new ErroFonte(r.status >= 500 ? 'fora do ar' : recusaML(r.status, j));
  tokensML.set(c.mlId, { t: j.access_token, ate: Date.now() + Math.max(60, (j.expires_in || 3600) - 300) * 1000 });
  return j.access_token;
}
async function buscarML(item, c, http) {
  const t = await tokenML(c, http), h = { Authorization: 'Bearer ' + t, Accept: 'application/json' };
  const r = await http({ url: 'https://api.mercadolibre.com/products/search?' + new URLSearchParams({ status: 'active', site_id: 'MLB', q: item.termo || item.nome, limit: '12' }), headers: h });
  if (r.status !== 200) throw new ErroFonte(r.status === 429 ? 'limite de buscas atingido' : `respondeu com erro ${r.status}`);
  let prods = (lerJson(r).results || []).map(p => ({ id: p.id, nome: p.name, img: p.pictures?.[0]?.url }));
  // só gasta uma consulta de preço com o que parece ser o produto
  prods = prods.filter(p => parecido(item.termo || item.nome, p.nome) >= 0.5).slice(0, 8);
  const e = item.escolhida;
  if (e?.fonte === 'ml' && !prods.some(p => p.id === e.id)) prods.unshift({ id: e.id, nome: e.titulo, img: e.img });
  const out = [];
  for (const p of prods) {
    const q = await http({ url: `https://api.mercadolibre.com/products/${encodeURIComponent(p.id)}/items`, headers: h });
    if (q.status !== 200) continue;            // produto do catálogo sem ninguém vendendo agora
    const novos = (lerJson(q).results || []).filter(x => x.condition !== 'used' && (!x.currency_id || x.currency_id === 'BRL') && x.price > 0);
    if (!novos.length) continue;
    const m = novos.reduce((a, b) => b.price < a.price ? b : a);
    out.push({
      fonte: 'ml', id: p.id, titulo: p.nome, preco: m.price, loja: 'Mercado Livre',
      link: `https://www.mercadolivre.com.br/p/${encodeURIComponent(p.id)}`, img: seguro(p.img), frete: m.shipping?.free_shipping ? 'gratis' : null,
    });
  }
  return out;
}

export async function sha256(t) {
  const b = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
async function buscarShopee(item, c, http) {
  const query = `{ productOfferV2(keyword: ${JSON.stringify(item.termo || item.nome)}, sortType: 1, page: 1, limit: 30) { nodes { itemId productName priceMin imageUrl productLink shopName } } }`;
  const body = JSON.stringify({ query }), ts = Math.floor(Date.now() / 1000);
  const r = await http({
    url: 'https://open-api.affiliate.shopee.com.br/graphql', method: 'POST', body,
    headers: { 'Content-Type': 'application/json', Authorization: `SHA256 Credential=${c.shopeeId}, Timestamp=${ts}, Signature=${await sha256(c.shopeeId + ts + body + c.shopeeSegredo)}` },
  });
  const j = lerJson(r);
  if (j.errors?.length) {
    const cod = j.errors[0].extensions?.code;
    throw new ErroFonte(cod === 10020 ? 'não aceitou as chaves (confira em Ajustes)' : cod === 10030 ? 'limite de buscas atingido' : 'recusou a busca: ' + (j.errors[0].message || cod));
  }
  if (r.status !== 200) throw new ErroFonte(`respondeu com erro ${r.status}`);
  return (j.data?.productOfferV2?.nodes || []).map(n => ({
    fonte: 'shopee', id: String(n.itemId), titulo: n.productName, preco: numero(n.priceMin), loja: n.shopName ? `Shopee, ${n.shopName}` : 'Shopee',
    link: seguro(n.productLink), img: seguro(n.imageUrl),
  }));
}

/** O Google às vezes mostra o endereço no lugar do nome: "shopee.com.br" vira "Shopee". */
const nomeLoja = n => ({ shopee: 'Shopee', mercadolivre: 'Mercado Livre', magazineluiza: 'Magalu', magalu: 'Magalu', leroymerlin: 'Leroy Merlin', casasbahia: 'Casas Bahia', madeiramadeira: 'MadeiraMadeira' })[(/^(?:www\.)?([a-z]+)\.com\.br$/i.exec(n || '')?.[1] || '').toLowerCase()] || n || 'Loja';
async function buscarGoogle(item, c, http) {
  const r = await http({ url: 'https://serpapi.com/search.json?' + new URLSearchParams({ engine: 'google_shopping', q: item.termo || item.nome, gl: 'br', hl: 'pt-br', google_domain: 'google.com.br', location: 'Brazil', api_key: c.serpapi }) });
  const j = lerJson(r);
  if (r.status === 401) throw new ErroFonte('não aceitou a chave (confira em Ajustes)');
  if (r.status === 429) throw new ErroFonte('acabaram as buscas grátis do mês');
  if (r.status !== 200) throw new ErroFonte(`respondeu com erro ${r.status}`);
  return (j.shopping_results || []).filter(x => !x.second_hand_condition && (!x.price || /R\$/.test(x.price))).map(x => ({
    fonte: 'google', id: String(x.product_id || x.link || x.product_link || x.title), titulo: x.title,
    preco: numero(x.extracted_price ?? x.price), loja: nomeLoja(x.source), link: seguro(x.link || x.product_link), img: seguro(x.thumbnail),
    frete: /gr[aá]tis/i.test(x.delivery || '') ? 'gratis' : null,
  }));
}
/** O pedido traz o código do modelo ("BRO78AK", não "486L" nem "220V")? Então vale gastar uma busca no Google para achar esse mesmo produto. */
export const temModelo = t => /\b(?=[a-z0-9-]*\d)[a-z]{2}[a-z0-9-]{4,}\b/.test(semAcento(t));
const POUCAS = 4;                          // menos ofertas boas do que isto no Google: vale tentar o outro nome
const BUSCAR = { ml: buscarML, shopee: buscarShopee, google: buscarGoogle };

/**
 * Busca o item nas fontes pedidas. segunda: se o Google trouxer pouca coisa, procura lá de novo com o outro nome do produto.
 * @returns {{ofertas: Array, ok: string[], erros: Object}}  ok = fontes que responderam; erros = {fonte: motivo}
 */
export async function buscarOfertas(item, chaves, { http, fontes, diretas = false, segunda = false } = {}) {
  if (item.escolhas?.lista?.length) return buscarEscolhas(item, chaves, { http, fontes, diretas });
  const usar = fontesProntas(chaves, { diretas }).filter(f => !fontes || fontes.includes(f));
  let google = 0; const ok = [], erros = {}, faltou = [], links = diretas ? item.links || [] : [];
  const listas = await Promise.all(usar.map(async f => {
    if (f === 'google') google++;
    try { const d = DIRETAS.find(x => x.id === f), l = d ? await buscarDireta(d, item, http) : await BUSCAR[f](item, chaves, http); if (!l) return []; ok.push(f);
      if (f !== 'google') return l;
      const outro = segunda && outroNome(item.termo || item.nome); if (!outro || filtrar(item, l).length >= POUCAS) return l;
      google++; return [...l, ...await buscarGoogle({ termo: outro.termo }, chaves, http).catch(() => [])]; }
    catch (e) { erros[f] = e instanceof ErroFonte ? e.message : 'não respondeu (confira a internet)'; return []; }
  }));
  // links escolhidos pela pessoa: não passam pelo filtro, porque ela já disse que é este o produto
  const deLinks = (await Promise.all(links.map(async url => {
    try { return { ...await lerLink(url, http), fonte: 'link', id: url }; }
    catch (e) { faltou.push(url); erros.link = [erros.link, `${siteDe(url)} ${e instanceof ErroFonte ? e.message : 'não respondeu'}`].filter(Boolean).join('; '); return null; }
  }))).filter(Boolean);
  if (deLinks.length) ok.push('link');
  // a mesma oferta pode vir da loja e do Google: fica a da loja
  const achadas = filtrar(item, listas.flat()), chave = o => semAcento(o.loja).split(',')[0].trim() + '|' + Math.round(o.preco), deLoja = new Set([...achadas, ...listas.flat().filter(o => ignorada(item, o))].filter(o => ehDireta(o.fonte)).map(chave));
  return { ofertas: [...deLinks, ...achadas.filter(o => o.fonte !== 'google' || !deLoja.has(chave(o)))].sort((a, b) => a.preco - b.preco), ok, erros, faltou, google };
}

const siteDe = url => new URL(url).hostname.replace(/^www\./, '');
/** Lê um link que a pessoa mandou acompanhar. Produto do catálogo do Mercado Livre vai pela API oficial. */
export async function lerOferta(url, chaves, http) {
  const ml = /mercadoli[vb]re\.com/.test(siteDe(url)) && /\/p\/(MLB\d+)/i.exec(url)?.[1]?.toUpperCase();
  try {
    if (!ml || !chaves?.mlId || !chaves?.mlSegredo) return await lerLink(url, http);
    const h = { Authorization: 'Bearer ' + await tokenML(chaves, http), Accept: 'application/json' }, p = lerJson(await http({ url: `https://api.mercadolibre.com/products/${ml}`, headers: h }));
    const l = await buscarML({ nome: p.name || 'x', escolhida: { fonte: 'ml', id: ml, titulo: p.name, img: p.pictures?.[0]?.url } }, chaves, http), o = l.find(x => x.id === ml);
    if (!o) throw new ErroFonte('está sem estoque'); return o;
  } catch (e) { throw new Error(`${ml ? 'O Mercado Livre' : 'O site ' + siteDe(url)} ${e instanceof ErroFonte ? e.message : 'não respondeu. Confira a internet e tente de novo'}.`); }
}
/** A IA confere o que veio das buscas, nunca o link nem a referência que a pessoa escolheu. */
export async function conferirCom(f, ofertas, modelo = null) {
  const dela = o => o.fonte === 'link' || mesma(o, modelo), links = ofertas.filter(dela), resto = ofertas.filter(o => !dela(o));
  return [...links, ...await f(resto)].sort((a, b) => a.preco - b.preco);
}

// ---------------- comparação com a foto do item ----------------
// o.foto: 2 = muito parecido, 1 = parecido ou na dúvida, 0 = diferente; sem nota = ainda não comparada (vale como as outras)
export const diferente = o => o?.foto === 0;
/** Primeiro as que combinam com a foto, da mais barata para a mais cara; as diferentes ficam no fim. */
export const ordenar = l => [...l].sort((a, b) => diferente(a) - diferente(b) || a.preco - b.preco);
const resumo = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; } return 'f' + a.toString(36) + b.toString(36); };
/** Muda quando a foto ou a descrição do item muda: aí as notas antigas não valem mais. */
export const marcaFoto = (item, foto) => foto ? resumo([foto, item.nome, item.termo, item.obs].map(x => x || '').join('|')) : null;
/**
 * Dá nota às ofertas pela foto do item. Oferta já comparada mantém a nota, para o melhor preço não oscilar à toa e poupar a IA.
 * f(foto, ofertas) devolve uma nota por oferta, ou null. Sem f, só aproveita as notas guardadas.
 */
export async function compararCom(item, res, antes, foto, f) {
  const fotoV = marcaFoto(item, foto); if (!fotoV) return { ...res, fotoV: null, notas: {} };
  const velhas = antes?.fotoV === fotoV ? antes.notas || {} : {}, chave = o => resumo(o.fonte + '|' + o.id), daLoja = res.ofertas.filter(o => o.fonte !== 'link'), notas = {};
  for (const o of daLoja) if (item.modelo?.img && mesma(o, item.modelo)) notas[chave(o)] = 2; else if (velhas[chave(o)] != null) notas[chave(o)] = velhas[chave(o)];
  const novas = daLoja.filter(o => notas[chave(o)] == null && /^https:\/\//.test(o.img || '')).slice(0, 48);
  if (f && novas.length) (await f(foto, novas).catch(() => [])).forEach((n, i) => { if (novas[i] && [0, 1, 2].includes(n)) notas[chave(novas[i])] = n; });
  return { ...res, fotoV, notas, ofertas: ordenar(res.ofertas.map(o => o.fonte !== 'link' && notas[chave(o)] != null ? { ...o, foto: notas[chave(o)] } : o)) };
}

/** Junta as lojas que falharam pelo mesmo motivo: "Brastemp e Consul: não respondeu". */
/** Dos anúncios que já estão na mão, os que são dos produtos indicados pela IA. */
export function daMao(item, escolhas, lista) {
  const r = [];
  escolhas.lista.forEach((e, n) => { for (const o of filtrar({ ...item, escolhas: null, escolhida: null, termo: e.termo, escolha: e, modelo: e.ref || null }, lista)) if (!ignorada(item, o) && !r.some(x => mesma(x, o))) r.push({ ...o, e: n }); });
  return r;
}
/** Uma busca por produto indicado pela IA, um de cada vez. O Google Shopping entra só no primeiro, para gastar uma busca por item como sempre. */
async function buscarEscolhas(item, chaves, op) {
  const { escolhas, ...base } = item, ok = new Set(), erros = {}, faltou = [], vistos = new Set(), ofertas = []; let google = 0;
  const todas = fontesProntas(chaves, op).filter(f => !op.fontes || op.fontes.includes(f)), sem = todas.filter(f => f !== 'google');
  for (const [n, e] of escolhas.lista.entries()) {
    const r = await buscarOfertas({ ...base, termo: e.termo, escolha: e, modelo: e.ref || null, escolhida: item.escolhida || e.ref || null, links: n ? [] : item.links }, chaves, { ...op, fontes: n ? sem : todas });
    r.ok.forEach(f => ok.add(f)); Object.assign(erros, r.erros); faltou.push(...r.faltou); google += r.google;
    for (const o of r.ofertas) { const k = o.fonte + '|' + o.id; if (!vistos.has(k)) { vistos.add(k); ofertas.push(o.fonte === 'link' ? o : { ...o, e: n }); } }
  }
  for (const f of ok) if (f !== 'link') delete erros[f];
  return { ofertas: ofertas.sort((a, b) => a.preco - b.preco), ok: [...ok], erros, faltou, google };
}
export function resumirErros(erros) {
  const g = new Map(); for (const [f, m] of Object.entries(erros || {})) if (m) g.set(m, [...(g.get(m) || []), f]);
  return [...g].map(([m, fs]) => `${fs.map(f => FONTES[f] || f).join(', ').replace(/, ([^,]*)$/, ' e $1')}: ${m}`);
}

// ---------------- o que gravar ----------------
/** O aviso de queda só vale enquanto o preço de hoje continua baixo, e por 30 dias. A regra é a mesma que cria o aviso. */
export const avisoVale = (aviso, item, hoje) => { const p = item?.melhor?.preco; return p > 0 && dias(aviso.em, hoje) <= 30 && (p <= aviso.de * 0.95 || !!(aviso.alvo && item.alvo && p <= item.alvo && p < aviso.de)); };
const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

/**
 * Junta o resultado novo com o que já havia e diz o que gravar.
 * @returns {{oferta, item, ponto, aviso}}  ponto e aviso podem ser null
 */
export function consolidar(item, antes, res, hoje) {
  const respondeu = new Set(res.ok);
  const novas = semIgnoradas(item, res.ofertas).map(o => ({ ...o, em: hoje }));
  // fonte que não respondeu desta vez: mantém o que ela tinha, enquanto não ficar velho
  const mantidas = semIgnoradas(item, antes?.lista).filter(o => (!respondeu.has(o.fonte) || res.faltou?.includes(o.id)) && (o.fonte !== 'link' || item.links?.includes(o.id)) && o.em && dias(o.em, hoje) <= DIAS_VALIDADE)
    .map(({ foto, ...o }) => foto != null && res.fotoV && antes.fotoV === res.fotoV ? { ...o, foto } : o);
  const todas = ordenar([...novas, ...mantidas]), lista = todas.slice(0, 24), acomp = item.escolhida && todas.find(o => mesma(o, item.escolhida));
  if (acomp && !lista.includes(acomp)) lista[23] = acomp;                 // a que a pessoa acompanha nunca sai da lista, nem a de referência
  const ref = item.modelo && todas.find(o => mesma(o, item.modelo)); if (ref && !lista.includes(ref)) lista[22] = ref;
  const oferta = { lista, em: respondeu.size ? hoje : (antes?.em || null), erros: res.erros || {}, fotoV: res.fotoV || null, notas: { ...(res.fotoV && antes?.fotoV === res.fotoV ? Object.fromEntries(Object.entries(antes.notas || {}).slice(0, 200)) : {}), ...res.notas } };
  if (!respondeu.size) return { oferta, item: null, ponto: null, aviso: null };

  const m = lista[0] || null, esc = item.escolhida ? lista.find(o => mesma(o, item.escolhida)) : null;
  const patch = {
    precoEm: hoje, melhor: m ? { preco: m.preco, loja: m.loja, link: m.link, titulo: m.titulo, em: m.em, fonte: m.fonte, ...(m.e != null ? { e: m.e } : {}) } : null,
  };
  if (esc) patch.escolhida = { ...item.escolhida, preco: esc.preco, em: esc.em, link: esc.link };
  const velho = item.melhor?.preco;
  if (velho && item.precoEm !== hoje) patch.anterior = velho;
  let aviso = null;
  if (m && !diferente(m) && velho && m.preco < velho) {
    const chegou = item.alvo && m.preco <= item.alvo && velho > item.alvo;
    if (chegou || m.preco <= velho * 0.95) aviso = { item: item.id, nome: item.nome, de: velho, para: m.preco, loja: m.loja, link: m.link, em: hoje, alvo: !!chegou };
  }
  return { oferta, item: patch, ponto: m ? { p: m.preco, l: m.loja, ...(esc ? { e: esc.preco } : {}) } : null, aviso };
}
