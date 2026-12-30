/* UnificaGeo Brasil · Geociência: perfil geológico do ponto, vizinhança do processo e cortina para comparar mapas. */
(function(){
'use strict';
const B=IntegraBR,E=B.esc;
const SGB='https://geoportal.sgb.gov.br/server/rest/services/',ANM='https://geo.anm.gov.br/arcgis/rest/services/';
const UF_GEO={AC:29,AL:30,AP:0,AM:1,CE:2,ES:3,GO:4,MA:5,MT:6,MS:7,MG:8,PA:9,PR:10,PE:28,PI:11,RJ:12,RN:13,RS:14,RO:26,RR:27,SC:16,SP:17,SE:18,TO:19};
const SKIP=/^(objectid|fid|shape|shape_|shape\.|globalid|record_hash|id_|st_|gid$|ogc_fid|grupo$|created|last_edited)/i;
const km=(a,b)=>{const R=6371,r=Math.PI/180,dl=(b[1]-a[1])*r,dg=(b[0]-a[0])*r,x=Math.sin(dl/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.sqrt(x))};
const fkm=d=>d<1?Math.round(d*1000)+' m':d.toLocaleString('pt-BR',{maximumFractionDigits:1})+' km';
let jsN=0;
function jsonp(url,params,timeout){return new Promise((ok,fail)=>{const cb='__igq'+(++jsN)+Date.now().toString(36),sc=document.createElement('script');let t;
 const end=()=>{clearTimeout(t);try{delete window[cb]}catch{window[cb]=undefined}sc.remove()};
 window[cb]=j=>{end();ok(j)};const u=new URL(url);for(const [k,v] of Object.entries({...params,callback:cb}))u.searchParams.set(k,v);
 sc.src=u.href;sc.onerror=()=>{end();fail(Error('serviço indisponível'))};t=setTimeout(()=>{end();fail(Error('tempo esgotado'))},timeout);document.head.append(sc)})}
async function q(url,params,timeout=22000){
 const all={f:'json',where:'1=1',outFields:'*',returnGeometry:'false',...params};let j;
 if(url.startsWith(SGB))j=await jsonp(url+'/query',all,Math.min(timeout,18000));
 else{const r=await B.fetchRetry(url+'/query',{method:'POST',body:new URLSearchParams(all),signal:AbortSignal.timeout(timeout)},1);j=await r.json()}
 if(j?.error)throw Error(j.error.message||'consulta recusada');return j}
const pt=(lng,lat,dist)=>({geometry:lng.toFixed(6)+','+lat.toFixed(6),geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',...(dist?{distance:String(dist),units:'esriSRUnit_Meter'}:{})});
function attrs(a,prefer){
 const keys=Object.keys(a||{}),pick=prefer?prefer.filter(k=>keys.includes(k)):[];
 const rest=keys.filter(k=>!SKIP.test(k)&&!pick.includes(k)&&a[k]!==null&&a[k]!==''&&String(a[k]).length<240);
 return (pick.length?pick:rest.slice(0,5)).filter(k=>a[k]!==null&&a[k]!=='').map(k=>[k,a[k]])}
const nomeCampo=k=>k.replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase());
function inPoly(pnt,ring){let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,yi]=ring[i],[xj,yj]=ring[j];if((yi>pnt[1])!==(yj>pnt[1])&&pnt[0]<(xj-xi)*(pnt[1]-yi)/(yj-yi)+xi)c=!c}return c}
const contains=(g,p)=>B.polysOf(g).some(poly=>inPoly(p,poly[0])&&!poly.slice(1).some(h=>inPoly(p,h)));
const ufDoPonto=p=>states?.features?.find(f=>contains(f.geometry,p))?.properties?.uf||current;

/* ---------- Perfil geológico do ponto ---------- */
let picking=false;
function startPick(){
 if(typeof measuring!=='undefined'&&measuring)$('measureToggle').click();
 if(typeof areaMode!=='undefined'&&areaMode&&typeof stopAreaMode==='function')stopAreaMode();
 window.MineraExtra?.stopIdentify?.();window.MineraExtra?.closeLayers?.();
 picking=true;$('pontoToggle').setAttribute('aria-pressed','true');map.getContainer().classList.add('pickmode');
 window.igToast?.('Clique no mapa para ver o perfil geológico do ponto.');
}
function stopPick(){picking=false;$('pontoToggle').setAttribute('aria-pressed','false');map.getContainer().classList.remove('pickmode')}
map.on('click',e=>{if(!picking)return;stopPick();perfil(e.latlng.lng,e.latlng.lat)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&picking)stopPick()});
const marca=L.layerGroup().addTo(map);

