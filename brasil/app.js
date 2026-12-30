'use strict';
const $=s=>document.getElementById(s), nf=n=>Number(n).toLocaleString('pt-BR'), clean=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(), dig=s=>String(s??'').replace(/\D/g,''), safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brdate=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):'—';
const fmtArea=n=>n===null||n===undefined?'Não determinada':nf(n)+' ha';
// Texto em caixa alta da ANM para leitura: "AUTORIZAÇÃO DE PESQUISA" -> "Autorização de pesquisa".
const nice=s=>{s=String(s??'').trim();if(!s)return '';if(s!==s.toUpperCase())return s;const t=s.toLocaleLowerCase('pt-BR');return t.charAt(0).toLocaleUpperCase('pt-BR')+t.slice(1)};
// Cores oficiais da legenda SIGMINE (preenchimento, contorno), na ordem do ciclo do título minerário.
const FASES={'RECONHECIMENTO GEOLÓGICO':['#c22fbf','#6e6e6e'],'REQUERIMENTO DE PESQUISA':['#e9ffbe','#4c7300'],'AUTORIZAÇÃO DE PESQUISA':['#0070ff','#004da8'],
 'DIREITO DE REQUERER A LAVRA':['#ffd37f','#ffaa00'],'REQUERIMENTO DE LAVRA':['#ffa77f','#a83800'],'CONCESSÃO DE LAVRA':['#ff0000','#a80000'],
 'REQUERIMENTO DE LAVRA GARIMPEIRA':['#ca7af5','#704489'],'LAVRA GARIMPEIRA':['#ba2d7a','#894465'],
 'REQUERIMENTO DE LICENCIAMENTO':['#ffffbe','#e6e673'],'LICENCIAMENTO':['#ffff00','#a8a800'],
 'REQUERIMENTO DE REGISTRO DE EXTRAÇÃO':['#70a800','#4c7300'],'REGISTRO DE EXTRAÇÃO':['#66cdab','#448970'],'MANIFESTO DE MINA':['#3cabc9','#0084a8'],
 'APTO PARA DISPONIBILIDADE':['#cccccc','#a80000'],'DISPONIBILIDADE':['#d7c29e','#897044'],'DADO NÃO CADASTRADO':['#4131bd','#6e6e6e']};
const PHASE_ORDER=Object.keys(FASES);
const phaseRank=s=>{const i=PHASE_ORDER.indexOf(s);return i<0?99:i};
const phaseColor=s=>FASES[s]?.[0]||'#9aa5a9', phaseBorder=s=>FASES[s]?.[1]||'#6e6e6e';
const phaseStyle=s=>'--phase:'+phaseColor(s)+';--phase-border:'+phaseBorder(s);
const CHORO=[[1000,'#e6efe4','Até 1.000'],[5000,'#b5d2a8','1.001 a 5.000'],[10000,'#6fa775','5.001 a 10.000'],[20000,'#2b7350','10.001 a 20.000'],[Infinity,'#12392a','Mais de 20.000']];
const stateColor=n=>CHORO.find(c=>n<=c[0])[1];
const isMobile=()=>matchMedia('(max-width:760px)').matches;

let map=L.map('map',{preferCanvas:true,zoomControl:false}).setView([-14,-54],4);
L.control.zoom({position:'topleft',zoomInTitle:'Aproximar',zoomOutTitle:'Afastar'}).addTo(map);
L.control.scale({imperial:false,position:'bottomright'}).addTo(map);
map.createPane('mascara');map.getPane('mascara').style.zIndex=360;map.getPane('mascara').style.pointerEvents='none';
map.createPane('rotulos');map.getPane('rotulos').style.zIndex=430;map.getPane('rotulos').style.pointerEvents='none';
map.createPane('destaque');map.getPane('destaque').style.zIndex=450;map.getPane('destaque').style.pointerEvents='none';

let commodityFilter=null,areaGeom=null,areaFileLayer=null,areaBounds=null,areaRect=null,areaMode=false,areaStart=null,pendingParams=null,processSecClosed=false,showTotals=true,showProcesses=true,overview=null,phaseFacet=new Map(),maskLayer=null;
let manifest=null,states=null,stateLayer=null,poly=null,all=[],filtered=[],current='',page=40,seq=0,index=null,marker=null,selectedProcess=null,gisData=[],filterTimer=null,mapTimer=null;
const group=L.layerGroup().addTo(map);
function label(name,value){const o=document.createElement('option');o.textContent=name;o.value=value;return o}
function setText(id,t){$(id).textContent=t}
function notice(t){$('alerta').hidden=!t;setText('alerta',t||'')}

/* Raster temático: mesma projeção/geometria do GridLayer, inclusive blocos de 512 px.
   O estado de renderização é independente da legenda e nunca prova ausência de feições. */
window.IntegraRaster={
 bbox(m,c,size){const crs=m.options.crs,t=typeof size==='number'?L.point(size,size):size;
  const nw=crs.project(m.unproject([c.x*t.x,c.y*t.y],c.z)),se=crs.project(m.unproject([(c.x+1)*t.x,(c.y+1)*t.y],c.z));
  return [nw.x,se.y,se.x,nw.y]},
 watch(layer,report,{timeout=22000,retryDelay=3000}={}){
  let timer=null,retry=null,errors=0,success=0,attempts=0,disposed=false,redrawing=false;
  const clear=()=>{clearTimeout(timer);clearTimeout(retry);timer=retry=null};
  function finish(reason){clear();if(disposed)return;
   report(reason);if(attempts<1&&typeof layer.redraw==='function'){attempts++;retry=setTimeout(()=>{if(disposed)return;redrawing=true;start();layer.redraw();redrawing=false},retryDelay)}}
  function start(){if(disposed)return;clear();errors=success=0;report('loading');timer=setTimeout(()=>finish('timeout'),timeout)}
  function loading(){if(!redrawing)start()}
  function loaded(){if(disposed)return;clear();if(errors){finish(success?'partial':'error')}else if(success){attempts=0;report('ready')}else report('empty')}
  function ok(){success++}function bad(){errors++}
  function dispose(){disposed=true;clear();layer.off('loading',loading).off('tileload',ok).off('tileerror',bad).off('load',loaded).off('remove',dispose)}
  layer.on('loading',loading).on('tileload',ok).on('tileerror',bad).on('load',loaded).on('remove',dispose);start();return dispose
 },
 label(s){return ({loading:'carregando…',ready:'imagens recebidas',partial:'carregamento parcial',error:'serviço indisponível',timeout:'tempo de resposta esgotado',empty:'sem imagens nesta vista'})[s]||s}
};

/* Preferências locais */
const prefKey='minerago:brasil:v2:';
function readLocal(key,def){try{const x=JSON.parse(localStorage.getItem(prefKey+key));return x??def}catch{return def}}
function writeLocal(key,value){try{localStorage.setItem(prefKey+key,JSON.stringify(value));return true}catch{return false}}

/* Mapas de fundo */
// Rótulos transparentes: o Leaflet mantém peças do zoom anterior por baixo (feitas para mapas opacos); aqui elas são removidas.
function labelLayer(url,opts={}){const l=L.tileLayer(url,{maxNativeZoom:16,maxZoom:19,pane:'rotulos',...opts});l.on('load',()=>{const z=l._tileZoom;for(const k of Object.keys(l._tiles||{}))if(l._tiles[k].coords.z!==z)l._removeTile(k)});return l}
const BASEMAPS={
 claro:{nome:'Claro',thumb:'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/4/8/5',make:()=>L.layerGroup([L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',{maxNativeZoom:16,maxZoom:19,attribution:'Base © Esri, HERE, Garmin, © OpenStreetMap'}),labelLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}')])},
 ruas:{nome:'Ruas',thumb:'https://tile.openstreetmap.org/4/5/8.png',make:()=>L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'})},
 topo:{nome:'Relevo',thumb:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/4/8/5',make:()=>L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles © Esri'})},
 sat:{nome:'Satélite',thumb:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/4/8/5',make:()=>L.layerGroup([L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Imagens © Esri, Maxar, Earthstar'}),labelLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{maxNativeZoom:19,opacity:.85})]),dark:true}
};
let basemapKey=BASEMAPS[readLocal('basemap','claro')]?readLocal('basemap','claro'):'claro',base=null;
function setBasemap(k){
 if(!BASEMAPS[k])k='claro';basemapKey=k;if(base)map.removeLayer(base);base=BASEMAPS[k].make().addTo(map);
 (base.getLayers?base.getLayers():[base]).forEach(l=>{if(l.options.pane!=='rotulos'&&l.bringToBack)l.bringToBack()});
 document.querySelectorAll('.basemap').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.base===k)));
 writeLocal('basemap',k);if(maskLayer)maskLayer.setStyle(maskStyle());
}
for(const [k,b] of Object.entries(BASEMAPS)){const el=document.createElement('button');el.type='button';el.className='basemap';el.dataset.base=k;el.setAttribute('role','radio');el.innerHTML='<i style="background-image:url('+b.thumb+')"></i>'+safe(b.nome);el.onclick=()=>setBasemap(k);$('basemaps').append(el)}
setBasemap(basemapKey);

/* Dados */
const ONLINE_DATA='https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/dados/';
const LOCAL_DATA='/brasil/dados/';
let dataBase=ONLINE_DATA;
function getUrl(file){return dataBase+file.arquivo+'?sha='+file.sha256.slice(0,16)}
async function getManifest(){
 try{const r=await fetch(ONLINE_DATA+'manifest.json',{cache:'no-store'});if(!r.ok)throw Error('Manifesto remoto indisponível');const m=await r.json();if(m.schema!==1||Object.keys(m.ufs).length!==27)throw Error('Manifesto remoto incompleto');dataBase=ONLINE_DATA;return m}
 catch(e){dataBase=LOCAL_DATA;const r=await fetch(dataBase+'manifest.json',{cache:'no-store'});if(!r.ok)throw e;return r.json()}
}
async function getJSON(file,compressed=false){
 const r=await fetch(getUrl(file));if(!r.ok)throw Error('Arquivo indisponível: '+file.arquivo);
 let b=await r.arrayBuffer();const u=new Uint8Array(b);
 if((!compressed||(u[0]===31&&u[1]===139))&&window.crypto?.subtle){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==file.sha256)throw Error('Arquivo divergente da versão publicada');}
 if(compressed&&u[0]===31&&u[1]===139){if(!window.DecompressionStream)throw Error('Atualize o navegador para ler os dados compactados.');b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()}
 return JSON.parse(new TextDecoder().decode(b));
}

/* Legenda: painel com seções recolhíveis, uma por camada ligada. */
const legendPanel=$('legendDock');
let legendCollapsed=readLocal('legendCollapsed',null);if(legendCollapsed===null)legendCollapsed=isMobile()||map.getSize().x<720;
function applyLegendState(){legendPanel.classList.toggle('collapsed',!!legendCollapsed);$('legendToggle').setAttribute('aria-expanded',String(!legendCollapsed))}
$('legendToggle').onclick=()=>{legendCollapsed=!legendCollapsed;writeLocal('legendCollapsed',legendCollapsed);applyLegendState()};applyLegendState();
// Margens para enquadrar o mapa sem esconder nada atrás da legenda e das ferramentas.
function fitOpts(extra={}){const open=!legendPanel.hidden&&!legendCollapsed&&!isMobile(),w=map.getSize().x,tb=document.querySelector('.maptools, [aria-label="Ferramentas do mapa"]'),right=isMobile()?50:Math.max(76,(tb?.offsetWidth||0)+28);let left=open?legendPanel.offsetWidth+36:36;if(w-left-right<300)left=36;return {paddingTopLeft:[left,36],paddingBottomRight:[right,36],...extra}}
function syncLegendDock(){const n=$('legendBody').querySelectorAll('.lsec').length;legendPanel.hidden=!n;$('legendCount').textContent=n;$('legendCount').hidden=n<2}
function legendSection({key,title,subtitle='',swatch='',onClose=null,closed=false}){
 const sec=document.createElement('section');sec.className='lsec'+(closed?' closed':'');if(key)sec.dataset.theme=key;
 const head=document.createElement('div');head.className='lsec-head';
 head.innerHTML=(swatch?'<i class="swatch" style="'+swatch+'"></i>':'')+'<h3>'+safe(title)+(subtitle?'<small>'+safe(subtitle)+'</small>':'')+'</h3>';
 const tog=document.createElement('button');tog.type='button';tog.className='lsec-toggle';tog.setAttribute('aria-label','Recolher '+title);tog.setAttribute('aria-expanded',String(!closed));tog.innerHTML='<i class="chev"></i>';
 tog.onclick=()=>{const c=sec.classList.toggle('closed');tog.setAttribute('aria-expanded',String(!c));if(key==='processos')processSecClosed=c};head.append(tog);
 if(onClose){const x=document.createElement('button');x.type='button';x.className='lsec-toggle lsec-x';x.setAttribute('aria-label','Desligar '+title);x.title='Desligar camada';x.textContent='×';x.onclick=onClose;head.append(x)}
 const body=document.createElement('div');body.className='lsec-body';sec.append(head,body);
 const setSubtitle=t=>{let s=head.querySelector('h3 small');if(!s){s=document.createElement('small');head.querySelector('h3').append(s)}s.textContent=t};
 return {sec,head,body,setSubtitle};
}
window.IntegraLegend={section:legendSection,sync:syncLegendDock,fitOpts,collapseProcesses(){if(processSecClosed)return;processSecClosed=true;const sec=$('legenda').querySelector('.lsec');if(sec){sec.classList.add('closed');sec.querySelector('.lsec-toggle')?.setAttribute('aria-expanded','false')}}};

