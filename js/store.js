// Dados: Firebase (Firestore), igual aos apps Academia, Finanças e Ordens de Serviço.
//   itens/<id>       a lista de compras
//   ofertas/<id>     ofertas da última busca de cada item {lista, em, erros}
//   historico/<id>   um preço por dia de busca {pontos: {'AAAA-MM-DD': {p, l, e?}}}
//   fotos/<id>       foto grande (WebP ou JPEG em data URL) de um item ou de um ambiente
//   analises/<id>    foto de ambiente que a IA separou {comodo, em, mini, por, estado: lendo|pronta|erro, lendoEm, erro}
//   sugestoes/<id>   itens achados nas fotos, fora da lista principal até a pessoa aprovar
//   avisos/<id>      quedas de preço
//   config/geral {comodos, tipos, plano, repetidos, mantidos} · config/chaves (lojas) · config/robo (última atualização)
// Sem internet o Firestore guarda as gravações e envia quando a conexão voltar.
// A demonstração não usa o Firebase: os dados ficam só na memória.
import { FIREBASE, GOOGLE_WEB_CLIENT_ID } from './config.js';

const COLECOES = ['itens', 'analises', 'sugestoes', 'avisos', 'config'];
export const dados = { itens: {}, analises: {}, sugestoes: {}, avisos: {}, config: {} };
export let usuario = null, demo = false;
let fb = null, auth = null, db = null, soltar = [], meta = {}, aoMudar = () => {}, aoSair = () => {}, aoErrar = () => {};
const memoria = {};                     // só na demonstração: {colecao: {id: doc}}
const ouvintes = new Set();

export const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const quem = () => usuario ? (usuario.displayName || usuario.email) : 'demonstração';

export function ligar({ mudou, saiu, erro }) { aoMudar = mudou; aoSair = saiu; aoErrar = erro; }

export async function iniciar() {
  if (fb) return;
  const m = await import('../vendor/firebase.js');
  const app = m.initializeApp(FIREBASE);
  auth = m.getAuth(app);
  db = m.initializeFirestore(app, { localCache: m.persistentLocalCache({ tabManager: m.persistentMultipleTabManager() }) });
  m.getRedirectResult(auth).catch(e => console.error(e));
  fb = m;
  m.onAuthStateChanged(auth, u => { if (demo) return; usuario = u; parar(); if (u) ouvir(); else aoSair(); });
}
// No app Android o Google bloqueia o login dentro da tela do app: lá o login é pela janela nativa
const tokenAndroid = () => new Promise((ok, falha) => {
  window.onGoogleToken = (t, err) => { window.onGoogleToken = null; t ? ok(t) : falha(new Error(err || 'O Google não devolveu o login')); };
  Android.googleSignIn(GOOGLE_WEB_CLIENT_ID);
});
export async function entrar() {
  await iniciar();
  if (window.Android) return fb.signInWithCredential(auth, fb.GoogleAuthProvider.credential(await tokenAndroid()));
  const p = new fb.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
  try { await fb.signInWithPopup(auth, p); }
  catch (e) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) await fb.signInWithRedirect(auth, p);
    else if (e.code !== 'auth/popup-closed-by-user') throw e;
  }
}
export async function sair() { if (demo) { location.reload(); return; } parar(); await fb.signOut(auth); }

function parar() { soltar.forEach(f => f()); soltar = []; meta = {}; for (const c of COLECOES) dados[c] = {}; }
function falhou(e) {
  console.error(e);
  if (e?.code === 'permission-denied') { const mail = usuario?.email || ''; parar(); aoErrar(`A conta ${mail} não tem acesso a esta lista. Entre com a conta Google certa.`); fb.signOut(auth).catch(() => {}); }
  else aoErrar(null, 'Não deu para salvar: ' + (e?.message || e));
}
function ouvir() {
  for (const c of COLECOES) soltar.push(fb.onSnapshot(fb.collection(db, c), { includeMetadataChanges: true }, s => {
    const m = {}; s.forEach(d => { m[d.id] = { ...d.data(), id: d.id }; }); dados[c] = m;
    meta[c] = { pendente: s.metadata.hasPendingWrites, servidor: !s.metadata.fromCache };
    if (Object.keys(meta).length === COLECOES.length) aoMudar();
  }, falhou));
}
export function situacao() {
  if (demo) return 'Demonstração';
  const m = Object.values(meta); if (!m.length) return '';
  const on = m.every(x => x.servidor);
  return m.some(x => x.pendente) ? (on ? 'Salvando' : 'Sem internet, salva quando voltar') : on ? '' : 'Sem internet';
}