const NO_PONTO=[
 ['Geologia 1:1.000.000 (Carta do Brasil)','geologia/litoestratigrafia_1000000',0,['SIGLA','NOME','NOME_PAI','LITOTIPOS','ERA_MAX','ERA_MIN','IDADE_MAX','IDADE_MIN']],
 ['Geologia 1:250.000','geologia/litoestratigrafia_250000',0,['SIGLA','NOME','NOME_PAI','LITOTIPOS','ERA_MAX','IDADE_MAX','IDADE_MIN']],
 ['Mapa geológico estadual','geologia/litoestratigrafia_estados',null,['SIGLA','NOME','NOME_PAI','LITOTIPOS','ERA_MAX','IDADE_MAX','IDADE_MIN']],
 ['Província estrutural','Mapa_de_Províncias_Estruturais',0,['PROVINCIA']],
 ['Bacia sedimentar','geologia/bacias_sedimentares',0,['nome_bacia']],
 ['Província aurífera','Províncias_e_Distritos_Auríferos_do_Brasil',0,['PROV_AURIF']],
 ['Distrito aurífero','Províncias_e_Distritos_Auríferos_do_Brasil',1,null],
 ['Geodiversidade','gestaoterritorial/geodiversidade_1000000',0,null],
 ['Solos (PronaSolos)','pronasolos/IBGE_solos_250k',0,null],
 ['Domínio hidrogeológico','hidrologia/Dominios_hidrogeologicos_Brasil',0,null],
 ['Aerolevantamentos geofísicos que cobrem o ponto','geofisica/aerogeofisica',0,['TITULO']],
 ['Cartas de anomalia aerogeofísica','geofisica/cartas_anomalia',0,null]];
const PERTO=[
 ['Ocorrências e recursos minerais','geologia/ocorrencias',0,['TOPONIMIA','SUBSTANCIAS','SUBSTANCIA','STATUS_ECONOMICO','GRAU_DE_IMPORTANCIA'],true],
 ['Furos de sondagem','geologia/furos_sondagem',0,['PROJETO','PROFUNDIDADE','ANO'],false],
 ['Datações geocronológicas','geologia/geocronologia',0,['TOPONIMIA','METODO','IDADE'],false],
 ['Geossítios','gestaoterritorial/geossit',0,['nome'],true]];
const GEOQ=[[2,'sedimento de corrente'],[1,'concentrado de bateia'],[5,'solo'],[4,'rocha'],[0,'água'],[7,'mineral/minério']];

async function perfil(lng,lat){
 marca.clearLayers();L.circle([lat,lng],{radius:10000,color:'#b5652b',weight:1.5,dash:'6 5',fill:false,interactive:false}).addTo(marca);L.circleMarker([lat,lng],{radius:7,color:'#fff',weight:2,fillColor:'#b5652b',fillOpacity:1,interactive:false}).addTo(marca);
 const dlg=$('ponto'),out=$('pontoC'),p=[lng,lat],uf=ufDoPonto(p);dlg.showModal();
 out.innerHTML='<span class="eyebrow">Perfil do ponto</span><h2>'+lat.toFixed(5)+'°, '+lng.toFixed(5)+'°'+(uf?' · '+E(manifest?.ufs?.[uf]?.nome||uf):'')+'</h2><p class="mut small">Consulta ao vivo nos serviços do Serviço Geológico do Brasil (SGB) e da ANM. Raio de vizinhança: 10 km.</p>'+
  '<div id="pAqui" class="pgrid"><p class="mut">Consultando geologia…</p></div><h3 class="psec">Num raio de 10 km</h3><div id="pPerto" class="pgrid"><p class="mut">Consultando ocorrências, sondagens, geoquímica, minas e barragens…</p></div><h3 class="psec">Processos minerários</h3><div id="pProc"></div>'+
  '<p class="notice small">Dados públicos em escalas regionais: servem para orientar e não substituem mapeamento de detalhe nem visita de campo.</p>';
 // processos (locais)
 $('pProc').innerHTML=procHTML(p);bindProc($('pProc'));
 const aqui=await Promise.all(NO_PONTO.map(async([t,svc,lid,pref])=>{
  if(lid===null){lid=UF_GEO[uf];if(lid===undefined)return null;t+=' · '+(manifest?.ufs?.[uf]?.nome||uf)}
  try{const j=await q(SGB+svc+'/MapServer/'+lid,{...pt(lng,lat),resultRecordCount:'5'});return [t,(j.features||[]).map(f=>attrs(f.attributes,pref))]}catch{
   if(svc==='geologia/litoestratigrafia_estados'&&uf){try{const d=await dadosGeo(uf);const hit=d.features.filter(f=>{const b=f._bb;return p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3]&&contains(f.geometry,p)});return [t+' (cópia UnificaGeo)',hit.map(f=>[['SIGLA',f.properties[1]],['NOME',f.properties[2]],['LITOTIPOS',f.properties[3]],['ERA_MAX',f.properties[4]]].filter(x=>x[1]))]}catch{}}
   return [t,null]}}));
 if(!document.body.contains(out)||!dlg.open)return;
 $('pAqui').innerHTML=aqui.filter(Boolean).map(([t,rows])=>'<section class="pcard"><h4>'+E(t)+'</h4>'+(rows===null?'<p class="mut small">Serviço indisponível agora.</p>':!rows.length?'<p class="mut small">Sem feição neste ponto.</p>':rows.map(r=>'<dl>'+r.map(([k,v])=>'<dt>'+E(nomeCampo(k))+'</dt><dd>'+E(typeof v==='number'?v.toLocaleString('pt-BR'):v)+'</dd>').join('')+'</dl>').join(''))+'</section>').join('');
 const [perto,geoq,minas,barr]=await Promise.all([
  Promise.all(PERTO.map(async([t,svc,lid,pref,lista])=>{try{const [c,j]=await Promise.all([q(SGB+svc+'/MapServer/'+lid,{...pt(lng,lat,10000),returnCountOnly:'true'}),lista?q(SGB+svc+'/MapServer/'+lid,{...pt(lng,lat,10000),resultRecordCount:'12'}):Promise.resolve({features:[]})]);return [t,c.count,(j.features||[]).map(f=>attrs(f.attributes,pref))]}catch{return [t,null,[]]}})),
  Promise.all(GEOQ.map(async([lid,t])=>{try{const c=await q(SGB+'geoquimica/geoquimica_integrada/MapServer/'+lid,{...pt(lng,lat,10000),returnCountOnly:'true'});return [t,c.count]}catch{return [t,null]}})),
  vizANM('Producao/Empreendimentos/MapServer/0',lng,lat,['Nmempreend','Substancia','NMMunicipio']),
  vizANM('Producao/Barragens_Dashboard_Publico/MapServer/0',lng,lat,['NMBarragem','DSCategoriaRisco','DSDanoPotencialAssociado'])]);
 if(!dlg.open)return;
 const gq=geoq.filter(x=>x[1]),gqTxt=geoq.every(x=>x[1]===null)?'<p class="mut small">Serviço indisponível agora.</p>':gq.length?'<ul class="plist">'+gq.map(([t,n])=>'<li><b>'+nf(n)+'</b> amostras de '+E(t)+'</li>').join('')+'</ul>':'<p class="mut small">Nenhuma amostra.</p>';
 $('pPerto').innerHTML=perto.map(([t,n,rows])=>'<section class="pcard"><h4>'+E(t)+(n?' <span class="tag">'+nf(n)+'</span>':'')+'</h4>'+(n===null?'<p class="mut small">Serviço indisponível agora.</p>':!n?'<p class="mut small">Nenhum.</p>':rows.length?'<ul class="plist">'+rows.map(r=>'<li>'+r.map(([,v])=>E(v)).join(' · ')+'</li>').join('')+(n>rows.length?'<li class="mut">e mais '+nf(n-rows.length)+'</li>':'')+'</ul>':'')+'</section>').join('')+
  '<section class="pcard"><h4>Geoquímica (SGB)</h4>'+gqTxt+'</section>'+listaANM('Minas declaradas (RAL)',minas,p)+listaANM('Barragens de mineração',barr,p);
}
async function vizANM(path,lng,lat,pref,dist=10000,env=null){
 try{const j=await q(ANM+path,{...(env?{geometry:env,geometryType:'esriGeometryEnvelope',inSR:'4326',spatialRel:'esriSpatialRelIntersects',distance:String(dist),units:'esriSRUnit_Meter'}:pt(lng,lat,dist)),returnGeometry:'true',outSR:'4326',resultRecordCount:'40'});
  return (j.features||[]).map(f=>({a:attrs(f.attributes,pref),xy:f.geometry?(f.geometry.x!=null?[f.geometry.x,f.geometry.y]:f.geometry.points?.[0]||null):null}))}catch{return null}}
