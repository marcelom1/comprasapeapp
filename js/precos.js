// Busca de preços nas lojas brasileiras. Usado pelo app (no celular) e pelo robô semanal (robo/robo.mjs).
// Não toca na tela nem no banco: recebe o item e as chaves, devolve as ofertas.
//
// Fontes:
//   ml      Mercado Livre, pela API oficial de catálogo (a busca de anúncios é fechada para terceiros)
//   shopee  Shopee Brasil, pela API oficial de afiliados
//   google  as outras lojas (Magalu, Casas Bahia, Amazon.com.br...), pelo Google Shopping do Brasil via SerpApi
//
// http({url, method, headers, body}) => {status, texto}   (o app usa a parte nativa; o robô usa o fetch do Node)

export const FONTES = { ml: 'Mercado Livre', shopee: 'Shopee', google: 'Outras lojas' };
export const DIAS_VALIDADE = 21;           // oferta de uma fonte que não respondeu continua valendo por este tempo

export const temChaves = c => fontesProntas(c).length > 0;
export function fontesProntas(c = {}) {
  const r = [];
  if (c.mlId && c.mlSegredo) r.push('ml');
  if (c.shopeeId && c.shopeeSegredo) r.push('shopee');
  if (c.serpapi) r.push('google');
  return r;
}

// ---------------- texto ----------------
export const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const VAZIAS = new Set('de da do das dos com sem para por em no na e ou a o as os um uma ate tipo cor novo nova'.split(' '));
export const palavras = s => (semAcento(s).match(/[a-z0-9]+/g) || []).filter(p => !VAZIAS.has(p) && (p.length > 1 || /\d/.test(p)));
const raiz = p => p.length > 4 ? p.replace(/(oes|aes)$/, 'ao').replace(/s$/, '') : p;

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
const ACESSORIO = /\b(capas?|peliculas?|adesivos?|manual|refil|refis|pecas?|reposicao|borracha|gaxeta|resistencia|placa|controle|miniaturas?|brinquedos?|casinha|suportes?|kit reparo|conserto|conector|mangueira|filtro|puxador(?:es)?|parafusos?|rodizios?|rodinhas?|pes?|forro|protetor|organizador|projeto|motor|compressor|termostato)\b/g;
const USADO = /\b(usad[oa]s?|seminov[oa]s?|recondicionad[oa]s?|mostruario|avariad[oa]s?|avaria|defeito|sucata|aluguel)\b/;
// Lojas de fora do Brasil que o Google às vezes mostra
const FORA = /\b(aliexpress|alibaba|ebay|temu|banggood|wish|ubuy|dhgate|shein us|gearbest|tiendamia|desertcart|walmart|etsy)\b|amazon\.com(?!\.br)/i;

/** Nota de 0 a 1: quantas palavras do que foi pedido aparecem no título. */
export function parecido(pedido, titulo) {
  const q = [...new Set(palavras(pedido).map(raiz))], t = new Set(palavras(titulo).map(raiz));
  if (!q.length) return 0;
  return q.filter(p => t.has(p)).length / q.length;
}
export function ofertaServe(item, o) {
  if (!(o.preco > 0) || !o.titulo || !/^https:\/\//.test(o.link || '')) return false;
  if (FORA.test(o.loja || '') || FORA.test(hostDe(o.link))) return false;
  const pedido = item.termo || item.nome, sp = semAcento(pedido), st = semAcento(o.titulo);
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
  return parecido(pedido, o.titulo) >= 0.5;
}
const hostDe = u => { try { return new URL(u).hostname; } catch { return ''; } };

/** Tira as que não servem, as repetidas e os preços muito abaixo do normal (quase sempre peça ou erro). */
export function filtrar(item, lista) {
  const vistos = new Set();
  let r = lista.filter(o => ofertaServe(item, o)).filter(o => {
    const k = o.fonte + '|' + (o.id || o.link); if (vistos.has(k)) return false; vistos.add(k); return true;
  }).sort((a, b) => a.preco - b.preco);
  if (r.length >= 5) { const meio = r[Math.floor(r.length / 2)].preco; r = r.filter(o => o.preco >= meio * 0.35 || mesma(o, item.escolhida)); }
  return r;
}
export const mesma = (o, e) => !!(o && e && o.fonte === e.fonte && String(o.id) === String(e.id));

// ---------------- fontes ----------------
const lerJson = r => { try { return JSON.parse(r.texto); } catch { return {}; } };
class ErroFonte extends Error {}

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
const seguro = u => /^https?:\/\//.test(u || '') ? u.replace(/^http:/, 'https:') : null;
const BUSCAR = { ml: buscarML, shopee: buscarShopee, google: buscarGoogle };

/**
 * Busca o item nas fontes pedidas.
 * @returns {{ofertas: Array, ok: string[], erros: Object}}  ok = fontes que responderam; erros = {fonte: motivo}
 */
export async function buscarOfertas(item, chaves, { http, fontes } = {}) {
  const usar = fontesProntas(chaves).filter(f => !fontes || fontes.includes(f));
  const ok = [], erros = {};
  const listas = await Promise.all(usar.map(async f => {
    try { const l = await BUSCAR[f](item, chaves, http); ok.push(f); return l; }
    catch (e) { erros[f] = e instanceof ErroFonte ? e.message : 'não respondeu (confira a internet)'; return []; }
  }));
  return { ofertas: filtrar(item, listas.flat()), ok, erros };
}

// ---------------- o que gravar ----------------
const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

/**
 * Junta o resultado novo com o que já havia e diz o que gravar.
 * @returns {{oferta, item, ponto, aviso}}  ponto e aviso podem ser null
 */
export function consolidar(item, antes, res, hoje) {
  const respondeu = new Set(res.ok);
  const novas = res.ofertas.map(o => ({ ...o, em: hoje }));
  // fonte que não respondeu desta vez: mantém o que ela tinha, enquanto não ficar velho
  const mantidas = (antes?.lista || []).filter(o => !respondeu.has(o.fonte) && o.em && dias(o.em, hoje) <= DIAS_VALIDADE);
  const lista = [...novas, ...mantidas].sort((a, b) => a.preco - b.preco).slice(0, 24);
  const oferta = { lista, em: respondeu.size ? hoje : (antes?.em || null), erros: res.erros || {} };
  if (!respondeu.size) return { oferta, item: null, ponto: null, aviso: null };

  const m = lista[0] || null, esc = item.escolhida ? lista.find(o => mesma(o, item.escolhida)) : null;
  const patch = {
    precoEm: hoje, melhor: m ? { preco: m.preco, loja: m.loja, link: m.link, titulo: m.titulo, em: m.em, fonte: m.fonte } : null,
  };
  if (esc) patch.escolhida = { ...item.escolhida, preco: esc.preco, em: esc.em, link: esc.link };
  const velho = item.melhor?.preco;
  if (velho && item.precoEm !== hoje) patch.anterior = velho;
  let aviso = null;
  if (m && velho && m.preco < velho) {
    const chegou = item.alvo && m.preco <= item.alvo && velho > item.alvo;
    if (chegou || m.preco <= velho * 0.95) aviso = { item: item.id, nome: item.nome, de: velho, para: m.preco, loja: m.loja, link: m.link, em: hoje, alvo: !!chegou };
  }
  return { oferta, item: patch, ponto: m ? { p: m.preco, l: m.loja, ...(esc ? { e: esc.preco } : {}) } : null, aviso };
}
