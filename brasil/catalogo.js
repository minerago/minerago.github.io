/* IntegraGeo Brasil · catálogo completo de camadas (SGB/P3M e ANM) e "Adicionar dados".
   As camadas vêm direto dos servidores oficiais: WMS do SGB (opendata.sgb.gov.br) e ArcGIS da ANM.
   O índice é copiado todo mês pelo robô catalogo_camadas.py para brasil/camadas/catalogo.json. */
(function () {
  'use strict';
  if (typeof map === 'undefined') return;
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sem = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ativos = new Map(); // chave → {layer, item, opac}
  let cat = null;
  if (!map.getPane('catalogo')) { map.createPane('catalogo'); map.getPane('catalogo').style.zIndex = 390; }

  /* camada ArcGIS MapServer desenhada por blocos (export) */
  const ArcTiles = L.TileLayer.extend({
    initialize(url, layers, opt) { this._u = url.replace(/\/$/, ''); this._ls = layers; L.TileLayer.prototype.initialize.call(this, '', opt); },
    getTileUrl(c) {
      const t = this.options.tileSize, nw = map.options.crs.project(map.unproject([c.x * t, c.y * t], c.z)), se = map.options.crs.project(map.unproject([(c.x + 1) * t, (c.y + 1) * t], c.z));
      return this._u + '/export?' + new URLSearchParams({ bbox: [nw.x, se.y, se.x, nw.y].join(','), bboxSR: 3857, imageSR: 3857, size: t + ',' + t, format: 'png32', transparent: 'true', f: 'image', ...(this._ls ? { layers: 'show:' + this._ls } : {}) });
    }
  });

  /* mineração detectada por IA (Amazon Mining Watch), lida dos arquivos brasil/ia/UF.json.gz */
  const IA_UFS = ['AC', 'AM', 'AP', 'MA', 'MT', 'PA', 'RO', 'RR', 'TO'];
  async function gz(u) { const r = await fetch(u); if (!r.ok) return null; let b = new Uint8Array(await r.arrayBuffer()); if (b[0] === 31 && b[1] === 139) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); return JSON.parse(new TextDecoder().decode(b)); }
  const IaLayer = L.LayerGroup.extend({
    options: { opacity: .8 },
    initialize(modo) { L.LayerGroup.prototype.initialize.call(this); this._modo = modo; this._r = L.canvas({ pane: 'catalogo' }); },
    onAdd(m) {
      L.LayerGroup.prototype.onAdd.call(this, m);
      if (this._ok) return; this._ok = 1; const h = .00218, cor = this._modo === 'fora' ? '#ff3b6b' : '#c77dff';
      IA_UFS.forEach(uf => gz('/brasil/ia/' + uf + '.json.gz').then(D => {
        if (!D) return;
        D.det.filter(d => this._modo === 'fora' ? !d[5] : !!d[5]).forEach(d => {
          L.rectangle([[d[0] - h, d[1] - h], [d[0] + h, d[1] + h]], { renderer: this._r, color: cor, weight: 1, fillOpacity: .35 * this.options.opacity, opacity: this.options.opacity })
            .bindPopup('<b>Mineração detectada por IA</b><br>Desde ' + d[2] + ' · confiança ' + Math.round(d[3] * 100) + '%' + (d[4] === 'p' ? ' (provisória)' : '') +
              (d[5] ? '<br>Dentro do processo <a href="processo.html?n=' + encodeURIComponent(d[5]) + '#ppSat" target="_blank">' + E(d[5]) + '</a>' : d[6] ? '<br>Fora de processos; o mais próximo (até 1 km) é <a href="processo.html?n=' + encodeURIComponent(d[6]) + '" target="_blank">' + E(d[6]) + '</a>' : '<br><b>Fora de qualquer processo da ANM</b>') +
              '<br><span style="font-size:11px">Amazon Mining Watch (Earth Genome, CC BY 4.0) · pode haver falso positivo</span>').addTo(this);
        });
      }).catch(() => { }));
    },
    setOpacity(o) { this.options.opacity = o; this.eachLayer(l => l.setStyle({ opacity: o, fillOpacity: .35 * o })); return this; }
  });
  const IA_GRUPO = { c: 'Inteligência artificial', t: 'Mineração detectada por satélite (detector IntegraGeo e Amazon Mining Watch)', s: '', l: [
    ['Detector IntegraGeo (todo o Brasil): dentro, fora do limite e sem título', 'iap:todos', 'iap', 'iap'],
    ['Mineração detectada fora de processos da ANM', 'ia:fora', 'ia', 'ia'],
    ['Mineração detectada dentro de processos da ANM', 'ia:dentro', 'ia', 'ia']] };

  const MB_GRUPO = { c: 'Uso e cobertura da terra', t: 'MapBiomas (Coleção 10, 30 m)', s: '', l: [
    ...[2024, 2023, 2022, 2021, 2020, 2019].map(a => ['Uso e cobertura da terra ' + a, 'mb:' + a, 'mb', 'mb']),
    ['Só agricultura (soja, cana, milho e outras) 2024', 'mb:2024:agro', 'mb', 'mb'],
    ['Só pastagem 2024', 'mb:2024:pasto', 'mb', 'mb'],
    ['Só vegetação nativa 2024', 'mb:2024:nativa', 'mb', 'mb'],
    ['Só mineração 2024', 'mb:2024:min', 'mb', 'mb']] };
  // culturas separadas, como no mapa do MapBiomas (o MapBiomas não separa o milho: ele está em "outras lavouras temporárias")
  const CULT_GRUPO = { c: 'Culturas agrícolas', t: 'MapBiomas 2024 (30 m)', s: '', l: [
    ['Todas as culturas 2024', 'mb:2024:cult', 'mb', 'mb'], ['Soja 2024', 'mb:2024:soja', 'mb', 'mb'], ['Cana-de-açúcar 2024', 'mb:2024:cana', 'mb', 'mb'],
    ['Milho e outras lavouras temporárias 2024', 'mb:2024:temp', 'mb', 'mb'], ['Café 2024', 'mb:2024:cafe', 'mb', 'mb'], ['Algodão 2024', 'mb:2024:algodao', 'mb', 'mb'],
    ['Arroz 2024', 'mb:2024:arroz', 'mb', 'mb'], ['Citros 2024', 'mb:2024:citros', 'mb', 'mb'], ['Silvicultura (eucalipto, pinus) 2024', 'mb:2024:silvi', 'mb', 'mb']] };
  const SOC_GRUPO = { c: 'Socioeconomia', t: 'Municípios do estado escolhido (IBGE)', s: '', l: [['População dos municípios', 'soc:pop', 'soc', 'soc'], ['PIB per capita dos municípios', 'soc:pib', 'soc', 'soc']] };
  const CALOR_GRUPO = { c: 'Corrida mineral', t: 'Mapa de calor dos processos do estado (segue os filtros)', s: '', l: [['Pedidos de pesquisa recentes (últimos anos)', 'calor:pesquisa', 'calor', 'calor'], ['Todos os processos filtrados', 'calor:todos', 'calor', 'calor']] };
  const PASSIVO_GRUPO = { c: 'Passivos e recuperação', t: 'MapBiomas (Coleção 10) e ANM', s: '', l: [['Mineração antiga: o que é hoje (possíveis passivos)', 'antiga:todos', 'antiga', 'antiga']] };
  const PAM_GRUPO = { c: 'Produção agrícola por município', t: 'IBGE, Produção Agrícola Municipal (último ano)', s: '', l: [['Soja (toneladas)', 'soc:soja', 'soc', 'soc'], ['Milho (toneladas)', 'soc:milho', 'soc', 'soc'], ['Cana-de-açúcar (toneladas)', 'soc:cana', 'soc', 'soc'], ['Café (toneladas)', 'soc:cafe', 'soc', 'soc'], ['Algodão (toneladas)', 'soc:algodao', 'soc', 'soc'], ['Valor de todas as lavouras (R$ mil)', 'soc:lavouras', 'soc', 'soc']] };
  const AGRO_GRUPO = { c: 'Agrominerais', t: 'Insumos agrícolas minerais (ANM)', s: '', l: [['Remineralizadores registrados no MAPA', 'remin:todos', 'remin', 'remin'], ['Calcário, fosfato, potássio e remineralizadores em lavra', 'agro:todos', 'agro', 'agro'], ['Rochas com potencial de remineralizador (mapa geológico SGB)', 'agrogeo:todos', 'agrogeo', 'agrogeo']] };
  const MB_SO = { agro: [39, 20, 40, 62, 41, 46, 47, 35, 48, 9], pasto: [15], nativa: [3, 4, 5, 6, 49, 11, 12, 32, 29, 50], min: [30],
    cult: [39, 20, 41, 46, 62, 40, 47, 48, 35, 9], soja: [39], cana: [20], temp: [41], cafe: [46], algodao: [62], arroz: [40], citros: [47], silvi: [9] };

  function criar(it) {
    const [titulo, nome, url, tipo] = it;
    if (tipo === 'agro') return new window.IntegraAgro.Camada();
    if (tipo === 'iap') { const c = new window.IntegraIAProprio.Camada(); c.on('pronto', () => desenhaAtivos()); return c; }
    if (tipo === 'antiga') { const c = new window.IntegraAntiga.Camada(); c.on('pronto', () => desenhaAtivos()); return c; }
    if (tipo === 'calor') { const c = new window.IntegraCalor.Camada(String(nome).split(':')[1]); c.on('pronto', () => desenhaAtivos()); return c; }
    if (tipo === 'agrogeo') { const c = new window.IntegraAgroGeo.Camada(); c.on('pronto', () => desenhaAtivos()); return c; }
    if (tipo === 'remin') { const c = new window.IntegraRemin.Camada(); c.on('pronto', () => desenhaAtivos()); return c; }
    if (tipo === 'soc') { const c = new window.IntegraSocio.Camada(String(nome).split(':')[1]); c._kcat = nome; c.on('pronto', () => desenhaAtivos()); return c; }
    if (tipo === 'mb') { const [, ano, so] = String(nome).split(':'); return new window.IntegraMapBiomas.Camada(+ano, so ? MB_SO[so] : null); }
    if (tipo === 'ia') return new IaLayer(String(nome).split(':')[1]);
    if (tipo === 'arcgis' || /MapServer\/?$/i.test(url)) {
      const id = String(nome).split(':').pop();
      return new ArcTiles(url, /^\d+(,\d+)*$/.test(id) ? id : '', { pane: 'catalogo', opacity: .8, attribution: 'ANM/serviço oficial', tileSize: 512, zoomOffset: -1 });
    }
    return L.tileLayer.wms(url, { layers: nome, format: 'image/png', transparent: true, version: '1.1.1', pane: 'catalogo', tileSize: 512, zoomOffset: -1, opacity: .8, attribution: url.includes('sgb.gov.br') ? 'SGB · P3M' : 'WMS externo' });
  }
  function chave(it) { return it[2] + '|' + it[1]; }
  function liga(it, on) {
    const k = chave(it);
    if (on && !ativos.has(k)) {
      const layer = criar(it).addTo(map); ativos.set(k, { layer, it });
      // aviso de camada pesada: se depois de 7 s ainda estiver carregando, explica e sugere aproximar
      if (layer.on && it[3] !== 'ia') { let tm = null, avisou = false;
        layer.on('loading', () => { clearTimeout(tm); tm = setTimeout(() => { if (avisou || !ativos.has(k)) return; avisou = true;
          window.igToast?.('“' + it[0] + '” é uma camada pesada no servidor de origem e está demorando.' + (map.getZoom() < 8 ? ' Aproxime o mapa para carregar mais rápido.' : '')); const d = document.querySelector('.catativo[data-k="' + CSS.escape(k) + '"] .catlinha span'); if (d && !d.querySelector('.pesada')) d.insertAdjacentHTML('beforeend', ' <em class="pesada">· pesada</em>'); }, 7000); });
        layer.on('load', () => clearTimeout(tm)); }
      const b = it[4];
      if (b && (b[2] - b[0]) * (b[3] - b[1]) < 4 && !map.getBounds().intersects([[b[1], b[0]], [b[3], b[2]]])) map.fitBounds([[b[1], b[0]], [b[3], b[2]]], { maxZoom: 11 }); // camada pequena fora da vista: leva até ela
    }
    if (!on && ativos.has(k)) { map.removeLayer(ativos.get(k).layer); ativos.delete(k); }
    desenhaAtivos(); conta();
  }
  function conta() {
    const b = document.getElementById('catCount'); if (b) b.textContent = ativos.size ? '(' + ativos.size + ' ligada' + (ativos.size > 1 ? 's' : '') + ')' : '';
    try { window.MineraExtra?.updateLayerCount?.(); } catch (e) { }
  }
  function legenda(it) {
    const [, nome, url, tipo] = it;
    if (tipo === 'remin' || tipo === 'iap' || tipo === 'agro' || tipo === 'agrogeo' || tipo === 'calor' || tipo === 'antiga' || tipo === 'soc' || tipo === 'mb' || tipo === 'ia' || tipo === 'arcgis' || /MapServer/i.test(url)) return '';
    return url + '?' + new URLSearchParams({ service: 'WMS', request: 'GetLegendGraphic', version: '1.1.1', format: 'image/png', layer: nome });
  }
  function legendaHTML(a) {
    const t = a.it[3], lg = legenda(a.it);
    if (['remin', 'iap', 'antiga', 'calor', 'agrogeo', 'agro', 'soc'].includes(t)) return a.layer.legenda?.() || '';
    if (t === 'mb') return window.IntegraMapBiomas.legenda(String(a.it[1]).split(':')[2] ? MB_SO[String(a.it[1]).split(':')[2]] : null);
    return lg ? '<img loading="lazy" alt="Legenda de ' + E(a.it[0]) + '" src="' + E(lg) + '" style="max-width:100%">' : '';
  }
  /* Repete a legenda de cada camada ligada do catálogo no quadro "Legenda" do mapa */
  function legendaDock() {
    const dock = document.getElementById('themeLegends'), S = window.IntegraLegend?.section; if (!dock || !S) return;
    dock.querySelectorAll('[data-theme^="cat:"]').forEach(x => { if (!ativos.has(x.dataset.theme.slice(4))) x.remove(); });
    ativos.forEach((a, k) => {
      const html = legendaHTML(a) || '<p class="mut small">Sem legenda publicada pela fonte.</p>';
      let sec = dock.querySelector('[data-theme="cat:' + CSS.escape(k) + '"]');
      if (!sec) { const s2 = S({ key: 'cat:' + k, title: a.it[0], subtitle: 'Catálogo de camadas', onClose: () => { liga(a.it, false); document.querySelectorAll('#catArvore input[data-k="' + CSS.escape(k) + '"]').forEach(i => i.checked = false); } }); sec = s2.sec; s2.body.classList.add('catlegdock'); dock.append(sec); window.IntegraLegend.collapseProcesses?.(); }
      const body = sec.querySelector('.catlegdock'); if (body && body.innerHTML !== html) body.innerHTML = html;
    });
    window.IntegraLegend.sync?.();
  }
  /* Camadas que dependem do estado escolhido são refeitas quando o estado muda */
  document.addEventListener('ig:uf', () => {
    ativos.forEach(a => { if (['soc', 'agro', 'agrogeo', 'antiga', 'calor', 'mb', 'remin', 'iap'].includes(a.it[3]) && map.hasLayer(a.layer)) { a.layer._uf = null; a.layer._g = false; a.layer.clearLayers?.(); map.removeLayer(a.layer); map.addLayer(a.layer); } });
    desenhaAtivos();
  });
  function desenhaAtivos() {
    const box = document.getElementById('catAtivos'); legendaDock(); if (!box) return;
    if (!ativos.size) { box.innerHTML = ''; return; }
    box.innerHTML = '<p class="small"><b>Ligadas do catálogo</b></p>' + [...ativos].map(([k, a]) => {
      const lg = legenda(a.it);
      return '<div class="catativo" data-k="' + E(k) + '"><div class="catlinha"><span>' + E(a.it[0]) + '</span>' + (a.it[4] ? '<button type="button" class="iconbtn" data-z title="Enquadrar a camada" aria-label="Enquadrar ' + E(a.it[0]) + '">⤢</button>' : '') + '<button type="button" class="iconbtn" data-x aria-label="Desligar ' + E(a.it[0]) + '">×</button></div>' +
        '<label class="small mut">Transparência <input type="range" min="10" max="100" value="' + Math.round(a.layer.options.opacity * 100) + '" data-op aria-label="Opacidade de ' + E(a.it[0]) + '"></label>' +
        (a.it[3] === 'remin' ? '<div class="socleg">' + a.layer.legenda() + '</div>' : '') +
        (a.it[3] === 'iap' ? '<div class="socleg">' + a.layer.legenda() + '</div>' : '') +
        (a.it[3] === 'antiga' ? '<div class="socleg">' + a.layer.legenda() + '</div>' : '') +
        (a.it[3] === 'calor' ? '<div class="socleg">' + a.layer.legenda() + '</div>' : '') +
        (a.it[3] === 'agrogeo' ? '<div class="socleg">' + a.layer.legenda() + '</div>' : '') +
        (a.it[3] === 'agro' ? '<div class="socleg">' + a.layer.legenda() + '</div>' : '') +
        (a.it[3] === 'soc' ? '<div class="socleg">' + a.layer.legenda() + '</div>' : '') +
        (a.it[3] === 'mb' ? '<details class="small" open><summary>Legenda</summary>' + window.IntegraMapBiomas.legenda(String(a.it[1]).split(':')[2] ? MB_SO[String(a.it[1]).split(':')[2]] : null) + '</details>' : '') +
        (lg ? '<details class="small"><summary>Legenda</summary><img loading="lazy" alt="Legenda de ' + E(a.it[0]) + '" src="' + E(lg) + '" style="max-width:100%"></details>' : '') + '</div>';
    }).join('');
    box.querySelectorAll('.catativo').forEach(d => {
      const a = ativos.get(d.dataset.k);
      d.querySelector('[data-x]').onclick = () => { liga(a.it, false); document.querySelectorAll('#catArvore input[data-k="' + CSS.escape(d.dataset.k) + '"]').forEach(i => i.checked = false); };
      const z = d.querySelector('[data-z]'); if (z) z.onclick = () => { const b = a.it[4]; map.fitBounds([[b[1], b[0]], [b[3], b[2]]], { maxZoom: 12 }); };
      d.querySelector('[data-op]').oninput = e => a.layer.setOpacity(e.target.value / 100);
    });
  }
  function linhaItem(it) {
    const k = chave(it);
    return '<label class="layerrow catitem"><input type="checkbox" data-k="' + E(k) + '"' + (ativos.has(k) ? ' checked' : '') + '><span>' + E(it[0]) + '</span></label>';
  }
  function arvore(filtro) {
    const box = document.getElementById('catArvore'); if (!box || !cat) return;
    const f = sem(filtro).trim();
    const itens = new Map();
    let h = '';
    if (f) {
      const achados = [];
      for (const g of cat.grupos) for (const it of g.l) if (sem(it[0] + ' ' + g.c + ' ' + g.t + ' ' + g.s).includes(f)) achados.push([it, g]);
      h = achados.length ? achados.slice(0, 80).map(([it, g]) => { itens.set(chave(it), it); return linhaItem(it).replace('</span></label>', ' <small>' + E([g.t, g.s].filter(Boolean).join(' › ')) + '</small></span></label>'); }).join('') : '<p class="mut small">Nenhuma camada com esse nome.</p>';
    } else {
      const porCat = new Map();
      for (const g of cat.grupos) { if (!porCat.has(g.c)) porCat.set(g.c, []); porCat.get(g.c).push(g); }
      for (const [c, gs] of porCat) {
        const n = gs.reduce((s, g) => s + g.l.length, 0);
        h += '<details class="catcat"><summary>' + E(c) + ' <small class="mut">' + n + '</small></summary>';
        const porTema = new Map(); for (const g of gs) { if (!porTema.has(g.t)) porTema.set(g.t, []); porTema.get(g.t).push(g); }
        for (const [t, gt] of porTema) {
          h += '<details class="cattema"><summary>' + E(t) + '</summary>';
          for (const g of gt) { if (g.s) h += '<p class="catsub">' + E(g.s) + '</p>'; for (const it of g.l) { itens.set(chave(it), it); h += linhaItem(it); } }
          h += '</details>';
        }
        h += '</details>';
      }
    }
    box.innerHTML = h;
    box.querySelectorAll('input[data-k]').forEach(i => i.onchange = () => liga(itens.get(i.dataset.k), i.checked));
  }
  function adicionarServico() {
    const url = (document.getElementById('catUrl').value || '').trim(), nome = (document.getElementById('catNome').value || '').trim(), msg = document.getElementById('catMsg');
    if (!/^https:\/\//i.test(url)) { msg.textContent = 'Use um endereço https de um serviço WMS ou ArcGIS MapServer.'; return; }
    const arc = /MapServer/i.test(url);
    if (!arc && !nome) { msg.textContent = 'Para WMS, informe também o nome da camada (por exemplo, p3m:vw_cprm_ocorr_min).'; return; }
    const base = arc ? url.replace(/\/MapServer.*$/i, '/MapServer') : url.split('?')[0];
    const it = [nome ? nome : 'Serviço externo', arc ? 'x:' + (nome || '') : nome, base, arc ? 'arcgis' : 'wms'];
    liga(it, true); msg.textContent = 'Camada adicionada. Ela some quando você recarregar a página.';
  }
  function abrirArquivo(file) {
    const msg = document.getElementById('catMsg');
    const r = new FileReader();
    r.onload = () => {
      try {
        let gj;
        if (/\.(geo)?json$/i.test(file.name)) gj = JSON.parse(r.result);
        else if (/\.kml$/i.test(file.name)) gj = kml(r.result);
        else { msg.textContent = 'Formatos aceitos aqui: GeoJSON e KML. Shapefile e KMZ: use “Buscar por área”.'; return; }
        const it = [file.name, 'arquivo:' + file.name + ':' + Date.now(), 'arquivo', 'arquivo'];
        const layer = L.geoJSON(gj, { pane: 'catalogo', style: { color: '#d14d1f', weight: 2, fillOpacity: .15 }, pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 6, color: '#d14d1f', pane: 'catalogo' }), onEachFeature: (f, l) => { const p = f.properties || {}; const ks = Object.keys(p).slice(0, 8); if (ks.length) l.bindPopup(ks.map(k => '<b>' + E(k) + ':</b> ' + E(p[k])).join('<br>')); } }).addTo(map);
        ativos.set(chave(it), { layer, it }); desenhaAtivos(); conta();
        try { map.fitBounds(layer.getBounds(), { padding: [20, 20] }); } catch (e) { }
        msg.textContent = 'Arquivo aberto só no seu navegador; nada é enviado.';
      } catch (e) { msg.textContent = 'Não consegui ler o arquivo: ' + e.message; }
    };
    r.readAsText(file);
  }
  function kml(txt) {
    const d = new DOMParser().parseFromString(txt, 'text/xml'), feats = [];
    const pts = s => s.trim().split(/\s+/).map(p => p.split(',').map(Number)).filter(p => p.length >= 2 && !isNaN(p[0])).map(p => [p[0], p[1]]);
    d.querySelectorAll('Placemark').forEach(pm => {
      const nome = pm.querySelector('name')?.textContent || '';
      pm.querySelectorAll('Point coordinates').forEach(c => feats.push({ type: 'Feature', properties: { nome }, geometry: { type: 'Point', coordinates: pts(c.textContent)[0] } }));
      pm.querySelectorAll('LineString coordinates').forEach(c => feats.push({ type: 'Feature', properties: { nome }, geometry: { type: 'LineString', coordinates: pts(c.textContent) } }));
      pm.querySelectorAll('Polygon').forEach(pg => { const outer = pg.querySelector('outerBoundaryIs coordinates'); if (outer) feats.push({ type: 'Feature', properties: { nome }, geometry: { type: 'Polygon', coordinates: [pts(outer.textContent), ...[...pg.querySelectorAll('innerBoundaryIs coordinates')].map(c => pts(c.textContent))] } }); });
    });
    return { type: 'FeatureCollection', features: feats };
  }
  /* termos em inglês frequentes nas camadas internacionais do SGB (mapa tectônico da América do Sul etc.) */
  const TERMOS = { 'thrust fault or reverse fault': 'Falha de empurrão ou inversa', 'normal fault': 'Falha normal', 'strike-slip fault': 'Falha transcorrente',
    'transcurrent fault': 'Falha transcorrente', 'fault': 'Falha', 'inferred fault': 'Falha inferida', 'shear zone': 'Zona de cisalhamento', 'anticline': 'Anticlinal',
    'syncline': 'Sinclinal', 'fold': 'Dobra', 'dike': 'Dique', 'dyke': 'Dique', 'volcano': 'Vulcão', 'active volcano': 'Vulcão ativo', 'kimberlite': 'Kimberlito',
    'impact crater': 'Cratera de impacto', 'suture zone': 'Zona de sutura', 'plate boundary': 'Limite de placas', 'subduction zone': 'Zona de subducção',
    'ridge': 'Dorsal', 'transform fault': 'Falha transformante', 'craton': 'Cráton', 'unknown': 'Desconhecido', 'certain': 'Certo', 'approximate': 'Aproximado',
    'type': 'Tipo', 'name': 'Nome', 'age': 'Idade', 'description': 'Descrição', 'country': 'País', 'reference': 'Referência', 'source': 'Fonte' };
  const tr = v => TERMOS[String(v).trim().toLowerCase()] || v;
  /* clique no mapa: dados das camadas WMS ligadas */
  map.on('click', async e => {
    if (!ativos.size || !document.getElementById('catIdent')?.checked) return;
    if ((typeof measuring !== 'undefined' && measuring) || (typeof areaMode !== 'undefined' && areaMode)) return;
    const wms = [...ativos.values()].filter(a => a.layer instanceof L.TileLayer.WMS).slice(-3); if (!wms.length) return;
    const sz = map.getSize(), b = map.getBounds(), p = map.latLngToContainerPoint(e.latlng);
    const res = await Promise.all(wms.map(async a => {
      const q = new URLSearchParams({ SERVICE: 'WMS', VERSION: '1.1.1', REQUEST: 'GetFeatureInfo', LAYERS: a.it[1], QUERY_LAYERS: a.it[1], STYLES: '', BBOX: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(','), WIDTH: sz.x, HEIGHT: sz.y, SRS: 'EPSG:4326', X: Math.round(p.x), Y: Math.round(p.y), INFO_FORMAT: 'application/json', FEATURE_COUNT: 3 });
      try { const j = await fetch(a.it[2] + '?' + q, { signal: AbortSignal.timeout(12000) }).then(r => r.json()); return [a.it[0], j.features || []]; } catch (err) { return [a.it[0], []]; }
    }));
    const com = res.filter(([, fs]) => fs.length); if (!com.length) return;
    const html = com.map(([t, fs]) => '<p><b>' + E(t) + '</b></p>' + fs.map(f => { const pr = f.properties || {}; return '<table class="small">' + Object.keys(pr).filter(k => pr[k] != null && String(pr[k]).trim() !== '' && !/^(gid|fid|objectid|id|shape|geom)/i.test(k)).slice(0, 10).map(k => '<tr><th>' + E(tr(k.replace(/_/g, ' '))) + '</th><td>' + E(tr(String(pr[k]).slice(0, 140))) + '</td></tr>').join('') + '</table>'; }).join('<hr>')).join('');
    L.popup({ maxWidth: 360, maxHeight: 320 }).setLatLng(e.latlng).setContent('<div class="catpop">' + html + '<p class="mut small">Fonte: serviço oficial da camada.</p></div>').openOn(map);
  });
  async function montar() {
    const body = document.querySelector('#layerPanel .floatbody'); if (!body || document.getElementById('catBox')) return;
    const sec = document.createElement('div'); sec.id = 'catBox';
    sec.innerHTML = '<div class="layergroup">Catálogo completo · SGB/P3M e ANM <span id="catCount" class="mut small"></span></div>' +
      '<p class="mut small">Mais de 340 camadas oficiais: geologia por estado, geoquímica, geofísica, hidrogeologia, fundiário (SIGEF), socioeconomia, energia, petróleo e gás, logística e outras.</p>' +
      '<input id="catBusca" class="input" type="search" placeholder="Buscar nas camadas (ex.: kimberlito, SIGEF, aeródromo)" aria-label="Buscar nas camadas do catálogo" style="width:100%">' +
      '<div id="catAtivos"></div><div id="catArvore" class="catarvore"><p class="mut small">Carregando o catálogo…</p></div>' +
      '<label class="layerrow small"><input type="checkbox" id="catIdent" checked><span>Clique no mapa mostra os dados das camadas do catálogo</span></label>' +
      '<details class="small catadd"><summary><b>Adicionar dados</b> (serviço WMS/ArcGIS ou arquivo)</summary>' +
      '<label class="small">Endereço do serviço<input id="catUrl" class="input" placeholder="https://…/geoserver/wms ou …/MapServer" style="width:100%"></label>' +
      '<label class="small">Nome da camada (WMS) ou número (ArcGIS, opcional)<input id="catNome" class="input" style="width:100%"></label>' +
      '<button type="button" class="button" id="catAdd">Adicionar ao mapa</button> ' +
      '<label class="button" style="display:inline-block">Abrir GeoJSON ou KML<input type="file" id="catArq" accept=".geojson,.json,.kml" hidden></label>' +
      '<p class="mut small" id="catMsg" role="status"></p></details>';
    const ref = body.querySelector('#layerMessage');
    body.insertBefore(sec, ref || null);
    document.getElementById('catBusca').oninput = e => arvore(e.target.value);
    const geral = body.querySelector('input.legend-search'); if (geral) geral.addEventListener('input', () => { const cb = document.getElementById('catBusca'); cb.value = geral.value; arvore(geral.value); });
    document.getElementById('catAdd').onclick = adicionarServico;
    document.getElementById('catArq').onchange = e => { if (e.target.files[0]) abrirArquivo(e.target.files[0]); e.target.value = ''; };
    try {
      for (const base of ['/brasil/', 'https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/']) {
        try { const r = await fetch(base + 'camadas/catalogo.json', { cache: 'no-cache' }); if (r.ok) { cat = await r.json(); break; } } catch (e) { }
      }
      if (!cat) throw Error('sem catálogo');
      // nomes de grupo padronizados (o SGB publica com maiúsculas e títulos internos)
      const NOMES = { 'ANM · SIGMINE (serviços que faltavam)': 'ANM · Camadas complementares', 'Principais Classes de Commodities': 'Commodities minerais', 'Conhecimento Geocientífico': 'Geociências (SGB)',
        'Conhecimento do Território': 'Território', 'Ativos Minerários SGB': 'Ativos minerários do SGB', 'Economia Mineral': 'Economia mineral',
        'Aspectos Sócio-econômicos': 'Socioeconomia', 'Áreas Especiais': 'Áreas especiais', 'Minerais Metálicos': 'Minerais metálicos', 'Minerais Energéticos': 'Minerais energéticos',
        'Petróleo, Gás Natural e Biocombustíveis': 'Petróleo, gás natural e biocombustíveis', 'Geologia Marinha': 'Geologia marinha', 'Recursos Minerais': 'Recursos minerais',
        'Direitos Minerários': 'Direitos minerários', 'Aspectos Territoriais': 'Limites territoriais', 'Aspectos Ambientais': 'Meio ambiente' };
      cat.grupos.forEach(g => { g.c = NOMES[g.c] || g.c; g.t = NOMES[g.t] || g.t; });
      cat.grupos.unshift(SOC_GRUPO);
      cat.grupos.unshift(CALOR_GRUPO);
      cat.grupos.unshift(PASSIVO_GRUPO);
      cat.grupos.unshift(AGRO_GRUPO);
      cat.grupos.unshift(MB_GRUPO);
      cat.grupos.unshift(PAM_GRUPO);
      cat.grupos.unshift(CULT_GRUPO);
      cat.grupos.unshift(IA_GRUPO);
      arvore('');
    } catch (e) { document.getElementById('catArvore').innerHTML = '<p class="mut small">Catálogo indisponível agora.</p>'; }
  }
  const st = document.createElement('style');
  st.textContent = '#catBox{margin-top:10px}#catBox .input{margin:6px 0}.catarvore{max-height:340px;overflow:auto;border:1px solid var(--line,#e3ded3);border-radius:10px;padding:4px 8px;margin:6px 0}.catarvore summary{cursor:pointer;font-weight:600;padding:5px 0;font-size:13px}.cattema{margin-left:10px}.cattema summary{font-weight:500}.catsub{margin:6px 0 2px 14px;font-size:11.5px;color:var(--mut,#5b665f);text-transform:uppercase;letter-spacing:.04em}.catitem{margin-left:14px;font-size:13px}.catitem small{display:block;color:var(--mut,#5b665f)}.catativo{border:1px solid var(--line,#e3ded3);border-radius:10px;padding:6px 8px;margin:6px 0}.catlinha{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:13px;font-weight:600}.catativo input[type=range]{width:100%}.catadd{margin:8px 0}.catadd label{display:block;margin:6px 0}.catpop table{border-collapse:collapse}.catpop th{text-align:left;padding:2px 6px 2px 0;color:#5b665f;font-weight:600;vertical-align:top}.catpop td{padding:2px 0}';
  document.head.appendChild(st);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
  window.IntegraCatalogo = { ativos, liga };
})();
