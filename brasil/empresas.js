/* IntegraGeo Brasil · Empresas (titulares): ranking nacional e perfil de cada titular. */
(function(){
'use strict';
const B=IntegraBR;
const compact=n=>new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(n);
let indice=null,fatias=new Map(),busca='',fUF='',fCom='',ordem='processos',atual=null,pag=50,pagProc=50,filtroProc='';
const ORD={processos:[2,'Mais processos'],area:[3,'Maior área'],titulos:[6,'Mais títulos de lavra'],ufs:[7,'Mais estados']};

async function gz(nome){
 const v=encodeURIComponent(manifest?.execucao||Date.now());
 for(const base of [typeof dataBase!=='undefined'?dataBase:'','/brasil/dados/']){
  try{const r=await B.fetchRetry(base+nome+'?v='+v);if(!r.ok)continue;let b=await r.arrayBuffer();const u=new Uint8Array(b);
   if(u[0]===31&&u[1]===139)b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
   return JSON.parse(new TextDecoder().decode(b))}catch(e){console.warn(e)}}
 throw Error('Dados de empresas indisponíveis agora. Tente de novo em instantes')}
async function loadIndice(){return indice||(indice=await gz('empresas.json.gz'))}
async function detalhe(nome){const row=indice.empresas.find(r=>r[0]===nome);if(!row)return null;const n=row[1];if(!fatias.has(n))fatias.set(n,await gz('empresas/'+String(n).padStart(2,'0')+'.json.gz'));return fatias.get(n)[nome]||null}

function render(){
 const root=$('empContent');if(!manifest){root.innerHTML='<p class="mut">Aguardando a base nacional.</p>';return}
 if(!indice)root.innerHTML='<p class="mut">Carregando os titulares do Brasil…</p>';
 loadIndice().then(()=>atual?perfil(atual):lista()).catch(e=>{root.innerHTML='<div class="notice">'+safe(e.message)+'. <button class="button" id="empRetry">Tentar de novo</button></div>';$('empRetry').onclick=render});
}
let cnpjIdx=null,cnpjPedido=false;
function lista(){
 const root=$('empContent'),E=indice.empresas,termo=clean(busca),d=dig(busca);
 const comms=[...new Set(E.slice(0,4000).map(r=>r[5]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const porCnpj=(d.length===14||d.length===8)&&cnpjIdx?new Set(Object.entries(cnpjIdx).filter(([c])=>c.startsWith(d)).map(([,n])=>n)):null;
 if((d.length===14||d.length===8)&&!cnpjIdx&&!cnpjPedido){cnpjPedido=true;window.IntegraMercado.getJSON('empresas/cnpj-indice.json.gz').then(x=>{cnpjIdx=x;lista()}).catch(()=>{})}
 let vis=E.filter(r=>(!fUF||r[4]===fUF)&&(!fCom||r[5]===fCom)&&(porCnpj?.size?porCnpj.has(r[0]):(!termo||clean(r[0]).includes(termo)||(d.length>=8&&dig(r[0]).includes(d)))));
 const [col]=ORD[ordem];if(ordem!=='processos')vis=vis.slice().sort((a,b)=>b[col]-a[col]);
 root.innerHTML='<div class="empbar"><div class="span2"><label class="label" for="empBusca">Empresa ou pessoa titular</label><input class="input" id="empBusca" type="search" placeholder="Nome ou CNPJ. Ex.: Vale, Anglo American, 33.592.510/0001-54" value="'+safe(busca)+'" autocomplete="off"></div>'+
  '<div><label class="label" for="empUF">Estado principal</label><select class="input" id="empUF"><option value="">Brasil</option>'+Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR')).map(([u,m])=>'<option value="'+u+'"'+(u===fUF?' selected':'')+'>'+safe(m.nome)+'</option>').join('')+'</select></div>'+
  '<div><label class="label" for="empCom">Commodity principal</label><select class="input" id="empCom"><option value="">Todas</option>'+comms.map(c=>'<option'+(c===fCom?' selected':'')+'>'+safe(c)+'</option>').join('')+'</select></div>'+
  '<div><label class="label" for="empOrdem">Ordenar</label><select class="input" id="empOrdem">'+Object.entries(ORD).map(([k,[,t]])=>'<option value="'+k+'"'+(k===ordem?' selected':'')+'>'+t+'</option>').join('')+'</select></div></div>'+
  '<p class="mut small" role="status">'+nf(vis.length)+' titulares'+(vis.length!==E.length?' de '+nf(E.length):'')+' · base SIGMINE de '+brdate(indice.base_anm)+'. Estado e commodity principais = onde o titular tem mais processos.</p>'+
  '<div class="emptable" role="table" aria-label="Titulares"><div class="emprow head" role="row"><span role="columnheader">#</span><span role="columnheader">Titular</span><span role="columnheader">Processos</span><span role="columnheader">Títulos de lavra</span><span role="columnheader">Área (ha)</span><span role="columnheader">Estados</span></div>'+
  vis.slice(0,pag).map((r,i)=>'<button class="emprow" role="row" data-n="'+safe(r[0])+'"><span>'+(i+1)+'</span><span><b>'+safe(r[0])+'</b><small>'+safe(manifest.ufs[r[4]]?.nome||r[4])+(r[5]?' · '+safe(r[5]):'')+'</small></span><span>'+nf(r[2])+'</span><span>'+nf(r[6])+'</span><span>'+compact(r[3])+'</span><span>'+nf(r[7])+'</span></button>').join('')+'</div>'+
  (vis.length>pag?'<button class="button wide" id="empMais">Mostrar mais ('+nf(vis.length-pag)+')</button>':'')+(vis.length?'':'<p class="empty">Nenhum titular encontrado. Confira a grafia ou tente parte do nome.</p>');
 root.querySelectorAll('.emprow[data-n]').forEach(b=>b.onclick=()=>open(b.dataset.n));
 const q=$('empBusca');let t;q.oninput=()=>{clearTimeout(t);t=setTimeout(()=>{busca=q.value;pag=50;lista();const n=$('empBusca');n.focus();n.setSelectionRange(n.value.length,n.value.length)},220)};
 $('empUF').onchange=()=>{fUF=$('empUF').value;pag=50;lista()};$('empCom').onchange=()=>{fCom=$('empCom').value;pag=50;lista()};$('empOrdem').onchange=()=>{ordem=$('empOrdem').value;pag=50;lista()};
 if($('empMais'))$('empMais').onclick=()=>{pag+=100;lista()};
}
function open(nome){atual=nome;pagProc=50;filtroProc='';if(view!=='empresas')showView('empresas');else render();try{const u=new URL(location.href);u.searchParams.set('view','empresas');u.searchParams.set('empresa',nome);history.replaceState(null,'',u)}catch{}}
function voltar(){atual=null;try{const u=new URL(location.href);u.searchParams.delete('empresa');history.replaceState(null,'',u)}catch{}lista()}
async function perfil(nome){
 const root=$('empContent');root.innerHTML='<p class="mut">Carregando o perfil…</p>';
 let e;try{e=await detalhe(nome)}catch(err){root.innerHTML='<div class="notice">'+safe(err.message)+'.</div>';return}
 if(!e){root.innerHTML='<p class="notice">Titular não encontrado na base atual.</p><button class="button" id="empVoltar">← Todos os titulares</button>';$('empVoltar').onclick=voltar;return}
 const ufs=Object.entries(e.uf).sort((a,b)=>b[1]-a[1]),fases=Object.entries(e.f).sort((a,b)=>phaseRank(a[0])-phaseRank(b[0]));
 const anos=Object.entries(e.anos).filter(x=>+x[0]>=1980),seg=window.IntegraAlertas?.has('empresas',nome);
 const rank=indice.empresas.findIndex(r=>r[0]===nome)+1;
 root.innerHTML='<div class="commback"><button class="button" id="empVoltar">← Todos os titulares</button><span class="eyebrow">Titular de direitos minerários</span><span class="eyebrow alt">'+nf(rank)+'º no Brasil em processos</span></div>'+
  '<h3 class="commtitle">'+safe(e.n)+'</h3>'+(e.outros.length?'<p class="mut small">Também aparece como: '+e.outros.map(safe).join(' · ')+'</p>':'')+
  '<div class="row emptools"><button class="button primary" id="empMapa">Ver no mapa · '+safe(manifest.ufs[ufs[0][0]]?.nome||ufs[0][0])+'</button><button class="button" id="empSeguir" aria-pressed="'+!!seg+'">'+(seg?'✓ Acompanhando':'🔔 Acompanhar esta empresa')+'</button><button class="button" id="empCSV">Baixar planilha</button><button class="button" id="empKML">Baixar KML</button><button class="button" id="empGeo">Baixar GeoJSON</button><button class="button" id="empDos" title="Relatório de diligência com os processos mais avançados da empresa (até 25)">Dossiê em PDF</button><button class="button" id="empLink">Copiar link</button></div>'+
  B.kpis([{main:true,label:'Processos ativos',value:nf(e.t),note:'em '+ufs.length+' '+(ufs.length>1?'estados':'estado')},{label:'Títulos de lavra',value:nf(e.tt),note:'concessões, licenciamentos, PLG e registros'},{label:'Área total',value:compact(e.a)+' ha',note:'soma das áreas determinadas'},{label:'Commodity principal',value:Object.keys(e.c)[0]||'—',note:nf(Object.values(e.c)[0]||0)+' processos'}])+
  '<div class="commgrid2">'+
  B.card('Processos por estado',B.ufMap(states,e.uf,{fmt:x=>nf(x)+' processos'}),{note:'Clique num estado para ver os processos deste titular no mapa.'})+
  '<section class="indicator-chart"><h3 class="sectiontitle">Fases dos processos</h3>'+(window.IntegraCommodities?.phaseDonut?IntegraCommodities.phaseDonut(fases,e.t):B.barList(fases.map(([k,v])=>[nice(k),v]),{fmt:nf}))+'</section>'+
  B.card('Commodities',B.barList(Object.entries(e.c),{fmt:x=>nf(x)+' proc.',max:12}))+
  B.card('Municípios com mais processos',B.barList(e.m,{fmt:nf,max:12}))+
  (anos.length>1?B.card('Processos por ano de protocolo',B.columnChart(anos,{fmt:x=>nf(x)+' processos',fmtAxis:nf}),{wide:true,note:'Ano do número do processo na ANM, só dos processos que continuam ativos.'}):'')+
  '</div>'+
  '<section class="indicator-chart wide empproc"><h3 class="sectiontitle">Processos ('+nf(e.t)+')</h3><input class="input" id="empProcQ" type="search" placeholder="Filtrar por número, fase, substância ou estado" value="'+safe(filtroProc)+'"><div id="empProcList"></div></section>';
 procList(e);receitaEmpresa(e);cfemEmpresa(e).then(()=>historicoEmpresa(e)).then(()=>transferenciasEmpresa(e));
 $('empVoltar').onclick=voltar;
 $('empKML').onclick=()=>geoEmpresa(e,'kml');$('empDos').onclick=()=>dossieEmpresa(e);$('empGeo').onclick=()=>geoEmpresa(e,'geojson');
 const mapa=uf=>{try{const u=new URL(location.href);u.searchParams.delete('empresa');u.searchParams.delete('view');history.replaceState(null,'',u)}catch{}pendingParams=new URLSearchParams({q:e.n});showView('explore');openUF(uf)};
 $('empMapa').onclick=()=>mapa(ufs[0][0]);
 root.querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.onclick=()=>{if(e.uf[p.dataset.uf])mapa(p.dataset.uf)});
 $('empSeguir').onclick=()=>{const on=window.IntegraAlertas?.toggle('empresas',e.n);$('empSeguir').setAttribute('aria-pressed',String(!!on));$('empSeguir').textContent=on?'✓ Acompanhando':'🔔 Acompanhar esta empresa';window.igToast?.(on?'Você vai ver as mudanças desta empresa em Alertas.':'Empresa removida dos alertas.')};
 $('empCSV').onclick=()=>csv(e);
 $('empLink').onclick=()=>{navigator.clipboard?.writeText(location.href).then(()=>window.igToast?.('Link do perfil copiado.'))};
 let t;$('empProcQ').oninput=()=>{clearTimeout(t);t=setTimeout(()=>{filtroProc=$('empProcQ').value;pagProc=50;procList(e)},200)};
}

async function cfemEmpresa(e){
 const G=window.IntegraMercado;if(!G)return;const sec=document.createElement('section');sec.className='indicator-chart wide';sec.innerHTML='<h3 class="sectiontitle">CFEM paga pelos processos deste titular</h3><p class="mut small">Consultando a arrecadação por processo…</p>';
 $('empContent')?.querySelector('.empproc')?.before(sec);
 try{const procs=new Set(e.p.map(r=>r[0])),dig1=[...new Set(e.p.map(r=>r[0][0]))];
  const tabs=await Promise.all(dig1.map(d=>G.getJSON('indicadores/cfem-proc-'+d+'.json.gz').catch(()=>[])));
  const ano=new Map(),por=new Map();tabs.flat().forEach(r=>{if(!procs.has(r[0]))return;ano.set(r[1],(ano.get(r[1])||0)+r[2]);por.set(r[0],(por.get(r[0])||0)+r[2])});
  if(!sec.isConnected)return;
  if(!ano.size){sec.innerHTML='<h3 class="sectiontitle">CFEM paga pelos processos deste titular</h3><p class="mut">Nenhuma arrecadação de CFEM ligada aos processos ativos deste titular na base aberta da ANM.</p>';return}
  const serie=[...ano].sort((a,b)=>a[0].localeCompare(b[0])),tot=serie.reduce((a,x)=>a+x[1],0);
  const brl=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format(c/100);
  sec.innerHTML='<h3 class="sectiontitle">CFEM paga pelos processos deste titular</h3>'+B.kpis([{main:true,label:'CFEM acumulada desde '+serie[0][0],value:brl(tot)},{label:'Último ano · '+serie.at(-1)[0],value:brl(serie.at(-1)[1])},{label:'Processos com CFEM',value:nf(por.size)}])+
   B.columnChart(serie,{fmt:brl,fmtAxis:brl})+B.barList([...por].sort((a,b)=>b[1]-a[1]).map(([p,v])=>[p,v]),{fmt:brl,max:8})+
   '<p class="mut small">Soma da CFEM recolhida nos processos que o titular detém hoje (ANM, dados abertos de arrecadação). Valores nominais; processos transferidos levam junto o histórico.</p>';
 }catch{sec.innerHTML='<h3 class="sectiontitle">CFEM paga pelos processos deste titular</h3><p class="mut small">Arrecadação indisponível agora.</p>'}
}
async function historicoEmpresa(e){
 const G=window.IntegraMercado;if(!G)return;const sec=document.createElement('section');sec.className='indicator-chart wide';sec.innerHTML='<h3 class="sectiontitle">Histórico mês a mês</h3><p class="mut small">Carregando…</p>';
 $('empContent')?.querySelector('.empproc')?.before(sec);
 const lbl=k=>k.slice(5,7)+'/'+k.slice(2,4);let h=0;for(const ch of e.n)h=(Math.imul(h,31)+ch.codePointAt(0))>>>0;
 const brl=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format(c/100);
 const procs=new Set(e.p.map(r=>r[0])),dig=[...new Set(e.p.map(r=>r[0][0]))];
 const [hist,tabs]=await Promise.all([G.getJSON('historico/tit-'+String(h%32).padStart(2,'0')+'.json.gz').catch(()=>null),Promise.all(dig.map(d=>G.getJSON('indicadores/cfem-procmes-'+d+'.json.gz').catch(()=>null)))]);
 if(!sec.isConnected)return;
 const mm=new Map();let temMes=false;tabs.forEach(t=>{if(t)temMes=true;(t||[]).forEach(r=>{if(procs.has(r[0]))mm.set(r[1],(mm.get(r[1])||0)+r[2])})});
 const cfm=[...mm].sort((a,b)=>a[0].localeCompare(b[0])).slice(-36).map(([k,v])=>[lbl(k),v]);
 const ativos=hist?Object.entries(hist.meses).map(([k,o])=>[lbl(k),o[e.n]||0]):[];
 sec.innerHTML='<h3 class="sectiontitle">Histórico mês a mês</h3><div class="commgrid2">'+
  B.card('CFEM paga por mês',cfm.length?B.columnChart(cfm,{fmt:brl,fmtAxis:brl}):'<p class="mut">'+(temMes?'Sem CFEM mensal nos últimos 3 anos.':'O detalhamento mensal da CFEM entra na próxima atualização dos indicadores.')+'</p>',{note:'Últimos 36 meses, nos processos que o titular detém hoje.'})+
  B.card('Processos ativos, mês a mês',ativos.length?B.columnChart(ativos,{fmt:v=>nf(v)+' processos',fmtAxis:nf}):'<p class="mut">Histórico disponível para titulares com 3 ou mais processos.</p>',{note:'Foto da base SIGMINE no fim de cada mês. O histórico começou em dezembro de 2026.'})+'</div>';
}
async function dossieEmpresa(e){
 const G=window.IntegraMercado,btn=$('empDos'),txt=btn.textContent;btn.disabled=true;btn.textContent='Preparando…';
 try{const nomes=new Set([e.n,...(e.outros||[])]),fs=[],peso=f=>/CONCESS|LICENCIAMENTO$|^LAVRA GARIMP|REGISTRO DE EXTRA/i.test(f.fase)?3:/REQUERIMENTO DE LAVRA|DIREITO DE REQUERER/i.test(f.fase)?2:/AUTORIZA/i.test(f.fase)?1:0;
  for(const uf of Object.keys(e.uf)){const d=await G.getJSON('dados/'+uf+'.json.gz',{raw:false});(d.features||[]).forEach(f=>{if(nomes.has(f.properties.tit)&&!fs.some(x=>x.p===f.properties.p))fs.push(f.properties)})}
  if(!fs.length)throw Error('sem processos');
  fs.sort((a,b)=>peso(b)-peso(a)||(+b.area||0)-(+a.area||0));
  if(fs.length>25)notice?.('A empresa tem '+nf(fs.length)+' processos; o dossiê traz os 25 mais avançados e maiores.');
  location.href='dossie.html?n='+encodeURIComponent(fs.slice(0,25).map(f=>f.p).join(','));
 }catch(err){btn.textContent='Não foi possível agora';setTimeout(()=>{btn.textContent=txt;btn.disabled=false},2500);return}
 btn.textContent=txt;btn.disabled=false}
async function geoEmpresa(e,tipo){
 const G=window.IntegraMercado,btn=$(tipo==='kml'?'empKML':'empGeo'),txt=btn.textContent;btn.disabled=true;btn.textContent='Preparando…';
 try{const nomes=new Set([e.n,...(e.outros||[])]),fs=[];
  for(const uf of Object.keys(e.uf)){const d=await G.getJSON('dados/'+uf+'.json.gz',{raw:false});(d.features||[]).forEach(f=>{if(nomes.has(f.properties.tit)&&f.geometry&&!fs.some(x=>x.properties.p===f.properties.p))fs.push(f)})}
  let data,mime,ext;
  if(tipo==='kml'){data=B.kml(e.n+' · IntegraGeo',[{nome:e.n,itens:fs.map(f=>({nome:f.properties.p,geom:f.geometry,cor:phaseColor(f.properties.fase),borda:phaseBorder(f.properties.fase),dados:{Titular:f.properties.tit,Fase:nice(f.properties.fase),'Substância':nice(f.properties.subs),'Área (ha)':f.properties.area,'Municípios':(f.properties.mun||[]).join(', ')}}))}]);mime='application/vnd.google-earth.kml+xml';ext='kml'}
  else{data=JSON.stringify({type:'FeatureCollection',features:fs.map(f=>({type:'Feature',properties:{processo:f.properties.p,titular:f.properties.tit,fase:f.properties.fase,substancia:f.properties.subs,uso:f.properties.uso,area_ha:f.properties.area,municipios:(f.properties.mun||[]).join('; '),ufs:(f.properties.uf||[]).join('; ')},geometry:f.geometry}))});mime='application/geo+json';ext='geojson'}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:mime}));a.download=e.n.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)+'.'+ext;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800);
  window.igToast?.(nf(fs.length)+' poligonais exportadas.');
 }catch(err){window.igToast?.('Não foi possível gerar o arquivo agora.')}finally{btn.disabled=false;btn.textContent=txt}
}
function procList(e){
 const q=clean(filtroProc),rows=e.p.filter(r=>!q||clean(r.join(' ')).includes(q)||(dig(q).length>3&&dig(r[0]).includes(dig(q)))),el=$('empProcList');
 el.innerHTML='<div class="proctable"><div class="procrow head"><span>Processo</span><span>Fase</span><span>Substância</span><span>Estado</span><span>Área (ha)</span></div>'+
  rows.slice(0,pagProc).map(r=>'<button class="procrow" data-p="'+safe(r[0])+'" data-uf="'+safe(r[1])+'"><span><b>'+safe(r[0])+'</b></span><span><i class="tag" style="'+phaseStyle(r[2])+'">'+safe(nice(r[2]))+'</i></span><span>'+safe(nice(r[3]))+'</span><span>'+safe(r[1])+'</span><span>'+(r[4]==null?'—':nf(r[4]))+'</span></button>').join('')+'</div>'+
  (rows.length>pagProc?'<button class="button wide" id="procMais">Mostrar mais ('+nf(rows.length-pagProc)+')</button>':'')+(rows.length?'':'<p class="empty">Nenhum processo com esse filtro.</p>');
 el.querySelectorAll('.procrow[data-p]').forEach(b=>b.onclick=()=>{showView('explore');openUF(b.dataset.uf,b.dataset.p)});
 if($('procMais'))$('procMais').onclick=()=>{pagProc+=100;procList(e)};
}
function csv(e){
 const head=['Processo','UF','Fase','Substância','Área (ha)','Ano','Último evento'];
 const esc=v=>{const s=String(v??'');return /[";\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
 const body=[head,...e.p].map(r=>r.map(esc).join(';')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}));
 a.download='processos-'+clean(e.n).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)+'.csv';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
