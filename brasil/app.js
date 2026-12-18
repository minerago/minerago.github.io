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
const CHORO=[[1000,'#e3f0eb','Até 1.000'],[5000,'#a9d3c3','1.001 a 5.000'],[10000,'#5fa58c','5.001 a 10.000'],[20000,'#2f7a64','10.001 a 20.000'],[Infinity,'#14403a','Mais de 20.000']];
const stateColor=n=>CHORO.find(c=>n<=c[0])[1];
const isMobile=()=>matchMedia('(max-width:760px)').matches;

let map=L.map('map',{preferCanvas:true,zoomControl:false}).setView([-14,-54],4);
L.control.zoom({position:'topleft',zoomInTitle:'Aproximar',zoomOutTitle:'Afastar'}).addTo(map);
L.control.scale({imperial:false,position:'bottomright'}).addTo(map);
map.createPane('mascara');map.getPane('mascara').style.zIndex=360;map.getPane('mascara').style.pointerEvents='none';
map.createPane('rotulos');map.getPane('rotulos').style.zIndex=430;map.getPane('rotulos').style.pointerEvents='none';
map.createPane('destaque');map.getPane('destaque').style.zIndex=450;map.getPane('destaque').style.pointerEvents='none';

let areaBounds=null,areaRect=null,areaMode=false,areaStart=null,pendingParams=null,processSecClosed=false,showTotals=true,showProcesses=true,overview=null,phaseFacet=new Map(),maskLayer=null;
let manifest=null,states=null,stateLayer=null,poly=null,all=[],filtered=[],current='',page=40,seq=0,index=null,marker=null,selectedProcess=null,gisData=[],filterTimer=null,mapTimer=null;
const group=L.layerGroup().addTo(map);
function label(name,value){const o=document.createElement('option');o.textContent=name;o.value=value;return o}
function setText(id,t){$(id).textContent=t}
function notice(t){$('alerta').hidden=!t;setText('alerta',t||'')}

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
function fitOpts(extra={}){const open=!legendPanel.hidden&&!legendCollapsed&&!isMobile(),w=map.getSize().x,right=isMobile()?50:76;let left=open?legendPanel.offsetWidth+36:36;if(w-left-right<300)left=36;return {paddingTopLeft:[left,36],paddingBottomRight:[right,36],...extra}}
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
function maskStyle(){return {stroke:false,fillColor:BASEMAPS[basemapKey].dark?'#0b2420':'#f4f6f5',fillOpacity:BASEMAPS[basemapKey].dark?.5:.62,interactive:false,pane:'mascara'}}
function setMask(uf){
 if(maskLayer){map.removeLayer(maskLayer);maskLayer=null}
 const g=uf&&states?.features.find(f=>f.properties.uf===uf)?.geometry;if(!g)return;
 const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
 const holes=polys.map(p=>p[0].map(c=>[c[1],c[0]]));
 maskLayer=L.polygon([[[-89,-179],[-89,179],[89,179],[89,-179]],...holes],maskStyle()).addTo(map);
}

