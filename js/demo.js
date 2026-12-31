// Dados de exemplo para conhecer o app sem conta. Os preços e as lojas aqui são inventados.
export function criar(hoje) {
  const dia = n => { const d = new Date(hoje + 'T12:00'); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv-SE'); };
  const L = [
    ['Sofá retrátil de 3 lugares', 'sala', 'moveis', 2390, 2650, 2500], ['TV 55 polegadas', 'sala', 'eletronicos', 2549, 2549, null], ['Rack para TV', 'sala', 'moveis', 489, null, null, 520],
    ['Tapete 2 x 2,5 m', 'sala', 'decoracao', 319, 299, null], ['Geladeira inox frost free', 'cozinha', 'eletro', 3799, 4199, 4000], ['Cooktop de indução', 'cozinha', 'eletro', 899, 899, null, 870],
    ['Micro-ondas 32 litros', 'cozinha', 'eletro', 629, 659, null, 610], ['Jogo de panelas', 'cozinha', 'loucas', 349, 349, null], ['Cuba de apoio', 'banheiro', 'metais', 189, 210, null],
    ['Chuveiro eletrônico', 'banheiro', 'metais', 279, null, null, 265], ['Espelho com luz', 'banheiro', 'decoracao', 259, 259, null, 259], ['Cama box de casal', 'quarto', 'moveis', 1690, 1790, 1700],
    ['Guarda-roupa de 6 portas', 'quarto', 'moveis', null, null, 2200], ['Máquina de lavar 12 kg', 'lavanderia', 'eletro', 2199, 2199, null], ['Varal de teto', 'lavanderia', 'outros', 159, 159, null, 150], ['Mesa bistrô', 'varanda', 'moveis', 429, 459, null],
  ];
  const r = { itens: {}, ofertas: {}, historico: {}, fotos: {}, analises: {}, sugestoes: {}, avisos: {}, config: { geral: { plano: { data: dia(-100), guardado: 1500, margem: 10 } }, robo: { ultima: dia(2) + 'T09:12:00Z', itens: 11 } } };
  const lojas = ['Loja Exemplo', 'Casa Modelo', 'Mercado Fictício'];
  L.forEach(([nome, comodo, tipo, preco, antes, alvo, pago], k) => {
    const id = 'd' + k, of = preco && [0, 1, 2, 3].map(n => ({ fonte: 'demo', id: id + n, titulo: `${nome}, modelo de exemplo ${n + 1}`, preco: Math.round(preco * (1 + n * .07)), loja: lojas[(k + n) % 3], link: 'https://example.com/', em: dia(2), frete: n === 1 ? 'gratis' : null }));
    r.itens[id] = { nome, comodo, tipo, termo: nome, qtd: 1, prioridade: [4, 9, 11].includes(k) ? 1 : [1, 2, 3, 10, 15].includes(k) ? 3 : 2, status: nome === 'Varal de teto' ? 'tenho' : pago ? 'comprado' : 'falta', alvo, obs: '', criado: 1, ...(pago && nome !== 'Varal de teto' ? { pago, compradoEm: dia(5 + k) } : {}), ...(preco ? { melhor: { preco, loja: of[0].loja, em: dia(2), link: of[0].link, titulo: of[0].titulo, fonte: 'demo' }, anterior: antes, precoEm: dia(2) } : {}) };
    if (preco) {
      r.ofertas[id] = { lista: of, em: dia(2), erros: {} };
      const p = {}; for (let s = 9; s >= 0; s--) p[dia(2 + s * 7)] = { p: s ? Math.round((antes || preco) * (1 + Math.sin(s * 1.7 + k) * .06 + (s > 5 ? .05 : 0))) : preco, l: lojas[(k + s) % 3] };
      if (antes) p[dia(9)] = { p: antes, l: lojas[k % 3] };
      r.historico[id] = { pontos: p };
      if (antes && preco < antes * .95 && !pago) r.avisos['a' + k] = { item: id, nome, de: antes, para: preco, loja: of[0].loja, link: of[0].link, em: dia(2), alvo: !!alvo && preco <= alvo && antes > alvo };
    }
  });
  const foto = banheiro();
  r.fotos.f1 = { img: foto }; r.analises.f1 = { em: dia(1) + 'T10:00:00Z', comodo: 'banheiro', mini: foto };
  [['Espelho redondo', 'Espelho redondo com moldura fina preta', [90, 330, 440, 610], 199], ['Gabinete suspenso', 'Gabinete de madeira clara com duas gavetas', [560, 220, 830, 720], 689], ['Torneira alta preta', 'Torneira de bica alta, preta fosca', [430, 440, 560, 520], 149], ['Pendente de vidro', 'Luminária pendente com globo de vidro', [0, 720, 330, 850], 129]]
    .forEach(([nome, descricao, caixa, p], k) => { r.sugestoes['f1-' + k] = { analise: 'f1', ordem: k + 1, nome, termo: nome, descricao, caixa, qtd: 1, comodo: 'banheiro', tipo: k === 1 ? 'moveis' : k === 3 ? 'iluminacao' : 'metais', mini: null, buscado: dia(1), ofertas: [0, 1, 2].map(n => ({ fonte: 'demo', id: 's' + k + n, titulo: `${nome}, modelo de exemplo ${n + 1}`, preco: p + n * 30, loja: lojas[n], link: 'https://example.com/' })) }; });
  return r;
}
function banheiro() {
  const c = document.createElement('canvas'); c.width = 900; c.height = 700; const g = c.getContext('2d'), f = (cor, x, y, w, h) => { g.fillStyle = cor; g.fillRect(x, y, w, h); };
  f('#dfe9e6', 0, 0, 900, 700); g.strokeStyle = '#c6d5d1'; g.lineWidth = 3; for (let y = 0; y < 640; y += 80) for (let x = (y / 80 % 2) * -70; x < 900; x += 140) g.strokeRect(x, y, 140, 80);
  f('#8fa6a3', 0, 640, 900, 60); g.fillStyle = '#f7fbfb'; g.strokeStyle = '#1d2c2f'; g.lineWidth = 7; g.beginPath(); g.arc(423, 185, 118, 0, 7); g.fill(); g.stroke();
  f('#c99e6c', 205, 400, 440, 175); g.strokeStyle = '#a57f51'; g.lineWidth = 4; g.strokeRect(205, 400, 220, 175); g.strokeRect(425, 400, 220, 175); f('#ffffff', 195, 385, 460, 20);
  f('#1d2c2f', 425, 310, 14, 80); f('#1d2c2f', 400, 310, 40, 12); f('#1d2c2f', 704, 0, 5, 130); g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(706, 175, 48, 0, 7); g.fill();
  return c.toDataURL('image/jpeg', .85);
}
