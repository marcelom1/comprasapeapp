// Robô semanal: passa por todos os itens ainda não comprados, busca os preços nas lojas, grava o histórico e avisa das quedas.
// Roda no GitHub Actions (repositório privado compras-robo) com um único segredo: FIREBASE_SERVICE_ACCOUNT.
// As chaves das lojas ele lê do banco (config/chaves), onde o app as salvou. Sem dependências: só o Node.
// Os registros do GitHub não mostram nomes de itens, preços nem chaves.
import { createSign } from 'node:crypto';
import { buscaPreco, buscarOfertas, consolidar, conferirCom, compararCom, comReferencia, diferente, fontesProntas, resumirErros, FONTES } from '../js/precos.js';
import { conferirOfertas, compararFoto } from '../js/ia.js';

const MAX_GOOGLE = 110;      // buscas do Google Shopping por passada: com lista grande, passa a cada 15 dias para caber no plano grátis
const COM_SEGUNDA = 35;                // buscas por passada até as quais dá para repetir com o outro nome do produto
const TODA_SEMANA = 25;                 // até tantos itens, cabe consultar o Google Shopping toda semana e ainda sobra metade do limite grátis
const pausa = ms => new Promise(r => setTimeout(r, ms));

// ---------------- Firestore pela API REST ----------------
export const paraFs = v => v === null || v === undefined ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v }
    : Array.isArray(v) ? { arrayValue: { values: v.map(paraFs) } } : { mapValue: { fields: camposFs(v) } };
const camposFs = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, paraFs(v)]));
export const deFs = v => 'nullValue' in v ? null : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? Number(v.doubleValue)
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(deFs) : 'mapValue' in v ? objFs(v.mapValue.fields) : v.stringValue ?? v.timestampValue ?? null;
const objFs = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, deFs(v)]));