/* Máscara fora da UF selecionada */
function maskStyle(){return {stroke:false,fillColor:BASEMAPS[basemapKey].dark?'#0b2619':'#f5f2ec',fillOpacity:BASEMAPS[basemapKey].dark?.5:.62,interactive:false,pane:'mascara'}}
function setMask(uf){
 if(maskLayer){map.removeLayer(maskLayer);maskLayer=null}
 const g=uf&&states?.features.find(f=>f.properties.uf===uf)?.geometry;if(!g)return;
 const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
 const holes=polys.map(p=>p[0].map(c=>[c[1],c[0]]));
 maskLayer=L.polygon([[[-89,-179],[-89,179],[89,179],[89,-179]],...holes],maskStyle()).addTo(map);if(maskStrong)maskLayer.setStyle({fillOpacity:BASEMAPS[basemapKey].dark?.75:.86});
}
let maskStrong=false;
/* Com camada temática ligada, a máscara fica mais forte: o que está fora da UF quase some. */
window.IntegraMask={strong(on){maskStrong=!!on;if(maskLayer)maskLayer.setStyle(on?{fillOpacity:BASEMAPS[basemapKey].dark?.75:.86}:maskStyle())}};

function statesMap(uf=''){
 if(stateLayer)map.removeLayer(stateLayer);
 stateLayer=L.geoJSON(states,{style:f=>{
  const selected=f.properties.uf===uf;
  return {color:uf?(selected?'#12392a':'#8796a8'):'#fff',weight:uf?(selected?2.4:.8):1.2,opacity:uf&&!selected?.6:1,fill:true,fillColor:stateColor(manifest.ufs[f.properties.uf].total),fillOpacity:uf?0:(showTotals?.85:0),interactive:!selected};
 },onEachFeature:(f,l)=>{
  const u=f.properties.uf,m=manifest.ufs[u];
  if(u!==uf){l.bindTooltip('<b>'+safe(m.nome)+'</b><br>'+nf(m.total)+' processos',{sticky:true});
   l.on('mouseover',()=>{if(!uf)l.setStyle({weight:3,color:'#e07b2e'})});l.on('mouseout',()=>{if(!uf)stateLayer.resetStyle(l)});
   l.on('click',()=>{if(!measuring&&!areaMode&&!window.MineraExtra?.isIdentifying()&&u!==current){showView('explore');openUF(u)}})}
 }}).addTo(map);
 setMask(uf);renderProcessLegend();
 const active=uf?stateLayer.getLayers().find(l=>l.feature.properties.uf===uf):stateLayer;
 map.stop();if(active)map.fitBounds(active.getBounds(),uf?fitOpts({maxZoom:8}):{padding:[15,15],maxZoom:5});
}
function fillStateOptions(){
 $('uf').replaceChildren(label('Brasil – todos os estados',''));
 Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')).forEach(([uf,m])=>$('uf').append(label(m.nome+' ('+uf+')',uf)));
}
function nationalList(){
 $('lista').replaceChildren();for(const [uf,m] of Object.entries(manifest.ufs).sort((a,b)=>b[1].total-a[1].total)){
  const b=document.createElement('button');b.className='item ufcard';b.innerHTML='<span class="ufname"><span class="ufsig" style="background:'+stateColor(m.total)+';color:'+(m.total>5000?'#fff':'#12392a')+'">'+uf+'</span><span><b>'+safe(m.nome)+'</b><i>Processos minerários</i></span></span><strong>'+nf(m.total)+'</strong>';b.onclick=()=>openUF(uf);$('lista').append(b)}
 $('mais').hidden=true;
}
function boundsFor(g){if(!g)return null;let a=[Infinity,Infinity,-Infinity,-Infinity];function walk(c){if(typeof c[0]==='number'){a[0]=Math.min(a[0],c[0]);a[1]=Math.min(a[1],c[1]);a[2]=Math.max(a[2],c[0]);a[3]=Math.max(a[3],c[1])}else c.forEach(walk)}walk(g.coordinates);return a}
function opts(id,values,defaultTitle,sorter){$(id).replaceChildren(label(defaultTitle,''));for(const [v,n] of [...values.entries()].sort(sorter||((a,b)=>a[0].localeCompare(b[0],'pt-BR'))))$(id).append(label(nice(v)+' ('+nf(n)+')',v))}
function counts(arr,fn){const m=new Map();arr.forEach(f=>fn(f.properties).forEach(v=>{if(v)m.set(v,(m.get(v)||0)+1)}));return m}
const URL_FILTERS=[['mun','municipio'],['fase','fase'],['sub','substancia'],['uso','uso'],['ano','ano'],['consulta','q'],['ordem','ordem']];
function syncUrl(){const url=new URL(location.href);if(current)url.searchParams.set('uf',current);else url.searchParams.delete('uf');url.searchParams.delete('processo');for(const [id,k] of URL_FILTERS){const v=current?$(id).value:'';if(v&&!(id==='ordem'&&v==='recentes'))url.searchParams.set(k,v);else url.searchParams.delete(k)}if(areaBounds&&!areaGeom&&current)url.searchParams.set('area',areaBounds.toBBoxString().split(',').map(x=>(+x).toFixed(4)).join(','));else url.searchParams.delete('area');history.replaceState(null,'',url)}
// Filtros vindos de um link copiado (?uf=MG&substancia=OURO&fase=…)
function applyParams(){const q=pendingParams;pendingParams=null;if(!q)return;for(const [id,k] of URL_FILTERS){const v=q.get(k);if(v&&[...($(id).options||[{value:v}])].some(o=>o.value===v))$(id).value=v;else if(v&&id==='consulta')$(id).value=v}const a=q.get('area');if(a){const n=a.split(',').map(Number);if(n.length===4&&n.every(Number.isFinite))setArea(L.latLngBounds([n[1],n[0]],[n[3],n[2]]),false)}}
const ORDENS={recentes:(a,b)=>(b.properties.ano||0)-(a.properties.ano||0)||b.properties.p.slice(-4).localeCompare(a.properties.p.slice(-4))||b.properties.p.localeCompare(a.properties.p),antigos:(a,b)=>(a.properties.ano||9999)-(b.properties.ano||9999)||a.properties.p.localeCompare(b.properties.p),area:(a,b)=>(b.properties.area??-1)-(a.properties.area??-1),numero:(a,b)=>a.properties.p.slice(-4).localeCompare(b.properties.p.slice(-4))||a.properties.p.localeCompare(b.properties.p),titular:(a,b)=>String(a.properties.tit||'~').localeCompare(String(b.properties.tit||'~'),'pt-BR')};
function sortFiltered(){filtered.sort(ORDENS[$('ordem').value]||ORDENS.recentes)}
/* Busca por área: dois cliques definem um retângulo */
function clearArea(silent){areaBounds=null;areaGeom=null;if(areaFileLayer){map.removeLayer(areaFileLayer);areaFileLayer=null}if(areaRect){map.removeLayer(areaRect);areaRect=null}$('areaChip').hidden=true;if(!silent&&current)filter()}
function setArea(b,run=true){if(areaRect)map.removeLayer(areaRect);areaBounds=b;areaGeom=null;if(areaFileLayer){map.removeLayer(areaFileLayer);areaFileLayer=null}setText('areaChipTxt','▭ Filtrando pela área desenhada no mapa');areaRect=L.rectangle(b,{pane:'destaque',color:'#e07b2e',weight:2.5,dashArray:'7 5',fill:true,fillOpacity:.06,interactive:false}).addTo(map);$('areaChip').hidden=false;if(run&&current)filter()}
function stopAreaMode(){areaMode=false;areaStart=null;$('areaToggle').setAttribute('aria-pressed','false');map.getContainer().style.cursor='';map.off('mousemove',areaMove)}
function areaMove(e){if(areaStart&&areaRect)areaRect.setBounds(L.latLngBounds(areaStart,e.latlng))}
function startAreaDraw(){if(measuring)$('measureToggle').click();window.MineraExtra?.stopIdentify?.();window.MineraExtra?.closeLayers?.();$('areaPanel').hidden=true;areaMode=true;$('areaToggle').setAttribute('aria-pressed','true');map.getContainer().style.cursor='crosshair';setText('mapStatus','Clique no primeiro canto da área e depois no canto oposto');map.on('mousemove',areaMove)}
$('areaToggle').onclick=()=>{if(areaMode){stopAreaMode();if(!areaBounds&&areaRect){map.removeLayer(areaRect);areaRect=null}setText('mapStatus','Busca por área cancelada');return}const open=$('areaPanel').hidden;window.MineraExtra?.closeLayers?.();if(measuring)$('measureToggle').click();$('areaPanel').hidden=!open;$('areaToggle').setAttribute('aria-pressed',String(open));if(open)$('areaDraw').focus()};
$('areaClose').onclick=()=>{$('areaPanel').hidden=true;$('areaToggle').setAttribute('aria-pressed','false')};
$('areaDraw').onclick=startAreaDraw;
function ufForBounds(b){const c=b.getCenter();return stateLayer?.getLayers().filter(l=>l.getBounds().contains(c)).map(l=>({uf:l.feature.properties.uf,hit:IntegraBR.intersects({type:'Point'},null)||l.feature.geometry&&IntegraBR.intersects(l.feature.geometry,{type:'Polygon',coordinates:[[[c.lng-.001,c.lat-.001],[c.lng+.001,c.lat-.001],[c.lng+.001,c.lat+.001],[c.lng-.001,c.lat-.001]]]})})).sort((x,y)=>y.hit-x.hit)[0]?.uf}
async function useAreaFile(file){const msg=$('areaMsg');msg.textContent='Lendo '+file.name+'…';
 try{const r=await IntegraBR.readAreaFile(file);const geom={type:'MultiPolygon',coordinates:r.features.flatMap(f=>IntegraBR.polysOf(f.geometry))};
  const lay=L.geoJSON({type:'FeatureCollection',features:r.features},{pane:'destaque',interactive:false,style:{color:'#e07b2e',weight:2.5,dashArray:'7 5',fillColor:'#e07b2e',fillOpacity:.12}});const b=lay.getBounds();
  const uf=current&&stateLayer.getLayers().some(l=>l.feature.properties.uf===current&&l.getBounds().intersects(b))?current:ufForBounds(b);
  if(!uf){msg.textContent='A área do arquivo não fica dentro de nenhum estado brasileiro.';return}
  if(uf!==current)await openUF(uf);
  clearArea(true);areaBounds=b;areaGeom=geom;areaFileLayer=lay.addTo(map);$('areaChip').hidden=false;setText('areaChipTxt','▭ Área do arquivo: '+file.name);
  filter();map.fitBounds(b,fitOpts({maxZoom:15}));showView('explore');$('areaPanel').hidden=true;$('areaToggle').setAttribute('aria-pressed','false');
  msg.textContent='';setText('feedback',nf(filtered.length)+(filtered.length===1?' processo toca':' processos tocam')+' a área de '+file.name+' ('+nf(Math.round(IntegraBR.areaHa(geom)))+' ha).');
 }catch(e){msg.textContent='Não foi possível usar o arquivo: '+e.message}}
