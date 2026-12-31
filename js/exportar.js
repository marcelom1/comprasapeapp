// Exportar a lista com o link de compra e os valores: planilha (.xlsx), página para abrir ou imprimir (.html) e mensagem de texto.
// Só monta o conteúdo, sem tela nem banco.
import { vezes } from './precos.js';
import { ETAPAS, etapaDe } from './plano.js';

const dinheiro = v => v == null ? '' : 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const data = d => /^\d{4}-\d\d-\d\d/.test(d || '') ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '';
const seguro = u => /^https:\/\/\S+$/.test(u || '') && u.length < 2000 ? u : '';
const x = s => String(s ?? '').replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Uma linha por item, na ordem dos cômodos. O que vocês já têm fica de fora: não é compra. */
export function linhas(itens, comodos) {
  const pos = i => (comodos.findIndex(c => c.id === i.comodo) + 1) || 99;
  return itens.filter(i => i.status !== 'tenho').sort((a, b) => pos(a) - pos(b) || String(a.nome).localeCompare(b.nome, 'pt-BR')).map(i => {
    const o = i.escolhida || i.melhor || null, comprado = i.status === 'comprado', unit = o?.preco ?? i.alvo ?? null, n = vezes(i);
    return {
      comodo: comodos.find(c => c.id === i.comodo)?.nome || 'Sem lugar', nome: i.nome, qtd: i.qtd || 1, produto: o?.titulo || '', loja: o?.loja || '', link: seguro(o?.link), visto: data(o?.em), etapa: ETAPAS[etapaDe(i) - 1].nome, obs: i.obs || '',
      unit: comprado ? null : unit, comprar: comprado ? null : n, total: comprado ? i.pago ?? null : unit == null ? null : Math.round(unit * n * 100) / 100,
      situacao: comprado ? 'Comprado' : o ? 'A comprar' : unit != null ? 'Sem oferta: vale o preço máximo de vocês' : 'Sem preço ainda',
    };
  });
}
export const somar = l => Math.round(l.reduce((s, i) => s + (i.total || 0), 0) * 100) / 100;
const grupos = l => { const g = new Map(); for (const i of l) g.set(i.comodo, [...(g.get(i.comodo) || []), i]); return [...g]; };
const kit = i => i.comprar && i.comprar !== i.qtd ? `${i.comprar} ${i.comprar === 1 ? 'pacote' : 'pacotes'}` : i.qtd > 1 ? `${i.qtd} unidades` : '';

// ---------------- mensagem ----------------
export function texto(l, hoje) {
  return [`*Lista de compras do apê* (${data(hoje)})`, ...grupos(l).map(([n, g]) => `\n*${n}*\n` + g.map(i => [
    `- ${i.nome}${i.qtd > 1 ? ` (${i.qtd})` : ''}: ${i.total != null ? dinheiro(i.total) : 'sem preço'}${i.loja && i.situacao !== 'Comprado' ? `, ${i.loja}` : ''}${i.situacao === 'Comprado' ? ', comprado' : !i.loja && i.total != null ? ', preço máximo de vocês' : ''}`, i.link && i.situacao !== 'Comprado' ? i.link : ''].filter(Boolean).join('\n')).join('\n')), `\n*Total: ${dinheiro(somar(l))}*`, 'Sem frete. Os preços podem mudar na loja.'].join('\n');
}