export async function abrirBanco(conta, rede = fetch) {
  const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url'), agora = Math.floor(Date.now() / 1000);
  const corpo = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: conta.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 });
  const jwt = corpo + '.' + createSign('RSA-SHA256').update(corpo).sign(conta.private_key).toString('base64url');
  const t = await (await rede('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }).toString() })).json();
  if (!t.access_token) throw new Error('O Firebase não aceitou a conta de serviço (segredo FIREBASE_SERVICE_ACCOUNT).');
  const base = `projects/${conta.project_id}/databases/(default)/documents`, url = 'https://firestore.googleapis.com/v1/' + base, h = { Authorization: 'Bearer ' + t.access_token, 'Content-Type': 'application/json' };
  const pedir = async (u, o) => { const r = await rede(u, { headers: h, ...o }); if (r.status === 404) return null; if (!r.ok) throw new Error('Firestore respondeu ' + r.status); return r.json(); };
  return {
    async listar(col) { const l = []; let p = ''; do { const j = await pedir(`${url}/${col}?pageSize=200${p && '&pageToken=' + encodeURIComponent(p)}`); for (const d of j?.documents || []) l.push({ ...objFs(d.fields), id: d.name.split('/').pop() }); p = j?.nextPageToken || ''; } while (p); return l; },
    async ler(col, id) { const d = await pedir(`${url}/${col}/${encodeURIComponent(id)}`); return d ? { ...objFs(d.fields), id } : null; },
    /** gravacoes: [{col, id, dados, campos?, existente?}]; campos = só estes caminhos (junta com o resto do documento) */
    async gravar(gravacoes) {
      if (!gravacoes.length) return;
      const r = await rede(`${url}:commit`, { method: 'POST', headers: h, body: JSON.stringify({ writes: gravacoes.map(g => ({ update: { name: `${base}/${g.col}/${g.id}`, fields: camposFs(g.dados) }, ...(g.campos ? { updateMask: { fieldPaths: g.campos } } : {}), ...(g.existente ? { currentDocument: { exists: true } } : {}) })) }) });
      if (!r.ok) throw new Error('Firestore não gravou: ' + r.status);
    },
  };
}

// ---------------- a passada ----------------
const http = async ({ url, method = 'GET', headers = {}, body = null }) => { const r = await fetch(url, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(30000) }); return { status: r.status, texto: r.status >= 300 && r.status < 400 ? r.headers.get('location') || '' : await r.text() }; };
/** Foto de um anúncio, para a IA comparar com a do item. */
export async function baixar(url, rede = fetch) {
  const r = await rede(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ComprasDoApe/1.1; +https://github.com/marcelom1/comprasapeapp)', Accept: 'image/webp,image/jpeg,image/png' } });
  const tipo = /^image\/(jpeg|png|webp)/.exec(r.headers.get('content-type') || '')?.[0]; if (!r.ok || !tipo) return null;
  const b = Buffer.from(await r.arrayBuffer()); return b.length && b.length < 1_500_000 ? `data:${tipo};base64,${b.toString('base64')}` : null;
}
export const semanaPar = d => Math.floor((Date.parse(d + 'T12:00:00Z') / 864e5 + 3) / 7) % 2 === 0;

export async function passar(banco, { hoje, espera = 1200, rede = http, conferir = conferirOfertas, comparar = compararFoto, log = console.log }) {
  const chaves = await banco.ler('config', 'chaves') || {}, prontas = fontesProntas(chaves, { diretas: true });
  const fim = async r => { await banco.gravar([{ col: 'config', id: 'robo', dados: { ultima: new Date().toISOString(), itens: 0, quedas: 0, erro: null, ...r } }]); return r; };
  const itens = (await banco.listar('itens')).filter(buscaPreco).sort((a, b) => (a.prioridade || 2) - (b.prioridade || 2));
  const comGoogle = prontas.includes('google') && (itens.length <= TODA_SEMANA || semanaPar(hoje));
  const outras = prontas.filter(f => f !== 'google'), respondeu = new Set(), porLoja = {};
  let comFoto = 0, notas = 0, fora = 0, feitos = 0, quedas = 0, google = 0, semResposta = 0; const erros = {};
  for (const [n, original] of itens.entries()) {
    const item = comReferencia(original);                // com anúncio de referência ou escolhas da IA, a busca é só por eles
    const fontes = prontas.filter(f => f !== 'google' || ((comGoogle || (outras.some(o => erros[o]) && !outras.some(o => respondeu.has(o)))) && google < MAX_GOOGLE));   // se as outras lojas falham, o Google cobre
    try {
      let res = await buscarOfertas(item, chaves, { http: rede, fontes, diretas: true, segunda: google < COM_SEGUNDA }); google += res.google;
      Object.assign(erros, res.erros); res.ok.forEach(f => respondeu.add(f)); for (const o of res.ofertas) porLoja[o.fonte] = (porLoja[o.fonte] || 0) + 1;
      if (chaves.gemini && res.ofertas.length) res.ofertas = await conferirCom(l => conferir(chaves.gemini, item, l), res.ofertas, item.modelo).catch(() => res.ofertas);
      const antes = await banco.ler('ofertas', item.id), foto = (item.temFoto && (await banco.ler('fotos', item.id))?.img) || item.mini || null;
      res = await compararCom(item, res, antes, foto, chaves.gemini ? (ft, l) => comparar(chaves.gemini, item, ft, l, baixar) : null);
      if (foto) { comFoto++; notas += res.ofertas.filter(o => o.foto != null).length; fora += res.ofertas.filter(diferente).length; }
      const g = consolidar(original, antes, res, hoje);
      if (!g.item) semResposta++;
      else {
        // "existente": se a pessoa apagou o item no meio da passada, não ressuscita
        await banco.gravar([
          { col: 'itens', id: item.id, dados: g.item, campos: Object.keys(g.item), existente: true },
          { col: 'ofertas', id: item.id, dados: g.oferta },
          ...(g.ponto ? [{ col: 'historico', id: item.id, dados: { pontos: { [hoje]: g.ponto } }, campos: [`pontos.\`${hoje}\``] }] : []),
          ...(g.aviso ? [{ col: 'avisos', id: item.id, dados: g.aviso }] : []),
        ]);
        feitos++; if (g.aviso) quedas++;
      }
    } catch (e) { semResposta++; log(`Item ${n + 1}: ${e.message}`); }
    await pausa(espera);
  }
  // o endereço dos links é da pessoa: vai para o app, nunca para o registro
  const lista = resumirErros(erros), semLink = resumirErros({ ...erros, link: erros.link && 'um link não respondeu' });
  log(`${feitos} de ${itens.length} itens atualizados, quedas de preço: ${quedas}, sem resposta: ${semResposta}. ${semLink.join('. ')}`);
  log('Ofertas aproveitadas: ' + (prontas.filter(f => respondeu.has(f)).map(f => `${FONTES[f]} ${porLoja[f] || 0}`).join(', ') || 'nenhuma'));
  if (comFoto) log(`Comparação com a foto: ${comFoto} itens, ${notas} ofertas com nota, ${fora} diferentes da foto.`);
  return fim({ itens: feitos, quedas, erro: lista.length ? lista.join('. ') + '.' : null });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const s = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!s) { console.log('::error::Cadastre o segredo FIREBASE_SERVICE_ACCOUNT neste repositório (veja o README do comprasapeapp).'); process.exit(1); }
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const r = await passar(await abrirBanco(JSON.parse(s)), { hoje });
  if (r.erro && !r.itens) process.exitCode = 1;
}
