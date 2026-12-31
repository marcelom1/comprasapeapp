// Lojas consultadas direto, sem chave, e leitura do preço em páginas que a pessoa escolheu ("acompanhar pelo link").
// Usado pelo app e pelo robô: nada de navegador aqui. http({url, headers, pagina}) => {status, texto}
//   pagina: true = endereço qualquer, escolhido pela pessoa. Em resposta 3xx, texto é o endereço para onde ela aponta.
//
// Só entram em DIRETAS lojas que respondem nesta busca pública (plataforma VTEX) e cujo robots.txt não proíbe /api.
// Conferido em 30/12/2026. Fora por pedirem que robôs não usem esta busca: Philco, Britânia, Casa & Vídeo, Polishop, Mobly, Arno.
// Fora por bloquearem: Carrefour, Midea. Nessas, quem procura é a pessoa, pelos botões de PROCURAR.
// Conferido em 31/12/2026. O robots.txt também não deixa: Tramontina, Mondial, Brinox, Oxford, Coza, Spicy, Riachuelo, LG, Mueller,
//   Novo Mundo, Eletrosom, Balaroti, Poloar, Centralar, Abra Casa, Trousseau.
// Angeloni: as regras ficam em /eletro/robots.txt e proíbem a busca (/*ft=*). A página do produto pode: funciona pelo link.
// Magalu: recusa robôs (403), até no robots.txt. Só aparece pelo Google Shopping.
// Permitem, mas ficaram fora: Guaibim, Tumelero, Nichele, Todimo, Joli e Copafer (parecem regionais: conferir se entregam).
export class ErroFonte extends Error {}
export const seguro = u => /^https?:\/\//.test(u || '') ? u.replace(/^http:/, 'https:') : null;
export const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// diz com clareza quem está pedindo, para a loja poder recusar
const AGENTE = { 'User-Agent': 'Mozilla/5.0 (compatible; ComprasDoApe/1.1; +https://github.com/marcelom1/comprasapeapp)' };