async function buscar(q){await loadIndice();const d=String(q).replace(/\D/g,'');
 if(d.length===14||d.length===8){try{const idx=await window.IntegraMercado.getJSON('empresas/cnpj-indice.json.gz');const nomes=Object.entries(idx).filter(([c])=>c.startsWith(d)).map(([,n])=>n);if(nomes.length)return indice.empresas.filter(r=>nomes.includes(r[0])).slice(0,8)}catch{}}
 const t=clean(q);if(t.length<3)return [];return indice.empresas.filter(r=>clean(r[0]).includes(t)).slice(0,8)}
const h32=t=>{let h=0;for(const ch of t)h=(Math.imul(h,31)+ch.codePointAt(0))>>>0;return h%32};
const normN=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
async function receitaEmpresa(e){
 const sec=document.createElement('section');sec.className='indicator-chart wide';$('empContent')?.querySelector('.empproc')?.before(sec);
 sec.innerHTML='<h3 class="sectiontitle">Dados da Receita Federal (CNPJ)</h3><p class="mut small">Carregando…</p>';
 let r=null,man=null;try{const nomes=[e.n,...(e.outros||[])];for(const n of nomes){const f=await window.IntegraMercado.getJSON('empresas/cnpj-'+String(h32(n)).padStart(2,'0')+'.json.gz');if(f[n]){r=f[n];break}}man=await window.IntegraMercado.getJSON('empresas/cnpj-manifest.json').catch(()=>null)}catch{}
 if(!sec.isConnected)return;
 if(!r){sec.innerHTML='<h3 class="sectiontitle">Dados da Receita Federal (CNPJ)</h3><p class="mut">'+(man?'Não foi possível ligar este titular a um CNPJ com segurança (pessoa física, empresário individual, nome diferente na Receita ou mais de uma empresa com o mesmo nome).':'A ligação com a base de CNPJ da Receita ainda está sendo montada.')+'</p>';return}
 const c=r.cnpj.length===14?r.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):r.cnpj;
 const brd=x=>x?x.slice(8,10)+'/'+x.slice(5,7)+'/'+x.slice(0,4):'—';const idade=r.abertura?Math.floor((Date.now()-new Date(r.abertura))/31557600000):null;
 const alerta=r.situacao&&r.situacao!=='Ativa';
 sec.innerHTML='<h3 class="sectiontitle">Dados da Receita Federal (CNPJ)</h3>'+(alerta?'<p class="notice">Situação cadastral na Receita: <b>'+safe(r.situacao)+'</b>. Empresa com CNPJ '+safe(String(r.situacao).toLowerCase())+' não deveria seguir operando direitos minerários: confira.</p>':'')+
  '<div class="cnpjgrid"><div><small>CNPJ</small><b>'+safe(c)+'</b></div><div><small>Razão social</small><b>'+safe(r.razao)+'</b></div><div><small>Situação</small><b>'+safe(r.situacao||'—')+'</b></div><div><small>Abertura</small><b>'+brd(r.abertura)+(idade!=null?' · '+idade+' anos':'')+'</b></div>'+
  '<div><small>Porte</small><b>'+safe(r.porte||'—')+'</b></div><div><small>Capital social</small><b>'+(r.capital?new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0}).format(r.capital):'—')+'</b></div><div><small>Natureza jurídica</small><b>'+safe(r.natureza||'—')+'</b></div><div><small>Matriz</small><b>'+safe((r.municipio||'—')+(r.uf?' · '+r.uf:''))+'</b></div>'+
  '<div class="wide"><small>Atividade principal (CNAE)</small><b>'+safe(r.cnae||'—')+'</b></div><div class="wide"><small>Sócios</small><b>'+nf(r.socios)+' no quadro societário'+(r.socios_pj?.length?' · empresas sócias: '+r.socios_pj.map(safe).join(', '):'')+'</b></div></div>'+
  '<p class="mut small">Receita Federal, dados abertos do CNPJ'+(man?.mes_receita?' ('+safe(man.mes_receita)+')':'')+'. Ligação automática pelo nome do titular na ANM; confira o CNPJ antes de usar. Por privacidade, nomes de sócios pessoas físicas não são exibidos.</p>'}