// ---------------- página ----------------
export function pagina(l, hoje) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lista de compras do apê</title><style>
body{font:16px/1.4 system-ui,sans-serif;color:#12343b;background:#fff;max-width:820px;margin:0 auto;padding:20px}h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:28px 0 0;padding-bottom:6px;border-bottom:3px solid #12343b;display:flex;justify-content:space-between;gap:12px}
p{margin:0}.f{color:#55686c;font-size:14px}article{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 16px;padding:12px 0;border-bottom:1px solid #cfdada;break-inside:avoid}article>div{overflow-wrap:anywhere}.v{text-align:right;white-space:nowrap;font-weight:700}.v .f{display:block;font-weight:400}a{color:#0b55a5;display:inline-block;padding:6px 0}.t{font-size:20px;font-weight:700;margin-top:24px;display:flex;justify-content:space-between}@media print{body{padding:0}a{padding:0}}
</style></head><body><h1>Lista de compras do apê</h1><p class="f">${data(hoje)}. ${l.length} ${l.length === 1 ? 'item' : 'itens'}. Valores sem frete: confira o preço na loja.</p>${grupos(l).map(([n, g]) => `
<h2><span>${x(n)}</span><span>${dinheiro(somar(g))}</span></h2>${g.map(i => `
<article><div><b>${x(i.nome)}${i.qtd > 1 ? ` (${i.qtd})` : ''}</b>${i.produto ? `<p>${x(i.produto)}</p>` : ''}<p class="f">${x([i.loja, i.visto && `visto em ${i.visto}`, i.situacao === 'A comprar' ? i.etapa : i.situacao].filter(Boolean).join(', '))}</p>${i.obs ? `<p class="f">${x(i.obs)}</p>` : ''}${i.link ? `<a href="${x(i.link)}" target="_blank" rel="noopener noreferrer">Abrir na loja</a>` : ''}</div><div class="v">${i.total != null ? dinheiro(i.total) : 'Sem preço'}${kit(i) ? `<span class="f">${kit(i)}${i.unit != null ? ` de ${dinheiro(i.unit)}` : ''}</span>` : ''}</div></article>`).join('')}`).join('')}
<p class="t"><span>Total</span><span>${dinheiro(somar(l))}</span></p></body></html>`;
}

// ---------------- planilha ----------------
const COLUNAS = [['Cômodo', 14], ['Item', 28], ['Quantidade', 12], ['Produto na loja', 48], ['Loja', 24], ['Preço', 14], ['Comprar', 10], ['Total', 14], ['Link', 16], ['Visto em', 12], ['Etapa', 14], ['Situação', 22], ['Detalhes', 40]];
/** Devolve os bytes do .xlsx: um zip de arquivos XML, sem compressão, para não depender de biblioteca. */
export function planilha(l) {
  const letra = n => String.fromCharCode(65 + n), t = (c, r, v, s = 0) => v === '' || v == null ? `<c r="${letra(c)}${r}" s="${s}"/>` : `<c r="${letra(c)}${r}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  const num = (c, r, v, s = 0) => v == null ? `<c r="${letra(c)}${r}" s="${s}"/>` : `<c r="${letra(c)}${r}" s="${s}"><v>${v}</v></c>`, links = [];
  const corpo = l.map((i, k) => {
    const r = k + 2; if (i.link) links.push([`I${r}`, i.link]);
    return `<row r="${r}">${t(0, r, i.comodo, 4)}${t(1, r, i.nome, 4)}${num(2, r, i.qtd, 4)}${t(3, r, i.produto, 4)}${t(4, r, i.loja, 4)}${num(5, r, i.unit, 2)}${num(6, r, i.comprar, 4)}${i.unit != null ? `<c r="H${r}" s="2"><f>F${r}*G${r}</f><v>${i.total}</v></c>` : num(7, r, i.total, 2)}${t(8, r, i.link ? 'Abrir na loja' : '', i.link ? 3 : 4)}${t(9, r, i.visto, 4)}${t(10, r, i.etapa, 4)}${t(11, r, i.situacao, 4)}${t(12, r, i.obs, 4)}</row>`;
  }).join(''), fim = l.length + 2;
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ns = 'http://schemas.openxmlformats.org/', rel = ns + 'officeDocument/2006/relationships', pac = ns + 'package/2006/relationships';
  return zip([
    ['[Content_Types].xml', `${cab}<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${cab}<Relationships xmlns="${pac}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${cab}<workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="Compras" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${cab}<Relationships xmlns="${pac}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    // estilos: 0 normal, 1 cabeçalho, 2 dinheiro, 3 link, 4 texto que quebra a linha, 5 total em dinheiro, 6 total
    ['xl/styles.xml', `${cab}<styleSheet xmlns="${ns}spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0B55A5"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF12343B"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>${[[164, 0], [0, 2], [0, 0], [164, 3], [0, 3]].map(([n, f]) => `<xf numFmtId="${n}" fontId="${f}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment vertical="top"${n || f ? '' : ' wrapText="1"'}/></xf>`).join('')}</cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${cab}<worksheet xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${rel}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${COLUNAS.map(([, w], n) => `<col min="${n + 1}" max="${n + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${COLUNAS.map(([n], c) => t(c, 1, n, 1)).join('')}</row>${corpo}<row r="${fim}">${t(0, fim, 'Total, sem frete', 6)}<c r="H${fim}" s="5">${l.length ? `<f>SUM(H2:H${fim - 1})</f>` : ''}<v>${somar(l)}</v></c></row></sheetData>${l.length ? `<autoFilter ref="A1:M${fim - 1}"/>` : ''}${links.length ? `<hyperlinks>${links.map(([c], n) => `<hyperlink ref="${c}" r:id="rId${n + 1}"/>`).join('')}</hyperlinks>` : ''}<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`],
    ...(links.length ? [['xl/worksheets/_rels/sheet1.xml.rels', `${cab}<Relationships xmlns="${pac}">${links.map(([, u], n) => `<Relationship Id="rId${n + 1}" Type="${rel}/hyperlink" Target="${x(u)}" TargetMode="External"/>`).join('')}</Relationships>`]] : []),
  ]);
}
const TAB = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xFFFFFFFF; for (const v of b) c = TAB[(c ^ v) & 255] ^ c >>> 8; return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(arquivos) {
  const cod = new TextEncoder(), partes = [], indice = []; let pos = 0;
  // cada valor: [bytes, número]. Data fixa (1/1/2026): o conteúdo é que importa
  const cabeca = l => { const b = new Uint8Array(l.reduce((s, [n]) => s + n, 0)), v = new DataView(b.buffer); let p = 0; for (const [n, x] of l) { n === 4 ? v.setUint32(p, x, true) : v.setUint16(p, x, true); p += n; } return b; };
  for (const [nome, t] of arquivos) {
    const n = cod.encode(nome), d = cod.encode(t), comum = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x5C21], [4, crc(d)], [4, d.length], [4, d.length], [2, n.length], [2, 0]], c = cabeca([[4, 0x04034B50], ...comum]);
    partes.push(c, n, d); indice.push(cabeca([[4, 0x02014B50], [2, 20], ...comum, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]]), n); pos += c.length + n.length + d.length;
  }
  const tam = indice.reduce((s, b) => s + b.length, 0), tudo = [...partes, ...indice, cabeca([[4, 0x06054B50], [2, 0], [2, 0], [2, arquivos.length], [2, arquivos.length], [4, tam], [4, pos], [2, 0]])];
  const r = new Uint8Array(tudo.reduce((s, b) => s + b.length, 0)); let p = 0; for (const b of tudo) { r.set(b, p); p += b.length; } return r;
}
