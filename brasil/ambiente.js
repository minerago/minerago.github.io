/* IntegraGeo Brasil · Ambiente: panorama ambiental de todos os estados (áreas protegidas x mineração,
   alertas DETER, focos de queimadas e licenciamento), camadas do INPE no mapa e checagem ambiental na ficha. */
(function(){
'use strict';
const B=IntegraBR;
const BASES=['https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/ambiental/','/brasil/ambiental/'];
const TB='https://terrabrasilis.dpi.inpe.br/geoserver/ows';
const compact=n=>new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(n);
const km=n=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:n<10?2:n<1000?1:0}).format(n)+' km²';
const pct=(a,b)=>b?(a/b*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—';
const TIPO={uc:'Unidades de conservação',ti:'Terras indígenas',quil:'Territórios quilombolas',assent:'Assentamentos rurais'};
const TIPO1={uc:'Unidade de conservação',ti:'Terra indígena',quil:'Território quilombola',assent:'Assentamento rural'};
const DETER_CL={DESMATAMENTO_CR:'Desmatamento corte raso',DESMATAMENTO_VEG:'Desmatamento com vegetação',CICATRIZ_DE_QUEIMADA:'Cicatriz de queimada',DEGRADACAO:'Degradação',MINERACAO:'Mineração',CS_DESORDENADO:'Corte seletivo desordenado',CS_GEOMETRICO:'Corte seletivo geométrico',desmatamento:'Desmatamento',supressao:'Supressão de vegetação'};
const clName=c=>DETER_CL[c]||DETER_CL[String(c).toUpperCase()]||String(c).replace(/_/g,' ').toLowerCase().replace(/^./,x=>x.toUpperCase());
let resumo=null,sob=null,aba=(()=>{const a=new URLSearchParams(location.search).get('aba');return ['protegidas','deter','queimadas','licenca','satelite'].includes(a)?a:'protegidas'})(),ufSel=null;

async function json(nome,gz=false){
 const v=encodeURIComponent(manifest?.execucao||Date.now());let erro;
 for(const base of BASES){try{const r=await B.fetchRetry(base+nome+'?v='+v);if(!r.ok)throw Error('HTTP '+r.status);let b=await r.arrayBuffer();const u=new Uint8Array(b);
  if(gz&&u[0]===31&&u[1]===139)b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return JSON.parse(new TextDecoder().decode(b))}catch(e){erro=e}}
 throw erro||Error('indisponível')}
const loadResumo=async()=>resumo||(resumo=await json('resumo.json'));
const loadSob=async()=>sob||(sob=await json('sobreposicoes.json.gz',true));
let lic=null,licQ='',licSit='',licPag=40,embPag=30;const loadLic=async()=>lic||(lic=await json('licencas.json.gz',true));

/* ------------------------------------------------------------------ tela Ambiente */
function render(){
 const select=$('envUF');
 if(select.options.length===1&&manifest){select.options[0].textContent='Brasil';select.options[0].value='';for(const [u,m] of Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')))select.append(label(m.nome,u));if(ufSel===null&&current)select.value=current}
 ufSel=select.value;
 const root=$('envContent');
 root.innerHTML='<div class="envtabs" role="tablist">'+[['protegidas','Áreas protegidas'],['deter','Desmatamento (DETER)'],['queimadas','Queimadas'],['licenca','Licenciamento'],['satelite','Mudanças no satélite']].map(([k,t])=>'<button role="tab" type="button" data-aba="'+k+'" aria-selected="'+(k===aba)+'">'+t+'</button>').join('')+'</div><div id="envBody"><p class="mut">Carregando o panorama ambiental…</p></div>';
 root.querySelectorAll('[data-aba]').forEach(b=>b.onclick=()=>{aba=b.dataset.aba;render()});
 const body=$('envBody');
 if(aba==='satelite'){satelite(body,ufSel);return}
 if(aba==='licenca'){body.innerHTML='<p class="mut">Carregando licenças e embargos…</p>';loadLic().then(()=>{licencas(body,ufSel||'BR');bindMap(body)}).catch(()=>{body.innerHTML='<div class="notice">As licenças ainda estão sendo reunidas pelo robô ou a fonte não respondeu agora.</div><div id="licAgencias"></div>';window.MineraExtra?.licUI?.($('licAgencias'),ufSel)});return}
 loadResumo().then(()=>{({protegidas,deter,queimadas})[aba](body,ufSel||'BR');bindMap(body)}).catch(e=>{body.innerHTML='<div class="notice">O panorama ambiental ainda está sendo gerado pelo robô ou a fonte não respondeu agora. <button class="button" id="envRetry">Tentar de novo</button></div>';$('envRetry').onclick=()=>{resumo=null;render()}});
}
$('envUF').onchange=()=>render();
const ufnome=u=>u==='BR'?'Brasil':manifest.ufs[u]?.nome||u;
function porUF(fn){const o={};UFS().forEach(u=>{const v=fn(u);if(v!=null)o[u]=v});return o}
const UFS=()=>Object.keys(manifest.ufs);
function bindMap(root){root.querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.onclick=()=>{$('envUF').value=p.dataset.uf===ufSel?'':p.dataset.uf;render()})}
function fonte(txt,status){return '<p class="mut small envsrc">'+safe(txt)+(status==='falha'?' · <b>a última atualização falhou; dados anteriores mantidos</b>':'')+' · gerado em '+brdate(resumo.gerado)+'.</p>'}

function protegidas(el,u){
 const P=resumo.protegidas?.[u];if(!P){el.innerHTML='<p class="notice">Dados de áreas protegidas indisponíveis.</p>';return}
 const tot=['uc','ti','quil','assent'];
 el.innerHTML=
  B.kpis([{main:true,label:'Processos minerários em UC ou TI',value:nf((P.uc.proc||0)+(P.ti.proc||0)),note:nf(P.uc.proc)+' em UC · '+nf(P.ti.proc)+' em TI (pode contar 2 vezes)'},
   {label:'Unidades de conservação',value:nf(P.uc.n),note:compact(P.uc.ha)+' ha em '+ufnome(u)},
   {label:'Terras indígenas',value:nf(P.ti.n),note:compact(P.ti.ha)+' ha em '+ufnome(u)},
   {label:'Quilombolas e assentamentos',value:nf(P.quil.n+P.assent.n),note:nf(P.quil.n)+' territórios · '+nf(P.assent.n)+' assentamentos'}])+
  '<div class="commgrid2">'+
  B.card('Processos minerários dentro de cada tipo de área (pelo menos 1% da área do processo)',B.barList(tot.map(t=>[TIPO[t],P[t].proc]),{fmt:x=>nf(x)+' proc.'})+'<p class="mut small">Títulos de lavra entre eles: UC '+nf(P.uc.titulos)+' · TI '+nf(P.ti.titulos)+' · quilombolas '+nf(P.quil.titulos)+' · assentamentos '+nf(P.assent.titulos)+'.</p>')+
  B.card('Unidades de conservação por grupo (área)',B.donut(Object.entries(P.uc.cat_ha),{fmt:x=>compact(x)+' ha',center:compact(P.uc.ha)+' ha'}),{note:'Proteção integral não admite mineração; uso sustentável (APA, FLONA etc.) pode admitir, conforme o plano de manejo.'})+
  (u==='BR'?B.card('Processos em terras indígenas por estado',B.ufMap(states,porUF(x=>resumo.protegidas[x]?.ti.proc||0),{fmt:x=>nf(x)+' processos'}),{note:'Clique num estado para ver o panorama dele.'})+B.card('Processos em unidades de conservação por estado',B.ufMap(states,porUF(x=>resumo.protegidas[x]?.uc.proc||0),{fmt:x=>nf(x)+' processos'})):'')+
  B.card('Unidades de conservação com mais processos',B.barList(P.uc.top.map(t=>[t[0]+' · '+t[1]+(t[2]?' ('+t[2]+')':''),t[3]]),{fmt:nf,max:12}))+
  B.card('Terras indígenas com mais processos',P.ti.top.length?B.barList(P.ti.top.map(t=>[t[0]+(t[1]?' · '+t[1]:''),t[3]]),{fmt:nf,max:12}):'<p class="mut">Nenhum processo sobreposto.</p>')+
  B.card('Fases dos processos em terras indígenas',P.ti.proc?B.barList(Object.entries(P.ti.fases).map(([k,v])=>[nice(k),v]),{fmt:nf,max:10}):'<p class="mut">Nenhum processo sobreposto.</p>')+
  B.card('Fases dos processos em unidades de conservação',P.uc.proc?B.barList(Object.entries(P.uc.fases).map(([k,v])=>[nice(k),v]),{fmt:nf,max:10}):'<p class="mut">Nenhum processo sobreposto.</p>')+
  B.card('Territórios quilombolas com mais processos',P.quil.top.length?B.barList(P.quil.top.map(t=>[t[0],t[3]]),{fmt:nf,max:8}):'<p class="mut">Nenhum processo sobreposto.</p>')+
  B.card('Assentamentos com mais processos',P.assent.top.length?B.barList(P.assent.top.map(t=>[t[0],t[3]]),{fmt:nf,max:8}):'<p class="mut">Nenhum processo sobreposto.</p>')+
  '</div><div class="row envacts"><button class="button primary" data-layers="uc,ti">Ver UC e TI no mapa</button></div>'+
  '<p class="notice small">Sobreposição geométrica entre as poligonais da ANM e as camadas oficiais publicadas pela ANM (UC do ICMBio/MMA, TI da FUNAI, quilombolas e assentamentos do INCRA). Indica onde olhar com atenção; não substitui análise jurídica nem a consulta aos órgãos. Ter um processo sobreposto não significa que exista mina no local.</p>'+
  fonte(resumo.fontes.protegidas,resumo.status.protegidas);
}

function deter(el,u){
 const D=resumo.deter?.[u];if(!D){el.innerHTML='<p class="notice">Dados do DETER indisponíveis.</p>';return}
 if(!D.n){el.innerHTML='<p class="notice">O DETER (INPE) monitora a Amazônia Legal e o Cerrado. '+safe(ufnome(u))+' não tem alertas nesses biomas no período. Veja a aba Queimadas.</p>';return}
 const anos=Object.keys(D.anos),y=String(new Date().getFullYear()),soma=o=>Object.values(o||{}).reduce((a,b)=>a+b,0);
 const atual=soma(D.anos[y]),ant=soma(D.anos[String(+y-1)]),M=D.mineracao||{};
 const serie=anos.map(a=>[a+(a===y?'*':''),soma(D.anos[a])]);
 const serieMin=anos.map(a=>[a+(a===y?'*':''),Object.entries(D.anos[a]).filter(([k])=>/MINER/i.test(k)).reduce((s,[,v])=>s+v,0)]);
 el.innerHTML=
  B.kpis([{main:true,label:'Área com alertas · '+y+' (parcial)',value:km(atual),delta:ant?(atual-ant)/ant*100:null,deltaLabel:'vs '+(+y-1)+' inteiro'},
   {label:'Alertas de mineração desde '+anos[0],value:km(M.km||0),note:nf(M.n||0)+' alertas'},
   {label:'Mineração dentro de processo ANM',value:pct(M.em_proc||0,M.n||0),note:'dos alertas de mineração tocam um processo ativo'},
   {label:'Mineração em TI ou UC',value:nf((M.em_ti||0)+(M.em_uc||0)),note:nf(M.em_ti||0)+' em terra indígena · '+nf(M.em_uc||0)+' em UC'}])+
  '<div class="commgrid2">'+
  B.card('Área com alertas por ano',B.columnChart(serie,{fmt:km,fmtAxis:x=>compact(x),highlight:y+'*'}),{wide:true,note:'* ano em andamento. Soma da área dos alertas DETER no município (km²), todas as classes.'})+
  B.card('Alertas de mineração por ano',B.columnChart(serieMin,{fmt:km,fmtAxis:x=>compact(x),highlight:y+'*'}),{note:'Classe MINERAÇÃO do DETER: cicatrizes de garimpo e lavra vistas por satélite.'})+
  B.card('Área por tipo de alerta (desde '+anos[0]+')',B.donut(Object.entries(D.classes).map(([k,v])=>[clName(k),v]),{fmt:km,center:km(soma(D.classes))}))+
  (u==='BR'?B.card('Área com alertas por estado · '+y,B.ufMap(states,porUF(x=>{const d=resumo.deter[x];return d&&d.anos[y]?Math.round(soma(d.anos[y])):null}),{fmt:km}),{note:'Clique num estado para ver o panorama dele.'})+B.card('Mineração fora de processos da ANM por estado',B.barList(UFS().map(x=>{const m=resumo.deter[x]?.mineracao;return [ufnome(x),m?m.n-m.em_proc:0]}).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]),{fmt:x=>nf(x)+' alertas',max:10}),{note:'Alertas de mineração que não tocam nenhum processo ativo no SIGMINE: pontos de atenção para fiscalização.'}):'')+
  B.card('Municípios com mais área alertada ('+(+y-1)+'–'+y+')',B.barList(D.mun,{fmt:km,max:10}))+
  B.card('Municípios com mais alertas de mineração',D.mun_min.length?B.barList(D.mun_min,{fmt:km,max:10}):'<p class="mut">Sem alertas de mineração.</p>')+
  '</div><div id="garSem"></div><div class="row envacts"><button class="button primary" data-ink="deter_min">Ver alertas de mineração no mapa</button><button class="button" data-ink="deter_amz">DETER Amazônia</button><button class="button" data-ink="deter_cer">DETER Cerrado</button></div>'+
  '<p class="notice small">O DETER é um sistema de alerta rápido para fiscalização; os números não são a taxa oficial anual de desmatamento (PRODES). A área é a do alerta no município.</p>'+
  fonte(resumo.fontes.deter,resumo.status.deter);
 garimpoSemTitulo(el.querySelector('#garSem'),u);
}
let garLayer=null;
let satIdx=null;
async function satBusca(box,q){
 const d=String(q||'').replace(/\D/g,'');
 if(!/^\d{5,10}$/.test(d)){box.innerHTML='<div class="notice">Digite o número e o ano do processo, por exemplo 861.336/2004.</div>';return}
 const pid=d.slice(0,-4).padStart(6,'0').replace(/^(\d{3})(\d{3})$/,'$1.$2')+'/'+d.slice(-4);box.nextElementSibling?.classList.contains('notice')&&(box.nextElementSibling.hidden=true);box.innerHTML='<p class="mut">Procurando '+safe(pid)+'…</p>';
 try{satIdx=satIdx||await getJSON(manifest.indice,true)}catch{box.innerHTML='<div class="notice">Não foi possível consultar o índice nacional agora. Tente de novo em instantes.</div>';return}
 const m=satIdx.find(([p])=>p.replace(/\D/g,'')===pid.replace(/\D/g,''));
 if(!m){box.innerHTML='<div class="notice"><b>'+safe(pid)+'</b> não está na base do SIGMINE publicada pela ANM. Confira o número; processos arquivados ou sem poligonal não aparecem.</div>';return}
 const ufs=m[1]||[];if(!ufs.length){box.innerHTML='<div class="notice"><b>'+safe(m[0])+'</b> existe, mas sem estado verificável na base da ANM, então não tem imagem de satélite.</div>';return}
 let v=null,uf=ufs[0],S=null;
 for(const u of ufs){try{S=await IntegraMercado.getJSON('satelite/'+u+'.json.gz')}catch{S=null}if(S&&S.proc[m[0]]){v=S.proc[m[0]];uf=u;break}}
 const ficha='<a class="button primary" href="processo.html?n='+encodeURIComponent(m[0])+'#ppSat">Ver imagens antes e depois</a> <a class="button" href="./?uf='+uf+'&processo='+encodeURIComponent(m[0])+'">Ver no mapa</a>';
 if(!S){box.innerHTML='<div class="notice">Os índices de satélite de '+safe(ufnome(uf))+' ainda não foram gerados. As imagens da ficha funcionam mesmo assim.<div class="row envacts">'+ficha+'</div></div>';return}
 if(!v){box.innerHTML='<div class="notice"><b>'+safe(m[0])+'</b> ('+safe(ufnome(uf))+') não tem índice automático: nenhuma cena Sentinel-2 da estação seca cobriu a área inteira com o anel de 500 m (área na borda de duas cenas, muito grande ou poligonal inválida). As imagens da ficha podem existir.<div class="row envacts">'+ficha+'</div></div>';return}
 const [ha,b0,b1,hr,r0,r1,n0,n1,c0,c1]=v,M=S.meta,f=x=>x==null?'—':(+x).toLocaleString('pt-BR',{maximumFractionDigits:1});
 const nuvem=c0<60||c1<60;
 box.innerHTML=B.card('Processo '+safe(m[0])+' · '+safe(ufnome(uf)),
  (nuvem?'<div class="notice small">Imagem com nuvem demais em uma das datas ('+f(c0)+'% e '+f(c1)+'% da área visível): os números abaixo são pouco confiáveis.</div>':'')+
  '<div class="tablewrap"><table class="reltab"><tbody><tr><th>Área</th><td>'+f(ha)+' ha</td></tr><tr><th>Solo exposto dentro ('+M.antes+' → '+M.depois+')</th><td>'+f(b0)+'% → '+f(b1)+'% · novo: <b>'+f(Math.max(0,ha*(b1-b0)/100))+' ha</b></td></tr><tr><th>Solo exposto no anel de 500 m</th><td>'+f(r0)+'% → '+f(r1)+'% · novo: '+f(Math.max(0,hr*(r1-r0)/100))+' ha</td></tr><tr><th>Vegetação (NDVI)</th><td>'+f(n0)+' → '+f(n1)+'</td></tr><tr><th>Área sem nuvem</th><td>'+f(c0)+'% · '+f(c1)+'%</td></tr></tbody></table></div><div class="row envacts">'+ficha+'</div>',{wide:true});
}
async function satelite(el,u){
 const fb='<form class="row envacts" id="satBuscaF" style="margin-bottom:12px;flex-wrap:wrap;gap:8px"><input class="input" id="satBuscaQ" placeholder="Buscar um processo (ex.: 861.336/2004)" aria-label="Número do processo" style="max-width:320px"><button class="button primary" type="submit">Ver satélite do processo</button></form><div id="satBuscaR"></div>';
 const liga=()=>{const f=document.getElementById('satBuscaF');if(f)f.onsubmit=e=>{e.preventDefault();satBusca(document.getElementById('satBuscaR'),document.getElementById('satBuscaQ').value)}};
 if(!u){el.innerHTML=fb+'<div class="notice">Busque um processo acima ou escolha um estado no recorte para ver os processos com mais solo exposto novo nas imagens de satélite.</div>';liga();return}
 el.innerHTML='<p class="mut">Carregando os índices de satélite de '+safe(ufnome(u))+'…</p>';
 let S;try{S=await IntegraMercado.getJSON('satelite/'+u+'.json.gz')}catch{el.innerHTML=fb+'<div class="notice">Os índices de satélite deste estado ainda não foram gerados.</div>';liga();return}
 const M=S.meta,L=[];
 for(const [p,v] of Object.entries(S.proc)){const [ha,b0,b1,hr,r0,r1,n0,n1,c0,c1]=v;if(c0<60||c1<60)continue;
  L.push({p,ha,b0,b1,dIn:ha*(b1-b0)/100,hr,r0,r1,dOut:hr*(r1-r0)/100,n0,n1})}
 const dentro=L.filter(x=>x.dIn>=1).sort((a,b)=>b.dIn-a.dIn),fora=L.filter(x=>x.dOut>=2&&x.dOut>1.5*Math.max(0,x.dIn)).sort((a,b)=>b.dOut-a.dOut);
 const ha=x=>nf(Math.round(x))+' ha',pc=x=>(+x).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
 const tab=(lst,cols)=>'<div class="tablewrap"><table class="reltab"><thead><tr><th>Processo</th>'+cols.map(c=>'<th>'+c[0]+'</th>').join('')+'<th></th></tr></thead><tbody>'+lst.slice(0,40).map(x=>'<tr><td><a href="processo.html?n='+encodeURIComponent(x.p)+'">'+safe(x.p)+'</a></td>'+cols.map(c=>'<td>'+c[1](x)+'</td>').join('')+'<td><a class="mut small" href="./?uf='+u+'&processo='+encodeURIComponent(x.p)+'">mapa</a></td></tr>').join('')+'</tbody></table></div>';
 el.innerHTML=fb+B.kpis([{main:true,label:'Processos analisados',value:nf(L.length),note:'com pelo menos 60% da área sem nuvem nas duas datas'},
   {label:'Com 1 ha ou mais de solo exposto novo dentro',value:nf(dentro.length)},
   {label:'Com mais solo exposto novo em volta (até 500 m) do que dentro',value:nf(fora.length),note:'possível atividade fora do limite'}])+
  '<div class="commgrid2">'+
  B.card('Mais solo exposto novo dentro do processo',dentro.length?tab(dentro,[['Área',x=>ha(x.ha)],['Solo exposto '+M.antes+' → '+M.depois,x=>pc(x.b0)+' → '+pc(x.b1)],['Novo',x=>'<b>'+ha(x.dIn)+'</b>']]):'<p class="mut">Nenhum.</p>',{wide:true,note:'Abertura de lavra, cava, estrada ou desmatamento dentro da poligonal entre as estações secas de '+M.antes+' e '+M.depois+'.'})+
  B.card('Solo exposto novo em volta, bem mais que dentro',fora.length?tab(fora,[['Anel de 500 m',x=>ha(x.hr)],['Solo exposto '+M.antes+' → '+M.depois,x=>pc(x.r0)+' → '+pc(x.r1)],['Novo em volta',x=>'<b>'+ha(x.dOut)+'</b>'],['Novo dentro',x=>ha(Math.max(0,x.dIn))]]):'<p class="mut">Nenhum.</p>',{wide:true,note:'Quando a abertura acontece no entorno e não dentro, pode ser lavra fora do limite autorizado, outra obra ou agricultura. Confira na imagem antes e depois da ficha.'})+
  '</div><p class="notice small">Triagem automática com imagens Sentinel-2 ('+safe(M.fonte)+'), resolução de '+M.resolucao_m+' m, estação '+safe(M.estacao)+'. Solo exposto também aparece por queimada, plantio ou seca forte: abra a ficha para ver as imagens antes de concluir. Atualizado em '+new Date(M.gerado).toLocaleDateString('pt-BR')+'.</p>';
 liga();
}
async function garimpoSemTitulo(box,u){
 if(!box)return;let G;try{G=await IntegraMercado.getJSON('ambiental/garimpo-sem-titulo.json.gz')}catch{return}
 const l=G.alertas.filter(a=>u==='BR'||a[4]===u);if(!l.length){box.innerHTML='';return}
 const ap={ti:'Terra indígena',uc:'Unid. de conservação'},kmf=x=>x<1?nf(Math.round(x*100))+' ha':km(x);
 box.innerHTML=B.card('Mineração sem processo da ANM · alertas desde '+G.desde.slice(0,4)+' ('+nf(l.length)+')',
  '<div class="tablewrap"><table class="reltab"><thead><tr><th>Data</th><th>Município</th><th>Área</th><th>Área protegida</th><th></th></tr></thead><tbody>'+
  l.slice(0,30).map((a,i)=>'<tr><td>'+a[2].split('-').reverse().join('/')+'</td><td>'+safe(a[5])+' ('+a[4]+')</td><td>'+kmf(a[3])+'</td><td>'+(ap[a[7]]||'—')+'</td><td><button class="button small" data-gi="'+i+'">Ver no mapa</button></td></tr>').join('')+'</tbody></table></div>'+
  '<div class="row envacts"><button class="button primary" data-gall>Mostrar os '+nf(l.length)+' pontos no mapa</button></div>',
  {wide:true,note:G.nota+' A posição é um ponto dentro do alerta.'});
 const mostra=(lst,zoom)=>{if(garLayer)map.removeLayer(garLayer);garLayer=L.layerGroup(lst.map(a=>L.circleMarker([a[0],a[1]],{radius:6,color:'#fff',weight:1,fillColor:a[7]?'#b3001b':'#e8590c',fillOpacity:.95}).bindPopup('<b>Alerta DETER de mineração</b><br>'+a[2].split('-').reverse().join('/')+' · '+safe(a[5])+' ('+a[4]+')<br>'+kmf(a[3])+(a[7]?'<br>Dentro de '+ap[a[7]]:'')+'<br><span class="mut">Nenhum processo minerário ativo neste local.</span>'))).addTo(map);
  showView('explore');setTimeout(()=>{map.invalidateSize();if(zoom)map.setView([lst[0][0],lst[0][1]],14);else map.fitBounds(L.latLngBounds(lst.map(a=>[a[0],a[1]])),{padding:[30,30]})},200)};
 box.querySelectorAll('[data-gi]').forEach(b=>b.onclick=()=>mostra([l[+b.dataset.gi]],true));
 box.querySelector('[data-gall]').onclick=()=>mostra(l,false);
}