function listaANM(t,rows,p){
 if(rows===null)return '<section class="pcard"><h4>'+E(t)+'</h4><p class="mut small">Serviço indisponível agora.</p></section>';
 rows.forEach(r=>r.d=r.xy?km(p,r.xy):null);rows.sort((a,b)=>(a.d??1e9)-(b.d??1e9));
 return '<section class="pcard"><h4>'+E(t)+(rows.length?' <span class="tag">'+nf(rows.length)+(rows.length>=40?'+':'')+'</span>':'')+'</h4>'+(rows.length?'<ul class="plist">'+rows.slice(0,12).map(r=>'<li>'+r.a.map(([,v])=>E(v)).join(' · ')+(r.d!=null?' <span class="mut">· '+fkm(r.d)+'</span>':'')+'</li>').join('')+'</ul>':'<p class="mut small">Nenhuma.</p>')+'</section>'}
function procHTML(p){
 if(!all?.length)return '<p class="mut small">Escolha um estado no mapa para cruzar o ponto com os processos.</p>';
 const sobre=all.filter(f=>{const b=f.properties.c;return b&&km(p,b)<60&&contains(f.geometry,p)});
 const viz=all.map(f=>({f,d:f.properties.c?km(p,f.properties.c):1e9})).filter(x=>x.d<=10).sort((a,b)=>a.d-b.d);
 const fases=new Map();viz.forEach(({f})=>fases.set(f.properties.fase,(fases.get(f.properties.fase)||0)+1));
 return '<p>'+(sobre.length?'<b>O ponto está dentro de '+nf(sobre.length)+' processo'+(sobre.length>1?'s':'')+':</b> '+sobre.map(f=>'<button class="linkbtn" data-proc="'+E(f.properties.p)+'">'+E(f.properties.p)+'</button> ('+E(nice(f.properties.fase))+', '+E(f.properties.tit)+')').join('; '):'<b>O ponto está fora de processos minerários</b> na base SIGMINE carregada.')+'</p>'+
  '<p class="mut small">'+nf(viz.length)+' processos com centro a até 10 km'+(viz.length?': '+[...fases].sort((a,b)=>b[1]-a[1]).map(([k,n])=>nf(n)+' '+nice(k).toLowerCase()).join(', '):'')+'.</p>'+
  (viz.length?'<ul class="plist">'+viz.slice(0,10).map(({f,d})=>'<li><i class="swatch" style="background:'+phaseColor(f.properties.fase)+'"></i><button class="linkbtn" data-proc="'+E(f.properties.p)+'">'+E(f.properties.p)+'</button> · '+E(nice(f.properties.subs))+' · '+E(f.properties.tit)+' <span class="mut">· '+fkm(d)+'</span></li>').join('')+'</ul>':'')}
function bindProc(root){root.querySelectorAll('[data-proc]').forEach(b=>b.onclick=()=>{root.closest('dialog')?.close();openUF(current,b.dataset.proc)})}