/* usada pela ferramenta Selecionar (ponto, linha, polígono, círculo) */
window.IntegraUsaArea=async(features,label)=>{
 const geom={type:'MultiPolygon',coordinates:features.flatMap(f=>IntegraBR.polysOf(f.geometry))};
 const lay=L.geoJSON({type:'FeatureCollection',features},{pane:'destaque',interactive:false,style:{color:'#e07b2e',weight:2.5,dashArray:'7 5',fillColor:'#e07b2e',fillOpacity:.12}});const b=lay.getBounds();
 const uf=current&&stateLayer.getLayers().some(l=>l.feature.properties.uf===current&&l.getBounds().intersects(b))?current:ufForBounds(b);
 if(!uf){notice('A seleção não fica dentro de nenhum estado brasileiro.');return 0}
 if(uf!==current)await openUF(uf);
 clearArea(true);areaBounds=b;areaGeom=geom;areaFileLayer=lay.addTo(map);$('areaChip').hidden=false;setText('areaChipTxt','▭ '+label);
 filter();showView('explore');setText('feedback',nf(filtered.length)+(filtered.length===1?' processo selecionado':' processos selecionados')+' · '+label);return filtered.length};
$('areaFile').onchange=e=>{const f=e.target.files[0];if(f)useAreaFile(f);e.target.value=''};
const dz=$('areaDrop');['dragenter','dragover'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.add('over')}));['dragleave','drop'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.remove('over')}));dz.addEventListener('drop',e=>{const f=e.dataTransfer.files[0];if(f)useAreaFile(f)});
map.on('click',async e=>{if(!areaMode)return;if(!areaStart){areaStart=e.latlng;if(areaRect)map.removeLayer(areaRect);areaRect=L.rectangle(L.latLngBounds(e.latlng,e.latlng),{pane:'destaque',color:'#e07b2e',weight:2.5,dashArray:'7 5',fillOpacity:.06,interactive:false}).addTo(map);setText('mapStatus','Agora clique no canto oposto');return}
 const b=L.latLngBounds(areaStart,e.latlng);stopAreaMode();const c=b.getCenter();
 if(!current){const hit=stateLayer?.getLayers().filter(l=>l.getBounds().contains(c)).sort((x,y)=>{const a=x.getBounds(),bb=y.getBounds();return (a.getEast()-a.getWest())*(a.getNorth()-a.getSouth())-(bb.getEast()-bb.getWest())*(bb.getNorth()-bb.getSouth())})[0];if(!hit){setText('mapStatus','Desenhe a área dentro de um estado');if(areaRect){map.removeLayer(areaRect);areaRect=null}return}
  await openUF(hit.feature.properties.uf);map.fitBounds(b,fitOpts({maxZoom:14}))}
 setArea(b);showView('explore');setText('feedback',nf(filtered.length)+' processos na área desenhada.')});
$('areaClear').onclick=()=>clearArea(false);
// Filtro por commodity (vem da aba Commodities)
window.setCommodityFilter=async(nome,subs,uf)=>{commodityFilter={nome,subs};$('commChip').hidden=false;setText('commChipTxt','◆ Commodity: '+nome);if(uf&&uf!==current)await openUF(uf);else filter();setText('feedback',nf(filtered.length)+' processos de '+nome+(current?' em '+manifest.ufs[current].nome:'')+'.')};
$('commClear').onclick=()=>{commodityFilter=null;$('commChip').hidden=true;filter()};
/* Planilha (abre no Excel) e link da consulta */
$('planilha').onclick=()=>{const rows=[['Processo','Titular','Fase','Substância','Uso','Ano','Área (ha)','Municípios','UFs','Último evento','Base SIGMINE']];for(const f of filtered){const p=f.properties;rows.push([p.p,p.tit,nice(p.fase),nice(p.subs),p.uso,p.ano??'',p.area==null?'':String(p.area).replace('.',','),p.mun.join('; '),p.uf.join('; '),p.ev,brdate(manifest.base_anm)])}downloadCSV('unificageo-'+current+'-'+manifest.base_anm+'.csv',rows)};
$('copiarLink').onclick=()=>{syncUrl();navigator.clipboard.writeText(location.href).then(()=>{setText('copiarLink','Link copiado ✓');setTimeout(()=>setText('copiarLink','Copiar link'),2200)}).catch(()=>setText('copiarLink','Copie da barra de endereço'))};
async function openUF(uf,pid=null){
 const token=++seq;clearTimeout(filterTimer);clearTimeout(mapTimer);current=uf;selectedProcess=null;$('layerTotals').disabled=!!uf;$('uf').value=uf;notice('');group.clearLayers();clearMineralLayers();if(marker)map.removeLayer(marker);marker=null;
 all=[];filtered=[];phaseFacet=new Map();$('stateFilters').hidden=!uf;$('exportar').hidden=!uf;$('relatorioBtn').hidden=!uf;$('exportar').disabled=true;['mun','fase','sub','uso','ano','consulta'].forEach(id=>$(id).value='');clearArea(true);$('planilha').hidden=$('copiarLink').hidden=$('listHead').hidden=!uf;setText('feedback','');setText('mapTitle',uf?manifest.ufs[uf].nome:'Visão nacional');
 if(!uf){setText('subtotal',nf(Object.keys(manifest.ufs).length));setText('rotuloTotal','UFs disponíveis');setText('info','Escolha um estado. Processos presentes em mais de uma UF aparecem nas respectivas listas, mas contam uma única vez no Brasil.'+(manifest.sem_uf?' '+nf(manifest.sem_uf)+' sem UF verificável.':'')+(manifest.anomalias_geometria?' '+nf(manifest.anomalias_geometria)+' com alerta geométrico.':''));setText('mapStatus','Clique num estado para ver os processos');statesMap();nationalList();syncUrl();window.MineraExtra?.refreshThemes?.();renderActive();return true}
 setText('rotuloTotal','Processos na seleção');setText('subtotal','…');setText('mapStatus','Carregando poligonais…');$('lista').innerHTML='<p class="empty">Carregando dados de '+safe(manifest.ufs[uf].nome)+'…</p>';
 statesMap(uf);syncUrl();window.MineraExtra?.refreshThemes?.();
 try{
  const data=await getJSON(manifest.ufs[uf],true);if(token!==seq)return false;
  if(!Array.isArray(data.features)||data.features.length!==manifest.ufs[uf].total)throw Error('Dados divergentes do manifesto');
  all=data.features;all.forEach(f=>{f._bounds=boundsFor(f.geometry);const p=f.properties;p._search=clean(p.tit+' '+p.p)+' '+dig(p.p)});
  opts('mun',counts(all,p=>p.mun.filter(m=>m.endsWith('('+uf+')'))),'Todos');opts('fase',counts(all,p=>[p.fase]),'Todas',(a,b)=>phaseRank(a[0])-phaseRank(b[0]));opts('sub',counts(all,p=>[p.subs]),'Todas');opts('uso',counts(all,p=>[p.uso]),'Todos');opts('ano',counts(all,p=>[p.ano?String(p.ano):'']),'Todos',(a,b)=>b[0].localeCompare(a[0]));$('consulta').value='';applyParams();
  filter();syncUrl();checkSaved(all);renderActive();document.dispatchEvent(new CustomEvent('ig:uf',{detail:uf}));if(pid){const f=all.find(x=>x.properties.p===pid);if(f)detail(f,true)}return true
 }catch(e){if(token===seq){notice('Não foi possível carregar esta UF. Tente novamente.');setText('mapStatus','Falha ao carregar');$('lista').textContent='';setText('feedback',e.message)}return false}
}
function filter(){
 if(!current)return;const mun=$('mun').value,fase=$('fase').value,sub=$('sub').value,uso=$('uso').value,ano=$('ano').value,s=clean($('consulta').value.trim()),ab=areaBounds;
 const eligible=all.filter(f=>{const p=f.properties,a=f._bounds;return(!mun||p.mun.includes(mun))&&(!sub||p.subs===sub)&&(!uso||p.uso===uso)&&(!commodityFilter||commodityFilter.subs.has(p.subs))&&(!ano||String(p.ano)===ano)&&(!s||p._search.includes(s))&&(!ab||(a&&a[0]<=ab.getEast()&&a[2]>=ab.getWest()&&a[1]<=ab.getNorth()&&a[3]>=ab.getSouth()&&(!areaGeom||IntegraBR.intersects(f.geometry,areaGeom))))});
 phaseFacet=counts(eligible,p=>[p.fase]);if(fase&&!phaseFacet.has(fase))phaseFacet.set(fase,0);
 filtered=eligible.filter(f=>!fase||f.properties.fase===fase);sortFiltered();page=40;setText('subtotal',nf(filtered.length));setText('info',nf(filtered.length)+' processos filtrados de '+nf(all.length)+' em '+manifest.ufs[current].nome+'.');$('exportar').disabled=!filtered.length;list();draw();renderProcessLegend();syncUrl();renderActive();
}
function list(){
 $('lista').replaceChildren();for(const f of filtered.slice(0,page)){const p=f.properties,b=document.createElement('button');b.className='item';b.innerHTML='<b>'+safe(p.p)+'</b><span class="holder">'+safe(p.tit||'Titular não informado')+'</span><span class="tag" style="'+phaseStyle(p.fase)+'">'+safe(nice(p.fase))+'</span><span>'+safe(nice(p.subs)||'Substância não informada')+' · '+safe(fmtArea(p.area))+'</span><span>'+safe(p.mun.join(', ')||'Município não identificado')+'</span>';b.onclick=()=>detail(f,true);$('lista').append(b)}
 if(!filtered.length)$('lista').innerHTML='<p class="empty">Nenhum processo com esses filtros.</p>';
 $('mais').hidden=page>=filtered.length;
}
function clearMineralLayers(){if(poly)map.removeLayer(poly);poly=null;if(overview){overview.remove();overview=null}}
// Em escala estadual, desenha todos os processos visíveis num único canvas.
function drawOverview(visible){
 const size=map.getSize();const canvas=document.createElement('canvas');const ratio=Math.min(window.devicePixelRatio||1,2);
 canvas.width=Math.max(1,size.x*ratio);canvas.height=Math.max(1,size.y*ratio);canvas.style.cssText='position:absolute;pointer-events:none;width:'+size.x+'px;height:'+size.y+'px';
 L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));map.getPanes().overlayPane.appendChild(canvas);overview=canvas;
 const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);ctx.lineWidth=.65;
 const project=c=>map.latLngToContainerPoint([c[1],c[0]]);
 const ordered=visible.slice().sort((a,b)=>phaseRank(a.properties.fase)-phaseRank(b.properties.fase));
 for(const f of ordered){const col=phaseColor(f.properties.fase),a=f._bounds;if(!a)continue;const p=project([a[0],a[1]]),q=project([a[2],a[3]]);ctx.fillStyle=col;ctx.strokeStyle=phaseBorder(f.properties.fase);
 if(Math.abs(q.x-p.x)<2&&Math.abs(q.y-p.y)<2){ctx.globalAlpha=.9;ctx.fillRect((p.x+q.x)/2-1,(p.y+q.y)/2-1,2.2,2.2);continue}
 const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
 for(const rings of polys){ctx.beginPath();for(const ring of rings){ring.forEach((c,i)=>{const t=project(c);if(i)ctx.lineTo(t.x,t.y);else ctx.moveTo(t.x,t.y)});ctx.closePath()}ctx.globalAlpha=.4;ctx.fill('evenodd');ctx.globalAlpha=.85;ctx.stroke()}
 }ctx.globalAlpha=1;
}
function draw(){
 if(!current)return;clearMineralLayers();
 if(!all.length)return;
 if(!showProcesses){setText('mapStatus','Poligonais desligadas · '+nf(filtered.length)+' na seleção');return}
 const b=map.getBounds(),visible=filtered.filter(f=>{const a=f._bounds;return a&&a[0]<=b.getEast()&&a[2]>=b.getWest()&&a[1]<=b.getNorth()&&a[3]>=b.getSouth()});
 if(visible.length>6500){drawOverview(visible);setText('mapStatus',nf(visible.length)+' processos na vista · aproxime para clicar nas poligonais')}
 else{poly=L.geoJSON(visible,{style:f=>({color:phaseBorder(f.properties.fase),fillColor:phaseColor(f.properties.fase),weight:.9,fillOpacity:.55}),onEachFeature:(f,l)=>{l.bindTooltip('<b>'+safe(f.properties.p)+'</b><br>'+safe(nice(f.properties.fase))+'<br>'+safe(nice(f.properties.subs)),{sticky:true,direction:'top'});l.on('click',()=>{if(!measuring&&!areaMode&&!window.MineraExtra?.isIdentifying())detail(f,false)})}}).addTo(map);setText('mapStatus',nf(visible.length)+' poligonais na vista · '+nf(filtered.length)+' na seleção'+(filtered.some(f=>!f.geometry)?' · '+nf(filtered.filter(f=>!f.geometry).length)+' sem poligonal válida':''))}
}
// Seção da legenda dos processos: totais por UF na visão nacional, fases (clicáveis) na visão estadual.
function renderProcessLegend(){
 const root=$('legenda');root.replaceChildren();
 if(!manifest){root.hidden=true;syncLegendDock();return}
 if(!current){
  if(!showTotals){root.hidden=true;syncLegendDock();return}
  const s=legendSection({title:'Processos por UF',subtitle:nf(manifest.total)+' processos no Brasil'});
  s.body.innerHTML='<div class="choro">'+CHORO.map(c=>'<i style="background:'+c[1]+'"></i>').join('')+'</div><div class="choro-labels"><span>até 1 mil</span><span>5 mil</span><span>10 mil</span><span>20 mil</span><span>+20 mil</span></div><p class="legend-help">Cor = quantidade de processos na UF. Clique num estado para abrir as poligonais.</p>';
  root.append(s.sec);root.hidden=false;syncLegendDock();return;
 }
 const selected=$('fase').value,total=[...phaseFacet.values()].reduce((a,b)=>a+b,0);
 const s=legendSection({key:'processos',closed:processSecClosed&&showProcesses,title:'Fases dos processos · ANM',subtitle:showProcesses?nf(total)+' processos · '+manifest.ufs[current].nome:'Poligonais ocultas (desmarcadas em Camadas)'});
 if(!showProcesses){const b=document.createElement('button');b.className='button legend-reset';b.textContent='Mostrar poligonais';b.onclick=()=>{$('layerProcesses').checked=true;$('layerProcesses').onchange()};s.body.append(b);root.append(s.sec);root.hidden=false;syncLegendDock();return}
 const rows=[...phaseFacet].filter(([,n])=>n>0||selected).sort((a,b)=>phaseRank(a[0])-phaseRank(b[0]));
 for(const [p,n] of rows){const button=document.createElement('button');button.type='button';button.className='legend-item'+(selected&&selected!==p?' dim':'');button.setAttribute('aria-pressed',String(selected===p));button.title=selected===p?'Mostrar todas as fases':'Mostrar só esta fase';button.innerHTML='<i class="legend-symbol" style="background:'+phaseColor(p)+';border-color:'+phaseBorder(p)+'"></i><span>'+safe(nice(p))+'</span><strong>'+nf(n)+'</strong>';button.onclick=()=>{$('fase').value=selected===p?'':p;filter()};s.body.append(button)}
 if(!rows.length){const msg=document.createElement('p');msg.className='lsec-msg';msg.textContent='Sem processos para os filtros atuais.';s.body.append(msg)}
 if(selected){const clear=document.createElement('button');clear.className='button legend-reset';clear.textContent='Mostrar todas as fases';clear.onclick=()=>{$('fase').value='';filter()};s.body.append(clear)}
 else{const note=document.createElement('p');note.className='legend-help';note.textContent='Clique numa fase para filtrar o mapa e a lista.';s.body.append(note)}
 root.append(s.sec);root.hidden=false;syncLegendDock();
}

