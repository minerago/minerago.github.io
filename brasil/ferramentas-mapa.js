/* IntegraGeo Brasil · ferramentas extras do mapa: coordenadas (ir para e converter),
   desenhar e anotar (com exportação) e imprimir o mapa. */
(function () {
  'use strict';
  if (typeof map === 'undefined') return;
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bar = document.querySelector('.maptools'), stage = document.querySelector('.mapstage');
  if (!bar || !stage) return;
  const T = s => (window.IG_T ? window.IG_T(s) : s);

  /* ---------- conversões ---------- */
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), k0 = .9996;
  function utmParaGeo(zona, hemS, E_, N_) {
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2)), ep2 = e2 / (1 - e2);
    const x = E_ - 500000, y = hemS ? N_ - 10000000 : N_, lon0 = ((zona - 1) * 6 - 180 + 3) * Math.PI / 180;
    const M = y / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
    const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), T1 = Math.tan(p1) ** 2, C1 = ep2 * Math.cos(p1) ** 2, R1 = a * (1 - e2) / Math.pow(1 - e2 * Math.sin(p1) ** 2, 1.5), D = x / (N1 * k0);
    const lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
    const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(p1);
    return [lat * 180 / Math.PI, lon * 180 / Math.PI];
  }
  function geoParaUtm(lat, lon) {
    const zona = Math.floor((lon + 180) / 6) + 1, lon0 = ((zona - 1) * 6 - 180 + 3) * Math.PI / 180, ep2 = e2 / (1 - e2);
    const fi = lat * Math.PI / 180, la = lon * Math.PI / 180, N = a / Math.sqrt(1 - e2 * Math.sin(fi) ** 2), T_ = Math.tan(fi) ** 2, C = ep2 * Math.cos(fi) ** 2, A = Math.cos(fi) * (la - lon0);
    const M = a * ((1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256) * fi - (3 * e2 / 8 + 3 * e2 * e2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * fi) + (15 * e2 * e2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * fi) - (35 * e2 ** 3 / 3072) * Math.sin(6 * fi));
    const x = k0 * N * (A + (1 - T_ + C) * A ** 3 / 6 + (5 - 18 * T_ + T_ * T_ + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
    let y = k0 * (M + N * Math.tan(fi) * (A * A / 2 + (5 - T_ + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T_ + T_ * T_ + 600 * C - 330 * ep2) * A ** 6 / 720));
    if (lat < 0) y += 10000000;
    return { zona, hem: lat < 0 ? 'S' : 'N', E: x, N: y };
  }
  const gms = (v, pos, neg) => { const s = v < 0 ? neg : pos; v = Math.abs(v); const g = Math.floor(v), m = Math.floor((v - g) * 60), sec = ((v - g) * 60 - m) * 60; return g + '°' + String(m).padStart(2, '0') + "'" + sec.toFixed(2).padStart(5, '0') + '" ' + s; };
  function ler(txt) {
    const t = txt.trim().replace(/,(?=\d{3}\b)/g, '').toUpperCase();
    let m = t.match(/^(\d{1,2})\s*([C-X])?\s+(\d{5,7}(?:[.,]\d+)?)\s*(?:M?E)?\s+(\d{6,8}(?:[.,]\d+)?)\s*(?:M?N)?$/); // UTM: 22K 680000 8170000
    if (m) { const z = +m[1], hemS = m[2] ? m[2] < 'N' : true; return utmParaGeo(z, hemS, +m[3].replace(',', '.'), +m[4].replace(',', '.')); }
    const dms = [...t.matchAll(/(-?\d+(?:[.,]\d+)?)\s*[°º D]\s*(?:(\d+(?:[.,]\d+)?)\s*['′M]\s*)?(?:(\d+(?:[.,]\d+)?)\s*(?:["″]|''|S(?=EG)))?\s*([NSEWOL])?/g)].filter(x => x[0].trim());
    if (dms.length === 2 && /[°º]/.test(t)) {
      const v = dms.map(x => { let d = Math.abs(+x[1].replace(',', '.')) + (+(x[2] || '0').replace(',', '.')) / 60 + (+(x[3] || '0').replace(',', '.')) / 3600; if (x[1].startsWith('-') || /[SWO]/.test(x[4] || '')) d = -d; return [d, x[4] || '']; });
      let lat = v[0][0], lon = v[1][0]; if (/[EWOL]/.test(v[0][1]) || /[NS]/.test(v[1][1])) [lat, lon] = [lon, lat];
      return [lat, lon];
    }
    m = t.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/) || t.replace(/,/g, '.').match(/^(-?\d+(?:\.\d+)?)\s*[;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (m) { let la = +m[1], lo = +m[2]; if (Math.abs(la) > 90 || (la < -34 && lo > -35)) [la, lo] = [lo, la]; return [la, lo]; }
    return null;
  }
  function textoCoord(ll) {
    const u = geoParaUtm(ll.lat, ll.lng);
    return { dd: ll.lat.toFixed(6) + ', ' + ll.lng.toFixed(6), dms: gms(ll.lat, 'N', 'S') + '  ' + gms(ll.lng, 'L', 'O'), utm: 'UTM zona ' + u.zona + (u.hem === 'S' ? ' sul' : ' norte') + '  E ' + Math.round(u.E).toLocaleString('pt-BR') + '  N ' + Math.round(u.N).toLocaleString('pt-BR') };
  }

  /* ---------- botões e painéis ---------- */
  const ICO = {
    coord: '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5"/>',
    des: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
    imp: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>'
  };
  function botao(id, ico, txt, titulo) {
    const b = document.createElement('button'); b.className = 'maptool'; b.id = id; b.type = 'button'; b.title = titulo; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICO[ico] + '</svg><span>' + txt + '</span>'; bar.appendChild(b); return b;
  }
  function painel(id, titulo, html) {
    const p = document.createElement('section'); p.className = 'floatpanel measure'; p.id = id; p.hidden = true; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', titulo);
    p.innerHTML = '<div class="floathead"><b>' + titulo + '</b><button class="iconbtn" data-fechar aria-label="Fechar">×</button></div><div class="floatbody">' + html + '</div>';
    stage.appendChild(p); return p;
  }
  const painéis = [];
  function alterna(btn, p, on, aoAbrir, aoFechar) {
    on = on ?? p.hidden;
    if (on) painéis.forEach(([b2, p2, f2]) => { if (p2 !== p && !p2.hidden) { p2.hidden = true; b2.setAttribute('aria-pressed', 'false'); f2 && f2(); } });
    p.hidden = !on; btn.setAttribute('aria-pressed', String(on)); on ? aoAbrir && aoAbrir() : aoFechar && aoFechar();
  }

  /* Coordenadas */
  const bC = botao('coordToggle', 'coord', 'Coordenadas', 'Ir para uma coordenada e converter entre graus, GMS e UTM');
  const pC = painel('coordPanel', 'Coordenadas', '<p class="small mut">Ponteiro do mapa (SIRGAS 2000):</p><div id="coordAqui" class="small" style="font-variant-numeric:tabular-nums;min-height:52px">Passe o mouse ou toque no mapa.</div>' +
    '<label class="small" for="coordIr"><b>Ir para</b></label><input id="coordIr" class="input" style="width:100%" placeholder="-16.4559, -49.9586 · 16°27\'S 49°57\'O · 22K 680000 8170000">' +
    '<div class="row" style="margin-top:6px"><button class="button primary" type="button" id="coordBtn">Ir</button><button class="button" type="button" id="coordCopiar">Copiar ponto</button></div><p class="small mut" id="coordMsg" role="status"></p>' +
    '<p class="small mut">Aceita graus decimais, graus-minutos-segundos e UTM (zona, leste e norte).</p><p class="small"><a href="coordenadas.html" target="_blank" rel="noopener">Conversor completo: SAD 69, Córrego Alegre e listas de vértices ↗</a></p>');
  let marca = null, ultimo = null;
  const mostra = ll => { const t = textoCoord(ll); document.getElementById('coordAqui').innerHTML = E(t.dd) + '<br>' + E(t.dms) + '<br>' + E(t.utm); };
  const mover = e => { if (!pC.hidden) mostra(e.latlng); };
  map.on('mousemove', mover);
  map.on('click', e => { if (!pC.hidden) { ultimo = e.latlng; mostra(e.latlng); if (marca) marca.setLatLng(e.latlng); else marca = L.marker(e.latlng).addTo(map); } });
  function ir() {
    const v = ler(document.getElementById('coordIr').value), msg = document.getElementById('coordMsg');
    if (!v || Math.abs(v[0]) > 90 || Math.abs(v[1]) > 180) { msg.textContent = T('Não entendi a coordenada. Veja os exemplos abaixo.'); return; }
    const ll = L.latLng(v[0], v[1]); ultimo = ll; if (marca) marca.setLatLng(ll); else marca = L.marker(ll).addTo(map);
    map.setView(ll, Math.max(map.getZoom(), 13)); mostra(ll); msg.textContent = '';
    marca.bindPopup('<b>' + E(textoCoord(ll).dd) + '</b><br><button class="button" type="button" id="coordPerfil">' + T('Perfil deste ponto') + '</button>').openPopup();
    setTimeout(() => { const b = document.getElementById('coordPerfil'); if (b) b.onclick = () => { map.closePopup(); const pt = document.getElementById('pontoToggle'); if (pt && pt.getAttribute('aria-pressed') !== 'true') pt.click(); setTimeout(() => map.fire('click', { latlng: ll, containerPoint: map.latLngToContainerPoint(ll), layerPoint: map.latLngToLayerPoint(ll) }), 50); }; }, 50);
  }
  document.getElementById('coordBtn').onclick = ir;
  document.getElementById('coordIr').onkeydown = e => { if (e.key === 'Enter') ir(); };
  document.getElementById('coordCopiar').onclick = () => { const ll = ultimo || map.getCenter(), t = textoCoord(ll); navigator.clipboard?.writeText(t.dd + '\n' + t.dms + '\n' + t.utm); document.getElementById('coordMsg').textContent = T('Copiado.'); };
  const fechaC = () => { if (marca) { map.removeLayer(marca); marca = null; } };
  bC.onclick = () => alterna(bC, pC, null, () => mostra(map.getCenter()), fechaC);
  pC.querySelector('[data-fechar]').onclick = () => alterna(bC, pC, false, null, fechaC);
  painéis.push([bC, pC, fechaC]);

  /* Desenhar e anotar */
  const CH = 'integrageo:desenhos';
  const grupo = L.featureGroup().addTo(map);
  let modo = null, pontos = [], temp = null;
  const bD = botao('desenhoToggle', 'des', 'Desenhar', 'Desenhar pontos, linhas e áreas com anotações e exportar');
  const pD = painel('desenhoPanel', 'Desenhar e anotar', '<div class="row"><button class="button" type="button" data-m="ponto">Ponto</button><button class="button" type="button" data-m="linha">Linha</button><button class="button" type="button" data-m="area">Área</button></div>' +
    '<p class="small mut" id="desMsg" role="status">Escolha o tipo e clique no mapa. Linha e área: clique nos vértices e dê duplo clique (ou toque em Concluir) para terminar.</p><button class="button" type="button" id="desFim" hidden>Concluir</button>' +
    '<div id="desLista" class="small"></div><div class="row" style="margin-top:8px"><button class="button" type="button" id="desGeo">Baixar GeoJSON</button><button class="button" type="button" id="desKml">Baixar KML</button><button class="button" type="button" id="desLimpa">Apagar tudo</button></div>' +
    '<p class="small mut">Os desenhos ficam salvos só neste navegador.</p>');
  const estilo = { color: '#d14d1f', weight: 2.5, fillOpacity: .15 };
  function salvar() { try { localStorage.setItem(CH, JSON.stringify(grupo.toGeoJSON())); } catch (e) { } lista(); }
  function medida(l) {
    if (l instanceof L.Polygon) { const ll = l.getLatLngs()[0]; let s = 0; for (let i = 0; i < ll.length; i++) { const p1 = ll[i], p2 = ll[(i + 1) % ll.length]; s += (p2.lng - p1.lng) * Math.PI / 180 * (2 + Math.sin(p1.lat * Math.PI / 180) + Math.sin(p2.lat * Math.PI / 180)); } const ha = Math.abs(s * 6378137 * 6378137 / 2) / 1e4; return ha.toLocaleString('pt-BR', { maximumFractionDigits: ha < 10 ? 2 : 0 }) + ' ha'; }
    if (l instanceof L.Polyline) { const ll = l.getLatLngs(); let d = 0; for (let i = 1; i < ll.length; i++)d += ll[i - 1].distanceTo(ll[i]); return (d / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' km'; }
    return textoCoord(l.getLatLng()).dd;
  }
  function addLayer(l, nota) {
    l.feature = l.feature || { type: 'Feature', properties: {} }; l.feature.properties.nota = nota || l.feature.properties.nota || '';
    const pop = () => '<b>' + E(l.feature.properties.nota || T('Sem nota')) + '</b><br><small>' + E(medida(l)) + '</small>';
    l.bindPopup(pop); grupo.addLayer(l);
  }
  function lista() {
    const box = document.getElementById('desLista'); const ls = grupo.getLayers();
    box.innerHTML = ls.length ? '<ol style="padding-left:18px">' + ls.map((l, i) => '<li><input class="input" data-i="' + i + '" value="' + E(l.feature.properties.nota || '') + '" placeholder="' + E(T('Nota')) + '" style="width:72%"> <small>' + E(medida(l)) + '</small> <button class="iconbtn" data-del="' + i + '" aria-label="Apagar">×</button></li>').join('') + '</ol>' : '';
    box.querySelectorAll('input[data-i]').forEach(inp => inp.onchange = () => { ls[+inp.dataset.i].feature.properties.nota = inp.value; salvar(); });
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { grupo.removeLayer(ls[+b.dataset.del]); salvar(); });
  }
  try { const gj = JSON.parse(localStorage.getItem(CH) || 'null'); if (gj) L.geoJSON(gj, { style: estilo, pointToLayer: (f, ll) => L.marker(ll) }).eachLayer(l => addLayer(l)); } catch (e) { }
  function para() { modo = null; pontos = []; if (temp) { map.removeLayer(temp); temp = null; } document.getElementById('desFim').hidden = true; map.doubleClickZoom.enable(); map.getContainer().style.cursor = ''; }
  function concluir() {
    if (modo === 'linha' && pontos.length >= 2) addLayer(L.polyline(pontos, estilo));
    if (modo === 'area' && pontos.length >= 3) addLayer(L.polygon(pontos, estilo));
    para(); salvar(); document.getElementById('desMsg').textContent = T('Pronto. Escreva uma nota na lista, se quiser.');
  }
  pD.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { para(); modo = b.dataset.m; map.doubleClickZoom.disable(); map.getContainer().style.cursor = 'crosshair'; document.getElementById('desFim').hidden = modo === 'ponto'; document.getElementById('desMsg').textContent = modo === 'ponto' ? T('Clique no mapa para marcar o ponto.') : T('Clique nos vértices; duplo clique ou Concluir termina.'); });
  map.on('click', e => {
    if (!modo || pD.hidden) return;
    if (modo === 'ponto') { addLayer(L.marker(e.latlng)); para(); salvar(); return; }
    pontos.push(e.latlng);
    if (temp) map.removeLayer(temp);
    temp = (modo === 'area' && pontos.length > 2 ? L.polygon(pontos, { ...estilo, dashArray: '4 4' }) : L.polyline(pontos, { ...estilo, dashArray: '4 4' })).addTo(map);
  });
  map.on('dblclick', () => { if (modo && !pD.hidden) concluir(); });
  document.getElementById('desFim').onclick = concluir;
  const baixar = (nome, txt, tipo) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: tipo })); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  document.getElementById('desGeo').onclick = () => baixar('desenhos-integrageo.geojson', JSON.stringify(grupo.toGeoJSON(), null, 1), 'application/geo+json');
  document.getElementById('desKml').onclick = () => {
    const c = cs => cs.map(p => p[0] + ',' + p[1] + ',0').join(' ');
    const pm = grupo.toGeoJSON().features.map(f => { const g = f.geometry, n = '<name>' + E(f.properties.nota || '') + '</name>'; return '<Placemark>' + n + (g.type === 'Point' ? '<Point><coordinates>' + c([g.coordinates]) + '</coordinates></Point>' : g.type === 'LineString' ? '<LineString><coordinates>' + c(g.coordinates) + '</coordinates></LineString>' : '<Polygon><outerBoundaryIs><LinearRing><coordinates>' + c(g.coordinates[0]) + '</coordinates></LinearRing></outerBoundaryIs></Polygon>') + '</Placemark>'; }).join('');
    baixar('desenhos-integrageo.kml', '<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>' + pm + '</Document></kml>', 'application/vnd.google-earth.kml+xml');
  };
  document.getElementById('desLimpa').onclick = () => { if (confirm(T('Apagar todos os desenhos deste navegador?'))) { grupo.clearLayers(); salvar(); } };
  bD.onclick = () => alterna(bD, pD, null, lista, para);
  pD.querySelector('[data-fechar]').onclick = () => alterna(bD, pD, false, null, para);
  painéis.push([bD, pD, para]);

  /* Imprimir o mapa */
  const bI = botao('imprimirMapa', 'imp', 'Imprimir', 'Imprimir ou salvar o mapa em PDF, com título, escala e data');
  const pI = painel('imprimirPanel', 'Imprimir o mapa', '<label class="small" for="impTitulo"><b>Título</b></label><input id="impTitulo" class="input" style="width:100%" placeholder="Ex.: Processos de ouro em Itaituba (PA)">' +
    '<label class="small" for="impObs"><b>Observação</b> (opcional)</label><textarea id="impObs" class="input" rows="2" style="width:100%"></textarea>' +
    '<label class="small"><input type="checkbox" id="impPaisagem" checked> Folha deitada (paisagem)</label><div class="row" style="margin-top:8px"><button class="button primary" type="button" id="impBtn">Imprimir ou salvar PDF</button></div>' +
    '<p class="small mut">O mapa sai como está na tela, com as camadas ligadas, legenda das fases, escala, norte, data e fontes.</p>');
  let escala = null;
  document.getElementById('impBtn').onclick = () => {
    const tit = document.getElementById('impTitulo').value.trim() || 'IntegraGeo Brasil · mapa', obs = document.getElementById('impObs').value.trim();
    const cab = document.createElement('div'); cab.id = 'impCab';
    const c = map.getCenter(), t = textoCoord(c);
    cab.innerHTML = '<div class="impt"><b>' + E(tit) + '</b>' + (obs ? '<span>' + E(obs) + '</span>' : '') + '</div><div class="impm">IntegraGeo Brasil · ' + new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + ' · centro ' + E(t.dd) + ' · ' + E(document.getElementById('baseStatus')?.textContent || '') + '</div>';
    stage.prepend(cab);
    const rod = document.createElement('div'); rod.id = 'impRod'; rod.innerHTML = 'Fontes: ANM (SIGMINE), IBGE, SGB e camadas oficiais citadas na legenda. Processo minerário não é necessariamente mina em operação. ↑ Norte';
    stage.appendChild(rod);
    if (!escala) escala = L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map);
    const st = document.createElement('style'); st.id = 'impSt';
    st.textContent = '@page{size:' + (document.getElementById('impPaisagem').checked ? 'A4 landscape' : 'A4 portrait') + ';margin:8mm}@media print{body *{visibility:hidden!important}.mapstage,.mapstage *{visibility:visible!important}.mapstage{position:fixed!important;inset:0!important;width:100%!important;height:100%!important;display:flex;flex-direction:column;background:#fff}#map{flex:1;height:auto!important;min-height:0}.maptools,.floatpanel,.leaflet-control-zoom,#legendToggle{display:none!important}#impCab{display:flex!important;justify-content:space-between;align-items:flex-end;gap:12px;padding:0 0 6px;border-bottom:2px solid #12392a;margin-bottom:6px;font:12px Inter,Arial,sans-serif}#impCab .impt b{display:block;font-size:17px}#impCab .impm{text-align:right;color:#444;max-width:50%}#impRod{display:block!important;font:10px Inter,Arial,sans-serif;color:#444;padding-top:4px}}#impCab,#impRod{display:none}';
    document.head.appendChild(st);
    alterna(bI, pI, false);
    setTimeout(() => { map.invalidateSize(); window.print(); setTimeout(() => { cab.remove(); rod.remove(); st.remove(); map.invalidateSize(); }, 800); }, 300);
  };
  bI.onclick = () => alterna(bI, pI);
  pI.querySelector('[data-fechar]').onclick = () => alterna(bI, pI, false);
  painéis.push([bI, pI, null]);
  window.IntegraFerramentas = { ler, textoCoord, geoParaUtm, utmParaGeo };
})();
