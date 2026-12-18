'use strict';
const $=s=>document.getElementById(s), nf=n=>Number(n).toLocaleString('pt-BR'), clean=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(), dig=s=>String(s??'').replace(/\D/g,''), safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brdate=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):'—';
const fmtArea=n=>n===null||n===undefined?'Não determinada':nf(n)+' ha';
const FASES={'CONCESSÃO DE LAVRA':'#af4a43','LICENCIAMENTO':'#dd8b3d','LAVRA GARIMPEIRA':'#814c91','REGISTRO DE EXTRAÇÃO':'#825a3d','AUTORIZAÇÃO DE PESQUISA':'#397bb3','REQUERIMENTO DE PESQUISA':'#70b5a5','REQUERIMENTO DE LAVRA':'#e2bb57','DISPONIBILIDADE':'#9b8d72','APTO PARA DISPONIBILIDADE':'#b5a897'};
const phaseColor=s=>FASES[s]||'#819389';
const stateColor=n=>n>20000?'#174b3b':n>10000?'#38785a':n>5000?'#6a9971':n>1000?'#a5c5a2':'#dbe8d6';
let map=L.map('map',{preferCanvas:true}).setView([-14,-54],4), base=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap',maxZoom:19}).addTo(map);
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
function statesMap(){
 if(stateLayer)map.removeLayer(stateLayer);stateLayer=L.geoJSON(states,{style:f=>({color:'#fff',weight:1.1,fillColor:stateColor(manifest.ufs[f.properties.uf].total),fillOpacity:.82}),onEachFeature:(f,l)=>{
 const u=f.properties.uf, m=manifest.ufs[u];l.bindTooltip(safe(m.nome)+' · '+nf(m.total)+' processos',{sticky:true});
 l.on('click',()=>openUF(u));}}).addTo(map);map.fitBounds(stateLayer.getBounds(),{padding:[15,15],maxZoom:5});
 $('legenda').hidden=false;$('legenda').innerHTML='<b>Processos por UF</b>'+[['#dbe8d6','Até 1.000'],['#a5c5a2','1.001–5.000'],['#6a9971','5.001–10.000'],['#38785a','10.001–20.000'],['#174b3b','Mais de 20.000']].map(([c,t])=>'<div><i class="swatch" style="background:'+c+'"></i>'+t+'</div>').join('');
}
function fillStateOptions(){
 $('uf').replaceChildren(label('Brasil – todos os estados',''));
 Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')).forEach(([uf,m])=>$('uf').append(label(m.nome+' ('+uf+')',uf)));
}
function nationalList(){
 $('lista').replaceChildren();for(const [uf,m] of Object.entries(manifest.ufs).sort((a,b)=>b[1].total-a[1].total)){
  const b=document.createElement('button');b.className='item';b.innerHTML='<b>'+safe(m.nome)+' ('+uf+')</b><span>'+nf(m.total)+' processos</span>';b.onclick=()=>openUF(uf);$('lista').append(b)}
 $('mais').hidden=true;
}
function boundsFor(g){if(!g)return null;let a=[Infinity,Infinity,-Infinity,-Infinity];function walk(c){if(typeof c[0]==='number'){a[0]=Math.min(a[0],c[0]);a[1]=Math.min(a[1],c[1]);a[2]=Math.max(a[2],c[0]);a[3]=Math.max(a[3],c[1])}else c.forEach(walk)}walk(g.coordinates);return a}
function opts(id,values,defaultTitle){$(id).replaceChildren(label(defaultTitle,''));for(const [v,n] of [...values.entries()].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR')))$(id).append(label(v+' ('+nf(n)+')',v))}
function counts(arr,fn){const m=new Map();arr.forEach(f=>fn(f.properties).forEach(v=>{if(v)m.set(v,(m.get(v)||0)+1)}));return m}
function syncUrl(){const url=new URL(location.href);if(current)url.searchParams.set('uf',current);else url.searchParams.delete('uf');url.searchParams.delete('processo');history.replaceState(null,'',url)}
async function openUF(uf,pid=null){
 const token=++seq;current=uf;$('uf').value=uf;notice('');group.clearLayers();if(poly)map.removeLayer(poly);poly=null;if(stateLayer)map.removeLayer(stateLayer);if(marker)map.removeLayer(marker);marker=null;
 all=[];filtered=[];$('stateFilters').hidden=!uf;$('exportar').disabled=true;setText('feedback','');setText('mapTitle',uf?manifest.ufs[uf].nome:'Visão nacional');
 if(!uf){setText('subtotal',nf(Object.keys(manifest.ufs).length));setText('rotuloTotal','UFs disponíveis');setText('info','Selecione um estado. Processos presentes em mais de uma UF aparecem nas respectivas listas, mas contam uma única vez no Brasil.'+(manifest.sem_uf?' '+nf(manifest.sem_uf)+' sem UF verificável.':'')+(manifest.anomalias_geometria?' '+nf(manifest.anomalias_geometria)+' com alerta geométrico.':''));setText('mapStatus','Selecione um estado no mapa');statesMap();nationalList();syncUrl();return true}
 setText('rotuloTotal','Processos na seleção');setText('subtotal','…');setText('mapStatus','Carregando poligonais…');$('lista').innerHTML='<p class="empty">Carregando dados de '+safe(manifest.ufs[uf].nome)+'…</p>';
 $('legenda').hidden=true;
 try{
  const data=await getJSON(manifest.ufs[uf],true);if(token!==seq)return false;
  if(!Array.isArray(data.features)||data.features.length!==manifest.ufs[uf].total)throw Error('Dados divergentes do manifesto');
  all=data.features;all.forEach(f=>{f._bounds=boundsFor(f.geometry);const p=f.properties;p._search=clean(p.tit+' '+p.p)+' '+dig(p.p)});
  opts('mun',counts(all,p=>p.mun.filter(m=>m.endsWith('('+uf+')'))),'Todos');opts('fase',counts(all,p=>[p.fase]),'Todas');opts('sub',counts(all,p=>[p.subs]),'Todas');$('consulta').value='';
  if(states){const f=states.features.find(f=>f.properties.uf===uf);if(f){stateLayer=L.geoJSON(f,{interactive:false,style:{color:'#24604a',weight:2,fillOpacity:0.03}}).addTo(map);map.fitBounds(stateLayer.getBounds(),{padding:[25,25],maxZoom:8})}}
  filter();syncUrl();if(pid){const f=all.find(x=>x.properties.p===pid);if(f)detail(f,true)}return true
 }catch(e){if(token===seq){notice('Não foi possível carregar esta UF. A base anterior não foi substituída pelo navegador. Tente novamente.');setText('mapStatus','Falha ao carregar');$('lista').textContent='';setText('feedback',e.message)}return false}
}
function filter(){
 if(!current)return;const mun=$('mun').value,fase=$('fase').value,sub=$('sub').value,s=clean($('consulta').value.trim());
 filtered=all.filter(f=>{const p=f.properties;return(!mun||p.mun.includes(mun))&&(!fase||p.fase===fase)&&(!sub||p.subs===sub)&&(!s||p._search.includes(s))});page=40;setText('subtotal',nf(filtered.length));setText('info',nf(filtered.length)+' processos filtrados de '+nf(all.length)+' em '+manifest.ufs[current].nome+'.');$('exportar').disabled=!filtered.length;list();draw();
}
function list(){
 $('lista').replaceChildren();for(const f of filtered.slice(0,page)){const p=f.properties,b=document.createElement('button');b.className='item';b.innerHTML='<b>'+safe(p.p)+'</b><span>'+safe(p.tit||'Titular não informado')+'</span><span class="tag">'+safe(p.fase)+'</span><span>'+safe(p.subs)+' · '+safe(fmtArea(p.area))+'</span><span>'+safe(p.mun.join(', ')||'Município não identificado')+'</span>';b.onclick=()=>detail(f,true);$('lista').append(b)}
 if(!filtered.length)$('lista').innerHTML='<p class="empty">Nenhum processo com esses filtros.</p>';
 $('mais').hidden=page>=filtered.length;
}
function draw(){
 if(!current||!all.length)return;if(poly)map.removeLayer(poly);poly=null;const b=map.getBounds();
 const visible=filtered.filter(f=>{const a=f._bounds;return a&&a[0]<=b.getEast()&&a[2]>=b.getWest()&&a[1]<=b.getNorth()&&a[3]>=b.getSouth()});
 // Não recortar silenciosamente nem travar em celulares com dezenas de milhares de polígonos.
 if(visible.length>6500){setText('mapStatus',nf(visible.length)+' na vista — aproxime ou filtre para desenhar');}
 else{poly=L.geoJSON(visible,{style:f=>({color:phaseColor(f.properties.fase),weight:0.9,fillOpacity:.35}),onEachFeature:(f,l)=>l.on('click',()=>detail(f,false))}).addTo(map);setText('mapStatus',nf(visible.length)+' poligonais na vista · '+nf(filtered.length)+' na seleção'+(filtered.some(f=>!f.geometry)?' · '+nf(filtered.filter(f=>!f.geometry).length)+' sem poligonal válida':''))}
 const phases=counts(filtered,p=>[p.fase]);$('legenda').hidden=false;$('legenda').innerHTML='<details><summary>Legenda das fases</summary>'+[...phases].map(([p,n])=>'<div><i class="swatch" style="background:'+phaseColor(p)+'"></i>'+safe(p)+' · '+nf(n)+'</div>').join('')+'</details>';
}
function detail(f,zoom){
 const p=f.properties;selectedProcess=f;group.clearLayers();const l=L.geoJSON(f,{interactive:false,style:{color:'#173c34',weight:3,fillOpacity:.12}}).addTo(group);if(p.disponibilidade?.geometry)L.geoJSON(p.disponibilidade.geometry,{interactive:false,style:{color:'#986e35',weight:2,dashArray:'6 5',fillOpacity:.12}}).addTo(group);
 if(zoom&&f.geometry&&l.getBounds().isValid())map.fitBounds(l.getBounds(),{padding:[45,45],maxZoom:15});
 const row=(k,v)=>'<dt>'+safe(k)+'</dt><dd>'+safe(v??'—')+'</dd>';
 $('fichaC').innerHTML='<h2>'+safe(p.p)+'</h2><p class="mut">'+safe(p.tit)+'</p><div class="notice">Fase SIGMINE: '+safe(p.fase)+'</div><dl>'+row('Substância',p.subs)+row('Uso',p.uso)+row('Área principal',fmtArea(p.area))+(p.disponibilidade?row('Disponibilidade associada',fmtArea(p.disponibilidade.area)):'')+row('UFs',p.uf.join(', ')||'Não identificada')+row('Municípios',p.mun.join(', ')||'Não identificado')+row('Último evento',p.ev)+row('Base ANM',brdate(manifest.base_anm))+row('Alertas',p.alertas_dados?.join('; ')||'Sem alerta de consolidação')+'</dl><div class="row"><button class="button" id="copiarPid">Copiar número</button><button class="button" id="gisFicha">Exportar GIS</button><a class="button" href="https://www.gov.br/anm/pt-br/acesso-a-informacao/processos/consulta-a-processos/cadastro-mineiro" target="_blank" rel="noopener">Cadastro Mineiro ↗</a></div><p class="mut">Dados cartográficos do SIGMINE; confirme a situação administrativa no Cadastro Mineiro.</p>';
 $('copiarPid').onclick=()=>navigator.clipboard.writeText(p.p).then(()=>{$('copiarPid').textContent='Copiado'}).catch(()=>{$('copiarPid').textContent='Não foi possível copiar'});
 $('gisFicha').onclick=()=>{$('ficha').close();gisOpen([f])};$('ficha').showModal()
}
function gisOpen(fs){gisData=fs.slice();setText('gisInfo',nf(fs.length)+' processo(s) · SIGMINE '+brdate(manifest.base_anm)+(fs.some(f=>!f.geometry)?' · Shapefile inclui somente poligonais válidas; GeoJSON mantém todos os registros.':''));setText('gisMsg','');$('gis').showModal()}
function downloadFile(name,blob){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),20000)}
async function gisExport(shp){$('shp').disabled=$('geo').disabled=true;setText('gisMsg','Preparando arquivo…');try{
 await new Promise(r=>setTimeout(r,25));const f=MineraFerramentas.features(gisData,manifest.base_anm),name='minerago-brasil-'+(gisData.length===1?dig(gisData[0].properties.p):current)+'-'+manifest.base_anm;
 if(shp){if(!window.JSZip)await new Promise((resolve,reject)=>{let s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';s.onload=resolve;s.onerror=reject;document.head.append(s)});const z=new JSZip();for(const [ext,v] of Object.entries(MineraFerramentas.shape(f.filter(x=>x.geometry))))z.file(name+'.'+ext,v);z.file('LEIA-ME.txt','ANM/SIGMINE; base '+manifest.base_anm+'. SIRGAS 2000 (EPSG:4674). Geometrias simplificadas. Disponibilidade associada em atributo separado; confirme dados oficiais.');downloadFile(name+'.zip',await z.generateAsync({type:'blob',compression:'DEFLATE'}))}
 else downloadFile(name+'.geojson',new Blob([JSON.stringify({type:'FeatureCollection',features:f})],{type:'application/geo+json'}));
 setText('gisMsg','Arquivo gerado.'+(shp&&f.some(x=>!x.geometry)?' '+nf(f.filter(x=>!x.geometry).length)+' registro(s) sem polígono não incluído(s).':''))
 }catch(e){setText('gisMsg','Não foi possível exportar: '+e.message)}finally{$('shp').disabled=$('geo').disabled=false}}
$('uf').onchange=()=>openUF($('uf').value);['mun','fase','sub'].forEach(id=>$(id).onchange=filter);$('consulta').oninput=()=>{clearTimeout(filterTimer);filterTimer=setTimeout(filter,180)};
$('limpar').onclick=()=>{['mun','fase','sub','consulta'].forEach(id=>$(id).value='');filter()};$('mais').onclick=()=>{page+=40;list()};$('exportar').onclick=()=>gisOpen(filtered);$('shp').onclick=()=>gisExport(true);$('geo').onclick=()=>gisExport(false);
map.on('moveend',()=>{clearTimeout(mapTimer);mapTimer=setTimeout(draw,120)});
$('pesquisaNacional').onsubmit=async e=>{e.preventDefault();const id=dig($('num').value);if(!/^\d{5,10}$/.test(id)||id.length<5){setText('feedback','Digite o número e o ano do processo.');return} $('find').disabled=true;setText('feedback','Buscando no índice nacional…');try{
 index=index||await getJSON(manifest.indice,true);const pid=id.slice(0,-4).padStart(6,'0')+'/'+id.slice(-4);const match=index.find(([p])=>dig(p)===dig(pid));if(!match){setText('feedback','Processo não identificado na base publicada.');return}
 if(!match[1].length){setText('feedback','Processo encontrado, mas sem UF verificável. Consulte a ANM.');if(match[2])detail(match[2],false);return}
 const uf=match[1].includes(current)?current:match[1][0];if(await openUF(uf,match[0]))setText('feedback','Processo encontrado em '+match[1].join(', ')+'.')
 }catch(e){setText('feedback','Não foi possível consultar o índice nacional.')}finally{$('find').disabled=false}};
async function init(){
 try{manifest=await getManifest();if(manifest.schema!==1||Object.keys(manifest.ufs).length!==27)throw Error('Manifesto nacional incompleto');
 states=await getJSON(manifest.mapa);setText('baseStatus','SIGMINE '+brdate(manifest.base_anm)+' · Processado em '+new Date(manifest.execucao).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+(dataBase!==ONLINE_DATA?' · Cópia local; consulta à atualização remota indisponível':''));setText('total',nf(manifest.total));fillStateOptions();$('uf').disabled=$('find').disabled=false;
 const q=new URLSearchParams(location.search);const uf=q.get('uf')||'';await openUF(manifest.ufs[uf]?uf:'',q.get('processo'))
 }catch(e){setText('baseStatus','Base nacional ainda em validação');notice('A primeira atualização está sendo preparada. O portal estadual de Goiás continua disponível.');setText('mapStatus','Aguardando dados validados');console.error(e)}
}
init();
