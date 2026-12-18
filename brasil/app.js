'use strict';
const $=s=>document.getElementById(s), nf=n=>Number(n).toLocaleString('pt-BR'), clean=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(), dig=s=>String(s??'').replace(/\D/g,''), safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brdate=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):'—';
const fmtArea=n=>n===null||n===undefined?'Não determinada':nf(n)+' ha';
const FASES={'RECONHECIMENTO GEOLÓGICO':['#c22fbf','#6e6e6e'],'REQUERIMENTO DE PESQUISA':['#e9ffbe','#4c7300'],'AUTORIZAÇÃO DE PESQUISA':['#0070ff','#004da8'],
 'DIREITO DE REQUERER A LAVRA':['#ffd37f','#ffaa00'],'REQUERIMENTO DE LAVRA':['#ffa77f','#a83800'],'CONCESSÃO DE LAVRA':['#ff0000','#a80000'],
 'REQUERIMENTO DE LAVRA GARIMPEIRA':['#ca7af5','#704489'],'LAVRA GARIMPEIRA':['#ba2d7a','#894465'],
 'REQUERIMENTO DE LICENCIAMENTO':['#ffffbe','#e6e673'],'LICENCIAMENTO':['#ffff00','#a8a800'],
 'REQUERIMENTO DE REGISTRO DE EXTRAÇÃO':['#70a800','#4c7300'],'REGISTRO DE EXTRAÇÃO':['#66cdab','#448970'],'MANIFESTO DE MINA':['#3cabc9','#0084a8'],
 'APTO PARA DISPONIBILIDADE':['#cccccc','#a80000'],'DISPONIBILIDADE':['#d7c29e','#897044'],'DADO NÃO CADASTRADO':['#4131bd','#6e6e6e']};
