/* IntegraGeo Brasil · polígonos de todo o Brasil na visão nacional.
   Lê brasil/dados/brasil.pmtiles (robô pmtiles_brasil.py, semanal) com protomaps-leaflet,
   sem precisar escolher estado. Ao escolher um estado, o mapa volta às poligonais completas da UF. */
(function(){
'use strict';
let meta=null,layer=null,carregando=null,ligado=true;
const LIB='https://cdn.jsdelivr.net/npm/protomaps-leaflet@5.1.0/dist/protomaps-leaflet.js';
async function prepara(){
 if(carregando)return carregando;
 carregando=(async()=>{
  const r=await fetch('/brasil/dados/nacional.json',{cache:'no-cache'});if(!r.ok)throw Error('mapa nacional ainda não gerado');meta=await r.json();
  if(!window.protomapsL)await IntegraBR.loadJS(LIB,'protomapsL');
  const P=window.protomapsL,cor=(z,f)=>phaseColor(meta.fases[f.props.f]||''),borda=(z,f)=>phaseBorder(meta.fases[f.props.f]||'');
  if(!map.getPane('nacional')){map.createPane('nacional');map.getPane('nacional').style.zIndex=380}
  layer=P.leafletLayer({url:meta.url||('/brasil/dados/'+meta.arquivo),maxDataZoom:meta.zoom_max,pane:'nacional',
   paintRules:[{dataLayer:'p',symbolizer:new P.PolygonSymbolizer({fill:cor,opacity:.55,stroke:borda,width:(z)=>z<7?.3:.8})}],labelRules:[]});
  return layer})().catch(e=>{carregando=null;throw e});
 return carregando}
async function mostra(){
 if(!ligado||current)return;try{await prepara()}catch(e){console.warn(e);return}
 if(current||!ligado)return;if(!map.hasLayer(layer))layer.addTo(map);
 setText('mapStatus','Todos os '+nf((typeof manifest!=='undefined'&&manifest?.total)||meta.processos)+' processos do Brasil · clique num polígono ou escolha um estado para filtrar');try{$('mapStatus').title='No zoom nacional o desenho vem de um arquivo refeito todo dia; ao escolher um estado, os polígonos são os da base do dia.'}catch(e){}}
function esconde(){if(layer&&map.hasLayer(layer))map.removeLayer(layer)}
// clique: mostra os processos sob o ponto
map.on('click',e=>{
 if(current||!layer||!map.hasLayer(layer)||typeof measuring!=='undefined'&&measuring||typeof areaMode!=='undefined'&&areaMode)return;
 let res=[];try{const q=layer.queryTileFeaturesDebug(e.latlng.lng,e.latlng.lat,4);for(const [,arr] of q)for(const x of arr)if(x.layerName==='p')res.push(x.feature.props.p)}catch{}
 res=[...new Set(res)].slice(0,8);if(!res.length)return;
 L.popup({maxWidth:300}).setLatLng(e.latlng).setContent('<div class="identify-result"><p class="mut">Processos neste ponto</p><ul class="pplist">'+res.map(p=>'<li><a href="processo.html?n='+encodeURIComponent(p)+'">'+safe(p)+'</a></li>').join('')+'</ul><p class="mut small">Escolha o estado para ver fase, titular e substância no mapa.</p></div>').openOn(map)});
// acompanha a troca de estado do app
const orig=window.openUF;
if(typeof orig==='function'){window.openUF=async function(uf,...r){if(uf)esconde();const ok=await orig.call(this,uf,...r);if(!uf)mostra();return ok}}
// visão nacional ao abrir
// só baixa o desenho nacional quando o mapa está na tela (a página inicial abre mais rápido)
const t=setInterval(()=>{const c=map.getContainer();if(typeof manifest!=='undefined'&&manifest&&c.offsetParent!==null&&c.clientWidth>0){clearInterval(t);if(!current)mostra()}},600);
window.IntegraNacional={mostra,esconde,set ligado(v){ligado=!!v;v?mostra():esconde()}};
})();