const ELETRO = /\b(geladeiras?|refrigerador(?:es)?|freezer|frigobar|adega|fog(?:ao|oes)|cooktop|fornos?|micro-?\s?ondas|lava-?\s?(?:e seca|roupas?|loucas?)|maquina de lavar|lavadoras?|secadoras?|tanquinho|coifa|depurador|exaustor|purificador|bebedouro|ar[- ]condicionado|climatizador|ventilador|aquecedor|aspirador|air ?fryer|fritadeira|batedeira|liquidificador|processador|mixer|cafeteira|chaleira eletrica|torradeira|sanduicheira|grill|ferro de passar|panela eletrica|passadeira)\b/;
const TEXTIL = /\b(lenc(?:ol|ois)|toalhas?|edredo(?:m|ns)|colchas?|cobre-?\s?leito|cobertor(?:es)?|mantas?|fronhas?|travesseiros?|jogo de (?:cama|banho|mesa)|cortinas?|almofadas?|roup(?:ao|oes)|tapetes?|jogo americano|guardanapos?|panos? de prato|saia para cama|protetor de colchao)\b/;
// "luminária de mesa" e "jogo de cama" não são móveis
const MOVEL = /\b(sofas?|poltronas?|cadeiras?|(?<!\bde )(?:mesas?|camas?)|banquetas?|guarda-?\s?roupas?|roupeiros?|armarios?|comodas?|criado-?\s?mudo|racks?|pain(?:el|eis)|estantes?|escrivaninhas?|aparador(?:es)?|buffets?|cristaleiras?|sapateiras?|cabeceiras?|puffs?|penteadeiras?)\b/;
const BANHO = /\b(torneiras?|chuveiros?|duchas?|misturador(?:es)?|monocomandos?|registros?|cubas?|sif(?:ao|oes)|(?:vaso|assento) sanitario|toalheiros?|papeleiras?|saboneteiras?)\b/;
const DECOR = /\b(luminarias?|abajur(?:es)?|almofadas?|quadros?|porta-?\s?retratos?|relogios?|canecas?|capachos?|enfeites?|vasos?(?! sanitario))\b/;
export const DIRETAS = [
  { id: 'americanas', nome: 'Americanas', host: 'www.americanas.com.br', qtd: 20 },
  { id: 'telhanorte', nome: 'Telhanorte', host: 'www.telhanorte.com.br', qtd: 20 },
  { id: 'compracerta', nome: 'Compra Certa', host: 'www.compracerta.com.br', qtd: 10, so: ELETRO },
  { id: 'brastemp', nome: 'Brastemp', host: 'www.brastemp.com.br', qtd: 8, so: ELETRO },
  { id: 'consul', nome: 'Consul', host: 'www.consul.com.br', qtd: 8, so: ELETRO },
  { id: 'electrolux', nome: 'Electrolux', host: 'loja.electrolux.com.br', qtd: 10, so: ELETRO },
  // a partir do app 1.0.4
  { id: 'obramax', nome: 'Obramax', host: 'www.obramax.com.br', qtd: 12 },
  { id: 'webcontinental', nome: 'WebContinental', host: 'www.webcontinental.com.br', qtd: 20 },
  { id: 'lojasmm', nome: 'Lojas MM', host: 'www.lojasmm.com', qtd: 15 },
  { id: 'oster', nome: 'Oster', host: 'www.oster.com.br', qtd: 8, so: ELETRO },
  { id: 'cadence', nome: 'Cadence', host: 'www.cadence.com.br', qtd: 8, so: ELETRO },
  { id: 'karsten', nome: 'Karsten', host: 'www.karsten.com.br', qtd: 12, so: TEXTIL },
  // a partir do app 1.0.6
  { id: 'precolandia', nome: 'Preçolândia', host: 'www.precolandia.com.br', qtd: 12 },
  { id: 'sams', nome: "Sam's Club", host: 'www.samsclub.com.br', qtd: 12 },   // preço de sócio
  { id: 'casatema', nome: 'Casa Tema', host: 'www.casatema.com.br', qtd: 12, so: MOVEL },
  { id: 'zonacriativa', nome: 'Zona Criativa', host: 'www.zonacriativa.com.br', qtd: 10, so: DECOR },
  { id: 'docol', nome: 'Docol', host: 'www.docol.com.br', qtd: 10, so: BANHO },
  { id: 'altenburg', nome: 'Altenburg', host: 'www.altenburg.com.br', qtd: 10, so: TEXTIL },
  { id: 'dohler', nome: 'Döhler', host: 'www.dohler.com.br', qtd: 10, so: TEXTIL },
  { id: 'teka', nome: 'Teka', host: 'www.teka.com.br', qtd: 10, so: TEXTIL },
  { id: 'trussardi', nome: 'Trussardi', host: 'www.trussardi.com.br', qtd: 10, so: TEXTIL },
  { id: 'panasonic', nome: 'Panasonic', host: 'loja.panasonic.com.br', qtd: 8, so: ELETRO },
  { id: 'elgin', nome: 'Elgin', host: 'www.elgin.com.br', qtd: 8, so: ELETRO },
  { id: 'esmaltec', nome: 'Esmaltec', host: 'loja.esmaltec.com.br', qtd: 8, so: ELETRO },
  { id: 'kitchenaid', nome: 'KitchenAid', host: 'www.kitchenaid.com.br', qtd: 8, so: ELETRO },
  { id: 'walita', nome: 'Walita', host: 'www.walita.com.br', qtd: 8, so: ELETRO },
  { id: 'multilaser', nome: 'Multilaser', host: 'www.multilaser.com.br', qtd: 8, so: ELETRO },
  { id: 'wap', nome: 'WAP', host: 'loja.wap.ind.br', qtd: 8, so: ELETRO },
];