const phaseColor=s=>FASES[s]?.[0]||'#9aa5a9', phaseBorder=s=>FASES[s]?.[1]||'#6e6e6e';
const stateColor=n=>n>20000?'#174b3b':n>10000?'#38785a':n>5000?'#6a9971':n>1000?'#a5c5a2':'#dbe8d6';
let map=L.map('map',{preferCanvas:true}).setView([-14,-54],4), base=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap',maxZoom:19}).addTo(map);
L.control.scale({imperial:false,position:'bottomright'}).addTo(map);
let showTotals=true,showProcesses=true,overview=null,phaseFacet=new Map();
let manifest=null,states=null,stateLayer=null,poly=null,selection=null,all=[],filtered=[],current='',page=40,seq=0,index=null,marker=null,selectedProcess=null,gisData=[],filterTimer=null,mapTimer=null;
const group=L.layerGroup().addTo(map);
function label(name,value){const o=document.createElement('option');o.textContent=name;o.value=value;return o}
function setText(id,t){$(id).textContent=t}
function notice(t){$('alerta').hidden=!t;setText('alerta',t||'')}
const ONLINE_DATA='https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/dados/';
let dataBase=ONLINE_DATA;
function getUrl(file){return dataBase+file.arquivo+'?sha='+file.sha256.slice(0,16)}
async function getManifest(){
 try{const r=await fetch(ONLINE_DATA+'manifest.json',{cache:'no-store'});if(!r.ok)throw Error('Manifesto remoto indisponível');const m=await r.json();if(m.schema!==1||Object.keys(m.ufs).length!==27)throw Error('Manifesto remoto incompleto');dataBase=ONLINE_DATA;return m}
 catch(e){dataBase='dados/';const r=await fetch(dataBase+'manifest.json',{cache:'no-store'});if(!r.ok)throw e;return r.json()}
}
async function getJSON(file,compressed=false){
 const r=await fetch(getUrl(file));if(!r.ok)throw Error('Arquivo indisponível: '+file.arquivo);
 let b=await r.arrayBuffer();const u=new Uint8Array(b);
 if((!compressed||(u[0]===31&&u[1]===139))&&window.crypto?.subtle){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==file.sha256)throw Error('Arquivo divergente da versão publicada');}
 if(compressed&&u[0]===31&&u[1]===139){if(!window.DecompressionStream)throw Error('Atualize o navegador para ler os dados compactados.');b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()}
 return JSON.parse(new TextDecoder().decode(b));
}
function syncLegendDock(){const n=$('themeLegends').children.length+($('legenda').hidden?0:1);$('legendDock').hidden=!n;setText('legendCount',n?'('+n+')':'')}
function statesMap(uf=''){
 // Preserve all state boundaries as click targets even while viewing a single UF.
 if(stateLayer)map.removeLayer(stateLayer);
 stateLayer=L.geoJSON(states,{style:f=>{
  const selected=f.properties.uf===uf;
  return {color:uf?(selected?'#24604a':'#6d867b'):'#fff',weight:uf?(selected?2:.7):1.1,opacity:uf&&!selected?.45:1,fill:true,fillColor:stateColor(manifest.ufs[f.properties.uf].total),fillOpacity:uf?(selected?.03:0):(showTotals?.82:0),interactive:!selected};
 },onEachFeature:(f,l)=>{
  const u=f.properties.uf,m=manifest.ufs[u];
  if(u!==uf){l.bindTooltip(safe(m.nome)+' · '+nf(m.total)+' processos',{sticky:true});
   l.on('click',()=>{if(!measuring&&!window.MineraExtra?.isIdentifying()&&u!==current){showView('explore');openUF(u)}})}
 }}).addTo(map);
 const active=uf?stateLayer.getLayers().find(l=>l.feature.properties.uf===uf):stateLayer;
 map.stop();if(active)map.fitBounds(active.getBounds(),{padding:uf?[25,25]:[15,15],maxZoom:uf?8:5});
 if(uf){$('legenda').hidden=true;syncLegendDock();return}
 $('legenda').hidden=!showTotals;$('legenda').innerHTML='<b>Processos por UF</b>'+[['#dbe8d6','Até 1.000'],['#a5c5a2','1.001–5.000'],['#6a9971','5.001–10.000'],['#38785a','10.001–20.000'],['#174b3b','Mais de 20.000']].map(([c,t])=>'<div><i class="swatch" style="background:'+c+'"></i>'+t+'</div>').join('');syncLegendDock();
}
function fillStateOptions(){
 $('uf').replaceChildren(label('Brasil – todos os estados',''));
 Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')).forEach(([uf,m])=>$('uf').append(label(m.nome+' ('+uf+')',uf)));
}
function nationalList(){
 $('lista').replaceChildren();for(const [uf,m] of Object.entries(manifest.ufs).sort((a,b)=>b[1].total-a[1].total)){
  const b=document.createElement('button');b.className='item ufcard';b.innerHTML='<div><b>'+safe(m.nome)+' ('+uf+')</b><i>Processos minerários</i></div><strong>'+nf(m.total)+'</strong>';b.onclick=()=>openUF(uf);$('lista').append(b)}
 $('mais').hidden=true;
}
function boundsFor(g){if(!g)return null;let a=[Infinity,Infinity,-Infinity,-Infinity];function walk(c){if(typeof c[0]==='number'){a[0]=Math.min(a[0],c[0]);a[1]=Math.min(a[1],c[1]);a[2]=Math.max(a[2],c[0]);a[3]=Math.max(a[3],c[1])}else c.forEach(walk)}walk(g.coordinates);return a}
function opts(id,values,defaultTitle){$(id).replaceChildren(label(defaultTitle,''));for(const [v,n] of [...values.entries()].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR')))$(id).append(label(v+' ('+nf(n)+')',v))}
function counts(arr,fn){const m=new Map();arr.forEach(f=>fn(f.properties).forEach(v=>{if(v)m.set(v,(m.get(v)||0)+1)}));return m}
function syncUrl(){const url=new URL(location.href);if(current)url.searchParams.set('uf',current);else url.searchParams.delete('uf');url.searchParams.delete('processo');history.replaceState(null,'',url)}
async function openUF(uf,pid=null){
 const token=++seq;clearTimeout(filterTimer);clearTimeout(mapTimer);current=uf;selectedProcess=null;$('layerTotals').disabled=!!uf;$('uf').value=uf;notice('');group.clearLayers();clearMineralLayers();if(marker)map.removeLayer(marker);marker=null;
 all=[];filtered=[];phaseFacet=new Map();$('stateFilters').hidden=!uf;$('exportar').hidden=!uf;$('exportar').disabled=true;['mun','fase','sub','consulta'].forEach(id=>$(id).value='');setText('feedback','');setText('mapTitle',uf?manifest.ufs[uf].nome:'Visão nacional');window.MineraExtra?.refreshThemes?.();
 if(!uf){setText('subtotal',nf(Object.keys(manifest.ufs).length));setText('rotuloTotal','UFs disponíveis');setText('info','Selecione um estado. Processos presentes em mais de uma UF aparecem nas respectivas listas, mas contam uma única vez no Brasil.'+(manifest.sem_uf?' '+nf(manifest.sem_uf)+' sem UF verificável.':'')+(manifest.anomalias_geometria?' '+nf(manifest.anomalias_geometria)+' com alerta geométrico.':''));setText('mapStatus','Selecione um estado no mapa');statesMap();nationalList();syncUrl();renderActive();return true}
 setText('rotuloTotal','Processos na seleção');setText('subtotal','…');setText('mapStatus','Carregando poligonais…');$('lista').innerHTML='<p class="empty">Carregando dados de '+safe(manifest.ufs[uf].nome)+'…</p>';
 $('legenda').hidden=true;statesMap(uf);syncUrl();
 try{
  const data=await getJSON(manifest.ufs[uf],true);if(token!==seq)return false;
  if(!Array.isArray(data.features)||data.features.length!==manifest.ufs[uf].total)throw Error('Dados divergentes do manifesto');
  all=data.features;all.forEach(f=>{f._bounds=boundsFor(f.geometry);const p=f.properties;p._search=clean(p.tit+' '+p.p)+' '+dig(p.p)});
  opts('mun',counts(all,p=>p.mun.filter(m=>m.endsWith('('+uf+')'))),'Todos');opts('fase',counts(all,p=>[p.fase]),'Todas');opts('sub',counts(all,p=>[p.subs]),'Todas');$('consulta').value='';
  filter();syncUrl();checkSaved(all);renderActive();if(pid){const f=all.find(x=>x.properties.p===pid);if(f)detail(f,true)}return true
 }catch(e){if(token===seq){notice('Não foi possível carregar esta UF. A base anterior não foi substituída pelo navegador. Tente novamente.');setText('mapStatus','Falha ao carregar');$('lista').textContent='';setText('feedback',e.message)}return false}
}
function filter(){
 if(!current)return;const mun=$('mun').value,fase=$('fase').value,sub=$('sub').value,s=clean($('consulta').value.trim());
 const eligible=all.filter(f=>{const p=f.properties;return(!mun||p.mun.includes(mun))&&(!sub||p.subs===sub)&&(!s||p._search.includes(s))});
 phaseFacet=counts(eligible,p=>[p.fase]);if(fase&&!phaseFacet.has(fase))phaseFacet.set(fase,0);
 filtered=eligible.filter(f=>!fase||f.properties.fase===fase);page=40;setText('subtotal',nf(filtered.length));setText('info',nf(filtered.length)+' processos filtrados de '+nf(all.length)+' em '+manifest.ufs[current].nome+'.');$('exportar').disabled=!filtered.length;list();draw();renderActive();
}
function list(){
 $('lista').replaceChildren();for(const f of filtered.slice(0,page)){const p=f.properties,b=document.createElement('button');b.className='item';b.innerHTML='<b>'+safe(p.p)+'</b><span>'+safe(p.tit||'Titular não informado')+'</span><span class="tag" style="--phase:'+phaseColor(p.fase)+'">'+safe(p.fase)+'</span><span>'+safe(p.subs)+' · '+safe(fmtArea(p.area))+'</span><span>'+safe(p.mun.join(', ')||'Município não identificado')+'</span>';b.onclick=()=>detail(f,true);$('lista').append(b)}
 if(!filtered.length)$('lista').innerHTML='<p class="empty">Nenhum processo com esses filtros.</p>';
 $('mais').hidden=page>=filtered.length;
}
function clearMineralLayers(){if(poly)map.removeLayer(poly);poly=null;if(overview){overview.remove();overview=null}}
// At statewide scale render every visible process on one canvas, avoiding tens of thousands of Leaflet objects.
function drawOverview(visible){
 const size=map.getSize();const canvas=document.createElement('canvas');const ratio=Math.min(window.devicePixelRatio||1,2);
 canvas.width=Math.max(1,size.x*ratio);canvas.height=Math.max(1,size.y*ratio);canvas.style.cssText='position:absolute;pointer-events:none;width:'+size.x+'px;height:'+size.y+'px';
 L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));map.getPanes().overlayPane.appendChild(canvas);overview=canvas;
 const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);ctx.lineWidth=.65;
 const project=c=>map.latLngToContainerPoint([c[1],c[0]]);
 for(const f of visible){const col=phaseColor(f.properties.fase),a=f._bounds;const p=project([a[0],a[1]]),q=project([a[2],a[3]]);ctx.fillStyle=col;ctx.strokeStyle=phaseBorder(f.properties.fase);
 if(Math.abs(q.x-p.x)<2&&Math.abs(q.y-p.y)<2){ctx.globalAlpha=.85;ctx.fillRect((p.x+q.x)/2-1,(p.y+q.y)/2-1,2,2);continue}
 const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
 for(const rings of polys){ctx.beginPath();for(const ring of rings){ring.forEach((c,i)=>{const t=project(c);if(i)ctx.lineTo(t.x,t.y);else ctx.moveTo(t.x,t.y)});ctx.closePath()}ctx.globalAlpha=.30;ctx.fill('evenodd');ctx.globalAlpha=.8;ctx.stroke()}
 }ctx.globalAlpha=1;
}
function draw(){
 if(!current)return;clearMineralLayers();
 if(!all.length)return;
 if(!showProcesses){$('legenda').hidden=true;syncLegendDock();setText('mapStatus','Poligonais desativadas · '+nf(filtered.length)+' na seleção');return}
 const b=map.getBounds(),visible=filtered.filter(f=>{const a=f._bounds;return a&&a[0]<=b.getEast()&&a[2]>=b.getWest()&&a[1]<=b.getNorth()&&a[3]>=b.getSouth()});
 if(visible.length>6500){drawOverview(visible);setText('mapStatus',nf(visible.length)+' processos na vista · visão geral; aproxime para selecionar no mapa')}
 else{poly=L.geoJSON(visible,{style:f=>({color:phaseBorder(f.properties.fase),fillColor:phaseColor(f.properties.fase),weight:0.8,fillOpacity:.55}),onEachFeature:(f,l)=>l.on('click',()=>{if(!measuring&&!window.MineraExtra?.isIdentifying())detail(f,false)})}).addTo(map);setText('mapStatus',nf(visible.length)+' poligonais na vista · '+nf(filtered.length)+' na seleção'+(filtered.some(f=>!f.geometry)?' · '+nf(filtered.filter(f=>!f.geometry).length)+' sem poligonal válida':''))}
 renderPhaseLegend();
}
function renderPhaseLegend(){
 const root=$('legenda'),selected=$('fase').value;root.hidden=false;root.replaceChildren();
 const h=document.createElement('h3');h.textContent='Fases minerárias · ANM';root.append(h);
 const rows=[...phaseFacet].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR'));
 for(const [p,n] of rows){const button=document.createElement('button');button.type='button';button.className='legend-item';button.setAttribute('aria-pressed',String(selected===p));button.innerHTML='<i class="legend-symbol" style="background:'+phaseColor(p)+';border-color:'+phaseBorder(p)+'"></i><span>'+safe(p)+'</span><strong>'+nf(n)+'</strong>';button.onclick=()=>{$('fase').value=selected===p?'':p;filter()};root.append(button)}
 if(!rows.length){const msg=document.createElement('p');msg.className='mut';msg.textContent='Sem processos para os filtros atuais.';root.append(msg)}
 if(selected){const clear=document.createElement('button');clear.className='button legend-reset';clear.textContent='Mostrar todas as fases';clear.onclick=()=>{$('fase').value='';filter()};root.append(clear)}
 const note=document.createElement('p');note.className='mut legend-help';note.textContent='Clique numa fase para filtrar. Clique novamente para desfazer.';root.append(note);syncLegendDock()
}

