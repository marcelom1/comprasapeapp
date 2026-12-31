import * as S from './store.js';
import * as P from './precos.js';
import * as X from './exportar.js';
import { ondeProcurar } from './lojas.js';
import * as IA from './ia.js';
import { ETAPAS, BASICO, etapaDe, jaCoberto, oQueConferir, contaMudanca, textoLista, assinatura, paresDe, repetidosParaDecidir } from './plano.js';
import { COMODOS, TIPOS, REPO } from './config.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reais = (v, cent) => v == null ? '' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: cent ? 2 : 0, maximumFractionDigits: cent ? 2 : 0 });
const preco = v => reais(v, v % 1 !== 0 && v < 1000);
const hoje = () => new Date().toLocaleDateString('sv-SE');
const dataBR = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '';
const diasDesde = d => Math.round((Date.parse(hoje() + 'T12:00') - Date.parse(d + 'T12:00')) / 864e5);
const local = { ler: k => { try { return localStorage.getItem('compras-' + k) || ''; } catch { return ''; } }, por: (k, v) => { try { v ? localStorage.setItem('compras-' + k, v) : localStorage.removeItem('compras-' + k); } catch { } } };
const linkBom = u => /^https:\/\//.test(u || '') ? u : null;
const imgBoa = u => /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/.test(u || '') ? u : null;

let tela = 'inicio', filtro = { por: 'comodo', valor: '', status: 'falta', busca: '' }, folha = null, ocupado = false;

const comodos = () => S.dados.config.geral?.comodos?.length ? S.dados.config.geral.comodos : COMODOS;
const tipos = () => S.dados.config.geral?.tipos?.length ? S.dados.config.geral.tipos : TIPOS;
const itens = () => Object.values(S.dados.itens).sort((a, b) => (a.prioridade || 2) - (b.prioridade || 2) || String(a.nome).localeCompare(b.nome));
const chaves = () => S.dados.config.chaves || {};
const chaveIA = () => local.ler('gemini');
const tenho = i => i.status === 'tenho';                    // já era de vocês: conta como resolvido, mas não como gasto
const comprado = i => i.status === 'comprado' || tenho(i);
const custo = i => (unitario(i) || 0) * P.vezes(i);         // pacote com 6 copos cobre 6 copos
const gastoCom = i => tenho(i) ? 0 : i.pago ?? custo(i);
const porComprar = l => l.reduce((s, i) => s + custo(i), 0);
const unitario = i => i.escolhida?.preco ?? i.melhor?.preco ?? i.alvo ?? null;
const nomeDe = (l, id) => l.find(x => x.id === id)?.nome || 'Sem lugar';

// ================= trabalho em segundo plano =================
// id da foto ou do item, ou 'todos' => { fase, feitos, total }. Só deste aparelho: o que precisa continuar depois fica no banco.
const tarefas = new Map(), gira = '<i class="gira" aria-hidden="true"></i>';
function tarefa(id, t) { if (t) tarefas.set(id, { ...tarefas.get(id), ...t }); else tarefas.delete(id); if (!$('#app').hidden) desenhar(); }
/** O indicador do topo, visível em qualquer tela. */
function mostrarTrabalho() {
  const l = [...tarefas.values()], conta = l.filter(t => t.total), f = conta.reduce((s, t) => s + t.feitos, 0), n = conta.reduce((s, t) => s + t.total, 0);
  const e = $('#trabalho'), texto = l.some(t => t.fase === 'lendo') ? 'Lendo a foto' : n ? `${l.some(t => t.ia) ? 'Análise da IA' : 'Preços'}, ${f} de ${n}` : l.some(t => t.fase === 'ia') ? 'A IA está escolhendo' : l.length ? 'Buscando preços' : '';
  e.hidden = !texto; $('#situacao').hidden = !!texto; if (e.dataset.t !== texto) { e.dataset.t = texto; e.innerHTML = gira + esc(texto); window.Android?.trabalho?.(texto); }
}

// ================= avisos e perguntas =================
function avisar(t) { if (document.hidden) window.Android?.notificar?.(t); const e = $('#aviso'); e.textContent = t; e.hidden = false; subirAviso(); clearTimeout(avisar.t); avisar.t = setTimeout(() => e.hidden = true, 4500); }
/** Uma folha aberta cobre o resto da página: o aviso precisa subir para a camada dela, de novo a cada folha que abre. */
function subirAviso() { const e = $('#aviso'); if (e.hidden || !e.showPopover) return; try { if (e.matches(':popover-open')) e.hidePopover(); e.showPopover(); } catch { } }
function perguntar(titulo, corpo, ok) {
  return new Promise(res => {
    const d = $('#perg'); $('#pT').textContent = titulo; $('#pC').innerHTML = corpo; $('#pOk').textContent = ok; d.returnValue = '';
    d.onclose = () => res(d.returnValue === 'sim' ? Object.fromEntries(new FormData(d.querySelector('form'))) : null); d.showModal();
  });
}
async function comEspera(botao, texto, fn) {
  const antes = botao?.textContent; if (botao) { botao.disabled = true; botao.textContent = texto; }
  try { return await fn(t => { if (botao?.isConnected) botao.textContent = t; }); }
  catch (e) { console.error(e); avisar(e.message || 'Não deu certo. Tente de novo.'); }
  finally { if (botao?.isConnected) { botao.disabled = false; botao.textContent = antes; } }
}

// ================= rede (a parte nativa busca nas lojas; o navegador comum é barrado por elas) =================
const pedidos = new Map();
window.onHttp = (id, status, texto) => { const p = pedidos.get(id); pedidos.delete(id); p?.(status ? { status, texto } : null); };
// a parte nativa atende 4 pedidos por vez: a espera na fila não pode contar como loja que não respondeu
let vagas = 4; const espera = [];
async function naVez(f) { if (vagas) vagas--; else await new Promise(ok => espera.push(ok)); try { return await f(); } finally { const p = espera.shift(); p ? p() : vagas++; } }
async function http({ url, method = 'GET', headers = {}, body = null, pagina = false }) {
  if (window.Android?.http) {
    const id = S.novoId(), p = JSON.stringify({ url, method, headers, body });
    const r = await naVez(() => new Promise(ok => { pedidos.set(id, ok); setTimeout(() => window.onHttp(id, 0, ''), 40000); pagina ? Android.pagina(id, p) : Android.http(id, p); }));
    if (!r) throw new Error('sem resposta'); return r;
  }
  const r = await fetch(url, { method, headers, body }); return { status: r.status, texto: await r.text() };
}

// ================= busca de preços =================
/** Lojas sem chave que o app instalado aceita: nenhuma antes da 1.0.3, seis nela, e da 1.0.4 em diante ele mesmo diz quais. */
const LOJAS_103 = 'www.americanas.com.br,www.telhanorte.com.br,www.compracerta.com.br,www.brastemp.com.br,www.consul.com.br,loja.electrolux.com.br';
const diretas = () => window.Android?.pagina ? (window.Android.lojas?.() || LOJAS_103).split(',') : false;
const podeBuscar = () => !S.demo && (diretas() || P.temChaves(chaves()));
/** Agentes de busca e de validação: acha nas lojas, tira o que não serve e confere com a IA. */
async function procurar(item, fontes, segunda) {
  if (S.demo) { await new Promise(r => setTimeout(r, 500)); throw new Error('Na demonstração os preços são inventados. Entre com sua conta para buscar de verdade.'); }
  if (!podeBuscar()) throw new Error(window.Android ? 'Atualize o app em Ajustes, ou cadastre as chaves das lojas.' : 'A busca de preços funciona no app Android.');
  const r = await P.buscarOfertas(item, chaves(), { http, fontes, diretas: diretas(), segunda });
  if (!r.ok.length) throw new Error('Nenhuma loja respondeu. ' + P.resumirErros(r.erros).join('. ') + '.');
  if (chaveIA()) r.ofertas = await P.conferirCom(l => IA.conferirOfertas(chaveIA(), item, l), r.ofertas, item.modelo).catch(() => r.ofertas);
  return r;
}
/** Baixa a foto de um anúncio pela parte nativa (app 1.0.5 em diante). */
const baixar = url => naVez(() => new Promise(ok => { const id = S.novoId(); pedidos.set(id, r => ok(r?.status === 200 ? r.texto : null)); setTimeout(() => window.onHttp(id, 0, ''), 25000); Android.imagem(id, url); }));
/** A foto do item manda: as ofertas com aparência diferente vão para o fim. */
async function comparar(item, res, antes) {
  const foto = (item.temFoto && (await S.ler('fotos', item.id))?.img) || item.mini || null;
  return P.compararCom(item, res, antes, foto, chaveIA() && window.Android?.imagem ? (ft, l) => IA.compararFoto(chaveIA(), item, ft, l, baixar) : null);
}
async function atualizarItem(id, segunda, fontes) {
  tarefa(id, { fase: 'item' });
  try { return await buscarItem(id, segunda, fontes); } finally { tarefa(id, null); }
}
async function buscarItem(id, segunda, fontes) {
  const alvo = i => `${i?.modelo?.termo || ''}|${i?.escolhas?.quando || ''}`, busca = alvo(S.dados.itens[id]), item = P.comReferencia(S.dados.itens[id]), achou = await procurar(item, fontes, segunda), res = await comparar(item, achou, await S.ler('ofertas', id));
  const agora = S.dados.itens[id]; if (!agora) return { ...res, achou: 0 };      // apagado durante a busca
  if (alvo(agora) !== busca) return buscarItem(id, segunda, fontes);      // trocou a referência ou as escolhas no meio: estes resultados não valem mais
  const g = P.consolidar(agora, await S.ler('ofertas', id), res, hoje());
  S.salvar('ofertas', id, g.oferta, true);
  if (g.item) S.salvar('itens', id, g.item);
  if (g.ponto) S.salvar('historico', id, { pontos: { [hoje()]: g.ponto } });
  return { ...res, achou: g.oferta.lista.length };
}
// ---- fila de buscas: uma só, dois itens por vez. Espera o app voltar para a tela, tenta de novo quando as lojas falham e continua depois de fechar ----
const zero = () => ({ feitos: 0, total: 0, achou: 0, ia: 0, escolheu: 0, semLoja: 0 });
let fila = [], correndo = null, conta = zero(), saiu = 0, paradaIA = '';
const emCurso = new Set(), semResposta = new Map(), erroIA = new Map(), dorme = ms => new Promise(ok => setTimeout(ok, ms));
const naFila = id => fila.some(x => x.id === id) || [...emCurso].some(x => x.id === id);
const naFilaIA = () => [...emCurso, ...fila].filter(x => x.ia).length;
const andar = () => tarefa('todos', { feitos: conta.feitos, total: conta.total, ia: naFilaIA() > 0 });
const guardarFila = () => { const l = [...emCurso, ...fila].map(x => [x.id, !!x.google, x.ia || null]); local.por('fila', l.length ? JSON.stringify({ em: hoje(), l }) : ''); };
document.addEventListener('visibilitychange', () => { if (document.hidden) saiu = Date.now(); });
/** Do app 1.0.8 em diante a busca continua fora da tela. Antes dele o Android corta a internet em poucos segundos: melhor esperar do que falhar item por item. */
const segue = () => !!window.Android?.ativo?.(), parado = () => document.hidden && !segue() || navigator.onLine === false;
async function aVista() { while (parado()) await dorme(700); }
/** lista: [{ id, google, ia }]. google = pode gastar o Google Shopping com este item. ia = { peso, pedido }: a IA escolhe os melhores antes de buscar. */
function enfileirar(lista) {
  for (const x of lista) {
    semResposta.delete(x.id); if (x.ia) { erroIA.delete(x.id); if (pendentes.some(y => y.id === x.id)) guardarPendentes(pendentes.filter(y => y.id !== x.id)); }
    const ja = fila.find(y => y.id === x.id) || [...emCurso].find(y => y.id === x.id && (!x.ia || y.ia));
    if (x.ia && !ja?.ia) conta.ia++;
    if (ja) { ja.google ||= x.google; ja.ia ||= x.ia; } else { fila.push({ ...x, vez: 0 }); conta.total++; }
  }
  if (!fila.length) return;
  guardarFila(); andar(); correndo ||= correrFila();
}
async function correrFila() {
  let seguidas = 0, limites = 0;
  const leva = async () => {
    for (let x; (x = fila.shift());) {
      emCurso.add(x); await aVista(); const comecou = Date.now(); let pausa = 0;
      try {
        if (S.dados.itens[x.id]) { const sem = P.fontesProntas(chaves(), { diretas: diretas() }).filter(f => f !== 'google'); 
          if (x.ia) { if ((await escolherPara(x.id, x.ia, x.google)).temLoja) conta.escolheu++; else conta.semLoja++; limites = 0; }
          else if ((await atualizarItem(x.id, false, x.google ? undefined : sem)).achou) conta.achou++; }
        seguidas = 0; conta.feitos++;
      } catch (e) {
        if (x.ia && (e.chaveRuim || e.limite && ++limites > 3)) { fila.unshift(x); paradaIA = e.message; pararIA(); }
        else if (x.ia && e.limite) { fila.unshift(x); pausa = 45000; }      // costuma ser o limite por minuto: espera e tenta de novo
        else if (saiu >= comecou && !segue() || parado()) fila.push(x);       // a culpa não foi da loja: não conta como tentativa
        else {
          seguidas = e.semProduto ? 0 : seguidas + 1; if (!e.semProduto && ++x.vez < 3 && seguidas < 10) { fila.push(x); pausa = Math.min(12000, 2500 * seguidas); } else { (x.ia ? erroIA : semResposta).set(x.id, e.message); if (x.ia) guardarPendentes([...pendentes, { id: x.id, ia: x.ia }]); conta.feitos++; }
        }
      }
      emCurso.delete(x); guardarFila(); andar(); if (pausa) await dorme(pausa);
    }
  };
  await Promise.all([leva(), leva()]);
  const { achou, ia, escolheu, semLoja } = conta, total = conta.total - ia, n = semResposta.size; conta = zero(); correndo = null; tarefa('todos', null);
  avisar([paradaIA && !escolheu && !semLoja ? `A IA não conseguiu escolher. ${paradaIA}` : ia ? `A IA escolheu para ${escolheu + semLoja} ${escolheu + semLoja === 1 ? 'item' : 'itens'}. Veja em Ver análises, na Lista.${paradaIA ? ' ' + paradaIA : ''}` : '', total > 0 ? `Preços atualizados: ${achou} de ${total} ${total === 1 ? 'item' : 'itens'} com oferta.${n ? ` ${n} sem resposta das lojas. Veja o motivo na Lista.` : ''}` : ''].filter(Boolean).join(' '));
}
/** Tira da fila as escolhas que ainda não começaram. O que já foi escolhido fica. */
/** O que a IA ainda ia analisar quando parou, para continuar depois, mesmo fechando o app. */
let pendentes = (() => { try { return JSON.parse(local.ler('pendentes') || '[]'); } catch { return []; } })();
const guardarPendentes = l => { pendentes = l; local.por('pendentes', l.length ? JSON.stringify(l) : ''); };
const aContinuar = () => pendentes.filter(x => S.dados.itens[x.id] && !comprado(S.dados.itens[x.id]) && !naFila(x.id));
function pararIA() {
  const n = fila.filter(x => x.ia).length; guardarPendentes([...pendentes, ...fila.filter(x => x.ia).map(x => ({ id: x.id, ia: x.ia }))]); fila = fila.filter(x => !x.ia); conta.total -= n; conta.ia -= n; guardarFila(); if (correndo) andar();
}
/** Itens para a IA escolher: por comprar, sem escolha ainda e sem um anúncio que a própria pessoa já tenha definido. */
const semMelhor = () => itens().filter(i => !comprado(i) && !i.escolhas && !i.opiniao && !i.modelo && !i.escolhida && !i.links?.length);
const comMelhor = () => itens().filter(i => !comprado(i) && (i.escolhas || i.opiniao));
async function melhorDeTodos() {
  if (S.demo) return avisar('Na demonstração a IA fica desligada.');
  if (!chaveIA()) return avisar('Para isso o app precisa da chave do Gemini. Cadastre em Ajustes.');
  if (!podeBuscar()) return avisar(window.Android ? 'Atualize o app em Ajustes, ou cadastre as chaves das lojas.' : 'A busca de preços funciona no app Android.');
  if (naFilaIA()) return abrirEscolhas();
  const falta = semMelhor(), feitos = comMelhor(), todos = [...falta, ...feitos], p = todos.filter(i => i.acompanhar !== false), vendo = feitos.filter(i => !(i.escolhas || i.opiniao).livre), mesmo = itens().filter(i => !comprado(i));
  if (!mesmo.length) return avisar('Não há itens por comprar.');
  const op = (v, t, l, se = true) => l.length && se ? `<option value="${v}">${t} (${l.length})</option>` : '', dela = mesmo.length - todos.length;
  const r = await perguntar('Analisar todos com a IA', `<label>Quais itens<select name="quais">${op('todos', 'Todos os itens', todos)}${op('principais', 'Só os principais, sem as miudezas', p, p.length < todos.length)}${op('falta', 'Só os que ainda não têm análise', falta, feitos.length > 0)}${op('vendo', 'De novo, os que ela escolheu vendo os anúncios', vendo, vendo.length < todos.length)}${op('mesmo', 'Todos, até os que têm anúncio escolhido por vocês', mesmo, dela > 0)}</select></label><label style="margin-top:12px">O que pesa mais<select name="peso">${PESAR}</select></label>${COMO}<p class="nota" style="margin-top:10px">Para cada item, a IA indica até 3 produtos e explica por quê. A busca de preços passa a seguir só esses.${dela ? ` ${dela === 1 ? '1 item tem' : `${dela} itens têm`} anúncio escolhido por vocês e só ${dela === 1 ? 'entra' : 'entram'} na última opção de "Quais itens".` : ''}</p><p class="nota" style="margin-top:8px">Não gasta buscas do Google. Usa o limite grátis do Gemini: se ele acabar, o app para e depois continua de onde parou.</p>`, 'Analisar');
  if (!r) return; paradaIA = ''; guardarPendentes([]); erroIA.clear(); const quais = { principais: p, falta, vendo, mesmo }[r.quais] || todos;
  enfileirar(quais.filter(i => S.dados.itens[i.id]).map(i => ({ id: i.id, google: false, ia: { peso: r.peso, modo: r.modo } }))); avisar('A IA começou. Pode continuar usando o app.'); abrirEscolhas();
}
function continuarIA() {
  if (!chaveIA()) return avisar('Para isso o app precisa da chave do Gemini. Cadastre em Ajustes.');
  if (!podeBuscar()) return avisar('A busca de preços funciona no app Android.');
  paradaIA = ''; const l = aContinuar(); if (!l.length) return; enfileirar(l.map(x => ({ id: x.id, google: false, ia: x.ia }))); abrirEscolhas();
}
/** Os botões da análise, sempre com os mesmos nomes: começar, continuar o que parou e ver o resultado. */
function botoesIA(ver = true) {
  const n = comMelhor().length, f = naFilaIA(), c = aContinuar().length;
  if (f) return ver ? `<button data-a="verEscolhas">${gira}Analisando, ${f === 1 ? 'falta 1' : `faltam ${f}`}</button>` : '';
  return `${c ? `<button class="pri" data-a="continuarIA">Continuar a análise (${c})</button>` : ''}<button class="${c || n ? '' : 'pri'}" data-a="melhorTodos">Analisar todos com a IA</button>${ver && n ? `<button data-a="verEscolhas">Ver análises (${n})</button>` : ''}`;
}
const melhoresHtml = () => filtro.status === 'falta' && itens().some(i => !comprado(i)) ? `<div class="linha" style="margin-top:16px">${botoesIA()}<button data-a="exportar">Exportar com links e preços</button></div>` : '';
/** Todas as indicações da IA em um lugar só. */
function abrirEscolhas() {
  const cartao = i => { const e = i.escolhas || i.opiniao, x = i.escolhas ? e.lista[i.melhor?.e] || e.lista[0] : e.lista[0], v = i.escolhas ? unitario(i) : null;
    return `<article class="escolha"><button class="item" data-a="abrirEscolha" data-id="${esc(i.id)}">${mini(i)}<span><span class="nome">${esc(i.nome)}${i.qtd > 1 ? ` (${i.qtd})` : ''}</span><span class="det">${esc(x.nome)}</span>${i.escolhas && i.melhor?.loja ? `<span class="det">${esc(i.melhor.loja)}</span>` : ''}</span><span class="preco num">${v != null ? valores(i) : ''}</span></button><p>${esc(x.porque)}</p></article>`; };
  const corpo = () => {
    const l = comMelhor(), com = l.filter(i => i.escolhas), sem = l.filter(i => !i.escolhas), f = naFilaIA(), ruins = [...erroIA].filter(([id]) => S.dados.itens[id]);
    return `${f ? `<div class="faixa"><p role="status">${gira}A IA está analisando. ${f === 1 ? 'Falta 1 item' : `Faltam ${f} itens`}.</p><p class="nota">Pode sair desta tela: os resultados vão aparecendo aqui.</p><button class="peq" data-a="pararIA">Parar</button></div>` : ''}
      ${!f && paradaIA ? `<div class="faixa"><p>A IA parou antes do fim.</p><p class="nota">${esc(paradaIA)}</p></div>` : ''}
      ${!f && ruins.length ? `<div class="faixa"><p>${ruins.length === 1 ? '1 item ficou' : `${ruins.length} itens ficaram`} sem análise: ${esc(ruins.map(([id]) => S.dados.itens[id].nome).join(', '))}.</p><p class="nota">${esc(ruins[0][1])}</p></div>` : ''}
      ${f ? '' : `<div class="linha" style="margin:14px 0">${botoesIA(false)}</div>`}
      ${com.length ? `<section><h2>À venda agora</h2><p class="nota">Toque no item para ver as outras indicações, os motivos e o link da loja.</p>${com.map(cartao).join('')}</section>` : ''}
      ${sem.length ? `<section><h2>Sem loja no momento</h2><p class="nota">A IA indicou, mas nenhuma loja consultada tem agora. A busca destes itens continua pelo nome.</p>${sem.map(cartao).join('')}</section>` : ''}
      ${l.length ? '<p class="nota">É a opinião da IA. Ela não leu avaliações nem testes: confira antes de comprar.</p>' : f ? '' : '<p>Nenhuma análise ainda.</p>'}`;
  };
  abrirFolha('Análises da IA', corpo(), { redesenha: () => { $('.corpo').innerHTML = corpo(); } });
}
function faixaSemResposta() {
  const l = [...semResposta].filter(([id]) => S.dados.itens[id] && !comprado(S.dados.itens[id])); if (!l.length || correndo) return '';
  return `<div class="faixa" style="margin-top:16px"><p>${l.length === 1 ? '1 item ficou' : `${l.length} itens ficaram`} sem resposta das lojas.</p><p class="nota">${esc(l[0][1])}</p><button class="peq" data-a="tentarFila">Tentar de novo</button></div>`;
}
/** Primeira busca dos itens que entraram sem preço (lista básica). Sem o Google Shopping, para não gastar o limite: ele entra com o robô. */
function buscarSemPreco() {
  if (S.demo || !P.fontesProntas(chaves(), { diretas: diretas() }).some(f => f !== 'google')) return;
  enfileirar(itens().filter(i => !comprado(i) && !i.precoEm && !tarefas.has(i.id) && i.por === S.quem()).map(i => ({ id: i.id, google: false })));
}
/** Todos mesmo: os que estão fora da atualização semanal também, só que sem gastar o Google Shopping com eles. */
function atualizarTodos() {
  if (S.demo) return avisar('Na demonstração os preços são inventados. Entre com sua conta para buscar de verdade.');
  if (!podeBuscar()) return avisar(window.Android ? 'Atualize o app em Ajustes, ou cadastre as chaves das lojas.' : 'A busca de preços funciona no app Android.');
  const l = itens().filter(i => !comprado(i)); if (!l.length) return avisar('Não há itens por comprar.');
  avisar('Buscando os preços. Pode continuar usando o app.'); enfileirar(l.map(i => ({ id: i.id, google: P.buscaPreco(i) })));
}
/** O app fechou no meio da fila: continua do que faltava, se foi hoje. */
function retomarFila() {
  let g = null; try { g = JSON.parse(local.ler('fila') || 'null'); } catch { }
  if (g?.em === hoje() && podeBuscar()) enfileirar(g.l.filter(([id]) => S.dados.itens[id] && !comprado(S.dados.itens[id])).map(([id, google, ia]) => ({ id, google, ...(ia && chaveIA() ? { ia } : {}) }))); else local.por('fila', '');
}