$('layerTotals').onchange=()=>{showTotals=$('layerTotals').checked;if(!current&&stateLayer)stateLayer.setStyle(f=>({fillOpacity:showTotals?.85:0}));renderProcessLegend()};
$('layerProcesses').onchange=()=>{showProcesses=$('layerProcesses').checked;draw();renderProcessLegend()};
function propsRows(p){return [['Substância',nice(p.subs)],['Uso',p.uso],['Ano do processo',p.ano],['Área principal',fmtArea(p.area)],...(p.disponibilidade?[['Disponibilidade associada',fmtArea(p.disponibilidade.area)]]:[]),['UFs',p.uf.join(', ')||'Não identificada'],['Municípios',p.mun.join(', ')||'Não identificado'],['Último evento',p.ev],['Base ANM',brdate(manifest.base_anm)],['Alertas',p.alertas_dados?.map(a=>nice(String(a).replace(/_/g,' '))).join('; ')||'Sem alerta de consolidação']]}
const carLayerGroup=L.layerGroup().addTo(map);
// CAR (imóveis rurais declarados) que tocam a poligonal do processo
async function carFor(f){if(f._car)return f._car;if(!f.geometry)return f._car=[];return f._car=await IntegraBR.carQuery(f.geometry,f.properties.uf.length?f.properties.uf:[current])}
function carTable(cars){return '<table class="cartable"><thead><tr><th>Código do imóvel (CAR)</th><th>Município</th><th>Área (ha)</th><th>Condição</th></tr></thead><tbody>'+cars.map(c=>{const q=c.properties;return '<tr><td><code>'+safe(q.cod_imovel)+'</code></td><td>'+safe(q.municipio||'—')+'</td><td>'+safe(q.area!=null?nf(Math.round(q.area*100)/100):'—')+'</td><td>'+safe((q.status_imovel==='AT'?'Ativo · ':q.status_imovel?q.status_imovel+' · ':'')+(q.condicao||''))+'</td></tr>'}).join('')+'</tbody></table>'}
function detail(f,zoom){
 const p=f.properties;selectedProcess=f;group.clearLayers();carLayerGroup.clearLayers();const l=L.geoJSON(f,{interactive:false,pane:'destaque',style:{color:'#e07b2e',weight:3.5,fillColor:'#e07b2e',fillOpacity:.3}}).addTo(group);if(p.disponibilidade?.geometry)L.geoJSON(p.disponibilidade.geometry,{interactive:false,pane:'destaque',style:{color:'#986e35',weight:2,dashArray:'6 5',fillOpacity:.12}}).addTo(group);
 if(zoom&&f.geometry&&l.getBounds().isValid())map.fitBounds(l.getBounds(),fitOpts({maxZoom:15}));
 $('fichaC').innerHTML='<p class="mut" style="margin:0 0 2px">Processo minerário · ANM</p><h2>'+safe(p.p)+'</h2><p style="margin:4px 0 0;font-weight:600">'+safe(p.tit||'Titular não informado')+'</p><span class="phasechip" style="'+phaseStyle(p.fase)+'">'+safe(nice(p.fase))+'</span>'+
  '<div class="summarybox"><p><b>'+safe(nice(p.subs)||'Substância não informada')+'</b> · '+safe(fmtArea(p.area))+' · '+safe(p.mun.join(', ')||'Município não identificado')+'</p><p class="mut" style="margin:2px 0 0">Último evento: '+safe(p.ev||'Não informado')+'</p></div>'+
  '<div class="row"><button class="button" id="favDetail"></button><button class="button" id="cmpDetail"></button><button class="button" id="copiarPid">Copiar número</button><button class="button" id="linkPid">Copiar link</button><a class="button primary" href="processo.html?n='+encodeURIComponent(p.p)+'#ppSat" target="_blank" rel="noopener">🛰 Satélite antes e depois ↗</a><a class="button" href="processo.html?n='+encodeURIComponent(p.p)+'" target="_blank" rel="noopener">Ficha completa e nota de risco ↗</a><a class="button" href="dossie.html?n='+encodeURIComponent(p.p)+'" target="_blank" rel="noopener">Relatório em PDF ↗</a><a class="button" href="https://www.gov.br/anm/pt-br/acesso-a-informacao/processos/consulta-a-processos/cadastro-mineiro" target="_blank" rel="noopener">Cadastro Mineiro ↗</a></div>'+
  '<div class="dlbar"><span>Baixar</span><button class="button primary" id="pdfFicha">PDF da ficha</button><button class="button" id="kmlFicha">KML</button><button class="button" id="shpFicha">Shapefile</button><button class="button" id="geoFicha">GeoJSON</button><button class="button" id="csvFicha">Planilha</button></div><p class="mut small" id="dlMsg" role="status">Os arquivos levam junto os imóveis do CAR que tocam o processo.</p>'+
  '<dl>'+propsRows(p).map(([k,v])=>'<dt>'+safe(k)+'</dt><dd>'+safe(v??'—')+'</dd>').join('')+'</dl>'+
  '<section class="extra-block"><h3>CAR · imóveis rurais sobre o processo</h3><div id="carFicha" role="status"><p class="mut">Consultando o SICAR…</p></div></section>'+
  '<div id="extraFicha"></div><p class="mut">Dados cartográficos do SIGMINE; confirme a situação administrativa no Cadastro Mineiro.</p>';
 $('copiarPid').onclick=()=>navigator.clipboard.writeText(p.p).then(()=>{$('copiarPid').textContent='Copiado ✓'}).catch(()=>{$('copiarPid').textContent='Não foi possível copiar'});
 $('linkPid').onclick=()=>{const u=new URL('processo.html',location.href);u.search='';u.searchParams.set('n',p.p);navigator.clipboard.writeText(u.href).then(()=>setText('linkPid','Link copiado ✓')).catch(()=>setText('linkPid',u.href))};
 const withCar=async btn=>{const t=btn.textContent;btn.textContent='Preparando…';btn.disabled=true;let cars=[];try{cars=await carFor(f)}catch{setText('dlMsg','O SICAR não respondeu; o arquivo sai sem os imóveis do CAR.')}btn.textContent=t;btn.disabled=false;return cars};
 const name='unificageo-'+dig(p.p)+'-'+manifest.base_anm;
 $('kmlFicha').onclick=async e=>{const cars=await withCar(e.target);downloadFile(name+'.kml',new Blob([kmlFor([f],cars,p.p)],{type:'application/vnd.google-earth.kml+xml'}))};
 $('geoFicha').onclick=async e=>{const cars=await withCar(e.target);const fs=MineraFerramentas.features([f],manifest.base_anm);cars.forEach(c=>fs.push({type:'Feature',geometry:c.geometry,properties:{tipo:'CAR',processo:p.p,...c.properties}}));downloadFile(name+'.geojson',new Blob([JSON.stringify({type:'FeatureCollection',features:fs})],{type:'application/geo+json'}))};
 $('shpFicha').onclick=async e=>{const cars=await withCar(e.target);await shapeZip(name,[f],cars)};
 $('csvFicha').onclick=async e=>{const cars=await withCar(e.target);const rows=[['Campo','Valor'],['Processo',p.p],['Titular',p.tit],['Fase',nice(p.fase)],...propsRows(p)];if(cars.length){rows.push([],['Imóveis do CAR sobre o processo'],['Código','Município','Área (ha)','Condição','Status','Tipo']);cars.forEach(c=>{const q=c.properties;rows.push([q.cod_imovel,q.municipio,q.area,q.condicao,q.status_imovel,q.tipo_imovel])})}downloadCSV(name+'.csv',rows)};
 $('pdfFicha').onclick=async e=>{const cars=await withCar(e.target);printFicha(f,cars)};
 bindDetail(p);if(window.MineraExtra)window.MineraExtra.detail(f);$('ficha').showModal();
 carFor(f).then(cars=>{if(selectedProcess!==f)return;const box=$('carFicha');if(!box)return;
  if(!cars.length){box.innerHTML='<p class="mut">Nenhum imóvel do CAR encontrado sobre esta poligonal na consulta ao SICAR.</p>';return}
  const tot=cars.reduce((s,c)=>s+(c.properties.area||0),0);
  box.innerHTML='<p class="mut">'+nf(cars.length)+(cars.length===1?' imóvel':' imóveis')+' do CAR tocam o processo ('+nf(Math.round(tot))+' ha declarados no total). Limites declaratórios: não comprovam domínio nem regularidade.</p>'+carTable(cars.slice(0,30))+(cars.length>30?'<p class="mut">Mostrando 30 de '+nf(cars.length)+'. A planilha e os arquivos levam todos.</p>':'')+'<div class="row"><button class="button" id="carShow">Ver no mapa</button><a class="button" href="https://consultapublica.car.gov.br/publico/imoveis/index" target="_blank" rel="noopener">Consulta pública do CAR ↗</a></div>';
  $('carShow').onclick=()=>{carLayerGroup.clearLayers();L.geoJSON({type:'FeatureCollection',features:cars},{pane:'destaque',interactive:false,style:{color:'#c17d22',weight:2,dashArray:'5 4',fillColor:'#c17d22',fillOpacity:.08}}).addTo(carLayerGroup);$('ficha').close();const b=L.featureGroup([...carLayerGroup.getLayers(),...group.getLayers()]).getBounds();if(b.isValid())map.fitBounds(b,fitOpts({maxZoom:15}))};
 }).catch(()=>{const box=$('carFicha');if(box&&selectedProcess===f)box.innerHTML='<p class="mut">O SICAR não respondeu agora. Tente abrir a ficha de novo em instantes.</p>'});
}
function kmlFor(fs,cars,titulo){
 return IntegraBR.kml('UnificaGeo · '+titulo,[{nome:'Processos minerários (ANM/SIGMINE '+brdate(manifest.base_anm)+')',itens:fs.map(f=>{const p=f.properties;return {nome:p.p,geom:f.geometry,cor:phaseColor(p.fase),borda:phaseBorder(p.fase),dados:{Titular:p.tit,Fase:nice(p.fase),'Substância':nice(p.subs),Uso:p.uso,Ano:p.ano,'Área (ha)':p.area,'Municípios':p.mun.join('; '),'Último evento':p.ev}}})},
  ...(cars&&cars.length?[{nome:'Imóveis do CAR (SICAR)',itens:cars.map(c=>({nome:c.properties.cod_imovel,geom:c.geometry,cor:'#c17d22',borda:'#8a5410',dados:{'Município':c.properties.municipio,'Área (ha)':c.properties.area,'Condição':c.properties.condicao,Status:c.properties.status_imovel,Tipo:c.properties.tipo_imovel}}))}]:[])]);
}
const CAR_FIELDS=[['COD_IMOVEL','C',60,0,'cod_imovel'],['PROCESSO','C',12,0,'processo'],['MUNICIPIO','C',80,0,'municipio'],['UF','C',2,0,'uf'],['AREA_HA','N',18,4,'area'],['CONDICAO','C',120,0,'condicao'],['STATUS','C',10,0,'status_imovel'],['TIPO','C',10,0,'tipo_imovel']];
async function shapeZip(name,fs,cars=[]){
 if(!window.JSZip)await IntegraBR.loadJS('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js','JSZip');const z=new JSZip();
 const feats=MineraFerramentas.features(fs,manifest.base_anm).filter(x=>x.geometry);if(feats.length)for(const [ext,v] of Object.entries(MineraFerramentas.shape(feats)))z.file(name+'.'+ext,v);
 if(cars.length){const proc=fs.length===1?fs[0].properties.p:'';const cf=cars.map(c=>({type:'Feature',geometry:c.geometry.type==='MultiPolygon'||c.geometry.type==='Polygon'?c.geometry:null,properties:{...c.properties,processo:proc}})).filter(c=>c.geometry);for(const [ext,v] of Object.entries(MineraFerramentas.shape(cf,CAR_FIELDS)))z.file(name+'-car.'+ext,v)}
 z.file('LEIA-ME.txt','UnificaGeo Brasil. Processos: ANM/SIGMINE, base '+manifest.base_anm+'. SIRGAS 2000 (EPSG:4674). Geometrias simplificadas para consulta; confirme no Cadastro Mineiro.'+(cars.length?'\nImóveis rurais: SICAR (CAR), limites declaratórios consultados em '+new Date().toLocaleDateString('pt-BR')+'; não comprovam domínio nem regularidade.':''));
 downloadFile(name+'.zip',await z.generateAsync({type:'blob',compression:'DEFLATE'}));
}
function downloadCSV(name,rows){const csv='\ufeff'+rows.map(r=>r.map(v=>{v=String(v??'');return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(';')).join('\r\n');downloadFile(name,new Blob([csv],{type:'text/csv;charset=utf-8'}))}
function printFicha(f,cars){IntegraBR.printDoc('Processo '+f.properties.p+' · UnificaGeo',fichaHTML(f,cars))}
function fichaHTML(f,cars){
 const p=f.properties,e=IntegraBR.esc,logo=new URL('logo.svg',location.href).href;
 const map=IntegraBR.svgMap([...cars.map(c=>({geom:c.geometry,stroke:'#c17d22',fill:'#c17d22',fillOpacity:.07,width:1,dash:'4 3'})),...(p.disponibilidade?.geometry?[{geom:p.disponibilidade.geometry,stroke:'#986e35',fill:'#d7c29e',fillOpacity:.25,dash:'6 4'}]:[]),{geom:f.geometry,stroke:phaseBorder(p.fase),fill:phaseColor(p.fase),fillOpacity:.45,width:2.2}]);
 const extra=document.getElementById('extraFicha');const restr=extra?.querySelector('#restrictionResult')?.innerText?.trim(),cfem=extra?.querySelector('#processCFEMResult')?.innerText?.trim();
 return (
 '<div class="top"><img src="'+e(logo)+'" alt=""><b>Unifica<i>Geo</i> Brasil</b><span>Ficha do processo minerário<br>Gerada em '+new Date().toLocaleString('pt-BR')+'</span></div>'+
 '<div class="noprint"><button onclick="print()">Imprimir / salvar PDF</button></div>'+
 '<h1>'+e(p.p)+'</h1><p class="sub"><b>'+e(p.tit||'Titular não informado')+'</b></p><span class="chip"><i style="background:'+phaseColor(p.fase)+'"></i>'+e(nice(p.fase))+'</span>'+
 '<h2>Localização</h2>'+(map||'<p>Sem poligonal válida.</p>')+'<div class="leg"><span><i style="background:'+phaseColor(p.fase)+'"></i>Processo</span>'+(p.disponibilidade?.geometry?'<span><i style="background:#d7c29e"></i>Disponibilidade associada</span>':'')+(cars.length?'<span><i style="background:#c17d2255;border:1px dashed #c17d22"></i>Imóveis do CAR</span>':'')+'</div>'+
 '<h2>Dados do processo</h2><table>'+[['Processo',p.p],['Titular',p.tit],['Fase',nice(p.fase)],...propsRows(p)].map(([k,v])=>'<tr><td class="k">'+e(k)+'</td><td>'+e(v??'—')+'</td></tr>').join('')+'</table>'+
 '<h2>CAR · imóveis rurais sobre o processo</h2>'+(cars.length?'<p class="sub">'+cars.length+' imóvel(is), limites declaratórios do SICAR; não comprovam domínio nem regularidade.</p><table><tr><th>Código do imóvel</th><th>Município</th><th>Área (ha)</th><th>Condição</th></tr>'+cars.map(c=>{const q=c.properties;return '<tr><td>'+e(q.cod_imovel)+'</td><td>'+e(q.municipio)+'</td><td>'+e(q.area!=null?Number(q.area).toLocaleString('pt-BR',{maximumFractionDigits:2}):'—')+'</td><td>'+e(q.condicao||'')+'</td></tr>'}).join('')+'</table>':'<p class="sub">Nenhum imóvel encontrado na consulta ao SICAR.</p>')+
 (restr?'<h2>Triagem territorial</h2><p style="white-space:pre-line">'+e(restr)+'</p>':'')+(cfem?'<h2>CFEM</h2><p style="white-space:pre-line">'+e(cfem)+'</p>':'')+
 '<div class="foot">Fontes: ANM/SIGMINE (base de '+e(brdate(manifest.base_anm))+'), SICAR/CAR e serviços oficiais citados. Geometrias simplificadas para consulta; não substituem a poligonal oficial. Confirme a situação no Cadastro Mineiro da ANM. · '+e(location.origin+location.pathname+'?uf='+(p.uf[0]||'')+'&processo='+encodeURIComponent(p.p))+'</div>');
}
function gisOpen(fs){gisData=fs.slice();setText('gisInfo',nf(fs.length)+' processo(s) · SIGMINE '+brdate(manifest.base_anm)+(fs.some(f=>!f.geometry)?' · O shapefile e o KML incluem somente poligonais válidas; o GeoJSON mantém todos os registros.':''));setText('gisMsg','');$('gis').showModal()}
function downloadFile(name,blob){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),20000)}
async function gisExport(kind){['shp','geo','kmlList'].forEach(id=>$(id).disabled=true);setText('gisMsg','Preparando arquivo…');try{
 await new Promise(r=>setTimeout(r,25));const name='unificageo-'+(gisData.length===1?dig(gisData[0].properties.p):current)+'-'+manifest.base_anm;
 if(kind==='shp')await shapeZip(name,gisData);
 else if(kind==='kml')downloadFile(name+'.kml',new Blob([kmlFor(gisData.filter(f=>f.geometry),[],gisData.length===1?gisData[0].properties.p:(manifest.ufs[current]?.nome||'Brasil'))],{type:'application/vnd.google-earth.kml+xml'}));
 else downloadFile(name+'.geojson',new Blob([JSON.stringify({type:'FeatureCollection',features:MineraFerramentas.features(gisData,manifest.base_anm)})],{type:'application/geo+json'}));
 setText('gisMsg','Arquivo gerado.')
 }catch(e){setText('gisMsg','Não foi possível exportar: '+e.message)}finally{['shp','geo','kmlList'].forEach(id=>$(id).disabled=false)}}
