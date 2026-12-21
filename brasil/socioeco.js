/* IntegraGeo · Socioeconomia dos municípios (IBGE, API de agregados + malhas), mapa coroplético do estado escolhido. */
(function () {
  'use strict';
  const COD = { RO: 11, AC: 12, AM: 13, RR: 14, PA: 15, AP: 16, TO: 17, MA: 21, PI: 22, CE: 23, RN: 24, PB: 25, PE: 26, AL: 27, SE: 28, BA: 29, MG: 31, ES: 32, RJ: 33, SP: 35, PR: 41, SC: 42, RS: 43, MS: 50, MT: 51, GO: 52, DF: 53 };
  const IND = {
    pop: { nome: 'População', ag: 6579, v: 9324, un: 'habitantes', cores: ['#fff5eb', '#fdd0a2', '#fd8d3c', '#d94801', '#7f2704'] },
    pib: { nome: 'PIB per capita', ag: 5938, v: 37, un: 'R$ por habitante', cores: ['#f7fcf5', '#c7e9c0', '#74c476', '#238b45', '#00441b'] },
    soja: { nome: 'Produção de soja', ag: 5457, v: 214, cl: 40124, un: 'toneladas', cores: ['#fffbe6', '#fde68a', '#f5c13d', '#d08a0b', '#8a5300'] },
    milho: { nome: 'Produção de milho', ag: 5457, v: 214, cl: 40122, un: 'toneladas', cores: ['#fff8e1', '#ffe082', '#ffb300', '#e65100', '#8d3200'] },
    cana: { nome: 'Produção de cana-de-açúcar', ag: 5457, v: 214, cl: 40106, un: 'toneladas', cores: ['#f3fbe9', '#cde9a8', '#8dc95b', '#4c9a2a', '#25601a'] },
    cafe: { nome: 'Produção de café', ag: 5457, v: 214, cl: 40139, un: 'toneladas', cores: ['#fbf1ea', '#e7c3a5', '#c48a5c', '#8c5530', '#4e2a12'] },
    algodao: { nome: 'Produção de algodão', ag: 5457, v: 214, cl: 40099, un: 'toneladas', cores: ['#f7f7fb', '#d9d8ee', '#a8a6d6', '#6f6bb0', '#3f3a85'] },
    lavouras: { nome: 'Valor da produção das lavouras', ag: 5457, v: 215, cl: 0, un: 'mil reais', cores: ['#f2f8fb', '#c4e0ee', '#7fb8d6', '#3a85b5', '#0f4d80'] }
  };
  const cache = {};
  const j = u => fetch(u).then(r => { if (!r.ok) throw Error(r.status); return r.json(); });
  async function dados(k, uf) {
    const c = k + uf; if (cache[c]) return cache[c];
    const I = IND[k], cod = COD[uf];
    const [malha, ag] = await Promise.all([
      cache['m' + uf] || (cache['m' + uf] = j('https://servicodados.ibge.gov.br/api/v3/malhas/estados/' + cod + '?formato=application/vnd.geo%2Bjson&intrarregiao=municipio&qualidade=minima')),
      j('https://servicodados.ibge.gov.br/api/v3/agregados/' + I.ag + '/periodos/-1/variaveis/' + I.v + '?localidades=N6[N3[' + cod + ']]' + (I.cl !== undefined ? '&classificacao=782[' + I.cl + ']' : ''))]);
    const val = {}, nome = {}; let ano = '';
    ag[0].resultados[0].series.forEach(s => { const [a, v] = Object.entries(s.serie)[0]; ano = a; val[s.localidade.id] = /^\d/.test(v) ? +v : (v === '-' ? 0 : NaN); nome[s.localidade.id] = s.localidade.nome.replace(/ - \w\w$/, ''); });
    if (k === 'pib') { const pop = await dados('pop', uf); for (const id in val) val[id] = pop.val[id] ? Math.round(val[id] * 1000 / pop.val[id]) : NaN; ano = ano + ' (população ' + pop.ano + ')'; }
    return cache[c] = { malha, val, nome, ano };
  }
  const Camada = L.LayerGroup.extend({
    options: { opacity: .75 },
    initialize(k) { L.LayerGroup.prototype.initialize.call(this); this._k = k; },
    onAdd(m) {
      L.LayerGroup.prototype.onAdd.call(this, m);
      const uf = typeof current !== 'undefined' ? current : '';
      if (!uf) { window.igToast?.('Escolha um estado para ver ' + IND[this._k].nome.toLowerCase() + ' por município.'); return; }
      if (this._uf === uf) return; this._uf = uf; this.clearLayers();
      dados(this._k, uf).then(d => {
        const I = IND[this._k], vs = Object.values(d.val).filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
        const q = [.2, .4, .6, .8].map(p => vs[Math.floor(p * (vs.length - 1))]);
        const cor = v => !Number.isFinite(v) ? '#ddd' : v <= 0 ? '#f4f4f4' : I.cores[q.filter(x => v > x).length];
        this._quebras = q; this._ano = d.ano;
        const g = L.geoJSON(d.malha, { pane: 'catalogo', style: f => ({ color: '#555', weight: .6, fillColor: cor(d.val[f.properties.codarea]), fillOpacity: this.options.opacity, opacity: .6 }),
          onEachFeature: (f, l) => { const id = f.properties.codarea, v = d.val[id]; l.bindTooltip('<b>' + (d.nome[id] || id) + '</b><br>' + I.nome + ' (' + d.ano + '): ' + (Number.isFinite(v) ? (v > 0 ? v.toLocaleString('pt-BR') + ' ' + I.un : 'não produz') : '—'), { sticky: true }); } });
        this.addLayer(g); this._g = g; this.fire('pronto');
        const box = document.querySelector('.catativo[data-k="' + CSS.escape(this._kcat || '') + '"] .socleg'); if (box) box.innerHTML = this.legenda();
      }).catch(() => window.igToast?.('O IBGE não respondeu agora. Tente de novo em instantes.'));
    },
    setOpacity(o) { this.options.opacity = o; this._g?.setStyle({ fillOpacity: o }); return this; },
    legenda() { const I = IND[this._k], q = this._quebras; if (!q) return '<span class="mut">Carregando…</span>';
      const f = v => Math.round(v).toLocaleString('pt-BR'), r = ['até ' + f(q[0]), f(q[0]) + ' a ' + f(q[1]), f(q[1]) + ' a ' + f(q[2]), f(q[2]) + ' a ' + f(q[3]), 'acima de ' + f(q[3])];
      return '<b class="small">' + I.nome + ' · ' + this._ano + ' (' + I.un + ')</b>' + r.map((t, i) => '<span class="mbit"><i style="background:' + I.cores[i] + '"></i>' + t + '</span>').join('') + (I.cl !== undefined ? '<span class="mbit"><i style="background:#f4f4f4"></i>não produz</span>' : '') + '<p class="mut small" style="margin:4px 0 0">Cinco faixas com o mesmo número de municípios' + (I.cl !== undefined ? ' produtores. Fonte: IBGE, Produção Agrícola Municipal.' : '. Fonte: IBGE.') + '</p>'; }
  });
  window.IntegraSocio = { Camada, IND };
})();
/* Agrominerais: processos em fase de lavra cujo uso declarado é corretivo de solo, fertilizante ou insumo agrícola
   (calcário, fosfato, potássio, remineralizadores/pó de rocha). Versão nacional do tema Remineralizadores do WebGIS REMIN. */