async function transferenciasEmpresa(e){
 let d=null;try{d=await window.IntegraMercado.getJSON('historico/transferencias.json.gz')}catch{}
 if(!d)return;const alvo=new Set([e.n,...(e.outros||[])].map(normN));
 const deu=d.itens.filter(x=>alvo.has(normN(x[3]))),rec=d.itens.filter(x=>alvo.has(normN(x[4])));
 const sec=document.createElement('section');sec.className='indicator-chart wide';$('empContent')?.querySelector('.empproc')?.before(sec);
 if(!deu.length&&!rec.length){sec.innerHTML='<h3 class="sectiontitle">Cessões e transferências de direitos</h3><p class="mut">Nenhuma mudança de titular envolvendo esta empresa desde o início do registro ('+safe(d.itens[0]?d.itens[0][0].split('-').reverse().join('/'):'dez/2026')+').</p>';return}
 const agrup=(l,i)=>{const m=new Map();l.forEach(x=>{const k=x[i];const o=m.get(k)||{n:k,p:[]};o.p.push(x[1]);m.set(k,o)});return [...m.values()].sort((a,b)=>b.p.length-a.p.length)};
 const A=agrup(rec,3).slice(0,8),Bv=agrup(deu,4).slice(0,8),W=760,H=Math.max(160,Math.max(A.length,Bv.length)*34+40),cy=H/2;
 const no=(x,y,t,cls)=>'<g class="gnode '+cls+'"><rect x="'+(x-110)+'" y="'+(y-13)+'" width="220" height="26" rx="13"/><text x="'+x+'" y="'+(y+4)+'" text-anchor="middle">'+safe(String(t).slice(0,30))+'</text></g>';
 const svg='<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="Grafo de transferências de direitos">'+
  A.map((o,i)=>{const y=30+i*34;return '<path d="M230 '+y+' C 300 '+y+', 300 '+cy+', 270 '+cy+'" class="gedge in" stroke-width="'+Math.min(8,1+o.p.length)+'"/>'+no(120,y,o.n,'de')}).join('')+
  Bv.map((o,i)=>{const y=30+i*34;return '<path d="M490 '+cy+' C 460 '+cy+', 460 '+y+', 530 '+y+'" class="gedge out" stroke-width="'+Math.min(8,1+o.p.length)+'"/>'+no(640,y,o.n,'para')}).join('')+
  no(380,cy,e.n,'centro')+'</svg>';
 sec.innerHTML='<h3 class="sectiontitle">Cessões e transferências de direitos</h3><p class="mut small">À esquerda, de quem a empresa recebeu processos; à direita, para quem passou. A espessura da linha mostra o número de processos.</p>'+svg+
  '<div class="commgrid2">'+(rec.length?B.card('Recebeu ('+nf(rec.length)+')','<ul class="plist">'+rec.slice(-15).reverse().map(x=>'<li><a href="processo.html?n='+encodeURIComponent(x[1])+'" target="_blank" rel="noopener">'+safe(x[1])+'</a> · de '+safe(x[3])+' <span class="mut">· '+x[0].split('-').reverse().join('/')+'</span></li>').join('')+'</ul>'):'')+
  (deu.length?B.card('Passou adiante ('+nf(deu.length)+')','<ul class="plist">'+deu.slice(-15).reverse().map(x=>'<li><a href="processo.html?n='+encodeURIComponent(x[1])+'" target="_blank" rel="noopener">'+safe(x[1])+'</a> · para '+safe(x[4])+' <span class="mut">· '+x[0].split('-').reverse().join('/')+'</span></li>').join('')+'</ul>'):'')+'</div>'+
  '<p class="mut small">Mudanças de titular detectadas na comparação diária da base SIGMINE desde '+safe(d.itens[0][0].split('-').reverse().join('/'))+'. O histórico cresce a cada dia.</p>'}
const p0=new URLSearchParams(location.search).get('empresa');if(p0)atual=p0;
window.IntegraEmpresas={render,open,buscar,lista:()=>loadIndice()};
})();