// Lojas para a pessoa abrir no navegador, com a busca já feita. O app e o robô não leem nada nelas.
const q = encodeURIComponent, traco = t => semAcento(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const PROCURAR = [
  { nome: 'Magalu', url: t => `https://www.magazineluiza.com.br/busca/${q(t).replace(/%20/g, '+')}/` },
  { nome: 'Angeloni', url: t => `https://www.angeloni.com.br/eletro/${q(t)}?map=ft` },
  { nome: 'Casa & Vídeo', url: t => `https://www.casaevideo.com.br/s?q=${q(t)}` },
  { nome: 'Philco', so: ELETRO, url: t => `https://www.philco.com.br/${q(t)}?_q=${q(t)}&map=ft` },
  { nome: 'Tok&Stok', fora: ELETRO, url: t => `https://www.tokstok.com.br/resultado-busca/${traco(t)}` },
  { nome: 'Leroy Merlin', url: t => `https://www.leroymerlin.com.br/search?term=${q(t)}` },
];
export function ondeProcurar(item) {
  const t = String(item.modelo?.termo || item.escolhas?.lista?.[0]?.termo || item.termo || item.nome || '').replace(/[/\\?#%]+/g, ' ').replace(/\s+/g, ' ').trim(), s = semAcento(t);
  return t ? PROCURAR.filter(l => (!l.so || l.so.test(s)) && !l.fora?.test(s)).map(l => ({ nome: l.nome, url: l.url(t) })) : [];
}

// ---------------- busca pública das lojas VTEX ----------------
const VTEX = '/api/catalog_system/pub/products/search';
async function pedirVtex(loja, resto, http) {
  const r = await http({ url: `https://${loja.host}${VTEX}${resto}`, headers: { ...AGENTE, Accept: 'application/json' } });
  if (r.status === 404) return [];
  if (r.status === 429) throw new ErroFonte('pediu para esperar, tente mais tarde');
  if (r.status !== 200 && r.status !== 206) throw new ErroFonte(`respondeu com erro ${r.status}`);
  let j; try { j = JSON.parse(r.texto); } catch { }
  if (!Array.isArray(j)) throw new ErroFonte('não respondeu como esperado');
  return j.map(p => ofertaVtex(loja, p)).filter(Boolean);
}
/** O menor preço à vista entre os vendedores que têm estoque. */
export function ofertaVtex(loja, p) {
  if (/usad|recondic|mostru/i.test([].concat(p['Condição do Item'] || []).join())) return null;
  let m = null;
  for (const it of p.items || []) for (const s of it.sellers || []) {
    const o = s.commertialOffer || {};
    if (!(o.Price > 0) || o.IsAvailable === false || o.AvailableQuantity === 0 || (m && m.preco <= o.Price)) continue;
    const pix = (o.Installments || []).find(x => /pix/i.test(x.PaymentSystemName || '') && x.NumberOfInstallments === 1)?.Value;
    m = { preco: o.Price, pix: pix > 0 && pix < o.Price ? pix : null, vendedor: s.sellerId === '1' ? '' : s.sellerName, img: it.images?.[0]?.imageUrl };
  }
  if (!m || !p.linkText) return null;
  const v = m.vendedor && !semAcento(m.vendedor).startsWith(semAcento(loja.nome)) ? `, ${String(m.vendedor).slice(0, 40)}` : '';
  return {
    fonte: loja.id, id: String(p.productId), titulo: p.productName, preco: m.preco, ...(m.pix ? { pix: m.pix } : {}), loja: loja.nome + v,
    link: `https://${loja.host}/${encodeURIComponent(p.linkText)}/p`, img: seguro(m.img)?.replace(/(\/arquivos\/ids\/\d+)(?:-\d+-\d+)?\//, '$1-200-200/') || null,
  };
}
/** Devolve null quando a loja não vende esse tipo de coisa (não conta como resposta nem como erro). */
export async function buscarDireta(loja, item, http) {
  const termo = String(item.termo || item.nome).replace(/\s+/g, ' ').trim(), acompanha = item.escolhida?.fonte === loja.id;
  if (loja.so && !loja.so.test(semAcento(termo)) && !acompanha) return null;
  const q = t => pedirVtex(loja, `?ft=${encodeURIComponent(t)}&_from=0&_to=${loja.qtd - 1}`, http), ps = termo.split(' ');
  let l = await q(termo);
  if (!l.length && ps.length > 3) l = await q(ps.slice(0, 3).join(' '));   // pedido comprido demais: tenta só o começo
  if (acompanha && !l.some(o => o.id === String(item.escolhida.id))) l.push(...await pedirVtex(loja, `?fq=productId:${encodeURIComponent(item.escolhida.id)}`, http));
  return l;
}

// ---------------- acompanhar pelo link ----------------
/** Acha o endereço no texto que o outro app compartilhou ("Olha isso: https://..."). */
export function acharLink(t) {
  const m = /https?:\/\/[^\s<>"']+/i.exec(String(t || '')); if (!m) return null;
  try {
    const u = new URL(m[0].replace(/[).,;!]+$/, '').replace(/^http:/i, 'https:')); u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid|srsltid|gad_|wbraid|gbraid|msclkid|_ga)/i.test(k)) u.searchParams.delete(k);
    return enderecoBom(u.href) ? u.href : null;
  } catch { return null; }
}
/** Só páginas públicas da internet: nada de rede de casa, número de IP ou porta diferente. */
export function enderecoBom(url) {
  try { const u = new URL(url), h = u.hostname; return u.protocol === 'https:' && !u.port && !u.username && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/i.test(h) && !/\.(local|localhost|internal|lan|home|arpa)$/i.test(h); } catch { return false; }
}
const nomeDoSite = h => { const p = h.replace(/^(www|loja|m|shop|store)\./, '').split('.')[0]; return p[0].toUpperCase() + p.slice(1); };

const regrasDe = new Map();
async function permitido(url, http) {
  const u = new URL(url);
  if (!regrasDe.has(u.hostname)) {
    const r = await http({ url: `https://${u.hostname}/robots.txt`, headers: AGENTE, pagina: true }).catch(() => null);
    regrasDe.set(u.hostname, r?.status === 200 && !/^\s*</.test(r.texto) ? r.texto : '');
  }
  return robotsPermite(regrasDe.get(u.hostname), u.pathname + u.search);
}
/** Regra do robots.txt: vale o grupo com o nosso nome ou, sem ele, o "*"; ganha a regra mais comprida. */
export function robotsPermite(txt, caminho) {
  const grupos = []; let g = null, lendoAgentes = false;
  for (const l of String(txt || '').split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(l); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!lendoAgentes) grupos.push(g = { a: [], r: [] }); g.a.push(v.toLowerCase()); lendoAgentes = true; }
    else { lendoAgentes = false; if (g && v) g.r.push([k === 'allow', v]); }
  }
  const meus = grupos.filter(x => x.a.includes('comprasdoape')), usar = meus.length ? meus : grupos.filter(x => x.a.includes('*'));
  let melhor = [true, -1];
  for (const [ok, v] of usar.flatMap(x => x.r)) {
    const fim = v.endsWith('$'), re = new RegExp('^' + (fim ? v.slice(0, -1) : v).split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (fim ? '$' : ''));
    if (re.test(caminho) && (v.length > melhor[1] || (v.length === melhor[1] && ok))) melhor = [ok, v.length];
  }
  return melhor[0];
}