function queimadas(el,u){
 const Q=resumo.queimadas?.[u];if(!Q){el.innerHTML='<p class="notice">Dados de queimadas indisponíveis.</p>';return}
 const anos=Object.keys(Q.anos),y=Q.ano_atual,hoje=String(new Date().getFullYear()),ant=Q.anos[String(+y-1)],media=Math.round(anos.filter(a=>a!==hoje).reduce((s,a)=>s+Q.anos[a],0)/Math.max(1,anos.filter(a=>a!==hoje).length));
 el.innerHTML=
  B.kpis([{main:true,label:'Focos de calor · '+y+(y===hoje?' (até agora)':''),value:nf(Q.anos[y]||0),delta:ant&&y!==hoje?(Q.anos[y]-ant)/ant*100:null,deltaLabel:'vs '+(+y-1)},
   {label:'Ano anterior · '+(+y-1),value:nf(ant||0)},{label:'Média anual desde '+anos[0],value:nf(media)},
   {label:'Maior ano da série',value:(()=>{const m=anos.reduce((a,b)=>Q.anos[b]>Q.anos[a]?b:a,anos[0]);return m+' · '+compact(Q.anos[m])})()}])+
  '<div class="commgrid2">'+
  B.card('Focos de calor por ano',B.columnChart(anos.map(a=>[a+(a===hoje?'*':''),Q.anos[a]]),{fmt:nf,fmtAxis:compact,highlight:y+(y===hoje?'*':'')}),{wide:true,note:'Satélite de referência do INPE, que permite comparar os anos. * ano em andamento.'})+
  B.card('Focos por bioma · '+y,B.donut(Object.entries(Q.bioma),{fmt:nf,center:compact(Q.anos[y]||0)}))+
  (u==='BR'?B.card('Focos por estado · '+y,B.ufMap(states,porUF(x=>resumo.queimadas[x]?.anos[y]??null),{fmt:nf}),{note:'Clique num estado para ver o panorama dele.'}):'')+
  B.card('Municípios com mais focos · '+y,B.barList(Q.mun,{fmt:nf,max:10}))+
  B.card('Municípios com mais focos · '+(+y-1),B.barList(Q.mun_ant,{fmt:nf,max:10}))+
  '</div><div class="row envacts"><button class="button primary" data-ink="focos">Ver focos das últimas 48 h no mapa</button></div>'+
  fonte(resumo.fontes.queimadas,resumo.status.queimadas);
}
const COBERTURA={MG:'Semad-MG (SLA, licenças de atividades minerárias)',GO:'Semad-GO (licenças de mineração)'};
const vig=x=>x.val&&x.val>=new Date().toISOString().slice(0,10);
const semDoc=t=>String(t||'').replace(/\s*[-–,(]?\s*(CPF|CNPJ)\s*(N[ºo°.]*)?\s*:?\s*[\d.\-\/*xX]+\)?|(?<!\d)\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)|(?<!\d)\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}(?!\d)/gi,'').replace(/\x92/g,'’').trim();
function licencas(el,u){
 const R=lic.lic_resumo[u],E=lic.emb_resumo?.[u]||{},y=String(new Date().getFullYear());
 const temLic=!!R,lista=lic.lic.filter(x=>u==='BR'||x.uf===u);
 el.innerHTML=
  B.kpis([{main:true,label:'Licenças ambientais de mineração',value:nf(R?.n||0),note:temLic?(u==='BR'?'em '+Object.keys(COBERTURA).join(' e ')+' (estados integrados)':COBERTURA[u]):'estado ainda sem base aberta integrada'},
   {label:'Licenças vigentes',value:nf(R?.vigentes||0),note:R?pct(R.vigentes,R.n)+' do total':'—'},
   {label:'Ligadas a um processo ANM',value:nf(R?.com_anm||0),note:R?pct(R.com_anm,R.n)+' das licenças':'—'},
   {label:'Embargos do IBAMA ligados à mineração',value:nf(E.n_min||0),note:nf(E.n||0)+' embargos no total · '+compact(E.ha_min||0)+' ha'}])+
  '<div class="commgrid2">'+
  (temLic?B.card('Licenças de mineração por ano de emissão',B.columnChart(Object.entries(R.anos).filter(([a])=>+a>=2010).map(([a,v])=>[a+(a===y?'*':''),v]),{fmt:nf,fmtAxis:nf,highlight:y+'*'}),{note:'* ano em andamento.'})+
   B.card('Tipos de licença',B.barList(Object.entries(R.tipos),{fmt:nf,max:8}))+
   B.card('Municípios com mais licenças',B.barList(R.mun,{fmt:nf,max:10}))+
   B.card('Empresas com mais licenças',B.barList(R.empresas,{fmt:nf,max:10})):'')+
  B.card('Embargos do IBAMA ligados à mineração por ano',B.columnChart(Object.entries(E.anos_min||{}).filter(([a])=>+a>=2005).map(([a,v])=>[a,v]),{fmt:x=>nf(x)+' embargos',fmtAxis:nf}),{note:'Termos de embargo cuja descrição cita garimpo, lavra, extração mineral, dragas ou balsas.'})+
  (u==='BR'?B.card('Embargos ligados à mineração por estado',B.ufMap(states,porUF(x=>lic.emb_resumo[x]?.n_min||null),{fmt:x=>nf(x)+' embargos'}),{note:'Clique num estado para ver o panorama dele.'}):B.card('Municípios com mais embargos ligados à mineração',(E.mun_min||[]).length?B.barList(E.mun_min,{fmt:nf,max:10}):'<p class="mut">Nenhum embargo ligado à mineração.</p>'))+
  '</div>'+
  (temLic?'<section class="indicator-chart wide licbox"><h3 class="sectiontitle">Licenças de mineração'+(u==='BR'?'':' · '+safe(ufnome(u)))+'</h3><div class="licbar"><input class="input" id="licQ" type="search" placeholder="Empresa, município, atividade ou número" value="'+safe(licQ)+'"><select class="input" id="licSit"><option value="">Todas</option><option value="v"'+(licSit==='v'?' selected':'')+'>Vigentes</option><option value="x"'+(licSit==='x'?' selected':'')+'>Vencidas</option><option value="a"'+(licSit==='a'?' selected':'')+'>Ligadas a processo ANM</option></select></div><div id="licList"></div></section>':
   '<p class="notice">'+safe(ufnome(u))+' ainda não publica as licenças em formato aberto que o robô consiga ler. Por enquanto estão integradas as bases de Minas Gerais e Goiás; os links oficiais do estado estão abaixo.</p>')+
  '<section class="indicator-chart wide licbox"><h3 class="sectiontitle">Embargos do IBAMA ligados à mineração'+(u==='BR'?'':' · '+safe(ufnome(u)))+'</h3><div id="embList"></div></section>'+
  '<h3 class="hsec">Órgãos e consultas oficiais</h3><div id="licAgencias"></div>'+
  '<p class="notice small">Licenças: '+Object.values(lic.fontes).slice(0,2).map(safe).join(' · ')+'. Embargos: '+safe(lic.fontes.embargos)+'. A ligação com processos da ANM é automática (ponto da licença dentro da poligonal, ou número do processo citado na licença) e deve ser conferida no órgão.</p>'+
  '<p class="mut small envsrc">Gerado em '+brdate(lic.gerado)+(Object.values(lic.status).includes('falha')?' · <b>alguma fonte falhou na última atualização; dados anteriores mantidos</b>':'')+'.</p>';
 window.MineraExtra?.licUI?.($('licAgencias'),u==='BR'?'':u);
 if(temLic){const draw=()=>licList(lista);let t;$('licQ').oninput=()=>{clearTimeout(t);t=setTimeout(()=>{licQ=$('licQ').value;licPag=40;draw()},200)};$('licSit').onchange=()=>{licSit=$('licSit').value;licPag=40;draw()};draw()}
 embList(lic.emb.filter(x=>u==='BR'||x.uf===u));
}
function abrirProc(p,uf){showView('explore');openUF(uf,p)}
function procLinks(anm,uf){return anm.length?anm.slice(0,4).map(p=>'<button type="button" class="linkbtn" data-proc="'+safe(p)+'" data-uf="'+safe(uf)+'">'+safe(p)+'</button>').join(' ')+(anm.length>4?' +'+(anm.length-4):''):'<span class="mut">—</span>'}
function bindProc(root){root.querySelectorAll('[data-proc]').forEach(b=>b.onclick=()=>abrirProc(b.dataset.proc,b.dataset.uf))}
function licList(lista){
 const q=clean(licQ),rows=lista.filter(x=>(!q||clean([x.emp,x.mun,x.at,x.n,x.tipo].join(' ')).includes(q))&&(!licSit||(licSit==='v'?vig(x):licSit==='x'?!vig(x):x.anm.length)));
 const el=$('licList');
 el.innerHTML='<p class="mut small" role="status">'+nf(rows.length)+' licenças</p><div class="lictable"><div class="licrow head"><span>Empresa e atividade</span><span>Licença</span><span>Validade</span><span>Processo ANM</span></div>'+
  rows.slice(0,licPag).map(x=>'<div class="licrow"><span><b>'+safe(semDoc(x.emp)||'—')+'</b><small>'+safe(semDoc(x.at))+'</small><small>'+safe(x.mun)+' ('+x.uf+')</small></span><span>'+safe(x.tipo)+(x.fase&&x.fase!=='NÃO SE APLICA'?' · '+safe(x.fase):'')+'<small>Nº '+safe(x.n)+(x.em?' · '+brdate(x.em):'')+'</small>'+(x.link?'<a href="'+safe(x.link)+'" target="_blank" rel="noopener" class="small">Ver no órgão ↗</a>':'')+'</span><span><i class="tag '+(vig(x)?'ok':'old')+'">'+(x.val?(vig(x)?'Vigente até ':'Venceu em ')+brdate(x.val):'Sem data')+'</i></span><span>'+procLinks(x.anm,x.uf)+'</span></div>').join('')+'</div>'+
  (rows.length>licPag?'<button class="button wide" id="licMais">Mostrar mais ('+nf(rows.length-licPag)+')</button>':'');
 bindProc(el);if($('licMais'))$('licMais').onclick=()=>{licPag+=100;licList(lista)};
}
function embList(lista){
 const el=$('embList');lista=lista.slice().sort((a,b)=>(b.d||'').localeCompare(a.d||''));
 if(!lista.length){el.innerHTML='<p class="mut">Nenhum embargo do IBAMA ligado à mineração neste recorte.</p>';return}
 el.innerHTML='<p class="mut small">'+nf(lista.length)+' embargos com área desenhada · '+nf(lista.filter(x=>x.anm.length).length)+' sobre processos da ANM</p><div class="lictable"><div class="licrow head"><span>Local e descrição</span><span>Termo</span><span>Área</span><span>Processo ANM</span></div>'+
  lista.slice(0,embPag).map(x=>'<div class="licrow"><span><b>'+safe(x.mun)+' ('+x.uf+')</b><small>'+safe(semDoc(x.desc||x.inf))+'</small></span><span>'+safe(x.tipo||'Embargo')+'<small>TAD '+safe(x.tad)+(x.d?' · '+brdate(x.d):'')+'</small></span><span>'+(x.ha?nf(x.ha)+' ha':'—')+'</span><span>'+procLinks(x.anm,x.uf)+'</span></div>').join('')+'</div>'+
  (lista.length>embPag?'<button class="button wide" id="embMais">Mostrar mais ('+nf(lista.length-embPag)+')</button>':'')+
  '<div class="row envacts"><button class="button" data-ink="emb_ibama">Ver embargos do IBAMA no mapa</button>'+(lista.some(x=>x.uf==='MG')||ufSel==='MG'?'<button class="button" data-ink="lic_mg">Ver licenças de MG no mapa</button>':'')+'</div>';
 bindProc(el);if($('embMais'))$('embMais').onclick=()=>{embPag+=100;embList(lista)};
}
document.addEventListener('click',e=>{const b=e.target.closest('#envBody [data-ink],#envBody [data-layers]');if(!b)return;
 window.igSkipTour=true;showView('explore');if(ufSel&&ufSel!==current)openUF(ufSel);
 setTimeout(()=>{if(b.dataset.ink)toggleInpe(b.dataset.ink,true);else b.dataset.layers.split(',').forEach(k=>window.MineraExtra?.setLayer?.(k,true))},ufSel&&ufSel!==current?1200:200)});

/* ------------------------------------------------------------------ camadas do INPE no mapa */
const INPE=[
 ['deter_min','DETER · alertas de mineração','deter-amz:deter_amz','#ffa000',"classname LIKE '%MINERA%'",'Garimpo e lavra detectados (Amazônia Legal)','#ffa000'],
 ['deter_amz','DETER · Amazônia Legal','deter-amz:deter_amz','#d7191c',null,'Alertas de desmatamento e degradação'],
 ['deter_cer','DETER · Cerrado','deter-cerrado-nb:deter_cerrado','#e66101',null,'Alertas de supressão da vegetação'],
 ['prodes_amz','PRODES · desmatamento anual (Amazônia Legal)','prodes-legal-amz:yearly_deforestation','#a50026',null,'Taxa oficial, por ano'],
 ['prodes_cer','PRODES · desmatamento anual (Cerrado)','prodes-cerrado-nb:yearly_deforestation','#f46d43',null,'Taxa oficial, por ano'],
 ['focos','Focos de calor · últimas 48 h','queimadas:focos_48h_br_todosats','#ff3d00',null,'Todos os satélites (INPE)'],
 ['emb_ibama','Embargos do IBAMA','ibama:vw_ibama_embargos_publico','#8b1a1a',null,'Áreas embargadas, lista pública (espelho Sedam-RO)','#d9534f','https://geoportal.sedam.ro.gov.br/geoserver/ows','IBAMA'],
 ['lic_mg','Licenças de mineração · MG','ide_2101_mg_empreendimentos_licenciados_pto','#1f6b45',"listagem LIKE 'A%'",'Semad-MG · SLA (pontos)',null,'https://geoserver.meioambiente.mg.gov.br/ows','Semad-MG']];
const inpeOn=new Map(),inpeChecks=new Map();
(function painel(){
 const g=document.createElement('div');g.className='layerset closed';
 g.innerHTML='<button type="button" class="layergroup layergroup-btn"><span>Monitoramento e fiscalização</span><em class="countbadge" hidden></em><i class="chev"></i></button><div class="layerset-body"></div>';
 g.querySelector('button').onclick=()=>g.classList.toggle('closed');
 const box=g.querySelector('.layerset-body');
 INPE.forEach(c=>{const el=document.createElement('label');el.className='layerrow';el.dataset.search=clean(c[1]+' inpe desmatamento queimadas '+c[5]);el.innerHTML='<input type="checkbox"><i class="swatch" style="background:'+c[3]+'"></i><span>'+safe(c[1])+'<small>'+safe(c[8]||'INPE')+' · '+safe(c[5])+'<span class="layerstatus" role="status"></span></small></span>';const ch=el.querySelector('input');inpeChecks.set(c[0],ch);ch.onchange=()=>toggleInpe(c[0],ch.checked);box.append(el)});
 $('layerOptions').append(g);
})();
function badge(){const n=inpeOn.size,b=$('layerOptions').querySelector('.layerset:last-child .countbadge');if(b){b.textContent=n;b.hidden=!n}window.MineraExtra?.updateLayerCount?.()}
function toggleInpe(k,on){
 const c=INPE.find(x=>x[0]===k),ch=inpeChecks.get(k);if(!c)return;if(ch)ch.checked=on;
 if(!on){if(inpeOn.has(k)){map.removeLayer(inpeOn.get(k));inpeOn.delete(k)}$('themeLegends').querySelector('[data-theme="inpe_'+k+'"]')?.remove();syncLegendDock();badge();return}
 if(inpeOn.has(k))return;
 const opts={layers:c[2],format:'image/png',transparent:true,version:'1.1.1',opacity:.85,attribution:'INPE/TerraBrasilis',zIndex:420};if(c[4])opts.CQL_FILTER=c[4];if(c[6])opts.SLD_BODY='<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc"><NamedLayer><Name>'+c[2]+'</Name><UserStyle><FeatureTypeStyle><Rule><PolygonSymbolizer><Fill><CssParameter name="fill">'+c[6]+'</CssParameter><CssParameter name="fill-opacity">0.9</CssParameter></Fill><Stroke><CssParameter name="stroke">#6b2f00</CssParameter><CssParameter name="stroke-width">2</CssParameter></Stroke></PolygonSymbolizer></Rule></FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>';
 const l=L.tileLayer.wms(c[7]||TB,opts);opts.attribution=c[8]||'INPE/TerraBrasilis';const st=ch?.closest('label').querySelector('.layerstatus');
 l.on('tileerror',()=>{if(st)st.textContent=' · serviço do INPE instável';window.igToast?.('O serviço '+(c[8]?'('+c[8]+')':'do INPE')+' de '+c[1]+' não respondeu. Tentando de novo…');if(!l._r){l._r=setTimeout(()=>{if(inpeOn.get(k)===l)l.redraw()},15000)}});
 l.on('load',()=>{if(st)st.textContent=''});
 l.addTo(map);inpeOn.set(k,l);
 const s=IntegraLegend.section({key:'inpe_'+k,title:c[1],subtitle:c[8]||'INPE · TerraBrasilis',swatch:'background:'+c[3],onClose:()=>toggleInpe(k,false)});
 s.body.innerHTML=(c[6]?'<div class="legend-item static"><i class="legend-symbol" style="background:'+c[6]+';border-color:#6b2f00"></i><span>'+safe(c[1])+'</span></div>':'<img class="wmslegend" alt="Legenda de '+safe(c[1])+'" src="'+(c[7]||TB)+'?service=WMS&request=GetLegendGraphic&format=image/png&width=16&height=16&layer='+encodeURIComponent(c[2])+'">')+'<p class="legend-help">'+safe(c[5])+'. '+(k.startsWith('deter')?'Alerta para fiscalização; não é a taxa oficial.':k==='focos'?'Foco de calor não é sinônimo de incêndio confirmado.':k==='emb_ibama'?'Área embargada não indica culpa definitiva; confira a situação no IBAMA.':k==='lic_mg'?'Cada ponto é uma licença de atividade minerária emitida pelo SLA.':'Mapa anual do PRODES.')+(c[8]?'':' <a href="https://terrabrasilis.dpi.inpe.br/" target="_blank" rel="noopener">TerraBrasilis ↗</a>')+'</p>';
 const im=s.body.querySelector('img');if(im)im.onerror=function(){this.remove()};
 $('themeLegends').append(s.sec);syncLegendDock();badge();
}

/* ------------------------------------------------------------------ checagem ambiental na ficha */
function fichaBlock(p){
 const el=document.createElement('section');el.className='extra-block envcheck';
 el.innerHTML='<h3>Checagem ambiental</h3><p class="mut small">Áreas protegidas oficiais, área urbana, cavernas e sítios arqueológicos próximos, alertas de mineração do DETER, licenças estaduais e embargos do IBAMA que tocam a poligonal.</p><div class="envres" role="status"><span class="mut">Consultando…</span></div>';
 const out=el.querySelector('.envres');
 Promise.all([loadSob(),loadResumo().catch(()=>null),loadLic().catch(()=>null)]).then(([d,,L])=>{
  const lst=(d.proc[p.p]||[]).map(([i,pc])=>({a:d.areas[i],pc}));const dt=d.deter?.[p.p];
  const lp=L?.proc?.[p.p]||{l:[],e:[]},ls=(lp.l||[]).map(i=>L.lic[i]).filter(x=>x&&x.uf!=='GO'),es=(lp.e||[]).map(i=>L.emb[i]).filter(Boolean);
  const extra=ls.map(x=>'<li class="t-lic"><b>Licença ambiental · '+safe(x.uf)+'</b><span>'+safe(x.tipo)+' nº '+safe(x.n)+' · '+safe(x.emp)+'</span><small>'+safe(x.at)+' · '+(x.val?(vig(x)?'vigente até ':'venceu em ')+brdate(x.val):'sem validade')+(x.link?' · <a href="'+safe(x.link)+'" target="_blank" rel="noopener">ver no órgão ↗</a>':'')+'</small></li>').join('')+(d.urb?.[p.p]?'<li class="t-urb"><b>Área urbana (IBGE)</b><span>'+d.urb[p.p].toLocaleString('pt-BR')+'% da área do processo</span><small>Sobreposição com área urbanizada; exige atenção a uso do solo e licenciamento municipal.</small></li>':'')+(()=>{const v=d.dist?.[p.p];if(!v)return '';const t=(dd,n,nome)=>dd==null?'':'<li class="t-pat"><b>'+nome+'</b><span>'+(dd<0.05?'dentro ou encostado na poligonal':'a '+dd.toLocaleString('pt-BR',{maximumFractionDigits:1})+' km')+'</span><small>'+nf(n)+' num raio de 10 km · distância aproximada</small></li>';return t(v[0],v[1],'Caverna mais próxima (CECAV)')+t(v[2],v[3],'Sítio arqueológico mais próximo (IPHAN)')})()+es.map(x=>'<li class="t-emb"><b>Embargo do IBAMA</b><span>TAD '+safe(x.tad)+(x.d?' · '+brdate(x.d):'')+(x.ha?' · '+nf(x.ha)+' ha':'')+'</span><small>'+safe(x.desc||x.inf)+'</small></li>').join('');
  if(!lst.length&&!dt&&!extra){out.innerHTML='<p class="okmsg">✓ Não toca UC, terra indígena, território quilombola, assentamento ou área urbana nas camadas oficiais, não há caverna nem sítio arqueológico a até 10 km, e não há alerta de mineração do DETER nem embargo do IBAMA ligado à mineração dentro dela.</p>';return}
  lst.sort((x,y)=>['ti','uc','quil','assent'].indexOf(x.a[0])-['ti','uc','quil','assent'].indexOf(y.a[0]));
  out.innerHTML='<ul class="envlist">'+lst.map(({a,pc})=>'<li class="t-'+a[0]+'"><b>'+safe(TIPO1[a[0]])+'</b><span>'+safe(a[1])+'</span><small>'+safe([a[3],a[2],a[4]].filter(Boolean).join(' · '))+(pc!=null?' · '+pc.toLocaleString('pt-BR')+'% da área do processo':'')+'</small></li>').join('')+
   (dt?'<li class="t-deter"><b>Alertas DETER de mineração</b><span>'+nf(dt[0])+' '+(dt[0]>1?'alertas':'alerta')+' · '+km(dt[1])+'</span><small>Último em '+brdate(dt[2])+' · INPE</small></li>':'')+extra+'</ul>'+
   '<p class="mut small">Cruzamento automático com camadas oficiais (base de '+brdate(resumo?.gerado||'')+'). Confirme com o órgão competente.</p>';
 }).catch(()=>{out.innerHTML='<p class="mut small">Checagem ambiental indisponível agora.</p>'});
 return el}

window.IntegraAmbiente={render,fichaBlock,toggleInpe,activeCount:()=>inpeOn.size,sob:loadSob,lic:loadLic,sobSync:()=>sob,licSync:()=>lic};
})();
