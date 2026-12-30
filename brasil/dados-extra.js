'use strict';
(function(){
const REMOTE='https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/indicadores/';
let source=REMOTE, im=null, cache=new Map(), tab='cfem', renderToken=0, selYear='', ambKind='amb_bruta', ambSub='', ambUnit='', ambYear='';
const cur=()=>document.getElementById('indUF').value;
const money=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:2}).format(c/100);
const compactMoney=c=>new Intl.NumberFormat('pt-BR',{notation:'compact',style:'currency',currency:'BRL',maximumFractionDigits:2}).format(c/100);
function status(t){setText('indStatus',t)}
async function manifestInd(){if(im)return im;for(let root of [REMOTE,'/brasil/indicadores/']){try{let r=await fetch(root+'manifest.json',{cache:'no-store'});if(!r.ok)throw Error('Dados indisponíveis');const m=await r.json();if(m.schema!==1||!m.fontes)throw Error('Formato inválido');source=root;im=m;return m}catch{}}throw Error('Primeira atualização ainda não disponível')}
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
const B=IntegraBR,pct=(a,b)=>b?((a-b)/b*100):null;
function bindUfMap(root){root.querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.onclick=()=>{$('indUF').value=p.dataset.uf===cur()?'':p.dataset.uf;render()})}
async function render(){const token=++renderToken;ensureUfs();status('Consultando fontes oficiais…');$('indicatorContent').innerHTML='<p class="mut">Carregando indicadores…</p>';try{if(tab==='pesq'){await window.IntegraPesquisa?.render($('indicatorContent'),cur(),status);return}if(tab==='trade'||tab==='jobs'){await renderEconomy(token);return}let m=await manifestInd();if(token!==renderToken)return;let uf=cur(),root=$('indicatorContent');
if(tab==='cfem'){let meta=m.fontes.cfem;if(!meta)throw Error('CFEM ainda não validada');let data=await file(meta.resumo);if(token!==renderToken)return;
 const annual=(uf?data.est.filter(x=>x[0]===uf).map(x=>[x[1],x[2]]):data.nac).slice().sort((a,b)=>String(a[0]).localeCompare(String(b[0])));const years=annual.map(x=>x[0]).reverse();if(!years.includes(selYear))selYear=years[0];
 const val=y=>annual.find(x=>x[0]===y)?.[1],total=val(selYear)??0,prev=val(String(+selYear-1)),nat=data.nac.find(x=>x[0]===selYear)?.[1];
 const byUf={};data.est.filter(x=>x[1]===selYear).forEach(x=>byUf[x[0]]=(byUf[x[0]]||0)+x[2]);const rankUf=Object.entries(byUf).map(([u,v])=>[ufname(u),v]).sort((a,b)=>b[1]-a[1]);
 const last5=annual.filter(x=>+x[0]<+selYear).slice(-5),avg5=last5.length?last5.reduce((s,x)=>s+x[1],0)/last5.length:null;
 // ano ainda sem todos os meses publicados: compara o mesmo período do ano anterior, em vez do ano cheio
 const MESES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'],ult=data.ultimo_mes_completo,parcial=!!(ult&&ult[0]===selYear&&ult[1]<12);
 let prevYtd=null;if(parcial){const mes=uf?(data.est_mes||[]).filter(x=>x[0]===uf).map(x=>x.slice(1)):(data.nac_mes||[]);const soma=a=>mes.filter(x=>x[0]===a&&x[1]<=ult[1]).reduce((t,x)=>t+x[2],0);prevYtd=soma(String(+selYear-1))||null}
 root.innerHTML='<label class="label" for="cfemYear">Ano</label><select class="input" id="cfemYear">'+options(years,selYear)+'</select>'+
  B.kpis([parcial?{main:true,label:'CFEM arrecadada · jan–'+MESES[ult[1]-1]+'/'+selYear,value:compactMoney(total),delta:prevYtd?pct(total,prevYtd):null,deltaLabel:'vs jan–'+MESES[ult[1]-1]+'/'+(+selYear-1)}:{main:true,label:'CFEM arrecadada · '+selYear,value:compactMoney(total),delta:prev?pct(total,prev):null,deltaLabel:'vs '+(+selYear-1)},
   uf?{label:'Participação no Brasil',value:nat?(total/nat*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—',note:'do total nacional em '+selYear}:{label:'Maior arrecadador',value:rankUf[0]?.[0]||'—',note:rankUf[0]?compactMoney(rankUf[0][1])+' em '+selYear:''},
   parcial?{label:'Dados publicados até',value:MESES[ult[1]-1]+'/'+ult[0],note:'A ANM publica a CFEM com atraso; os meses seguintes ainda estão quase vazios na base aberta.'}:{label:'Média dos 5 anos anteriores',value:avg5?compactMoney(avg5):'—',delta:avg5?pct(total,avg5):null,deltaLabel:'vs média'},
   {label:'Acumulado desde '+(annual[0]?.[0]||''),value:compactMoney(annual.reduce((s,x)=>s+x[1],0)),note:annual.length+' anos com arrecadação'}])+
  B.card('Arrecadação anual'+(uf?' · '+ufname(uf):' · Brasil'),B.columnChart(annual,{fmt:money,fmtAxis:compactMoney,highlight:selYear}),{wide:true,note:'Valores nominais em reais, sem correção pela inflação.'+(ult&&ult[1]<12?' A base aberta da ANM tem dados completos só até '+['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][ult[1]-1]+'/'+ult[0]+'; a barra de '+ult[0]+' está incompleta.':' O ano corrente pode estar incompleto.')+' Arrecadação não equivale à distribuição aos municípios.'})+
  B.card('Mapa da arrecadação por UF · '+selYear,B.ufMap(states,byUf,{fmt:compactMoney,selected:uf}))+
  '<div id="cfemRank"></div><div id="cfemDep"></div>';window.IntegraPesquisa?.dependencia($('cfemDep'),uf);
 $('cfemYear').onchange=()=>{selYear=$('cfemYear').value;render()};bindUfMap(root);status('CFEM · ANM · '+brdate(meta.base)+(source!==REMOTE?' · cópia local':''));
 if(!uf)$('cfemRank').innerHTML=B.card('Ranking das UFs · '+selYear,B.barList(rankUf,{fmt:compactMoney,max:12}),{note:'Clique num estado do mapa para ver substâncias e municípios.'});
 else{let detail=await file(meta.estados[uf]);if(token!==renderToken)return;const subs=rank(detail.sub.filter(x=>x[0]===selYear),x=>nice(x[1]),x=>x[2]),muns=rank(detail.mun.filter(x=>x[0]===selYear),x=>{const n=String(x[2]||x[1]);return n===n.toUpperCase()?n.toLocaleLowerCase('pt-BR').replace(/(^|\s|-)(\p{L})/gu,(m,a,b)=>a+(/^(de|da|do|das|dos|e)$/.test(b)?b:b.toLocaleUpperCase('pt-BR'))).replace(/ (De|Da|Do|Das|Dos|E) /g,s=>s.toLowerCase()):n},x=>x[3]);
  $('cfemRank').innerHTML=B.card('Substâncias · '+selYear,B.donut(subs,{fmt:compactMoney,center:compactMoney(total)}))+B.card('Municípios que mais arrecadam · '+selYear,B.barList(muns,{fmt:compactMoney,max:10}),{wide:true})}
}else{
 const available=[['amb_bruta','Produção bruta (ROM)'],['amb_beneficiada','Produção beneficiada'],['amb_agua','Água mineral comercializada']].filter(([k])=>m.fontes[k]);if(!available.length)throw Error('AMB ainda não validado');if(!available.some(x=>x[0]===ambKind))ambKind=available[0][0];let meta=m.fontes[ambKind];let d=await file(meta);if(token!==renderToken)return;
 let all=d.dados,substances=[...new Set(all.filter(x=>!uf||x[0]===uf).map(x=>x[2]))].sort((a,b)=>a.localeCompare(b,'pt-BR'));if(!substances.includes(ambSub))ambSub=substances.includes('OURO')?'OURO':substances[0]||'';
 const sub=all.filter(x=>x[2]===ambSub);let units=[...new Set(sub.filter(x=>!uf||x[0]===uf).map(x=>x[3]))].sort();if(!units.includes(ambUnit))ambUnit=units[0]||'';const su=sub.filter(x=>x[3]===ambUnit),rows=su.filter(x=>!uf||x[0]===uf);
 let years=[...new Set(rows.map(x=>String(x[1])))].sort().reverse();if(!years.includes(ambYear))ambYear=years[0]||'';
 const series=rank(rows,x=>String(x[1]),x=>x[4]).sort((a,b)=>a[0].localeCompare(b[0])),fmt=x=>nf(Math.round(x))+' '+ambUnit,fmtC=x=>new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(x);
 const yv=y=>series.find(x=>x[0]===y)?.[1],n=yv(ambYear),prev=yv(String(+ambYear-1));
 const byUf={};su.filter(x=>String(x[1])===ambYear).forEach(x=>byUf[x[0]]=(byUf[x[0]]||0)+x[4]);const natT=Object.values(byUf).reduce((a,b)=>a+b,0),rankUf=Object.entries(byUf).map(([u,v])=>[ufname(u),v]).sort((a,b)=>b[1]-a[1]);
 root.innerHTML='<label class="label" for="ambKind">Produção</label><select class="input" id="ambKind">'+available.map(([k,n])=>'<option value="'+k+'" '+(k===ambKind?'selected':'')+'>'+safe(n)+'</option>').join('')+'</select><label class="label" for="ambSub">Substância mineral</label><select class="input" id="ambSub">'+substances.map(v=>'<option value="'+safe(v)+'"'+(v===ambSub?' selected':'')+'>'+safe(nice(v))+'</option>').join('')+'</select><label class="label" for="ambUnit">Unidade</label><select class="input" id="ambUnit">'+options(units,ambUnit)+'</select><label class="label" for="ambYear">Ano-base</label><select class="input" id="ambYear">'+options(years,ambYear)+'</select>'+
  B.kpis([{main:true,label:nice(ambSub)+' · '+ambYear,value:n==null?'Não informado':fmtC(n)+' '+ambUnit,delta:prev?pct(n,prev):null,deltaLabel:'vs '+(+ambYear-1)},
   uf?{label:'Participação no Brasil',value:natT&&n!=null?(n/natT*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—',note:'da produção declarada em '+ambYear}:{label:'Maior produtor',value:rankUf[0]?.[0]||'—',note:rankUf[0]?fmtC(rankUf[0][1])+' '+ambUnit:''},
   {label:'Estados produtores',value:String(rankUf.length),note:'com produção declarada em '+ambYear}])+
  B.card('Evolução da produção'+(uf?' · '+ufname(uf):' · Brasil'),B.lineChart(series,{fmt,fmtAxis:fmtC,highlight:ambYear}),{wide:true,note:'Dados declaratórios agregados do RAL, publicados pela ANM no AMB. Unidades diferentes não são somadas. Valor ausente não significa zero.'})+
  B.card('Mapa da produção por UF · '+ambYear,B.ufMap(states,byUf,{fmt,selected:uf}))+B.card('Ranking das UFs · '+ambYear,B.barList(rankUf,{fmt:x=>fmtC(x)+' '+ambUnit,max:12}));
 for(const [id,set] of [['ambKind',v=>{ambKind=v;ambSub='';ambUnit='';ambYear=''}],['ambSub',v=>{ambSub=v;ambUnit='';ambYear=''}],['ambUnit',v=>{ambUnit=v;ambYear=''}],['ambYear',v=>ambYear=v]])$(id).onchange=()=>{set($(id).value);render()};bindUfMap(root);status('AMB/RAL · ANM · '+(meta.base?brdate(meta.base):'data de referência não informada')+(source!==REMOTE?' · cópia local':''));
}
if(token!==renderToken)return;setText('indMessage',m.falhas?.length?'Uma ou mais fontes não atualizaram na última execução. A versão válida anterior é preservada.':'');
}catch(e){if(token!==renderToken)return;status('Base em validação');$('indicatorContent').innerHTML='<p class="notice">'+safe(e.message)+'. Os indicadores não serão apresentados como zero.</p>'}finally{if(token===renderToken)dashboardLayout()}}
$('indUF').onchange=render;for(const [id,k] of [['tabCFEM','cfem'],['tabAMB','amb'],['tabTrade','trade'],['tabJobs','jobs'],['tabPesq','pesq']])$(id).onclick=()=>{tab=k;for(const [bid,bk] of [['tabCFEM','cfem'],['tabAMB','amb'],['tabTrade','trade'],['tabJobs','jobs'],['tabPesq','pesq']])$(bid).classList.toggle('primary',k===bk);render()};
/* ===== Camadas temáticas (serviços ArcGIS oficiais) =====
   [chave, título, serviço, id da camada, cor, é restrição?, campo do nome da unidade, fonte] */
/* O que é cada camada, como ler e unidades (mostrado no topo da legenda) */
const AMOSTRA='Use <b>Identificar</b> e clique num ponto para ver projeto, data, descrição da amostra e rocha/solo de origem. Os teores químicos completos estão no <a href="https://geosgb.sgb.gov.br" target="_blank" rel="noopener">GeoSGB</a>.';
const AMOSTRA_I={en:"Use <b>Identify</b> and click a point to see project, date, sample description and source rock/soil. Full chemical results are in <a href=\"https://geosgb.sgb.gov.br\" target=\"_blank\" rel=\"noopener\">GeoSGB</a>.",es:"Use <b>Identificar</b> y haga clic en un punto para ver proyecto, fecha, descripción de la muestra y roca/suelo de origen. Los resultados químicos completos están en <a href=\"https://geosgb.sgb.gov.br\" target=\"_blank\" rel=\"noopener\">GeoSGB</a>."};
const SOBRE={
 gqrocha:{i:{en:"Each square is a <b>rock sample collection point</b> chemically analysed by SGB (not a rock type or grade). Use it to find where analyses already exist. __AM__",es:"Cada cuadrado es un <b>punto de muestreo de roca</b> analizado químicamente por el SGB (no es tipo de roca ni ley). Sirve para saber dónde ya hay análisis. __AM__"},t:'Cada quadrado é um <b>ponto de coleta de amostra de rocha</b> analisada quimicamente pelo SGB (não é tipo de rocha nem teor). Serve para achar onde já há análise e comparar com alvos. '+AMOSTRA},
 gqsolo:{i:{en:"Points of <b>soil samples</b> analysed by SGB. Soil anomalies usually sit close to the source. __AM__",es:"Puntos de <b>muestras de suelo</b> analizadas por el SGB. Las anomalías en suelo suelen estar cerca de la fuente. __AM__"},t:'Pontos de <b>amostras de solo</b> analisadas pelo SGB. Anomalias em solo costumam ficar perto da fonte. '+AMOSTRA},
 gqsed:{i:{en:"Points of <b>stream sediment</b> samples (fine sand from riverbeds). Each sample represents the upstream basin: an anomalous value points to a source upstream. __AM__",es:"Puntos de <b>sedimento de corriente</b> (arena fina del lecho de los ríos). Cada muestra representa la cuenca aguas arriba. __AM__"},t:'Pontos de <b>sedimento de corrente</b> (areia fina do leito dos rios). Cada amostra representa a bacia a montante: um valor anômalo indica fonte rio acima. '+AMOSTRA},
 gqbat:{i:{en:"Points of <b>panned concentrate</b>: heavy minerals (gold, cassiterite, zircon, monazite…) separated in the pan from river sediment. __AM__",es:"Puntos de <b>concentrado de batea</b>: minerales pesados (oro, casiterita, circón, monacita…) separados en la batea. __AM__"},t:'Pontos de <b>concentrado de bateia</b>: minerais pesados (ouro, cassiterita, zircão, monazita…) separados na bateia a partir do sedimento do rio. '+AMOSTRA},
 gama:{i:{en:"Ternary image of <b>airborne gamma-ray spectrometry</b>: <b>red = potassium (K)</b>, <b>green = thorium (eTh)</b>, <b>blue = uranium (eU)</b>. White = all three high; black = all three low. Helps separate rock types and spot hydrothermal alteration (high potassium).",es:"Imagen ternaria de la <b>gamaespectrometría aérea</b>: <b>rojo = potasio (K)</b>, <b>verde = torio (eTh)</b>, <b>azul = uranio (eU)</b>. Blanco = los tres altos; negro = los tres bajos. Ayuda a separar rocas y ver alteración hidrotermal."},t:'Imagem ternária da <b>gamaespectrometria aérea</b>: cada cor mistura três elementos radioativos naturais das rochas e solos. <b>Vermelho = potássio (K)</b>, <b>verde = tório (eTh)</b>, <b>azul = urânio (eU)</b>. Branco = os três altos; preto = os três baixos. Ajuda a separar tipos de rocha e a ver alteração hidrotermal (potássio alto).',tern:true,so:true},
 mag:{i:{en:"<b>Analytic signal amplitude</b> of the magnetic field (SGB airborne surveys), in nT/m. Cold colours (blue) = low; warm colours (red, pink) = high, at the edges of magnetic bodies such as iron formations and mafic/ultramafic rocks. Relative scale: compare colours within one region.",es:"<b>Amplitud de la señal analítica</b> del campo magnético (levantamientos aéreos del SGB), en nT/m. Colores fríos (azul) = bajo; cálidos (rojo, rosa) = alto, en bordes de cuerpos magnéticos. Escala relativa."},t:'<b>Amplitude do sinal analítico</b> do campo magnético (aerolevantamentos do SGB), em nT/m. Cores frias (azul) = sinal baixo; cores quentes (vermelho, rosa) = sinal alto, na borda de corpos magnéticos como formações ferríferas, rochas máficas e ultramáficas. A escala é relativa: compare cores na mesma região.',ramp:['#1a237e','#1e88e5','#26c6da','#66bb6a','#ffee58','#ff7043','#e53935','#f06292'],lo:'baixo',hi:'alto (nT/m)',so:true},
 grav:{i:{en:"Shows the <b>coverage of gravity data</b> in Brazil: average spacing between gravity stations (not rock density). Smaller spacing = more detailed gravity map.",es:"Muestra la <b>cobertura de datos gravimétricos</b>: distancia media entre estaciones (no es densidad de la roca). Menor distancia = mapa más detallado."},t:'Mostra a <b>cobertura de dados gravimétricos</b> do Brasil: a distância média entre as estações onde a gravidade foi medida (não é densidade da rocha). Quanto menor a distância, mais detalhado o mapa gravimétrico daquela região.'},
 anom:{t:'Folhas com cartas de anomalias magnéticas e gamaespectrométricas interpretadas pelo SGB. Clique com <b>Identificar</b> para ver o nome da carta.'},
 aero:{t:'Contorno das áreas cobertas por aerolevantamentos geofísicos (magnetometria e gamaespectrometria). Indica onde há dado aéreo de alta resolução.'},
 furos:{t:'Furos de sondagem cadastrados pelo SGB, com projeto e profundidade (use Identificar).'},
 geocron:{t:'Amostras com idade de rocha medida em laboratório (U-Pb, Sm-Nd, Ar-Ar etc.). Idades em milhões de anos (Ma).'},
 ocor:{t:'Ocorrências, depósitos e minas conhecidas no cadastro do SGB, com substância e situação.'},
 lito:{t:'Unidades geológicas da Carta Geológica do Brasil ao Milionésimo (2004). Clique nas classes para filtrar e ver a descrição.'},
 lito250:{t:'Unidades geológicas em escala 1:250.000, mais detalhada; não cobre todo o país.'},
 litouf:{t:'Mapa geológico oficial de cada estado, na escala publicada pelo SGB.'},
 estrut:{t:'Falhas, zonas de cisalhamento, lineamentos e dobras da Carta Geológica de 2004.'},
 geodiv:{t:'Geodiversidade: unidades do meio físico com indicação de potencial e limitação de uso (obras, agricultura, mineração, turismo).'},
 hidrogeo:{t:'Domínios hidrogeológicos: tipo de aquífero (poroso, fraturado, cárstico) e potencial de água subterrânea.'},
 risco:{t:'Setores de risco geológico alto e muito alto (deslizamento, inundação, erosão) mapeados pelo SGB nos municípios.'},
 provaur:{t:'Províncias auríferas do Brasil: grandes regiões com concentração de depósitos de ouro.'},
 distaur:{t:'Distritos auríferos: áreas menores, dentro das províncias, com garimpos e minas de ouro conhecidos.'},
 solos:{t:'Classes de solo do IBGE (1:250.000). A sigla indica a ordem (ex.: LV = Latossolo Vermelho, PV = Argissolo Vermelho).'},
 geo:{t:'Geologia do SGB distribuída pela ANM. Clique nas unidades para filtrar o mapa e ler a litologia.'},
 mancha:{t:'Área que pode ser alagada se a barragem se romper (estudo do empreendedor, cadastrado no SIGBM).'},
 front:{t:'Faixa de 150 km ao longo da fronteira terrestre: pesquisa e lavra dependem de assentimento prévio do Conselho de Defesa Nacional.'},
 rodest:{i:{en:"State highways (codes like GO-060, MG-050) from the network states report to DNIT. Select a state to see only its roads. Local unpaved roads are not all included.",es:"Carreteras estatales (siglas como GO-060, MG-050) de la red que los estados informan al DNIT. Seleccione un estado para ver solo las suyas."},t:'Rodovias estaduais (siglas como GO-060, MG-050) da malha que os estados informam ao DNIT para a base da CIDE. Selecione um estado para ver só as dele. A base nacional não traz todas as estradas vicinais.'},
 rod:{t:'Rodovias federais (BR) do Sistema Nacional de Viação.'},
 cnen:{t:'Áreas de interesse para energia nuclear (urânio e tório), com regras próprias da CNEN.'}
};
function sobreCamada(key,body){
 const x=SOBRE[key];if(!x)return;const lg=window.IG_LANG,txt=(x.i&&x.i[lg])?x.i[lg].replace('__AM__',AMOSTRA_I[lg]||''):x.t;
 const d=document.createElement('div');d.className='lsec-sobre';d.setAttribute('data-noi18n','');d.innerHTML='<p>'+txt+'</p>';
 if(x.ramp)d.insertAdjacentHTML('beforeend','<div class="lsec-ramp" style="background:linear-gradient(90deg,'+x.ramp.join(',')+')"></div><div class="lsec-ramplab"><span>'+x.lo+'</span><span>'+x.hi+'</span></div>');
 if(x.tern){const c=document.createElement('canvas');c.width=132;c.height=116;c.className='lsec-tern';const g=c.getContext('2d'),im=g.createImageData(132,116);
  const A=[66,4],Bv=[4,112],C=[128,112],den=(Bv[1]-C[1])*(A[0]-C[0])+(C[0]-Bv[0])*(A[1]-C[1]);
  for(let y=0;y<116;y++)for(let x0=0;x0<132;x0++){const a=((Bv[1]-C[1])*(x0-C[0])+(C[0]-Bv[0])*(y-C[1]))/den,b=((C[1]-A[1])*(x0-C[0])+(A[0]-C[0])*(y-C[1]))/den,cc=1-a-b;if(a<0||b<0||cc<0)continue;const m=Math.max(a,b,cc),i=(y*132+x0)*4;im.data[i]=255*a/m;im.data[i+1]=255*b/m;im.data[i+2]=255*cc/m;im.data[i+3]=255}
  g.putImageData(im,0,0);const w=document.createElement('div');w.className='lsec-ternw';w.append(c);w.insertAdjacentHTML('beforeend','<div class="lsec-ternlab"><span style="color:#c62828">▲ K</span><span style="color:#2e7d32">◣ eTh</span><span style="color:#1565c0">◢ eU</span></div>');d.append(w)}
 body.append(d);
}
const SERVER='https://geo.anm.gov.br/arcgis/rest/services/SIGMINE/';
/* [chave, título, serviço, id da camada, cor, é restrição?, campo do nome da unidade, fonte, opções]
   serviço: nome dentro de SIGMINE/, caminho "Pasta/Serviço" na raiz da ANM, ou URL completa.
   opções.g = grupo no painel; opções.vector = pontos desenhados no navegador, coloridos pelo campo opções.cls. */
const configs=[
 ['barr','Barragens de mineração','Producao/Barragens_Dashboard_Publico',0,'#d7191c',false,'NMBarragem','ANM · SIGBM',{g:'Mineração (ANM)',vector:true,cls:'DSCategoriaRisco',clsLabel:'Categoria de risco',r:6,un:['barragem','barragens']}],
 ['mancha','Manchas de inundação (barragens)','Producao/Manchas_Inundação_das_Barragens',1,'#4f7fd1',false,'Barragem','ANM · SIGBM',{}],
 ['mina','Minas declaradas (RAL)','Producao/Empreendimentos',0,'#8c4a1e',false,'Nmempreend','ANM · RAL 2025',{vector:true,ufWhere:'NMUFMina',cls:'Substancia',clsLabel:'Substância',split:true,r:5,grp:'Idempreend',un:['mina','minas'],sub:'áreas de lavra declaradas',prod:'ProducaoMi'}],
 ['usina','Usinas de beneficiamento','Producao/Empreendimentos',1,'#6a5acd',false,'Nmempreend','ANM · RAL 2025',{vector:true,ufWhere:'NMUFUsina',cls:null,r:5,grp:'Idempreend',un:['usina','usinas'],sub:'polígonos'}],
 ['pilha','Pilhas de estéril e rejeito','Producao/Empreendimentos',2,'#9b8f7a',false,'NMNomePilh','ANM · RAL 2025',{vector:true,ufWhere:'NMUFPilha',cls:'NMSituacao',clsLabel:'Situação',r:5,un:['pilha','pilhas']}],
 ['copro','Coprodutos: pilhas por substância da mina','Producao/Empreendimentos',2,'#7a6a4f',false,'NMNomePilh','ANM · RAL 2025',{vector:true,ufWhere:'NMUFPilha',cls:'Substancia',clsLabel:'Substância da mina',split:true,r:5,un:['pilha','pilhas'],sub:'pilhas de estéril e rejeito declaradas; material já lavrado que pode virar brita, areia artificial ou pó de rocha'}],
 ['arrend','Arrendamentos','dados_anm',2,'#c2185b',false,'DSProcesso','ANM',{}],
 ['critmina','Minerais críticos · minas','PEM_Minas_MinCriticos2025_v1',0,'#7b1fa2',false,'Nome_Mina','ANM · Plano de Mineração 2025',{vector:true,cls:'Substancia',clsLabel:'Substância',uf:'UF',r:6}],
 ['critocorr','Minerais críticos · ocorrências','PEM_Ocorremincriticos1',0,'#ab47bc',false,'MUNICIPIO','SGB/ANM',{vector:true,cls:'SUBSTANCIA',clsLabel:'Substância',uf:'UF',split:true,r:4}],
 ['explora','Investimento em pesquisa mineral','PEM_Explora2025',0,'#00897b',false,'Município','ANM · Plano de Mineração 2025',{vector:true,cls:'Substância',clsLabel:'Substância',uf:'UF',r:5}],
 ['geo','Geologia','geociencias',2,'#a9874f',false,null,'SGB/CPRM via ANM',{g:'Geologia e solos'}],
 ['solos','Pedologia','https://geoportal.sgb.gov.br/server/rest/services/pronasolos/IBGE_solos_250k/MapServer',0,'#af7950',false,null,'IBGE/SGB · PronaSolos',{}],
 ['ocor','Ocorrências e recursos minerais','https://geoportal.sgb.gov.br/server/rest/services/geologia/ocorrencias/MapServer',0,'#c2185b',false,'TOPONIMIA','SGB · GeoSGB',{g:'Geociências (SGB)',noQuery:true,pontos:'ocor'}],
 ['lito','Geologia do Brasil 1:1.000.000','https://geoportal.sgb.gov.br/server/rest/services/geologia/litoestratigrafia_1000000/MapServer',0,'#b08d57',false,null,'SGB · Litoestratigrafia 1:1.000.000',{noQuery:true}],
 ['lito250','Geologia 1:250.000','https://geoportal.sgb.gov.br/server/rest/services/geologia/litoestratigrafia_250000/MapServer',0,'#a1887f',false,null,'SGB · Litoestratigrafia 1:250.000',{noQuery:true}],
 ['litouf','Mapa geológico do estado','https://geoportal.sgb.gov.br/server/rest/services/geologia/litoestratigrafia_estados/MapServer',4,'#8d6e63',false,null,'SGB · mapas geológicos estaduais',{noQuery:true}],
 ['estrut','Estruturas geológicas (falhas e lineamentos)','https://geoportal.sgb.gov.br/server/rest/services/geologia/Estruturas_GIS_Brasil_2004/MapServer',0,'#4e342e',false,null,'SGB · Litoestratigrafia 1:1.000.000',{noQuery:true}],
 ['provaur','Províncias auríferas','https://geoportal.sgb.gov.br/server/rest/services/Províncias_e_Distritos_Auríferos_do_Brasil/MapServer',0,'#f9a825',false,'PROV_AURIF','SGB',{noQuery:true}],
 ['distaur','Distritos auríferos','https://geoportal.sgb.gov.br/server/rest/services/Províncias_e_Distritos_Auríferos_do_Brasil/MapServer',1,'#ffca28',false,null,'SGB',{noQuery:true}],
 ['provest','Províncias estruturais','https://geoportal.sgb.gov.br/server/rest/services/Mapa_de_Províncias_Estruturais/MapServer',0,'#90a4ae',false,'PROVINCIA','SGB',{noQuery:true}],
 ['bacsed','Bacias sedimentares','https://geoportal.sgb.gov.br/server/rest/services/geologia/bacias_sedimentares/MapServer',0,'#bcaaa4',false,'nome_bacia','SGB',{noQuery:true}],
 ['aero','Aerolevantamentos geofísicos','https://geoportal.sgb.gov.br/server/rest/services/geofisica/aerogeofisica/MapServer',0,'#5c6bc0',false,'TITULO','SGB',{noQuery:true}],
 ['furos','Furos de sondagem','https://geoportal.sgb.gov.br/server/rest/services/geologia/furos_sondagem/MapServer',0,'#37474f',false,'PROJETO','SGB',{noQuery:true,pontos:'furos'}],
 ['geocron','Datações geocronológicas','https://geoportal.sgb.gov.br/server/rest/services/geologia/geocronologia/MapServer',0,'#8d6e63',false,'TOPONIMIA','SGB',{noQuery:true,pontos:'geocron'}],
 ['geodiv','Geodiversidade 1:1.000.000','https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/geodiversidade_1000000/MapServer',0,'#7cb342',false,null,'SGB',{noQuery:true}],
 ['hidrogeo','Domínios hidrogeológicos','https://geoportal.sgb.gov.br/server/rest/services/hidrologia/Dominios_hidrogeologicos_Brasil/MapServer',0,'#4fc3f7',false,null,'SGB',{noQuery:true}],
 ['hidromin','Fontes hidrominerais','https://geoportal.sgb.gov.br/server/rest/services/hidrologia/fontes_hidrominerais/MapServer',0,'#0288d1',false,'cidade','SGB',{noQuery:true,pontos:'hidromin'}],
 ['geossit','Geossítios','https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/geossit/MapServer',0,'#43a047',false,'nome','SGB · Geossit',{noQuery:true}],
 ['risco','Setores de risco geológico','https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/risco/MapServer',0,'#e53935',false,'municipio','SGB',{noQuery:true}],
 ['gqsed','Geoquímica · sedimento de corrente','https://geoportal.sgb.gov.br/server/rest/services/geoquimica/geoquimica_integrada/MapServer',2,'#26a69a',false,null,'SGB · Geoquímica integrada',{g:'Geoquímica e geofísica (SGB)',noQuery:true}],
 ['gqbat','Geoquímica · concentrado de bateia','https://geoportal.sgb.gov.br/server/rest/services/geoquimica/geoquimica_integrada/MapServer',1,'#ef6c00',false,null,'SGB · Geoquímica integrada',{noQuery:true}],
 ['gqsolo','Geoquímica · solo','https://geoportal.sgb.gov.br/server/rest/services/geoquimica/geoquimica_integrada/MapServer',5,'#8d6e63',false,null,'SGB · Geoquímica integrada',{noQuery:true}],
 ['gqrocha','Geoquímica · rocha','https://geoportal.sgb.gov.br/server/rest/services/geoquimica/geoquimica_integrada/MapServer',4,'#546e7a',false,null,'SGB · Geoquímica integrada',{noQuery:true}],
 ['anom','Cartas de anomalia aerogeofísica','https://geoportal.sgb.gov.br/server/rest/services/geofisica/cartas_anomalia/MapServer',0,'#d81b60',false,null,'SGB · Cartas de anomalia',{noQuery:true}],
 ['gama','Gamaespectrometria (ternário K-Th-U)','https://geoportal.sgb.gov.br/server/rest/services/Mapas_Tern_Mag_MIL1/MapServer',0,'#ab47bc',false,null,'SGB · Aerogeofísica',{noQuery:true}],
 ['mag','Magnetometria (amplitude do sinal analítico)','https://geoportal.sgb.gov.br/server/rest/services/Mapas_Tern_Mag_MIL1/MapServer',1,'#3949ab',false,null,'SGB · Aerogeofísica',{noQuery:true}],
 ['grav','Gravimetria · cobertura de estações','https://geoportal.sgb.gov.br/server/rest/services/Grav_Brasil_Public_MIL1/MapServer',2,'#00838f',false,null,'SGB · Gravimetria',{noQuery:true}],
 ['uc','Unidades de conservação','protecao_conservacao_natureza',0,'#33864a',true,'NMUnidadeConservacao','ICMBio/MMA via ANM',{g:'Áreas protegidas e restrições'}],
 ['ti','Terras indígenas','sociedade_cultura',2,'#7951a0',true,'NMTerraIndigena','FUNAI via ANM',{}],
 ['quil','Territórios quilombolas','sociedade_cultura',3,'#a65d93',true,'NMTerritorioQuilombola','INCRA via ANM',{}],
 ['assent','Assentamentos rurais','planejamento_cadastro',0,'#c0a060',true,'NMAssentamento','INCRA via ANM',{}],
 ['bloq','Áreas de bloqueio','dados_anm',3,'#b04636',true,'NMBloqueio','ANM',{}],
 ['gar','Reservas garimpeiras','dados_anm',4,'#d5a43f',true,'NMReservaGarimpeira','ANM',{}],
 ['fonte','Proteção de fonte','dados_anm',1,'#4b8fb7',true,'DSProcesso','ANM',{}],
 ['mil','Áreas militares','informacao_militar',0,'#5d6b2f',true,'NMAreaMilitar','Ministério da Defesa via ANM',{}],
 ['cnen','Áreas de interesse nuclear','geociencias',1,'#e65100',true,'NMCNEN','CNEN via ANM',{}],
 ['front','Faixa de fronteira','estrutura_territorial',3,'#9e9e9e',false,'NMMunicipio','IBGE via ANM',{}],
 ['cav','Cavernas','geociencias',0,'#6d4c41',true,'NMCaverna','ICMBio/CECAV via ANM',{g:'Patrimônio natural e cultural'}],
 ['arq','Sítios arqueológicos','sociedade_cultura',1,'#d84315',true,'NMSitioArqueologico','IPHAN via ANM',{}],
 ['paleo','Sítios paleontológicos','geociencias',3,'#795548',true,'NMSitioPaleontologico','ANM',{}],
 ['hidro','Hidrografia','aguas_interiores',0,'#428ec5',false,'NMHidrografia','IBGE via ANM',{g:'Território e meio físico'}],
 ['urb','Áreas urbanas','sociedade_cultura',0,'#757575',false,'NMAreaUrbana','IBGE via ANM',{}],
 ['mun','Limites municipais','estrutura_territorial',2,'#455a64',false,'NMMunicipio','IBGE via ANM',{}],
 ['amaz','Amazônia Legal','estrutura_territorial',0,'#2e7d32',false,null,'IBGE via ANM',{}],
 ['rod','Rodovias federais','transportes',1,'#bc8133',false,'NMRodovia','DNIT via ANM',{g:'Logística'}],
 ['rodest','Rodovias estaduais','https://servicos.dnit.gov.br/dnitgeo/geoserver/vgeo/ows',0,'#e07b39',false,null,'DNIT · malha estadual (base CIDE)',{copia:'rodovias',wms:'vgeo:vw_cide_rod_2021',cql:uf=>"Jurisdicao='Estadual'"+(uf?" AND Unidade_Federacao='"+uf+"'":'')}],
 ['fer','Ferrovias','transportes',2,'#746558',false,'NMFerrovia','ANTT via ANM',{}],
 ['port','Portos','transportes',0,'#366d9d',false,'NMPorto','ANTAQ via ANM',{}],
 ['lt','Linhas de transmissão','concessoes_comunicacao',2,'#f57c00',false,'NMLinhaTransmissao','ANEEL/EPE via ANM',{g:'Energia e dutos'}],
 ['uhe','Hidrelétricas','concessoes_comunicacao',1,'#0277bd',false,'NMEmpreendimento','ANEEL via ANM',{}],
 ['eol','Parques eólicos','concessoes_comunicacao',4,'#00acc1',false,'NMParqueEolico','ANEEL via ANM',{}],
 ['gas','Gasodutos','concessoes_comunicacao',0,'#fbc02d',false,'NMGasoduto','ANP via ANM',{}],
 ['oleo','Oleodutos','concessoes_comunicacao',3,'#5d4037',false,'NMOleoduto','ANP via ANM',{}]];
const ANM_ROOT='https://geo.anm.gov.br/arcgis/rest/services/';
const urlFor=c=>c[2].startsWith('https://')?c[2]:(c[2].includes('/')||/^PEM_/.test(c[2])?ANM_ROOT:SERVER)+c[2]+'/MapServer';
const isVector=c=>!!c[8]?.vector;
map.createPane('tematicas');map.getPane('tematicas').style.zIndex=350;map.getPane('tematicas').style.pointerEvents='none';
const EsriOverlay=L.TileLayer.extend({getTileUrl:function(coords){
 const ts=this.options.tileSize||256,bb=window.IntegraRaster.bbox(map,coords,ts).join(','),params=new URLSearchParams({bbox:bb,bboxSR:'3857',imageSR:'3857',size:ts+','+ts,format:'png32',transparent:'true',layers:'show:'+this.options.layerId,f:'image'});
 if(this.options.where)params.set('layerDefs',JSON.stringify({[this.options.layerId]:this.options.where}));
 return this._url+'/export?'+params;
}});
const active={}, themeCache=new Map(), themeUI=new Map(), metaByKey=new Map();let identifying=false,identifySeq=0,identifyPopup=null;
const highlight=L.layerGroup().addTo(map);let themeLegendSeen=false;
function updateLayerCount(){const n=Object.keys(active).length+($('carCheck')?.checked?1:0)+(window.IntegraAmbiente?.activeCount?.()||0);$('layerCount').textContent=n;$('layerCount').hidden=!n}
function closeLayers(){const was=!$('layerPanel').hidden;$('layerPanel').hidden=true;$('layerToggle').setAttribute('aria-pressed','false');if(was&&$('layerPanel').contains(document.activeElement))$('layerToggle').focus()}
function stopIdentify(){identifying=false;identifySeq++;$('identifyToggle').setAttribute('aria-pressed','false');if(!measuring)map.getContainer().style.cursor='';if(identifyPopup){map.closePopup(identifyPopup);identifyPopup=null}}
function startIdentify(){if(!configs.some(c=>active[c[0]]&&!isVector(c)))return;if(measuring)$('measureToggle').click();closeLayers();identifying=true;$('identifyToggle').setAttribute('aria-pressed','true');map.getContainer().style.cursor='crosshair';setText('layerMessage','Clique no mapa para identificar a unidade.')}
$('identifyToggle').onclick=()=>identifying?stopIdentify():startIdentify();
$('layerToggle').onclick=()=>{const opening=$('layerPanel').hidden;if(opening&&measuring)$('measureToggle').click();if(opening)stopIdentify();$('layerPanel').hidden=!opening;$('layerToggle').setAttribute('aria-pressed',String(opening));if(opening)setTimeout(()=>$('layerPanel').querySelector('.basemap[aria-checked=true]')?.focus(),50)};
$('layerClose').onclick=closeLayers;
function desligarTodas(){const P=$('layerPanel');let n=0;P.querySelectorAll('input[type=checkbox]:checked').forEach(i=>{if(['layerTotals','layerProcesses','catIdent'].includes(i.id))return;i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}));n++});
 document.querySelectorAll('#catAtivos [data-x]').forEach(b=>{b.click();n++});setText('layerMessage',n?'Camadas desligadas. As poligonais dos processos continuam como estavam.':'Nenhuma camada ligada.')}
window.IntegraDesligarTodas=desligarTodas;
$('layerLimpar').onclick=desligarTodas;
$('layerRecolher').onclick=()=>{$('layerPanel').querySelectorAll('.layerset:not(.closed)').forEach(g=>g.querySelector('.layergroup')?.click());$('layerPanel').querySelectorAll('details[open]').forEach(d=>d.open=false)};
async function arcJSON(url,params={}){
 const u=new URL(url);for(const [k,v] of Object.entries({f:'json',...params}))u.searchParams.set(k,v);
 const r=await IntegraBR.fetchRetry(u,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Serviço indisponível');
 const data=await r.json();if(data.error)throw Error(/token/i.test(data.error.message||'')?'A ANM fechou este serviço ao público (passou a pedir senha). A camada volta quando a ANM reabrir':(data.error.message||'Consulta recusada'));return data;
}
function legendData(c){
 const key=c[0];if(themeCache.has(key))return themeCache.get(key);
 const promise=Promise.all([arcJSON(urlFor(c)+'/legend'),arcJSON(urlFor(c)+'/'+c[3]).catch(()=>null)]).then(([l,m])=>{
 const entry=l.layers?.find(x=>Number(x.layerId)===c[3]);if(!entry?.legend?.length)throw Error('Sem legenda publicada');if(m)metaByKey.set(key,m);return {entries:entry.legend,meta:m};
 }).catch(e=>{themeCache.delete(key);throw e});themeCache.set(key,promise);return promise;
}
function sqlValue(v,field){
 if(v===null)return 'NULL';
 if(/Integer|Double|Single|OID|SmallInteger/.test(field.type)){if(!/^-?\d+(?:\.\d+)?$/.test(String(v)))return null;return String(v)}
 if(!/String|GUID|GlobalID/.test(field.type))return null;
 return "'"+String(v).replace(/'/g,"''")+"'";
}
function classWhere(item,metadata){
 const r=metadata?.drawingInfo?.renderer;if(!r||r.type!=='uniqueValue')return null;
 const names=[r.field1,r.field2,r.field3].filter(Boolean),fields=names.map(n=>metadata.fields?.find(f=>f.name===n&&/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)));
 if(!names.length||fields.some(f=>!f))return null;
 const infos=r.uniqueValueInfos||[],matching=infos.filter(i=>String(i.label)===String(item.label));
 const values=Array.isArray(item.values)&&item.values.length?item.values:matching.map(i=>i.value);
 if(!values.length||values.length>100)return null;
 const clauses=[];
 for(const val of values){const parts=names.length===1?[val]:String(val).split(r.fieldDelimiter||', ');if(parts.length!==names.length)return null;
 const terms=parts.map((v,i)=>{const q=sqlValue(v,fields[i]);return q===null?null:q==='NULL'?names[i]+' IS NULL':names[i]+' = '+q});
 if(terms.some(t=>!t))return null;clauses.push('('+terms.join(' AND ')+')')}
 return clauses.join(' OR ');
}
/* Estado selecionado: limites, caixa e teste de ponto, para pedir e desenhar só o que cai na UF */
const ufGeo=new Map();
function ufShape(uf){if(!uf)return null;if(ufGeo.has(uf))return ufGeo.get(uf);const g=states?.features.find(f=>f.properties.uf===uf)?.geometry;if(!g)return null;
 const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;let b=[180,90,-180,-90];polys.forEach(p=>p[0].forEach(([x,y])=>{b=[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)]}));
 const inRing=(pt,r)=>{let k=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [xi,yi]=r[i],[xj,yj]=r[j];if((yi>pt[1])!==(yj>pt[1])&&pt[0]<(xj-xi)*(pt[1]-yi)/(yj-yi)+xi)k=!k}return k};
 const o={bbox:b,bounds:L.latLngBounds([b[1],b[0]],[b[3],b[2]]).pad(.02),contains:pt=>pt[0]>=b[0]&&pt[0]<=b[2]&&pt[1]>=b[1]&&pt[1]<=b[3]&&polys.some(p=>inRing(pt,p[0])&&!p.slice(1).some(h=>inRing(pt,h)))};ufGeo.set(uf,o);return o}
function syncMaskStrength(){window.IntegraMask?.strong?.(!!current&&configs.some(c=>active[c[0]]))}
const UFLITO={AC:29,AL:30,AP:0,AM:1,CE:2,ES:3,GO:4,MA:5,MT:6,MS:7,MG:8,PA:9,PR:10,PE:28,PI:11,RJ:12,RN:13,RS:14,RO:26,RR:27,SC:16,SP:17,SE:18,TO:19};
let localManifest=null,oldGeoManifest=null,ibgeSoilManifest=null;
async function getLocalJSON(path){const r=await fetch('/brasil/'+path,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Cópia ainda não disponível');let b=new Uint8Array(await r.arrayBuffer());if(b[0]===31&&b[1]===139)b=new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());return {data:JSON.parse(new TextDecoder().decode(b)),bytes:b}}
async function localBase(key,uf){
 if(key==='litouf'){
  const m=await(oldGeoManifest||(oldGeoManifest=getLocalJSON('geologia/manifest.json').then(x=>x.data).catch(e=>{oldGeoManifest=null;throw e}))),meta=m.estados?.[uf];
  if(!meta||!meta.feicoes||meta.arquivo!==uf+'.json.gz')throw Error('Sem cópia estadual');
  const [{data:geo},{data:cores}]=await Promise.all([getLocalJSON('geologia/'+meta.arquivo),getLocalJSON('geologia/cores.json').catch(()=>({data:{}}))]);
  if(geo.features?.length!==meta.feicoes)throw Error('Contagem divergente');
  const fallback=!(uf in UFLITO);let official=true;for(const f of geo.features){const p=f.properties,col=cores[String(p[0])];if(!/^#[0-9a-f]{6}$/i.test(col||''))official=false;f.properties={classe:[p[1],p[2]].filter(Boolean).join(' — ')||'Sem classe',cor:/^#[0-9a-f]{6}$/i.test(col||'')?col:'#a1887f',LITOTIPOS:p[3],ERA_MAX:p[4]}}
  return {geo,meta:{data:meta.data,escala:fallback?'1:1.000.000':'escala do mapa estadual',fonte:fallback?'SGB · mapa nacional recortado':'SGB · mapa estadual',cores_oficiais:official,tipo:'polygon',legado:true,feicoes:meta.feicoes}}
 }
 if(key==='solos'){try{
  const m=await(ibgeSoilManifest||(ibgeSoilManifest=getLocalJSON('pedologia_ibge/manifest.json').then(x=>x.data).catch(e=>{ibgeSoilManifest=null;throw e}))),meta=m.estados?.[uf];
  if(m.schema!==1||!meta||!Number.isInteger(meta.feicoes)||meta.feicoes<=0||!new RegExp('^'+uf+'-[0-9a-f]{16}\\.json\\.gz$').test(meta.arquivo||''))throw Error('Sem recorte IBGE');
  const {data:geo,bytes}=await getLocalJSON('pedologia_ibge/'+meta.arquivo);
  if(window.crypto?.subtle){const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(h!==meta.sha256)throw Error('Cópia IBGE divergente')}
  if(geo.type!=='FeatureCollection'||geo.features?.length!==meta.feicoes||geo.features.some(f=>!f.properties||typeof f.properties.classe!=='string'||!/^#[0-9a-f]{6}$/i.test(f.properties.cor)))throw Error('Cópia IBGE inválida');
  return {geo,meta};
 }catch{/* serviço SGB continua alternativa se o arquivo oficial não estiver disponível */}}
 const m=await(localManifest||(localManifest=getLocalJSON('camadas_base/manifest.json').then(x=>x.data).catch(e=>{localManifest=null;throw e}))),meta=m.camadas?.[key]?.[uf];
 if(m.schema!==1||!meta||!Number.isInteger(meta.feicoes)||meta.feicoes<=0||!new RegExp('^'+key+'/'+uf+'-[0-9a-f]{16}\\.json\\.gz$').test(meta.arquivo||''))throw Error('Espelho conferido ainda não disponível');
 const {data:geo,bytes}=await getLocalJSON('camadas_base/'+meta.arquivo);
 if(window.crypto?.subtle){const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(h!==meta.sha256)throw Error('Cópia divergente')}
 if(geo.type!=='FeatureCollection'||geo.features?.length!==meta.feicoes||geo.features.some(f=>!f.properties||typeof f.properties.classe!=='string'||!/^#[0-9a-f]{6}$/i.test(f.properties.cor)))throw Error('Cópia inválida');
 return {geo,meta}
}
function makeLocalLegend(c,g){
 const key=c[0],m=g._meta,scope=manifest.ufs[current]?.nome||current;
 const s=IntegraLegend.section({key,title:c[1],subtitle:scope+' · cópia local'+(m.escala?' · '+m.escala:''),swatch:'background:'+c[4],onClose:()=>{const u=themeUI.get(key);u.check.checked=false;u.check.onchange()}});
 const msg=document.createElement('p');msg.className='lsec-msg';msg.textContent='Fonte: '+(m.fonte_nome||(m.legado?m.fonte:c[7]))+' · '+m.data+' · '+nf(m.feicoes)+' feições. '+(m.tipo==='polygon'?'Geometrias simplificadas para visualização. ':'')+(key==='lito250'?'Cobertura 1:250.000 pode ser parcial. ':'')+(!m.cores_oficiais&&m.tipo==='polygon'?'Cores de visualização podem diferir da fonte.':'');s.body.append(msg);
 const ct=document.createElement('label');ct.className='legend-controls';ct.innerHTML='Opacidade <input type="range" min="15" max="100" value="'+Math.round(g.options.opacity*100)+'" aria-label="Opacidade">';ct.querySelector('input').oninput=e=>g.setOpacity(Number(e.target.value)/100);s.body.append(ct);
 if(m.tipo==='polygon'){
  const classes=new Map();g._geo.features.forEach(f=>classes.set(f.properties.classe,f.properties.cor));
  const q=document.createElement('input');q.type='search';q.className='input legend-search';q.placeholder='Buscar classe';q.setAttribute('aria-label','Buscar classe');s.body.append(q);
  const reset=document.createElement('button');reset.className='button legend-reset';reset.textContent='Mostrar todas';reset.onclick=()=>{g._filter=null;g._render();render()};s.body.append(reset);
  const list=document.createElement('div');s.body.append(list);let limit=60;
  function render(){list.replaceChildren();const selected=[...classes].filter(([name])=>clean(name).includes(clean(q.value))).sort((a,b)=>a[0].localeCompare(b[0],'pt-BR'));
   for(const [name,col] of selected.slice(0,limit)){const b=document.createElement('button');b.type='button';b.className='legend-item';b.setAttribute('aria-pressed',String(g._filter===name));const i=document.createElement('i');i.className='legend-symbol';i.style.background=col;const t=document.createElement('span');t.textContent=name;b.append(i,t);b.onclick=()=>{g._filter=g._filter===name?null:name;g._render();render()};list.append(b)}
   if(selected.length>limit){const b=document.createElement('button');b.className='button';b.textContent='Mostrar mais';b.onclick=()=>{limit+=60;render()};list.append(b)}
  }q.oninput=()=>{limit=60;render()};render()
 }
 $('themeLegends').append(s.sec);syncLegendDock()
}
function localIdentify(g,p){
 const ring=(r)=>{let b=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [a,y]=r[i],[x,z]=r[j];if((y>p[1])!==(z>p[1])&&p[0]<(x-a)*(p[1]-y)/(z-y)+a)b=!b}return b};
 return g._geo.features.filter(f=>{if(g._filter&&g._filter!==f.properties.classe)return false;const a=f.geometry;if(a.type==='Point')return map.latLngToContainerPoint([a.coordinates[1],a.coordinates[0]]).distanceTo(map.latLngToContainerPoint([p[1],p[0]]))<=8;const ps=a.type==='Polygon'?[a.coordinates]:a.coordinates;return ps.some(r=>ring(r[0])&&!r.slice(1).some(ring))}).slice(0,5).map(f=>({value:f.properties.classe,attributes:Object.fromEntries(Object.entries(f.properties).filter(([k])=>!['cor','cor_oficial','classe'].includes(k)))}))
}
function layerTile(c,where='',opacity=null){
 if(current&&!where&&!c[8]?.semEspelho&&(['lito','lito250','solos','litouf'].includes(c[0])||c[8]?.pontos)){
  const uf=current,key=c[0],g=L.featureGroup(),ren=L.canvas({pane:'tematicas',padding:.25});g.options={opacity:opacity??(c[8]?.pontos ? .85 : .72),pane:'tematicas',where};g._localCopy=true;
  g.setOpacity=o=>{g.options.opacity=o;g.eachLayer(l=>l.setStyle?.({opacity:o,fillOpacity:o*(g._meta?.tipo==='point'?1:.75)}));return g};
  g._filter=null;g._render=()=>{if(!g._geo)return;g.clearLayers();const o=g.options.opacity;
   L.geoJSON(g._geo,{renderer:ren,pane:'tematicas',filter:f=>!g._filter||g._filter===f.properties.classe,
    style:f=>({color:'#47534b',weight:.4,opacity:o,fillColor:f.properties.cor,fillOpacity:o*.75}),
    pointToLayer:(f,ll)=>L.circleMarker(ll,{renderer:ren,radius:3.5,color:'#fff',weight:.65,fillColor:c[4],fillOpacity:o,opacity:o}),interactive:false}).addTo(g)};
  (async()=>{try{
    const data=await localBase(key,uf);if(active[key]!==g||current!==uf)return;
    g._geo=data.geo;g._meta=data.meta;g._render();g.fire('load',{count:data.geo.features.length});
    $('themeLegends').querySelector('[data-theme="'+key+'"]')?.remove();makeLocalLegend(c,g);
   }catch{if(active[key]!==g||current!==uf)return;
    if(key==='litouf'&&!(uf in UFLITO)){g.fire('load',{count:0});themeUI.get(key).status.textContent=' · mapa estadual indisponível';setText('layerMessage','O mapa estadual não está disponível; tente a Geologia do Brasil 1:1.000.000.');return}
    const cc={...c,8:{...c[8],semEspelho:true,pontos:null}};setTheme(cc,where,g.options.opacity);$('themeLegends').querySelector('[data-theme="'+key+'"]')?.remove();makeThemeLegend(cc);
   }})();return g
 }
 if(c[8]?.copia&&current&&!where){ // cópia do UnificaGeo (robô semanal); se faltar, cai no WMS oficial
  const uf=current,g=L.featureGroup(),ren=L.canvas({pane:'tematicas'});g.options={opacity:opacity??.9,pane:'tematicas',where};g._localCopy=true;
  g.setOpacity=o=>{g.options.opacity=o;g.eachLayer(l=>l.setStyle({opacity:o}));return g};
  (async()=>{try{const r=await fetch('/brasil/'+c[8].copia+'/'+uf+'.json.gz',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw 0;let b=new Uint8Array(await r.arrayBuffer());if(b[0]===31&&b[1]===139)b=new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const D=JSON.parse(new TextDecoder().decode(b));if(!Array.isArray(D.f))throw Error('Cópia inválida');if(active[c[0]]!==g||current!==uf)return;D.f.forEach(([cod,sup,cs])=>L.polyline(cs.map(([x,y])=>[y,x]),{renderer:ren,color:c[4],weight:/PAV|DUP/.test(sup)?2.6:1.6,dashArray:/PLA|LEN|IMP/.test(sup)?'4 4':null,opacity:g.options.opacity}).bindTooltip(cod+(sup?' · '+({PAV:'pavimentada',DUP:'duplicada',LEN:'leito natural',IMP:'implantada',PLA:'planejada',EOD:'em obras de duplicação',EOP:'em obras de pavimentação'}[sup]||sup):''),{sticky:true}).addTo(g));
    g.fire('load',{count:D.f.length})}catch{if(active[c[0]]===g&&current===uf)setTheme({...c,8:{...c[8],copia:null}},where,g.options.opacity)}})();
  return g}
 if(c[8]?.wms){const o={layers:c[8].wms,format:'image/png',transparent:true,version:'1.1.1',pane:'tematicas',opacity:opacity??.9,tileSize:512,zoomOffset:-1,attribution:c[7]};if(c[8].cql)o.CQL_FILTER=c[8].cql(current);const sh=ufShape(current);if(sh)o.bounds=sh.bounds;return L.tileLayer.wms(c[2],o)}
 const opts={layerId:c[3],where,pane:'tematicas',opacity:opacity??(['geo','solos'].includes(c[0])?.68:.78),noWrap:true,maxZoom:19,attribution:c[7]};
 const sh=ufShape(current);if(sh)opts.bounds=sh.bounds; // fora da UF nem pede ladrilho: carrega bem mais rápido
 return new EsriOverlay(urlFor(c),{...opts,tileSize:512,zoomOffset:-1,updateWhenZooming:false,keepBuffer:3}); // ladrilhos de 512 px: 4× menos pedidos ao servidor
}
function setTheme(c,where='',opacity=null){
 const old=active[c[0]];if(old)map.removeLayer(old);
 if(isVector(c)){const g=L.featureGroup();g.options.opacity=opacity??.9;active[c[0]]=g;g.addTo(map);themeUI.get(c[0]).status.textContent='';drawVector(c);updateLayerCount();syncMaskStrength();return g}
 if(c[0]==='litouf'&&current in UFLITO)c[3]=UFLITO[current];
 const l=layerTile(c,where,opacity);active[c[0]]=l;const ui=themeUI.get(c[0]);ui.status.textContent=' · carregando…';
 if(l._localCopy){l.on('load',e=>{if(active[c[0]]!==l)return;ui.status.textContent=e.count?' · cópia local ('+nf(e.count)+' feições)':' · cópia indisponível';ui.status.dataset.state='local'})}
 else window.IntegraRaster.watch(l,state=>{if(active[c[0]]!==l)return;ui.status.dataset.state=state;ui.status.textContent=' · '+window.IntegraRaster.label(state);
  if(['timeout','error','partial','empty'].includes(state))setText('layerMessage',c[1]+': '+window.IntegraRaster.label(state)+'. O mapa em branco não comprova ausência de feições. Desligue e ligue para tentar novamente.');syncScaleHints()});
 l.addTo(map);$('identifyToggle').disabled=false;updateLayerCount();syncMaskStrength();return l;
}
/* Escala: os serviços da ANM só desenham abaixo de uma escala mínima (ex.: 1:10 milhões). */
function mapScale(){return 591657527.6*Math.cos(map.getCenter().lat*Math.PI/180)/Math.pow(2,map.getZoom())}
function minZoomFor(minScale){return Math.ceil(Math.log2(591657527.6*Math.cos(map.getCenter().lat*Math.PI/180)/minScale))}
function scaleHidden(key){const m=metaByKey.get(key);return !!(m?.minScale&&mapScale()>m.minScale)}
function syncScaleHints(){for(const c of configs){if(!active[c[0]])continue;const hidden=!active[c[0]]._geo&&scaleHidden(c[0]);const ui=themeUI.get(c[0]);if(ui&&ui.status.dataset.state==='ready')ui.status.textContent=hidden?' · escala da fonte: aproxime o mapa':' · imagens recebidas';const sec=$('themeLegends').querySelector('[data-theme="'+c[0]+'"] .lsec-warn');if(sec)sec.hidden=!hidden}}
map.on('zoomend',syncScaleHints);
const scopedLegendCache=new Map(), unitCache=new Map();
function stateGeometry(uf){
 if(!uf)return {};
 const g=states?.features.find(f=>f.properties.uf===uf)?.geometry;
 if(!g)throw Error('Limite estadual indisponível');
 return {geometry:JSON.stringify({rings:esriRings(g),spatialReference:{wkid:4326}}),geometryType:'esriGeometryPolygon',inSR:'4326',spatialRel:'esriSpatialRelIntersects'};
}
async function themeQuery(c,params){
 const url=urlFor(c)+'/'+c[3]+'/query',body=new URLSearchParams({f:'json',where:'1=1',returnGeometry:'false',...params});
 if(body.toString().length<1800)return arcJSON(url,Object.fromEntries(body));
 const r=await IntegraBR.fetchRetry(url,{method:'POST',body,signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error('Serviço indisponível');const d=await r.json();if(d.error)throw Error(/token/i.test(d.error.message||'')?'A ANM fechou este serviço ao público (passou a pedir senha). A camada volta quando a ANM reabrir':(d.error.message||'Consulta recusada'));return d;
}
function classValues(item,renderer){
 return [...(item.values||[]),...(renderer?.uniqueValueInfos||[]).filter(x=>String(x.label)===String(item.label)).map(x=>x.value)].map(String);
}
function fieldText(f){return clean(f.name+' '+(f.alias||'')).replace(/[_-]/g,' ')}
function infoFields(meta,codeFields=[]){
 return (meta?.fields||[]).filter(f=>!codeFields.includes(f.name)&&/^[A-Za-z_][A-Za-z0-9_]*$/.test(f.name)&&!/^esriFieldType(OID|Geometry|Blob|Raster|GlobalID)$/i.test(f.type)&&!/^(objectid|fid|shape|globalid|st_area|st_length)/i.test(f.name));
}
function geologyFields(meta,codeFields){
 return infoFields(meta,codeFields).filter(f=>/nome|unid|litolog|litotip|\blito|descri|idade|\bera\b|periodo|\beon\b|grupo|formac|ambiente|legenda|hierar|genese|classe|categoria|tipo|rocha|estratig|ordem|textura|relevo/.test(fieldText(f))&&!/\b(cod|codigo|sigla|id)\b/.test(fieldText(f)));
}
function nameField(fields){return fields.find(f=>/nome.*unid|unid.*nome|unidade geologica|unidade litoestratig|^nmunidade/.test(fieldText(f)))||fields.find(f=>/\bunidade\b|\bnome\b|\bformacao\b|\blegenda\b/.test(fieldText(f)))}
function lithField(fields){return fields.find(f=>/litolog|litotip|\blito|rocha/.test(fieldText(f)))}
function valueOf(record,field){const v=field&&record?.[field.name];return v==null||String(v).trim()===''?'':String(v).trim()}
function fmtValue(v,field){if(v==null||String(v).trim()===''||v==='Null')return '';if(typeof v==='string')v=v.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b(\s*-\s*)?/g,'').replace(/\b\d{14}\b\s*-\s*/g,'');if(field?.type==='esriFieldTypeDate'&&Number.isFinite(Number(v)))return new Date(Number(v)).toLocaleDateString('pt-BR');if(typeof v==='number')return v.toLocaleString('pt-BR',{maximumFractionDigits:2});v=String(v).trim();return v.length<=4?v:nice(v)}
async function distinctRows(c,params,fields,meta){
 const result=[], seen=new Set(), pageSize=Math.min(1000,meta?.maxRecordCount||1000);
 let offset=0;for(let page=0;page<100;page++){
  const d=await themeQuery(c,{...params,outFields:fields.join(','),returnDistinctValues:'true',...(offset?{resultOffset:String(offset),resultRecordCount:String(pageSize),orderByFields:fields.join(',')}: {})});
  if(!Array.isArray(d.features))throw Error('Resposta incompleta');
  for(const f of d.features){const a=f.attributes||{},k=JSON.stringify(fields.map(n=>a[n]));if(!seen.has(k)){seen.add(k);result.push(a)}}
  if(!d.exceededTransferLimit)return result;
  if(!meta?.advancedQueryCapabilities?.supportsPaginationOnAggregatedQueries)return Object.assign(result,{partial:true});
  if(!offset){result.length=0;seen.clear();const first=await themeQuery(c,{...params,outFields:fields.join(','),returnDistinctValues:'true',resultOffset:'0',resultRecordCount:String(pageSize),orderByFields:fields.join(',')});if(!Array.isArray(first.features)||!first.features.length)throw Error('Paginação incompleta');for(const f of first.features){const a=f.attributes||{},k=JSON.stringify(fields.map(n=>a[n]));if(!seen.has(k)){seen.add(k);result.push(a)}}if(!first.exceededTransferLimit)return result;offset=first.features.length}
  else{if(!d.features.length)return Object.assign(result,{partial:true});offset+=d.features.length}
 }return Object.assign(result,{partial:true});
}
function scopedLegend(c,uf,entries,meta){
 const cacheKey=c[0]+':'+uf;if(scopedLegendCache.has(cacheKey))return scopedLegendCache.get(cacheKey);
 const p=(async()=>{
  const r=meta?.drawingInfo?.renderer,codeFields=r?.type==='uniqueValue'?[r.field1,r.field2,r.field3].filter(Boolean):[];
  const names=geologyFields(meta,codeFields);
  if(!uf||!codeFields.length||c[8]?.noQuery)return {entries,codeFields,names,attributes:new Map()};
  const geometry=stateGeometry(uf);
  if(codeFields.some(n=>!/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)))throw Error('Campos de classificação indisponíveis');
  const code=a=>codeFields.map(n=>String(a[n])).join(r.fieldDelimiter||', ');
  const rows=await distinctRows(c,geometry,codeFields,meta),codes=new Set(rows.map(code));
  const matched=rows.partial?entries:entries.filter(item=>classValues(item,r).some(v=>codes.has(v)));
  const attributes=new Map();
  if(['geo','solos'].includes(c[0])&&names.length&&matched.length){
   const fields=[...new Set([nameField(names),lithField(names)].filter(Boolean).map(f=>f.name))];
   try{const details=await distinctRows(c,geometry,[...codeFields,...fields],meta);for(const a of details){const k=code(a);if(!attributes.has(k))attributes.set(k,[]);attributes.get(k).push(a)}}catch{/* atributos continuam disponíveis ao clicar */}
  }
  return {entries:matched,codeFields,names,attributes};
 })().catch(e=>{scopedLegendCache.delete(cacheKey);throw e});scopedLegendCache.set(cacheKey,p);return p;
}
// Lista de unidades (nomes) da camada no recorte: UCs, terras indígenas, rios, rodovias…
function unitList(c,uf,meta){
 const cacheKey=c[0]+':'+uf;if(unitCache.has(cacheKey))return unitCache.get(cacheKey);
 const p=(async()=>{const geometry=uf?stateGeometry(uf):{};const rows=await distinctRows(c,{...geometry,where:c[6]+' IS NOT NULL'},[c[6]],meta);
  const names=[...new Set(rows.map(a=>a[c[6]]).filter(v=>v!=null&&String(v).trim()))].sort((a,b)=>String(a).localeCompare(String(b),'pt-BR'));return Object.assign(names,{partial:!!rows.partial})})()
  .catch(e=>{unitCache.delete(cacheKey);throw e});unitCache.set(cacheKey,p);return p;
}
async function themeGeoJSON(c,params){
 const body=new URLSearchParams({f:'geojson',outSR:'4326',returnGeometry:'true',outFields:'*',...params});
 const url=urlFor(c)+'/'+c[3]+'/query';
 const r=body.toString().length<1800?await IntegraBR.fetchRetry(url+'?'+body,{signal:AbortSignal.timeout(30000)}):await IntegraBR.fetchRetry(url,{method:'POST',body,signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error('Serviço indisponível');const d=await r.json();if(d.error||!Array.isArray(d.features))throw Error(d.error?.message||'Resposta inválida');return d;
}
function showHighlight(geojson,c){
 highlight.clearLayers();
 const l=L.geoJSON(geojson,{pane:'destaque',interactive:false,style:{color:'#e07b2e',weight:3,fillColor:'#e07b2e',fillOpacity:.25},pointToLayer:(f,ll)=>L.circleMarker(ll,{pane:'destaque',radius:8,color:'#12392a',weight:2,fillColor:'#f28c28',fillOpacity:1})}).addTo(highlight);
 const b=l.getBounds();if(b.isValid())map.fitBounds(b,fitOpts({maxZoom:c[0]==='port'?11:13}));return l;
}
function attributesHTML(meta,props,skip=[]){
 const byName=new Map((meta?.fields||[]).map(f=>[f.name,f]));
 const rows=Object.entries(props||{}).filter(([k,v])=>!skip.includes(k)&&!/cpf|cnpj/i.test(k)&&!/^(objectid|fid|shape|globalid|st_area|st_length|CD[A-Z])/.test(k)&&!/^(objectid|fid|shape|globalid)/i.test(k)&&!(Number(v)===0&&/^(NR|QT|ano|area)/i.test(k))&&fmtValue(v,byName.get(k))!=='');
 return rows.length?'<dl>'+rows.slice(0,16).map(([k,v])=>'<dt>'+safe(byName.get(k)?.alias||k)+'</dt><dd>'+safe(fmtValue(v,byName.get(k)))+'</dd>').join('')+'</dl>':'<p class="mut">A fonte não informou atributos descritivos.</p>';
}
/* ===== Camadas de pontos desenhadas no navegador (barragens, minerais críticos…) ===== */
map.createPane('vetores');map.getPane('vetores').style.zIndex=440;
const vecRenderer=L.canvas({pane:'vetores',padding:.3});
const CAT=['#e6194b','#3cb44b','#4363d8','#f58231','#911eb4','#2bb0c9','#f032e6','#9a6324','#469990','#800000','#808000','#000075','#7d7d7d','#d4a017','#1b9e77','#e7298a'];
const RISK={'alta':'#c62828','média':'#f9a825','media':'#f9a825','baixa':'#2e7d32'};
const vecCache=new Map(),vecState={};
function vecData(c){
 const ck=c[0]+':'+(current||'BR');if(c[8].ufWhere&&!current)return Promise.resolve(Object.assign([],{needUF:true}));
 if(vecCache.has(ck))return vecCache.get(ck);
 // Com estado escolhido: pede só a caixa da UF ao serviço e guarda o que cai dentro do limite estadual
 const sh=ufShape(current),geo=sh?{geometry:sh.bbox.map(x=>x.toFixed(4)).join(','),geometryType:'esriGeometryEnvelope',inSR:'4326',spatialRel:'esriSpatialRelIntersects'}:{};
 const extra={maxAllowableOffset:'0.0002',geometryPrecision:'6'};
 const p=(async()=>{const out=[];for(let off=0;off<40000;off+=2000){const d=await themeGeoJSON(c,{where:'1=1',...geo,...extra,resultOffset:String(off),resultRecordCount:'2000'});out.push(...d.features.filter(f=>f.geometry));if(d.features.length<2000)break}
  if(sh)for(let i=out.length-1;i>=0;i--){const ll=vecLatLng(out[i]);if(!sh.contains([ll[1],ll[0]]))out.splice(i,1)}
  const meta=await arcJSON(urlFor(c)+'/'+c[3]).catch(()=>null);if(meta)metaByKey.set(c[0],meta);return out})().catch(e=>{vecCache.delete(ck);throw e});
 vecCache.set(ck,p);return p;
}
function vecClasses(c,f){if(!c[8].cls)return [c[1]];const v=f.properties[c[8].cls];if(v==null||String(v).trim()==='')return ['Não informado'];const parts=c[8].split?String(v).split(','):[String(v)];return [...new Set(parts.map(x=>nice(x.trim())).filter(Boolean))]}
// o recorte por estado já é feito na consulta; aqui só o filtro "com produção declarada"
const temProd=(c,f)=>{const v=String(f.properties[c[8].prod]??'').trim().replace(/\./g,'').replace(',','.');return v!==''&&Number(v)>0};
const vecInScope=(c,f)=>!(c[8].prod&&vecState[c[0]]?.soProd)||temProd(c,f);
function vecLatLng(f){const g=f.geometry;if(g.type==='Point')return [g.coordinates[1],g.coordinates[0]];if(g.type==='MultiPoint')return [g.coordinates[0][1],g.coordinates[0][0]];if(!f._c){const b=IntegraBR.bbox(g);f._c=[(b[1]+b[3])/2,(b[0]+b[2])/2]}return f._c}
function vecName(c,f){const p=f.properties;return nice(String(p[c[6]]||'').trim())||nice(vecClasses(c,f)[0])}
function vecPopup(c,f,ll){if(measuring||identifying||areaMode)return;const meta=metaByKey.get(c[0]);L.popup({minWidth:260,maxWidth:340,maxHeight:340}).setLatLng(ll).setContent('<div class="identify-result"><p class="mut">'+safe(c[1])+'</p><h3>'+safe(vecName(c,f))+'</h3>'+attributesHTML(meta,f.properties,[])+'<p class="mut">Fonte: '+safe(c[7])+'</p></div>').openOn(map)}
function drawVector(c){
 const st=vecState[c[0]],g=active[c[0]];if(!st||!g)return;g.clearLayers();st.markers=new Map();
 const op=g.options.opacity??.9,vistos=new Set();
 for(const f of st.features){if(!vecInScope(c,f))continue;const cls=vecClasses(c,f);if(st.pick&&!cls.includes(st.pick))continue;
  const ll=vecLatLng(f),col=st.colors.get(st.pick||cls[0])||c[4];
  if(/Polygon/.test(f.geometry.type)){const pg=L.geoJSON(f,{renderer:vecRenderer,style:{color:col,weight:1.5,opacity:op,fillColor:col,fillOpacity:op*.45}});pg.on('click',e=>vecPopup(c,f,e.latlng));pg.addTo(g)}
  const gk=c[8].grp&&f.properties[c[8].grp];if(gk){if(vistos.has(gk))continue;vistos.add(gk)}
  const m=L.circleMarker(ll,{renderer:vecRenderer,radius:c[8].r||5,color:'#fff',weight:1.2,opacity:op,fillColor:col,fillOpacity:op});
  m.bindTooltip(safe(vecName(c,f)),{direction:'top'});m.on('click',()=>vecPopup(c,f,ll));m.addTo(g);st.markers.set(f,m)}
}
function makeVectorLegend(c){
 const key=c[0],uf=current,scope=uf?manifest.ufs[uf].nome:'Brasil';
 const s=IntegraLegend.section({key,title:c[1],subtitle:scope+' · '+c[7],swatch:'background:'+c[4],onClose:()=>{const ui=themeUI.get(key);ui.check.checked=false;ui.check.onchange()}});
 const body=s.body;sobreCamada(key,body);const msg=document.createElement('p');msg.className='lsec-msg';msg.textContent='Carregando pontos oficiais…';
 const controls=document.createElement('label');controls.className='legend-controls';controls.innerHTML='Opacidade <input type="range" min="15" max="100" value="'+Math.round((active[key]?.options.opacity??.9)*100)+'">';
 controls.querySelector('input').oninput=e=>{const v=Number(e.target.value)/100;if(active[key]){active[key].options.opacity=v;active[key].eachLayer(l=>l.setStyle({opacity:v,fillOpacity:v}))}};
 body.append(controls,msg);$('themeLegends').append(s.sec);if(!themeLegendSeen){themeLegendSeen=true;IntegraLegend.collapseProcesses()}if(legendCollapsed&&!isMobile()){legendCollapsed=false;applyLegendState()}syncLegendDock();
 vecData(c).then(features=>{
  if(!s.sec.isConnected)return;
  if(features.needUF){msg.textContent='Escolha um estado para ver esta camada (os dados são carregados por UF).';s.setSubtitle('Brasil · escolha um estado');return}
  const st=vecState[key]={features,pick:vecState[key]?.pick||null,colors:new Map(),soProd:vecState[key]?.soProd??!!c[8].prod};
  const total=new Map();features.forEach(f=>vecClasses(c,f).forEach(k=>total.set(k,(total.get(k)||0)+1)));
  [...total].sort((a,b)=>b[1]-a[1]).forEach(([k],i)=>st.colors.set(k,RISK[clean(k)]||RISK[k.toLowerCase()]||CAT[i%CAT.length]));
  const inScope=features.filter(f=>vecInScope(c,f)),counts=new Map(),G=c[8].grp,gid=f=>G&&f.properties[G]?f.properties[G]:f;
  const porClasse=new Map();inScope.forEach(f=>vecClasses(c,f).forEach(k=>{if(!porClasse.has(k))porClasse.set(k,new Set());porClasse.get(k).add(gid(f))}));porClasse.forEach((v,k)=>counts.set(k,v.size));
  const nUn=new Set(inScope.map(gid)).size,[un1,unN]=c[8].un||['ponto','pontos'],rotN=n=>nf(n)+' '+(n===1?un1:unN);
  if(st.pick&&!counts.has(st.pick))st.pick=null;
  drawVector(c);s.setSubtitle(scope+' · '+rotN(nUn)+(c[8].prod&&st.soProd?' com produção':''));
  if(c[8].prod){const nTodas=new Set(features.map(gid)).size,nProd=new Set(features.filter(f=>temProd(c,f)).map(gid)).size;
   const tg=document.createElement('label');tg.className='legend-controls';tg.innerHTML='<input type="checkbox"'+(st.soProd?' checked':'')+'> Só minas com produção em 2025 ('+nf(nProd)+' de '+nf(nTodas)+')';
   tg.querySelector('input').onchange=e=>{st.soProd=e.target.checked;s.sec.remove();makeVectorLegend(c)};body.insertBefore(tg,msg);
   if(st.soProd){msg.textContent=rotN(nUn)+' com produção declarada no RAL ano-base 2025 em '+scope+'. Outras '+nf(nTodas-nProd)+' foram declaradas com produção zero (paradas ou só com cava cadastrada). Cor = substância; uma mina com várias substâncias conta em cada uma.'}}
  if(!(c[8].prod&&st.soProd))msg.textContent=inScope.length?rotN(nUn)+' em '+scope+(G&&inScope.length!==nUn?' ('+nf(inScope.length)+' '+(c[8].sub||'polígonos')+')':'')+(c[8].cls?' · cor = '+(c[8].clsLabel||'classe').toLowerCase()+'. Clique numa classe para filtrar.':'.')+(c[8].split?' Uma '+un1+' com várias substâncias conta em cada uma.':''):'Nenhum registro desta camada em '+scope+'.';
  const list=document.createElement('div');list.className='theme-list';
  const order=c[8].cls==='DSCategoriaRisco'?['Alta','Média','Baixa','Não informado']:null;
  const rows=[...counts].sort((a,b)=>order?order.indexOf(a[0])-order.indexOf(b[0]):b[1]-a[1]);
  const renderRows=()=>{list.replaceChildren();for(const [k,n] of rows){const b=document.createElement('button');b.type='button';b.className='legend-item'+(st.pick&&st.pick!==k?' dim':'');b.setAttribute('aria-pressed',String(st.pick===k));b.innerHTML='<i class="legend-symbol" style="border-radius:50%;background:'+st.colors.get(k)+';border-color:#fff;box-shadow:0 0 0 1px #0002"></i><span>'+safe(k)+'</span><strong>'+nf(n)+'</strong>';b.onclick=()=>{st.pick=st.pick===k?null:k;drawVector(c);renderRows();fitPick()};list.append(b)}};
  const fitPick=()=>{if(!st.pick)return;const b=L.latLngBounds([...st.markers.values()].map(m=>m.getLatLng()));if(b.isValid())map.fitBounds(b,fitOpts({maxZoom:11}))};
  if(rows.length>1){const h=document.createElement('p');h.className='legend-help';h.style.margin='0 0 4px';h.textContent=c[8].clsLabel||'Classes';body.append(h,list);renderRows()}
  // Busca por nome: localiza o ponto e abre a ficha
  if(inScope.length){const q=document.createElement('input');q.type='search';q.className='input legend-search';q.placeholder='Buscar por nome ou município';q.style.marginTop='8px';const res=document.createElement('div');res.className='theme-list';body.append(q,res);
   q.oninput=()=>{res.replaceChildren();const t=clean(q.value.trim());if(t.length<2)return;const hits=inScope.filter(f=>clean(Object.values(f.properties).join(' ')).includes(t)).slice(0,40);
    for(const f of hits){const b=document.createElement('button');b.type='button';b.className='legend-item';const k=vecClasses(c,f)[0];b.innerHTML='<i class="legend-symbol" style="border-radius:50%;background:'+st.colors.get(k)+';border-color:#fff"></i><span>'+safe(vecName(c,f))+'<small class="unit-lith">'+safe(k)+'</small></span>';b.onclick=()=>{const ll=vecLatLng(f);map.setView(ll,Math.max(map.getZoom(),12));setTimeout(()=>vecPopup(c,f,ll),350)};res.append(b)}
    if(!hits.length){const p=document.createElement('p');p.className='lsec-msg';p.textContent='Nada encontrado.';res.append(p)}}}
 }).catch(()=>{if(!s.sec.isConnected)return;msg.textContent='Serviço da ANM indisponível agora.';const b=document.createElement('button');b.className='button legend-reset';b.textContent='Tentar novamente';b.onclick=()=>{s.sec.remove();makeVectorLegend(c)};body.append(b)});
}
function makeThemeLegend(c){
 if(active[c[0]]?._localCopy&&current&&(['lito','lito250','solos','litouf'].includes(c[0])||c[8]?.pontos)&&!c[8]?.semEspelho)return;
 if(isVector(c))return makeVectorLegend(c);
 if(c[8]?.wms){const key=c[0],scope=current?manifest.ufs[current].nome:'Brasil';
  const s=IntegraLegend.section({key,title:c[1],subtitle:scope+' · '+c[7],swatch:'background:'+c[4],onClose:()=>{const ui=themeUI.get(key);ui.check.checked=false;ui.check.onchange()}});
  sobreCamada(key,s.body);const ct=document.createElement('label');ct.className='legend-controls';ct.innerHTML='Opacidade <input type="range" min="15" max="100" value="90" aria-label="Opacidade '+safe(c[1])+'">';ct.querySelector('input').oninput=e=>{if(active[key])active[key].setOpacity(Number(e.target.value)/100)};s.body.append(ct);
  const it=document.createElement('div');it.className='legend-item static';it.innerHTML='<i class="legend-symbol" style="background:'+c[4]+';height:4px;border:0;border-radius:2px"></i><span>Pavimentada ou duplicada (traço grosso) · leito natural, implantada ou planejada (tracejado)</span>';s.body.append(it);
  $('themeLegends').append(s.sec);if(!themeLegendSeen){themeLegendSeen=true;IntegraLegend.collapseProcesses()}if(legendCollapsed&&!isMobile()){legendCollapsed=false;applyLegendState()}syncLegendDock();return}
 const key=c[0],uf=current,scope=uf?manifest.ufs[uf].nome:'Brasil';
 const s=IntegraLegend.section({key,title:c[1],subtitle:scope+' · '+c[7],swatch:'background:'+c[4],onClose:()=>{const ui=themeUI.get(key);ui.check.checked=false;ui.check.onchange()}});
 const body=s.body;sobreCamada(key,body);
 const warn=document.createElement('div');warn.className='lsec-warn';warn.hidden=true;warn.innerHTML='<span>Esta camada só aparece com o mapa mais aproximado.</span>';
 const zoomBtn=document.createElement('button');zoomBtn.className='button';zoomBtn.textContent='Aproximar';warn.append(zoomBtn);body.append(warn);
 const controls=document.createElement('label');controls.className='legend-controls';controls.innerHTML='Opacidade <input type="range" min="15" max="100" value="'+Math.round(active[key].options.opacity*100)+'" aria-label="Opacidade '+safe(c[1])+'">';body.append(controls);
 controls.querySelector('input').oninput=e=>{if(active[key])active[key].setOpacity(Number(e.target.value)/100)};
 const msg=document.createElement('p');msg.className='lsec-msg';msg.setAttribute('role','status');msg.textContent='Consultando legenda oficial…';body.append(msg);
 $('themeLegends').append(s.sec);if(!themeLegendSeen){themeLegendSeen=true;IntegraLegend.collapseProcesses()}if(legendCollapsed&&!isMobile()){legendCollapsed=false;applyLegendState()}syncLegendDock();
 const load=async()=>{msg.textContent='Consultando '+(uf?'classes em '+scope:'legenda oficial')+'…';try{
  const {entries,meta}=await legendData(c);if(!s.sec.isConnected)return;
  zoomBtn.onclick=()=>{if(meta?.minScale)map.setZoom(Math.max(map.getZoom()+1,minZoomFor(meta.minScale)))};syncScaleHints();
  const r=meta?.drawingInfo?.renderer,hasClasses=r?.type==='uniqueValue'&&entries.length>1,hasUnits=!!c[6]&&!c[8]?.noQuery;
  const rgba=x=>Array.isArray(x)?'rgba('+x.slice(0,3).join(',')+','+((x[3]??255)/255).toFixed(2)+')':null,sym=r?.type==='simple'?r.symbol:null;
  const unitFill=rgba(sym?.color)||c[4]+'40',unitLine=rgba(sym?.outline?.color)||rgba(sym?.color)||c[4];
  if(sym){const sw=s.head.querySelector('.swatch');if(sw)sw.style.background=rgba(sym.color&&sym.color[3]?[...sym.color.slice(0,3),255]:sym.outline?.color)||c[4]}
  const details=document.createElement('article');details.className='unit-details';details.hidden=true;
  const tabs=document.createElement('div');tabs.className='segtabs';tabs.setAttribute('role','tablist');
  const content=document.createElement('div');
  const modes=[];if(hasUnits)modes.push(['units','Unidades']);if(hasClasses)modes.push(['classes',['geo','solos'].includes(key)?'Unidades do mapa':'Classes']);
  if(!hasClasses&&!SOBRE[key]?.so){const sym=entries[0];const row=document.createElement('div');row.className='legend-item static';row.innerHTML=(sym?.imageData?'<img class="legend-image" alt="" src="data:'+safe(sym.contentType||'image/png')+';base64,'+safe(sym.imageData)+'">':'<i class="legend-symbol" style="background:'+c[4]+'55;border-color:'+c[4]+'"></i>')+'<span>'+safe(entries.length===1&&sym.label?nice(sym.label):c[1])+'</span>';body.append(row)}
  if(modes.length>1){for(const [m,t] of modes){const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.dataset.mode=m;b.textContent=t;b.onclick=()=>show(m);tabs.append(b)}body.append(tabs)}
  body.append(details,content);
  let mode=modes[0]?.[0];
  function show(m){mode=m;tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.mode===m)));details.hidden=true;highlight.clearLayers();if(active[key]?.options.where)setTheme(c,'',active[key].options.opacity);content.replaceChildren();if(m==='units')renderUnits();else if(m==='classes')renderClasses()}
  /* --- Unidades com nome: clicar destaca, aproxima e mostra a ficha --- */
  async function renderUnits(){
   msg.textContent='Listando unidades em '+scope+'…';
   let names;try{names=await unitList(c,uf,meta)}catch{if(!s.sec.isConnected||mode!=='units')return;msg.textContent='Não foi possível listar as unidades agora.';const b=document.createElement('button');b.className='button legend-reset';b.textContent='Tentar novamente';b.onclick=()=>show('units');content.append(b);return}
   if(!s.sec.isConnected||mode!=='units')return;
   msg.textContent=(names.length?nf(names.length)+(names.length===1?' unidade':' unidades'):'Nenhuma unidade')+' em '+scope+(names.partial?' (lista parcial)':'')+(names.length?' · clique para localizar':'');
   s.setSubtitle(scope+' · '+nf(names.length)+' unidades');
   const q=document.createElement('input');q.type='search';q.className='input legend-search';q.placeholder='Buscar unidade';q.setAttribute('aria-label','Buscar unidade em '+c[1]);
   const list=document.createElement('div');list.className='theme-list';let limit=80,picked=null,tok=0;
   if(names.length>8){const tools=document.createElement('div');tools.className='legend-tools';tools.append(q);content.append(tools)}content.append(list);
   function renderList(){list.replaceChildren();const term=clean(q.value);const matched=names.filter(n=>clean(n).includes(term));
    for(const n of matched.slice(0,limit)){const b=document.createElement('button');b.type='button';b.className='legend-item';b.setAttribute('aria-pressed',String(picked===n));b.innerHTML='<i class="legend-symbol" style="background:'+unitFill+';border-color:'+unitLine+'"></i><span>'+safe(nice(n))+'</span>';b.onclick=()=>pick(n);list.append(b)}
    if(!matched.length){const p=document.createElement('p');p.className='lsec-msg';p.textContent=names.length?'Nenhuma unidade encontrada na busca.':'A camada não tem feições neste recorte.';list.append(p)}
    if(matched.length>limit){const more=document.createElement('button');more.className='button legend-reset';more.textContent='Mostrar mais ('+nf(matched.length-limit)+')';more.onclick=()=>{limit+=80;renderList()};list.append(more)}}
   async function pick(n){
    if(picked===n){picked=null;highlight.clearLayers();details.hidden=true;renderList();return}
    picked=n;const t=++tok;renderList();details.hidden=false;details.innerHTML='<h4>'+safe(nice(n))+'</h4><p class="mut">Localizando no mapa…</p>';
    try{const where=c[6]+' = '+"'"+String(n).replace(/'/g,"''")+"'";const d=await themeGeoJSON(c,{...(uf&&['hidro','rod','fer'].includes(key)?stateGeometry(uf):{}),where,maxAllowableOffset:'0.0005',geometryPrecision:'6',resultRecordCount:'300'});
     if(t!==tok||!s.sec.isConnected)return;
     showHighlight(d,c);const props=d.features[0]?.properties||{};
     details.innerHTML='<h4>'+safe(nice(n))+'</h4>'+(d.features.length>1?'<p class="mut">'+nf(d.features.length)+' feições com este nome'+(uf&&['hidro','rod','fer'].includes(key)?' em '+safe(scope):'')+'.</p>':'')+attributesHTML(meta,props,[c[6]])+'<div class="row"><button class="button" data-a="zoom">Aproximar</button><button class="button" data-a="clear">Limpar seleção</button></div>';
     details.querySelector('[data-a=zoom]').onclick=()=>{const b=L.featureGroup(highlight.getLayers()).getBounds();if(b.isValid())map.fitBounds(b,fitOpts({maxZoom:13}))};
     details.querySelector('[data-a=clear]').onclick=()=>pick(n);
    }catch{if(t===tok)details.innerHTML='<h4>'+safe(nice(n))+'</h4><p class="mut">Não foi possível localizar esta unidade no serviço agora.</p>'}
   }
   q.oninput=()=>{limit=80;renderList()};renderList();
  }
  /* --- Classes da simbologia oficial (geologia, solos…): clicar filtra o mapa --- */
  async function renderClasses(){
   msg.textContent='Consultando '+(uf?'classes em '+scope:'legenda oficial')+'…';
   let scoped;try{scoped=await scopedLegend(c,uf,entries,meta)}catch{if(!s.sec.isConnected||mode!=='classes')return;msg.textContent=uf?'Não foi possível verificar as classes em '+scope+'.':'Legenda oficial indisponível neste momento.';const b=document.createElement('button');b.className='button legend-reset';b.textContent='Tentar novamente';b.onclick=()=>show('classes');content.append(b);return}
   if(!s.sec.isConnected||mode!=='classes')return;
   const names=scoped.names,primary=nameField(names),lith=lithField(names);
   const baseMsg=nf(scoped.entries.length)+(scoped.entries.length===1?' classe':' classes')+(c[8]?.noQuery?' · legenda nacional':' em '+scope)+' · clique para filtrar';
   msg.textContent=baseMsg;if(!hasUnits)s.setSubtitle(scope+' · '+nf(scoped.entries.length)+' classes');
   const tools=document.createElement('div');tools.className='legend-tools';const q=document.createElement('input');q.type='search';q.className='input legend-search';q.placeholder=key==='geo'?'Buscar unidade, sigla ou rocha':'Buscar classe';q.setAttribute('aria-label','Buscar classe em '+c[1]);tools.append(q);
   const allBtn=document.createElement('button');allBtn.className='button legend-reset';allBtn.textContent='Mostrar todas';tools.append(allBtn);if(scoped.entries.length>6)content.append(tools);
   const list=document.createElement('div');list.className='theme-list';content.append(list);
   let picked=-1,limit=60,detailSeq=0;
   const choices=scoped.entries.map((item,i)=>{const records=classValues(item,r).flatMap(v=>scoped.attributes.get(v)||[]);const labels=[...new Set(records.map(a=>valueOf(a,primary)).filter(Boolean))],lithologies=[...new Set(records.map(a=>valueOf(a,lith)).filter(Boolean))];return {item,i,where:classWhere(item,meta),labels,lithologies,records}});
   async function choose(i){
    const choice=choices[i],token=++detailSeq;
    if(picked===i){reset();return}
    if(!choice.where){startIdentify();msg.textContent='Clique no mapa para identificar '+(choice.item.label||c[1])+'.';return}
    picked=i;setTheme(c,choice.where,active[key]?.options.opacity);msg.textContent='Mostrando só esta classe · '+scope;details.hidden=false;details.innerHTML='<h4>'+safe(choice.labels[0]||choice.item.label)+'</h4><p class="mut">Consultando descrição oficial…</p>';renderList();allBtn.hidden=false;
    try{
     const fields=infoFields(meta,[]),d=await themeQuery(c,{...stateGeometry(uf),where:choice.where,outFields:'*',resultRecordCount:'20'});
     if(!s.sec.isConnected||token!==detailSeq)return;if(!Array.isArray(d.features))throw Error('Resposta inválida');
     const rows=d.features.map(f=>f.attributes||{}),preferred=geologyFields(meta,[]),ordered=[...preferred,...fields.filter(f=>!preferred.includes(f))];
     const grouped=new Map();for(const f of ordered){const values=[...new Set(rows.map(a=>fmtValue(a[f.name],f)).filter(Boolean))];if(values.length)grouped.set(f.alias||f.name,values.slice(0,6).join(' · '))}
     details.innerHTML='<h4>'+safe(choice.labels[0]||choice.item.label||c[1])+'</h4>'+(grouped.size?'<dl>'+[...grouped].slice(0,14).map(([k,v])=>'<dt>'+safe(k)+'</dt><dd>'+safe(v)+'</dd>').join('')+'</dl>':'<p class="mut">A fonte não informou atributos descritivos para esta classe.</p>')+'<div class="row"><button class="button" data-a="zoom">Aproximar</button><button class="button" data-a="clear">Mostrar todas</button></div><p class="mut">Fonte: '+safe(c[7])+'</p>';
     details.querySelector('[data-a=clear]').onclick=reset;
     const zb=details.querySelector('[data-a=zoom]');zb.onclick=()=>zoomClass(choice.where,zb);zoomClass(choice.where,null);
    }catch{if(!s.sec.isConnected||token!==detailSeq)return;details.innerHTML='<h4>'+safe(choice.item.label||c[1])+'</h4><p class="mut">Descrição indisponível no serviço. Use Identificar para consultar um ponto no mapa.</p>'}
   }
   async function zoomClass(where,btn){if(btn)btn.textContent='Localizando…';try{const ext=await themeQuery(c,{...stateGeometry(uf),where,returnExtentOnly:'true',outSR:'4326'});const x=ext.extent;if(!x||!Number.isFinite(x.xmin))throw 0;if(picked<0)return;map.fitBounds([[x.ymin,x.xmin],[x.ymax,x.xmax]],fitOpts({maxZoom:12}));if(btn)btn.textContent='Aproximar'}catch{if(btn)btn.textContent='Indisponível'}}
   function reset(){detailSeq++;picked=-1;setTheme(c,'',active[key]?.options.opacity);details.hidden=true;msg.textContent=baseMsg;allBtn.hidden=true;renderList()}
   function renderList(){
    list.replaceChildren();const term=clean(q.value);const matched=choices.filter(x=>clean([x.item.label,...x.labels,...x.lithologies].join(' ')).includes(term));
    for(const {item,i,where,labels,lithologies} of matched.slice(0,limit)){
     const b=document.createElement('button');b.type='button';b.className='legend-item'+(picked>=0&&picked!==i?' dim':'');b.setAttribute('aria-pressed',String(picked===i));b.title=where?'Mostrar só esta classe e ver a descrição':'Identificar no mapa';
     if(typeof item.imageData==='string'&&/^[A-Za-z0-9+/=]+$/.test(item.imageData)&&item.imageData.length<150000){const img=document.createElement('img');img.className='legend-image';img.alt='';img.src='data:image/png;base64,'+item.imageData;b.append(img)}
     const lab=document.createElement('span'),heading=document.createElement('b');heading.className='unit-title';heading.textContent=labels.length?labels.join(' / '):nice(item.label)||c[1];lab.append(heading);
     if(labels.length&&item.label){const code=document.createElement('small');code.className='unit-code';code.textContent=item.label;lab.append(code)}
     if(lithologies.length){const li=document.createElement('small');li.className='unit-lith';li.textContent=lithologies.join(' / ');lab.append(li)}
     b.append(lab);b.onclick=()=>choose(i);list.append(b)
    }
    if(!matched.length){const no=document.createElement('p');no.className='lsec-msg';no.textContent=choices.length?'Nenhuma classe encontrada na busca.':'Nenhuma classe neste recorte.';list.append(no)}
    if(matched.length>limit){const more=document.createElement('button');more.className='button legend-reset';more.textContent='Mostrar mais ('+nf(matched.length-limit)+')';more.onclick=()=>{limit+=60;renderList()};list.append(more)}
   }
   q.oninput=()=>{limit=60;renderList()};allBtn.hidden=true;allBtn.onclick=reset;renderList();
  }
  if(mode)show(mode);else msg.textContent=SOBRE[key]?.so?'Fonte: '+c[7]:'Legenda oficial · '+scope;
 }catch{if(!s.sec.isConnected)return;msg.textContent='Legenda oficial indisponível neste momento.';const b=document.createElement('button');b.className='button legend-reset';b.textContent='Tentar novamente';b.onclick=()=>{s.body.querySelectorAll(':scope>:not(.legend-controls):not(.lsec-warn):not(.lsec-msg)').forEach(x=>x.remove());load()};body.append(b)}};load();
}
function refreshThemes(){
 stopIdentify();highlight.clearLayers();
 for(const c of configs){const key=c[0],layer=active[key];if(!layer)continue;
  if(key==='litouf'&&!current){const t=themeUI.get(key);t.check.checked=false;t.check.onchange();continue}
  if(!isVector(c))setTheme(c,'',layer.options.opacity);
  else{active[key].clearLayers();delete vecState[key]}
  $('themeLegends').querySelector('[data-theme="'+key+'"]')?.remove();makeThemeLegend(c);
 }
 syncCar();syncMaskStrength();
}
// Painel de camadas: grupos recolhíveis e busca.
const layerSearch=document.createElement('input');layerSearch.type='search';layerSearch.className='input legend-search';layerSearch.placeholder='Buscar camada';layerSearch.setAttribute('aria-label','Buscar camada');$('layerOptions').before(layerSearch);
let groupEl=null;const groupEls=[];
configs.forEach((c,i)=>{
 if(c[8]?.g){const g=document.createElement('div');g.className='layerset'+(['Mineração (ANM)','Geologia e solos'].includes(c[8].g)?'':' closed');const h=document.createElement('button');h.type='button';h.className='layergroup layergroup-btn';h.innerHTML='<span>'+safe(c[8].g)+'</span><em class="countbadge" hidden></em><i class="chev"></i>';h.onclick=()=>g.classList.toggle('closed');const box=document.createElement('div');box.className='layerset-body';g.append(h,box);$('layerOptions').append(g);groupEl=box;groupEls.push(g)}
 const el=document.createElement('label');el.className='layerrow';el.dataset.search=clean(c[1]+' '+c[7]+' '+(c[8]?.g||''));el.innerHTML='<input type="checkbox"><i class="swatch" style="background:'+c[4]+(isVector(c)?';border-radius:50%':'')+'"></i><span>'+safe(c[1])+'<small>'+safe(c[7])+'<span class="layerstatus" role="status"></span></small></span>';groupEl.append(el);
 const check=el.querySelector('input'),st=el.querySelector('.layerstatus');themeUI.set(c[0],{check,status:st});
 check.onchange=()=>{if(check.checked){if(c[0]==='litouf'&&!current){check.checked=false;setText('layerMessage','Escolha um estado para consultar seu mapa geológico.');return}setTheme(c);makeThemeLegend(c);setText('layerMessage','Legenda clicável e identificação disponíveis no mapa.')}else{
  if(active[c[0]])map.removeLayer(active[c[0]]);delete active[c[0]];syncMaskStrength();st.textContent='';highlight.clearLayers();$('themeLegends').querySelector('[data-theme="'+c[0]+'"]')?.remove();syncLegendDock();updateLayerCount();
  if(!configs.some(x=>active[x[0]]&&!isVector(x))){stopIdentify();$('identifyToggle').disabled=true}
  if(!Object.keys(active).length)setText('layerMessage','')
 }syncGroupCounts()};
});
function syncGroupCounts(){for(const g of groupEls){const n=g.querySelectorAll('.layerset-body input:checked').length,b=g.querySelector('.countbadge');b.textContent=n;b.hidden=!n}}
layerSearch.oninput=()=>{const t=clean(layerSearch.value.trim());for(const g of groupEls){let any=false;g.querySelectorAll('.layerrow').forEach(r=>{const ok=!t||r.dataset.search.includes(t);r.hidden=!ok;any=any||ok});g.hidden=!any;if(t)g.classList.remove('closed')}};
function identifyParams(e,c){
 const b=map.getBounds(),sz=map.getSize(),where=active[c[0]]?.options.where;
 const params={geometry:JSON.stringify({x:e.latlng.lng,y:e.latlng.lat,spatialReference:{wkid:4326}}),geometryType:'esriGeometryPoint',sr:'4326',mapExtent:[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].join(','),imageDisplay:[Math.round(sz.x),Math.round(sz.y),96].join(','),tolerance:'4',layers:'all:'+c[3],returnGeometry:'false'};
 if(where)params.layerDefs=JSON.stringify({[c[3]]:where});return params;
}
function resultCard(c,item){
 const props=item.attributes||{},entries=Object.entries(props).filter(([k,v])=>v!==null&&v!==undefined&&String(v).trim()!==''&&v!=='Null'&&!/^(objectid|fid|shape|globalid|st_area|st_length)/i.test(k));
 const preferred=entries.filter(([k])=>/unidade|nome|sigla|litolog|litotipo|descri|idade|era|classe|categoria|tipo|situa|sistema|formacao|grupo|hierar|ordem/i.test(clean(k)));
 const ordered=[...preferred,...entries.filter(x=>!preferred.includes(x))];const headline=item.value||item.layerName||c[1];
 return '<article class="identify-card"><b>'+safe(nice(headline))+'</b><dl>'+ordered.slice(0,14).map(([k,v])=>'<dt>'+safe(k)+'</dt><dd>'+safe(nice(String(v)))+'</dd>').join('')+'</dl></article>';
}
map.on('click',async e=>{
 if(!identifying||measuring)return;const token=++identifySeq,selected=configs.filter(c=>active[c[0]]&&!isVector(c)&&!c[8]?.wms);if(!selected.length)return;
 if(identifyPopup)map.closePopup(identifyPopup);identifyPopup=L.popup({minWidth:290,maxWidth:360,maxHeight:360,autoPan:true}).setLatLng(e.latlng).setContent('<b>Identificar camadas</b><p class="mut">Consultando fontes oficiais…</p>').openOn(map);
 const results=await Promise.all(selected.map(async c=>{try{const l=active[c[0]];if(l?._geo)return [c,localIdentify(l,[e.latlng.lng,e.latlng.lat])];if(l?._localCopy&&c[0]==='litouf')return [c,null];const d=await arcJSON(urlFor(c)+'/identify',identifyParams(e,c));return [c,d.results||[]]}catch{return [c,null]}}));
 if(token!==identifySeq||!identifying||!identifyPopup)return;
 identifyPopup.setContent('<div class="identify-result"><h3>Neste ponto</h3><p class="mut">'+e.latlng.lat.toFixed(5)+'°, '+e.latlng.lng.toFixed(5)+'°</p>'+results.map(([c,rows])=>'<section><h4><i class="swatch" style="background:'+c[4]+'"></i>'+safe(c[1])+'</h4>'+(rows===null?'<p class="mut">Consulta indisponível no serviço.</p>':rows.length?rows.slice(0,4).map(item=>resultCard(c,item)).join('')+(rows.length>4?'<p class="mut">Há outras feições neste ponto.</p>':''):'<p class="mut">Nenhuma feição neste ponto.</p>')+'</section>').join('')+'</div>');
});
function esriRings(g){const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;const out=[];for(const poly of polys)for(let i=0;i<poly.length;i++){let r=poly[i].map(p=>p.slice(0,2));if(r.length<4)continue;let sum=0;for(let j=1;j<r.length;j++)sum+=r[j-1][0]*r[j][1]-r[j][0]*r[j-1][1];if((i===0&&sum>0)||(i>0&&sum<0))r.reverse();out.push(r)}return out}
function detail(f){let root=$('extraFicha');if(!root)return;root.innerHTML='<section class="extra-block"><h3>CFEM do processo</h3><button class="button" id="processCFEM">Consultar arrecadação</button><div id="processCFEMResult" role="status"></div></section><section class="extra-block"><h3>Triagem territorial</h3><button class="button" id="processRestrictions" '+(!f.geometry?'disabled':'')+'>Consultar sobreposições</button><p class="mut">Consulta aproximada com poligonal simplificada. Não substitui análise oficial ou licença. Não consulta disponibilidade associada.</p><div id="restrictionResult" role="status"></div></section>';
 if(window.IntegraAmbiente)root.append(IntegraAmbiente.fichaBlock(f.properties));if(window.IntegraGeoCi)root.append(IntegraGeoCi.vizinhanca(f));root.append(licenseBlock(f.properties));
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
 if(!rows.length)return '';
 return B.card('Empregos por atividade (CNAE) · '+year,B.barList(rows.filter(x=>x[1]!==null).sort((a,b)=>b[1]-a[1]),{fmt:nf})+rows.filter(x=>x[1]===null).map(x=>'<p class="mut small">'+safe(x[0])+': não divulgado</p>').join(''),{note:'Divisões da indústria extrativa. Valores sigilosos ou ausentes não são tratados como zero.'});
}
async function renderEconomy(token){
 const uf=cur(),root=$('indicatorContent');setText('indMessage','');status('Consultando fonte oficial…');
 if(tab==='trade'){
  let y=new Date().getFullYear(),years=Array.from({length:Math.max(1,y-2023)},(_,i)=>String(y-i)).slice(0,6);
  const result=await Promise.all(years.map(async a=>{try{return await ecoFile('comex-'+a+'.json')}catch{return null}}));
  if(token!==renderToken)return;const data=result.filter(d=>d&&d.data&&d.grupos);if(!data.length){status('Comex Stat · aguardando dados validados');root.innerHTML='<p class="notice">A primeira atualização ainda não foi validada. Consulte a fonte oficial.</p>'+link('https://comexstat.mdic.gov.br/','Comex Stat');return}
  if(!data.some(d=>String(d.ano)===tradeYear))tradeYear=String(data[0].ano);const d=data.find(d=>String(d.ano)===tradeYear);if(!d.grupos[tradeGroup])tradeGroup=Object.keys(d.grupos)[0];
  const rows=d.data.filter(r=>r[1]===tradeGroup&&(!uf||uf===r[0]));const total=rows.reduce((a,r)=>a+r[3],0),kg=rows.reduce((a,r)=>a+r[4],0);
  const serie=data.slice().reverse().map(x=>[x.ano+(x.meses<12?'*':''),x.data.filter(r=>r[1]===tradeGroup&&(!uf||r[0]===uf)).reduce((a,r)=>a+r[3],0)]);
  const prevD=data.find(x=>+x.ano===+tradeYear-1),prev=prevD?prevD.data.filter(r=>r[1]===tradeGroup&&(!uf||r[0]===uf)&&(prevD.meses===d.meses||true)).reduce((a,r)=>a+r[3],0):null;
  const byUf={};d.data.filter(r=>r[1]===tradeGroup).forEach(r=>byUf[r[0]]=(byUf[r[0]]||0)+r[3]);const prods=rank(rows,r=>r[2],r=>r[3]);
  root.innerHTML='<label class="label" for="tradeYear">Ano</label><select class="input" id="tradeYear">'+options(data.map(x=>String(x.ano)),tradeYear)+'</select><label class="label" for="tradeGroup">Grupo de produtos</label><select class="input" id="tradeGroup">'+Object.entries(d.grupos).map(([k,v])=>'<option value="'+safe(k)+'" '+(k===tradeGroup?'selected':'')+'>'+safe(v)+'</option>').join('')+'</select>'+
   B.kpis([{main:true,label:'Exportações · '+tradeYear+(d.meses<12?' (jan–'+String(d.meses).padStart(2,'0')+')':''),value:usdCompact(total),delta:prev&&d.meses===12?pct(total,prev):null,deltaLabel:'vs '+(+tradeYear-1)},{label:'Peso líquido',value:new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(kg/1000)+' t',note:'toneladas embarcadas'},{label:'Preço médio',value:kg?usd(total/(kg/1000))+'/t':'—',note:'US$ FOB por tonelada'},{label:'Produto principal',value:prods[0]?.[0]||'—',note:prods[0]&&total?(prods[0][1]/total*100).toFixed(1)+'% do valor':''}])+
   B.card('Exportações por ano'+(uf?' · '+ufname(uf):' · Brasil'),B.columnChart(serie,{fmt:usd,fmtAxis:usdCompact,highlight:tradeYear+(d.meses<12?'*':'')}),{wide:true,note:'* ano parcial. Recorte de produtos minerais selecionados (capítulos 25, 26 e posição 7108), em US$ FOB, por UF de origem do produto.'})+
   B.card('Produtos (SH4) · '+tradeYear,B.donut(prods,{fmt:usdCompact,center:usdCompact(total)}))+(!uf?B.card('Mapa por UF de origem · '+tradeYear,B.ufMap(states,byUf,{fmt:usdCompact})):B.card('Principais produtos',B.barList(prods,{fmt:usdCompact,max:10})))+
   '<div class="source-card">'+link(d.fonte,'Dados abertos MDIC · Comex Stat')+'</div>';
  $('tradeYear').onchange=()=>{tradeYear=$('tradeYear').value;render()};$('tradeGroup').onchange=()=>{tradeGroup=$('tradeGroup').value;render()};bindUfMap(root);status('Comex Stat / MDIC · processado '+brdate(d.atualizado));
 }else{
  const [rais,cempre]=await Promise.all([ecoFile('rais.json').catch(()=>null),ecoFile('emprego.json').catch(()=>null)]);
  if(token!==renderToken)return;let html='';
  if(cempre){const rows=cempre.data.filter(x=>x[0]===(uf||'BR'));const years=[...new Set(rows.map(r=>r[1]))].sort().reverse();if(!years.includes(jobYear))jobYear=years[0];const n=rows.find(r=>r[1]===jobYear)?.[2],p=rows.find(r=>+r[1]===+jobYear-1)?.[2];
   const byUf={};cempre.data.filter(r=>r[0]!=='BR'&&r[1]===jobYear&&r[2]!=null).forEach(r=>byUf[r[0]]=r[2]);const br=cempre.data.find(r=>r[0]==='BR'&&r[1]===jobYear)?.[2];
   html+='<label class="label" for="jobYear">Ano-base</label><select class="input" id="jobYear">'+options(years,jobYear)+'</select>'+
    B.kpis([{main:true,label:'Pessoal ocupado assalariado · '+jobYear,value:n==null?'Não divulgado':nf(n),delta:n&&p?pct(n,p):null,deltaLabel:'vs '+(+jobYear-1)},uf?{label:'Participação no Brasil',value:br&&n?(n/br*100).toFixed(1).replace('.',',')+'%':'—',note:'do emprego na indústria extrativa'}:{label:'Maior empregador',value:ufname(Object.entries(byUf).sort((a,b)=>b[1]-a[1])[0]?.[0]),note:''},...(rais&&!uf?[{label:'Vínculos formais (RAIS) · '+rais.data.at(-1)[0],value:nf(rais.data.at(-1)[1]),note:'mineração no Brasil'}]:[])])+
    B.card('Emprego na indústria extrativa'+(uf?' · '+ufname(uf):' · Brasil'),B.lineChart(rows.filter(r=>r[2]!=null).sort((a,b)=>a[1].localeCompare(b[1])).map(r=>[r[1],r[2]]),{fmt:nf,fmtAxis:x=>new Intl.NumberFormat('pt-BR',{notation:'compact'}).format(x),highlight:jobYear}),{wide:true,note:cempre.escopo})+
    B.card('Mapa do emprego por UF · '+jobYear,B.ufMap(states,byUf,{fmt:nf,selected:uf}))+jobBreakdown(cempre,uf,jobYear);}
  if(rais&&!uf)html+=B.card('Vínculos formais na mineração (RAIS)',B.columnChart(rais.data,{fmt:nf,fmtAxis:x=>new Intl.NumberFormat('pt-BR',{notation:'compact'}).format(x)}),{note:rais.escopo});
  if(!html)html='<p class="notice">Dados de empregos ainda não publicados para este recorte. Consulte a fonte oficial.</p>';
  root.innerHTML=html+'<div class="source-card">'+(cempre?link(cempre.fonte,'SIDRA / IBGE'):'')+(rais?link(rais.fonte,'RAIS / MTE'):'')+'</div>';if($('jobYear'))$('jobYear').onchange=()=>{jobYear=$('jobYear').value;render()};bindUfMap(root);status('Empregos · CEMPRE / IBGE e RAIS / MTE');
 }
 const st=await ecoFile('status.json').catch(()=>null);if(token===renderToken&&st&&Object.values(st.fontes).includes('falha'))setText('indMessage','Alguma fonte não atualizou na última execução. Os dados anteriores válidos são mantidos; consulte o ano-base.');
}
let licenses;
async function goLic(){if(licenses)return licenses;const r=await fetch('/data/licencas.json',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Base SEMAD indisponível');const d=await r.json();if(!d.meta||!Array.isArray(d.itens))throw Error('Base inválida');return licenses=d}
function officialLic(){return '<div class="source-card"><h3>Consulta oficial nacional</h3><p class="mut">Pesquise empreendimento, órgão licenciador e UF no PNLA. A cobertura depende dos dados fornecidos por cada órgão; confira também os sistemas estaduais e municipais competentes.</p>'+link(PNLA,'Consultar PNLA')+'</div><div class="source-card"><h3>Licenciamento federal</h3><p class="mut">Processos e licenças de competência federal.</p>'+link(IBAMA,'Consultar IBAMA')+'</div>'}
function licenseRows(d,items){return '<p class="mut">SEMAD-GO · Sistema Ipê · meses disponíveis: '+safe(d.meta.meses?.join(', ')||'não informados')+'.</p>'+items.map(l=>'<div class="source-card"><h3>'+safe(l.tipo)+' · '+safe(l.n)+'</h3><p>'+safe(l.emp)+'</p><p class="mut">'+safe(l.mun)+' · emissão '+safe(brdate(l.em))+' · validade informada '+safe(brdate(l.val))+' · '+safe(l.st)+'</p></div>').join('')+link(d.meta.fonte,'Fonte SEMAD-GO')}
async function renderEnvironment(){if(window.IntegraAmbiente)return IntegraAmbiente.render();const select=$('envUF');if(select.options.length===1&&manifest){for(const [u,m] of Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')))select.append(label(m.nome,u));if(current)select.value=current}return licUI($('envContent'),select.value)}
function licUI(root,uf){root.innerHTML=(uf==='GO'?'<div class="source-card"><h3>Goiás · base integrada</h3><label class="label" for="licSearch">Número ANM (vínculo explícito) ou empreendimento</label><input class="input" id="licSearch" placeholder="Ex.: 861.336/2004"><button class="button" id="licSearchBtn">Buscar licenças</button><div id="licList" role="status"></div></div>':uf?'<p class="notice">A base estadual ainda não está integrada automaticamente. Use o PNLA com a UF '+safe(uf)+' e consulte o órgão responsável.</p>':'<p class="mut">Escolha um estado acima para ver o órgão ambiental dele e, em Goiás, buscar licenças na base integrada.</p>')+(uf&&STATE_LIC[uf]?'<div class="source-card"><h3>Órgão ambiental estadual</h3><p class="mut">Acesso ao portal ou serviço de consulta do órgão responsável. Alguns sistemas exigem número de protocolo.</p>'+stateLic(uf)+'</div>':'')+officialLic()+'<div class="source-card"><h3>Cadastro Ambiental Rural</h3><p class="mut">Limites declaratórios, não prova de domínio ou licença ambiental. Ative a camada CAR após selecionar uma UF e aproximar o mapa.</p>'+link(CAR,'Consulta pública SICAR')+'</div>';
 if(uf==='GO'){const search=async()=>{const target=$('licList');target.textContent='Consultando…';try{const d=await goLic();const q=$('licSearch').value.trim();const digits=q.replace(/\D/g,'');const exact=/^\d{3}\.?\d{3}\/\d{4}$/.test(q);const items=d.itens.filter(l=>exact?(l.anm||[]).some(a=>a.replace(/\D/g,'')===digits):q&&[l.emp,l.tit,l.mun].some(a=>clean(a||'').includes(clean(q))));target.innerHTML=items.length?licenseRows(d,items.slice(0,30))+(items.length>30?'<p>Mostrando 30 de '+items.length+' resultados.</p>':''):'<p class="mut">Nenhuma correspondência nesta base publicada. Isso não comprova ausência de licença.</p>'+licenseRows(d,[])}catch(e){target.textContent='Base indisponível: '+e.message}};$('licSearchBtn').onclick=search}
}
$('envUF').onchange=renderEnvironment;
function licenseBlock(p){const el=document.createElement('section');el.className='extra-block';el.innerHTML='<h3>Licenciamento ambiental</h3><p class="mut">'+(p.uf.includes('GO')?'Consulta por número explícito na base SEMAD-GO.':'Licenças de MG e GO ligadas ao processo aparecem na Checagem ambiental acima; nos demais estados, confira o órgão competente.')+'</p>'+(p.uf.includes('GO')?'<button class="button" id="licenseQuery">Consultar base SEMAD-GO</button><div id="licenseResult" role="status"></div>':'')+'<div class="row">'+(p.uf||[]).map(stateLic).join('')+link(PNLA,'PNLA')+link(IBAMA,'IBAMA')+'</div>';
 if(p.uf.includes('GO'))el.querySelector('#licenseQuery').onclick=async()=>{const target=el.querySelector('#licenseResult');target.textContent='Consultando…';try{const d=await goLic();let items=d.itens.filter(l=>(l.anm||[]).includes(p.p));target.innerHTML=(items.length?'':'<p class="mut">Nenhuma licença vinculada explicitamente ao número nesta base. Isso não comprova inexistência de licença.</p>')+licenseRows(d,items)}catch(e){target.textContent='Base indisponível: '+e.message}};
 return el}
const carRow=document.createElement('div');carRow.innerHTML='<div class="layergroup">Cadastro rural</div><label class="layerrow"><input type="checkbox" id="carCheck"><i class="swatch" style="background:#c17d22"></i><span>CAR · imóveis rurais<small>SICAR · com UF selecionada<span class="layerstatus" id="carStatus" role="status"></span></small></span></label>';$('layerOptions').append(carRow);
let carLayer=null,carUf='';
function carLegend(text,warn){let sec=$('themeLegends').querySelector('[data-theme="car"]');if(!$('carCheck').checked){sec?.remove();syncLegendDock();return}
 if(!sec){const s=IntegraLegend.section({key:'car',title:'CAR · imóveis rurais',subtitle:'SICAR · limites declaratórios',swatch:'background:#c17d22',onClose:()=>{$('carCheck').checked=false;syncCar()}});s.body.innerHTML='<div class="lsec-warn" hidden><span></span><button class="button">Aproximar</button></div><div class="legend-item static"><i class="legend-symbol" style="background:#c17d2233;border-color:#c17d22"></i><span>Imóvel rural declarado</span></div><p class="lsec-msg"></p><p class="legend-help">Não comprova domínio, posse ou regularidade ambiental. <a href="'+CAR+'" target="_blank" rel="noopener">Consulta pública SICAR ↗</a></p>';s.body.querySelector('.lsec-warn button').onclick=()=>{if(!current){showView('explore');return}map.setZoom(Math.max(map.getZoom()+2,10))};$('themeLegends').append(s.sec);sec=s.sec;syncLegendDock()}
 const w=sec.querySelector('.lsec-warn');w.hidden=!warn;w.querySelector('span').textContent=warn||'';sec.querySelector('.lsec-msg').textContent=text||'';}
function syncCar(){const enabled=$('carCheck').checked,uf=current||'',z=map.getZoom();updateLayerCount();if(carLayer&&(!enabled||uf!==carUf)){map.removeLayer(carLayer);carLayer=null;carUf=''}if(!enabled){setText('carStatus','');carLegend();return}
 if(!uf){setText('carStatus',' · selecione uma UF');carLegend('','Selecione um estado para ver o CAR.');return}
 if(carLayer)return;carUf=uf;const sh=ufShape(uf);const l=L.tileLayer.wms('https://geoserver.car.gov.br/geoserver/sicar/wms',{layers:'sicar:sicar_imoveis_'+uf.toLowerCase(),format:'image/png',transparent:true,version:'1.1.1',pane:'tematicas',opacity:.7,noWrap:true,maxZoom:19,tileSize:512,zoomOffset:-1,updateWhenIdle:true,keepBuffer:1,...(sh?{bounds:sh.bounds}:{}),attribution:'SICAR'});carLayer=l;
 window.IntegraRaster.watch(l,state=>{if(carLayer!==l)return;setText('carStatus',' · '+window.IntegraRaster.label(state));carLegend(state==='ready'?'Imagens recebidas do SICAR. Em escala estadual os limites podem ficar pouco visíveis.':state==='loading'?'Consultando SICAR…':'SICAR: '+window.IntegraRaster.label(state)+'. Não confirma ausência de imóveis.',state==='ready'&&map.getZoom()<10?'Aproxime para distinguir os limites dos imóveis (opcional).':null)});l.addTo(map)}

$('carCheck').onchange=syncCar;map.on('moveend',syncCar);

window.MineraExtra={licUI,updateLayerCount,setLayer:(k,on)=>{const t=themeUI.get(k);if(t&&t.check.checked!==on){t.check.checked=on;t.check.onchange()}},cfemNac:async()=>{const m=await manifestInd();const x=await file(m.fontes.cfem.resumo);return x.nac},render,detail,closeLayers,renderEnvironment,isIdentifying:()=>identifying,stopIdentify,refreshThemes,configs,urlFor,isActive:k=>!!active[k],setLayerId:(k,id)=>{const c=configs.find(x=>x[0]===k);if(!c||c[3]===id)return;c[3]=id;themeCache.delete(k);metaByKey.delete(k);const t=themeUI.get(k);if(active[k]&&t){t.check.checked=false;t.check.onchange();t.check.checked=true;t.check.onchange()}}};
})();