/** Abre a página escolhida e devolve a oferta. Quem não deixa ler recebe um "não" claro, sem insistir. */
export async function lerLink(url, http, saltos = 0) {
  if (!enderecoBom(url)) throw new ErroFonte('não é um link que o app possa abrir');
  const u = new URL(url), direta = DIRETAS.find(d => d.host === u.hostname || 'www.' + u.hostname === d.host), slug = /^\/([^/]+)\/p\/?$/.exec(u.pathname)?.[1];
  if (direta && slug) {
    const l = await pedirVtex(direta, `/${slug}/p`, http); if (!l.length) throw new ErroFonte('está sem estoque ou saiu do site'); return l[0];
  }
  if (/(^|\.)(mercadolivre\.com\.br|mercadolibre\.com|mercadolivre\.com)$/.test(u.hostname)) throw new ErroFonte('só deixa ler o preço pela chave oficial, em Ajustes, e por link de produto do catálogo (com /p/MLB)');
  if (/(^|\.)shopee\.com\.br$/.test(u.hostname)) throw new ErroFonte('não deixa ler o preço pelo link');
  if (!await permitido(url, http)) throw new ErroFonte('pede que robôs não leiam esta página');
  const r = await http({ url, headers: { ...AGENTE, Accept: 'text/html', 'Accept-Language': 'pt-BR,pt;q=0.9' }, pagina: true });
  if (r.status >= 300 && r.status < 400 && r.texto) {
    if (saltos >= 5) throw new ErroFonte('fica mudando de endereço');
    return lerLink(new URL(r.texto, url).href.replace(/^http:/, 'https:'), http, saltos + 1);
  }
  if (r.status === 404 || r.status === 410) throw new ErroFonte('diz que esta página não existe mais');
  if ([401, 403, 429, 503].includes(r.status)) throw new ErroFonte('bloqueia a leitura automática');
  if (r.status !== 200) throw new ErroFonte(`respondeu com erro ${r.status}`);
  return { fonte: 'link', id: url, link: url, ...lerPagina(r.texto, url) };
}