// ================= imagens =================
const abrirImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Não consegui abrir esta imagem.')); i.src = src; });
function reduzir(img, lado, q, corte) {
  const [x, y, w, h] = corte || [0, 0, img.naturalWidth, img.naturalHeight], k = Math.min(1, lado / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
  // WebP ocupa menos da metade do JPEG com qualidade parecida; quem não sabe gravar WebP devolve outro formato
  const p = c.toDataURL('image/webp', q - .05); return p.startsWith('data:image/webp') ? p : c.toDataURL('image/jpeg', q);
}
const kbDe = d => Math.max(1, Math.round(d.length / 1024));
/** Cada documento do Firestore aceita até 1 MiB: diminui até caber com folga. */
function grande(img) { for (const [l, q] of [[1400, .8], [1200, .72], [1000, .65], [800, .6]]) { const d = reduzir(img, l, q); if (d.length < 700000) return d; } return reduzir(img, 600, .5); }
const quadrado = img => { const w = img.naturalWidth, h = img.naturalHeight, l = Math.min(w, h); return reduzir(img, 160, .7, [(w - l) / 2, (h - l) / 2, l, l]); };
/** Quadrado em volta do item, com um pouco do ambiente: item alto aparece inteiro e item pequeno não fica borrado. */
function areaDoItem([y1, x1, y2, x2], W, H) {
  const x = x1 / 1000 * W, y = y1 / 1000 * H, w = (x2 - x1) / 1000 * W, h = (y2 - y1) / 1000 * H, menor = Math.min(W, H);
  const l = Math.min(menor, Math.max(Math.max(w, h) * 1.12, menor * .18)), cabe = (c, max) => Math.max(0, Math.min(max - l, c - l / 2));
  return [cabe(x + w / 2, W), cabe(y + h / 2, H), l, l];
}
function escolherFoto(camera) {
  return new Promise(ok => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; if (camera) i.setAttribute('capture', 'environment');
    i.onchange = async () => { const f = i.files[0]; if (!f) return ok(null); const u = URL.createObjectURL(f); try { ok(await abrirImg(u)); } catch (e) { avisar(e.message); ok(null); } finally { setTimeout(() => URL.revokeObjectURL(u), 2000); } };
    i.oncancel = () => ok(null); i.click();
  });
}