$('uf').onchange=()=>openUF($('uf').value);['mun','fase','sub','uso','ano'].forEach(id=>$(id).onchange=filter);$('ordem').onchange=()=>{page=40;sortFiltered();list();syncUrl()};$('consulta').oninput=()=>{clearTimeout(filterTimer);filterTimer=setTimeout(filter,180)};
$('limpar').onclick=()=>{if(!manifest)return;clearTimeout(filterTimer);['num','mun','fase','sub','uso','ano','consulta'].forEach(id=>$(id).value='');clearArea(true);commodityFilter=null;$('commChip').hidden=true;$('ficha').close();if(current)filter();else openUF('')};$('mais').onclick=()=>{page+=40;list()};$('exportar').onclick=()=>gisOpen(filtered);$('shp').onclick=()=>gisExport('shp');$('geo').onclick=()=>gisExport('geo');$('kmlList').onclick=()=>gisExport('kml');
map.on('moveend',()=>{clearTimeout(mapTimer);mapTimer=setTimeout(()=>{if(!DASH.includes(view))draw()},120)});
function soProcesso(pid,ufs){
 if(!$('layerProcesses').checked){$('layerProcesses').checked=true;showProcesses=true}
 $('consulta').value=pid;filter();const f=all.find(x=>x.properties.p===pid);if(f)detail(f,true);
 $('feedback').innerHTML='Processo encontrado em '+safe(ufs.join(', '))+'. Mostrando só ele no mapa. <button type="button" class="linkbtn" id="verTodos">Ver todos os processos</button>';
 $('verTodos').onclick=()=>{$('consulta').value='';setText('feedback','');filter()}}
