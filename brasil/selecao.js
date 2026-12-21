/* IntegraGeo · Selecionar processos por ponto, linha, polígono ou círculo e ver tabela com filtro, gráficos e CSV.
   A seleção vira uma área de busca (como enviar um KML) e a lista e o mapa passam a mostrar só o que ela toca. */
(function () {
  'use strict';
  if (typeof map === 'undefined') return;
  const bar = document.querySelector('.maptools'), stage = document.querySelector('.mapstage');
  if (!bar || !stage) return;
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const b = document.createElement('button'); b.className = 'maptool'; b.id = 'selTool'; b.type = 'button'; b.setAttribute('aria-pressed', 'false');
  b.title = 'Selecionar processos por ponto, linha, polígono ou círculo';
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l6 16 2.5-6.5L19 11z"/><path d="M14 14l6 6"/></svg><span>Selecionar</span>';
  bar.appendChild(b);
  const p = document.createElement('section'); p.className = 'floatpanel measure'; p.id = 'selPanel'; p.hidden = true; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Selecionar processos');
  p.innerHTML = '<div class="floathead"><b>Selecionar processos</b><button class="iconbtn" data-fechar aria-label="Fechar">×</button></div><div class="floatbody">' +
    '<div class="selmodos" role="group" aria-label="Forma da seleção">' +
    [['ponto', 'Ponto'], ['linha', 'Linha'], ['poligono', 'Polígono'], ['circulo', 'Círculo']].map(([k, t]) => '<button type="button" class="button" data-m="' + k + '">' + t + '</button>').join('') + '</div>' +
    '<label class="small" id="selBufW">Faixa de cada lado da linha <input type="number" id="selBuf" value="1" min="0.05" step="0.5" style="width:70px"> km</label>' +
    '<p class="small mut" id="selDica">Escolha a forma. Ponto: um clique. Linha e polígono: clique nos vértices e dê duplo clique para terminar. Círculo: clique no centro e depois na borda. Esc cancela.</p>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap"><button type="button" class="button" id="selLimpar">Limpar seleção</button><button type="button" class="button primary" id="selTabela">Tabela e gráficos</button></div></div>';
  stage.appendChild(p);
  let modo = null, pts = [], tmp = L.layerGroup().addTo(map), guia = null;
  const fim = () => { modo = null; pts = []; tmp.clearLayers(); guia = null; map.getContainer().style.cursor = ''; map.doubleClickZoom.enable(); p.querySelectorAll('[data-m]').forEach(x => x.classList.remove('primary')); };
  const abrir = on => { p.hidden = !on; b.setAttribute('aria-pressed', String(on)); if (!on) fim(); };
  b.onclick = () => abrir(p.hidden);
  bar.addEventListener('click', e => { const t = e.target.closest('button'); if (t && t !== b && !p.hidden) abrir(false); }); p.querySelector('[data-fechar]').onclick = () => abrir(false);
  p.querySelectorAll('[data-m]').forEach(x => x.onclick = () => { fim(); modo = x.dataset.m; x.classList.add('primary'); map.getContainer().style.cursor = 'crosshair'; map.doubleClickZoom.disable();
    p.querySelector('#selDica').textContent = { ponto: 'Clique no mapa sobre o ponto.', linha: 'Clique nos vértices da linha; duplo clique termina.', poligono: 'Clique nos vértices; duplo clique fecha o polígono.', circulo: 'Clique no centro e depois na borda do círculo.' }[modo]; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modo) fim(); });
  // geometria auxiliar em graus, com correção de longitude pela latitude
  const kmLat = 110.574, kmLon = lat => 111.32 * Math.cos(lat * Math.PI / 180);
  const circulo = (c, rKm, n = 64) => { const ring = []; for (let i = 0; i <= n; i++) { const a = 2 * Math.PI * i / n; ring.push([c.lng + rKm * Math.cos(a) / kmLon(c.lat), c.lat + rKm * Math.sin(a) / kmLat]); } return { type: 'Polygon', coordinates: [ring] }; };
  const faixa = (a, c, w) => { const dx = (c.lng - a.lng) * kmLon(a.lat), dy = (c.lat - a.lat) * kmLat, L_ = Math.hypot(dx, dy) || 1, nx = -dy / L_ * w, ny = dx / L_ * w;
    const o = (p_, s) => [p_.lng + s * nx / kmLon(p_.lat), p_.lat + s * ny / kmLat]; const r = [o(a, 1), o(c, 1), o(c, -1), o(a, -1)]; r.push(r[0]); return { type: 'Polygon', coordinates: [r] }; };
  const fs = g => ({ type: 'Feature', properties: {}, geometry: g });
  async function aplica(feats, label) { fim(); const n = await window.IntegraUsaArea(feats, label); window.igToast?.(n + (n === 1 ? ' processo na seleção.' : ' processos na seleção.') + ' Abra “Tabela e gráficos” para ver e exportar.'); }
  map.on('click', e => {
    if (!modo) return; L.DomEvent.stop(e);
    if (modo === 'ponto') return aplica([fs(circulo(e.latlng, .05, 16))], 'Seleção por ponto');
    if (modo === 'circulo') {
      if (!pts.length) { pts = [e.latlng]; guia = L.circle(e.latlng, { radius: 1, color: '#e07b2e', dashArray: '6 5', fillOpacity: .06, interactive: false }).addTo(tmp);
        map.on('mousemove', mv); return; }
      map.off('mousemove', mv); const r = map.distance(pts[0], e.latlng) / 1000; return aplica([fs(circulo(pts[0], r))], 'Círculo de ' + r.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' km de raio');
    }
    pts.push(e.latlng); tmp.clearLayers();
    (modo === 'linha' ? L.polyline(pts, { color: '#e07b2e', dashArray: '6 5', interactive: false }) : L.polygon(pts, { color: '#e07b2e', dashArray: '6 5', fillOpacity: .06, interactive: false })).addTo(tmp);
  });
  function mv(e) { if (guia && pts[0]) guia.setRadius(map.distance(pts[0], e.latlng)); }
  map.on('dblclick', e => {
    if (modo !== 'linha' && modo !== 'poligono') return; L.DomEvent.stop(e);
    if (modo === 'poligono') { if (pts.length < 3) return; const r = pts.map(q => [q.lng, q.lat]); r.push(r[0]); return aplica([fs({ type: 'Polygon', coordinates: [r] })], 'Seleção por polígono'); }
    if (pts.length < 2) return; const w = Math.max(.05, +document.getElementById('selBuf').value || 1), g = [];
    for (let i = 1; i < pts.length; i++) g.push(fs(faixa(pts[i - 1], pts[i], w)));
    pts.forEach(q => g.push(fs(circulo(q, w, 24))));
    aplica(g, 'Faixa de ' + w.toLocaleString('pt-BR') + ' km ao longo da linha');
  });
  document.getElementById('selLimpar').onclick = () => { fim(); const c = document.getElementById('areaClear'); if (c) c.click(); };
  document.getElementById('selTabela').onclick = () => tabela();

  /* tabela de atributos com filtro, ordenação, gráficos e CSV */
  function tabela() {
    const lista = (typeof filtered !== 'undefined' ? filtered : []).map(f => f.properties);
    if (!lista.length) { window.igToast?.('Escolha um estado e faça uma seleção ou um filtro primeiro.'); return; }
    const cols = [['p', 'Processo'], ['fase', 'Fase'], ['subs', 'Substância'], ['uso', 'Uso'], ['tit', 'Titular'], ['mun', 'Município'], ['ano', 'Ano'], ['area', 'Área (ha)']];
    const dlg = document.createElement('dialog'); dlg.className = 'tabdlg';
    dlg.innerHTML = '<div class="tabhead"><b>Tabela de atributos · <span id="tabN"></span></b><button class="iconbtn" data-x aria-label="Fechar">×</button></div>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><input class="input" id="tabQ" placeholder="Filtrar: texto, ou expressão como  area > 500  ·  ano >= 2020  ·  fase = concessão" style="flex:1;min-width:240px"><button class="button" id="tabCsv">Baixar CSV</button></div>' +
      '<div class="tabgraf"><div id="tabG1"></div><div id="tabG2"></div></div><div class="tablewrap" style="max-height:46vh;overflow:auto"><table class="reltab"><thead><tr>' + cols.map(([k, t]) => '<th data-k="' + k + '" style="cursor:pointer">' + t + '</th>').join('') + '</tr></thead><tbody id="tabB"></tbody></table></div>' +
      '<p class="mut small">Clique no cabeçalho para ordenar. Expressões aceitam os campos ' + cols.map(c => c[0]).join(', ') + ' com =, !=, >, <, >=, <= e “e”/“ou”. Até 2.000 linhas na tela; o CSV traz todas.</p>';
    document.body.append(dlg); dlg.showModal(); dlg.querySelector('[data-x]').onclick = () => dlg.close(); dlg.onclose = () => dlg.remove();
    let ordem = ['p', 1], vis = lista;
    const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const filtra = q => {
      q = q.trim(); if (!q) return lista;
      const partes = q.split(/\s+(ou|or)\s+/i).filter(x => !/^(ou|or)$/i.test(x)).map(g => g.split(/\s+(e|and)\s+/i).filter(x => !/^(e|and)$/i.test(x)));
      const cond = c => { const m = c.match(/^(\w+)\s*(>=|<=|!=|=|>|<)\s*(.+)$/); if (!m || !cols.some(x => x[0] === m[1])) return r => cols.some(([k]) => norm(r[k]).includes(norm(c)));
        const [, k, op, v0] = m, v = v0.replace(/^["']|["']$/g, ''), num = parseFloat(v.replace(',', '.'));
        return r => { const x = r[k]; if (['>', '<', '>=', '<='].includes(op)) { const n = +x; return op === '>' ? n > num : op === '<' ? n < num : op === '>=' ? n >= num : n <= num; }
          const ok = typeof x === 'number' ? x === num : norm(x).includes(norm(v)); return op === '!=' ? !ok : ok; }; };
      const fns = partes.map(g => g.map(cond)); return lista.filter(r => fns.some(g => g.every(f => f(r))));
    };
    const barras = (el, titulo, mapa) => { const it = [...mapa].sort((a, b) => b[1] - a[1]).slice(0, 8), mx = it[0]?.[1] || 1;
      el.innerHTML = '<b class="small">' + titulo + '</b>' + it.map(([k, v]) => '<div class="tbar"><span title="' + E(k) + '">' + E(k || '—') + '</span><i style="width:' + (v / mx * 100) + '%"></i><em>' + v.toLocaleString('pt-BR') + '</em></div>').join(''); };
    const conta = (a, k) => { const m = new Map(); a.forEach(r => m.set(r[k], (m.get(r[k]) || 0) + 1)); return m; };
    const desenha = () => {
      const [k, s] = ordem; vis = filtra(dlg.querySelector('#tabQ').value).slice().sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * s);
      dlg.querySelector('#tabN').textContent = vis.length.toLocaleString('pt-BR') + ' de ' + lista.length.toLocaleString('pt-BR') + ' processos';
      dlg.querySelector('#tabB').innerHTML = vis.slice(0, 2000).map(r => '<tr>' + cols.map(([c]) => '<td>' + (c === 'p' ? '<a href="processo.html?n=' + encodeURIComponent(r.p) + '" target="_blank">' + E(r.p) + '</a>' : E(c === 'area' && r.area != null ? (+r.area).toLocaleString('pt-BR') : Array.isArray(r[c]) ? r[c].join(', ') : r[c])) + '</td>').join('') + '</tr>').join('');
      barras(dlg.querySelector('#tabG1'), 'Por fase', conta(vis, 'fase')); barras(dlg.querySelector('#tabG2'), 'Por substância', conta(vis, 'subs'));
    };
    dlg.querySelector('#tabQ').oninput = () => { clearTimeout(dlg._t); dlg._t = setTimeout(desenha, 200); };
    dlg.querySelectorAll('th').forEach(th => th.onclick = () => { ordem = [th.dataset.k, ordem[0] === th.dataset.k ? -ordem[1] : 1]; desenha(); });
    dlg.querySelector('#tabCsv').onclick = () => {
      const q = v => '"' + String(Array.isArray(v) ? v.join(', ') : v ?? '').replace(/"/g, '""') + '"';
      const csv = '\ufeff' + cols.map(c => q(c[1])).join(';') + '\n' + vis.map(r => cols.map(([c]) => q(c === 'area' && r.area != null ? String(r.area).replace('.', ',') : r[c])).join(';')).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'processos-selecionados.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    desenha();
  }
  window.IntegraTabela = tabela;
})();