// ================= telas =================
function desenhar() {
  $('#login').hidden = true; $('#app').hidden = $('#nav').hidden = false;
  $('#situacao').textContent = S.situacao(); mostrarTrabalho();
  for (const t of ['inicio', 'lista', 'fotos', 'ajustes']) $('#t-' + t).hidden = t !== tela;
  document.querySelectorAll('#nav [data-t]').forEach(b => b.dataset.t === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const n = Object.values(S.dados.sugestoes).length; $('#nSug').hidden = !n; $('#nSug').textContent = n;
  // não redesenha por cima de quem está digitando
  if (tela === 'ajustes' && $('#t-ajustes').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  ({ inicio: telaInicio, lista: telaLista, fotos: telaFotos, ajustes: telaAjustes })[tela]();
  if (folha?.redesenha) folha.redesenha();
  if (!retomou) setTimeout(retomar, 0);
  agendarRepetidos();
  if (!olhouLink || recebido) { olhouLink = true; setTimeout(window.onCompartilhado, 0); }
}
function ir(t) { tela = t; desenhar(); scrollTo(0, 0); }

/** Encaixa os cômodos na planta em blocos de três: um grande e dois pequenos. */
function formato(i, n) { const r = n % 3, ini = n - r; if (i < ini) return i % 3 ? 'p' : 'g'; return r === 1 ? 'l' : 'm'; }
function telaInicio() {
  const l = itens(), falta = l.filter(i => !comprado(i)), feitos = l.filter(comprado);
  const soma = porComprar(falta), gasto = feitos.reduce((s, i) => s + gastoCom(i), 0);
  const sem = falta.filter(i => unitario(i) == null).length, cs = comodos();
  const titulo = !l.length ? 'O apê está vazio. Comece pela primeira coisa que você precisa.'
    : !falta.length ? 'Tudo resolvido. O apê está pronto.'
      : `${falta.length === 1 ? 'Falta 1 item' : `Faltam ${falta.length} itens`}${soma ? `, cerca de ${reais(soma)}` : ''}`;
  const sub = [gasto ? `${reais(gasto)} já gastos` : '', sem && soma ? `${sem} ainda sem preço` : ''].filter(Boolean).join(' e ');
  const planta = cs.map((c, k) => {
    const d = l.filter(i => i.comodo === c.id), f = d.filter(comprado).length, r = porComprar(d.filter(i => !comprado(i)));
    const g = d.filter(comprado).reduce((s, i) => s + gastoCom(i), 0), passou = c.orcamento && g + r > c.orcamento, F = formato(k, cs.length);
    return `<button class="comodo ${F}" style="--p:${d.length ? Math.round(f / d.length * 100) : 0}%" data-a="comodo" data-id="${esc(c.id)}"><b>${esc(c.nome)}</b>
      <span>${d.length ? `${f} de ${d.length}` : 'Vazio'}${r && F !== 'p' ? `<br>${passou ? `<span class="subiu">${reais(r)} por comprar, passa do orçamento</span>` : `${reais(r)} por comprar`}` : r ? `<br>${reais(r)}` : ''}</span></button>`;
  }).join('');
  const rob = S.dados.config.robo, velho = falta.length && (() => { const d = falta.filter(P.buscaPreco).map(i => i.precoEm).filter(Boolean).sort().at(-1); return d && diasDesde(d) > 8 ? diasDesde(d) : 0; })();
  const quedas = Object.values(S.dados.avisos).filter(a => S.dados.itens[a.item] && !comprado(S.dados.itens[a.item]) && P.avisoVale(a, S.dados.itens[a.item], hoje())).sort((a, b) => b.em.localeCompare(a.em)).slice(0, 6);
  $('#t-inicio').innerHTML = `<div class="resumo"><h2>${titulo}</h2>${sub ? `<p>${sub}</p>` : ''}</div>
    <div class="planta">${planta}</div>
    ${faixaRepetidos()}
    ${l.length ? etapasHtml(l) : ''}
    ${velho ? `<div class="bloco"><div class="faixa"><p>Os preços têm ${velho} dias.${rob?.erro ? ' ' + esc(rob.erro) : ''}</p><button class="peq" data-a="todos">Atualizar agora</button></div></div>` : ''}
    ${quedas.length ? `<div class="bloco"><h2>Preços que caíram</h2><div>${quedas.map(a => { const i = S.dados.itens[a.item]; return `<button class="item" data-a="abrir" data-id="${esc(i.id)}">${mini(i)}<span><span class="nome">${esc(i.nome)}</span><span class="det">${esc(i.melhor.loja)}, em ${dataBR(a.em)}${a.alvo ? '. Chegou no seu preço' : ''}</span></span><span class="preco num">${preco(i.melhor.preco)}<small class="desceu">era ${preco(a.de)}</small></span></button>`; }).join('')}</div></div>` : ''}
    ${!l.length ? `<div class="bloco"><p>Marque o que falta e o que vocês já têm em uma lista pronta, por cômodo.</p><div class="linha"><button class="pri" data-a="basico">Começar pela lista básica</button><button data-a="novo">Adicionar item</button><button data-a="ir" data-t="fotos">Começar por uma foto</button></div></div>` : ''}`;
}
/** As três etapas, com quanto falta em cada uma, e a conta de quanto guardar até a mudança. */
function etapasHtml(l) {
  const linhas = ETAPAS.map(e => {
    const d = l.filter(i => etapaDe(i) === e.id), f = d.filter(comprado).length, r = porComprar(d.filter(i => !comprado(i)));
    return `<button class="etapa" data-a="etapa" data-id="${e.id}" style="--p:${d.length ? Math.round(f / d.length * 100) : 0}%"><span><b>${e.nome}</b><span class="det">${d.length ? `${f} de ${d.length} ${d.length === 1 ? 'resolvido' : 'resolvidos'}` : e.det}</span></span><span class="num">${r ? reais(r) : d.length && f === d.length ? 'Pronto' : ''}</span></button>`;
  }).join('');
  return `<div class="bloco"><h2>Comprar primeiro</h2><div>${linhas}</div>${mudancaHtml(l)}<div class="linha"><button class="peq" data-a="basico">Ver a lista básica</button></div></div>`;
}
const plano = () => S.dados.config.geral?.plano || {};
function mudancaHtml(l) {
  const p = plano(), d = l.filter(i => etapaDe(i) === '1' && !comprado(i)), sem = d.filter(i => unitario(i) == null).length;
  if (!p.data) return d.length ? '<div class="faixa"><p>Já sabem quando vão se mudar? Dá para calcular quanto guardar por mês.</p><button class="peq" data-a="planejar">Calcular</button></div>' : '';
  const c = contaMudanca({ soma: porComprar(d), margem: p.margem ?? 10, guardado: p.guardado, data: p.data }, hoje()), quando = `${dataBR(p.data)}/${p.data.slice(0, 4)}`;
  const texto = !d.length ? `Mudança em ${quando}. Não falta nada da etapa Para mudar.`
    : c.dias < 0 ? `A data da mudança, ${quando}, já passou. Faltam ${d.length} ${d.length === 1 ? 'item' : 'itens'} da etapa Para mudar.`
      : !c.falta ? (c.precisa ? `Mudança em ${quando}. O que vocês têm guardado cobre a etapa Para mudar.` : `Mudança em ${quando}. Falta o preço dos itens para fazer a conta.`)
        : c.porMes ? `<b class="num">Guardem ${reais(c.porMes)} por mês</b> até a mudança, em ${quando}.` : `<b class="num">Faltam ${reais(c.falta)}</b> para a mudança, em ${quando}.`;
  const det = d.length && c.precisa ? `Para mudar: ${reais(c.precisa)}${(p.margem ?? 10) ? `, com ${p.margem ?? 10}% para frete e instalação` : ''}${p.guardado ? `. Já guardado: ${reais(p.guardado)}` : ''}.${sem ? ` ${sem} ${sem === 1 ? 'item ainda está' : 'itens ainda estão'} sem preço.` : ''}` : '';
  return `<div class="faixa"><p>${texto}</p>${det ? `<p class="nota num">${det}</p>` : ''}<button class="peq" data-a="planejar">Mudar</button></div>`;
}
async function planejar() {
  const p = plano(), m = p.margem ?? 10;
  const r = await perguntar('Até a mudança', `<div class="pilha"><label>Data da mudança<input name="data" type="date" value="${esc(p.data)}"></label><label>Quanto já têm guardado para isso<input name="guardado" inputmode="decimal" value="${p.guardado ? String(p.guardado).replace('.', ',') : ''}" placeholder="R$"></label>
    <label>Margem para frete e instalação<select name="margem">${[0, 10, 15, 20].map(x => `<option value="${x}" ${x === m ? 'selected' : ''}>${x ? x + '%' : 'Sem margem'}</option>`).join('')}</select></label><p class="nota">A conta usa só os itens da etapa Para mudar. Conforme forem comprando, atualizem o valor guardado.</p></div>`, 'Salvar');
  if (r) S.salvar('config', 'geral', { plano: { data: /^\d{4}-\d\d-\d\d$/.test(r.data) ? r.data : null, guardado: P.numero(r.guardado) || 0, margem: +r.margem } });
}

// ---- itens repetidos: a IA aponta e explica, a pessoa decide ----
const geral = () => S.dados.config.geral || {};
const repetidos = () => repetidosParaDecidir(geral().repetidos?.grupos, itens(), geral().mantidos);
function faixaRepetidos() {
  const n = repetidos().length; if (!n) return '';
  return `<div class="faixa" style="margin-top:16px"><p>${n === 1 ? 'Há uma possível repetição na lista.' : `Há ${n} possíveis repetições na lista.`}</p><button class="peq" data-a="verRepetidos">Conferir</button></div>`;
}
async function procurarRepetidos() {
  const l = itens(), marca = assinatura(l), antes = repetidos().length;
  const grupos = l.length > 1 ? await IA.acharRepetidos(chaveIA(), l, comodos()) : [];
  S.salvar('config', 'geral', { repetidos: { assinatura: marca, grupos, em: hoje() } });
  return repetidos().length - antes;
}
/** Confere sozinho quando a lista muda, depois de alguns segundos parada. Se falhar, só tenta de novo na próxima mudança. */
let conferida = null, relogio = 0;
function agendarRepetidos() {
  if (S.demo || !chaveIA()) return;
  const m = assinatura(itens()); if (m === conferida || m === geral().repetidos?.assinatura) return;
  conferida = m; clearTimeout(relogio);
  relogio = setTimeout(async () => {
    if (assinatura(itens()) !== m || $('#app').hidden) return;
    try { if (await procurarRepetidos() > 0) { avisar('Há itens que parecem repetidos. Confira na Planta ou na Lista.'); desenhar(); } } catch (e) { console.warn('repetidos:', e.message); }
  }, 8000);
}
function abrirRepetidos() {
  const corpo = () => {
    const l = repetidos();
    return l.length ? `<p class="nota">Nada sai da lista sem vocês decidirem. O que escolherem manter não volta a aparecer aqui.</p>${l.map(g => `<section class="rep"><h2>${g.tipo === 'repetido' ? 'Parece o mesmo item' : 'Talvez não precisem de todos'}</h2>${g.motivo ? `<p class="nota">${esc(g.motivo)}</p>` : ''}
      ${g.ids.map(id => { const i = S.dados.itens[id], v = comprado(i) ? null : unitario(i); return `<div class="repi">${mini(i)}<span><span class="nome">${esc(i.nome)}${i.qtd > 1 ? ` (${i.qtd})` : ''}</span><span class="det">${esc([nomeDe(comodos(), i.comodo), tenho(i) ? 'já temos' : comprado(i) ? 'comprado' : v != null ? preco(v) : 'sem preço'].join(', '))}</span></span><button class="peq perigo" data-a="tirarRepetido" data-id="${esc(id)}" aria-label="Tirar ${esc(i.nome)} da lista">Tirar</button></div>`; }).join('')}
      <div><button data-a="manterRepetidos" data-ids="${esc(g.ids.join(' '))}">Manter ${g.ids.length === 2 ? 'os dois' : 'todos'}</button></div></section>`).join('')}` : '<p>Tudo decidido. Não há mais repetições para conferir.</p><div><button data-a="fechar">Fechar</button></div>';
  };
  abrirFolha('Itens repetidos', corpo(), { redesenha: () => { $('.corpo').innerHTML = corpo(); } });
}
function apagarDeVez(id) {
  for (const c of ['itens', 'ofertas', 'historico', 'fotos']) S.apagar(c, id);
  for (const a of Object.values(S.dados.avisos)) if (a.item === id) S.apagar('avisos', a.id);
}

// ---- lista básica: a pessoa marca o que falta e o que já tem ----
function abrirBasico() {
  const marcas = new Map(), l = itens(), feitos = new Set(BASICO.filter(b => jaCoberto(b, l)).map(b => b.n));
  // o cômodo pode ter sido renomeado ou apagado em Ajustes
  const lugar = b => comodos().find(c => c.id === b.comodo) || comodos().find(c => P.semAcento(c.nome) === b.comodo);
  const grupos = COMODOS.map(c => [c, BASICO.filter(b => b.comodo === c.id)]).filter(g => g[1].length);
  const op = (b, v, t) => `<button class="peq" data-a="marcar" data-n="${b.n}" data-v="${v}" aria-pressed="false" aria-label="${esc(b.nome)}: ${t}">${t}</button>`;
  abrirFolha('Lista básica', `<p class="nota">O básico para duas pessoas. Marquem só o que fizer sentido: o resto fica de fora. Dá para mudar tudo depois.</p>
    ${grupos.map(([c, bs]) => `<section class="grupo" style="margin:0"><header><h2>${esc(lugar(bs[0])?.nome || c.nome)}</h2></header>${ETAPAS.map(e => bs.filter(b => String(b.prioridade) === e.id).map(b => `<div class="bas"><span><span class="nome">${esc(b.nome)}${b.qtd > 1 ? ` (${b.qtd})` : ''}</span><span class="det">${e.nome}</span></span>${feitos.has(b.n) ? '<span class="nota">Já está na lista</span>' : `<span class="linha">${op(b, 'falta', 'Falta')}${op(b, 'tenho', 'Já temos')}</span>`}</div>`).join('')).join('')}</section>`).join('')}
    <div class="rodape"><button class="pri" data-a="porBasico" disabled>Marque o que falta</button></div>`);
  folha.marcar = b => {
    const n = +b.dataset.n, v = marcas.get(n) === b.dataset.v ? null : b.dataset.v; v ? marcas.set(n, v) : marcas.delete(n);
    for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x.dataset.v === v);
    const p = $('[data-a=porBasico]'); p.disabled = !marcas.size; p.textContent = marcas.size ? `Pôr ${marcas.size} na lista` : 'Marque o que falta';
  };
  folha.por = () => {
    const agora = itens(); let falta = 0, tem = 0;
    for (const [n, v] of marcas) {
      const b = BASICO[n]; if (jaCoberto(b, agora)) continue;           // a outra pessoa pode ter posto enquanto esta marcava
      v === 'falta' ? falta++ : tem++;
      S.salvar('itens', S.novoId(), { nome: b.nome, termo: b.nome, comodo: lugar(b)?.id || '', tipo: tipos().find(t => t.id === b.tipo)?.id || tipos()[0].id, qtd: b.qtd, prioridade: b.prioridade, acompanhar: b.acompanhar, alvo: null, obs: '', status: v, criado: Date.now(), por: S.quem() }, true);
    }
    fecharFolha(); ir('inicio');
    avisar([falta ? `${falta} ${falta === 1 ? 'item entrou' : 'itens entraram'} na lista` : '', tem ? `${tem} ${tem === 1 ? 'marcado' : 'marcados'} como já têm` : ''].filter(Boolean).join(' e ') + '.' + (falta && podeBuscar() ? ' Buscando os preços.' : ''));
    buscarSemPreco();
  };
}
const mini = i => imgBoa(i.mini || i.modelo?.img) ? `<img class="mini" src="${esc(i.mini || i.modelo.img)}" alt="" referrerpolicy="no-referrer">` : `<span class="mini" aria-hidden="true">${esc((i.nome || '?')[0].toUpperCase())}</span>`;
/** Total em destaque e, com mais de uma unidade, o valor de cada uma (ou de cada pacote) embaixo. */
function valores(i) {
  const u = unitario(i), n = P.vezes(i); if (u == null) return ''; if ((i.qtd || 1) < 2) return preco(u);
  return `${preco(custo(i))}<small class="cada">${n < i.qtd ? `${n} ${n === 1 ? 'pacote' : 'pacotes'} de ${preco(u)}` : `${preco(u)} cada`}</small>`;
}
function linhaItem(i) {
  const v = tenho(i) ? null : comprado(i) ? gastoCom(i) || null : unitario(i), dif = !comprado(i) && i.anterior && i.melhor ? (i.melhor.preco - i.anterior) / i.anterior : 0;
  const det = naFila(i.id) ? [...emCurso, ...fila].some(x => x.id === i.id && x.ia) ? 'Na fila da análise' : 'Buscando o preço' : tenho(i) ? 'Já temos' : comprado(i) ? `Comprado${i.compradoEm ? ' em ' + dataBR(i.compradoEm) : ''}` : i.melhor ? i.escolhida?.loja || (i.escolhas ? 'Escolha da IA, ' : '') + i.melhor.loja : i.alvo ? 'Seu preço máximo' : semResposta.has(i.id) ? 'As lojas não responderam' : i.precoEm ? 'Nenhuma oferta encontrada' : 'Sem preço ainda';
  return `<button class="item ${comprado(i) ? 'feito' : ''}" data-a="abrir" data-id="${esc(i.id)}">${mini(i)}<span><span class="nome">${esc(i.nome)}${i.qtd > 1 ? ` (${i.qtd})` : ''}</span><span class="det">${esc(det)}</span></span>
    <span class="preco num">${v == null ? '' : comprado(i) ? preco(v) : valores(i)}${Math.abs(dif) >= .01 ? `<small class="${dif < 0 ? 'desceu' : 'subiu'}">${dif < 0 ? 'caiu' : 'subiu'} ${Math.round(Math.abs(dif) * 100)}%</small>` : ''}</span></button>`;
}
function telaLista() {
  const el = $('#t-lista'), ops = { comodo: comodos, tipo: tipos, etapa: () => ETAPAS }[filtro.por](), campo = i => filtro.por === 'etapa' ? etapaDe(i) : i[filtro.por];
  if (!el.firstChild) el.innerHTML = '<div class="filtros"><input id="busca" type="search" placeholder="Procurar na lista" aria-label="Procurar na lista"><div id="fPor"></div></div><div id="lst"></div>';
  const bt = (a, v, t, on) => `<button data-a="${a}" data-v="${esc(v)}" aria-pressed="${on}">${esc(t)}</button>`;
  $('#fPor').innerHTML = `<div class="fichas" style="margin-bottom:8px">${bt('por', 'comodo', 'Cômodo', filtro.por === 'comodo')}${bt('por', 'tipo', 'Tipo', filtro.por === 'tipo')}${bt('por', 'etapa', 'Etapa', filtro.por === 'etapa')}${bt('st', 'falta', 'A comprar', filtro.status === 'falta')}${bt('st', 'comprado', 'Resolvidos', filtro.status === 'comprado')}</div>
    <div class="fichas">${bt('val', '', 'Todos', !filtro.valor)}${ops.map(o => bt('val', o.id, o.nome, filtro.valor === o.id)).join('')}</div>`;
  const q = P.semAcento(filtro.busca);
  const l = itens().filter(i => (filtro.status === 'comprado') === comprado(i) && (!filtro.valor || campo(i) === filtro.valor) && (!q || P.semAcento([i.nome, i.obs, i.termo].join(' ')).includes(q)));
  const grupos = [...ops.map(o => [o.nome, l.filter(i => campo(i) === o.id)]), ['Sem lugar', l.filter(i => !ops.some(o => o.id === campo(i)))]].filter(g => g[1].length);
  $('#lst').innerHTML = (filtro.busca ? '' : melhoresHtml() + faixaSemResposta() + faixaRepetidos()) + (grupos.map(([n, g]) => { const s = g.reduce((a, i) => a + (comprado(i) ? gastoCom(i) : porComprar([i])), 0); return `<section class="grupo"><header><h2>${esc(n)}</h2><span class="num">${s ? reais(s) : ''}</span></header>${g.map(linhaItem).join('')}</section>`; }).join('') + (l.length ? `<div class="linha" style="margin-top:20px"><button data-a="basico">Ver a lista básica</button><button data-a="repetidos">Procurar repetidos</button>${filtro.status === 'falta' ? `<a class="botao" data-zap href="https://wa.me/?text=${encodeURIComponent(textoLista(grupos))}" target="_blank" rel="noopener noreferrer">Mandar no WhatsApp</a>` : ''}</div>${filtro.status === 'falta' ? '<p class="nota" style="margin-top:8px">Vai a lista que está na tela, sem preços.</p>' : ''}` : '')
    || `<div class="vazio"><p>${filtro.busca ? `Nada com “${esc(filtro.busca)}”.` : filtro.status === 'comprado' ? 'Nada resolvido aqui ainda. Abra um item e toque em Comprei ou em Já temos.' : 'Nada para comprar aqui.'}</p><div class="linha"><button data-a="novo">Adicionar item</button><button data-a="basico">Ver a lista básica</button></div></div>`);
}

// ---- fotos ----
function telaFotos() {
  const an = Object.values(S.dados.analises).sort((a, b) => b.em.localeCompare(a.em));
  $('#t-fotos').innerHTML = `<h2>Cadastrar por foto</h2><p class="nota" style="margin-top:6px">Mande a foto de um ambiente ou o print de um produto numa loja. A IA separa os itens, busca parecidos nas lojas e deixa tudo aqui. Só entra na sua lista o que você escolher.</p>
    <div class="acoesfoto"><button class="pri" data-a="foto" data-c="1">Tirar foto</button><button data-a="foto">Escolher da galeria</button></div>
    ${chaveIA() || S.demo ? '' : '<p class="nota" style="margin-top:12px">Falta a chave grátis do Gemini para a IA ler as fotos. <a href="#" data-a="ir" data-t="ajustes">Cadastrar em Ajustes</a></p>'}
    <div class="bloco">${an.length ? `<h2>Suas fotos</h2><div>${an.map(a => { const s = andamento(a); return `<button class="analise" data-a="analise" data-id="${esc(a.id)}"><img src="${esc(imgBoa(a.mini) || '')}" alt=""><span><b>${esc(a.comodo ? nomeDe(comodos(), a.comodo) : 'Ambiente')}</b><br><span class="${s.falhou ? 'erro' : 'nota'}">${s.gira ? gira : ''}${esc(s.texto)}</span></span></button>`; }).join('')}</div>` : ''}</div>`;
}
async function novaFoto(camera) {
  if (S.demo) return avisar('Na demonstração a IA fica desligada. Abra a foto de exemplo abaixo.');
  if (!chaveIA()) { ir('ajustes'); return avisar('Cadastre a chave do Gemini para a IA ler a foto.'); }
  const img = await escolherFoto(camera); if (!img) return;
  const r = await perguntar('De qual cômodo é?', `<label>Cômodo<select name="c"><option value="">A IA decide item por item</option>${comodos().map(c => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select></label><p class="nota" style="margin-top:10px">A foto vai para o Gemini, do Google. No plano grátis o Google pode guardar e analisar o que recebe, então evite fotos com pessoas ou documentos.</p>`, 'Separar itens');
  if (!r) return;
  // a foto fica guardada desde o começo: se o app fechar no meio, dá para continuar de onde parou
  const foto = grande(img), id = S.novoId(), base = await abrirImg(foto);
  S.salvar('fotos', id, { img: foto }, true);
  S.salvar('analises', id, { em: new Date().toISOString(), comodo: r.c || null, mini: reduzir(base, 240, .7), kb: kbDe(foto), por: S.quem(), estado: 'lendo', lendoEm: Date.now(), erro: null }, true);
  lerFoto(id, foto); ir('fotos'); avisar('A IA está lendo a foto. Pode continuar usando o app.');
}
/** Separa os itens em segundo plano. O resultado, ou o motivo da falha, fica na própria foto. */
async function lerFoto(id, foto) {
  if (tarefas.has(id) || !S.dados.analises[id]) return;
  const ctrl = new AbortController(), existe = () => !ctrl.signal.aborted && S.dados.analises[id];
  if (S.dados.analises[id].estado !== 'lendo') S.salvar('analises', id, { estado: 'lendo', lendoEm: Date.now(), erro: null });
  tarefa(id, { fase: 'lendo', ctrl });
  try {
    foto ||= (await S.ler('fotos', id))?.img; if (!foto) throw new Error('Não consegui abrir a foto guardada. Apague e mande de novo.');
    const achados = await IA.separarItens(chaveIA(), foto, comodos(), tipos(), S.dados.analises[id]?.comodo || null, ctrl.signal);
    if (!existe()) return;                    // apagaram a foto enquanto a IA lia
    if (!achados.length) throw new Error('A IA não achou nenhum item para comprar nesta imagem.');
    const base = await abrirImg(foto);
    achados.forEach((a, k) => {
      S.salvar('sugestoes', `${id}-${k}`, { ...a, analise: id, ordem: k + 1, mini: a.caixa ? reduzir(base, 240, .76, areaDoItem(a.caixa, base.naturalWidth, base.naturalHeight)) : null }, true);
    });
    S.salvar('analises', id, { estado: 'pronta' });
    avisar(`${achados.length} ${achados.length === 1 ? 'item separado' : 'itens separados'} da foto.${podeBuscar() ? ' Buscando os preços.' : ''}`);
  } catch (e) {
    if (!existe()) return;
    S.salvar('analises', id, { estado: 'erro', erro: e.message }); avisar('Não consegui ler a foto. Veja o motivo em Fotos.'); return;
  } finally { tarefa(id, null); }
  buscarSugestoes(id);
}
/** O que mostrar em cada foto: {texto, gira, falhou}. */
function andamento(a) {
  const t = tarefas.get(a.id), n = sugestoesDe(a.id).length;
  if (t?.fase === 'lendo') return { gira: true, texto: 'A IA está separando os itens' };
  if (t) return { gira: true, texto: `${n} ${n === 1 ? 'item' : 'itens'}. Buscando preços, ${t.feitos} de ${t.total}` };
  if (a.estado === 'lendo') return a.por !== S.quem() && Date.now() - a.lendoEm < 180000 ? { gira: true, texto: 'Lendo em outro celular' } : { falhou: true, texto: 'A leitura foi interrompida.' };
  if (a.estado === 'erro') return { falhou: true, texto: a.erro };
  return { texto: n ? `${n} ${n === 1 ? 'item esperando' : 'itens esperando'} você decidir` : 'Tudo decidido' };
}
/** Se o app fechou no meio, continua as fotos desta conta na próxima abertura. Uma vez por abertura. */
let retomou = false;
function retomar() {
  if (retomou || S.demo) return; retomou = true;
  for (const a of Object.values(S.dados.analises)) if (a.por === S.quem()) {
    if (a.estado === 'lendo' && chaveIA()) lerFoto(a.id); else if (a.estado === 'pronta') buscarSugestoes(a.id);
  }
  retomarFila(); buscarSemPreco();
}
/** Busca parecidos para cada item da foto, dois por vez. Poupa o Google Shopping: só usa se as outras acharem pouco ou se o modelo exato for conhecido. */
async function buscarSugestoes(analise) {
  const fila = sugestoesDe(analise).filter(s => !s.buscado && !s.ofertas?.length), total = fila.length; let feitos = 0, falha = null;
  if (!total || !podeBuscar() || tarefas.has(analise)) return;
  tarefa(analise, { fase: 'precos', feitos, total });
  const prontas = P.fontesProntas(chaves(), { diretas: diretas() }), sem = prontas.filter(f => f !== 'google'), google = prontas.includes('google');
  const um = async s => {
    let r = google && P.temModelo(s.termo) ? await procurar(s, prontas) : sem.length ? await procurar(s, sem).catch(e => { if (!google) throw e; return null; }) : null;
    if ((r?.ofertas.length || 0) < 4 && google && !r?.ok.includes('google')) { const g = await procurar(s, ['google']).catch(e => { if (!r) throw e; return { ofertas: [] }; }); r = { ofertas: [...(r?.ofertas || []), ...g.ofertas].sort((a, b) => a.preco - b.preco) }; }
    const c = await comparar(s, { ofertas: r?.ofertas || [] }, null);
    if (S.dados.sugestoes[s.id]) S.salvar('sugestoes', s.id, { ofertas: c.ofertas.slice(0, 6), fotoV: c.fotoV, notas: c.notas, buscado: hoje() });
  };
  const leva = async () => { for (let s; !falha && (s = fila.shift());) { try { if (S.dados.sugestoes[s.id]) await um(s); } catch (e) { falha = e; return; } tarefa(analise, { feitos: ++feitos }); } };
  await Promise.all([leva(), leva()]);
  tarefa(analise, null);
  if (falha) avisar(falha.message); else if (S.dados.analises[analise]) avisar('Preços da foto prontos.');
}
/** Aviso na foto: já existe na lista algo com este nome. */
function jaTem(s) { const i = itens().find(i => P.parecido(s.nome, i.nome) === 1 || P.parecido(i.nome, s.nome) === 1); return i ? `<p class="nota"><b>Já está na lista:</b> ${esc(i.nome)}</p>` : ''; }
const sugestoesDe = a => Object.values(S.dados.sugestoes).filter(s => s.analise === a).sort((x, y) => x.ordem - y.ordem);
async function abrirAnalise(id) {
  let foto = S.dados.analises[id]?.mini;
  const corpo = () => {
    const l = sugestoesDe(id), a = S.dados.analises[id], s0 = a ? andamento(a) : { texto: '' }, lendo = !l.length && s0.gira, t = tarefas.get(id);
    const ambiente = `<div class="ambiente"><img src="${esc(imgBoa(foto) || '')}" alt="Foto do ambiente">${l.filter(s => s.caixa).map(s => { const [a, b, c, d] = s.caixa; return `<span class="marca" style="top:${a / 10}%;left:${b / 10}%;height:${(c - a) / 10}%;width:${(d - b) / 10}%"><i>${s.ordem}</i></span>`; }).join('')}</div>`, situacao = lendo ? `<p role="status">${gira}${esc(s0.texto)}. Pode fechar e continuar usando o app: o resultado fica em Fotos.</p>` : s0.falhou ? `<p class="erro" role="alert">${esc(s0.texto)}</p><div class="linha"><button class="pri" data-a="lerDeNovo" data-id="${esc(id)}">Tentar de novo</button><button data-a="novo">Cadastrar pelo nome</button></div>` : '';
    return `${situacao}${ambiente}
      ${t?.total ? `<p class="nota" role="status">Buscando preços, ${t.feitos} de ${t.total}. Pode fechar e continuar usando o app.</p>` : l.some(s => !s.buscado && !s.ofertas?.length) && !t && podeBuscar() ? `<div><button class="peq" data-a="buscarSug" data-id="${esc(id)}">Buscar os preços que faltam</button></div>` : ''}
      ${situacao ? '' : l.length ? `<div>${l.map(s => { const o = s.ofertas?.[0]; return `<article class="sug"><span class="n">${s.ordem}</span><div><h3>${esc(s.nome)}${s.qtd > 1 ? ` (${s.qtd})` : ''}</h3><p class="nota">${esc(nomeDe(comodos(), s.comodo))}. ${esc(s.descricao)}</p>${jaTem(s)}
        <p class="num">${o ? `Parecido a partir de <b>${preco(o.preco)}</b>, ${esc(o.loja)}` : s.buscado ? 'Nenhum parecido encontrado nas lojas' : t ? gira + 'Buscando preços' : ''}</p></div>
        <div class="linha"><button class="pri peq" data-a="aprovar" data-id="${esc(s.id)}">Pôr na lista</button>${s.ofertas?.length ? `<button class="peq" data-a="verSug" data-id="${esc(s.id)}">Ver parecidos</button>` : ''}<button class="perigo peq" data-a="descartar" data-id="${esc(s.id)}">Não quero</button></div></article>`; }).join('')}</div>`
        : '<p>Você já decidiu todos os itens desta foto.</p>'}
      <div><button class="perigo" data-a="apagarAnalise" data-id="${esc(id)}">Apagar esta foto</button></div>`;
  };
  abrirFolha('Itens da foto', corpo(), { redesenha: () => { $('.corpo').innerHTML = corpo(); } });
  const eu = folha, f = await S.ler('fotos', id); if (f && folha === eu) { foto = f.img; folha.redesenha(); }
}
function aprovar(id, oferta) {
  const s = S.dados.sugestoes[id]; if (!s) return;
  const n = S.novoId(), d = hoje(), m = s.ofertas?.[0];
  S.salvar('itens', n, {
    nome: s.nome, termo: s.termo, obs: s.descricao, comodo: s.comodo, tipo: s.tipo, qtd: s.qtd || 1, prioridade: 2, status: 'falta', alvo: null, mini: s.mini || null,
    daFoto: s.analise, criado: Date.now(), por: S.quem(), ...(m ? { melhor: resumoOferta(m, d), precoEm: d } : {}), ...(oferta ? { escolhida: { ...resumoOferta(oferta, d), id: oferta.id, img: oferta.img || null } } : {}),
  }, true);
  if (m) { S.salvar('ofertas', n, { lista: s.ofertas.map(o => ({ ...o, em: d })), em: d, erros: {}, fotoV: s.fotoV || null, notas: s.notas || {} }, true); S.salvar('historico', n, { pontos: { [d]: { p: m.preco, l: m.loja } } }); }
  S.apagar('sugestoes', id); avisar(`${s.nome} entrou na lista.`);
}
const resumoOferta = (o, em) => ({ preco: o.preco, loja: o.loja, link: o.link, titulo: o.titulo, fonte: o.fonte, em, ...(o.e != null ? { e: o.e } : {}) });

// ================= folha: detalhe e cadastro =================
function abrirFolha(titulo, html, op = {}) {
  folha?.fecha?.(); const d = $('#folha'); folha = { ...op };
  d.innerHTML = `<header><button class="voltar" data-a="fechar" aria-label="Voltar" ${op.trava ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h2>${esc(titulo)}</h2></header><div class="corpo">${html}</div>${op.pe || ''}`;
  if (!d.open) { d.showModal(); subirAviso(); } d.scrollTop = 0;
}
function fecharFolha() { folha?.fecha?.(); folha = null; const d = $('#folha'); if (d.open) d.close(); d.innerHTML = ''; }

/** Anterior e próximo seguem a ordem da tela de onde a pessoa veio; sem ela, os itens por comprar, por cômodo. */
let ordem = [], origem = null;                                // origem: a folha para onde o voltar leva, quando o item foi aberto de dentro dela
function voltar() { const f = folha?.item && origem; origem = null; if (f) f(); else fecharFolha(); }
const naTela = () => [...document.querySelectorAll(`#t-${tela} .item[data-a=abrir]`)].map(b => b.dataset.id);
function vizinhos(id) {
  let l = ordem.filter(x => S.dados.itens[x]);
  if (!l.includes(id)) { const cs = comodos(), pos = i => (cs.findIndex(c => c.id === i.comodo) + 1) || 99; l = itens().filter(i => !comprado(i) || i.id === id).sort((a, b) => pos(a) - pos(b)).map(i => i.id); }
  const k = l.indexOf(id); return { k, n: l.length, antes: l[k - 1], depois: l[k + 1] };
}
function barraItem(id) {
  const v = vizinhos(id); if (v.n < 2) return '';
  const b = (d, alvo, t, seta) => `<button data-a="vizinho" data-v="${d}" data-id="${esc(alvo)}" ${alvo ? '' : 'disabled'}>${d === 'antes' ? seta + t : t + seta}</button>`, svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
  return `<nav class="passar" aria-label="Outros itens">${b('antes', v.antes, 'Anterior', svg('M15 5l-7 7 7 7'))}<span class="num">${v.k + 1} de ${v.n}</span>${b('depois', v.depois, 'Próximo', svg('M9 5l7 7-7 7'))}</nav>`;
}
function abrirItem(id) {
  let of = null, hist = null, foto = null, todas = false;
  const corpo = () => {
    const i = S.dados.itens[id]; if (!i) return '';
    const m = i.escolhida || i.melhor, dif = i.anterior && i.melhor ? i.melhor.preco - i.anterior : 0, vale = P.semIgnoradas(i, of?.lista), dfs = vale.filter(o => P.diferente(o) && !P.mesma(o, i.escolhida)), l = vale.filter(o => !dfs.includes(o)), dqual = i.modelo?.img ? 'da referência' : 'da foto', img = imgBoa(foto) || imgBoa(i.mini);
    const erros = P.resumirErros(of?.erros);
    return `${img ? `<img class="fotog" ${foto ? '' : 'style="max-height:170px"'} src="${esc(img)}" alt="${esc(i.nome)}">` : ''}
      <div class="melhor num">${tenho(i) ? '<span>Vocês já têm este item</span>' : comprado(i) ? `<span>Comprado${i.compradoEm ? ' em ' + dataBR(i.compradoEm) : ''}</span>${i.pago != null ? `<strong>${reais(i.pago, i.pago % 1)}</strong>` : ''}`
        : m ? `<span>${i.escolhida ? 'A oferta que você escolheu' : i.escolhas ? 'Melhor preço entre as escolhas da IA' : 'Melhor preço'}</span><strong>${preco(m.preco)}</strong><span>${esc(m.loja)}, visto em ${dataBR(m.em)}${Math.abs(dif) >= 1 ? `. <span class="${dif < 0 ? 'desceu' : 'subiu'}">${dif < 0 ? 'Caiu' : 'Subiu'} ${reais(Math.abs(dif))}</span>` : ''}</span>${i.escolhida && i.melhor?.preco < m.preco ? `<span class="nota">Há outra por ${preco(i.melhor.preco)}, ${esc(i.melhor.loja)}</span>` : ''}`
          : '<span>Ainda sem preço</span>'}</div>
      <div class="linha">${comprado(i) ? `<button data-a="desfazer" data-id="${esc(id)}">Voltar para a lista</button>` : `<button class="pri" data-a="buscar" data-id="${esc(id)}" ${tarefas.has(id) ? 'disabled' : ''}>${tarefas.has(id) && tarefas.get(id).fase !== 'ia' ? 'Buscando nas lojas' : 'Buscar preços'}</button>${i.escolhas || i.opiniao ? '' : `<button data-a="melhorIA" data-id="${esc(id)}" ${tarefas.has(id) ? 'disabled' : ''}>${tarefas.get(id)?.fase === 'ia' ? 'A IA está escolhendo' : 'Descobrir o melhor'}</button>`}<button data-a="comprei" data-id="${esc(id)}">Comprei</button><button data-a="jaTemos" data-id="${esc(id)}">Já temos</button>`}<button class="limpo" data-a="editar" data-id="${esc(id)}">Editar</button></div>
      ${comprado(i) ? '' : escolhasHtml(i, of)}
      <dl class="dados"><dt>Cômodo</dt><dd>${esc(nomeDe(comodos(), i.comodo))}</dd><dt>Tipo</dt><dd>${esc(nomeDe(tipos(), i.tipo))}</dd>${i.qtd > 1 ? `<dt>Quantidade</dt><dd>${i.qtd}</dd>${!comprado(i) && custo(i) ? `<dt>Total</dt><dd class="num">${reais(custo(i))}${P.vezes(i) < i.qtd ? `, ${P.vezes(i)} ${P.vezes(i) === 1 ? 'pacote' : 'pacotes'} com ${P.porEmbalagem((i.escolhida || i.melhor).titulo)}` : ''}</dd>` : ''}` : ''}${i.alvo ? `<dt>Preço máximo</dt><dd class="num">${reais(i.alvo)}</dd>` : ''}<dt>Etapa</dt><dd>${ETAPAS[etapaDe(i) - 1].nome}</dd>${i.acompanhar === false && !comprado(i) ? '<dt>Preço</dt><dd>Fora da atualização semanal</dd>' : ''}${i.obs ? `<dt>Detalhes</dt><dd>${esc(i.obs)}</dd>` : ''}</dl>
      ${comprado(i) ? '' : conferirHtml(i)}
      ${comprado(i) ? '' : referenciaHtml(i, of)}
      ${historico(i, hist)}
      ${l.length || dfs.length || erros.length || !comprado(i) ? `<section><h2>Nas lojas</h2>${comprado(i) ? '' : `<div class="linha" style="margin:6px 0 10px"><button class="peq" data-a="link" data-id="${esc(id)}">Acompanhar pelo link</button></div>`}${erros.length ? `<p class="nota">${esc(erros.join('. '))}.</p>` : ''}${l.length || dfs.length ? '<p class="nota">Frete, cupom e desconto no Pix podem mudar o valor na loja.</p>' : ''}${dfs.length && !l.length ? '<p class="nota">Desta vez nenhuma oferta parecida com a foto.</p>'.replace('com a foto', i.modelo?.img ? 'com a referência' : 'com a foto') : ''}
        <div>${(todas ? l : l.slice(0, 6)).map(o => ofertaHtml(o, i)).join('')}</div>${l.length > 6 && !todas ? `<button class="limpo" data-a="todas">Ver todas as ${l.length}</button>` : ''}${dfs.length ? `<details ${l.length ? '' : 'open'}><summary>Diferentes ${dqual} (${dfs.length}), a partir de ${preco(dfs[0].preco)}</summary><div>${dfs.map(o => ofertaHtml(o, i)).join('')}</div></details>` : ''}${comprado(i) ? '' : ignoradasHtml(i)}</section>` : ''}
      ${comprado(i) ? '' : procurarHtml(i)}`;
  };
  const red = () => { if (!S.dados.itens[id]) return fecharFolha(); $('.corpo').innerHTML = corpo(); $('#folha h2').textContent = S.dados.itens[id].nome; const p = $('#folha .passar'), b = barraItem(id); if (p && p.outerHTML !== b) p.outerHTML = b; };
  abrirFolha(S.dados.itens[id].nome, corpo(), { redesenha: red, item: id, pe: barraItem(id) });
  folha.todas = () => { todas = true; red(); };
  const eu = folha, so = f => (...a) => { if (folha === eu) f(...a); };
  const s1 = S.acompanhar('ofertas', id, so(d => { of = d; red(); })), s2 = S.acompanhar('historico', id, so(d => { hist = d; red(); }));
  folha.fecha = () => { s1(); s2(); };
  if (S.dados.itens[id].temFoto) S.ler('fotos', id).then(so(d => { if (d) { foto = d.img; red(); } }));
}
/** O que olhar antes de comprar. As marcações ficam no item, para as duas pessoas verem. */
function conferirHtml(i) {
  const l = oQueConferir(i), ok = i.conferido || [], n = l.filter(c => ok.includes(c.id)).length; if (!l.length) return '';
  return `<section class="conferir"><h2>Antes de comprar</h2><p class="nota">${n === l.length ? 'Tudo conferido.' : `${n} de ${l.length} conferidos`}</p>${l.map(c => `<label><input type="checkbox" data-a="conferir" data-id="${esc(i.id)}" data-c="${c.id}" ${ok.includes(c.id) ? 'checked' : ''}><span>${c.texto}</span></label>`).join('')}</section>`;
}
/** Lojas que o robô não consulta: a pessoa abre, procura e, se gostar, compartilha de volta. */
function procurarHtml(i) {
  const l = ondeProcurar(i); if (!l.length) return '';
  return `<section class="procurar"><h2>Procurar também em</h2><p class="nota">Abre a loja com a busca pronta. Se gostar de um produto, toque em Compartilhar e escolha Compras do Apê.</p><div class="linha">${l.map(x => `<a class="botao" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.nome)}</a>`).join('')}</div></section>`;
}
/** O anúncio que a pessoa escolheu para o app procurar outros iguais. */
function referenciaHtml(i, of) {
  const m = i.modelo; if (!m) return ''; const im = linkBom(m.img), o = of?.lista?.find(x => P.mesma(x, m));
  return `<section class="ref"><h2>Procurando iguais a este</h2><article class="oferta">${im ? `<img src="${esc(im)}" alt="" referrerpolicy="no-referrer">` : '<span class="mini"></span>'}<span class="t">${esc(m.titulo)}</span><span class="v num"><b>${preco((o || m).preco)}</b><span class="nota">${esc(m.loja)}</span></span>
    <span class="nota comfoto">Busca nas lojas: ${esc(m.termo)}</span><span class="linha"><button class="limpo peq" data-a="ajustarRef" data-id="${esc(i.id)}">Ajustar a busca</button><button class="limpo peq" data-a="tirarRef" data-id="${esc(i.id)}">Tirar a referência</button></span></article></section>`;
}
/** Os produtos que a IA indicou, com o motivo e o menor preço que as lojas têm de cada um. */
function escolhasHtml(i, of) {
  const erro = erroIA.get(i.id) && !tarefas.has(i.id) ? `<div class="faixa" style="margin-top:16px"><p>A IA não conseguiu escolher.</p><p class="nota">${esc(erroIA.get(i.id))}</p><button class="peq" data-a="melhorIA" data-id="${esc(i.id)}">Tentar de novo</button></div>` : '';
  const e = i.escolhas || i.opiniao; if (!e) return erro; const l = i.escolhas ? P.semIgnoradas(i, of?.lista) : [];
  return `${erro}<section class="escolhas"><h2>Os melhores, segundo a IA</h2>${e.resumo ? `<p>${esc(e.resumo)}</p>` : ''}<ol>${e.lista.map((x, n) => { const o = l.filter(o => o.e === n).sort((a, b) => a.preco - b.preco)[0], lk = linkBom(o?.link); return `<li><h3>${esc(x.nome)}</h3><p class="num">${o ? `<b>${preco(o.preco)}</b> <span class="nota">${esc(o.loja)}</span>${lk ? ` <a href="${esc(lk)}" target="_blank" rel="noopener noreferrer">Abrir na loja</a>` : ''}` : of || i.opiniao ? `<span class="nota">Nenhuma loja consultada tem este agora</span> <a href="https://www.google.com/search?q=${encodeURIComponent(x.termo)}" target="_blank" rel="noopener noreferrer">Procurar no Google</a>` : ''}</p><p>${esc(x.porque)}</p>${x.atencao ? `<p class="nota">Atenção: ${esc(x.atencao)}</p>` : ''}</li>`; }).join('')}</ol>
    <p class="nota">Opinião da IA em ${dataBR(e.em)}, ${e.livre ? 'sem ver os anúncios encontrados' : 'a partir dos anúncios encontrados'}. Ela não leu avaliações nem testes: confira antes de comprar. ${i.escolhas ? 'A busca de preços segue só estes produtos.' : 'Como nenhuma loja tem estes agora, a busca de preços continua pelo nome do item.'}</p><div class="linha"><button class="peq" data-a="melhorIA" data-id="${esc(i.id)}" ${tarefas.has(i.id) ? 'disabled' : ''}>Pedir de novo</button><button class="limpo peq" data-a="${i.escolhas ? 'tirarRef' : 'tirarOpiniao'}" data-id="${esc(i.id)}">${i.escolhas ? 'Voltar à busca pelo nome' : 'Apagar esta opinião'}</button></div>${i.escolhas && i.opiniao ? `<details><summary>Última opinião, sem loja no momento</summary><ul>${i.opiniao.lista.map(x => `<li><b>${esc(x.nome)}</b>. ${esc(x.porque)} <a href="https://www.google.com/search?q=${encodeURIComponent(x.termo)}" target="_blank" rel="noopener noreferrer">Procurar no Google</a></li>`).join('')}</ul></details>` : ''}</section>`;
}
const COMO = '<label style="margin-top:12px">Como ela escolhe<select name="modo"><option value="livre">Livre, sem ver os anúncios encontrados</option><option value="anuncios">Entre os anúncios que as lojas têm agora</option></select></label>';
const PESAR = '<option value="equilibrio">Equilíbrio entre qualidade e preço</option><option value="qualidade">Qualidade e durabilidade</option><option value="economia">Gastar pouco</option>';
/** A IA indica os melhores, as lojas dizem quais existem e por quanto. Se nenhuma tiver, a busca não muda, e a indicação fica guardada como opinião. */
async function escolherPara(id, pedido, google) {
  tarefa(id, { fase: 'ia' });
  try {
    const i = S.dados.itens[id], of = await S.ler('ofertas', id), semGoogle = P.fontesProntas(chaves(), { diretas: diretas() }).filter(f => f !== 'google');
    const livre = pedido.modo !== 'anuncios', lojas = google ? undefined : semGoogle; let tem = !livre && (i.modelo || i.escolhas) ? [] : P.semIgnoradas(i, of?.lista);
    // com poucos anúncios na mão, a IA escolheria no escuro: olha antes o que as lojas têm
    if (!livre && tem.length < 5 && semGoogle.length) tem = [...tem, ...(await P.buscarOfertas({ ...i, modelo: null, escolhas: null, links: [] }, chaves(), { http, fontes: semGoogle, diretas: diretas() }).catch(() => ({ ofertas: [] }))).ofertas.filter(o => !tem.some(x => P.mesma(x, o)))];
    const rodada = async (semLoja, fontes) => {
      tarefa(id, { fase: 'ia' }); const { resumo, lista } = await IA.escolherMelhores(chaveIA(), i, livre ? null : tem, { ...pedido, semLoja }), escolhas = { resumo, lista, livre, em: hoje(), quando: Date.now() };
      tarefa(id, { fase: 'item' }); const res = await procurar(P.comReferencia({ ...i, modelo: null, escolhida: null, escolhas }), fontes);
      // anúncio que já estava na mão e é do produto escolhido vale mesmo que a busca pelo nome não o traga de volta
      const mao = P.daMao(i, escolhas, tem).filter(o => !res.ofertas.some(x => P.mesma(x, o))), deHoje = o => !o.em || o.em === hoje();
      res.ofertas = P.ordenar([...res.ofertas, ...mao.filter(deHoje)]); const antes = { lista: mao.filter(o => !deHoje(o)) };
      return { escolhas, res, antes, nomes: lista.map(x => x.nome), tem: res.ofertas.some(o => o.e != null) || antes.lista.length > 0 };
    };
    let r = await rodada([], lojas);
    // nenhuma loja tem: pede outros uma vez, sem gastar mais uma busca do Google. Se falhar, fica a primeira opinião
    if (!r.tem) r = await rodada(r.nomes, semGoogle).then(b => b.tem ? b : r, () => r);
    const { escolhas, res, antes } = r, nomes = r.nomes.join(', '), agora = S.dados.itens[id]; if (!agora) return { temLoja: false, nomes };
    if (!r.tem) { S.salvar('itens', id, { opiniao: escolhas }); return { temLoja: false, nomes }; }
    const g = P.consolidar({ ...agora, escolhas, modelo: null, escolhida: null, melhor: null, anterior: null }, antes, res, hoje());
    if (!g.item?.melhor) { S.salvar('itens', id, { opiniao: escolhas }); return { temLoja: false, nomes }; }
    S.salvar('ofertas', id, g.oferta, true); S.salvar('itens', id, { escolhas, opiniao: null, modelo: null, escolhida: null, anterior: null, ...g.item });
    if (g.ponto) S.salvar('historico', id, { pontos: { [hoje()]: g.ponto } });
    return { temLoja: true, nomes };
  } finally { tarefa(id, null); }
}
async function descobrirMelhor(id) {
  if (S.demo) return avisar('Na demonstração a IA fica desligada.');
  if (!chaveIA()) return avisar('Para isso o app precisa da chave do Gemini. Cadastre em Ajustes.');
  if (!podeBuscar()) return avisar(window.Android ? 'Atualize o app em Ajustes, ou cadastre as chaves das lojas.' : 'A busca de preços funciona no app Android.');
  if (tarefas.has(id) || naFila(id)) return avisar('Já há uma busca neste item. Espere ela terminar.');
  const r = await perguntar('Descobrir o melhor', `<label>O que pesa mais<select name="peso">${PESAR}</select></label>${COMO}<label style="margin-top:12px">Algo que ela precisa saber<input name="pedido" maxlength="200" placeholder="Cabe em 60 cm, 220 V, fácil de limpar"></label><p class="nota" style="margin-top:10px">A IA indica até 3 produtos e explica por quê. O preço do item passa a ser o do mais barato entre eles, e o robô segue só esses.${chaves().serpapi ? ' Usa 1 busca do Google.' : ''}</p>`, 'Descobrir');
  if (!r || !S.dados.itens[id] || tarefas.has(id)) return; erroIA.delete(id);
  let x; try { x = await escolherPara(id, r, true); } catch (e) { console.error(e); erroIA.set(id, e.message); avisar(e.message); desenhar(); }
  if (folha?.item === id) { folha.redesenha(); $('#folha .escolhas, #folha .faixa')?.scrollIntoView({ block: 'start' }); }
  if (x) avisar(x.temLoja ? 'Pronto. Veja o que a IA indicou e por quê.' : 'A IA indicou, mas nenhuma loja consultada tem agora. O preço continua o de antes.');
}
function ignoradasHtml(i) {
  const l = i.ignoradas || []; if (!l.length) return '';
  return `<details class="ignorados"><summary>Ignorados (${l.length})</summary><ul>${l.map((x, n) => `<li><span>${esc(x.titulo)}<span class="nota">${esc(x.loja)}</span></span><button class="peq" data-a="mostrarDeNovo" data-id="${esc(i.id)}" data-n="${n}">Mostrar de novo</button></li>`).reverse().join('')}</ul></details>`;
}
/** Refaz o melhor preço com o que sobrou na lista, sem ir às lojas. */
async function refazerMelhor(id) {
  const of = await S.ler('ofertas', id), i = S.dados.itens[id]; if (!of || !i) return;
  const m = P.ordenar(P.semIgnoradas(i, of.lista))[0]; if (m && P.mesma(m, i.melhor) || m?.preco === i.melhor?.preco && m?.link === i.melhor?.link) return;
  S.salvar('itens', id, { melhor: m ? resumoOferta(m, m.em || hoje()) : null, anterior: null });       // a diferença seria entre produtos, não uma queda
  if (m && of.em === hoje()) S.salvar('historico', id, { pontos: { [hoje()]: { p: m.preco, l: m.loja } } });
}
async function usarReferencia(id, o) {
  if (S.demo) return avisar('Na demonstração a busca nas lojas fica desligada.');
  if (!podeBuscar()) return avisar(window.Android ? 'Atualize o app em Ajustes, ou cadastre as chaves das lojas.' : 'A busca de preços funciona no app Android.');
  const i = S.dados.itens[id], troca = !P.mesma(o, i.modelo);
  const r = await perguntar('Procurar iguais', `<p style="margin-bottom:12px">${esc(o.titulo)}</p><label>O que procurar nas lojas<input name="termo" maxlength="120" required value="${esc(troca ? P.termoDoTitulo(o.titulo, i.nome) : i.modelo.termo)}"></label><p class="nota" style="margin-top:10px">Tire o que não importa para vocês, como a marca, e deixe tamanho e material.${troca ? ' Os outros anúncios saem da lista, e o preço do item passa a ser o do mais barato entre os iguais.' : ''}${chaves().serpapi ? ' Usa 1 busca do Google.' : ''}</p>`, 'Procurar');
  const termo = r?.termo.trim(), d = hoje(); if (!termo || !S.dados.itens[id]) return;
  const { foto, ...ref } = o;
  S.salvar('itens', id, { modelo: { fonte: o.fonte, id: o.id, titulo: o.titulo, loja: o.loja, link: o.link, preco: o.preco, img: linkBom(o.img), termo, em: troca ? d : i.modelo.em }, escolhas: null, opiniao: null, ...(troca ? { melhor: resumoOferta(o, o.em || d), escolhida: null, anterior: null, precoEm: d } : {}) });
  if (troca) S.salvar('ofertas', id, { lista: [{ ...ref, em: o.em || d }], em: d, erros: {}, fotoV: null, notas: {} }, true);
  if (tarefas.has(id)) return avisar('Já havia uma busca neste item. Ela recomeça com a referência.');
  try { const n = (await atualizarItem(id)).achou - 1; avisar(n > 0 ? `${n} ${n === 1 ? 'anúncio parecido' : 'anúncios parecidos'} com a referência.` : 'Não achei outro igual. Em Ajustar a busca, tente com menos palavras.'); } catch (e) { avisar(e.message); }
}
function ofertaHtml(o, i) {
  const minha = P.mesma(o, i?.escolhida), ref = P.mesma(o, i?.modelo), lk = linkBom(o.link), im = linkBom(o.img);
  return `<article class="oferta ${minha ? 'minha' : ''}">${im ? `<img src="${esc(im)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="mini"></span>'}<span class="t">${esc(o.titulo)}</span>
    <span class="v num"><b>${preco(o.preco)}</b><span class="nota">${esc(o.loja)}${o.pix ? `, ${preco(o.pix)} no Pix` : ''}${o.frete === 'gratis' ? ', frete grátis' : ''}${o.em && o.em !== hoje() ? `, visto em ${dataBR(o.em)}` : ''}</span></span>${ref ? '<span class="nota comfoto">Sua referência</span>' : i?.escolhas?.lista[o.e] ? `<span class="nota comfoto">Escolha ${o.e + 1} da IA</span>` : o.foto ? `<span class="nota comfoto">${o.foto === 2 ? 'Muito parecido' : 'Parecido'} com a ${i?.modelo?.img ? 'referência' : 'foto'}</span>` : ''}
    <span class="linha">${lk ? `<a class="peq" href="${esc(lk)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center">Abrir na loja</a>` : ''}${i && !comprado(i) ? `<button class="limpo peq" data-a="escolher" data-id="${esc(i.id)}" data-f="${esc(o.fonte)}" data-o="${esc(o.id)}">${minha ? 'Deixar de acompanhar' : 'Acompanhar esta'}</button>${ref ? '' : `<button class="limpo peq" data-a="iguais" data-id="${esc(i.id)}" data-f="${esc(o.fonte)}" data-o="${esc(o.id)}">Procurar iguais</button>${minha ? '' : `<button class="limpo peq" data-a="ignorar" data-id="${esc(i.id)}" data-f="${esc(o.fonte)}" data-o="${esc(o.id)}">Ignorar</button>`}`}` : ''}</span></article>`;
}

// ---- histórico: uma linha com o melhor preço de cada busca ----
function historico(i, h) {
  const p = Object.entries(h?.pontos || {}).filter(([d]) => d >= ((i.modelo || i.escolhas)?.em || ''))       // antes da referência ou das escolhas eram preços de outros produtos
    .map(([d, v]) => ({ d, p: v.p, l: v.l })).sort((a, b) => a.d.localeCompare(b.d)).slice(-60);
  if (p.length < 2) return p.length ? '<p class="nota">O gráfico de preços aparece depois da segunda busca.</p>' : '';
  const vs = p.map(x => x.p), meta = i.alvo && i.alvo > Math.min(...vs) * .6 && i.alvo < Math.max(...vs) * 1.4 ? i.alvo : null;
  let lo = Math.min(...vs, meta ?? Infinity), hi = Math.max(...vs, meta ?? 0); const f = (hi - lo) * .15 || hi * .05; lo = Math.max(0, lo - f); hi += f;
  const W = 640, H = 170, x0 = 4, x1 = W - 8, y0 = 12, y1 = H - 26, t = p.map(x => Date.parse(x.d)), X = k => x0 + (t[k] - t[0]) / (t.at(-1) - t[0] || 1) * (x1 - x0), Y = v => y1 - (v - lo) / (hi - lo) * (y1 - y0);
  const menor = vs.indexOf(Math.min(...vs));
  return `<section><h2>Histórico de preços</h2><p id="dica" class="nota num">Menor: <b>${preco(vs[menor])}</b> em ${dataBR(p[menor].d)}, ${esc(p[menor].l)}</p>
    <div class="grafico" data-g='${esc(JSON.stringify(p.map((x, k) => [x.d, x.p, x.l, +(X(k) / W * 100).toFixed(2)])))}'><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Melhor preço de ${dataBR(p[0].d)} a ${dataBR(p.at(-1).d)}: de ${preco(vs[0])} para ${preco(vs.at(-1))}">
      <line class="grade" x1="0" x2="${W}" y1="${y1}" y2="${y1}" vector-effect="non-scaling-stroke"/>${meta ? `<line class="meta" x1="0" x2="${W}" y1="${Y(meta)}" y2="${Y(meta)}" vector-effect="non-scaling-stroke"/>` : ''}
      <polyline class="serie" vector-effect="non-scaling-stroke" points="${p.map((x, k) => X(k).toFixed(1) + ',' + Y(x.p).toFixed(1)).join(' ')}"/></svg>
      <i class="cur" style="position:absolute;width:12px;height:12px;margin:-6px;border-radius:50%;background:var(--acao);border:2px solid var(--papel);left:${X(p.length - 1) / W * 100}%;top:${Y(vs.at(-1)) / H * 100}%" data-y="${vs.map(v => (Y(v) / H * 100).toFixed(2)).join(',')}"></i></div>
    <div class="linha nota num" style="justify-content:space-between"><span>${dataBR(p[0].d)}</span>${meta ? `<span>Tracejado: seu máximo, ${reais(meta)}</span>` : ''}<span>${dataBR(p.at(-1).d)}</span></div>
    <details><summary>Ver em tabela</summary><table class="num"><tr><th>Dia</th><th>Preço</th><th>Loja</th></tr>${[...p].reverse().map(x => `<tr><td>${dataBR(x.d)}</td><td>${preco(x.p)}</td><td>${esc(x.l)}</td></tr>`).join('')}</table></details></section>`;
}
for (const ev of ['pointermove', 'pointerdown']) document.addEventListener(ev, e => {
  const g = e.target.closest?.('.grafico'); if (!g) return;
  const d = JSON.parse(g.dataset.g), r = g.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 100;
  let k = 0; d.forEach((q, n) => { if (Math.abs(q[3] - x) < Math.abs(d[k][3] - x)) k = n; });
  const c = g.querySelector('.cur'); c.style.left = d[k][3] + '%'; c.style.top = c.dataset.y.split(',')[k] + '%';
  $('#dica').innerHTML = `${dataBR(d[k][0])}: <b>${preco(d[k][1])}</b>, ${esc(d[k][2])}`;
});

// ---- cadastro ----
function abrirForm(id) {
  const i = id ? S.dados.itens[id] : { comodo: filtro.por === 'comodo' && tela === 'lista' ? filtro.valor : '', qtd: 1, prioridade: 2 };
  let nova = null;                       // imagem escolhida agora
  const op = (l, v) => l.map(x => `<option value="${esc(x.id)}" ${x.id === v ? 'selected' : ''}>${esc(x.nome)}</option>`).join('');
  // item novo com a chave da IA: a foto vem no começo e preenche o cadastro
  const le = !id && !S.demo && !!chaveIA(), tocou = new Set();
  const blocoFoto = `<div class="pilha" style="gap:8px">${le ? '<h3>Preencher com foto</h3><p class="nota">Vale foto do produto ou print de uma loja. Ela vai para o Gemini, do Google: evite fotos com pessoas ou documentos.</p>' : ''}<img id="prev" class="fotog" ${imgBoa(i.mini) ? `src="${esc(i.mini)}" style="max-height:170px"` : 'hidden'} alt="Foto do item"><div class="linha"><button type="button" class="peq" data-a="fotoItem" data-c="1">Tirar foto</button><button type="button" class="peq" data-a="fotoItem">Escolher da galeria</button></div>${le ? '<div id="leitura" role="status" hidden></div>' : ''}</div>`;
  abrirFolha(id ? 'Editar item' : 'Adicionar item', `<form id="fi" class="pilha">
    ${id ? '' : '<div><button type="button" class="peq" data-a="link">Usar o link de uma loja</button></div>'}
    ${le ? blocoFoto : ''}
    ${!id && chaveIA() ? '<div class="pilha" style="gap:8px"><label>Escreva do seu jeito<input name="livre" placeholder="geladeira inox até R$ 4.000" enterkeyhint="go"></label><button type="button" class="peq" data-a="entender" style="justify-self:start">Preencher com a IA</button></div>' : ''}
    <label>Nome<input name="nome" required maxlength="80" value="${esc(i.nome)}" placeholder="Sofá de 3 lugares"></label>
    <label>O que procurar nas lojas<input name="termo" maxlength="120" value="${esc(i.termo)}" placeholder="Igual ao nome, se deixar vazio">${i.modelo ? '<span class="nota">Hoje a busca usa o anúncio de referência. Mudar aqui tira a referência.</span>' : i.escolhas ? '<span class="nota">Hoje a busca usa as escolhas da IA. Mudar aqui tira as escolhas.</span>' : ''}</label>
    <div class="dois"><label>Cômodo<select name="comodo">${op(comodos(), i.comodo)}</select></label><label>Tipo<select name="tipo">${op(tipos(), i.tipo)}</select></label></div>
    <div class="dois"><label>Preço máximo<input name="alvo" inputmode="decimal" value="${i.alvo ? String(i.alvo).replace('.', ',') : ''}" placeholder="R$"></label><label>Quantidade<input name="qtd" type="number" min="1" max="99" value="${i.qtd || 1}"></label></div>
    <label>Etapa<select name="prioridade">${ETAPAS.map(e => `<option value="${e.id}" ${etapaDe(i) === e.id ? 'selected' : ''}>${e.nome}</option>`).join('')}</select></label>
    <label class="linha" style="flex-wrap:nowrap"><input type="checkbox" name="acompanhar" ${i.acompanhar === false ? '' : 'checked'}><span>Acompanhar o preço nas lojas toda semana</span></label>
    <label>Detalhes<textarea name="obs" maxlength="600" placeholder="Medidas, cor, voltagem">${esc(i.obs)}</textarea></label>
    ${le ? '' : blocoFoto}
    <button class="pri">${id ? 'Salvar' : 'Adicionar'}</button>${id ? `<button type="button" class="perigo" data-a="apagarItem" data-id="${esc(id)}">Apagar item</button>` : ''}</form>`);
  folha.foto = async cam => { const g = await escolherFoto(cam); if (g) { nova = g; const p = $('#prev'); p.src = reduzir(g, 900, .8); p.style.maxHeight = le ? '170px' : ''; p.hidden = false; if (le) lerItem(g); } };
  $('#fi').addEventListener('input', e => tocou.add(e.target.name));
  /** A IA preenche o que a pessoa ainda não mexeu. O formulário continua livre enquanto ela lê. */
  const eu = folha; let ctrl = null; folha.fecha = () => ctrl?.abort(); folha.deNovo = () => lerItem(nova);
  async function lerItem(img) {
    ctrl?.abort(); const c = ctrl = new AbortController(), L = $('#leitura'), vale = () => folha === eu && !c.signal.aborted;
    L.hidden = false; L.innerHTML = `<p>${gira}A IA está lendo a foto. Pode ir preenchendo.</p>`;
    try {
      const l = await IA.separarItens(chaveIA(), grande(img), comodos(), tipos(), null, c.signal); if (!vale()) return;
      if (!l.length) throw new Error('A IA não achou nenhum item para comprar nesta foto.');
      let x = l[0];
      if (l.length > 1) { const r = await perguntar('Qual item da foto?', `<label>Item<select name="n">${l.map((o, k) => `<option value="${k}">${esc(o.nome)}</option>`).join('')}</select></label><p class="nota" style="margin-top:10px">Para cadastrar todos de uma vez, use a tela Fotos.</p>`, 'Usar este'); if (!vale()) return; if (!r) { L.hidden = true; return; } x = l[+r.n]; }
      const f = $('#fi'); for (const [k, v] of Object.entries({ nome: x.nome, termo: x.termo, comodo: x.comodo, tipo: x.tipo, qtd: x.qtd, obs: x.descricao })) if (v && !tocou.has(k)) f[k].value = v;
      // só o produto, sem o resto do print ou do ambiente: é com esta foto que as ofertas são comparadas
      if (x.caixa) { const corte = await abrirImg(reduzir(img, 900, .85, areaDoItem(x.caixa, img.naturalWidth, img.naturalHeight))); if (!vale()) return; nova = corte; $('#prev').src = corte.src; }
      L.innerHTML = '<p>Preenchido com a foto. Confira antes de adicionar.</p>';
    } catch (e) { if (vale()) L.innerHTML = `<p class="erro" role="alert">${esc(e.message)}</p><button type="button" class="peq" data-a="lerItemDeNovo">Tentar de novo</button>`; }
  }
  $('#fi').onsubmit = e => {
    e.preventDefault(); const g = nova && grande(nova), f = Object.fromEntries(new FormData(e.target)), n = id || S.novoId(), nome = f.nome.trim(); if (!nome) return;
    const termo = f.termo.trim() || nome, mudou = id && termo !== i.termo;
    S.salvar('itens', n, {
      nome, termo, comodo: f.comodo, tipo: f.tipo, alvo: P.numero(f.alvo), qtd: Math.max(1, parseInt(f.qtd) || 1), prioridade: +f.prioridade, acompanhar: f.acompanhar === 'on', obs: f.obs.trim(),
      ...(id ? {} : { status: 'falta', criado: Date.now(), por: S.quem() }), ...(nova ? { mini: quadrado(nova), temFoto: true, kb: kbDe(g) } : {}),
      ...(mudou ? { melhor: null, escolhida: null, modelo: null, escolhas: null, opiniao: null, anterior: null, precoEm: null } : {}),   // outro produto: os preços antigos não valem mais
    });
    if (mudou) { S.apagar('ofertas', n); S.apagar('historico', n); }
    if (nova) S.salvar('fotos', n, { img: g }, true);
    avisar(id ? 'Salvo.' : `${nome} entrou na lista.`); abrirItem(n);
    if ((!id || mudou) && f.acompanhar && podeBuscar()) comEspera($('#folha [data-a=buscar]'), 'Buscando nas lojas', () => atualizarItem(n));
  };
}

// ---- acompanhar pelo link ----
let olhouLink = false, recebido = null;                     // link que chegou pelo "Compartilhar" do Android e ainda não foi aberto
window.onCompartilhado = () => { recebido = window.Android?.compartilhado?.() || recebido; if (recebido && !$('#app').hidden && !folha?.trava) { const t = recebido; recebido = null; abrirLink(t); } };
async function pedirLink(id) {
  if (S.demo) return avisar('Na demonstração os links ficam desligados.');
  if (!diretas()) return avisar(window.Android ? 'Atualize o app em Ajustes para acompanhar links.' : 'Os links funcionam no app Android.');
  const r = await perguntar('Acompanhar pelo link', '<label>Link do produto<input name="u" inputmode="url" autocomplete="off" placeholder="https://" required></label><p class="nota" style="margin-top:10px">Na loja, abra o produto e copie o link. Se preferir, use Compartilhar lá e escolha o Compras do Apê.</p>', 'Ler o preço');
  if (r) abrirLink(r.u, id);
}
async function abrirLink(texto, id) {
  if (S.demo || !diretas()) return pedirLink(id);
  const url = P.acharLink(texto); if (!url) return avisar('Não achei um link de produto no que chegou.');
  abrirFolha('Acompanhar pelo link', '<p role="status">Lendo o preço na loja.</p>'); const eu = folha;
  let o; try { o = await P.lerOferta(url, chaves(), http); }
  catch (e) { if (folha === eu) $('.corpo').innerHTML = `<p>${esc(e.message)}</p><p class="nota">O app só acompanha lojas que mostram o preço para leitura automática.</p><div class="linha"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Abrir a página</a><button data-a="fechar">Voltar</button></div>`; return; }
  if (folha !== eu) return;
  const l = itens().filter(i => !comprado(i)), nota = i => P.parecido(i.termo || i.nome, o.titulo), prov = id || l.filter(i => nota(i) >= .6).sort((a, b) => nota(b) - nota(a))[0]?.id || '';
  const op = (x, v) => x.map(k => `<option value="${esc(k.id)}" ${k.id === v ? 'selected' : ''}>${esc(k.nome)}</option>`).join('');
  $('.corpo').innerHTML = `<div>${ofertaHtml(o)}</div><form id="fLink" class="pilha">
    <label>Colocar em<select name="item"><option value="">Um item novo</option>${op(l, prov)}</select></label>
    <div id="novoLink" class="pilha" ${prov ? 'hidden' : ''}><label>Nome<input name="nome" maxlength="80" value="${esc(o.titulo.slice(0, 80))}"></label><div class="dois"><label>Cômodo<select name="comodo">${op(comodos())}</select></label><label>Tipo<select name="tipo">${op(tipos())}</select></label></div></div>
    <button class="pri">Acompanhar este preço</button></form>`;
  $('#fLink').item.onchange = e => { $('#novoLink').hidden = !!e.target.value; };
  $('#fLink').onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), n = f.item || S.novoId(), nome = f.nome.trim() || o.titulo.slice(0, 80); e.submitter.disabled = true;
    if (!f.item) S.salvar('itens', n, { nome, termo: nome, comodo: f.comodo, tipo: f.tipo, alvo: null, qtd: 1, prioridade: 2, obs: '', status: 'falta', criado: Date.now(), por: S.quem(), mini: imgBoa(o.img) }, true);
    await guardarLink(n, o, !f.item); avisar(`${S.dados.itens[n].nome}: acompanhando em ${o.loja}.`); abrirItem(n);
  };
}
/** Põe a oferta do link entre as do item e passa a acompanhar. */
async function guardarLink(id, o, novo) {
  const antes = novo ? null : await S.ler('ofertas', id), i = S.dados.itens[id], d = hoje(), com = { ...o, em: d };
  const lista = P.ordenar([com, ...(antes?.lista || []).filter(x => !P.mesma(x, o))]), m = lista[0];
  const links = o.fonte === 'link' ? [o.id, ...(i.links || []).filter(x => x !== o.id)].slice(0, 5) : i.links || [];
  S.salvar('ofertas', id, { lista: lista.slice(0, 24), em: antes?.em || d, erros: antes?.erros || {}, fotoV: antes?.fotoV || null, notas: antes?.notas || {} }, true);
  S.salvar('itens', id, { links, ...(i.ignoradas?.length ? { ignoradas: i.ignoradas.filter(x => !P.mesma(o, x)) } : {}), escolhida: { ...resumoOferta(o, d), id: o.id, img: o.img || null }, melhor: resumoOferta(m, m.em || d), precoEm: i.precoEm || d });
  S.salvar('historico', id, { pontos: { [d]: { p: m.preco, l: m.loja, e: o.preco } } });
}

// ================= ajustes =================
const LIMITE_MB = 1024;                 // o plano grátis do Firebase guarda 1 GiB
const comFoto = () => [...Object.values(S.dados.analises).map(d => ['analises', d]), ...itens().filter(i => i.temFoto).map(d => ['itens', d])];
function espaco() {
  const l = comFoto(); if (!l.length) return 'Nenhuma foto guardada ainda.';
  if (l.some(([, d]) => !d.kb)) return 'Medindo as fotos.';
  const mb = l.reduce((s, [, d]) => s + d.kb, 0) / 1024, pct = mb / LIMITE_MB * 100, n = (v, c) => v.toLocaleString('pt-BR', { maximumFractionDigits: c });
  return `${l.length} ${l.length === 1 ? 'foto ocupa' : 'fotos ocupam'} ${mb < .1 ? 'menos de 0,1' : n(mb, 1)} MB, ${pct < 1 ? 'menos de 1' : n(pct, 0)}% do espaço grátis do Firebase.${pct >= 80 ? ' Está enchendo: apague as fotos de que não precisa mais.' : ''}`;
}
/** Fotos salvas antes do medidor não têm o tamanho anotado: lê cada uma uma vez e anota. */
let medindo = false;
async function medirFotos() {
  if (medindo) return; medindo = true;
  for (const [c, d] of comFoto().filter(([, d]) => !d.kb)) { const f = await S.ler('fotos', d.id); if (f?.img && S.dados[c][d.id]) S.salvar(c, d.id, { kb: kbDe(f.img) }); }
  const p = $('#espaco'); if (p) p.textContent = espaco().replace('Medindo as fotos.', 'Não consegui medir as fotos agora. Tente com internet.'); medindo = false;
}
let resLojas = '';                      // resultado do último teste das lojas: continua na tela quando ela é redesenhada
function telaAjustes() {
  const c = chaves(), rob = S.dados.config.robo, lixo = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const ed = (l, k) => l.map(x => `<div class="ed ${k === 'tipos' ? 'sem' : ''}" data-id="${esc(x.id)}"><input value="${esc(x.nome)}" aria-label="Nome" maxlength="30">${k === 'comodos' ? `<input value="${x.orcamento || ''}" inputmode="numeric" placeholder="Orçamento" aria-label="Orçamento de ${esc(x.nome)}">` : ''}<button data-a="tirar" aria-label="Tirar ${esc(x.nome)}">${lixo}</button></div>`).join('');
  const seg = (n, t, v) => `<label>${t}<input name="${n}" type="password" autocomplete="off" placeholder="${v ? 'Salva. Digite para trocar' : ''}"></label>`;
  $('#t-ajustes').innerHTML = `
  <section class="sec"><h2>Atualização semanal</h2><p>${rob?.ultima ? `O robô passou em ${dataBR(rob.ultima.slice(0, 10))} e atualizou ${rob.itens ?? 0} itens.${rob.erro ? ' ' + esc(rob.erro) : ''}` : 'O robô ainda não rodou. Enquanto isso, atualize por aqui.'}</p><div><button data-a="todos" ${tarefas.has('todos') ? 'disabled' : ''}>${tarefas.has('todos') ? `Atualizando, ${tarefas.get('todos').feitos} de ${tarefas.get('todos').total}` : 'Atualizar todos agora'}</button></div></section>
  <section class="sec"><h2>Análise da IA</h2><p>A IA indica os melhores produtos para cada item e explica por quê.</p><div class="linha">${botoesIA()}</div></section>
  <section class="sec"><h2>IA (Gemini)</h2><p class="nota">Lê as fotos, confere as ofertas e compara cada uma com a foto do item. A chave é grátis e fica só neste aparelho.</p>
    <form id="fIA" class="pilha">${seg('gemini', 'Chave do Gemini', chaveIA())}<label class="linha" style="flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" name="robo" ${c.gemini ? 'checked' : ''}><span>Usar também no robô semanal. Para isso ela fica guardada no seu banco de dados.</span></label><div class="linha"><button class="pri">Salvar e testar</button><a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Criar chave grátis</a></div></form></section>
  <section class="sec"><h2>Lojas</h2><p>${P.listaDiretas()} são consultadas direto, sem chave.${window.Android && P.fontesProntas({}, { diretas: diretas() }).length < P.fontesProntas({}, { diretas: true }).length ? ' O robô já consulta todas. Para o botão Buscar preços fazer o mesmo, atualize o app no fim desta tela.' : ''}</p><p class="nota">As outras precisam de chave. Elas ficam no seu banco de dados, que só as contas liberadas leem, para o celular e o robô usarem as mesmas.</p>
    <form id="fLojas" class="pilha"><h3>Mercado Livre</h3><div class="dois"><label>ID do aplicativo<input name="mlId" autocomplete="off" value="${esc(c.mlId)}"></label>${seg('mlSegredo', 'Chave secreta', c.mlSegredo)}</div><a href="https://developers.mercadolivre.com.br/devcenter" target="_blank" rel="noopener">Criar aplicativo no Mercado Livre</a>
    <h3>Shopee</h3><div class="dois"><label>App ID<input name="shopeeId" autocomplete="off" value="${esc(c.shopeeId)}"></label>${seg('shopeeSegredo', 'Senha da API', c.shopeeSegredo)}</div><a href="https://affiliate.shopee.com.br/open_api" target="_blank" rel="noopener">Pedir acesso na Shopee Afiliados</a>
    <h3>Outras lojas</h3>${seg('serpapi', 'Chave da SerpApi', c.serpapi)}<a href="https://serpapi.com/users/sign_up" target="_blank" rel="noopener">Criar conta na SerpApi</a>
    <div><button class="pri">Salvar e testar</button></div><p id="rLojas" class="nota" role="status">${esc(resLojas)}</p></form></section>
  <section class="sec"><h2>Cômodos</h2><div id="edC" class="pilha" style="gap:8px">${ed(comodos(), 'comodos')}</div><div class="linha"><button class="peq" data-a="mais" data-k="edC">Adicionar cômodo</button><button class="pri peq" data-a="salvarGeral">Salvar</button></div></section>
  <section class="sec"><h2>Tipos</h2><div id="edT" class="pilha" style="gap:8px">${ed(tipos(), 'tipos')}</div><div class="linha"><button class="peq" data-a="mais" data-k="edT">Adicionar tipo</button><button class="pri peq" data-a="salvarGeral">Salvar</button></div></section>
  <section class="sec"><h2>Espaço das fotos</h2><p id="espaco">${espaco()}</p></section>
  <section class="sec"><h2>Aplicativo</h2><p id="versao">${window.Android ? 'Versão ' + esc(Android.version()) : 'A busca nas lojas funciona no app Android.'}</p><div class="linha">${window.Android ? '<button data-a="atualizarApp">Procurar atualização</button>' : `<a href="https://github.com/${REPO}/releases/latest/download/ComprasDoApe.apk">Baixar o app Android</a>`}<button data-a="exportar">Exportar a lista</button><button data-a="backup">Baixar backup</button></div></section>
  <section class="sec" style="border:0"><p class="nota">${S.demo ? 'Você está vendo dados de exemplo.' : 'Conta: ' + esc(S.usuario?.email)}</p><div><button class="perigo" data-a="sair">${S.demo ? 'Sair da demonstração' : 'Sair da conta'}</button></div></section>`;
  if (comFoto().some(([, d]) => !d.kb)) medirFotos();
  $('#fIA').onsubmit = e => {
    e.preventDefault(); const f = new FormData(e.target), nova = String(f.get('gemini')).replace(/\s+/g, ''), k = nova || chaveIA(); if (!k) return avisar('Cole a chave do Gemini.');
    comEspera(e.submitter, 'Testando', async () => { await IA.testarChave(k); local.por('gemini', k); if (!S.demo) S.salvar('config', 'chaves', { gemini: f.get('robo') ? k : null }); e.target.reset(); document.activeElement?.blur(); avisar('A IA está funcionando.'); telaAjustes(); });
  };
  $('#fLojas').onsubmit = e => {
    e.preventDefault(); if (S.demo) return avisar('Entre com sua conta para cadastrar as chaves.');
    const f = Object.fromEntries(new FormData(e.target)), so = v => v.replace(/\s+/g, ''), n = { mlId: so(f.mlId) || null, shopeeId: so(f.shopeeId) || null };
    for (const k of ['mlSegredo', 'shopeeSegredo', 'serpapi']) if (so(f[k])) n[k] = so(f[k]);
    const todas = { ...chaves(), ...n }, diz = t => { resLojas = t; const p = $('#rLojas'); if (p) p.textContent = t; };
    diz(''); S.salvar('config', 'chaves', n);
    comEspera(e.submitter, 'Testando', async () => {
      const prontas = P.fontesProntas(todas, { diretas: diretas() }); if (!prontas.length) return diz('Salvo. Faltam chaves para testar.');
      const r = await P.buscarOfertas({ nome: 'Liquidificador', termo: 'liquidificador' }, todas, { http, diretas: diretas() });
      diz(P.resumirErros(Object.fromEntries(prontas.map(x => [x, r.erros[x] || 'funcionando']))).join('. ') + '.');
      for (const i of e.target.querySelectorAll('[type=password]')) if (i.value) { i.value = ''; i.placeholder = 'Salva. Digite para trocar'; }
    });
  };
}
function salvarGeral() {
  const pega = (s, orc) => [...document.querySelectorAll(s + ' .ed')].map(d => { const [n, o] = d.querySelectorAll('input'); return { id: d.dataset.id || S.novoId(), nome: n.value.trim(), ...(orc && P.numero(o.value) ? { orcamento: P.numero(o.value) } : {}) }; }).filter(x => x.nome);
  const c = pega('#edC', true), t = pega('#edT'); if (!c.length || !t.length) return avisar('Deixe pelo menos um cômodo e um tipo.');
  document.activeElement?.blur(); S.salvar('config', 'geral', { comodos: c, tipos: t }); avisar('Salvo.');
}

// ================= exportar =================
const FORMATOS = { xlsx: ['Planilha, para Excel ou Google Planilhas', l => X.planilha(l)], html: ['Página com links, para abrir ou imprimir', l => new TextEncoder().encode(X.pagina(l, hoje()))], texto: ['Mensagem de texto, para WhatsApp ou e-mail', l => X.texto(l, hoje())] };
/** O que entra: por comprar, só uma etapa, ou tudo com o que já foi comprado. */
function escolhidos(quais) {
  const l = itens(), falta = l.filter(i => !comprado(i)); return X.linhas(quais === 'tudo' ? l : quais === 'falta' ? falta : falta.filter(i => etapaDe(i) === quais), comodos());
}
function abrirExportar() {
  const falta = itens().filter(i => !comprado(i)).length, tudo = X.linhas(itens(), comodos()).length; if (!tudo) return avisar('Não há itens para exportar.');
  const et = ETAPAS.map(e => [e, escolhidos(e.id).length]).filter(([, n]) => n);
  abrirFolha('Exportar a lista', `<form id="fEx" class="pilha"><label>O que entra<select name="quais">${falta ? `<option value="falta">Tudo o que falta comprar (${falta})</option>` : ''}${et.length > 1 ? et.map(([e, n]) => `<option value="${e.id}">Só ${esc(e.nome)} (${n})</option>`).join('') : ''}${tudo > falta ? `<option value="tudo">Tudo, com o que já foi comprado (${tudo})</option>` : ''}</select></label>
    <label>Formato<select name="formato">${Object.entries(FORMATOS).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select></label></form><div id="exInfo"></div>`);
  const mostrar = () => {
    const f = $('#fEx'), l = escolhidos(f.quais.value), sem = l.filter(i => !i.link && i.situacao !== 'Comprado').length, txt = f.formato.value === 'texto', novo = !window.Android || !!Android.enviarArquivo;
    const botoes = txt ? `${window.Android?.enviarTexto ? '<button class="pri" data-a="exMandar">Compartilhar</button>' : ''}<button class="${window.Android?.enviarTexto ? '' : 'pri'}" data-a="exCopiar">Copiar o texto</button>`
      : !novo ? '<button class="pri" data-a="atualizarApp">Atualizar o app</button>' : window.Android ? '<button class="pri" data-a="exMandar">Compartilhar</button><button data-a="exSalvar">Salvar no celular</button>' : '<button class="pri" data-a="exSalvar">Baixar</button>';
    $('#exInfo').innerHTML = `<p style="margin-top:16px"><b>${l.length} ${l.length === 1 ? 'item' : 'itens'}, ${reais(X.somar(l), 1)}</b></p><p class="nota">Cada item vai com produto, loja, valor e link de compra, pelo preço da última busca e sem frete.${sem ? ` ${sem === 1 ? '1 ainda não tem' : `${sem} ainda não têm`} oferta e ${sem === 1 ? 'vai' : 'vão'} sem link.` : ''}</p>${!novo && !txt ? '<p class="nota" style="margin-top:8px">Para mandar arquivos, este app precisa da versão nova. A mensagem de texto já funciona nesta.</p>' : ''}<div class="linha" style="margin-top:14px">${botoes}</div>`;
  };
  $('#fEx').onchange = mostrar; $('#fEx').onsubmit = e => e.preventDefault(); mostrar();
}
const base64 = b => { let s = ''; for (let k = 0; k < b.length; k += 8192) s += String.fromCharCode(...b.subarray(k, k + 8192)); return btoa(s); };
async function exportar(como) {
  const f = $('#fEx'), k = f.formato.value, dados = FORMATOS[k][1](escolhidos(f.quais.value)), nome = `lista-do-ape-${hoje()}.${k}`;
  if (como === 'copiar') { await copiar(dados); return avisar('Copiado. Agora é só colar na conversa.'); }
  if (k === 'texto') return Android.enviarTexto(dados);
  if (window.Android) return Android[como === 'mandar' ? 'enviarArquivo' : 'salvarArquivo'](nome, base64(dados));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([dados], { type: k === 'html' ? 'text/html' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function copiar(t) {
  try { return await navigator.clipboard.writeText(t); } catch { }
  const c = document.createElement('textarea'); c.value = t; c.style.cssText = 'position:fixed;top:0;opacity:0'; $('#folha').append(c); c.select(); const ok = document.execCommand('copy'); c.remove(); if (!ok) throw new Error('O celular não deixou copiar. Tente de novo.');
}

// ================= atualização do app Android =================
let novaVersao = null;
async function procurarVersao(mostrar) {
  if (!window.Android) return;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } }), j = await r.json();
    const v = (j.tag_name || '').replace(/^v/, ''), apk = (j.assets || []).find(a => /\.apk$/.test(a.name)), n = s => s.split('.').map(Number).reduce((a, b) => a * 10000 + (b || 0), 0);
    if (!apk || n(v) <= n(Android.version())) { if (mostrar) avisar('Você já tem a versão mais nova.'); return; }
    novaVersao = apk.url;
    if (await perguntar('Tem versão nova do app', `<p>Versão ${esc(v)}. O Android vai pedir para confirmar a instalação.</p>`, 'Atualizar')) instalar();
  } catch { if (mostrar) avisar('Não consegui procurar agora. Confira a internet.'); }
}
function instalar() {
  if (!Android.canInstall()) { avisar('Ative “Permitir desta fonte” e volte aqui para atualizar.'); Android.openInstallPermission(); return; }
  avisar('Baixando a atualização.'); Android.installUpdate(novaVersao);
}
window.onUpdateProgress = p => { if (p % 20 === 0) avisar(p < 100 ? `Baixando a atualização, ${p}%` : 'Pronto. Confirme na tela do Android.'); };
window.onUpdateError = m => avisar('Não consegui baixar a atualização: ' + m);
window.onFileSaved = ok => { if (ok) avisar('Arquivo salvo.'); else if (ok === false) avisar('Não consegui salvar ou mandar o arquivo.'); };
window.onAndroidBack = () => { if ($('#perg').open) { $('#perg').close(); return true; } if (folha?.trava) return true; if (folha) { voltar(); return true; } if (tela !== 'inicio' && !$('#app').hidden) { ir('inicio'); return true; } return false; };

// ================= ações =================
const ACOES = {
  entrar: b => comEspera(b, 'Abrindo o Google', async () => { $('#loginMsg').textContent = ''; try { await S.entrar(); } catch (e) { $('#loginMsg').textContent = erroLogin(e.message); } }),
  demo: async () => S.entrarDemo((await import('./demo.js')).criar(hoje())),
  ir: b => ir(b.dataset.t), novo: () => abrirForm(), fechar: () => voltar(),
  comodo: b => { filtro = { ...filtro, por: 'comodo', valor: b.dataset.id, status: 'falta', busca: '' }; if ($('#busca')) $('#busca').value = ''; ir('lista'); },
  etapa: b => { filtro = { ...filtro, por: 'etapa', valor: b.dataset.id, status: 'falta', busca: '' }; if ($('#busca')) $('#busca').value = ''; ir('lista'); },
  basico: () => abrirBasico(), marcar: b => folha.marcar(b), porBasico: () => folha.por(), planejar,
  jaTemos: b => { const i = S.dados.itens[b.dataset.id]; S.salvar('itens', i.id, { status: 'tenho', pago: null, compradoEm: null }); avisar(`${i.nome}: vocês já têm.`); },
  conferir: b => { const i = S.dados.itens[b.dataset.id], c = b.dataset.c, l = i.conferido || []; S.salvar('itens', i.id, { conferido: l.includes(c) ? l.filter(x => x !== c) : [...l, c] }); },
  por: b => { filtro.por = b.dataset.v; filtro.valor = ''; telaLista(); }, st: b => { filtro.status = b.dataset.v; telaLista(); }, val: b => { filtro.valor = b.dataset.v; telaLista(); },
  link: b => pedirLink(b.dataset.id),
  abrir: b => { origem = null; ordem = naTela(); abrirItem(b.dataset.id); }, vizinho: b => { const v = b.dataset.v; abrirItem(b.dataset.id); $(`#folha [data-v=${v}]:not(:disabled)`)?.focus({ preventScroll: true }); }, editar: b => abrirForm(b.dataset.id), todas: () => folha.todas(),
  buscar: b => comEspera(b, 'Buscando nas lojas', async () => { const r = await atualizarItem(b.dataset.id, true); avisar(r.achou ? `${r.achou} ${r.achou === 1 ? 'oferta encontrada' : 'ofertas encontradas'}.` : 'Nada encontrado. Tente mudar o que procurar, em Editar.'); }),
  todos: () => atualizarTodos(), tentarFila: () => enfileirar([...semResposta.keys()].filter(id => S.dados.itens[id]).map(id => ({ id, google: false }))),
  comprei: async b => { const i = S.dados.itens[b.dataset.id], v = unitario(i); const r = await perguntar('Quanto você pagou?', `<label>Valor total${i.qtd > 1 ? ` das ${i.qtd} unidades` : ''}<input name="v" inputmode="decimal" value="${v ? custo(i).toFixed(2).replace('.', ',') : ''}"></label>`, 'Comprei'); if (r) { S.salvar('itens', i.id, { status: 'comprado', pago: P.numero(r.v), compradoEm: hoje() }); avisar(`${i.nome} comprado.`); } },
  desfazer: b => S.salvar('itens', b.dataset.id, { status: 'falta', pago: null, compradoEm: null }),
  iguais: async b => { const o = (await S.ler('ofertas', b.dataset.id))?.lista.find(x => P.mesma(x, { fonte: b.dataset.f, id: b.dataset.o })); if (o) await usarReferencia(b.dataset.id, o); },
  exportar: () => abrirExportar(), exMandar: b => comEspera(b, 'Preparando', async () => exportar('mandar')), exSalvar: b => comEspera(b, 'Preparando', async () => exportar('salvar')), exCopiar: b => comEspera(b, 'Copiando', () => exportar('copiar')),
  melhorTodos: () => melhorDeTodos(), continuarIA: () => continuarIA(), verEscolhas: () => abrirEscolhas(), pararIA: () => { pararIA(); avisar('Parado. O que já foi analisado fica, e dá para continuar depois.'); folha?.redesenha?.(); },
  abrirEscolha: b => { ordem = [...document.querySelectorAll('#folha .escolha .item')].map(x => x.dataset.id); abrirItem(b.dataset.id); origem = abrirEscolhas; },
  tirarOpiniao: b => S.salvar('itens', b.dataset.id, { opiniao: null }),
  melhorIA: b => descobrirMelhor(b.dataset.id),
  ajustarRef: b => usarReferencia(b.dataset.id, S.dados.itens[b.dataset.id].modelo),
  tirarRef: b => { const id = b.dataset.id; S.salvar('itens', id, { modelo: null, escolhas: null, opiniao: null }); avisar('Buscando pelo nome do item.'); if (podeBuscar()) enfileirar([{ id, google: false }]); },
  ignorar: async b => {
    const id = b.dataset.id, o = (await S.ler('ofertas', id))?.lista.find(x => P.mesma(x, { fonte: b.dataset.f, id: b.dataset.o })), i = S.dados.itens[id]; if (!o || !i || P.ignorada(i, o)) return;
    S.salvar('itens', id, { ignoradas: [...(i.ignoradas || []), { fonte: o.fonte, id: o.id, titulo: o.titulo, loja: o.loja }].slice(-60), ...(o.fonte === 'link' ? { links: (i.links || []).filter(x => x !== o.id) } : {}) });
    await refazerMelhor(id); avisar('Anúncio ignorado. Ele fica em Ignorados, no fim da lista.');
  },
  mostrarDeNovo: async b => { const id = b.dataset.id, n = +b.dataset.n; S.salvar('itens', id, { ignoradas: S.dados.itens[id].ignoradas.filter((_, k) => k !== n) }); await refazerMelhor(id); },
  escolher: async b => { const i = S.dados.itens[b.dataset.id], alvo = { fonte: b.dataset.f, id: b.dataset.o }; if (P.mesma(alvo, i.escolhida)) { S.salvar('itens', i.id, { escolhida: null, ...(alvo.fonte === 'link' ? { links: (i.links || []).filter(x => x !== alvo.id) } : {}) }); return; } const o = (await S.ler('ofertas', i.id))?.lista.find(x => P.mesma(x, alvo)); if (o) { S.salvar('itens', i.id, { escolhida: { ...resumoOferta(o, o.em || hoje()), id: o.id, img: o.img || null } }); avisar('O robô vai acompanhar o preço desta oferta.'); } },
  fotoItem: b => folha.foto(!!b.dataset.c), lerItemDeNovo: () => folha.deNovo(),
  entender: b => comEspera(b, 'Entendendo', async () => { const f = $('#fi'), t = f.livre.value.trim(); if (!t) return f.livre.focus(); const r = await IA.entenderPedido(chaveIA(), t, comodos(), tipos()); for (const k of ['nome', 'termo', 'comodo', 'tipo', 'qtd']) if (r[k]) f[k].value = r[k]; if (r.alvo) f.alvo.value = String(r.alvo).replace('.', ','); }),
  apagarItem: async b => { const id = b.dataset.id; if (!await perguntar('Apagar este item?', '<p>O histórico de preços dele também some. Não dá para desfazer.</p>', 'Apagar')) return; fecharFolha(); apagarDeVez(id); avisar('Item apagado.'); },
  verRepetidos: () => abrirRepetidos(),
  repetidos: b => comEspera(b, 'Procurando', async () => { if (chaveIA() && !S.demo) await procurarRepetidos(); if (repetidos().length) abrirRepetidos(); else avisar(chaveIA() || S.demo ? 'Nenhum item repetido.' : 'Nenhum nome repetido. Para uma conferência completa, cadastre a chave do Gemini em Ajustes.'); }),
  tirarRepetido: async b => { const i = S.dados.itens[b.dataset.id]; if (!i || !await perguntar('Tirar este item da lista?', `<p>${esc(i.nome)} e o histórico de preços dele somem. Não dá para desfazer.</p>`, 'Tirar')) return; apagarDeVez(i.id); avisar(`${i.nome} saiu da lista.`); folha?.redesenha?.(); },
  manterRepetidos: b => { const novos = paresDe(b.dataset.ids.split(' ')), vivos = p => p.split('+').every(id => S.dados.itens[id]); S.salvar('config', 'geral', { mantidos: [...new Set([...(geral().mantidos || []).filter(vivos), ...novos])] }); folha?.redesenha?.(); },
  foto: b => novaFoto(!!b.dataset.c), lerDeNovo: b => { if (!chaveIA()) { fecharFolha(); ir('ajustes'); return avisar('Cadastre a chave do Gemini para a IA ler a foto.'); } lerFoto(b.dataset.id); }, buscarSug: b => buscarSugestoes(b.dataset.id),
  verTrabalho: () => { const [id] = [...tarefas.keys()]; if (!id) return; if (naFilaIA()) abrirEscolhas(); else if (S.dados.itens[id]) abrirItem(id); else { fecharFolha(); ir(id === 'todos' ? 'lista' : 'fotos'); } }, analise: b => abrirAnalise(b.dataset.id),
  aprovar: b => aprovar(b.dataset.id), descartar: b => S.apagar('sugestoes', b.dataset.id),
  verSug: b => { const s = S.dados.sugestoes[b.dataset.id]; abrirFolha(s.nome, `<p class="nota">São parecidos com o da foto, não necessariamente o mesmo modelo.</p><div>${s.ofertas.map((o, k) => ofertaHtml(o).replace('</span></article>', `<button class="peq" data-a="aprovarCom" data-id="${esc(s.id)}" data-k="${k}">Pôr na lista com esta</button></span></article>`)).join('')}</div>`, { volta: s.analise }); },
  aprovarCom: b => { const s = S.dados.sugestoes[b.dataset.id], a = s.analise; aprovar(s.id, s.ofertas[+b.dataset.k]); abrirAnalise(a); },
  apagarAnalise: async b => { const id = b.dataset.id; if (!await perguntar('Apagar esta foto?', '<p>Os itens que você ainda não decidiu somem junto. O que já está na lista fica.</p>', 'Apagar')) return; fecharFolha(); tarefas.get(id)?.ctrl?.abort(); sugestoesDe(id).forEach(s => S.apagar('sugestoes', s.id)); S.apagar('fotos', id); S.apagar('analises', id); },
  mais: b => { const k = b.dataset.k, e = $('#' + k); e.insertAdjacentHTML('beforeend', `<div class="ed ${k === 'edT' ? 'sem' : ''}"><input aria-label="Nome" maxlength="30">${k === 'edC' ? '<input inputmode="numeric" placeholder="Orçamento" aria-label="Orçamento">' : ''}<button data-a="tirar" aria-label="Tirar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`); e.lastChild.querySelector('input').focus(); },
  tirar: b => { const d = b.closest('.ed'), k = d.parentElement.id === 'edC' ? 'comodo' : 'tipo', n = itens().filter(i => i[k] === d.dataset.id).length; if (d.dataset.id && n) return avisar(`Ainda há ${n} ${n === 1 ? 'item' : 'itens'} aqui. Mude ${n === 1 ? 'ele' : 'eles'} de lugar antes.`); d.remove(); },
  salvarGeral, atualizarApp: () => procurarVersao(true), sair: () => S.sair(),
  backup: b => comEspera(b, 'Preparando', async () => { const t = JSON.stringify(await S.tudo()), n = `compras-do-ape-${hoje()}.json`; if (window.Android) return Android.saveFile(n, t); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'application/json' })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }),
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; if (b.tagName === 'A') e.preventDefault(); const voltar = b.dataset.a === 'fechar' && folha?.volta; ACOES[b.dataset.a]?.(b); if (voltar) abrirAnalise(voltar); });
document.addEventListener('input', e => { if (e.target.id === 'busca') { filtro.busca = e.target.value; telaLista(); } });
// deslizar para o lado dentro de um item: próximo ou anterior. As bordas são do gesto de voltar do Android, e o gráfico usa o arrasto
let toque = null;
$('#folha').addEventListener('touchstart', e => { const t = e.touches[0]; toque = folha?.item && e.touches.length === 1 && t.clientX > 28 && t.clientX < innerWidth - 28 && !e.target.closest('.grafico, table') ? { x: t.clientX, y: t.clientY, em: Date.now() } : null; }, { passive: true });
$('#folha').addEventListener('touchend', e => {
  const i = toque, t = e.changedTouches[0]; toque = null; if (!i || !folha?.item || $('#perg').open) return;
  const dx = t.clientX - i.x, dy = Math.abs(t.clientY - i.y); if (Math.abs(dx) < 70 || dy > Math.abs(dx) / 2 || Date.now() - i.em > 700) return;
  const v = vizinhos(folha.item), alvo = dx < 0 ? v.depois : v.antes; if (alvo) abrirItem(alvo);
}, { passive: true });
$('#folha').addEventListener('cancel', e => { e.preventDefault(); if (!folha?.trava) fecharFolha(); });

