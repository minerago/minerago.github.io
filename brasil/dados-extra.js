'use strict';
(function(){
const REMOTE='https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/indicadores/';
let source=REMOTE, im=null, cache=new Map(), tab='cfem', renderToken=0, selYear='', ambKind='amb_bruta', ambSub='', ambUnit='', ambYear='';
const cur=()=>document.getElementById('indUF').value;
const money=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:2}).format(c/100);
const compactMoney=c=>new Intl.NumberFormat('pt-BR',{notation:'compact',style:'currency',currency:'BRL',maximumFractionDigits:2}).format(c/100);
function status(t){setText('indStatus',t)}
async function manifestInd(){if(im)return im;for(let root of [REMOTE,'indicadores/']){try{let r=await fetch(root+'manifest.json',{cache:'no-store'});if(!r.ok)throw Error('Dados indisponíveis');const m=await r.json();if(m.schema!==1||!m.fontes)throw Error('Formato inválido');source=root;im=m;return m}catch{}}throw Error('Primeira atualização ainda não disponível')}
async function file(meta){if(!meta)throw Error('Fonte ainda não publicada');let key=meta.sha256;if(cache.has(key))return cache.get(key);let r=await fetch(source+meta.arquivo+'?sha='+key.slice(0,16));if(!r.ok)throw Error('Arquivo indisponível');let b=await r.arrayBuffer();const a=new Uint8Array(b);if(a[0]===31&&a[1]===139){if(window.crypto?.subtle){let h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');if(h!==key)throw Error('Arquivo divergente da versão publicada')}b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()}let d=JSON.parse(new TextDecoder().decode(b));cache.set(key,d);return d}
function options(values,current,placeholder=false){return (placeholder?'<option value="">Selecione</option>':'')+values.map(v=>'<option value="'+safe(v)+'" '+(String(v)===String(current)?'selected':'')+'>'+safe(v)+'</option>').join('')}
function chart(entries,format=compactMoney){if(!entries.length)return '<p class="mut">Nenhum valor identificado neste recorte.</p>';const max=Math.max(1,...entries.map(x=>Math.abs(x[1])));return entries.map(([label,value])=>'<div class="chartbar"><span>'+safe(label)+'</span><div class="bartrack"><div class="barfill" style="width:'+Math.abs(value)/max*100+'%"></div></div><b title="'+safe(format(value))+'">'+safe(format(value))+'</b></div>').join('')}
function rank(rows,key,value){let m=new Map();rows.forEach(r=>m.set(key(r),(m.get(key(r))||0)+value(r)));return [...m].sort((a,b)=>b[1]-a[1])}
function ufname(u){return manifest?.ufs[u]?.nome||'UF não informada'}
function ensureUfs(){if($('indUF').options.length>1||!manifest)return;Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')).forEach(([u,m])=>$('indUF').append(label(m.nome,u)));if(current)$('indUF').value=current}
function dashboardLayout(){
 const root=$('indicatorContent');
 // Group each chart with its title and keep the controls/KPIs full-width.
 for(const parent of [root,$('cfemRank')].filter(Boolean)){
  let wrapper=null;
  for(const el of [...parent.children]){
   if(el.classList.contains('sectiontitle')){wrapper=document.createElement('section');wrapper.className='indicator-chart';el.before(wrapper);wrapper.append(el)}
   else if(wrapper&&el.classList.contains('chartbar'))wrapper.append(el);
   else wrapper=null;
  }
 }
 const controls=document.createElement('div');controls.className='indicator-controls';
 for(const el of [...root.children]){if(el.matches('label.label')&&el.nextElementSibling?.matches('select.input')){const field=document.createElement('div'),sel=el.nextElementSibling;field.append(el,sel);controls.append(field)}else if(el.classList.contains('indicator-select'))controls.append(el)}
 if(controls.children.length)root.prepend(controls);
}
async function render(){const token=++renderToken;ensureUfs();status('Consultando fontes oficiais…');$('indicatorContent').innerHTML='<p class="mut">Carregando indicadores…</p>';try{if(tab==='trade'||tab==='jobs'){await renderEconomy(token);return}let m=await manifestInd();if(token!==renderToken)return;let uf=cur();if(tab==='cfem'){let meta=m.fontes.cfem;if(!meta)throw Error('CFEM ainda não validada pelo robô');let data=await file(meta.resumo);if(token!==renderToken)return;let annual=uf?data.est.filter(x=>x[0]===uf).map(x=>[x[1],x[2]]):data.nac;let years=annual.map(x=>x[0]).sort().reverse();if(!years.includes(selYear))selYear=years[0];let total=annual.find(x=>x[0]===selYear)?.[1];let root=$('indicatorContent');root.innerHTML='<label class="label" for="cfemYear">Ano</label><select class="input" id="cfemYear">'+options(years,selYear)+'</select><div class="stats"><div class="stat" style="grid-column:1/-1"><span>CFEM arrecadada · '+safe(selYear)+'</span><b>'+safe(money(total??0))+'</b></div></div><p class="mut">Valores nominais em reais; o ano corrente pode estar incompleto. Arrecadação não equivale à distribuição aos municípios.</p><h3 class="sectiontitle">Série anual</h3>'+chart(annual.slice(-10))+'<div id="cfemRank"></div>';
$('cfemYear').onchange=()=>{selYear=$('cfemYear').value;render()};status('CFEM · ANM · '+brdate(meta.base)+(source!==REMOTE?' · cópia local':''));
if(!uf){$('cfemRank').innerHTML='<h3 class="sectiontitle">Arrecadação por UF</h3>'+chart(data.est.filter(x=>x[1]===selYear).map(x=>[ufname(x[0]),x[2]]).sort((a,b)=>b[1]-a[1]).slice(0,15))+'<p class="mut">Selecione um estado para ver substâncias e municípios.</p>'}
else{let detail=await file(meta.estados[uf]);if(token!==renderToken)return;$('cfemRank').innerHTML='<h3 class="sectiontitle">Principais substâncias</h3>'+chart(rank(detail.sub.filter(x=>x[0]===selYear),x=>x[1],x=>x[2]).slice(0,10))+'<h3 class="sectiontitle">Principais municípios</h3>'+chart(rank(detail.mun.filter(x=>x[0]===selYear),x=>x[2]||x[1],x=>x[3]).slice(0,10))}
}else{
const available=[['amb_bruta','Produção bruta (ROM)'],['amb_beneficiada','Produção beneficiada'],['amb_agua','Água mineral comercializada']].filter(([k])=>m.fontes[k]);if(!available.length)throw Error('AMB ainda não validado pelo robô');if(!available.some(x=>x[0]===ambKind))ambKind=available[0][0];let meta=m.fontes[ambKind];let d=await file(meta);if(token!==renderToken)return;let rows=d.dados.filter(x=>!uf||x[0]===uf), substances=[...new Set(rows.map(x=>x[2]))].sort((a,b)=>a.localeCompare(b,'pt-BR'));if(!substances.includes(ambSub))ambSub=substances.includes('OURO')?'OURO':substances[0]||'';rows=rows.filter(x=>x[2]===ambSub);let units=[...new Set(rows.map(x=>x[3]))].sort();if(!units.includes(ambUnit))ambUnit=units[0]||'';rows=rows.filter(x=>x[3]===ambUnit);let years=[...new Set(rows.map(x=>String(x[1])))].sort().reverse();if(!years.includes(ambYear))ambYear=years[0]||'';let series=rank(rows,x=>String(x[1]),x=>x[4]).sort((a,b)=>a[0].localeCompare(b[0]));let yrrows=rows.filter(x=>String(x[1])===ambYear);let format=x=>nf(x)+' '+ambUnit;const n=yrrows.length?yrrows.reduce((a,x)=>a+x[4],0):null;
$('indicatorContent').innerHTML='<label class="label" for="ambKind">Produção</label><select class="input" id="ambKind">'+available.map(([k,n])=>'<option value="'+k+'" '+(k===ambKind?'selected':'')+'>'+safe(n)+'</option>').join('')+'</select><label class="label" for="ambSub">Substância mineral</label><select class="input" id="ambSub">'+options(substances,ambSub)+'</select><div class="indicator-select"><div><label class="label" for="ambUnit">Unidade</label><select class="input" id="ambUnit">'+options(units,ambUnit)+'</select></div><div><label class="label" for="ambYear">Ano-base</label><select class="input" id="ambYear">'+options(years,ambYear)+'</select></div></div><div class="stats"><div class="stat" style="grid-column:1/-1"><span>'+safe(ambSub)+' · '+safe(ambYear)+'</span><b>'+safe(n===null?'Não informado':format(n))+'</b></div></div><h3 class="sectiontitle">Evolução no período</h3>'+chart(series.slice(-12),format)+(!uf?'<h3 class="sectiontitle">Produção por UF</h3>'+chart(rank(yrrows,x=>ufname(x[0]),x=>x[4]).slice(0,15),format):'')+'<p class="mut">Dados declaratórios agregados do RAL, publicados pela ANM no AMB. Não são dados individuais de cada processo. Unidades de medida não são somadas entre si. Valor ausente não significa zero.</p>';
for(const [id,set] of [['ambKind',v=>{ambKind=v;ambSub='';ambUnit='';ambYear=''}],['ambSub',v=>{ambSub=v;ambUnit='';ambYear=''}],['ambUnit',v=>{ambUnit=v;ambYear=''}],['ambYear',v=>ambYear=v]])$(id).onchange=()=>{set($(id).value);render()};status('AMB/RAL · ANM · '+(meta.base?brdate(meta.base):'data de referência não informada')+(source!==REMOTE?' · cópia local':''));
}
if(token!==renderToken)return;setText('indMessage',m.falhas?.length?'Uma ou mais fontes não atualizaram na última execução. A versão válida anterior é preservada.':'');
}catch(e){if(token!==renderToken)return;status('Base em validação');$('indicatorContent').innerHTML='<p class="notice">'+safe(e.message)+'. Os indicadores não serão apresentados como zero.</p>'}finally{if(token===renderToken)dashboardLayout()}}
$('indUF').onchange=render;for(const [id,k] of [['tabCFEM','cfem'],['tabAMB','amb'],['tabTrade','trade'],['tabJobs','jobs']])$(id).onclick=()=>{tab=k;for(const [bid,bk] of [['tabCFEM','cfem'],['tabAMB','amb'],['tabTrade','trade'],['tabJobs','jobs']])$(bid).classList.toggle('primary',k===bk);render()};
const SERVER='https://geo.anm.gov.br/arcgis/rest/services/SIGMINE/';
const configs=[
 ['geo','Geologia','geociencias',2,'#a9874f',false],
 ['uc','Unidades de conservação','protecao_conservacao_natureza',0,'#33864a',true],
 ['ti','Terras indígenas','sociedade_cultura',2,'#7951a0',true],
 ['quil','Territórios quilombolas','sociedade_cultura',3,'#a65d93',true],
 ['bloq','Áreas de bloqueio','dados_anm',3,'#b04636',true],
 ['gar','Reservas garimpeiras','dados_anm',4,'#d5a43f',true],
 ['fonte','Proteção de fonte','dados_anm',1,'#4b8fb7',true],
 ['hidro','Hidrografia (IBGE)','aguas_interiores',0,'#428ec5',false],
 ['solos','Pedologia (IBGE/SGB)','https://geoportal.sgb.gov.br/server/rest/services/pronasolos/IBGE_solos_250k/MapServer',0,'#af7950',false],
 ['rod','Rodovias federais','transportes',1,'#bc8133',false],
 ['fer','Ferrovias','transportes',2,'#746558',false],
 ['port','Portos','transportes',0,'#366d9d',false]];
const urlFor=c=>c[2].startsWith('https://')?c[2]:SERVER+c[2]+'/MapServer';
map.createPane('tematicas');map.getPane('tematicas').style.zIndex=350;map.getPane('tematicas').style.pointerEvents='none';
const EsriOverlay=L.TileLayer.extend({getTileUrl:function(coords){const z=coords.z,w=40075016.68557849,n=w/Math.pow(2,z),x=-w/2+coords.x*n,y=w/2-coords.y*n;const bb=[x,y-n,x+n,y].join(',');return this._url+'/export?bbox='+bb+'&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&layers=show:'+this.options.layerId+'&f=image'}});
const active={};
function closeLayers(){$('layerPanel').hidden=true;$('layerToggle').setAttribute('aria-pressed','false')}
$('layerToggle').onclick=()=>{const opening=$('layerPanel').hidden;if(opening&&measuring)$('measureToggle').click();$('layerPanel').hidden=!opening;$('layerToggle').setAttribute('aria-pressed',String(opening))};
configs.forEach((c,i)=>{if([0,7,9].includes(i)){const g=document.createElement('div');g.className='layergroup';g.textContent=i===0?'Geologia e restrições':i===7?'Meio físico':'Infraestrutura';$('layerOptions').append(g)}const el=document.createElement('label');el.className='layerrow';el.innerHTML='<input type="checkbox"><i class="swatch" style="background:'+c[4]+'"></i><span>'+safe(c[1])+'<small class="layerstatus" role="status"></small></span>';$('layerOptions').append(el);const check=el.querySelector('input'),st=el.querySelector('.layerstatus');check.onchange=()=>{if(check.checked){const opts={layerId:c[3],pane:'tematicas',opacity:['geo','solos'].includes(c[0])?.64:.75,noWrap:true,maxZoom:19,attribution:(c[0]==='solos'?'IBGE/SGB':'ANM/SIGMINE')+' · '+c[1]};const l=c[0]==='solos'?L.tileLayer(urlFor(c)+'/tile/{z}/{y}/{x}',opts):new EsriOverlay(urlFor(c),opts);active[c[0]]=l;st.textContent='Carregando…';l.on('tileerror',()=>{st.textContent='Falha no serviço';setText('layerMessage','Falha de carregamento na camada '+c[1]+'. A ausência visual não confirma ausência de feições.');});l.addTo(map);setText('layerMessage','Carregando '+c[1]+'…');l.once('load',()=>{if(st.textContent!=='Falha no serviço')st.textContent='';if(!$('layerMessage').textContent.startsWith('Falha'))setText('layerMessage','Camadas oficiais · consulta em tempo real')})}else if(active[c[0]]){map.removeLayer(active[c[0]]);delete active[c[0]];st.textContent='';setText('layerMessage','')}}});
function esriRings(g){const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;const out=[];for(const poly of polys)for(let i=0;i<poly.length;i++){let r=poly[i].map(p=>p.slice(0,2));if(r.length<4)continue;let sum=0;for(let j=1;j<r.length;j++)sum+=r[j-1][0]*r[j][1]-r[j][0]*r[j-1][1];if((i===0&&sum>0)||(i>0&&sum<0))r.reverse();out.push(r)}return out}
function detail(f){let root=$('extraFicha');if(!root)return;root.innerHTML='<section class="extra-block"><h3>CFEM do processo</h3><button class="button" id="processCFEM">Consultar arrecadação</button><div id="processCFEMResult" role="status"></div></section><section class="extra-block"><h3>Triagem territorial</h3><button class="button" id="processRestrictions" '+(!f.geometry?'disabled':'')+'>Consultar sobreposições</button><p class="mut">Consulta aproximada com poligonal simplificada. Não substitui análise oficial ou licença. Não consulta disponibilidade associada.</p><div id="restrictionResult" role="status"></div></section>';
 root.append(licenseBlock(f.properties));
$('processCFEM').onclick=async()=>{const target=$('processCFEMResult');target.textContent='Consultando…';try{let m=await manifestInd();if(!m.fontes.cfem)throw Error('CFEM ainda não validada');let p=f.properties.p;let d=await file(m.fontes.cfem.processos[p[0]]);let series=d.filter(x=>x[0]===p).map(x=>[x[1],x[2]]);target.innerHTML=series.length?chart(series,money)+'<p class="mut">Recolhimentos encontrados desde 2017, sem indicar situação de operação.</p>':'<p class="mut">Nenhum recolhimento localizado com este número desde 2017. Isso não comprova ausência de lavra.</p>'}catch(e){target.textContent='CFEM indisponível: '+e.message}};
$('processRestrictions').onclick=async()=>{let target=$('restrictionResult');target.textContent='Consultando serviços oficiais…';let geometry=JSON.stringify({rings:esriRings(f.geometry),spatialReference:{wkid:4326}});let hits=await Promise.all(configs.filter(c=>c[5]).map(async c=>{try{let body=new URLSearchParams({f:'json',where:'1=1',geometry,geometryType:'esriGeometryPolygon',inSR:'4326',spatialRel:'esriSpatialRelIntersects',returnCountOnly:'true'});let r=await fetch(urlFor(c)+'/'+c[3]+'/query',{method:'POST',body,signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('HTTP '+r.status);let j=await r.json();if(j.error||!Number.isInteger(j.count))throw Error('Resposta inválida');return [c[1],j.count]}catch{return [c[1],null]}}));target.innerHTML=hits.map(([k,n])=>'<p><b>'+safe(k)+':</b> '+(n===null?'Consulta indisponível':n===0?'Nenhuma interseção encontrada na consulta simplificada':nf(n)+' feição(ões) com possível interseção')+'</p>').join('')+'<p class="mut">Não é declaração de inexistência de restrições. Outras bases e atualizações podem alterar a análise.</p>'};
}
const ECO='https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/economia/';
const PNLA='https://pnla.mma.gov.br/',IBAMA='https://www.gov.br/ibama/pt-br/assuntos/laf/consultas/consultas',CAR='https://consulta.car.gov.br/';
const STATE_LIC={
 AC:['IMAC','https://imac.ac.gov.br/licenciamento/'],
 AL:['IMA','https://www.consulta.ima.al.gov.br/'],
 AP:['SEMA','https://sema.portal.ap.gov.br/licenciamento_ambiental'],
 AM:['IPAAM','https://www.ipaam.am.gov.br/transparencia-tecnica/'],
 BA:['INEMA / SEIA','https://www.ba.gov.br/inema/iniciativas/seia'],
 CE:['SEMACE','https://servicos.semace.ce.gov.br/consultaProcesso'],
 DF:['Brasília Ambiental','https://ibram.df.gov.br/relacao-de-licencas-e-autorizacoes-ambientais'],
 ES:['IEMA','https://iema.es.gov.br/consultas_transparencia'],
 GO:['SEMAD','https://goias.gov.br/meioambiente/obras-licencas-ambientais/'],
 MA:['SEMA / SIGLA','https://sigla.sema.ma.gov.br/sigla/index.jsf'],
 MT:['SEMA','https://sema.mt.gov.br/transparencia/'],
 MS:['IMASUL','https://www.ms.gov.br/meio-ambiente/realizar-consulta-de-processos2/'],
 MG:['FEAM / SEMAD','https://transparencia.meioambiente.mg.gov.br/views/introducao_processos.php'],
 PA:['SEMAS','https://geocatalogo.sema.pa.gov.br/'],
 PB:['SUDEMA / SIGMA','https://sigma.pb.gov.br/'],
 PR:['IAT','https://www.iat.pr.gov.br/Pagina/Consultar-licenciamentos?windowId=6a1'],
 PE:['CPRH','https://www2.cprh.pe.gov.br/consulta-a-servicos/'],
 PI:['SEMARH','https://www.pi.gov.br/semarh-disponibiliza-quatro-servicos-na-plataforma-govpi-cidadao/'],
 RJ:['INEA','https://www.gov.br/pt-br/servicos-estaduais/servico_estadual?id=15913'],
 RN:['IDEMA','https://www.idema.rn.gov.br/postagem/central-de-atendimento/'],
 RS:['FEPAM','https://ww3.fepam.rs.gov.br/spogweb/e016/pesquisa.asp'],
 RO:['SEDAM','https://www.sedam.ro.gov.br/area-usuario?service=siglam'],
 RR:['FEMARH','https://www.femarh.rr.gov.br/'],
 SC:['IMA','https://consultas.ima.sc.gov.br/consulta/consultar'],
 SP:['CETESB','https://sistemasinter02.cetesb.sp.gov.br/consultaLicenciamento/public/'],
 SE:['ADEMA','https://www.se.gov.br/servicos/4109'],
 TO:['NATURATINS','https://servicos.to.gov.br/detalhar_orgao.aspx?cod_empresa=19']
};
function stateLic(uf){const item=STATE_LIC[uf];return item?link(item[1],item[0]+' · '+uf):''}
const epCache=new Map();let tradeYear='',tradeGroup='26',jobYear='';
async function ecoFile(path){if(epCache.has(path))return epCache.get(path);const r=await fetch(ECO+path,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Fonte ainda não publicada');const d=await r.json();epCache.set(path,d);return d}
const usd=x=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(x);
const usdCompact=x=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2}).format(x);
const link=(url,title)=>'<a class="button" target="_blank" rel="noopener" href="'+safe(url)+'">'+safe(title)+' ↗</a>';
function jobBreakdown(d,uf,year){
 const rows=(d.divisoes||[]).map(x=>[x.nome,x.dados.find(r=>r[0]===(uf||'BR')&&r[1]===year)?.[2]??null]);
 if(!rows.length)return '<p class="mut">Detalhamento por atividade econômica aguardando publicação validada.</p>';
 return '<h3 class="sectiontitle">Empregos por atividade econômica (CNAE)</h3>'+chart(rows.filter(x=>x[1]!==null).sort((a,b)=>b[1]-a[1]),nf)+rows.filter(x=>x[1]===null).map(x=>'<p class="mut">'+safe(x[0])+': não divulgado</p>').join('')+'<p class="mut">Divisões da indústria extrativa; não são cargos ou profissões individuais. Valores sigilosos ou ausentes não são tratados como zero.</p>';
}
async function renderEconomy(token){
 const uf=cur(),root=$('indicatorContent');setText('indMessage','');status('Consultando fonte oficial…');
 if(tab==='trade'){
  let y=new Date().getFullYear(),years=Array.from({length:Math.max(1,y-2023)},(_,i)=>String(y-i)).slice(0,6);
  const result=await Promise.all(years.map(async a=>{try{return await ecoFile('comex-'+a+'.json')}catch{return null}}));
  if(token!==renderToken)return;const data=result.filter(d=>d&&d.data&&d.grupos);if(!data.length){status('Comex Stat · aguardando dados validados');root.innerHTML='<p class="notice">A primeira atualização ainda não foi validada. Consulte a fonte oficial.</p>'+link('https://comexstat.mdic.gov.br/','Comex Stat');return}
  if(!data.some(d=>String(d.ano)===tradeYear))tradeYear=String(data[0].ano);const d=data.find(d=>String(d.ano)===tradeYear);if(!d.grupos[tradeGroup])tradeGroup=Object.keys(d.grupos)[0];
  const rows=d.data.filter(r=>r[1]===tradeGroup&&(!uf||uf===r[0]));const total=rows.reduce((a,r)=>a+r[3],0);const kg=rows.reduce((a,r)=>a+r[4],0);
  root.innerHTML='<label class="label" for="tradeYear">Ano</label><select class="input" id="tradeYear">'+options(data.map(x=>String(x.ano)),tradeYear)+'</select><label class="label" for="tradeGroup">Grupo de produtos</label><select class="input" id="tradeGroup">'+Object.entries(d.grupos).map(([k,v])=>'<option value="'+safe(k)+'" '+(k===tradeGroup?'selected':'')+'>'+safe(v)+'</option>').join('')+'</select><div class="stats"><div class="stat" style="grid-column:1/-1"><span>Exportações · US$ FOB</span><b>'+safe(usd(total))+'</b><span>'+safe(nf(kg))+' kg líquidos · janeiro a '+safe(String(d.meses).padStart(2,'0'))+'/'+safe(tradeYear)+'</span></div></div><h3 class="sectiontitle">Série anual (períodos publicados)</h3>'+chart(data.slice().reverse().map(x=>[x.ano+(x.meses<12?' (parcial)':''),x.data.filter(r=>r[1]===tradeGroup&&(!uf||r[0]===uf)).reduce((a,r)=>a+r[3],0)]),usdCompact)+'<h3 class="sectiontitle">Principais posições SH4</h3>'+chart(rank(rows,r=>r[2],r=>r[3]).slice(0,12),usdCompact)+(!uf?'<h3 class="sectiontitle">UF de origem do produto</h3>'+chart(rank(rows,r=>ufname(r[0]),r=>r[3]).slice(0,15),usdCompact):'')+'<p class="mut">Recorte de produtos selecionados (capítulos 25, 26 e posição 7108); não representa todas as exportações da mineração. Inclui produtos beneficiados e industriais. Origem do produto, não município do exportador. Valores em US$ FOB, sem conversão.</p>'+link(d.fonte,'Dados abertos MDIC');
  $('tradeYear').onchange=()=>{tradeYear=$('tradeYear').value;render()};$('tradeGroup').onchange=()=>{tradeGroup=$('tradeGroup').value;render()};status('Comex Stat / MDIC · processado '+brdate(d.atualizado));
 }else{
  const [rais,cempre]=await Promise.all([ecoFile('rais.json').catch(()=>null),ecoFile('emprego.json').catch(()=>null)]);
  if(token!==renderToken)return;let html='';
  if(rais&&!uf){html+='<div class="source-card"><h3>RAIS · Brasil</h3><div class="stats"><div class="stat" style="grid-column:1/-1"><span>Vínculos formais · '+safe(rais.data.at(-1)[0])+'</span><b>'+nf(rais.data.at(-1)[1])+'</b></div></div>'+chart(rais.data,nf)+'<p class="mut">'+safe(rais.escopo)+'</p>'+link(rais.fonte,'RAIS / MTE')+'</div>'}
  if(cempre){const rows=cempre.data.filter(x=>x[0]===(uf||'BR'));const years=[...new Set(rows.map(r=>r[1]))].sort().reverse();if(!years.includes(jobYear))jobYear=years[0];let n=rows.find(r=>r[1]===jobYear)?.[2];html+='<div class="source-card"><h3>CEMPRE · IBGE</h3><label class="label" for="jobYear">Ano-base</label><select class="input" id="jobYear">'+options(years,jobYear)+'</select><div class="stats"><div class="stat" style="grid-column:1/-1"><span>Pessoal ocupado assalariado</span><b>'+safe(n==null?'Não divulgado':nf(n))+'</b></div></div>'+chart(rows.filter(r=>r[2]!=null).sort((a,b)=>a[1].localeCompare(b[1])).map(r=>[r[1],r[2]]),nf)+(!uf?'<h3 class="sectiontitle">Principais UFs</h3>'+chart(cempre.data.filter(r=>r[0]!=='BR'&&r[1]===jobYear&&r[2]!=null).map(r=>[ufname(r[0]),r[2]]).sort((a,b)=>b[1]-a[1]).slice(0,15),nf):'')+jobBreakdown(cempre,uf,jobYear)+'<p class="mut">'+safe(cempre.escopo)+'</p>'+link(cempre.fonte,'SIDRA / IBGE')+'</div>'}
  if(!html)html='<p class="notice">Dados de empregos ainda não publicados para este recorte. Consulte a fonte oficial.</p>'+link('https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/estatisticas-trabalho/rais','RAIS / MTE');
  root.innerHTML=html;if($('jobYear'))$('jobYear').onchange=()=>{jobYear=$('jobYear').value;render()};status('Empregos · RAIS / MTE e CEMPRE / IBGE');
 }
 const st=await ecoFile('status.json').catch(()=>null);if(token===renderToken&&st&&Object.values(st.fontes).includes('falha'))setText('indMessage','Alguma fonte não atualizou na última execução. Os dados anteriores válidos são mantidos; consulte o ano-base.');
}
let licenses;
async function goLic(){if(licenses)return licenses;const r=await fetch('../data/licencas.json',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Base SEMAD indisponível');const d=await r.json();if(!d.meta||!Array.isArray(d.itens))throw Error('Base inválida');return licenses=d}
function officialLic(){return '<div class="source-card"><h3>Consulta oficial nacional</h3><p class="mut">Pesquise empreendimento, órgão licenciador e UF no PNLA. A cobertura depende dos dados fornecidos por cada órgão; confira também os sistemas estaduais e municipais competentes.</p>'+link(PNLA,'Consultar PNLA')+'</div><div class="source-card"><h3>Licenciamento federal</h3><p class="mut">Processos e licenças de competência federal.</p>'+link(IBAMA,'Consultar IBAMA')+'</div>'}
function licenseRows(d,items){return '<p class="mut">SEMAD-GO · Sistema Ipê · meses disponíveis: '+safe(d.meta.meses?.join(', ')||'não informados')+'.</p>'+items.map(l=>'<div class="source-card"><h3>'+safe(l.tipo)+' · '+safe(l.n)+'</h3><p>'+safe(l.emp)+'</p><p class="mut">'+safe(l.mun)+' · emissão '+safe(brdate(l.em))+' · validade informada '+safe(brdate(l.val))+' · '+safe(l.st)+'</p></div>').join('')+link(d.meta.fonte,'Fonte SEMAD-GO')}
async function renderEnvironment(){
 const select=$('envUF');if(select.options.length===1&&manifest){for(const [u,m] of Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')))select.append(label(m.nome,u));if(current)select.value=current}
 const uf=select.value,root=$('envContent');root.innerHTML=(uf==='GO'?'<div class="source-card"><h3>Goiás · base integrada</h3><label class="label" for="licSearch">Número ANM (vínculo explícito) ou empreendimento</label><input class="input" id="licSearch" placeholder="Ex.: 861.336/2004"><button class="button" id="licSearchBtn">Buscar licenças</button><div id="licList" role="status"></div></div>':uf?'<p class="notice">A base estadual ainda não está integrada automaticamente. Use o PNLA com a UF '+safe(uf)+' e consulte o órgão responsável.</p>':'<p class="mut">Selecione a UF para verificar a cobertura local.</p>')+(uf&&STATE_LIC[uf]?'<div class="source-card"><h3>Órgão ambiental estadual</h3><p class="mut">Acesso ao portal ou serviço de consulta do órgão responsável. Alguns sistemas exigem número de protocolo.</p>'+stateLic(uf)+'</div>':'')+officialLic()+'<div class="source-card"><h3>Cadastro Ambiental Rural</h3><p class="mut">Limites declaratórios, não prova de domínio ou licença ambiental. Ative a camada CAR após selecionar uma UF e aproximar o mapa.</p>'+link(CAR,'Consulta pública SICAR')+'</div>';
 if(uf==='GO'){const search=async()=>{const target=$('licList');target.textContent='Consultando…';try{const d=await goLic();const q=$('licSearch').value.trim();const digits=q.replace(/\D/g,'');const exact=/^\d{3}\.?\d{3}\/\d{4}$/.test(q);const items=d.itens.filter(l=>exact?(l.anm||[]).some(a=>a.replace(/\D/g,'')===digits):q&&[l.emp,l.tit,l.mun].some(a=>clean(a||'').includes(clean(q))));target.innerHTML=items.length?licenseRows(d,items.slice(0,30))+(items.length>30?'<p>Mostrando 30 de '+items.length+' resultados.</p>':''):'<p class="mut">Nenhuma correspondência nesta base publicada. Isso não comprova ausência de licença.</p>'+licenseRows(d,[])}catch(e){target.textContent='Base indisponível: '+e.message}};$('licSearchBtn').onclick=search}
}
$('envUF').onchange=renderEnvironment;
function licenseBlock(p){const el=document.createElement('section');el.className='extra-block';el.innerHTML='<h3>Licenciamento ambiental</h3><p class="mut">'+(p.uf.includes('GO')?'Consulta por número explícito na base SEMAD-GO.':'Base estadual ainda não integrada para este processo; confira o órgão competente.')+'</p>'+(p.uf.includes('GO')?'<button class="button" id="licenseQuery">Consultar base SEMAD-GO</button><div id="licenseResult" role="status"></div>':'')+'<div class="row">'+(p.uf||[]).map(stateLic).join('')+link(PNLA,'PNLA')+link(IBAMA,'IBAMA')+'</div>';
 if(p.uf.includes('GO'))el.querySelector('#licenseQuery').onclick=async()=>{const target=el.querySelector('#licenseResult');target.textContent='Consultando…';try{const d=await goLic();let items=d.itens.filter(l=>(l.anm||[]).includes(p.p));target.innerHTML=(items.length?'':'<p class="mut">Nenhuma licença vinculada explicitamente ao número nesta base. Isso não comprova inexistência de licença.</p>')+licenseRows(d,items)}catch(e){target.textContent='Base indisponível: '+e.message}};
 return el}
const carRow=document.createElement('div');carRow.innerHTML='<div class="layergroup">Cadastro rural</div><label class="layerrow"><input type="checkbox" id="carCheck"><i class="swatch" style="background:#c17d22"></i><span>CAR · limites declarados<small>Selecione uma UF e aproxime (zoom 10+)</small></span></label><p class="mut" id="carStatus" role="status"></p>'+link(CAR,'SICAR');$('layerOptions').append(carRow);
let carLayer=null,carUf='';
function syncCar(){const enabled=$('carCheck').checked,uf=current||'',z=map.getZoom();if(carLayer&&(!enabled||z<10||uf!==carUf)){map.removeLayer(carLayer);carLayer=null;carUf=''}if(!enabled){setText('carStatus','');return}if(!uf||z<10){setText('carStatus','Selecione um estado e aproxime o mapa para visualizar o CAR.');return}if(carLayer)return;carUf=uf;carLayer=L.tileLayer.wms('https://geoserver.car.gov.br/geoserver/sicar/wms',{layers:'sicar:sicar_imoveis_'+uf.toLowerCase(),format:'image/png',transparent:true,version:'1.1.1',pane:'tematicas',opacity:.65,noWrap:true,maxZoom:19,attribution:'SICAR · limites declaratórios'});let failed=false;setText('carStatus','Consultando SICAR…');carLayer.on('tileerror',()=>{failed=true;setText('carStatus','CAR indisponível nesta visualização. Consulte o portal oficial.')});carLayer.once('load',()=>{if(!failed)setText('carStatus','CAR · consulta em tempo real; não comprova domínio ou regularidade.')});carLayer.addTo(map)}
$('carCheck').onchange=syncCar;map.on('moveend',syncCar);

window.MineraExtra={render,detail,closeLayers,renderEnvironment};
})();
