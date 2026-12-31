// Planejamento da mudança: etapas de compra, lista básica, o que conferir antes de comprar e quanto guardar por mês.
// Só dados e contas, sem tela nem banco.
import { semAcento, palavras, parecido } from './precos.js';

/** A etapa é o campo "prioridade" do item (1, 2 ou 3). */
export const ETAPAS = [
  { id: '1', nome: 'Para mudar', det: 'Dormir, tomar banho, comer e limpar' },
  { id: '2', nome: 'Primeiro mês', det: 'O que a rotina pede logo' },
  { id: '3', nome: 'Pode esperar', det: 'Melhor decidir morando lá' },
];
export const etapaDe = i => String([1, 2, 3].includes(i.prioridade) ? i.prioridade : 2);

// nome, cômodo, tipo, quantidade (para duas pessoas), etapa, acompanha o preço nas lojas?
// Miudezas não são acompanhadas: gastariam o limite grátis de buscas para economizar centavos.
const B = [
  ['Colchão de casal', 'quarto', 'moveis', 1, 1, 1], ['Jogo de lençol de casal', 'quarto', 'cama', 2, 1, 1], ['Travesseiro', 'quarto', 'cama', 2, 1, 1],
  ['Cama box de casal', 'quarto', 'moveis', 1, 2, 1], ['Edredom de casal', 'quarto', 'cama', 1, 2, 1], ['Guarda-roupa', 'quarto', 'moveis', 1, 2, 1],
  ['Cortina blackout', 'quarto', 'decoracao', 1, 2, 0], ['Cabides', 'quarto', 'outros', 30, 2, 0],
  ['Chuveiro elétrico', 'banheiro', 'metais', 1, 1, 1], ['Toalha de banho', 'banheiro', 'cama', 4, 1, 1], ['Toalha de rosto', 'banheiro', 'cama', 2, 1, 0],
  ['Tapete antiderrapante', 'banheiro', 'cama', 1, 1, 0], ['Lixeira de banheiro', 'banheiro', 'outros', 1, 1, 0], ['Escova sanitária', 'banheiro', 'outros', 1, 1, 0],
  ['Espelho de banheiro', 'banheiro', 'decoracao', 1, 3, 0],
  ['Geladeira', 'cozinha', 'eletro', 1, 1, 1], ['Fogão 4 bocas', 'cozinha', 'eletro', 1, 1, 1], ['Jogo de panelas', 'cozinha', 'loucas', 1, 1, 1],
  ['Pratos', 'cozinha', 'loucas', 6, 1, 0], ['Copos', 'cozinha', 'loucas', 6, 1, 0], ['Jogo de talheres', 'cozinha', 'loucas', 1, 1, 0], ['Faca de cozinha', 'cozinha', 'loucas', 1, 1, 0],
  ['Tábua de corte', 'cozinha', 'loucas', 1, 1, 0], ['Escorredor de louça', 'cozinha', 'loucas', 1, 1, 0], ['Panos de prato', 'cozinha', 'cama', 4, 1, 0], ['Lixeira de cozinha', 'cozinha', 'outros', 1, 1, 0],
  ['Micro-ondas', 'cozinha', 'eletro', 1, 2, 1], ['Liquidificador', 'cozinha', 'eletro', 1, 2, 1], ['Purificador de água', 'cozinha', 'eletro', 1, 2, 1],
  ['Potes com tampa', 'cozinha', 'loucas', 5, 2, 0], ['Assadeira', 'cozinha', 'loucas', 1, 2, 0], ['Abridor de latas e garrafas', 'cozinha', 'loucas', 1, 2, 0],
  ['Air fryer', 'cozinha', 'eletro', 1, 3, 1], ['Cafeteira', 'cozinha', 'eletro', 1, 3, 1],
  ['Vassoura, rodo e pá', 'lavanderia', 'outros', 1, 1, 0], ['Balde e panos de limpeza', 'lavanderia', 'outros', 1, 1, 0], ['Produtos de limpeza', 'lavanderia', 'outros', 1, 1, 0], ['Varal de chão', 'lavanderia', 'outros', 1, 1, 0],
  ['Máquina de lavar', 'lavanderia', 'eletro', 1, 2, 1], ['Cesto de roupa', 'lavanderia', 'outros', 1, 2, 0], ['Ferro de passar', 'lavanderia', 'eletro', 1, 3, 1],
  ['Lâmpadas LED', 'sala', 'iluminacao', 6, 1, 0], ['Extensão e filtro de linha', 'sala', 'outros', 2, 1, 0], ['Kit de ferramentas', 'sala', 'outros', 1, 1, 0],
  ['Sofá', 'sala', 'moveis', 1, 2, 1], ['Mesa de jantar', 'sala', 'moveis', 1, 3, 1], ['Rack para TV', 'sala', 'moveis', 1, 3, 1], ['TV', 'sala', 'eletronicos', 1, 3, 1],
];
export const BASICO = B.map(([nome, comodo, tipo, qtd, prioridade, acompanha], n) => ({ n, nome, comodo, tipo, qtd, prioridade, acompanhar: !!acompanha }));
/** O item da pessoa que já cobre este da lista básica: "Geladeira inox" cobre "Geladeira", mas "Rack para TV" não cobre "TV". */
export const jaCoberto = (b, itens) => itens.find(i => parecido(b.nome, i.nome) === 1 && parecido(palavras(b.nome)[0], palavras(i.nome)[0]) === 1);