// ---------- gravar e ler ----------
/** Firestore não aceita undefined */
export function limpar(o) {
  if (Array.isArray(o)) return o.map(limpar);
  if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, limpar(v)]));
  return o;
}
const juntar = (a, b) => { const r = { ...a }; for (const [k, v] of Object.entries(b)) r[k] = v && typeof v === 'object' && !Array.isArray(v) && r[k] && typeof r[k] === 'object' && !Array.isArray(r[k]) ? juntar(r[k], v) : v; return r; };

/** Grava. inteiro=false junta com o que já existe. Não espera a internet: a tela muda na hora. */
export function salvar(col, id, obj, inteiro = false) {
  const o = limpar(obj); delete o.id;
  if (demo) {
    const c = memoria[col] ||= {}; c[id] = { ...(inteiro ? o : juntar(c[id] || {}, o)), id };
    avisarDemo(col); return;
  }
  // campos que são objetos (melhor, escolhida) precisam ser trocados por inteiro; só "pontos" do histórico é somado
  // a tela não espera o banco: a memória muda já, e o ouvinte confirma em seguida
  if (dados[col]) dados[col] = { ...dados[col], [id]: { ...(inteiro ? {} : dados[col][id]), ...o, id } };
  const opc = inteiro ? undefined : col === 'historico' ? { merge: true } : { mergeFields: Object.keys(o) };
  (opc ? fb.setDoc(fb.doc(db, col, id), o, opc) : fb.setDoc(fb.doc(db, col, id), o)).catch(falhou);
}
export function apagar(col, id) {
  if (demo) { delete (memoria[col] || {})[id]; avisarDemo(col); return; }
  if (dados[col]) { const { [id]: _, ...resto } = dados[col]; dados[col] = resto; }
  fb.deleteDoc(fb.doc(db, col, id)).catch(falhou);
}
/** Acompanha um documento (ofertas, histórico, foto). Devolve a função que para de acompanhar. */
export function acompanhar(col, id, cb) {
  if (demo) { const o = { col, id, cb }; ouvintes.add(o); cb((memoria[col] || {})[id] || null); return () => ouvintes.delete(o); }
  return fb.onSnapshot(fb.doc(db, col, id), s => cb(s.exists() ? { ...s.data(), id } : null, s.metadata.fromCache), e => { console.error(e); cb(null); });
}
/** Lê uma vez. Espera o servidor quando a cópia do aparelho não tem o documento. */
export const ler = (col, id) => new Promise(ok => {
  let fim = false, solta = null;
  const pronto = d => { if (fim) return; fim = true; clearTimeout(t); ok(d); setTimeout(() => solta?.(), 0); };
  const t = setTimeout(() => pronto(null), 8000);
  solta = acompanhar(col, id, (d, cache) => { if (d || !cache) pronto(d); });
});

function avisarDemo(col) {
  if (dados[col]) { dados[col] = { ...memoria[col] }; aoMudar(); }
  for (const o of [...ouvintes]) if (o.col === col) o.cb((memoria[col] || {})[o.id] || null);
}
export function entrarDemo(conteudo) {
  demo = true; usuario = null;
  for (const [c, docs] of Object.entries(conteudo)) { memoria[c] = {}; for (const [id, d] of Object.entries(docs)) memoria[c][id] = { ...d, id }; }
  for (const c of COLECOES) dados[c] = { ...(memoria[c] || {}) };
  aoMudar();
}
export async function tudo() {           // para o backup
  const r = { app: 'compras-do-ape', em: new Date().toISOString() };
  for (const c of ['itens', 'sugestoes', 'analises', 'config']) r[c] = Object.fromEntries(Object.entries(dados[c]).filter(([id]) => id !== 'chaves'));
  r.historico = {};
  for (const id of Object.keys(dados.itens)) { const h = await ler('historico', id); if (h) r.historico[id] = h; }
  return r;
}