$('pesquisaNacional').onsubmit=async e=>{e.preventDefault();const searchSeq=seq,id=dig($('num').value);if(!/^\d{5,10}$/.test(id)){setText('feedback','Digite o número e o ano do processo, por exemplo 861.336/2004.');return} $('find').disabled=true;setText('feedback','Buscando no índice nacional…');try{
 index=index||await getJSON(manifest.indice,true);if(searchSeq!==seq)return;const pid=id.slice(0,-4).padStart(6,'0')+'/'+id.slice(-4);const match=index.find(([p])=>dig(p)===dig(pid));if(!match){setText('feedback','Processo não identificado na base publicada.');return}
 if(!match[1].length){setText('feedback','Processo encontrado, mas sem UF verificável. Consulte a ANM.');if(match[2])detail(match[2],false);return}
 const uf=match[1].includes(current)?current:match[1][0];if(await openUF(uf,match[0]))soProcesso(match[0],match[1])
 }catch(e){if(searchSeq===seq)setText('feedback','Não foi possível consultar o índice nacional.')}finally{$('find').disabled=false}};
let initTries=0,initTimer=null;
async function init(){
 try{manifest=await getManifest();if(manifest.schema!==1||Object.keys(manifest.ufs).length!==27)throw Error('Manifesto nacional incompleto');setTimeout(()=>{if(['home','empresas','alertas','commodities','environment'].includes(view))renderActive()},0);
 states=await getJSON(manifest.mapa);document.querySelector('.topline').classList.add('ok');setText('baseStatus','Base SIGMINE de '+brdate(manifest.base_anm)+' · conferida em '+new Date(manifest.execucao).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})+(dataBase!==ONLINE_DATA?' · cópia local':''));try{$('baseStatus').title='Data da base mais recente publicada pela ANM. A ANM publica em dias úteis (a base de sexta chega no sábado); a base é conferida automaticamente todo dia de manhã.'}catch(e){};setText('total',nf(manifest.total));fillStateOptions();$('uf').disabled=$('find').disabled=false;
 if(manifest.novidades){getJSON(manifest.novidades,true).then(d=>{newsData=d;window.IntegraAlertas?.update();const n=d.dias[0]?.total;if(n){setText('newsCount',n>999?Math.round(n/1000)+' mil':nf(n));$('newsCount').hidden=false}}).catch(()=>{})}
 const q=new URLSearchParams(location.search);const uf=q.get('uf')||'';pendingParams=q;if(!uf&&!q.get('processo')&&!q.get('view'))showView('home');else if(q.get('view'))showView(q.get('view'));await openUF(manifest.ufs[uf]?uf:'',q.get('processo'));const pt=q.get('ponto')&&window.IntegraLeCoord(q.get('ponto'));if(pt)IntegraPonto(pt[0],pt[1],+q.get('raio')||.05)
 }catch(e){console.error(e);setText('baseStatus','Sem conexão com a base nacional');initTries=(initTries||0)+1;$('alerta').hidden=false;$('alerta').innerHTML='Não conseguimos carregar a base nacional agora (conexão ou servidor). Tentando de novo automaticamente em 20 segundos… <button class="button" id="retryInit" type="button">Tentar agora</button>';$('retryInit').onclick=()=>{clearTimeout(initTimer);notice('');init()};setText('mapStatus','Aguardando dados');if(initTries<6)initTimer=setTimeout(()=>{notice('');init()},20000)}
}

/* Salvos, comparação e painéis laterais */
function snapshot(p){return {p:p.p,uf:p.uf,tit:p.tit,fase:p.fase,subs:p.subs,mun:p.mun,area:p.area??null,disp:p.disponibilidade?.area??null,ev:p.ev,base:manifest?.base_anm||''}}
function changes(a,b){return [['fase','Fase'],['tit','Titular'],['ev','Último evento'],['area','Área'],['disp','Disponibilidade associada']].filter(([k])=>a[k]!==b[k]).map(([k,n])=>n+': '+(a[k]??'Não determinado')+' → '+(b[k]??'Não determinado'))}
let saved=readLocal('saved',{}), compared=readLocal('compare',[]), view='explore';
if(!saved||typeof saved!=='object'||Array.isArray(saved))saved={};
if(!Array.isArray(compared))compared=[];
const DASH=['prazos','indicators','commodities','home','empresas','alertas','environment','profile'];function showView(v){const wasDashboard=DASH.includes(view);view=v;document.querySelector('.layout').classList.toggle('dashboard',DASH.includes(v));if(wasDashboard&&!DASH.includes(v)){requestAnimationFrame(()=>{map.invalidateSize();draw()});if(v==='explore')window.IntegraHome?.autoTour()}document.querySelectorAll('.view').forEach(x=>x.hidden=x.id!=='view-'+v);document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-current',String(x.dataset.view===v)));document.querySelector('.side').scrollTop=0;renderActive()}
function updateCounts(){const n=Object.keys(saved).length;setText('savedCount',n);$('savedCount').hidden=!n;setText('compareCount',compared.length);$('compareCount').hidden=!compared.length}
function renderActive(){updateCounts();if(view==='news')renderNews();if(view==='profile')renderProfile();if(view==='saved')renderSaved();if(view==='compare')renderCompare();if(view==='about')renderAbout();if(view==='indicators'&&window.MineraExtra)window.MineraExtra.render();if(view==='commodities'&&window.IntegraCommodities)window.IntegraCommodities.render();if(view==='home'&&window.IntegraHome)window.IntegraHome.render();if(view==='empresas')window.IntegraEmpresas?.render();if(view==='alertas')window.IntegraAlertas?.render();if(view==='prazos')window.IntegraPrazos?.render();if(view==='environment'&&window.MineraExtra)window.MineraExtra.renderEnvironment()}
function bars(entries,fmt=x=>x){if(!entries.length)return '<p class="mut">Sem dados para esta seleção.</p>';const max=Math.max(...entries.map(x=>x[1]),1);return entries.map(([name,n])=>'<div class="barrow"><div class="barlabels"><span>'+safe(fmt(name))+'</span><b>'+nf(n)+'</b></div><div class="bartrack"><div class="barfill" style="width:'+100*n/max+'%"></div></div></div>').join('')}
function ordered(m){return [...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'pt-BR'))}
function renderProfile(){if(!manifest){setText('profileSubtitle','Aguardando a base nacional.');return}const B=IntegraBR;
 if(!current){setText('profileSubtitle','Brasil · base '+brdate(manifest.base_anm));const vals={};Object.entries(manifest.ufs).forEach(([u,m])=>vals[u]=m.total);
  $('profileContent').innerHTML=B.kpis([{main:true,label:'Processos únicos',value:nf(manifest.total)},{label:'UFs disponíveis',value:'27'}])+B.card('Mapa dos processos por UF',B.ufMap(states,vals,{fmt:x=>nf(x)+' processos'}))+B.card('Processos por UF',B.barList(Object.values(manifest.ufs).map(x=>[x.nome,x.total]).sort((a,b)=>b[1]-a[1]),{fmt:nf,max:27}),{note:'Processos interestaduais entram nas listas de cada UF e uma só vez no total nacional.'});
  $('profileContent').querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.onclick=()=>{showView('explore');openUF(p.dataset.uf)});return}
 const fases=[...counts(filtered,p=>[p.fase])].sort((a,b)=>phaseRank(a[0])-phaseRank(b[0])),area=filtered.reduce((s,f)=>s+(f.properties.area||0),0),lavra=filtered.filter(f=>/CONCESSÃO DE LAVRA|LAVRA GARIMPEIRA|LICENCIAMENTO|REGISTRO DE EXTRAÇÃO/.test(f.properties.fase)&&!/REQUERIMENTO/.test(f.properties.fase)).length;
 const anos=[...counts(filtered,p=>[p.ano?String(p.ano):''])].filter(x=>+x[0]>=1990).sort((a,b)=>a[0].localeCompare(b[0]));
 setText('profileSubtitle',manifest.ufs[current].nome+' · '+nf(filtered.length)+' processos na seleção atual');
 $('profileContent').innerHTML=B.kpis([{main:true,label:'Processos na seleção',value:nf(filtered.length)},{label:'Soma das áreas declaradas',value:filtered.some(f=>f.properties.area!=null)?new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(area)+' ha':'—',note:'Inclui sobreposições e áreas interestaduais; não é área efetivamente minerada.'},{label:'Títulos de lavra',value:nf(lavra),note:'concessões, licenciamentos, PLG e registros'},{label:'Substâncias',value:nf(counts(filtered,p=>[p.subs]).size)}])+
  '<section class="indicator-chart"><h3 class="sectiontitle">Fases dos processos</h3><div class="donut"><svg viewBox="0 0 180 180">'+(()=>{const tot=fases.reduce((s,x)=>s+x[1],0)||1;let a=-Math.PI/2,o='';fases.forEach(([k,v])=>{const da=v/tot*Math.PI*2,a2=a+da,L=da>Math.PI?1:0,P=(r,g)=>(90+r*Math.cos(g)).toFixed(2)+' '+(90+r*Math.sin(g)).toFixed(2);o+=fases.length===1?'<circle cx="90" cy="90" r="57" fill="none" stroke="'+phaseColor(k)+'" stroke-width="26"/>':'<path d="M'+P(70,a)+'A70 70 0 '+L+' 1 '+P(70,a2)+'L'+P(44,a2)+'A44 44 0 '+L+' 0 '+P(44,a)+'Z" fill="'+phaseColor(k)+'" stroke="#fff" stroke-width="1.2"><title>'+safe(nice(k)+': '+nf(v))+'</title></path>';a=a2});return o})()+'<text x="90" y="88" text-anchor="middle" class="dc1">'+nf(filtered.length)+'</text><text x="90" y="105" text-anchor="middle" class="dc2">processos</text></svg><ul>'+fases.map(([k,v])=>'<li><i style="background:'+phaseColor(k)+';border:1px solid '+phaseBorder(k)+'"></i><span>'+safe(nice(k))+'</span><b>'+nf(v)+'</b></li>').join('')+'</ul></div></section>'+
  B.card('Processos por ano de protocolo',B.columnChart(anos,{fmt:x=>nf(x)+' processos',fmtAxis:nf}),{wide:true})+
  B.card('Principais substâncias',B.barList(ordered(counts(filtered,p=>[p.subs])).map(([k,v])=>[nice(k),v]),{fmt:nf,max:12}))+
  B.card('Municípios com mais processos',B.barList(ordered(counts(filtered,p=>p.mun.filter(m=>m.endsWith('('+current+')')))),{fmt:nf,max:12}),{note:'Um processo pode abranger vários municípios.'})}
