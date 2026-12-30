// Firestore e login de mentira, na memória, para testar as telas sem tocar em dados reais
const docs = globalThis.__docs ||= {}, ouv = new Set(); let logar;
const confere = v => { if (v === undefined) throw new Error('undefined não é aceito pelo Firestore'); if (v && typeof v === 'object') Object.values(v).forEach(confere); };
const junta = (a, b) => { const r = { ...a }; for (const k in b) r[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? junta(r[k] || {}, b[k]) : b[k]; return r; };
const avisa = c => ouv.forEach(o => (o.r.c === c) && o.manda());
export const initializeApp = () => ({}), getAuth = () => ({}), initializeFirestore = () => ({}), persistentLocalCache = () => ({}), persistentMultipleTabManager = () => ({});
export const getRedirectResult = async () => null, signInWithRedirect = async () => {}, signOut = async () => logar(null);
export class GoogleAuthProvider { setCustomParameters() {} static credential(t) { return t; } }
const eu = { email: 'teste@exemplo.com', displayName: 'Teste' };
export const signInWithPopup = async () => logar(eu), signInWithCredential = async () => logar(eu);
export const onAuthStateChanged = (_, f) => { logar = f; setTimeout(() => f(null), 10); };
export const collection = (_, c) => ({ c }), doc = (_, c, id) => ({ c, id });
export async function setDoc(r, d, op) {
  confere(d); const t = JSON.stringify(d).length; if (t > 1048576) throw new Error('documento maior que 1 MiB');
  if (op?.mergeFields && op.mergeFields.some(f => !(f in d))) throw new Error('campo fora dos dados');
  const c = docs[r.c] ||= {}; c[r.id] = op?.merge ? junta(c[r.id] || {}, d) : op?.mergeFields ? { ...c[r.id], ...d } : d; avisa(r.c);
}
export async function deleteDoc(r) { delete (docs[r.c] || {})[r.id]; avisa(r.c); }
export function onSnapshot(r, a, b) {
  const cb = typeof a === 'function' ? a : b, m = { fromCache: false, hasPendingWrites: false }, s = (id, d) => ({ id, exists: () => !!d, data: () => structuredClone(d), metadata: m });
  const o = { r, manda: () => setTimeout(() => ouv.has(o) && cb(r.id ? s(r.id, docs[r.c]?.[r.id]) : { metadata: m, forEach: f => Object.entries(docs[r.c] || {}).forEach(([i, d]) => f(s(i, d))) }), 0) };
  ouv.add(o); o.manda(); return () => ouv.delete(o);
}