// ---------------- o que conferir antes de comprar ----------------
const CONFERIR = [
  ['medida', /geladeira|refrigerador|maquina de lavar|lavadora|lava-? ?(loucas?|e seca)|fogao|cooktop|forno|micro-? ?ondas|adega|frigobar/, 'O espaço foi medido, com folga para ventilar?'],
  ['lugar', /sofa|guarda-? ?roupa|roupeiro|\bcama\b(?! mesa)|mesa|rack|painel|estante|armario|comoda|poltrona|escrivaninha|aparador/, 'O espaço foi medido, contando portas e gavetas abertas?'],
  ['passa', /geladeira|refrigerador|maquina de lavar|lavadora|sofa|guarda-? ?roupa|roupeiro|\bcama\b|colch|mesa de jantar|armario|estante/, 'Passa na porta, no corredor e no elevador?'],
  ['volts', /geladeira|refrigerador|maquina de lavar|lavadora|micro-? ?ondas|air ?fryer|fritadeira|liquidificador|batedeira|cafeteira|purificador|ferro de passar|chuveiro|forno|cooktop|aspirador|ventilador|ar[- ]condicionado|torradeira|sanduicheira|secador/, 'A voltagem é a mesma da tomada onde vai ficar?'],
  ['gas', /fogao|cooktop a gas|forno a gas/, 'É para o gás do prédio, encanado ou de botijão?'],
  ['fio', /chuveiro|torneira eletrica|cooktop|forno eletrico|ar[- ]condicionado|secadora/, 'A fiação e o disjuntor aguentam a potência?'],
  ['agua', /maquina de lavar|lavadora de (roupa|louca)|lava-? ?(loucas?|e seca)|purificador/, 'Tem ponto de água por perto, e esgoto se precisar?'],
  ['colchao', /\bcama\b(?! mesa)|colch|lencol|edredom/, 'A medida combina com a cama e a altura do colchão?'],
  ['janela', /cortina|persiana/, 'A janela foi medida, com sobra dos lados?'],
  ['fundo', /panela|frigideira/, 'Serve no seu fogão? Indução pede fundo magnético.'],
  ['apoio', /^(bancada|tampo|pia)\b/, 'O espaço foi medido, e a parede aguenta o peso?'],
  ['bancada', /^(?!bancada\b|tampo\b|pia\b).*(torneira|cuba|gabinete|misturador)/, 'Combina com o furo e o tamanho da bancada?'],
  ['tv', /\b(tv|televis\w+)\b/, 'O tamanho combina com a distância até o sofá?'],
  ['montagem', /sofa|guarda-? ?roupa|roupeiro|\bcama\b|mesa de jantar|rack|painel|estante|armario|comoda|escrivaninha/, 'O preço inclui entrega e montagem?'],
];
/** Jogo de cama e toalha de mesa não são móveis. */
export function oQueConferir(i) {
  const s = semAcento([i.nome, i.termo].join(' ')).replace(/\b(jogo|roupa|toalha|capa|luminaria|lixeira) (de|para) (cama|mesa)\b/g, m => /cama/.test(m) ? 'lencol' : 'x');
  return CONFERIR.filter(([, re]) => re.test(s)).map(([id, , texto]) => ({ id, texto }));
}