$('layerTotals').onchange=()=>{showTotals=$('layerTotals').checked;if(!current&&stateLayer){stateLayer.setStyle({fillOpacity:showTotals?.82:0});$('legenda').hidden=!showTotals;syncLegendDock()}};
$('layerProcesses').onchange=()=>{showProcesses=$('layerProcesses').checked;if(showProcesses)group.addTo(map);else map.removeLayer(group);draw()};
function detail(f,zoom){
 const p=f.properties;selectedProcess=f;group.clearLayers();const l=L.geoJSON(f,{interactive:false,style:{color:'#173c34',weight:3,fillOpacity:.12}}).addTo(group);if(p.disponibilidade?.geometry)L.geoJSON(p.disponibilidade.geometry,{interactive:false,style:{color:'#986e35',weight:2,dashArray:'6 5',fillOpacity:.12}}).addTo(group);
 if(zoom&&f.geometry&&l.getBounds().isValid())map.fitBounds(l.getBounds(),{padding:[45,45],maxZoom:15});
 const row=(k,v)=>'<dt>'+safe(k)+'</dt><dd>'+safe(v??'—')+'</dd>';
 $('fichaC').innerHTML='<h2>'+safe(p.p)+'</h2><p class="mut">'+safe(p.tit)+'</p><div class="summarybox"><b>Resumo do processo</b><p>Fase SIGMINE: <strong>'+safe(p.fase)+'</strong>. '+safe(p.subs||'Substância não informada')+' · '+safe(fmtArea(p.area))+' · '+safe(p.mun.join(', ')||'Município não identificado')+'.</p><p>Último evento: '+safe(p.ev||'Não informado')+'.</p></div><dl>'+row('Substância',p.subs)+row('Uso',p.uso)+row('Área principal',fmtArea(p.area))+(p.disponibilidade?row('Disponibilidade associada',fmtArea(p.disponibilidade.area)):'')+row('UFs',p.uf.join(', ')||'Não identificada')+row('Municípios',p.mun.join(', ')||'Não identificado')+row('Último evento',p.ev)+row('Base ANM',brdate(manifest.base_anm))+row('Alertas',p.alertas_dados?.join('; ')||'Sem alerta de consolidação')+'</dl><div class="row"><button class="button" id="favDetail"></button><button class="button" id="cmpDetail"></button><button class="button" id="copiarPid">Copiar número</button><button class="button" id="gisFicha">Exportar GIS</button><a class="button" href="https://www.gov.br/anm/pt-br/acesso-a-informacao/processos/consulta-a-processos/cadastro-mineiro" target="_blank" rel="noopener">Cadastro Mineiro ↗</a></div><div id="extraFicha"></div><p class="mut">Dados cartográficos do SIGMINE; confirme a situação administrativa no Cadastro Mineiro.</p>';
 $('copiarPid').onclick=()=>navigator.clipboard.writeText(p.p).then(()=>{$('copiarPid').textContent='Copiado'}).catch(()=>{$('copiarPid').textContent='Não foi possível copiar'});
 $('gisFicha').onclick=()=>{$('ficha').close();gisOpen([f])};bindDetail(p);if(window.MineraExtra)window.MineraExtra.detail(f);$('ficha').showModal()
}
function gisOpen(fs){gisData=fs.slice();setText('gisInfo',nf(fs.length)+' processo(s) · SIGMINE '+brdate(manifest.base_anm)+(fs.some(f=>!f.geometry)?' · Shapefile inclui somente poligonais válidas; GeoJSON mantém todos os registros.':''));setText('gisMsg','');$('gis').showModal()}
function downloadFile(name,blob){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),20000)}
async function gisExport(shp){$('shp').disabled=$('geo').disabled=true;setText('gisMsg','Preparando arquivo…');try{
 await new Promise(r=>setTimeout(r,25));const f=MineraFerramentas.features(gisData,manifest.base_anm),name='integrageo-'+(gisData.length===1?dig(gisData[0].properties.p):current)+'-'+manifest.base_anm;
 if(shp){if(!window.JSZip)await new Promise((resolve,reject)=>{let s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';s.onload=resolve;s.onerror=reject;document.head.append(s)});const z=new JSZip();for(const [ext,v] of Object.entries(MineraFerramentas.shape(f.filter(x=>x.geometry))))z.file(name+'.'+ext,v);z.file('LEIA-ME.txt','ANM/SIGMINE; base '+manifest.base_anm+'. SIRGAS 2000 (EPSG:4674). Geometrias simplificadas. Disponibilidade associada em atributo separado; confirme dados oficiais.');downloadFile(name+'.zip',await z.generateAsync({type:'blob',compression:'DEFLATE'}))}
 else downloadFile(name+'.geojson',new Blob([JSON.stringify({type:'FeatureCollection',features:f})],{type:'application/geo+json'}));
 setText('gisMsg','Arquivo gerado.'+(shp&&f.some(x=>!x.geometry)?' '+nf(f.filter(x=>!x.geometry).length)+' registro(s) sem polígono não incluído(s).':''))
 }catch(e){setText('gisMsg','Não foi possível exportar: '+e.message)}finally{$('shp').disabled=$('geo').disabled=false}}
$('uf').onchange=()=>openUF($('uf').value);['mun','fase','sub'].forEach(id=>$(id).onchange=filter);$('consulta').oninput=()=>{clearTimeout(filterTimer);filterTimer=setTimeout(filter,180)};
$('limpar').onclick=()=>{if(!manifest)return;clearTimeout(filterTimer);['num','mun','fase','sub','consulta'].forEach(id=>$(id).value='');$('ficha').close();showView('explore');openUF('')};$('mais').onclick=()=>{page+=40;list()};$('exportar').onclick=()=>gisOpen(filtered);$('shp').onclick=()=>gisExport(true);$('geo').onclick=()=>gisExport(false);
map.on('moveend',()=>{clearTimeout(mapTimer);mapTimer=setTimeout(()=>{if(view!=='indicators')draw()},120)});
$('pesquisaNacional').onsubmit=async e=>{e.preventDefault();const searchSeq=seq,id=dig($('num').value);if(!/^\d{5,10}$/.test(id)||id.length<5){setText('feedback','Digite o número e o ano do processo.');return} $('find').disabled=true;setText('feedback','Buscando no índice nacional…');try{
 index=index||await getJSON(manifest.indice,true);if(searchSeq!==seq)return;const pid=id.slice(0,-4).padStart(6,'0')+'/'+id.slice(-4);const match=index.find(([p])=>dig(p)===dig(pid));if(!match){setText('feedback','Processo não identificado na base publicada.');return}
 if(!match[1].length){setText('feedback','Processo encontrado, mas sem UF verificável. Consulte a ANM.');if(match[2])detail(match[2],false);return}
 const uf=match[1].includes(current)?current:match[1][0];if(await openUF(uf,match[0]))setText('feedback','Processo encontrado em '+match[1].join(', ')+'.')
 }catch(e){if(searchSeq===seq)setText('feedback','Não foi possível consultar o índice nacional.')}finally{$('find').disabled=false}};
async function init(){
 try{manifest=await getManifest();if(manifest.schema!==1||Object.keys(manifest.ufs).length!==27)throw Error('Manifesto nacional incompleto');
 states=await getJSON(manifest.mapa);setText('baseStatus','SIGMINE '+brdate(manifest.base_anm)+' · Processado em '+new Date(manifest.execucao).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+(dataBase!==ONLINE_DATA?' · Cópia local; consulta à atualização remota indisponível':''));setText('total',nf(manifest.total));fillStateOptions();$('uf').disabled=$('find').disabled=false;
 const q=new URLSearchParams(location.search);const uf=q.get('uf')||'';await openUF(manifest.ufs[uf]?uf:'',q.get('processo'))
 }catch(e){setText('baseStatus','Base nacional ainda em validação');notice('A primeira atualização está sendo preparada. O portal estadual de Goiás continua disponível.');setText('mapStatus','Aguardando dados validados');console.error(e)}
}
// interface functions are initialized before the data request.

const prefKey='minerago:brasil:v2:';
function readLocal(key,def){try{const x=JSON.parse(localStorage.getItem(prefKey+key));return x??def}catch{return def}}
function writeLocal(key,value){try{localStorage.setItem(prefKey+key,JSON.stringify(value));return true}catch{return false}}
function snapshot(p){return {p:p.p,uf:p.uf,tit:p.tit,fase:p.fase,subs:p.subs,mun:p.mun,area:p.area??null,disp:p.disponibilidade?.area??null,ev:p.ev,base:manifest?.base_anm||''}}
function changes(a,b){return [['fase','Fase'],['tit','Titular'],['ev','Último evento'],['area','Área'],['disp','Disponibilidade associada']].filter(([k])=>a[k]!==b[k]).map(([k,n])=>n+': '+(a[k]??'Não determinado')+' → '+(b[k]??'Não determinado'))}
let saved=readLocal('saved',{}), compared=readLocal('compare',[]), view='explore';
if(!saved||typeof saved!=='object'||Array.isArray(saved))saved={};
if(!Array.isArray(compared))compared=[];
function showView(v){const wasDashboard=view==='indicators';view=v;document.querySelector('.layout').classList.toggle('dashboard',v==='indicators');if(wasDashboard&&v!=='indicators')requestAnimationFrame(()=>{map.invalidateSize();draw()});document.querySelectorAll('.view').forEach(x=>x.hidden=x.id!=='view-'+v);document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-current',String(x.dataset.view===v)));document.querySelector('.side').scrollTop=0;renderActive()}
function updateCounts(){const n=Object.keys(saved).length;setText('savedCount',n);$('savedCount').hidden=!n;setText('compareCount',compared.length);$('compareCount').hidden=!compared.length}
function renderActive(){updateCounts();if(view==='profile')renderProfile();if(view==='saved')renderSaved();if(view==='compare')renderCompare();if(view==='about')renderAbout();if(view==='indicators'&&window.MineraExtra)window.MineraExtra.render();if(view==='environment'&&window.MineraExtra)window.MineraExtra.renderEnvironment()}
function bars(entries){if(!entries.length)return '<p class="mut">Sem dados para esta seleção.</p>';const max=Math.max(...entries.map(x=>x[1]),1);return entries.map(([name,n])=>'<div class="barrow"><div class="barlabels"><span>'+safe(name)+'</span><b>'+nf(n)+'</b></div><div class="bartrack"><div class="barfill" style="width:'+100*n/max+'%"></div></div></div>').join('')}
function ordered(map){return [...map].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'pt-BR'))}
function renderProfile(){if(!manifest){setText('profileSubtitle','Aguardando a base nacional.');return}
 if(!current){setText('profileSubtitle','Brasil · base '+brdate(manifest.base_anm));$('profileContent').innerHTML='<div class="stats"><div class="stat"><b>'+nf(manifest.total)+'</b><span>Processos únicos</span></div><div class="stat"><b>27</b><span>UFs disponíveis</span></div></div><h3 class="sectiontitle">Processos por UF</h3><p class="mut">Processos interestaduais entram nas listas de cada UF, uma só vez no total nacional.</p>'+bars(Object.values(manifest.ufs).map(x=>[x.nome,x.total]).sort((a,b)=>b[1]-a[1]));return}
 setText('profileSubtitle',manifest.ufs[current].nome+' · '+nf(filtered.length)+' processos na seleção atual');$('profileContent').innerHTML='<div class="stats"><div class="stat"><b>'+nf(filtered.length)+'</b><span>Processos filtrados</span></div><div class="stat"><b>'+nf(counts(filtered,p=>[p.subs]).size)+'</b><span>Substâncias registradas</span></div></div><h3 class="sectiontitle">Fases dos processos</h3>'+bars(ordered(counts(filtered,p=>[p.fase])))+'<h3 class="sectiontitle">Principais substâncias</h3>'+bars(ordered(counts(filtered,p=>[p.subs])).slice(0,12))+'<h3 class="sectiontitle">Municípios</h3><p class="mut">Um processo pode abranger vários municípios.</p>'+bars(ordered(counts(filtered,p=>p.mun.filter(m=>m.endsWith('('+current+')')))).slice(0,12))}
function checkSaved(features){let dirty=false;const lookup=new Map(features.map(f=>[f.properties.p,f.properties]));Object.values(saved).forEach(item=>{const p=lookup.get(item.p);if(!p)return;const latest=snapshot(p);item.latest=latest;item.delta=changes(item,latest);dirty=true});if(dirty)writeLocal('saved',saved)}
function bindDetail(p){const refresh=()=>{setText('favDetail',saved[p.p]?'★ Salvo':'☆ Salvar');setText('cmpDetail',compared.some(x=>x.p===p.p)?'Remover da comparação':'Comparar')};refresh();$('favDetail').onclick=()=>{if(saved[p.p])delete saved[p.p];else saved[p.p]=snapshot(p);if(!writeLocal('saved',saved))notice('Não foi possível gravar no armazenamento do navegador.');refresh();renderActive()};$('cmpDetail').onclick=()=>{const i=compared.findIndex(x=>x.p===p.p);if(i>=0)compared.splice(i,1);else if(compared.length<3)compared.push(snapshot(p));else{setText('cmpDetail','Limite de 3 processos');return}writeLocal('compare',compared);refresh();renderActive()}}
async function openStored(item){showView('explore');$('num').value=item.p;if(!$('find').disabled)$('pesquisaNacional').requestSubmit()}
function renderSaved(){const root=$('savedContent');root.replaceChildren();if(!Object.keys(saved).length){root.innerHTML='<p class="empty">Nenhum processo salvo. Abra uma ficha e selecione Salvar.</p>';return}Object.values(saved).forEach(item=>{const el=document.createElement('article');el.className='snapshot';el.innerHTML='<h3>'+safe(item.p)+'</h3><p>'+safe(item.tit)+'</p><p>'+safe(item.fase)+' · '+safe((item.uf||[]).join(', '))+'</p><p>Base ao salvar: '+safe(brdate(item.base))+'</p>'+(item.delta?.length?'<div class="notice"><b>Alterações identificadas</b><p>'+item.delta.map(safe).join('</p><p>')+'</p></div>':'')+'<div class="row"><button class="button primary" data-action="open">Abrir processo</button><button class="button" data-action="remove">Remover</button>'+(item.delta?.length?'<button class="button" data-action="accept">Marcar como visto</button>':'')+'</div>';el.querySelector('[data-action=open]').onclick=()=>openStored(item);el.querySelector('[data-action=remove]').onclick=()=>{delete saved[item.p];writeLocal('saved',saved);renderActive()};const ack=el.querySelector('[data-action=accept]');if(ack)ack.onclick=()=>{saved[item.p]=item.latest;writeLocal('saved',saved);renderActive()};root.append(el)})}
function renderCompare(){const root=$('compareContent');root.replaceChildren();if(!compared.length){root.innerHTML='<p class="empty">Nenhum processo selecionado. Abra uma ficha e selecione Comparar.</p>';return}
 const wrap=document.createElement('div');wrap.className='comparegrid';const rows=[['Titular',p=>p.tit],['UF',p=>(p.uf||[]).join(', ')],['Fase',p=>p.fase],['Substância',p=>p.subs],['Área',p=>fmtArea(p.area)],['Disponibilidade',p=>fmtArea(p.disp)],['Municípios',p=>(p.mun||[]).join(', ')],['Último evento',p=>p.ev],['Base consultada',p=>brdate(p.base)]];
 wrap.innerHTML='<table><thead><tr><th>Dados do processo</th>'+compared.map(p=>'<th>'+safe(p.p)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([k,f])=>'<tr><td>'+safe(k)+'</td>'+compared.map(p=>'<td>'+safe(f(p)||'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';root.append(wrap);compared.forEach((p,i)=>{let d=document.createElement('div');d.className='snapshot';d.innerHTML='<h3>'+safe(p.p)+'</h3><div class="row"><button class="button" data-action="open">Abrir</button><button class="button" data-action="remove">Remover</button></div>';d.querySelector('[data-action=open]').onclick=()=>openStored(p);d.querySelector('[data-action=remove]').onclick=()=>{compared.splice(i,1);writeLocal('compare',compared);renderActive()};root.append(d)});let p=document.createElement('p');p.className='mut';p.textContent='Comparação de registros nas datas indicadas; abra as fichas para consultar a publicação mais recente.';root.append(p)}
function renderAbout(){if(!manifest)return;const facts=[['Processos únicos',manifest.total],['Registros espaciais',manifest.poligonos],['Áreas indeterminadas',manifest.areas_indeterminadas],['Anomalias geométricas',manifest.anomalias_geometria],['Sem UF verificável',manifest.sem_uf],['Sem município',manifest.sem_municipio]];$('aboutContent').innerHTML='<p class="mut">Base SIGMINE de '+safe(brdate(manifest.base_anm))+' · Limites administrativos IBGE '+safe(manifest.malha_ibge)+'.</p><div class="datafacts">'+facts.map(([k,n])=>'<div class="stat"><b>'+nf(n??0)+'</b><span>'+safe(k)+'</span></div>').join('')+'</div><h3 class="sectiontitle">Fontes oficiais</h3><div class="abouttext"><p><a href="https://dadosabertos.anm.gov.br/SIGMINE/PROCESSOS_MINERARIOS/" target="_blank" rel="noopener">ANM / SIGMINE</a> — informações cartográficas e processuais disponíveis na base pública.</p><p><a href="https://www.ibge.gov.br/geociencias/organizacao-do-territorio/malhas-territoriais.html" target="_blank" rel="noopener">IBGE</a> — limites de estados e municípios.</p><p>Um processo minerário não representa necessariamente uma mina em operação. Confirme a situação administrativa, as licenças e a poligonal oficial nos órgãos competentes.</p><p>O robô nacional atualiza diariamente e mantém a última base válida em caso de falha.</p><p><a href="https://github.com/minerago/minerago.github.io/actions" target="_blank" rel="noopener">Acompanhar atualizações no GitHub ↗</a></p><p>Consulte a aba Indicadores para CFEM e AMB/RAL. Consulte as camadas nacionais para triagem territorial; licenciamento estadual ainda não integrado.</p></div>'}
document.querySelectorAll('[data-view]').forEach(x=>x.onclick=()=>showView(x.dataset.view));
let fontScale=Number(readLocal('fontScale',1))||1;
function setScale(s){fontScale=Math.max(.9,Math.min(1.25,s));document.documentElement.style.setProperty('--ui-scale',fontScale);writeLocal('fontScale',fontScale);map.invalidateSize()}
$('fontMinus').onclick=()=>setScale(fontScale-.05);$('fontPlus').onclick=()=>setScale(fontScale+.05);
const contrast=readLocal('contrast',false);document.body.classList.toggle('highcontrast',contrast);$('contraste').setAttribute('aria-pressed',String(!!contrast));$('contraste').onclick=()=>{const state=document.body.classList.toggle('highcontrast');$('contraste').setAttribute('aria-pressed',String(state));writeLocal('contrast',state)};
document.documentElement.style.setProperty('--ui-scale',fontScale);
const sat=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{attribution:'Tiles © Esri',maxZoom:19});let satellite=false;
$('baseSwitch').onclick=()=>{satellite=!satellite;if(satellite){map.removeLayer(base);sat.addTo(map);sat.bringToBack()}else{map.removeLayer(sat);base.addTo(map);base.bringToBack()}$('baseSwitch').setAttribute('aria-pressed',String(satellite));setText('baseSwitch',satellite?'▧ Ruas':'▧ Satélite')};
$('mapHome').onclick=()=>{if(manifest){showView('explore');openUF('')}};
let measuring=false,measurePoints=[];const measureLayer=L.layerGroup().addTo(map);
function measureRender(){measureLayer.clearLayers();measurePoints.forEach(p=>L.circleMarker(p,{radius:4,color:'#173c34',fillColor:'#fff',fillOpacity:1,interactive:false}).addTo(measureLayer));if(measurePoints.length>=2)L.polyline(measurePoints,{color:'#173c34',dashArray:'5 5',interactive:false}).addTo(measureLayer);let length=0;for(let i=1;i<measurePoints.length;i++)length+=map.distance(measurePoints[i-1],measurePoints[i]);let msg=measurePoints.length<2?'Clique no mapa para marcar pontos.':nf(Math.round(length))+' m de distância';if(measurePoints.length>=3){L.polygon(measurePoints,{color:'#173c34',fillOpacity:.12,interactive:false}).addTo(measureLayer);const rad=Math.PI/180,R=6378137;let a=0;for(let i=0;i<measurePoints.length;i++){const p=measurePoints[i],q=measurePoints[(i+1)%measurePoints.length];a+=(q.lng-p.lng)*rad*(2+Math.sin(p.lat*rad)+Math.sin(q.lat*rad))}const area=Math.abs(a*R*R/2);msg+=' · área aproximada '+nf(Math.round(area/100)/100)+' ha'}setText('measureValue',msg)}
$('measureToggle').onclick=()=>{measuring=!measuring;if(measuring&&window.MineraExtra){window.MineraExtra.closeLayers();window.MineraExtra.stopIdentify();}$('measureToggle').setAttribute('aria-pressed',String(measuring));$('measurePanel').hidden=!measuring;map.getContainer().style.cursor=measuring?'crosshair':'';if(!measuring){measurePoints=[];measureRender()}};map.on('click',e=>{if(measuring){measurePoints.push(e.latlng);measureRender()}});$('measureUndo').onclick=()=>{measurePoints.pop();measureRender()};$('measureClear').onclick=()=>{measurePoints=[];measureRender()};
updateCounts();init();