/* ---------- Vizinhança na ficha do processo ---------- */
function vizinhanca(f){
 const sec=document.createElement('section');sec.className='extra-block';const p=f.properties,c=p.c;
 if(!c){sec.innerHTML='';return sec}
 const viz=(all||[]).filter(g=>g!==f&&g.properties.c).map(g=>({g,d:km(c,g.properties.c)})).filter(x=>x.d<=10).sort((a,b)=>a.d-b.d);
 const tit=viz.filter(x=>/LAVRA|LICENCIAMENTO|REGISTRO DE EXTRA/.test(x.g.properties.fase)&&!/REQUERIMENTO/.test(x.g.properties.fase)).length;
 const mesmo=viz.filter(x=>x.g.properties.tit===p.tit).length;
 sec.innerHTML='<h3>Vizinhança · raio de 10 km</h3><p>'+nf(viz.length)+' processos vizinhos (centro a até 10 km), '+nf(tit)+' com título de lavra'+(mesmo?', '+nf(mesmo)+' do mesmo titular':'')+'.</p>'+
  (viz.length?'<ul class="plist">'+viz.slice(0,8).map(({g,d})=>'<li><i class="swatch" style="background:'+phaseColor(g.properties.fase)+'"></i><button class="linkbtn" data-proc="'+E(g.properties.p)+'">'+E(g.properties.p)+'</button> · '+E(nice(g.properties.subs))+' · '+E(g.properties.tit)+' <span class="mut">· '+fkm(d)+'</span></li>').join('')+'</ul>':'')+
  '<div id="vizANM" class="pgrid"><p class="mut small">Consultando minas e barragens da ANM…</p></div>';
 sec.querySelectorAll('[data-proc]').forEach(b=>b.onclick=()=>openUF(current,b.dataset.proc));
 const bb=B.bbox?B.bbox(f.geometry):null,env=Array.isArray(bb)&&bb.length===4?bb.map(x=>(+x).toFixed(6)).join(','):null;
 Promise.all([vizANM('Producao/Empreendimentos/MapServer/0',c[0],c[1],['Nmempreend','Substancia','NMMunicipio'],10000,env),vizANM('Producao/Barragens_Dashboard_Publico/MapServer/0',c[0],c[1],['NMBarragem','DSCategoriaRisco','DSDanoPotencialAssociado'],10000,env)]).then(([m,b])=>{
  const box=sec.querySelector('#vizANM');if(!box)return;
  let resumoB='';if(b&&b.length){b.forEach(r=>r.d=r.xy?km(c,r.xy):null);const o=b.filter(r=>r.d!=null).sort((x,y)=>x.d-y.d)[0];
   if(o){const v=k=>(o.a.find(x=>x[0]===k)||[])[1]||'?',ris=v('DSCategoriaRisco'),dpa=v('DSDanoPotencialAssociado'),alto=/alto/i.test(ris+dpa);
    resumoB='<div class="barrnear'+(alto?' alto':'')+'"><b>Barragem mais próxima: '+fkm(o.d)+'</b> · '+E(v('NMBarragem'))+'<br>Categoria de risco <span class="tag">'+E(ris)+'</span> · Dano potencial associado <span class="tag">'+E(dpa)+'</span><small>Fonte: ANM · SIGBM. Risco = estado de conservação da estrutura; dano potencial = impacto se romper.</small></div>'}}
  else if(b)resumoB='<div class="barrnear ok"><b>Nenhuma barragem de mineração</b> cadastrada no SIGBM num raio de 10 km.</div>';
  box.innerHTML=resumoB+listaANM('Minas declaradas (RAL)',m,c)+listaANM('Barragens de mineração',b,c)});
 return sec}