function checkSaved(features){let dirty=false;const lookup=new Map(features.map(f=>[f.properties.p,f.properties]));Object.values(saved).forEach(item=>{const p=lookup.get(item.p);if(!p)return;const latest=snapshot(p);item.latest=latest;item.delta=changes(item,latest);dirty=true});if(dirty)writeLocal('saved',saved)}
function bindDetail(p){const refresh=()=>{setText('favDetail',saved[p.p]?'★ Salvo':'☆ Salvar');setText('cmpDetail',compared.some(x=>x.p===p.p)?'Remover da comparação':'Comparar')};refresh();$('favDetail').onclick=()=>{if(saved[p.p])delete saved[p.p];else saved[p.p]=snapshot(p);if(!writeLocal('saved',saved))notice('Não foi possível gravar no armazenamento do navegador.');refresh();renderActive()};$('cmpDetail').onclick=()=>{const i=compared.findIndex(x=>x.p===p.p);if(i>=0)compared.splice(i,1);else if(compared.length<3)compared.push(snapshot(p));else{setText('cmpDetail','Limite de 3 processos');return}writeLocal('compare',compared);refresh();renderActive()}}
async function openStored(item){showView('explore');$('num').value=item.p;if(!$('find').disabled)$('pesquisaNacional').requestSubmit()}
function renderSaved(){const root=$('savedContent');root.replaceChildren();if(!Object.keys(saved).length){root.innerHTML='<p class="empty">Nenhum processo salvo. Abra uma ficha e selecione Salvar.</p>';return}Object.values(saved).forEach(item=>{const el=document.createElement('article');el.className='snapshot';el.innerHTML='<h3>'+safe(item.p)+'</h3><p>'+safe(item.tit)+'</p><span class="tag" style="'+phaseStyle(item.fase)+'">'+safe(nice(item.fase))+'</span><p>'+safe((item.uf||[]).join(', '))+' · base ao salvar: '+safe(brdate(item.base))+'</p>'+(item.delta?.length?'<div class="notice"><b>Alterações identificadas</b><p>'+item.delta.map(safe).join('</p><p>')+'</p></div>':'')+'<div class="row"><button class="button primary" data-action="open">Abrir processo</button><button class="button" data-action="remove">Remover</button>'+(item.delta?.length?'<button class="button" data-action="accept">Marcar como visto</button>':'')+'</div>';el.querySelector('[data-action=open]').onclick=()=>openStored(item);el.querySelector('[data-action=remove]').onclick=()=>{delete saved[item.p];writeLocal('saved',saved);renderActive()};const ack=el.querySelector('[data-action=accept]');if(ack)ack.onclick=()=>{saved[item.p]=item.latest;writeLocal('saved',saved);renderActive()};root.append(el)})}
function renderCompare(){const root=$('compareContent');root.replaceChildren();if(!compared.length){root.innerHTML='<p class="empty">Nenhum processo selecionado. Abra uma ficha e selecione Comparar.</p>';return}
 const wrap=document.createElement('div');wrap.className='comparegrid';const rows=[['Titular',p=>p.tit],['UF',p=>(p.uf||[]).join(', ')],['Fase',p=>nice(p.fase)],['Substância',p=>nice(p.subs)],['Área',p=>fmtArea(p.area)],['Disponibilidade',p=>fmtArea(p.disp)],['Municípios',p=>(p.mun||[]).join(', ')],['Último evento',p=>p.ev],['Base consultada',p=>brdate(p.base)]];
 wrap.innerHTML='<table><thead><tr><th>Dados do processo</th>'+compared.map(p=>'<th>'+safe(p.p)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([k,f])=>'<tr><td>'+safe(k)+'</td>'+compared.map(p=>'<td>'+safe(f(p)||'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';root.append(wrap);compared.forEach((p,i)=>{let d=document.createElement('div');d.className='snapshot';d.innerHTML='<h3>'+safe(p.p)+'</h3><div class="row"><button class="button" data-action="open">Abrir</button><button class="button" data-action="remove">Remover</button></div>';d.querySelector('[data-action=open]').onclick=()=>openStored(p);d.querySelector('[data-action=remove]').onclick=()=>{compared.splice(i,1);writeLocal('compare',compared);renderActive()};root.append(d)});let p=document.createElement('p');p.className='mut';p.textContent='Comparação de registros nas datas indicadas; abra as fichas para consultar a publicação mais recente.';root.append(p)}
function renderAbout(){if(!manifest)return;
 const ex=(t,d)=>'<span class="sobre-ex">'+safe(d)+'</span>';
 const facts=[['Processos únicos',manifest.total,'Cada número de processo da ANM conta uma vez.'],['Polígonos no mapa',manifest.poligonos,'Um processo pode ter mais de um polígono (áreas separadas).'],['Áreas indeterminadas',manifest.areas_indeterminadas,'Área oficial não informada ou impossível de determinar com segurança (por exemplo, registros sobrepostos).'],['Polígonos com alerta',manifest.anomalias_geometria,'Geometria fora do Brasil ou malformada na origem; aparece isolada.'],['Sem estado verificável',manifest.sem_uf,'O polígono não cai em nenhum estado do IBGE.'],['Sem município',manifest.sem_municipio,'Em geral, áreas no mar ou em ilhas.']];
 const conf=window.__conf;
 const link=(href,ic,t,d)=>'<a class="hitem" href="'+href+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+ic+'</svg><b>'+safe(t)+'</b><span>'+safe(d)+'</span></a>';
 const I={rel:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',cal:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M8 16h2M12 16h2"/>',geo:'<path d="M3 18c3-2 5-2 9 0s6 2 9 0M3 13c3-2 5-2 9 0s6 2 9 0M3 8c3-2 5-2 9 0s6 2 9 0"/>',gps:'<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',guia:'<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/>',ok:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',coord:'<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',lei:'<path d="M12 3v18M5 7h14M7 7l-3 7h6zM17 7l-3 7h6z"/>'};
 $('aboutContent').innerHTML=
 '<p class="sobre-lead">O UnificaGeo Brasil junta, num só lugar, os dados públicos sobre mineração no Brasil: processos da ANM, geologia, áreas protegidas, barragens, arrecadação, água, comércio exterior e satélite. O SIGMINE é consultado diariamente; as demais fontes têm periodicidades próprias e datas de referência distintas. Não é um serviço oficial: use para consultar e fazer triagem, e confirme na fonte antes de decidir.</p>'+
 '<div class="sobre-cards"><section class="sobre-card"><h3>Atualização</h3><p><b>Base SIGMINE de '+safe(brdate(manifest.base_anm))+'</b></p><p class="mut small">Conferida em '+new Date(manifest.execucao).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})+'. A ANM publica a base em dias úteis; a base é conferida automaticamente todo dia de manhã e mantém a última base válida se a fonte falhar.</p><a href="status.html">Situação das atualizações →</a></section>'+
 '<section class="sobre-card" id="sobreConf"><h3>Conferência dos números</h3><p class="mut small">'+(conf?'<b>'+conf.resumo.ok+' de '+conf.checagens.length+'</b> checagens conferem com as fontes oficiais (polígonos da ANM, CFEM anual, RAL e arquivos entre si). Conferido em '+new Date(conf.gerado).toLocaleDateString('pt-BR')+'.':'Carregando…')+'</p><a href="status.html#conferencia">Ver o que é conferido →</a></section></div>'+
 '<h3 class="sectiontitle">A base em números</h3><div class="datafacts">'+facts.map(([k,n,d])=>'<div class="stat"><b>'+nf(n??0)+'</b><span>'+safe(k)+'</span>'+ex(k,d)+'</div>').join('')+'</div><p class="mut small">Limites de estados e municípios: IBGE '+safe(manifest.malha_ibge)+'.</p>'+
 '<h3 class="sectiontitle">Ferramentas e páginas</h3><div class="sobre-links">'+
  link('boletim.html',I.rel,'Boletim mensal','Resumo do mês, com PDF e planilha')+link('dossie.html',I.rel,'Dossiê de diligência','Relatório em PDF de até 25 processos')+link('viabilidade.html',I.cal,'Calculadora de viabilidade','Receita, CFEM, frete, VPL e TIR')+link('favorabilidade.html',I.geo,'Mapa de favorabilidade','Geologia parecida com a das minas')+link('coordenadas.html',I.coord,'Conversor de coordenadas','Graus, GMS e UTM; SIRGAS, SAD69 e Córrego Alegre; em lote')+link('campo.html',I.gps,'App de campo','GPS sem internet')+link('guia.html',I.guia,'Guia do regime minerário','Regimes, fases, prazos e glossário')+link('status.html',I.ok,'Atualizações e conferência','Quando cada base foi atualizada')+link('termos.html',I.lei,'Termos de uso e privacidade','Limites, LGPD e contato')+'</div>'+
 '<h3 class="sectiontitle">Fases e cores</h3><p class="mut small">As cores das poligonais seguem a legenda oficial do SIGMINE (ANM).</p><div class="sobre-fases">'+PHASE_ORDER.map(p=>'<div class="legend-item static"><i class="legend-symbol" style="background:'+phaseColor(p)+';border-color:'+phaseBorder(p)+'"></i><span>'+safe(nice(p))+'</span></div>').join('')+'</div>'+
 '<h3 class="sectiontitle">Fontes oficiais</h3><div class="abouttext"><p><a href="https://dadosabertos.anm.gov.br/SIGMINE/PROCESSOS_MINERARIOS/" target="_blank" rel="noopener">ANM · SIGMINE</a>: polígonos e dados dos processos.</p><p><a href="https://dadosabertos.anm.gov.br/SCM/microdados/" target="_blank" rel="noopener">ANM · Cadastro Mineiro</a>: eventos, prazos, exigências, multas e titulares.</p><p><a href="https://geo.anm.gov.br/arcgis/rest/services/SIGMINE" target="_blank" rel="noopener">Serviços geográficos da ANM</a> e <a href="https://p3mgeo.sgb.gov.br/" target="_blank" rel="noopener">SGB · P3M</a>: camadas do mapa.</p><p><a href="https://www.ibge.gov.br/geociencias/organizacao-do-territorio/malhas-territoriais.html" target="_blank" rel="noopener">IBGE</a>: limites de estados e municípios.</p><p class="mut small">Cada página e cada ficha citam as demais fontes (INPE, ANA, Receita Federal, CGU, Banco Central, Banco Mundial, Copernicus).</p><p class="mut small">Um processo minerário não é necessariamente uma mina em operação. Confirme a situação, as licenças e a poligonal oficial nos órgãos competentes.</p></div>';
 if(!conf)fetch('conferencia.json?'+Date.now()).then(r=>r.ok?r.json():null).then(c=>{if(c){window.__conf=c;if(view==='about')renderAbout()}}).catch(()=>{});
}

/* Novidades nacionais (diferença diária gerada pelo robô) */
const NEWS_TYPES=[['','Tudo'],['novo','Novos'],['fase','Mudança de fase'],['titular','Mudança de titular'],['evento','Novo evento'],['saiu','Saíram da base']];
let newsData=null,newsType='',newsPage=50;
async function renderNews(){
 const root=$('newsContent');
 if(!manifest){root.innerHTML='<p class="mut">Aguardando a base nacional.</p>';return}
 if(!manifest.novidades){$('newsDay').replaceChildren(label('—',''));root.innerHTML='<div class="notice">As novidades começam a aparecer depois da próxima atualização diária: a primeira comparação precisa de duas bases publicadas. Volte amanhã.</div>';return}
 try{newsData=newsData||await getJSON(manifest.novidades,true)}catch(e){root.innerHTML='<p class="notice">Não foi possível carregar as novidades agora.</p>';return}
 if($('newsUF').options.length===1)Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')).forEach(([u,m])=>$('newsUF').append(label(m.nome,u)));
 if(!$('newsDay').options.length||$('newsDay').options[0].value===''){$('newsDay').replaceChildren(...newsData.dias.map(d=>label(brdate(d.data)+' · '+nf(d.total)+' mudanças'+(d.anterior?' (desde '+brdate(d.anterior)+')':''),d.data)));if(current)$('newsUF').value=current}
 const day=newsData.dias.find(d=>d.data===$('newsDay').value)||newsData.dias[0];if(!day){root.innerHTML='<p class="mut">Sem registros.</p>';return}
 const uf=$('newsUF').value,q=clean($('newsQ').value.trim());
 const mine=$('newsMine').checked&&window.IntegraAlertas;
 const semUF=day.itens.filter(i=>(!mine||IntegraAlertas.matches(i))&&(!q||clean([i.p,i.ti,i.s,(i.m||[]).join(' '),i.f].join(' ')).includes(q)||dig(i.p).includes(dig(q))&&dig(q).length>3));
 const base=semUF.filter(i=>!uf||i.uf.includes(uf));
 newsSummary(day,semUF,base,uf);
 const cnt=new Map();base.forEach(i=>cnt.set(i.t,(cnt.get(i.t)||0)+1));
 $('newsTypes').replaceChildren(...NEWS_TYPES.map(([k,t])=>{const b=document.createElement('button');b.type='button';b.setAttribute('aria-pressed',String(newsType===k));b.innerHTML=safe(t)+' <b>'+nf(k?cnt.get(k)||0:base.length)+'</b>';b.onclick=()=>{newsType=k;newsPage=50;renderNews()};return b}));
 const rows=base.filter(i=>!newsType||i.t===newsType);
 root.replaceChildren();
 if(day.truncado){const n=document.createElement('p');n.className='notice';n.textContent='Dia com volume atípico: mostrando os primeiros '+nf(day.itens.length)+' de '+nf(day.total)+' registros.';root.append(n)}
 for(const i of rows.slice(0,newsPage)){const b=document.createElement('button');b.type='button';b.className='newsitem';
  const lbl={novo:'Novo',fase:'Fase',titular:'Titular',evento:'Evento',saiu:'Saiu'}[i.t];
  b.innerHTML='<div class="nhead"><b>'+safe(i.p)+'</b><span class="ntype t-'+i.t+'">'+lbl+'</span></div><p class="holder">'+safe(i.ti||'Titular não informado')+'</p>'+
   (i.t==='fase'?'<div class="change"><span class="tag" style="'+phaseStyle(i.fa)+'">'+safe(nice(i.fa))+'</span>→<span class="tag" style="'+phaseStyle(i.f)+'">'+safe(nice(i.f))+'</span></div>':'<span class="tag" style="'+phaseStyle(i.f)+'">'+safe(nice(i.f))+'</span>')+
   (i.t==='titular'?'<p>Antes: '+safe(i.ta||'não informado')+'</p>':'')+
   '<p>'+safe(nice(i.s)||'Substância não informada')+' · '+safe((i.m||[]).join(', ')||i.uf.join(', '))+'</p>'+(i.e&&i.t!=='saiu'?'<p>'+safe(i.e)+'</p>':'');
  b.onclick=()=>{if(i.t==='saiu'){setText('feedback','');b.querySelector('.nhead').insertAdjacentHTML('afterend','<p class="mut">Este processo saiu da base ativa do SIGMINE e não está mais no mapa.</p>');b.onclick=null;return}showView('explore');openUF(i.uf.includes(current)?current:i.uf[0],i.p)};root.append(b)}
 if(!rows.length)root.innerHTML='<p class="empty">Nenhuma mudança com esses filtros.</p>';
 if(rows.length>newsPage){const m=document.createElement('button');m.className='button wide';m.textContent='Mostrar mais ('+nf(rows.length-newsPage)+')';m.onclick=()=>{newsPage+=50;renderNews()};root.append(m)}
}
function newsSummary(day,semUF,base,uf){
 const B=IntegraBR,el=$('newsSummary');if(!B)return;
 const porUF=new Map();semUF.forEach(i=>i.uf.forEach(u=>porUF.set(u,(porUF.get(u)||0)+1)));
 const porSub=new Map();base.forEach(i=>{const s=nice(i.s)||'Não informada';porSub.set(s,(porSub.get(s)||0)+1)});
 const serie=newsData.dias.slice(0,30).reverse().map(d=>[brdate(d.data).slice(0,5),d.total]);
 const feed=uf?uf+'.xml':'brasil.xml';
 el.innerHTML='<details class="newssum" open><summary>Resumo de '+brdate(day.data)+' · '+nf(base.length)+(base.length===1?' mudança':' mudanças')+(uf?' em '+safe(manifest.ufs[uf]?.nome||uf):'')+'</summary>'+
  (serie.length>1?B.card('Mudanças por atualização',B.lineChart(serie,{fmt:nf,height:170,highlight:brdate(day.data).slice(0,5)})):'')+
  (uf?'':B.card('Estados com mais mudanças',B.barList([...porUF].map(([u,n])=>[manifest.ufs[u]?.nome||u,n]).sort((a,b)=>b[1]-a[1]),{fmt:nf,max:8}),{note:'Toque num estado da lista de filtros para ver só ele.'}))+
  B.card('Substâncias com mais mudanças',B.barList([...porSub].sort((a,b)=>b[1]-a[1]),{fmt:nf,max:8}))+
  '<p class="rssline"><a href="/brasil/rss/'+feed+'" target="_blank" rel="noopener">Assinar por RSS: '+safe(uf?manifest.ufs[uf]?.nome||uf:'Brasil')+'</a> · <button type="button" class="linkbtn" data-view-go="alertas">Configurar alertas</button></p></details>';
 el.querySelector('[data-view-go]').onclick=()=>showView('alertas');
}
$('newsMine').onchange=()=>{newsPage=50;renderNews()};
$('newsDay').onchange=$('newsUF').onchange=()=>{newsPage=50;renderNews()};let newsTimer;$('newsQ').oninput=()=>{clearTimeout(newsTimer);newsTimer=setTimeout(()=>{newsPage=50;renderNews()},200)};
document.querySelectorAll('[data-view]').forEach(x=>x.onclick=()=>showView(x.dataset.view));
let fontScale=Number(readLocal('fontScale',1))||1;
function setScale(s){fontScale=Math.max(.9,Math.min(1.25,s));document.documentElement.style.setProperty('--ui-scale',fontScale);writeLocal('fontScale',fontScale);map.invalidateSize()}
$('fontMinus').onclick=()=>setScale(fontScale-.05);$('fontPlus').onclick=()=>setScale(fontScale+.05);
const escuro=readLocal('escuro',false);document.body.classList.toggle('escuro',escuro);if($('temaEscuro')){$('temaEscuro').setAttribute('aria-pressed',String(!!escuro));$('temaEscuro').onclick=()=>{const st=document.body.classList.toggle('escuro');$('temaEscuro').setAttribute('aria-pressed',String(st));writeLocal('escuro',st);try{localStorage.setItem('integrageo:escuro',st?'1':'0')}catch{}}}
const contrast=readLocal('contrast',false);document.body.classList.toggle('highcontrast',contrast);$('contraste').setAttribute('aria-pressed',String(!!contrast));$('contraste').onclick=()=>{const state=document.body.classList.toggle('highcontrast');$('contraste').setAttribute('aria-pressed',String(state));writeLocal('contrast',state)};
document.documentElement.style.setProperty('--ui-scale',fontScale);
window.IntegraNews=()=>newsData?.dias?.[0];
$('relatorioBtn').onclick=$('areaRelatorio').onclick=()=>window.IntegraRelatorio?.gerar();
// Aviso discreto (também lido por leitores de tela)
const toastEl=document.createElement('div');toastEl.className='toast';toastEl.setAttribute('role','status');toastEl.setAttribute('aria-live','polite');document.body.append(toastEl);
window.igToast=t=>{toastEl.textContent=t;toastEl.classList.add('on');clearTimeout(toastEl._t);toastEl._t=setTimeout(()=>toastEl.classList.remove('on'),6000)};
$('comoUsar').onclick=()=>{showView('explore');setTimeout(()=>window.IntegraHome?.startTour(),300)};
$('mapHome').onclick=()=>{if(manifest){showView('explore');openUF('')}};

/* Medição */
let measuring=false,measurePoints=[];const measureLayer=L.layerGroup().addTo(map);
function measureRender(){measureLayer.clearLayers();measurePoints.forEach(p=>L.circleMarker(p,{radius:4,color:'#12392a',fillColor:'#fff',fillOpacity:1,interactive:false}).addTo(measureLayer));if(measurePoints.length>=2)L.polyline(measurePoints,{color:'#12392a',dashArray:'5 5',interactive:false}).addTo(measureLayer);let length=0;for(let i=1;i<measurePoints.length;i++)length+=map.distance(measurePoints[i-1],measurePoints[i]);let msg=measurePoints.length<2?'Clique no mapa para marcar pontos.':(length>=1000?(length/1000).toLocaleString('pt-BR',{maximumFractionDigits:2})+' km':nf(Math.round(length))+' m')+' de distância';if(measurePoints.length>=3){L.polygon(measurePoints,{color:'#12392a',fillOpacity:.12,interactive:false}).addTo(measureLayer);const rad=Math.PI/180,R=6378137;let a=0;for(let i=0;i<measurePoints.length;i++){const p=measurePoints[i],q=measurePoints[(i+1)%measurePoints.length];a+=(q.lng-p.lng)*rad*(2+Math.sin(p.lat*rad)+Math.sin(q.lat*rad))}const area=Math.abs(a*R*R/2);msg+=' · área aproximada '+nf(Math.round(area/100)/100)+' ha'}setText('measureValue',msg)}
$('measureToggle').onclick=()=>{measuring=!measuring;if(measuring&&areaMode)stopAreaMode();if(measuring&&window.MineraExtra){window.MineraExtra.closeLayers();window.MineraExtra.stopIdentify();}$('measureToggle').setAttribute('aria-pressed',String(measuring));$('measurePanel').hidden=!measuring;map.getContainer().style.cursor=measuring?'crosshair':'';if(!measuring){measurePoints=[];measureRender()}};map.on('click',e=>{if(measuring){measurePoints.push(e.latlng);measureRender()}});$('measureUndo').onclick=()=>{measurePoints.pop();measureRender()};$('measureClear').onclick=()=>{measurePoints=[];measureRender()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('areaPanel').hidden){$('areaClose').click();$('areaToggle').focus()}if(areaMode)$('areaToggle').click();if(!$('layerPanel').hidden)window.MineraExtra?.closeLayers();if(measuring)$('measureToggle').click()}});
/* Contato, contador de visitas (GoatCounter, sem cookies) e VLibras — iguais ao Minera GO */
const CONTATO_EMAIL='francisco.neto@goias.gov.br';
$('faleConosco').onclick=()=>{location.href='mailto:'+CONTATO_EMAIL+'?subject='+encodeURIComponent('[UnificaGeo Brasil] Contato')+'&body='+encodeURIComponent('Página: '+location.href+'\n\nEscreva sua mensagem, sugestão ou o erro que encontrou:\n')};
if(location.hostname.endsWith('github.io')){const s=document.createElement('script');s.async=true;s.src='https://gc.zgo.at/count.js';s.dataset.goatcounter='https://minerago.goatcounter.com/count';document.head.appendChild(s);
 const d=document.createElement('div');d.setAttribute('vw','');d.className='enabled';d.innerHTML='<div vw-access-button class="active"></div><div vw-plugin-wrapper><div class="vw-plugin-top-wrapper"></div></div>';document.body.appendChild(d);
 const v=document.createElement('script');v.src='https://vlibras.gov.br/app/vlibras-plugin.js';v.onload=()=>{try{new window.VLibras.Widget('https://vlibras.gov.br/app');if(document.readyState==='complete')window.dispatchEvent(new Event('load'))}catch(e){}
  // O botão do VLibras fica no meio da tela, em cima das ferramentas do mapa: desce para o canto inferior.
  let n=0;const t=setInterval(()=>{const r=document.getElementById('vlibras-access-wrapper')?.shadowRoot;if(r||++n>40){clearInterval(t);if(r){const st=document.createElement('style');st.textContent='#vlibras-access{top:auto!important;bottom:84px!important}';r.append(st)}}},250)};v.onerror=()=>d.remove();document.head.appendChild(v)}
