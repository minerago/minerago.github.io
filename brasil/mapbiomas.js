/* UnificaGeo · Uso e cobertura da terra (MapBiomas Coleção 10, 30 m), lido direto do arquivo COG aberto
   publicado na Source Cooperative. O navegador busca só os pedaços da imagem que aparecem na tela. */
(function () {
  'use strict';
  const URL_ = a => 'https://data.source.coop/tristangruppwri/mapbiomas/mapbiomas-brazil/mapbiomas_brazil_' + a + '/mapbiomas_brazil_' + a + '.tif';
  const CLASSES = {
    3: ['Formação florestal', '#1f8d49'], 4: ['Formação savânica', '#7dc975'], 5: ['Mangue', '#04381d'], 6: ['Floresta alagável', '#026975'], 49: ['Restinga arbórea', '#02d659'],
    11: ['Campo alagado e brejo', '#519799'], 12: ['Formação campestre', '#d6bc74'], 32: ['Apicum', '#fc8114'], 29: ['Afloramento rochoso', '#ffaa5f'], 50: ['Restinga herbácea', '#ad5100'],
    15: ['Pastagem', '#edde8e'], 39: ['Soja', '#f5b3c8'], 20: ['Cana', '#db7093'], 40: ['Arroz', '#c71585'], 62: ['Algodão', '#ff69b4'], 41: ['Outras lavouras temporárias (milho, feijão…)', '#f54ca9'],
    46: ['Café', '#d68fe2'], 47: ['Citrus', '#9932cc'], 35: ['Dendê', '#9065d0'], 48: ['Outras lavouras perenes', '#e6ccff'], 9: ['Silvicultura', '#7a5900'], 21: ['Mosaico de usos', '#ffefc3'],
    23: ['Praia, duna e areal', '#ffa07a'], 24: ['Área urbanizada', '#d4271e'], 30: ['Mineração', '#9c0027'], 75: ['Usina fotovoltaica', '#c12100'], 25: ['Outras áreas não vegetadas', '#db4d4f'],
    33: ['Rio, lago e oceano', '#2532e4'], 31: ['Aquicultura', '#091077']
  };
  const GRUPOS = [['Floresta e vegetação nativa', [3, 4, 5, 6, 49, 11, 12, 32, 29, 50]], ['Agropecuária', [15, 39, 20, 40, 62, 41, 46, 47, 35, 48, 9, 21]], ['Área não vegetada', [23, 24, 30, 75, 25]], ['Água', [33, 31]]];
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const RGB = {}; Object.entries(CLASSES).forEach(([k, v]) => RGB[k] = 'rgb(' + hex(v[1]).join(',') + ')');
  let libs = null;
  const script = src => new Promise((ok, erro) => { const s = document.createElement('script');const end=(fail)=>{clearTimeout(t);s.onload=s.onerror=null;if(fail){s.remove();erro(Error('Biblioteca indisponível'))}else ok()};const t=setTimeout(()=>end(true),20000);s.src=src;s.onload=()=>end(false);s.onerror=()=>end(true);document.head.append(s); });
  const carregaLibs = () => libs || (libs = script('https://cdn.jsdelivr.net/npm/georaster@1.6.0/dist/georaster.browser.bundle.min.js')
    .then(() => script('https://cdn.jsdelivr.net/npm/georaster-layer-for-leaflet@3.10.0/dist/georaster-layer-for-leaflet.min.js')).catch(e=>{libs=null;throw e}));
  const rasters = {};
  function raster(a){if(!rasters[a]){const request=Promise.resolve().then(()=>window.parseGeoraster(URL_(a)));let timer;rasters[a]=Promise.race([request,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tempo esgotado')),35000)})]).finally(()=>clearTimeout(timer)).catch(e=>{delete rasters[a];throw e})}return rasters[a]}
  const Camada = L.LayerGroup.extend({
    options: { opacity: .75 },
    initialize(ano, so) { L.LayerGroup.prototype.initialize.call(this); this._ano = ano; this._so = so; },
    onAdd(m) {
      L.LayerGroup.prototype.onAdd.call(this, m);
      if (this._g) { if (this._recorta) { this._recorta(); m.on('zoomend viewreset', this._recorta); } return; }
      const uf = typeof current !== 'undefined' ? current : '';
      const est = uf && typeof stateLayer !== 'undefined' && stateLayer ? stateLayer.getLayers().find(l => l.feature?.properties?.uf === uf) : null;
      if (!est) { this.fire('status',{state:'selecione uma UF'});window.igToast?.('Escolha um estado para ligar o MapBiomas: a camada é desenhada só dentro do estado, para ficar leve.'); return; }
      this._g = true; const token=this._token=(this._token||0)+1;this.clearLayers();this.fire('status',{state:'carregando…'});
      // recorte no contorno do estado: o raster fica num painel próprio com clip-path no formato do estado
      this._pane = 'mbclip';
      if (!m.getPane('mbclip')) { const pn = m.createPane('mbclip'); pn.style.zIndex = (m.getPane('catalogo')?.style.zIndex) || 410; pn.style.pointerEvents = 'none'; }
      const geo = est.toGeoJSON().geometry, polis = geo.type === 'Polygon' ? [geo.coordinates] : geo.coordinates;
      const recorta = () => { const pn = m.getPane('mbclip'); const d = polis.map(p => p.map(r => r.map(([x, y], i) => { const q = m.latLngToLayerPoint([y, x]); return (i ? 'L' : 'M') + q.x.toFixed(1) + ' ' + q.y.toFixed(1); }).join('') + 'Z').join('')).join(''); pn.style.clipPath = 'path(evenodd, "' + d + '")'; };
      this._recorta = recorta; recorta(); m.on('zoomend viewreset', recorta);
      
      window.igToast?.('Carregando o MapBiomas ' + this._ano + ' em ' + (est.feature.properties.nome || uf) + '… a primeira vez leva alguns segundos.');
      carregaLibs().then(() => raster(this._ano)).then(gr => {
        if(token!==this._token||!m.hasLayer(this))return;
        const so = this._so;
        this._lay = new window.GeoRasterLayer({
          georaster: gr, opacity: this.options.opacity, resolution: 128, pane: this._pane,
          pixelValuesToColorFn: v => { const c = v[0]; if (so) return so.includes(c) ? RGB[c] : null; return RGB[c] || null; }
        });
        window.IntegraRaster.watch(this._lay,state=>{if(token===this._token)this.fire('status',{state:window.IntegraRaster.label(state)})});this.addLayer(this._lay);
      }).catch(e => { if(token!==this._token)return;this.fire('status',{state:'MapBiomas indisponível'});console.warn(e); window.igToast?.('Não foi possível abrir o arquivo do MapBiomas agora. Tente de novo mais tarde.'); this._g = false; });
    },
    onRemove(m) { this._token=(this._token||0)+1;this._g=false;this._lay=null;this.clearLayers();if (this._recorta) { m.off('zoomend viewreset', this._recorta); } L.LayerGroup.prototype.onRemove.call(this, m); if (![...Object.values(m._layers)].some(l => l instanceof Camada && l !== this)) { const pn = m.getPane('mbclip'); if (pn) pn.style.clipPath = ''; } },
    setOpacity(o) { this.options.opacity = o; this._lay?.setOpacity(o); return this; }
  });
  function legenda(so) {
    return GRUPOS.map(([t, ids]) => { const l = ids.filter(i => !so || so.includes(i)); if (!l.length) return ''; return '<div class="mbgrp"><b>' + t + '</b>' + l.map(i => '<span class="mbit"><i style="background:' + CLASSES[i][1] + '"></i>' + CLASSES[i][0] + '</span>').join('') + '</div>'; }).join('') +
      '<p class="mut small" style="margin:6px 0 0">MapBiomas Coleção 10, 30 m. Milho, feijão e outras culturas de ciclo curto estão juntos em “outras lavouras temporárias”; o MapBiomas não separa milho. Clique em “Identificar” não se aplica a esta camada.</p>';
  }
  window.IntegraMapBiomas = { Camada, legenda, CLASSES, ANOS: [2024, 2023, 2022, 2021, 2020, 2019] };
})();