/* ---------- Cortina: comparar mapas lado a lado ---------- */
map.createPane('cortina');const pane=map.getPane('cortina');pane.style.zIndex=360;pane.style.pointerEvents='none';
const DIREITA={sat:['Satélite (Esri World Imagery)','https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
 topo:['Relevo (Esri World Topo)','https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'],
 osm:['Ruas (OpenStreetMap)','https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
 s2018:['Sentinel-2 · 2018 (EOX, uso não comercial)','https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2018_3857/default/g/{z}/{y}/{x}.jpg'],s2019:['Sentinel-2 · 2019 (EOX, uso não comercial)','https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2019_3857/default/g/{z}/{y}/{x}.jpg'],s2023:['Sentinel-2 · 2023 (EOX, uso não comercial)','https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg'],s2025:['Sentinel-2 · 2025 (EOX, uso não comercial)','https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg']};
let cort=null,frac=.5,qual='sat';
function clip(){if(!cort)return;const s=map.getSize(),nw=map.containerPointToLayerPoint([0,0]),se=map.containerPointToLayerPoint(s),x=map.containerPointToLayerPoint([s.x*frac,0]).x;pane.style.clip='rect('+[nw.y,se.x,se.y,x].map(v=>Math.round(v)+'px').join(',')+')';cort.bar.style.left=(frac*100)+'%'}
function startCortina(){
 if(cort)return stopCortina();
 const ativa=['lito','litouf','lito250','geo'].some(k=>window.MineraExtra?.isActive?.(k));
 if(!ativa)window.MineraExtra?.setLayer?.('lito',true);
 const tl=L.tileLayer(DIREITA[qual][1],{pane:'cortina',maxZoom:19,maxNativeZoom:qual.startsWith('s2')?15:19,attribution:'Esri, Maxar, OpenStreetMap, Sentinel-2 cloudless © EOX'}).addTo(map);
 const bar=L.DomUtil.create('div','cortina-bar',map.getContainer());
 bar.innerHTML='<span class="cl">Mapa e camadas ligadas</span><button class="cortina-h" aria-label="Arrastar a cortina. Use as setas." type="button">⟷</button><span class="cr"><select aria-label="Mapa da direita">'+Object.entries(DIREITA).map(([k,v])=>'<option value="'+k+'"'+(k===qual?' selected':'')+'>'+v[0]+'</option>').join('')+'</select></span>';
 L.DomEvent.disableClickPropagation(bar);L.DomEvent.disableScrollPropagation(bar);
 const h=bar.querySelector('.cortina-h');
 const mover=ev=>{const r=map.getContainer().getBoundingClientRect();frac=Math.min(.97,Math.max(.03,(ev.clientX-r.left)/r.width));clip()};
 h.onpointerdown=ev=>{ev.preventDefault();h.setPointerCapture(ev.pointerId);map.dragging.disable();h.onpointermove=mover;h.onpointerup=()=>{h.onpointermove=null;map.dragging.enable()}};
 h.onkeydown=ev=>{if(ev.key==='ArrowLeft'||ev.key==='ArrowRight'){ev.preventDefault();frac=Math.min(.97,Math.max(.03,frac+(ev.key==='ArrowLeft'?-.05:.05)));clip()}};
 bar.querySelector('select').onchange=ev=>{qual=ev.target.value;tl.setUrl(DIREITA[qual][1])};
 cort={tl,bar};map.on('move zoom resize viewreset',clip);clip();$('cortinaToggle').setAttribute('aria-pressed','true');
}
function stopCortina(){if(!cort)return;map.removeLayer(cort.tl);cort.bar.remove();cort=null;pane.style.clip='';map.off('move zoom resize viewreset',clip);$('cortinaToggle').setAttribute('aria-pressed','false')}


/* ---------- Áreas livres: onde não há processo minerário (amostragem em grade) ---------- */
let livreLayer=null,livreBox=null;
let livreAuto=false,livreT=null;
function limparLivres(){livreAuto=false;if(livreLayer){map.removeLayer(livreLayer);livreLayer=null}livreBox?.remove();livreBox=null;$('livreToggle')?.setAttribute('aria-pressed','false')}
map.on('moveend',()=>{if(!livreAuto||areaBounds)return;clearTimeout(livreT);livreT=setTimeout(()=>{if(!livreAuto)return;if(map.getZoom()<9){if(livreLayer){map.removeLayer(livreLayer);livreLayer=null}if(livreBox)livreBox.querySelector('p').innerHTML='Aproxime o mapa para recalcular as áreas livres.';return}calcLivres()},350)});
function areasLivres(){
 if(livreAuto||livreLayer)return limparLivres();livreAuto=true;calcLivres()}
const RESTR=[['sociedade_cultura',2,'Terra indígena',()=>3],['protecao_conservacao_natureza',0,'Unidade de conservação',a=>+a.CDRestricao===1?3:4],['dados_anm',3,'Área de bloqueio da ANM',()=>3],['sociedade_cultura',3,'Território quilombola',()=>4],['dados_anm',4,'Reserva garimpeira',()=>4],['informacao_militar',0,'Área militar',()=>4]];
let livreSeq=0;
async function restricoes(W,S,Ee,N,tol){
 const env={geometry:[W,S,Ee,N].map(v=>v.toFixed(5)).join(','),geometryType:'esriGeometryEnvelope',inSR:'4326',spatialRel:'esriSpatialRelIntersects',returnGeometry:'true',outSR:'4326',f:'geojson',maxAllowableOffset:String(tol),geometryPrecision:'5',outFields:'*'};
 const res=await Promise.allSettled(RESTR.map(([svc,id,nome,cls])=>q(ANM+'SIGMINE/'+svc+'/MapServer/'+id,env,20000).then(j=>(j.features||[]).filter(f=>f.geometry).map(f=>({g:f.geometry,bb:B.bbox(f.geometry),c:cls(f.properties||{}),nome})))));
 return {lista:res.flatMap(r=>r.status==='fulfilled'?r.value:[]),falhas:res.filter(r=>r.status!=='fulfilled').length};
}
function calcLivres(){
 if(livreLayer){map.removeLayer(livreLayer);livreLayer=null}livreBox?.remove();livreBox=null;
 if(!current||!all?.length){livreAuto=false;window.igToast?.('Escolha um estado para analisar áreas livres.');return}
 let b=areaBounds?L.latLngBounds(areaBounds):map.getBounds();
 if(!areaBounds&&map.getZoom()<9){livreAuto=false;window.igToast?.('Aproxime o mapa (ou desenhe uma área) para analisar as áreas livres.');return}
 const seq=++livreSeq;
 const W=b.getWest(),S=b.getSouth(),Ee=b.getEast(),N=b.getNorth(),lat=(S+N)/2;
 const larg=(Ee-W)*111.32*Math.cos(lat*Math.PI/180),alt=(N-S)*110.57;
 const n=Math.max(40,Math.min(160,Math.round(Math.sqrt(larg*alt)/0.25))),nx=n,ny=Math.max(10,Math.round(n*alt/larg))||n;
 const dx=(Ee-W)/nx,dy=(N-S)/ny,cellHa=larg/nx*alt/ny*100;
 const cand=all.filter(f=>{if(!f.geometry)return false;const bb=f._bb||(f._bb=B.bbox(f.geometry));return !(bb[2]<W||bb[0]>Ee||bb[3]<S||bb[1]>N)});
 const ufG=states?.features?.find(f=>f.properties.uf===current)?.geometry;
 const grid=new Uint8Array(nx*ny);let dentro=0;
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const p=[W+(i+.5)*dx,S+(j+.5)*dy];
  if(areaGeom?!contains(areaGeom,p):(ufG&&!contains(ufG,p)))continue;dentro++;
  let ocup=false;for(const f of cand){const bb=f._bb;if(p[0]<bb[0]||p[0]>bb[2]||p[1]<bb[1]||p[1]>bb[3])continue;if(contains(f.geometry,p)){ocup=true;break}}
  grid[j*nx+i]=ocup?2:1}
 const nomes=new Map();
 const desenhar=(estado)=>{
  if(seq!==livreSeq)return;
  if(livreLayer){map.removeLayer(livreLayer);livreLayer=null}livreBox?.remove();livreBox=null;
  const cnt=[0,0,0,0,0];grid.forEach(v=>cnt[v]++);
  const cv=document.createElement('canvas');cv.width=nx;cv.height=ny;const cx=cv.getContext('2d'),img=cx.createImageData(nx,ny);const feats=[];
  const COR={1:[46,160,90,150],3:[200,60,50,120],4:[230,160,40,130]},CL={1:'livre',3:'livre de processo, mas bloqueada',4:'livre de processo, com restrição'};
  for(let j=0;j<ny;j++){let ini=-1,cur=0;for(let i=0;i<=nx;i++){const v=i<nx?grid[j*nx+i]:0,k=((ny-1-j)*nx+i)*4;
   if(i<nx&&COR[v]){const c=COR[v];img.data[k]=c[0];img.data[k+1]=c[1];img.data[k+2]=c[2];img.data[k+3]=c[3]}
   if(v!==cur){if(ini>=0&&COR[cur]){const x0=W+ini*dx,x1=W+i*dx,y0=S+j*dy,y1=y0+dy;feats.push({type:'Feature',properties:{classe:CL[cur]},geometry:{type:'Polygon',coordinates:[[[x0,y0],[x1,y0],[x1,y1],[x0,y1],[x0,y0]].map(c=>[+c[0].toFixed(6),+c[1].toFixed(6)])]}})}ini=COR[v]?i:-1;cur=v}}}
  cx.putImageData(img,0,0);
  livreLayer=L.imageOverlay(cv.toDataURL(),[[S,W],[N,Ee]],{opacity:.75,interactive:false,className:'livre-img'}).addTo(map);
  const pc=v=>(dentro?v/dentro*100:0).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%',ha=v=>nf(Math.round(v*cellHa))+' ha';
  livreBox=L.DomUtil.create('div','livrebox',map.getContainer());L.DomEvent.disableClickPropagation(livreBox);L.DomEvent.disableScrollPropagation(livreBox);
  livreBox.innerHTML='<b>Áreas livres de processos</b><p><span class="big">'+pc(cnt[1])+'</span> da '+(areaBounds?'área':'vista')+' livre de fato · cerca de '+ha(cnt[1])+'</p>'+
   '<ul class="livreleg"><li><i style="background:#2ea05a"></i>Livre · '+pc(cnt[1])+'</li><li><i style="background:#e6a028"></i>Com restrição (UC de uso sustentável, quilombola, garimpeira, militar) · '+pc(cnt[4])+'</li><li><i style="background:#c83c32"></i>Bloqueada (terra indígena, UC integral, bloqueio ANM) · '+pc(cnt[3])+'</li><li><i style="background:#9aa3ad"></i>Com processo minerário · '+pc(cnt[2])+'</li></ul>'+
   (nomes.size?'<p class="mut small">Restrições na '+(areaBounds?'área':'vista')+': '+E([...nomes].slice(0,6).map(([k,v])=>k+' ('+v+')').join(', '))+(nomes.size>6?'…':'')+'</p>':'')+
   '<details class="small"><summary>Como é calculado</summary><p class="mut small">'+(estado==='carregando'?'Conferindo áreas protegidas e bloqueios na ANM…':estado==='falhou'?'Não foi possível conferir todas as áreas protegidas agora; o verde pode incluir áreas restritas.':'Base SIGMINE de '+E(manifest?.ufs?.[current]?.nome||current)+(areaGeom?'':' (só dentro do estado)')+' e camadas de restrição da ANM. Grade de '+nx+'×'+ny+', células de ~'+nf(Math.round(cellHa))+' ha.')+(areaBounds?'':' O cálculo acompanha o mapa.')+' Áreas em disponibilidade e faixa de fronteira também precisam ser checadas antes de requerer.</p></details>'+(estado==='carregando'?'<p class="mut small">Conferindo áreas protegidas e bloqueios…</p>':'')+'<div class="row"><button class="button" type="button" data-a="geo">Baixar GeoJSON</button><button class="button" type="button" data-a="x">Fechar</button></div>';
  livreBox.querySelector('[data-a=x]').onclick=limparLivres;
  livreBox.querySelector('[data-a=geo]').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({type:'FeatureCollection',features:feats})],{type:'application/geo+json'}));a.download='areas-livres-'+current+'.geojson';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)};
  $('livreToggle').setAttribute('aria-pressed','true');
 };
 desenhar('carregando');
 restricoes(W,S,Ee,N,Math.min(dx,dy)/2).then(({lista,falhas})=>{
  if(seq!==livreSeq)return;
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const k=j*nx+i;if(grid[k]!==1)continue;const p=[W+(i+.5)*dx,S+(j+.5)*dy];let c=0,nm=null;
   for(const r of lista){if(p[0]<r.bb[0]||p[0]>r.bb[2]||p[1]<r.bb[1]||p[1]>r.bb[3])continue;if(c===4&&r.c===4)continue;if(contains(r.g,p)){if(r.c===3){c=3;nm=r.nome;break}if(!c){c=4;nm=r.nome}}}
   if(c){grid[k]=c;nomes.set(nm,(nomes.get(nm)||0)+1)}}
  for(const [k,v] of nomes)nomes.set(k,Math.round(v*cellHa).toLocaleString('pt-BR')+' ha');
  desenhar(falhas?'falhou':'ok')}).catch(()=>desenhar('falhou'));
}