updateCounts();init();
document.addEventListener('click',e=>{document.querySelectorAll('details.navmais[open]').forEach(d=>{if(!d.contains(e.target))d.open=false})});

/* Busca por coordenada: "lat, lon" em graus decimais (ponto ou vírgula decimal) → o que há naquele ponto */
window.IntegraLeCoord=t=>{t=String(t).trim();if(!/^[\s\d.,;°+-]+$/.test(t))return null;let n=t.match(/-?\d+(?:[.,]\d+)?/g);if(!n||n.length!==2){n=t.match(/-?\d+(?:\.\d+)?/g);if(!n||n.length!==2)return null}
 const [a,b]=n.map(x=>+x.replace(',','.'));const ok=(la,lo)=>la>=-34.5&&la<=6&&lo>=-75&&lo<=-28;return ok(a,b)?[a,b]:ok(b,a)?[b,a]:null};
let pontoMk=null;
window.IntegraPonto=async(lat,lon,r=.05)=>{const kLat=110.574,kLon=111.32*Math.cos(lat*Math.PI/180),ring=[];for(let i=0;i<=32;i++){const a=2*Math.PI*i/32;ring.push([lon+r*Math.cos(a)/kLon,lat+r*Math.sin(a)/kLat])}
 showView('explore');const n=await window.IntegraUsaArea([{type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[ring]}}],'Ponto '+lat.toFixed(5)+', '+lon.toFixed(5));
 if(pontoMk)map.removeLayer(pontoMk);pontoMk=L.marker([lat,lon],{pane:'destaque'}).addTo(map).bindPopup('<b>Ponto '+lat.toLocaleString('pt-BR',{maximumFractionDigits:5})+', '+lon.toLocaleString('pt-BR',{maximumFractionDigits:5})+'</b><br>'+(n?nf(n)+(n===1?' processo minerário cobre':' processos minerários cobrem')+' este ponto (veja a lista).':'Nenhum processo minerário cobre este ponto.')+'<br><span class="small mut">Ligue camadas (geologia, áreas protegidas, CAR) e clique no ponto para ver o resto.</span>').openPopup();
 const vai=()=>map.setView([lat,lon],14);vai();setTimeout(vai,900);setTimeout(()=>pontoMk?.openPopup(),950)};