// ---------------- quanto guardar ----------------
/** soma = o que falta comprar para mudar; margem em %. porMes só existe quando ainda há um mês ou mais. */
export function contaMudanca({ soma, margem = 10, guardado = 0, data }, hoje) {
  const precisa = Math.round(soma * (1 + margem / 100)), falta = Math.max(0, precisa - (guardado || 0));
  const dias = data ? Math.round((Date.parse(data + 'T12:00:00Z') - Date.parse(hoje + 'T12:00:00Z')) / 864e5) : null, meses = dias == null ? 0 : Math.floor(dias / 30.4);
  return { precisa, falta, dias, meses, porMes: meses >= 1 ? Math.ceil(falta / meses) : null };
}

/** Texto para mandar a alguém: só nomes e quantidades, sem preço, orçamento nem link. */
export function textoLista(grupos) {
  return ['Lista do apê', ...grupos.map(([n, l]) => `\n*${n}*\n` + l.map(i => `- ${i.nome}${i.qtd > 1 ? ` (${i.qtd})` : ''}`).join('\n'))].join('\n');
}

// ---------------- itens repetidos ----------------
// grupo: { ids, tipo: 'repetido' | 'funcao', motivo }. A IA acha (ia.js) e a pessoa decide; mantidos guarda os pares que ela quis manter.
const par = (a, b) => [a, b].sort().join('+');
export const paresDe = ids => ids.flatMap((a, k) => ids.slice(k + 1).map(b => par(a, b)));
const mesmoNome = (a, b) => parecido(a, b) === 1 && parecido(b, a) === 1;
/** Sem IA: mesmo nome no mesmo cômodo. */
export function repetidosPeloNome(itens) {
  const vistos = new Set(), r = [];
  for (const i of itens) {
    if (vistos.has(i.id)) continue;
    const g = itens.filter(o => !vistos.has(o.id) && o.comodo === i.comodo && mesmoNome(o.nome, i.nome)); if (g.length < 2) continue;
    g.forEach(o => vistos.add(o.id)); r.push({ ids: g.map(o => o.id), tipo: 'repetido', motivo: 'Têm o mesmo nome e estão no mesmo cômodo.' });
  }
  return r;
}
/** Os grupos que ainda pedem decisão: itens que existem, pelo menos um por comprar e algum par que a pessoa não mandou manter. */
export function repetidosParaDecidir(daIA, itens, mantidos = []) {
  const porId = new Map(itens.map(i => [i.id, i])), ok = new Set(mantidos), r = [];
  const falta = i => i.status !== 'comprado' && i.status !== 'tenho';
  for (const g of [...daIA || [], ...repetidosPeloNome(itens)]) {
    const ids = g.ids.filter(id => porId.has(id)); if (ids.length < 2 || !ids.some(id => falta(porId.get(id))) || paresDe(ids).every(p => ok.has(p))) continue;
    if (r.some(x => ids.every(id => x.ids.includes(id)))) continue;       // já está em outro grupo
    r.push({ ...g, ids });
  }
  return r;
}
/** Muda quando um item entra, sai ou troca de nome, busca, cômodo ou detalhes: só então vale perguntar de novo à IA. */
export function assinatura(itens) {
  const s = itens.map(i => [i.id, i.nome, i.termo, i.comodo, i.obs].join('|')).sort().join('\n'); let a = 5381; for (let k = 0; k < s.length; k++) a = (a * 33 ^ s.charCodeAt(k)) >>> 0;
  return itens.length + '-' + a.toString(36);
}