/* ---------- Geologia do estado: cópia própria do UnificaGeo (funciona com o SGB fora do ar) ---------- */
map.createPane('geolocal');map.getPane('geolocal').style.zIndex=345;
let geoLocal=null,geoLocalUF=null,geoCores=null,geoLeg=null,geoRow=null,geoSeq=0;const geoDados=new Map();
const hashCor=t=>{let h=0;for(const ch of String(t||''))h=(Math.imul(h,31)+ch.codePointAt(0))>>>0;return 'hsl('+(h%360)+',45%,'+(62+h%18)+'%)'};
function dadosGeo(uf){if(!geoDados.has(uf)){const M=window.IntegraMercado;let timer;const p=Promise.race([Promise.all([M.getJSON('geologia/'+uf+'.json.gz'),geoCores?Promise.resolve(geoCores):M.getJSON('geologia/cores.json').catch(()=>({}))]),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tempo esgotado')),25000)})]).finally(()=>clearTimeout(timer)).then(([d,c])=>{geoCores=c||{};d.features.forEach(f=>f._bb=B.bbox(f.geometry));return d});geoDados.set(uf,p);p.catch(()=>geoDados.delete(uf))}return geoDados.get(uf)}
const corGeo=p=>geoCores?.[String(p[0])]||hashCor(p[1]);
function geoPopup(p){return '<div class="geopop"><b>'+E(p[1]||'')+'</b> · '+E(p[2]||'')+(p[4]?'<br><small>'+E(p[4])+'</small>':'')+(p[3]?'<p>'+E(p[3])+'</p>':'')+'<small class="mut">Mapa geológico estadual do SGB · cópia UnificaGeo</small></div>'}
function legendaGeo(d){
 geoLeg?.sec.remove();const S=window.IntegraLegend?.section;if(!S)return;
 geoLeg=S({key:'geolocal',title:'Geologia do estado',subtitle:(manifest?.ufs?.[geoLocalUF]?.nome||geoLocalUF)+' · SGB (cópia UnificaGeo)',swatch:'background:#a1887f',onClose:()=>{geoRow.querySelector('input').checked=false;ligarGeo(false)}});
 const lista=geoLeg.body;const upd=()=>{const b=map.getBounds(),W=b.getWest(),S2=b.getSouth(),E2=b.getEast(),N=b.getNorth(),m=new Map();
  d.features.forEach(f=>{const bb=f._bb;if(bb[2]<W||bb[0]>E2||bb[3]<S2||bb[1]>N)return;const k=f.properties[1]||'?';const o=m.get(k)||{n:0,p:f.properties};o.n++;m.set(k,o)});
  lista.innerHTML='<p class="legend-help">Unidades na vista ('+nf(m.size)+'). Clique no mapa para ver a descrição.</p><div class="geoleg">'+[...m.values()].sort((a,b)=>b.n-a.n).slice(0,40).map(o=>'<div><i style="background:'+corGeo(o.p)+'"></i><span><b>'+E(o.p[1]||'')+'</b> '+E(o.p[2]||'')+'</span></div>').join('')+'</div>'+(m.size>40?'<p class="mut small">e mais '+nf(m.size-40)+' unidades.</p>':'')};
 upd();geoLeg.upd=upd;$('themeLegends')?.append(geoLeg.sec);window.IntegraLegend.sync?.()}
map.on('moveend',()=>{if(geoLocal&&geoLeg?.upd)geoLeg.upd()});
async function ligarGeo(on){
 const st=geoRow?.querySelector('.layerstatus'),token=++geoSeq;
 if(!on){if(geoLocal){map.removeLayer(geoLocal);geoLocal=null}geoLocalUF=null;geoLeg?.sec.remove();geoLeg=null;window.IntegraLegend?.sync?.();if(st)st.textContent='';return}
 if(!current){await ligarGeo(false);geoRow.querySelector('input').checked=false;window.igToast?.('Escolha um estado para ver o mapa geológico estadual.');return}
 if(st)st.textContent=' · carregando…';
 try{const uf=current,d=await dadosGeo(uf);if(token!==geoSeq||uf!==current||!geoRow.querySelector('input').checked)return;
  if(geoLocal)map.removeLayer(geoLocal);geoLocalUF=uf;
  geoLocal=L.geoJSON(d,{pane:'geolocal',renderer:L.canvas({pane:'geolocal',padding:.3}),style:f=>({color:'#6d5a4a',weight:.35,fillColor:corGeo(f.properties),fillOpacity:.62}),onEachFeature:(f,l)=>l.bindPopup(()=>geoPopup(f.properties),{maxWidth:320})}).addTo(map);
  if(st)st.textContent='';legendaGeo(d)}
 catch{if(token!==geoSeq)return;if(st)st.textContent=' · cópia indisponível';window.igToast?.('A cópia do mapa geológico deste estado ainda não está disponível.')}}
function criarLinhaGeo(){
 const alvo=[...document.querySelectorAll('#layerPanel .layerset')].find(g=>/Geologia e solos/.test(g.querySelector('.layergroup')?.textContent||''));const body=alvo?.querySelector('.layerset-body');if(!body||geoRow)return;
 geoRow=document.createElement('label');geoRow.className='layerrow';geoRow.dataset.search='geologia do estado copia unificageo sgb mapa geologico estadual';
 geoRow.innerHTML='<input type="checkbox"><i class="swatch" style="background:#a1887f"></i><span>Geologia do estado · cópia local<small>Cópia UnificaGeo do mapa do SGB, atualizada toda semana<span class="layerstatus" role="status"></span></small></span>';
 body.prepend(geoRow);geoRow.querySelector('input').onchange=e=>ligarGeo(e.target.checked)}
criarLinhaGeo();
/* ---------- Mapa geológico estadual acompanha o estado aberto ---------- */
function syncUF(){if(current&&UF_GEO[current]!==undefined)window.MineraExtra?.setLayerId?.('litouf',UF_GEO[current]);if(geoRow?.querySelector('input').checked&&current!==geoLocalUF){if(geoLocal){map.removeLayer(geoLocal);geoLocal=null}geoLocalUF=null;geoLeg?.sec.remove();geoLeg=null;window.IntegraLegend?.sync?.();ligarGeo(true)}}
if(typeof openUF==='function'){const o=openUF;openUF=function(){const r=o.apply(this,arguments);Promise.resolve(r).finally(()=>setTimeout(syncUF,0));return r}}

let sgbOk=null,sgbTime=0;
async function checarSGB(){if(sgbOk!==null&&Date.now()-sgbTime<60000)return sgbOk;try{const d=await jsonp(SGB+'geologia/geocronologia/MapServer/0/query',{f:'json',where:'1=1',returnCountOnly:'true'},12000);sgbOk=!d?.error&&Number.isFinite(d?.count)}catch{sgbOk=false}sgbTime=Date.now();return sgbOk}
$('layerToggle')?.addEventListener('click',()=>{if($('layerPanel').hidden)return;checarSGB().then(ok=>{if(ok){document.querySelectorAll('.sgbdown').forEach(el=>el.remove());geoRow?.classList.remove('destaque');return}document.querySelectorAll('#layerPanel button, #layerPanel .label, #layerPanel h4, #layerPanel summary').forEach(el=>{if(/\(SGB\)|Geologia e solos/.test(el.textContent)&&!el.querySelector('.sgbdown'))el.insertAdjacentHTML('beforeend',' <span class="sgbdown">SGB fora do ar agora</span>')});setText('layerMessage','Os servidores do Serviço Geológico do Brasil (SGB) não estão respondendo agora. Use “Geologia do estado · cópia local”, a cópia do UnificaGeo. As camadas online dependem da disponibilidade de cada serviço; tente novamente mais tarde.');geoRow?.classList.add('destaque')})});
$('pontoToggle').onclick=()=>picking?stopPick():startPick();
$('cortinaToggle').onclick=startCortina;
$('livreToggle').onclick=areasLivres;

/* ---------- Diagnóstico das camadas (?diag=1) ---------- */
if(new URLSearchParams(location.search).has('diag'))setTimeout(async()=>{
 const X=window.MineraExtra;if(!X?.configs)return;const box=document.createElement('div');box.style.cssText='position:fixed;inset:10px;z-index:99999;background:#fff;overflow:auto;font:12px monospace;padding:10px;border:2px solid #000';document.body.append(box);
 const rows=await Promise.all(X.configs.map(async c=>{const u=X.urlFor(c),vec=!!c[8]?.vector;const t0=performance.now();
  const img=await new Promise(ok=>{const i=new Image(),t=setTimeout(()=>ok('timeout'),25000);i.onload=()=>{clearTimeout(t);ok(i.naturalWidth?'ok':'vazio')};i.onerror=()=>{clearTimeout(t);ok('ERRO')};i.src=u+'/export?bbox=-74,-34,-34,6&bboxSR=4326&imageSR=3857&size=256,256&format=png32&transparent=true&layers=show:'+c[3]+'&f=image'});
  let meta='';try{const r=await fetch(u+'/'+c[3]+'?f=json',{signal:AbortSignal.timeout(20000)});const j=await r.json();meta=j.error?'erro:'+j.error.message:(j.name||'?')+' min:'+(j.minScale||0)+' '+(j.type||'')}catch(e){meta='fetch falhou (CORS?)'}
  return [c[0],c[1],vec?'vetor':'imagem',img,Math.round(performance.now()-t0)+'ms',meta]}));
 box.innerHTML='<table border=1 cellpadding=3>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+String(x).replace(/</g,'&lt;')+'</td>').join('')+'</tr>').join('')+'</table>'},3000);
window.IntegraGeoCi={q,SGB,ANM,perfil,areasLivres,limparLivres,vizinhanca,startCortina,stopCortina,syncUF};
})();