(function () {
  'use strict';
  const USOS = /CORRETIVO|FERTILIZ|INSUMO AGR/i, LAVRA = /CONCESS|LICENCIAMENTO|LAVRA GARIMP|REGISTRO DE EXTRA|REQUERIMENTO DE LAVRA/i;
  const tipo = p => { const s = String(p.subs || '').toUpperCase(); return /FOSF|APATIT/.test(s) ? 'fosfato' : /POT[AÁ]S|SILVIN|KCL|SIENITO|FONOL|VERDETE|GLAUCON/.test(s) ? 'potassio' : /CALC|DOLOM|MARGA|CALCITA/.test(s) ? 'calcario' : 'pó de rocha e outros'; };
  const COR = { calcario: '#c9b28a', fosfato: '#e85d75', potassio: '#7b5ea7', 'pó de rocha e outros': '#3d8a5f' };
  const NOME = { calcario: 'Calcário e dolomito', fosfato: 'Fosfato', potassio: 'Potássio (silvinita, sienito, verdete…)', 'pó de rocha e outros': 'Remineralizador / pó de rocha e outros' };
  const Camada = L.LayerGroup.extend({
    options: { opacity: .9 },
    onAdd(m) {
      L.LayerGroup.prototype.onAdd.call(this, m); this.clearLayers();
      const lista = (typeof all !== 'undefined' ? all : []).filter(f => (USOS.test(f.properties.uso || '') || /FOSF|APATIT|POT[AÁ]S|SILVIN|SIENITO|FONOL|VERDETE|GLAUCON/i.test(f.properties.subs || '') || /FERTILIZ|AGROMINER|REMINERAL/i.test(f.properties.tit || '')) && LAVRA.test(f.properties.fase || ''));
      if (!lista.length) { window.igToast?.('Escolha um estado para ver os produtores de insumos agrícolas minerais.'); return; }
      this._cont = {};
      const ren = L.canvas({ pane: 'catalogo' });
      lista.forEach(f => { const p = f.properties, b = f._bounds; if (!b) return; const t = tipo(p); this._cont[t] = (this._cont[t] || 0) + 1;
        L.circleMarker([(b[1] + b[3]) / 2, (b[0] + b[2]) / 2], { renderer: ren, radius: 6, color: '#fff', weight: 1.2, fillColor: COR[t], fillOpacity: this.options.opacity })
          .bindPopup('<b>' + p.p + '</b><br>' + (p.subs || '') + ' · ' + (p.uso || '') + '<br>' + (p.fase || '') + '<br>' + (p.tit || '') + '<br><a href="processo.html?n=' + encodeURIComponent(p.p) + '" target="_blank">Ficha completa ↗</a>').addTo(this); });
      window.igToast?.(lista.length.toLocaleString('pt-BR') + ' áreas de lavra de insumos agrícolas minerais neste estado.');
    },
    setOpacity(o) { this.options.opacity = o; this.eachLayer(l => l.setStyle({ fillOpacity: o })); return this; },
    legenda() { const c = this._cont || {}; return Object.keys(COR).map(k => '<span class="mbit"><i style="background:' + COR[k] + ';border-radius:50%"></i>' + NOME[k] + (c[k] ? ' (' + c[k].toLocaleString('pt-BR') + ')' : '') + '</span>').join('') +
      '<p class="mut small" style="margin:4px 0 0">Processos em lavra, licenciamento ou registro de extração (ou com lavra requerida) cujo uso declarado à ANM é corretivo de solo, fertilizante ou insumo agrícola, mais todas as lavras de fosfato e de rochas potássicas e as de empresas de fertilizantes (a ANM às vezes registra a mina de fosfato com outra substância, como minério de ferro em Catalão). Remineralizadores registrados no MAPA seguem a IN MAPA nº 5/2016.</p>'; }
  });
  window.IntegraAgro = { Camada };
})();
/* Remineralizadores registrados no MAPA (SIPEAGRO) com a posição das lavras da ANM do mesmo CNPJ. */
(function () {
  'use strict';
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COR = { conferido: '#1b7a43', lavra_anm: '#3d8a5f', municipio: '#9fb8a5' };
  const TXT = { conferido: 'local da mina conferido', lavra_anm: 'lavra da ANM do mesmo CNPJ', municipio: 'aproximado: centro do município' };
  let dados = null;
  const Camada = L.LayerGroup.extend({
    options: { opacity: .95 },
    onAdd(m) {
      L.LayerGroup.prototype.onAdd.call(this, m); this.clearLayers();
      const uf = typeof current !== 'undefined' ? current : '';
      (dados ? Promise.resolve(dados) : fetch('/brasil/agro/remineralizadores.json').then(r => { if (!r.ok) throw 0; return r.json() }).then(d => dados = d)).then(d => {
        const ren = L.canvas({ pane: 'catalogo' }), its = d.itens.filter(i => !uf || i.uf === uf);
        this._n = its.length; this._d = d;
        its.forEach(i => (i.pts || []).forEach(([x, y, p, fase, subs]) => L.circleMarker([y, x], { renderer: ren, radius: i.local === 'municipio' ? 5 : 7, color: '#fff', weight: 1.4, fillColor: COR[i.local] || '#999', fillOpacity: this.options.opacity })
          .bindPopup('<b>' + E(i.fantasia || i.razao) + '</b>' + (i.fantasia && i.razao !== i.fantasia ? '<br><span class="mut">' + E(i.razao) + '</span>' : '') +
            '<br>Registro MAPA ' + E(i.reg) + ' · ' + E(i.status) + '<br>' + E(i.mun) + ' (' + E(i.uf) + ')' + (i.cnpj ? '<br>CNPJ ' + E(i.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')) : '') +
            (i.bases_pct != null ? '<br>Soma de bases: ' + String(i.bases_pct).replace('.', ',') + '%' : '') +
            (p ? '<br>Lavra ANM: <a href="processo.html?n=' + encodeURIComponent(p) + '" target="_blank">' + E(p) + '</a> · ' + E(subs) : '') +
            '<br><small class="mut">Posição: ' + TXT[i.local] + '</small>').addTo(this)));
        window.igToast?.(its.length.toLocaleString('pt-BR') + ' remineralizadores registrados no MAPA' + (uf ? ' neste estado.' : ' no Brasil.'));
        this.fire('pronto');
      }).catch(() => window.igToast?.('A lista de remineralizadores do MAPA ainda não foi carregada no IntegraGeo.'));
    },
    setOpacity(o) { this.options.opacity = o; this.eachLayer(l => l.setStyle({ fillOpacity: o })); return this; },
    legenda() { const c = this._d?.localizacao || {};
      return Object.keys(COR).map(k => '<span class="mbit"><i style="background:' + COR[k] + ';border-radius:50%"></i>' + TXT[k][0].toUpperCase() + TXT[k].slice(1) + (c[k] ? ' (' + c[k] + ' no Brasil)' : '') + '</span>').join('') +
        '<p class="mut small" style="margin:4px 0 0">Estabelecimentos com registro de remineralizador no MAPA (SIPEAGRO, dados abertos' + (this._d ? ', ' + this._d.gerado.split('-').reverse().join('/') : '') + '), conforme a IN MAPA nº 5/2016. Pessoas físicas aparecem sem nome. <a href="remineralizadores.html" target="_blank">Página completa dos remineralizadores ↗</a></p>'; }
  });
  window.IntegraRemin = { Camada };
})();
/* Potencial agrogeológico: unidades do mapa geológico do SGB (1:1.000.000) que contêm rochas usadas como
   remineralizador ou fonte de potássio. Triagem pelo tipo de rocha; não substitui análise química. */
(function () {
  'use strict';
  const CAT = [
    ['alc', 'Alcalinas e potássicas (fonolito, sienito, kamafugito, verdete…)', '#7b5ea7', /fonol|kamafug|sienit|nefelin|traquit|glauconi|verdete|carbonatit|flogopit|lamprof|kimberl|basanit/i],
    ['bas', 'Basálticas (basalto, diabásio, andesito, gabro)', '#2f7d4f', /basalt|diab[aá]s|andesit|gabro|norito/i],
    ['ult', 'Ultramáficas (serpentinito, dunito, piroxenito)', '#b5651d', /serpentin|dunit|piroxen|ultram[aá]f|peridot|talco xisto|esteatit/i],
    ['xis', 'Xistos e anfibolitos (biotita xisto, micaxisto…)', '#5b8fb9', /biotita xisto|biotita-xisto|mica ?xisto|micaxist|anfibol|clorita xisto|xisto m[aá]fico|metabasalt|metagabro/i]
  ];
  const cat = t => { for (const c of CAT) if (c[3].test(t || '')) return c; return null; };
  const cache = {};
  async function geo(uf) {
    if (cache[uf]) return cache[uf];
    const r = await fetch('geologia/' + uf + '.json.gz'); if (!r.ok) throw Error(r.status);
    let b = new Uint8Array(await r.arrayBuffer());
    if (b[0] === 31 && b[1] === 139) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    return cache[uf] = JSON.parse(new TextDecoder().decode(b));
  }
  const Camada = L.LayerGroup.extend({
    options: { opacity: .55 },
    onAdd(m) {
      L.LayerGroup.prototype.onAdd.call(this, m);
      const uf = typeof current !== 'undefined' ? current : '';
      if (!uf) { window.igToast?.('Escolha um estado para ver as rochas com potencial de remineralizador.'); return; }
      if (this._uf === uf) return; this._uf = uf; this.clearLayers();
      geo(uf).then(d => {
        const cont = {}, ren = L.canvas({ pane: 'catalogo' });
        const fs = d.features.filter(f => { const c = cat(f.properties[3]); if (c) { f._c = c; cont[c[0]] = (cont[c[0]] || 0) + 1; } return c; });
        this._cont = cont;
        this._g = L.geoJSON({ type: 'FeatureCollection', features: fs }, { renderer: ren, style: f => ({ color: f._c[2], weight: .5, fillColor: f._c[2], fillOpacity: this.options.opacity }),
          onEachFeature: (f, l) => { const p = f.properties; l.bindPopup('<b>' + p[2] + '</b> <span class="mut">(' + p[1] + ')</span><br>' + f._c[1].split(' (')[0] + '<br><span class="small">Rochas da unidade: ' + p[3] + '</span><br><span class="small mut">' + (p[4] || '') + ' · SGB 1:1.000.000. A unidade inteira não é dessa rocha; confirme em campo e com análise.</span>'); } }).addTo(this);
        this.fire('pronto');
        window.igToast?.(fs.length.toLocaleString('pt-BR') + ' unidades geológicas com rochas de interesse para remineralizador neste estado.');
      }).catch(() => window.igToast?.('O mapa geológico deste estado ainda não está disponível no IntegraGeo.'));
    },
    setOpacity(o) { this.options.opacity = o; this._g?.setStyle({ fillOpacity: o }); return this; },
    legenda() { const c = this._cont; if (!c) return '<span class="mut">Carregando…</span>';
      return CAT.map(k => '<span class="mbit"><i style="background:' + k[2] + '"></i>' + k[1] + ' · ' + (c[k[0]] || 0) + '</span>').join('') +
        '<p class="mut small" style="margin:4px 0 0">Unidades do mapa geológico do SGB que contêm esses tipos de rocha. É uma triagem: a unidade pode ter outras rochas, e o produto precisa passar nas exigências do MAPA (soma de bases, potássio, sílica livre).</p>'; }
  });
  window.IntegraAgroGeo = { Camada };
})();
/* Corrida mineral: mapa de calor dos pedidos de pesquisa recentes (ou de todos os processos), seguindo os filtros do mapa. */
(function () {
  'use strict';
  let lib = null;
  const carrega = () => lib || (lib = new Promise((ok, erro) => { if (L.heatLayer) return ok(); const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet.heat/0.2.0/leaflet-heat.js'; s.onload = ok; s.onerror = erro; document.head.append(s); }));
  const Camada = L.LayerGroup.extend({
    options: { opacity: .8 },
    initialize(k) { L.LayerGroup.prototype.initialize.call(this); this._k = k; },
    onAdd(m) {
      L.LayerGroup.prototype.onAdd.call(this, m); this.clearLayers();
      const base = typeof filtered !== 'undefined' && filtered.length ? filtered : (typeof all !== 'undefined' ? all : []);
      if (!base.length) { window.igToast?.('Escolha um estado para ver o mapa de calor.'); return; }
      const ano = new Date().getFullYear();
      const lista = this._k === 'pesquisa' ? base.filter(f => +f.properties.ano >= ano - 2 && /REQUERIMENTO DE PESQUISA|AUTORIZA/i.test(f.properties.fase || '')) : base;
      this._n = lista.length; this._ano = ano;
      carrega().then(() => {
        const pts = lista.filter(f => f._bounds).map(f => { const b = f._bounds; return [(b[1] + b[3]) / 2, (b[0] + b[2]) / 2, Math.min(1, Math.sqrt((+f.properties.area || 50) / 1000))]; });
        if (!pts.length) { window.igToast?.('Nenhum processo para o mapa de calor com os filtros atuais.'); return; }
        this._h = L.heatLayer(pts, { pane: 'catalogo', radius: 22, blur: 18, maxZoom: 11, minOpacity: .25 }).addTo(this);
        this._h._canvas && (this._h._canvas.style.opacity = this.options.opacity);
        this.fire('pronto');
        window.igToast?.(pts.length.toLocaleString('pt-BR') + (this._k === 'pesquisa' ? ' pedidos e alvarás de pesquisa de ' + (ano - 2) + ' para cá.' : ' processos no mapa de calor.'));
      }).catch(() => window.igToast?.('Não foi possível carregar o mapa de calor agora.'));
    },
    setOpacity(o) { this.options.opacity = o; if (this._h?._canvas) this._h._canvas.style.opacity = o; return this; },
    legenda() { return '<span class="mbit"><i style="background:linear-gradient(90deg,#3b4cc0,#4fd1c5,#f6e05e,#e53e3e);width:60px"></i>menos → mais processos</span><p class="mut small" style="margin:4px 0 0">' + (this._k === 'pesquisa' ? 'Pedidos e alvarás de pesquisa com número de ' + ((this._ano || new Date().getFullYear()) - 2) + ' em diante. ' : '') + 'Segue os filtros do mapa (substância, fase, titular): filtre por lítio, por exemplo, para ver onde está a corrida. Áreas maiores pesam mais.</p>'; }
  });
  window.IntegraCalor = { Camada };
})();
/* Mineração antiga (possíveis passivos): áreas que o MapBiomas viu como mineração e hoje não são mais. */
(function () {
  'use strict';
  const COR = { 'vegetação nativa': '#2f8f4e', 'pastagem': '#d8c35a', 'lavoura': '#e58fb5', 'mosaico agropecuário': '#e8d9a8', 'silvicultura': '#8a6a1c', 'solo exposto': '#c0392b', 'água (cava alagada, lago ou rio)': '#2f6fd6', 'área urbana': '#7f8c8d', 'areal': '#f0a868', 'afloramento rochoso': '#b07040', 'aquicultura': '#103a8a', 'outro uso': '#999' };
  const cache = {};
  const gz = async u => { const r = await fetch(u); if (!r.ok) throw Error(r.status); let b = new Uint8Array(await r.arrayBuffer()); if (b[0] === 31 && b[1] === 139) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); return JSON.parse(new TextDecoder().decode(b)); };
  const Camada = L.LayerGroup.extend({
    options: { opacity: .7 },
    onAdd(m) {
      L.LayerGroup.prototype.onAdd.call(this, m);
      const uf = typeof current !== 'undefined' ? current : '';
      if (!uf) { window.igToast?.('Escolha um estado para ver as áreas de mineração antiga.'); return; }
      if (this._uf === uf) return; this._uf = uf; this.clearLayers();
      (cache[uf] || (cache[uf] = gz('mapbiomas/mineracao_antiga/' + uf + '.json.gz'))).then(d => {
        const cont = {}; d.features.forEach(f => cont[f.properties.hoje] = (cont[f.properties.hoje] || 0) + f.properties.ha);
        this._cont = cont; this._meta = d.meta;
        this._g = L.geoJSON(d, { renderer: L.canvas({ pane: 'catalogo' }), style: f => ({ color: COR[f.properties.hoje] || '#999', weight: 1.2, fillColor: COR[f.properties.hoje] || '#999', fillOpacity: this.options.opacity }),
          onEachFeature: (f, l) => { const p = f.properties; l.bindPopup('<b>Mineração antiga</b><br>' + p.ha.toLocaleString('pt-BR') + ' ha · mineração vista pelo satélite' + (p.desde ? ' desde ' + p.desde : '') + '<br>Hoje: <b>' + p.hoje + '</b><br><span class="small mut">MapBiomas (60 m). Pode ser área recuperada, abandonada ou erro de classificação; confira no satélite.</span>'); } }).addTo(this);
        this.fire('pronto');
        window.igToast?.(d.features.length.toLocaleString('pt-BR') + ' áreas que já foram mineração e hoje têm outro uso neste estado.');
      }).catch(() => { delete cache[uf]; window.igToast?.('As áreas de mineração antiga deste estado ainda estão sendo calculadas.'); });
    },
    setOpacity(o) { this.options.opacity = o; this._g?.setStyle({ fillOpacity: o }); return this; },
    legenda() { const c = this._cont; if (!c) return '<span class="mut">Carregando…</span>';
      return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => '<span class="mbit"><i style="background:' + (COR[k] || '#999') + '"></i>Hoje: ' + k + ' · ' + Math.round(v).toLocaleString('pt-BR') + ' ha</span>').join('') +
        '<p class="mut small" style="margin:4px 0 0">Áreas que o MapBiomas classificou como mineração em ' + (this._meta?.anos_referencia || []).join(', ') + ' e que não são mais em ' + (this._meta?.ano_atual || '') + '. Solo exposto e água costumam indicar área ainda não recuperada; vegetação nativa, recuperação ou regeneração.</p>'; }
  });
  window.IntegraAntiga = { Camada };
})();
/* Detector próprio do IntegraGeo: quadrados de 480 m com mineração provável, separados em dentro de processo,
   fora do limite (até 1 km) e sem título (mais de 1 km de qualquer processo). Só aparece depois de aprovado. */
(function () {
  'use strict';
  const COR = { dentro: '#f2b134', fora: '#e8590c', sem: '#c1121f' };
  const NOME = { dentro: 'Dentro de processo da ANM', fora: 'Fora do limite (até 1 km de um processo)', sem: 'Sem título (mais de 1 km de qualquer processo)' };
  const gz = async u => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw Error(r.status); let b = new Uint8Array(await r.arrayBuffer()); if (b[0] === 31 && b[1] === 139) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); return JSON.parse(new TextDecoder().decode(b)); };
  const Camada = L.LayerGroup.extend({
    options: { opacity: .85 },
    onAdd(m) {
      L.LayerGroup.prototype.onAdd.call(this, m);
      const uf = typeof current !== 'undefined' ? current : '';
      if (!uf) { window.igToast?.('Escolha um estado para ver o detector de mineração do IntegraGeo.'); return; }
      if (this._uf === uf) return; this._uf = uf; this.clearLayers();
      Promise.all([gz('ia/modelo.json'), gz('ia/modelo/' + uf + '.json.gz')]).then(([M, D]) => {
        if (!M.publicar || D.versao !== M.versao) { this._msg = 'O detector ainda está em conferência com o MapBiomas; aparece aqui quando for aprovado.'; this.fire('pronto'); window.igToast?.(this._msg); return; }
        const cont = { dentro: 0, fora: 0, sem: 0 }, h = .00218, ren = L.canvas({ pane: 'catalogo' });
        D.pontos.forEach(([la, lo, p, n]) => { const k = n === '!' ? 'sem' : String(n).startsWith('~') ? 'fora' : 'dentro'; if (k !== 'dentro' && p < 70) return; cont[k]++;
          L.rectangle([[la - h, lo - h], [la + h, lo + h]], { renderer: ren, color: COR[k], weight: 1.5, fillColor: COR[k], fillOpacity: this.options.opacity * .5 })
            .bindPopup('<b>Detector IntegraGeo</b><br>' + p + '% de chance de mineração · ' + NOME[k] + (n && n !== '!' ? '<br>Processo: <a href="processo.html?n=' + encodeURIComponent(String(n).replace('~', '')) + '" target="_blank">' + String(n).replace('~', '') + '</a>' : '') + '<br><span class="small mut">Imagem Sentinel-2 de ' + D.ano + '. Triagem automática: confira na imagem antes de concluir.</span>').addTo(this); });
        this._cont = cont; this._ano = D.ano; this.fire('pronto');
      }).catch(() => window.igToast?.('O detector ainda não foi aplicado neste estado.'));
    },
    setOpacity(o) { this.options.opacity = o; this.eachLayer(l => l.setStyle?.({ fillOpacity: o * .5 })); return this; },
    legenda() { if (this._msg) return '<p class="mut small">' + this._msg + '</p>'; const c = this._cont; if (!c) return '<span class="mut">Carregando…</span>';
      return Object.keys(COR).map(k => '<span class="mbit"><i style="background:' + COR[k] + '"></i>' + NOME[k] + ' · ' + c[k] + '</span>').join('') + '<p class="mut small" style="margin:4px 0 0">Quadrados de 480 m. Fora do limite: 70% ou mais de chance; sem título: 90% ou mais. Pode ser estrada, cidade ou área de outro uso: confira na imagem.</p>'; }
  });
  window.IntegraIAProprio = { Camada };
})();