const limpa = (s, n) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (t, e) => e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) || 32) : ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' })[e.toLowerCase()] ?? t).replace(/\s+/g, ' ').trim().slice(0, n);
/** Nos dados da página o ponto é decimal ("1299.90"); em texto comum é milhar ("1.299,90"). */
const valor = v => { if (typeof v === 'number') return v; const t = String(v ?? '').trim(); return /^\d+(\.\d+)?$/.test(t) ? parseFloat(t) : parseFloat(t.replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); };

/** Lê os dados que as lojas publicam para o Google (JSON-LD e metas). Nunca adivinha preço no meio do texto. */
export function lerPagina(html, url) {
  const metas = {};
  for (const [t] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const at = {}; for (const m of t.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) at[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4];
    const k = (at.property || at.name || at.itemprop || '').toLowerCase(); if (k && at.content != null) metas[k] ??= at.content;
  }
  const produtos = [], tipo = (o, re) => [].concat(o?.['@type'] || []).some(t => re.test(t));
  const andar = (o, n = 0) => { if (!o || typeof o !== 'object' || n > 8) return; if (Array.isArray(o)) return o.forEach(x => andar(x, n + 1)); if (tipo(o, /^(Individual)?Product(Group|Model)?$/i)) produtos.push(o); for (const k of ['@graph', 'mainEntity', 'hasVariant', 'itemListElement', 'item']) andar(o[k], n + 1); };
  for (const [, t] of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { andar(JSON.parse(t.replace(/[\u0000-\u001f]+/g, ' ').replace(/^\s*(<!--|\/\*<!\[CDATA\[\*\/)|(-->|\/\*\]\]>\*\/)\s*$/g, ''))); } catch { } }

  let preco = null, semEstoque = false, prod = null;
  for (const p of produtos) {
    const of = [].concat(p.offers || []).flatMap(o => o.offers ? [].concat(o.offers) : [o]).filter(o => !o.priceCurrency || o.priceCurrency === 'BRL');
    const com = of.map(o => ({ v: valor(o.price ?? o.lowPrice ?? [].concat(o.priceSpecification || [])[0]?.price), fora: /OutOfStock|SoldOut|Discontinued/i.test(o.availability || '') })).filter(o => o.v > 0);
    if (!com.length) continue;
    prod = p; const tem = com.filter(o => !o.fora); semEstoque = !tem.length; if (tem.length) preco = Math.min(...tem.map(o => o.v)); break;
  }
  if (semEstoque) throw new ErroFonte('está sem estoque');
  if (!(preco > 0) && !/^(?!BRL$)[A-Z]{3}$/.test(metas['product:price:currency'] || metas['og:price:currency'] || metas.pricecurrency || '')) {
    if (/out ?of ?stock|oos/i.test(metas['product:availability'] || metas['og:availability'] || '')) throw new ErroFonte('está sem estoque');
    preco = valor(metas['product:price:amount'] ?? metas['og:price:amount'] ?? metas.price ?? /itemprop=["']price["'][^>]*?content=["']([\d.,]+)["']/i.exec(html)?.[1]);
  }
  if (!(preco > 0)) throw new ErroFonte('não mostra o preço de um jeito que o app consiga ler');
  const img = [].concat(prod?.image || [])[0], h = new URL(url).hostname;
  let foto = seguro(limpa(typeof img === 'object' ? img?.url || img?.contentUrl : img, 900)) || seguro(limpa(metas['og:image'], 900));
  if (!foto && metas['og:image']) try { foto = seguro(new URL(metas['og:image'], url).href); } catch { }
  return { titulo: limpa(prod?.name || metas['og:title'] || /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1], 160) || nomeDoSite(h), preco: Math.round(preco * 100) / 100, loja: limpa(metas['og:site_name'], 30) || nomeDoSite(h), img: foto };
}