/** O Google também chama de "cancelado" quando ele mesmo recusa o login: nunca esconder, e mostrar o motivo quando vier. */
function erroLogin(m = '') {
  const det = m.replace(/^cancelado:?\s*/, '');
  if (/^cancelado/.test(m)) return 'O Google fechou a janela sem concluir o login. Se não foi você que cancelou, tente de novo.' + (det ? ` Detalhe: ${det}` : '');
  if (/^google 10\b/.test(m)) return `O Google não reconheceu a assinatura do app. Falta cadastrar a SHA-1 no Firebase. Detalhe: ${m}`;
  if (/^google 7\b/.test(m)) return 'Sem conexão com o Google. Confira a internet e tente de novo.';
  if (/^google/.test(m)) return 'O Google recusou o login. Detalhe: ' + m;
  if (/NO_CREDENTIAL/.test(m)) return 'O Google não encontrou uma conta neste celular. Confira em Configurações, Contas, e tente de novo.';
  if (/PROVIDER_CONFIGURATION/.test(m)) return 'Atualize o Google Play Services na Play Store e tente de novo.';
  return 'Não deu para entrar: ' + m;
}
function mostrarLogin(msg = '') { fecharFolha(); $('#app').hidden = $('#nav').hidden = true; $('#login').hidden = false; $('#situacao').textContent = ''; $('#loginMsg').textContent = msg; }
S.ligar({ mudou: desenhar, saiu: () => mostrarLogin($('#loginMsg').textContent), erro: (login, msg) => login ? mostrarLogin(login) : avisar(msg) });
if (new URLSearchParams(location.search).has('demo')) ACOES.demo(); else S.iniciar().catch(e => { console.error(e); mostrarLogin('Não consegui abrir os dados. Confira a internet e abra de novo.'); });
window.Android?.ready?.();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
setTimeout(() => procurarVersao(false), 4000);