function statesMap(uf=''){
 if(stateLayer)map.removeLayer(stateLayer);
 stateLayer=L.geoJSON(states,{style:f=>{
  const selected=f.properties.uf===uf;
  return {color:uf?(selected?'#14403a':'#7d938a'):'#fff',weight:uf?(selected?2.4:.8):1.2,opacity:uf&&!selected?.6:1,fill:true,fillColor:stateColor(manifest.ufs[f.properties.uf].total),fillOpacity:uf?0:(showTotals?.85:0),interactive:!selected};
 },onEachFeature:(f,l)=>{
  const u=f.properties.uf,m=manifest.ufs[u];
  if(u!==uf){l.bindTooltip('<b>'+safe(m.nome)+'</b><br>'+nf(m.total)+' processos',{sticky:true});
   l.on('mouseover',()=>{if(!uf)l.setStyle({weight:2.5,color:'#f0b429'})});l.on('mouseout',()=>{if(!uf)stateLayer.resetStyle(l)});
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
  const b=document.createElement('button');b.className='item ufcard';b.innerHTML='<span class="ufname"><span class="ufsig" style="background:'+stateColor(m.total)+';color:'+(m.total>5000?'#fff':'#14403a')+'">'+uf+'</span><span><b>'+safe(m.nome)+'</b><i>Processos minerários</i></span></span><strong>'+nf(m.total)+'</strong>';b.onclick=()=>openUF(uf);$('lista').append(b)}
 $('mais').hidden=true;
}
function boundsFor(g){if(!g)return null;let a=[Infinity,Infinity,-Infinity,-Infinity];function walk(c){if(typeof c[0]==='number'){a[0]=Math.min(a[0],c[0]);a[1]=Math.min(a[1],c[1]);a[2]=Math.max(a[2],c[0]);a[3]=Math.max(a[3],c[1])}else c.forEach(walk)}walk(g.coordinates);return a}
function opts(id,values,defaultTitle,sorter){$(id).replaceChildren(label(defaultTitle,''));for(const [v,n] of [...values.entries()].sort(sorter||((a,b)=>a[0].localeCompare(b[0],'pt-BR'))))$(id).append(label(nice(v)+' ('+nf(n)+')',v))}
function counts(arr,fn){const m=new Map();arr.forEach(f=>fn(f.properties).forEach(v=>{if(v)m.set(v,(m.get(v)||0)+1)}));return m}
const URL_FILTERS=[['mun','municipio'],['fase','fase'],['sub','substancia'],['uso','uso'],['ano','ano'],['consulta','q'],['ordem','ordem']];
function syncUrl(){const url=new URL(location.href);if(current)url.searchParams.set('uf',current);else url.searchParams.delete('uf');url.searchParams.delete('processo');for(const [id,k] of URL_FILTERS){const v=current?$(id).value:'';if(v&&!(id==='ordem'&&v==='recentes'))url.searchParams.set(k,v);else url.searchParams.delete(k)}if(areaBounds&&current)url.searchParams.set('area',areaBounds.toBBoxString().split(',').map(x=>(+x).toFixed(4)).join(','));else url.searchParams.delete('area');history.replaceState(null,'',url)}
// Filtros vindos de um link copiado (?uf=MG&substancia=OURO&fase=…)
function applyParams(){const q=pendingParams;pendingParams=null;if(!q)return;for(const [id,k] of URL_FILTERS){const v=q.get(k);if(v&&[...($(id).options||[{value:v}])].some(o=>o.value===v))$(id).value=v;else if(v&&id==='consulta')$(id).value=v}const a=q.get('area');if(a){const n=a.split(',').map(Number);if(n.length===4&&n.every(Number.isFinite))setArea(L.latLngBounds([n[1],n[0]],[n[3],n[2]]),false)}}
const ORDENS={recentes:(a,b)=>(b.properties.ano||0)-(a.properties.ano||0)||b.properties.p.slice(-4).localeCompare(a.properties.p.slice(-4))||b.properties.p.localeCompare(a.properties.p),antigos:(a,b)=>(a.properties.ano||9999)-(b.properties.ano||9999)||a.properties.p.localeCompare(b.properties.p),area:(a,b)=>(b.properties.area??-1)-(a.properties.area??-1),numero:(a,b)=>a.properties.p.slice(-4).localeCompare(b.properties.p.slice(-4))||a.properties.p.localeCompare(b.properties.p),titular:(a,b)=>String(a.properties.tit||'~').localeCompare(String(b.properties.tit||'~'),'pt-BR')};
function sortFiltered(){filtered.sort(ORDENS[$('ordem').value]||ORDENS.recentes)}
/* Busca por área: dois cliques definem um retângulo */
function clearArea(silent){areaBounds=null;if(areaRect){map.removeLayer(areaRect);areaRect=null}$('areaChip').hidden=true;if(!silent&&current)filter()}
function setArea(b,run=true){if(areaRect)map.removeLayer(areaRect);areaBounds=b;areaRect=L.rectangle(b,{pane:'destaque',color:'#f0b429',weight:2.5,dashArray:'7 5',fill:true,fillOpacity:.06,interactive:false}).addTo(map);$('areaChip').hidden=false;if(run&&current)filter()}
function stopAreaMode(){areaMode=false;areaStart=null;$('areaToggle').setAttribute('aria-pressed','false');map.getContainer().style.cursor='';map.off('mousemove',areaMove)}
function areaMove(e){if(areaStart&&areaRect)areaRect.setBounds(L.latLngBounds(areaStart,e.latlng))}
$('areaToggle').onclick=()=>{if(areaMode){stopAreaMode();if(!areaBounds&&areaRect){map.removeLayer(areaRect);areaRect=null}setText('mapStatus','Busca por área cancelada');return}if(measuring)$('measureToggle').click();window.MineraExtra?.stopIdentify?.();window.MineraExtra?.closeLayers?.();areaMode=true;$('areaToggle').setAttribute('aria-pressed','true');map.getContainer().style.cursor='crosshair';setText('mapStatus','Clique no primeiro canto da área e depois no canto oposto');map.on('mousemove',areaMove)};
map.on('click',async e=>{if(!areaMode)return;if(!areaStart){areaStart=e.latlng;if(areaRect)map.removeLayer(areaRect);areaRect=L.rectangle(L.latLngBounds(e.latlng,e.latlng),{pane:'destaque',color:'#f0b429',weight:2.5,dashArray:'7 5',fillOpacity:.06,interactive:false}).addTo(map);setText('mapStatus','Agora clique no canto oposto');return}
 const b=L.latLngBounds(areaStart,e.latlng);stopAreaMode();const c=b.getCenter();
 if(!current){const hit=stateLayer?.getLayers().filter(l=>l.getBounds().contains(c)).sort((x,y)=>{const a=x.getBounds(),bb=y.getBounds();return (a.getEast()-a.getWest())*(a.getNorth()-a.getSouth())-(bb.getEast()-bb.getWest())*(bb.getNorth()-bb.getSouth())})[0];if(!hit){setText('mapStatus','Desenhe a área dentro de um estado');if(areaRect){map.removeLayer(areaRect);areaRect=null}return}
  await openUF(hit.feature.properties.uf);map.fitBounds(b,fitOpts({maxZoom:14}))}
 setArea(b);showView('explore');setText('feedback',nf(filtered.length)+' processos na área desenhada.')});
$('areaClear').onclick=()=>clearArea(false);
/* Planilha (abre no Excel) e link da consulta */
$('planilha').onclick=()=>{const rows=[['Processo','Titular','Fase','Substância','Uso','Ano','Área (ha)','Municípios','UFs','Último evento','Base SIGMINE']];for(const f of filtered){const p=f.properties;rows.push([p.p,p.tit,nice(p.fase),nice(p.subs),p.uso,p.ano??'',p.area==null?'':String(p.area).replace('.',','),p.mun.join('; '),p.uf.join('; '),p.ev,brdate(manifest.base_anm)])}
 const csv='\ufeff'+rows.map(r=>r.map(v=>{v=String(v??'');return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(';')).join('\r\n');downloadFile('integrageo-'+current+'-'+manifest.base_anm+'.csv',new Blob([csv],{type:'text/csv;charset=utf-8'}))};
$('copiarLink').onclick=()=>{syncUrl();navigator.clipboard.writeText(location.href).then(()=>{setText('copiarLink','Link copiado ✓');setTimeout(()=>setText('copiarLink','Copiar link'),2200)}).catch(()=>setText('copiarLink','Copie da barra de endereço'))};
async function openUF(uf,pid=null){
 const token=++seq;clearTimeout(filterTimer);clearTimeout(mapTimer);current=uf;selectedProcess=null;$('layerTotals').disabled=!!uf;$('uf').value=uf;notice('');group.clearLayers();clearMineralLayers();if(marker)map.removeLayer(marker);marker=null;
 all=[];filtered=[];phaseFacet=new Map();$('stateFilters').hidden=!uf;$('exportar').hidden=!uf;$('exportar').disabled=true;['mun','fase','sub','uso','ano','consulta'].forEach(id=>$(id).value='');clearArea(true);$('planilha').hidden=$('copiarLink').hidden=$('listHead').hidden=!uf;setText('feedback','');setText('mapTitle',uf?manifest.ufs[uf].nome:'Visão nacional');
 if(!uf){setText('subtotal',nf(Object.keys(manifest.ufs).length));setText('rotuloTotal','UFs disponíveis');setText('info','Escolha um estado. Processos presentes em mais de uma UF aparecem nas respectivas listas, mas contam uma única vez no Brasil.'+(manifest.sem_uf?' '+nf(manifest.sem_uf)+' sem UF verificável.':'')+(manifest.anomalias_geometria?' '+nf(manifest.anomalias_geometria)+' com alerta geométrico.':''));setText('mapStatus','Clique num estado para ver os processos');statesMap();nationalList();syncUrl();window.MineraExtra?.refreshThemes?.();renderActive();return true}
 setText('rotuloTotal','Processos na seleção');setText('subtotal','…');setText('mapStatus','Carregando poligonais…');$('lista').innerHTML='<p class="empty">Carregando dados de '+safe(manifest.ufs[uf].nome)+'…</p>';
 statesMap(uf);syncUrl();window.MineraExtra?.refreshThemes?.();
 try{
  const data=await getJSON(manifest.ufs[uf],true);if(token!==seq)return false;
  if(!Array.isArray(data.features)||data.features.length!==manifest.ufs[uf].total)throw Error('Dados divergentes do manifesto');
  all=data.features;all.forEach(f=>{f._bounds=boundsFor(f.geometry);const p=f.properties;p._search=clean(p.tit+' '+p.p)+' '+dig(p.p)});
  opts('mun',counts(all,p=>p.mun.filter(m=>m.endsWith('('+uf+')'))),'Todos');opts('fase',counts(all,p=>[p.fase]),'Todas',(a,b)=>phaseRank(a[0])-phaseRank(b[0]));opts('sub',counts(all,p=>[p.subs]),'Todas');opts('uso',counts(all,p=>[p.uso]),'Todos');opts('ano',counts(all,p=>[p.ano?String(p.ano):'']),'Todos',(a,b)=>b[0].localeCompare(a[0]));$('consulta').value='';applyParams();
  filter();syncUrl();checkSaved(all);renderActive();if(pid){const f=all.find(x=>x.properties.p===pid);if(f)detail(f,true)}return true
 }catch(e){if(token===seq){notice('Não foi possível carregar esta UF. Tente novamente.');setText('mapStatus','Falha ao carregar');$('lista').textContent='';setText('feedback',e.message)}return false}
}
function filter(){
 if(!current)return;const mun=$('mun').value,fase=$('fase').value,sub=$('sub').value,uso=$('uso').value,ano=$('ano').value,s=clean($('consulta').value.trim()),ab=areaBounds;
 const eligible=all.filter(f=>{const p=f.properties,a=f._bounds;return(!mun||p.mun.includes(mun))&&(!sub||p.subs===sub)&&(!uso||p.uso===uso)&&(!ano||String(p.ano)===ano)&&(!s||p._search.includes(s))&&(!ab||(a&&a[0]<=ab.getEast()&&a[2]>=ab.getWest()&&a[1]<=ab.getNorth()&&a[3]>=ab.getSouth()))});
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
 const s=legendSection({key:'processos',closed:processSecClosed,title:'Fases dos processos · ANM',subtitle:showProcesses?nf(total)+' processos · '+manifest.ufs[current].nome:'Camada desligada'});
 if(!showProcesses){const b=document.createElement('button');b.className='button legend-reset';b.textContent='Mostrar poligonais';b.onclick=()=>{$('layerProcesses').checked=true;$('layerProcesses').onchange()};s.body.append(b);root.append(s.sec);root.hidden=false;syncLegendDock();return}
 const rows=[...phaseFacet].filter(([,n])=>n>0||selected).sort((a,b)=>phaseRank(a[0])-phaseRank(b[0]));
 for(const [p,n] of rows){const button=document.createElement('button');button.type='button';button.className='legend-item'+(selected&&selected!==p?' dim':'');button.setAttribute('aria-pressed',String(selected===p));button.title=selected===p?'Mostrar todas as fases':'Mostrar só esta fase';button.innerHTML='<i class="legend-symbol" style="background:'+phaseColor(p)+';border-color:'+phaseBorder(p)+'"></i><span>'+safe(nice(p))+'</span><strong>'+nf(n)+'</strong>';button.onclick=()=>{$('fase').value=selected===p?'':p;filter()};s.body.append(button)}
 if(!rows.length){const msg=document.createElement('p');msg.className='lsec-msg';msg.textContent='Sem processos para os filtros atuais.';s.body.append(msg)}
 if(selected){const clear=document.createElement('button');clear.className='button legend-reset';clear.textContent='Mostrar todas as fases';clear.onclick=()=>{$('fase').value='';filter()};s.body.append(clear)}
 else{const note=document.createElement('p');note.className='legend-help';note.textContent='Clique numa fase para filtrar o mapa e a lista.';s.body.append(note)}
 root.append(s.sec);root.hidden=false;syncLegendDock();
}

$('layerTotals').onchange=()=>{showTotals=$('layerTotals').checked;if(!current&&stateLayer)stateLayer.setStyle(f=>({fillOpacity:showTotals?.85:0}));renderProcessLegend()};
$('layerProcesses').onchange=()=>{showProcesses=$('layerProcesses').checked;if(showProcesses)group.addTo(map);else map.removeLayer(group);draw();renderProcessLegend()};
function detail(f,zoom){
 const p=f.properties;selectedProcess=f;group.clearLayers();const l=L.geoJSON(f,{interactive:false,pane:'destaque',style:{color:'#f0b429',weight:3.5,fillColor:'#f0b429',fillOpacity:.15}}).addTo(group);if(p.disponibilidade?.geometry)L.geoJSON(p.disponibilidade.geometry,{interactive:false,pane:'destaque',style:{color:'#986e35',weight:2,dashArray:'6 5',fillOpacity:.12}}).addTo(group);
 if(zoom&&f.geometry&&l.getBounds().isValid())map.fitBounds(l.getBounds(),fitOpts({maxZoom:15}));
 const row=(k,v)=>'<dt>'+safe(k)+'</dt><dd>'+safe(v??'—')+'</dd>';
 $('fichaC').innerHTML='<p class="mut" style="margin:0 0 2px">Processo minerário · ANM</p><h2>'+safe(p.p)+'</h2><p style="margin:4px 0 0;font-weight:600">'+safe(p.tit||'Titular não informado')+'</p><span class="phasechip" style="'+phaseStyle(p.fase)+'">'+safe(nice(p.fase))+'</span><div class="summarybox"><p><b>'+safe(nice(p.subs)||'Substância não informada')+'</b> · '+safe(fmtArea(p.area))+' · '+safe(p.mun.join(', ')||'Município não identificado')+'</p><p class="mut" style="margin:2px 0 0">Último evento: '+safe(p.ev||'Não informado')+'</p></div><dl>'+row('Substância',nice(p.subs))+row('Uso',p.uso)+row('Ano do processo',p.ano)+row('Área principal',fmtArea(p.area))+(p.disponibilidade?row('Disponibilidade associada',fmtArea(p.disponibilidade.area)):'')+row('UFs',p.uf.join(', ')||'Não identificada')+row('Municípios',p.mun.join(', ')||'Não identificado')+row('Último evento',p.ev)+row('Base ANM',brdate(manifest.base_anm))+row('Alertas',p.alertas_dados?.map(a=>nice(String(a).replace(/_/g,' '))).join('; ')||'Sem alerta de consolidação')+'</dl><div class="row"><button class="button" id="favDetail"></button><button class="button" id="cmpDetail"></button><button class="button" id="copiarPid">Copiar número</button><button class="button" id="gisFicha">Exportar GIS</button><a class="button primary" href="https://www.gov.br/anm/pt-br/acesso-a-informacao/processos/consulta-a-processos/cadastro-mineiro" target="_blank" rel="noopener">Cadastro Mineiro ↗</a></div><div id="extraFicha"></div><p class="mut">Dados cartográficos do SIGMINE; confirme a situação administrativa no Cadastro Mineiro.</p>';
 $('copiarPid').onclick=()=>navigator.clipboard.writeText(p.p).then(()=>{$('copiarPid').textContent='Copiado ✓'}).catch(()=>{$('copiarPid').textContent='Não foi possível copiar'});
 $('gisFicha').onclick=()=>{$('ficha').close();gisOpen([f])};bindDetail(p);if(window.MineraExtra)window.MineraExtra.detail(f);$('ficha').showModal()
}
function gisOpen(fs){gisData=fs.slice();setText('gisInfo',nf(fs.length)+' processo(s) · SIGMINE '+brdate(manifest.base_anm)+(fs.some(f=>!f.geometry)?' · O shapefile inclui somente poligonais válidas; o GeoJSON mantém todos os registros.':''));setText('gisMsg','');$('gis').showModal()}
function downloadFile(name,blob){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),20000)}
async function gisExport(shp){$('shp').disabled=$('geo').disabled=true;setText('gisMsg','Preparando arquivo…');try{
 await new Promise(r=>setTimeout(r,25));const f=MineraFerramentas.features(gisData,manifest.base_anm),name='integrageo-'+(gisData.length===1?dig(gisData[0].properties.p):current)+'-'+manifest.base_anm;
 if(shp){if(!window.JSZip)await new Promise((resolve,reject)=>{let s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';s.onload=resolve;s.onerror=reject;document.head.append(s)});const z=new JSZip();for(const [ext,v] of Object.entries(MineraFerramentas.shape(f.filter(x=>x.geometry))))z.file(name+'.'+ext,v);z.file('LEIA-ME.txt','ANM/SIGMINE; base '+manifest.base_anm+'. SIRGAS 2000 (EPSG:4674). Geometrias simplificadas. Disponibilidade associada em atributo separado; confirme dados oficiais.');downloadFile(name+'.zip',await z.generateAsync({type:'blob',compression:'DEFLATE'}))}
 else downloadFile(name+'.geojson',new Blob([JSON.stringify({type:'FeatureCollection',features:f})],{type:'application/geo+json'}));
 setText('gisMsg','Arquivo gerado.'+(shp&&f.some(x=>!x.geometry)?' '+nf(f.filter(x=>!x.geometry).length)+' registro(s) sem polígono não incluído(s).':''))
 }catch(e){setText('gisMsg','Não foi possível exportar: '+e.message)}finally{$('shp').disabled=$('geo').disabled=false}}
$('uf').onchange=()=>openUF($('uf').value);['mun','fase','sub','uso','ano'].forEach(id=>$(id).onchange=filter);$('ordem').onchange=()=>{page=40;sortFiltered();list();syncUrl()};$('consulta').oninput=()=>{clearTimeout(filterTimer);filterTimer=setTimeout(filter,180)};
$('limpar').onclick=()=>{if(!manifest)return;clearTimeout(filterTimer);['num','mun','fase','sub','uso','ano','consulta'].forEach(id=>$(id).value='');clearArea(true);$('ficha').close();if(current)filter();else openUF('')};$('mais').onclick=()=>{page+=40;list()};$('exportar').onclick=()=>gisOpen(filtered);$('shp').onclick=()=>gisExport(true);$('geo').onclick=()=>gisExport(false);
map.on('moveend',()=>{clearTimeout(mapTimer);mapTimer=setTimeout(()=>{if(view!=='indicators')draw()},120)});
$('pesquisaNacional').onsubmit=async e=>{e.preventDefault();const searchSeq=seq,id=dig($('num').value);if(!/^\d{5,10}$/.test(id)){setText('feedback','Digite o número e o ano do processo, por exemplo 861.336/2004.');return} $('find').disabled=true;setText('feedback','Buscando no índice nacional…');try{
 index=index||await getJSON(manifest.indice,true);if(searchSeq!==seq)return;const pid=id.slice(0,-4).padStart(6,'0')+'/'+id.slice(-4);const match=index.find(([p])=>dig(p)===dig(pid));if(!match){setText('feedback','Processo não identificado na base publicada.');return}
 if(!match[1].length){setText('feedback','Processo encontrado, mas sem UF verificável. Consulte a ANM.');if(match[2])detail(match[2],false);return}
 const uf=match[1].includes(current)?current:match[1][0];if(await openUF(uf,match[0]))setText('feedback','Processo encontrado em '+match[1].join(', ')+'.')
 }catch(e){if(searchSeq===seq)setText('feedback','Não foi possível consultar o índice nacional.')}finally{$('find').disabled=false}};
async function init(){
 try{manifest=await getManifest();if(manifest.schema!==1||Object.keys(manifest.ufs).length!==27)throw Error('Manifesto nacional incompleto');
 states=await getJSON(manifest.mapa);document.querySelector('.topline').classList.add('ok');setText('baseStatus','Base SIGMINE de '+brdate(manifest.base_anm)+' · atualizada em '+new Date(manifest.execucao).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})+(dataBase!==ONLINE_DATA?' · cópia local':''));setText('total',nf(manifest.total));fillStateOptions();$('uf').disabled=$('find').disabled=false;
 if(manifest.novidades){getJSON(manifest.novidades,true).then(d=>{newsData=d;const n=d.dias[0]?.total;if(n){setText('newsCount',n>999?Math.round(n/1000)+' mil':nf(n));$('newsCount').hidden=false}}).catch(()=>{})}
 const q=new URLSearchParams(location.search);const uf=q.get('uf')||'';pendingParams=q;await openUF(manifest.ufs[uf]?uf:'',q.get('processo'))
 }catch(e){setText('baseStatus','Base nacional em validação');notice('A atualização nacional está sendo preparada. O portal de Goiás continua disponível.');setText('mapStatus','Aguardando dados validados');console.error(e)}
}

/* Salvos, comparação e painéis laterais */
function snapshot(p){return {p:p.p,uf:p.uf,tit:p.tit,fase:p.fase,subs:p.subs,mun:p.mun,area:p.area??null,disp:p.disponibilidade?.area??null,ev:p.ev,base:manifest?.base_anm||''}}
function changes(a,b){return [['fase','Fase'],['tit','Titular'],['ev','Último evento'],['area','Área'],['disp','Disponibilidade associada']].filter(([k])=>a[k]!==b[k]).map(([k,n])=>n+': '+(a[k]??'Não determinado')+' → '+(b[k]??'Não determinado'))}
let saved=readLocal('saved',{}), compared=readLocal('compare',[]), view='explore';
if(!saved||typeof saved!=='object'||Array.isArray(saved))saved={};
if(!Array.isArray(compared))compared=[];
function showView(v){const wasDashboard=view==='indicators';view=v;document.querySelector('.layout').classList.toggle('dashboard',v==='indicators');if(wasDashboard&&v!=='indicators')requestAnimationFrame(()=>{map.invalidateSize();draw()});document.querySelectorAll('.view').forEach(x=>x.hidden=x.id!=='view-'+v);document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-current',String(x.dataset.view===v)));document.querySelector('.side').scrollTop=0;renderActive()}
function updateCounts(){const n=Object.keys(saved).length;setText('savedCount',n);$('savedCount').hidden=!n;setText('compareCount',compared.length);$('compareCount').hidden=!compared.length}
function renderActive(){updateCounts();if(view==='news')renderNews();if(view==='profile')renderProfile();if(view==='saved')renderSaved();if(view==='compare')renderCompare();if(view==='about')renderAbout();if(view==='indicators'&&window.MineraExtra)window.MineraExtra.render();if(view==='environment'&&window.MineraExtra)window.MineraExtra.renderEnvironment()}
function bars(entries,fmt=x=>x){if(!entries.length)return '<p class="mut">Sem dados para esta seleção.</p>';const max=Math.max(...entries.map(x=>x[1]),1);return entries.map(([name,n])=>'<div class="barrow"><div class="barlabels"><span>'+safe(fmt(name))+'</span><b>'+nf(n)+'</b></div><div class="bartrack"><div class="barfill" style="width:'+100*n/max+'%"></div></div></div>').join('')}
function ordered(m){return [...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'pt-BR'))}
function renderProfile(){if(!manifest){setText('profileSubtitle','Aguardando a base nacional.');return}
 if(!current){setText('profileSubtitle','Brasil · base '+brdate(manifest.base_anm));$('profileContent').innerHTML='<div class="stats"><div class="stat"><b>'+nf(manifest.total)+'</b><span>Processos únicos</span></div><div class="stat"><b>27</b><span>UFs disponíveis</span></div></div><h3 class="sectiontitle">Processos por UF</h3><p class="mut">Processos interestaduais entram nas listas de cada UF e uma só vez no total nacional.</p>'+bars(Object.values(manifest.ufs).map(x=>[x.nome,x.total]).sort((a,b)=>b[1]-a[1]));return}
 setText('profileSubtitle',manifest.ufs[current].nome+' · '+nf(filtered.length)+' processos na seleção atual');$('profileContent').innerHTML='<div class="stats"><div class="stat"><b>'+nf(filtered.length)+'</b><span>Processos filtrados</span></div><div class="stat"><b>'+nf(counts(filtered,p=>[p.subs]).size)+'</b><span>Substâncias registradas</span></div></div><h3 class="sectiontitle">Fases dos processos</h3>'+bars([...counts(filtered,p=>[p.fase])].sort((a,b)=>phaseRank(a[0])-phaseRank(b[0])),nice)+'<h3 class="sectiontitle">Principais substâncias</h3>'+bars(ordered(counts(filtered,p=>[p.subs])).slice(0,12),nice)+'<h3 class="sectiontitle">Municípios</h3><p class="mut">Um processo pode abranger vários municípios.</p>'+bars(ordered(counts(filtered,p=>p.mun.filter(m=>m.endsWith('('+current+')')))).slice(0,12))}
function checkSaved(features){let dirty=false;const lookup=new Map(features.map(f=>[f.properties.p,f.properties]));Object.values(saved).forEach(item=>{const p=lookup.get(item.p);if(!p)return;const latest=snapshot(p);item.latest=latest;item.delta=changes(item,latest);dirty=true});if(dirty)writeLocal('saved',saved)}
function bindDetail(p){const refresh=()=>{setText('favDetail',saved[p.p]?'★ Salvo':'☆ Salvar');setText('cmpDetail',compared.some(x=>x.p===p.p)?'Remover da comparação':'Comparar')};refresh();$('favDetail').onclick=()=>{if(saved[p.p])delete saved[p.p];else saved[p.p]=snapshot(p);if(!writeLocal('saved',saved))notice('Não foi possível gravar no armazenamento do navegador.');refresh();renderActive()};$('cmpDetail').onclick=()=>{const i=compared.findIndex(x=>x.p===p.p);if(i>=0)compared.splice(i,1);else if(compared.length<3)compared.push(snapshot(p));else{setText('cmpDetail','Limite de 3 processos');return}writeLocal('compare',compared);refresh();renderActive()}}
async function openStored(item){showView('explore');$('num').value=item.p;if(!$('find').disabled)$('pesquisaNacional').requestSubmit()}
function renderSaved(){const root=$('savedContent');root.replaceChildren();if(!Object.keys(saved).length){root.innerHTML='<p class="empty">Nenhum processo salvo. Abra uma ficha e selecione Salvar.</p>';return}Object.values(saved).forEach(item=>{const el=document.createElement('article');el.className='snapshot';el.innerHTML='<h3>'+safe(item.p)+'</h3><p>'+safe(item.tit)+'</p><span class="tag" style="'+phaseStyle(item.fase)+'">'+safe(nice(item.fase))+'</span><p>'+safe((item.uf||[]).join(', '))+' · base ao salvar: '+safe(brdate(item.base))+'</p>'+(item.delta?.length?'<div class="notice"><b>Alterações identificadas</b><p>'+item.delta.map(safe).join('</p><p>')+'</p></div>':'')+'<div class="row"><button class="button primary" data-action="open">Abrir processo</button><button class="button" data-action="remove">Remover</button>'+(item.delta?.length?'<button class="button" data-action="accept">Marcar como visto</button>':'')+'</div>';el.querySelector('[data-action=open]').onclick=()=>openStored(item);el.querySelector('[data-action=remove]').onclick=()=>{delete saved[item.p];writeLocal('saved',saved);renderActive()};const ack=el.querySelector('[data-action=accept]');if(ack)ack.onclick=()=>{saved[item.p]=item.latest;writeLocal('saved',saved);renderActive()};root.append(el)})}
function renderCompare(){const root=$('compareContent');root.replaceChildren();if(!compared.length){root.innerHTML='<p class="empty">Nenhum processo selecionado. Abra uma ficha e selecione Comparar.</p>';return}
 const wrap=document.createElement('div');wrap.className='comparegrid';const rows=[['Titular',p=>p.tit],['UF',p=>(p.uf||[]).join(', ')],['Fase',p=>nice(p.fase)],['Substância',p=>nice(p.subs)],['Área',p=>fmtArea(p.area)],['Disponibilidade',p=>fmtArea(p.disp)],['Municípios',p=>(p.mun||[]).join(', ')],['Último evento',p=>p.ev],['Base consultada',p=>brdate(p.base)]];
 wrap.innerHTML='<table><thead><tr><th>Dados do processo</th>'+compared.map(p=>'<th>'+safe(p.p)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([k,f])=>'<tr><td>'+safe(k)+'</td>'+compared.map(p=>'<td>'+safe(f(p)||'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';root.append(wrap);compared.forEach((p,i)=>{let d=document.createElement('div');d.className='snapshot';d.innerHTML='<h3>'+safe(p.p)+'</h3><div class="row"><button class="button" data-action="open">Abrir</button><button class="button" data-action="remove">Remover</button></div>';d.querySelector('[data-action=open]').onclick=()=>openStored(p);d.querySelector('[data-action=remove]').onclick=()=>{compared.splice(i,1);writeLocal('compare',compared);renderActive()};root.append(d)});let p=document.createElement('p');p.className='mut';p.textContent='Comparação de registros nas datas indicadas; abra as fichas para consultar a publicação mais recente.';root.append(p)}
function renderAbout(){if(!manifest)return;const facts=[['Processos únicos',manifest.total],['Registros espaciais',manifest.poligonos],['Áreas indeterminadas',manifest.areas_indeterminadas],['Anomalias geométricas',manifest.anomalias_geometria],['Sem UF verificável',manifest.sem_uf],['Sem município',manifest.sem_municipio]];$('aboutContent').innerHTML='<p class="mut">Base SIGMINE de '+safe(brdate(manifest.base_anm))+' · Limites administrativos IBGE '+safe(manifest.malha_ibge)+'.</p><div class="datafacts">'+facts.map(([k,n])=>'<div class="stat"><b>'+nf(n??0)+'</b><span>'+safe(k)+'</span></div>').join('')+'</div><h3 class="sectiontitle">Fases e cores</h3><p class="mut">As cores das poligonais seguem a legenda oficial do SIGMINE (ANM).</p>'+PHASE_ORDER.map(p=>'<div class="legend-item static"><i class="legend-symbol" style="background:'+phaseColor(p)+';border-color:'+phaseBorder(p)+'"></i><span>'+safe(nice(p))+'</span></div>').join('')+'<h3 class="sectiontitle">Fontes oficiais</h3><div class="abouttext"><p><a href="https://dadosabertos.anm.gov.br/SIGMINE/PROCESSOS_MINERARIOS/" target="_blank" rel="noopener">ANM / SIGMINE</a> — informações cartográficas e processuais da base pública.</p><p><a href="https://geo.anm.gov.br/arcgis/rest/services/SIGMINE" target="_blank" rel="noopener">Serviços geográficos da ANM</a> — geologia, áreas protegidas, hidrografia e infraestrutura usadas nas camadas.</p><p><a href="https://www.ibge.gov.br/geociencias/organizacao-do-territorio/malhas-territoriais.html" target="_blank" rel="noopener">IBGE</a> — limites de estados e municípios.</p><p>Um processo minerário não representa necessariamente uma mina em operação. Confirme a situação administrativa, as licenças e a poligonal oficial nos órgãos competentes.</p><p>O robô nacional atualiza diariamente e mantém a última base válida em caso de falha.</p><p><a href="https://github.com/minerago/minerago.github.io/actions" target="_blank" rel="noopener">Acompanhar atualizações no GitHub ↗</a></p></div>'}

/* Novidades nacionais (diferença diária gerada pelo robô) */
const NEWS_TYPES=[['','Tudo'],['novo','Novos'],['fase','Mudança de fase'],['titular','Mudança de titular'],['evento','Novo evento'],['saiu','Saíram da base']];
let newsData=null,newsType='',newsPage=50;
async function renderNews(){
 const root=$('newsContent');
 if(!manifest){root.innerHTML='<p class="mut">Aguardando a base nacional.</p>';return}
 if(!manifest.novidades){$('newsDay').replaceChildren(label('—',''));root.innerHTML='<div class="notice">As novidades começam a aparecer depois da próxima atualização diária do robô: a primeira comparação precisa de duas bases publicadas. Volte amanhã.</div>';return}
 try{newsData=newsData||await getJSON(manifest.novidades,true)}catch(e){root.innerHTML='<p class="notice">Não foi possível carregar as novidades agora.</p>';return}
 if($('newsUF').options.length===1)Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')).forEach(([u,m])=>$('newsUF').append(label(m.nome,u)));
 if(!$('newsDay').options.length||$('newsDay').options[0].value===''){$('newsDay').replaceChildren(...newsData.dias.map(d=>label(brdate(d.data)+' · '+nf(d.total)+' mudanças'+(d.anterior?' (desde '+brdate(d.anterior)+')':''),d.data)));if(current)$('newsUF').value=current}
 const day=newsData.dias.find(d=>d.data===$('newsDay').value)||newsData.dias[0];if(!day){root.innerHTML='<p class="mut">Sem registros.</p>';return}
 const uf=$('newsUF').value,q=clean($('newsQ').value.trim());
 const base=day.itens.filter(i=>(!uf||i.uf.includes(uf))&&(!q||clean([i.p,i.ti,i.s,(i.m||[]).join(' '),i.f].join(' ')).includes(q)||dig(i.p).includes(dig(q))&&dig(q).length>3));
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
$('newsDay').onchange=$('newsUF').onchange=()=>{newsPage=50;renderNews()};let newsTimer;$('newsQ').oninput=()=>{clearTimeout(newsTimer);newsTimer=setTimeout(()=>{newsPage=50;renderNews()},200)};
document.querySelectorAll('[data-view]').forEach(x=>x.onclick=()=>showView(x.dataset.view));
let fontScale=Number(readLocal('fontScale',1))||1;
function setScale(s){fontScale=Math.max(.9,Math.min(1.25,s));document.documentElement.style.setProperty('--ui-scale',fontScale);writeLocal('fontScale',fontScale);map.invalidateSize()}
$('fontMinus').onclick=()=>setScale(fontScale-.05);$('fontPlus').onclick=()=>setScale(fontScale+.05);
const contrast=readLocal('contrast',false);document.body.classList.toggle('highcontrast',contrast);$('contraste').setAttribute('aria-pressed',String(!!contrast));$('contraste').onclick=()=>{const state=document.body.classList.toggle('highcontrast');$('contraste').setAttribute('aria-pressed',String(state));writeLocal('contrast',state)};
document.documentElement.style.setProperty('--ui-scale',fontScale);
$('mapHome').onclick=()=>{if(manifest){showView('explore');openUF('')}};

/* Medição */
let measuring=false,measurePoints=[];const measureLayer=L.layerGroup().addTo(map);
function measureRender(){measureLayer.clearLayers();measurePoints.forEach(p=>L.circleMarker(p,{radius:4,color:'#14403a',fillColor:'#fff',fillOpacity:1,interactive:false}).addTo(measureLayer));if(measurePoints.length>=2)L.polyline(measurePoints,{color:'#14403a',dashArray:'5 5',interactive:false}).addTo(measureLayer);let length=0;for(let i=1;i<measurePoints.length;i++)length+=map.distance(measurePoints[i-1],measurePoints[i]);let msg=measurePoints.length<2?'Clique no mapa para marcar pontos.':(length>=1000?(length/1000).toLocaleString('pt-BR',{maximumFractionDigits:2})+' km':nf(Math.round(length))+' m')+' de distância';if(measurePoints.length>=3){L.polygon(measurePoints,{color:'#14403a',fillOpacity:.12,interactive:false}).addTo(measureLayer);const rad=Math.PI/180,R=6378137;let a=0;for(let i=0;i<measurePoints.length;i++){const p=measurePoints[i],q=measurePoints[(i+1)%measurePoints.length];a+=(q.lng-p.lng)*rad*(2+Math.sin(p.lat*rad)+Math.sin(q.lat*rad))}const area=Math.abs(a*R*R/2);msg+=' · área aproximada '+nf(Math.round(area/100)/100)+' ha'}setText('measureValue',msg)}
$('measureToggle').onclick=()=>{measuring=!measuring;if(measuring&&areaMode)stopAreaMode();if(measuring&&window.MineraExtra){window.MineraExtra.closeLayers();window.MineraExtra.stopIdentify();}$('measureToggle').setAttribute('aria-pressed',String(measuring));$('measurePanel').hidden=!measuring;map.getContainer().style.cursor=measuring?'crosshair':'';if(!measuring){measurePoints=[];measureRender()}};map.on('click',e=>{if(measuring){measurePoints.push(e.latlng);measureRender()}});$('measureUndo').onclick=()=>{measurePoints.pop();measureRender()};$('measureClear').onclick=()=>{measurePoints=[];measureRender()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(areaMode)$('areaToggle').click();if(!$('layerPanel').hidden)window.MineraExtra?.closeLayers();if(measuring)$('measureToggle').click()}});
/* Contato, contador de visitas (GoatCounter, sem cookies) e VLibras — iguais ao Minera GO */
const CONTATO_EMAIL='francisco.neto@goias.gov.br';
$('faleConosco').onclick=()=>{location.href='mailto:'+CONTATO_EMAIL+'?subject='+encodeURIComponent('[IntegraGeo Brasil] Contato')+'&body='+encodeURIComponent('Página: '+location.href+'\n\nEscreva sua mensagem, sugestão ou o erro que encontrou:\n')};
if(location.hostname.endsWith('github.io')){const s=document.createElement('script');s.async=true;s.src='https://gc.zgo.at/count.js';s.dataset.goatcounter='https://minerago.goatcounter.com/count';document.head.appendChild(s);
 const d=document.createElement('div');d.setAttribute('vw','');d.className='enabled';d.innerHTML='<div vw-access-button class="active"></div><div vw-plugin-wrapper><div class="vw-plugin-top-wrapper"></div></div>';document.body.appendChild(d);
 const v=document.createElement('script');v.src='https://vlibras.gov.br/app/vlibras-plugin.js';v.onload=()=>{try{new window.VLibras.Widget('https://vlibras.gov.br/app');if(document.readyState==='complete')window.dispatchEvent(new Event('load'))}catch(e){}
  // O botão do VLibras fica no meio da tela, em cima das ferramentas do mapa: desce para o canto inferior.
  let n=0;const t=setInterval(()=>{const r=document.getElementById('vlibras-access-wrapper')?.shadowRoot;if(r||++n>40){clearInterval(t);if(r){const st=document.createElement('style');st.textContent='#vlibras-access{top:auto!important;bottom:84px!important}';r.append(st)}}},250)};v.onerror=()=>d.remove();document.head.appendChild(v)}
updateCounts();init();
