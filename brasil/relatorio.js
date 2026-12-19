/* IntegraGeo Brasil · Relatório da seleção (diligência territorial).
   Junta, para os processos filtrados no mapa (estado, município, área desenhada ou arquivo, fase, substância, titular):
   resumo minerário, mapa, áreas protegidas, alertas DETER de mineração, embargos do IBAMA, licenças estaduais
   e, quando há área, as áreas protegidas oficiais que tocam a própria área. Sai em tela, PDF e planilha. */
(function(){
'use strict';
const B=IntegraBR,E=B.esc;
const ANM='https://geo.anm.gov.br/arcgis/rest/services/SIGMINE/';
const CAMADAS=[['uc','Unidades de conservação','protecao_conservacao_natureza',0,'NMUnidadeConservacao','TPUnidadeConservacao'],['ti','Terras indígenas','sociedade_cultura',2,'NMTerraIndigena','DSSituacao'],['quil','Territórios quilombolas','sociedade_cultura',3,'NMTerritorioQuilombola',null],['assent','Assentamentos rurais','planejamento_cadastro',0,'NMAssentamento',null]];
const TIPO1={uc:'Unidade de conservação',ti:'Terra indígena',quil:'Território quilombola',assent:'Assentamento rural'};
const TITULO=/^(CONCESSÃO DE LAVRA|LAVRA GARIMPEIRA|LICENCIAMENTO|REGISTRO DE EXTRAÇÃO|MANIFESTO DE MINA)$/;
const txt=s=>String(s??'').replace(/(\w)\?(?=[a-zà-ú])/gi,'$1’');
const hoje=new Date().toISOString().slice(0,10);
const fmtHa=n=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:n<10?2:0}).format(n)+' ha';
const cnt=(arr,fn)=>{const m=new Map();arr.forEach(x=>{const k=fn(x);if(k)m.set(k,(m.get(k)||0)+1)});return [...m].sort((a,b)=>b[1]-a[1])};
let ultimo=null;

function recorte(){
 const parts=[manifest.ufs[current]?.nome||current];
 const v=id=>$(id)?.value;const lab=id=>{const s=$(id);return s?.selectedOptions?.[0]?.textContent?.replace(/\s*\(\d[\d.]*\)$/,'')};
 if(v('mun'))parts.push('município: '+lab('mun'));if(v('fase'))parts.push('fase: '+lab('fase'));if(v('sub'))parts.push('substância: '+lab('sub'));
 if(v('uso'))parts.push('uso: '+lab('uso'));if(v('ano'))parts.push('ano: '+v('ano'));if(v('consulta'))parts.push('busca: "'+v('consulta')+'"');
 if(typeof commodityFilter!=='undefined'&&commodityFilter)parts.push('commodity: '+commodityFilter.nome);
 if(areaBounds)parts.push(areaGeom?($('areaChipTxt')?.textContent||'área do arquivo').replace(/^▭\s*/,''):'área desenhada no mapa');
 return parts.join(' · ')}
function areaEsri(){
 if(areaGeom){const polys=areaGeom.type==='Polygon'?[areaGeom.coordinates]:areaGeom.type==='MultiPolygon'?areaGeom.coordinates:[];const rings=polys.flatMap(p=>p.map(r=>r.map(c=>[+c[0].toFixed(6),+c[1].toFixed(6)])));if(rings.length)return {geometry:JSON.stringify({rings,spatialReference:{wkid:4326}}),geometryType:'esriGeometryPolygon'}}
 if(areaBounds){const b=L.latLngBounds(areaBounds);return {geometry:[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].map(x=>x.toFixed(6)).join(','),geometryType:'esriGeometryEnvelope'}}
 return null}
function areaHa(){
 if(areaGeom)return B.areaHa?B.areaHa(areaGeom):null;
 if(areaBounds){const b=L.latLngBounds(areaBounds),lat=(b.getNorth()+b.getSouth())/2;return (b.getEast()-b.getWest())*111.32*Math.cos(lat*Math.PI/180)*(b.getNorth()-b.getSouth())*110.574*100}
 return null}
async function protegidasNaArea(){
 const g=areaEsri();if(!g)return null;
 return Promise.all(CAMADAS.map(async([k,t,svc,lid,fn,fc])=>{
  try{const body=new URLSearchParams({f:'json',where:'1=1',...g,inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:[fn,fc].filter(Boolean).join(','),returnGeometry:'false',resultRecordCount:'60'});
   const r=await B.fetchRetry(ANM+svc+'/MapServer/'+lid+'/query',{method:'POST',body,signal:AbortSignal.timeout(30000)});const j=await r.json();if(j.error)throw Error(j.error.message);
   return {k,t,itens:(j.features||[]).map(f=>[f.attributes[fn],fc?f.attributes[fc]:''].filter(Boolean).join(' · '))}}catch{return {k,t,erro:true,itens:[]}}}))}

async function extrasArea(){
 if(!areaBounds||!window.IntegraGeoCi)return null;const G=IntegraGeoCi,b=L.latLngBounds(areaBounds);
 const env=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].map(x=>x.toFixed(5)).join(',');
 const E2=(d)=>({geometry:env,geometryType:'esriGeometryEnvelope',inSR:'4326',spatialRel:'esriSpatialRelIntersects',...(d?{distance:String(d),units:'esriSRUnit_Meter'}:{})});
 const geo=G.q(G.SGB+'geologia/litoestratigrafia_1000000/MapServer/0',{...E2(),outFields:'SIGLA,NOME,LITOTIPOS',resultRecordCount:'80'}).then(j=>{const m=new Map();(j.features||[]).forEach(f=>{const a=f.attributes;if(!m.has(a.SIGLA))m.set(a.SIGLA,a)});return [...m.values()]}).catch(()=>null);
 const INFRA=[['Rodovias federais','transportes',1,'NMRodovia'],['Ferrovias','transportes',2,'NMFerrovia'],['Portos','transportes',0,'NMPorto'],['Linhas de transmissão','concessoes_comunicacao',2,'NMLinhaTransmissao'],['Hidrelétricas','concessoes_comunicacao',1,'NMEmpreendimento'],['Gasodutos','concessoes_comunicacao',0,'NMGasoduto']];
 const infra=Promise.all(INFRA.map(async([t,svc,lid,fn])=>{try{const j=await G.q(G.ANM+'SIGMINE/'+svc+'/MapServer/'+lid,{...E2(20000),outFields:fn,resultRecordCount:'60'});return [t,[...new Set((j.features||[]).map(f=>f.attributes[fn]).filter(Boolean))]]}catch{return [t,null]}}));
 const ha=areaHa()||0;
 const car=ha>60000?Promise.resolve({grande:true}):B.carQuery(areaGeom||{type:'Polygon',coordinates:[[[b.getWest(),b.getSouth()],[b.getEast(),b.getSouth()],[b.getEast(),b.getNorth()],[b.getWest(),b.getNorth()],[b.getWest(),b.getSouth()]]]},[...new Set(filtered.flatMap(f=>f.properties.uf||[]).concat(current))].filter(u=>u&&u.length===2).slice(0,3)).then(l=>({l})).catch(()=>null);
 const [g,i,c]=await Promise.all([geo,infra,car]);return {geo:g,infra:i,car:c}}
async function gerar(){
 if(!current||!filtered.length){window.igToast?.('Escolha um estado e deixe pelo menos um processo na seleção.');return}
 const dlg=$('relatorio'),out=$('relC');dlg.showModal();out.innerHTML='<p class="mut">Montando o relatório: juntando processos, áreas protegidas, alertas, embargos e licenças…</p>';
 const fs=filtered.slice(),ps=fs.map(f=>f.properties),set=new Set(ps.map(p=>p.p));
 const [amb,lic,naArea,ext]=await Promise.all([window.IntegraAmbiente?.sob?.().catch(()=>null),window.IntegraAmbiente?.lic?.().catch(()=>null),protegidasNaArea(),extrasArea().catch(()=>null)]);
 // áreas protegidas tocadas pelos processos
 const porArea=new Map();let procProt=0;const procTipos={uc:0,ti:0,quil:0,assent:0};
 if(amb)ps.forEach(p=>{const l=amb.proc[p.p];if(!l)return;procProt++;const tipos=new Set();l.forEach(([i,pc])=>{const a=amb.areas[i];tipos.add(a[0]);const k=i;const o=porArea.get(k)||{a,n:0,pcMax:0};o.n++;o.pcMax=Math.max(o.pcMax,pc||0);porArea.set(k,o)});tipos.forEach(t=>procTipos[t]++)});
 const deter=amb?ps.map(p=>[p,amb.deter?.[p.p]]).filter(x=>x[1]):[];
 const licL=lic?[...new Set(ps.flatMap(p=>lic.proc?.[p.p]?.l||[]))].map(i=>lic.lic[i]):[];
 let embL=lic?[...new Set(ps.flatMap(p=>lic.proc?.[p.p]?.e||[]))].map(i=>lic.emb[i]):[];
 if(lic&&areaBounds){const b=L.latLngBounds(areaBounds),extra=lic.emb.filter(x=>x.lat!=null&&b.contains([x.lat,x.lon]));embL=[...new Set([...embL,...extra])]}
 const titulos=ps.filter(p=>TITULO.test(p.fase)).length,areaTot=ps.reduce((s,p)=>s+(p.area||0),0);
 const R={fs,ps,recorte:recorte(),data:new Date(),areaHa:areaHa(),titulos,areaTot,fases:cnt(ps,p=>p.fase),subs:cnt(ps,p=>nice(p.subs)),tits:cnt(ps,p=>p.tit),muns:cnt(ps.flatMap(p=>p.mun||[]),m=>m),
  procProt,procTipos,ext,urb:amb?ps.filter(p=>amb.urb?.[p.p]).length:0,cav:amb?ps.filter(p=>{const v=amb.dist?.[p.p];return v&&v[0]!=null&&v[0]<=1}).length:0,arq:amb?ps.filter(p=>{const v=amb.dist?.[p.p];return v&&v[2]!=null&&v[2]<=1}).length:0,porArea:[...porArea.values()].sort((a,b)=>b.n-a.n),deter,licL,embL,naArea,ambOk:!!amb,licOk:!!lic};
 ultimo=R;out.innerHTML=tela(R);
 $('relPDF').onclick=()=>B.printDoc('Relatório · '+R.recorte+' · IntegraGeo',documento(R));
 $('relCSV').onclick=()=>csv(R);
 out.querySelectorAll('[data-proc]').forEach(b=>b.onclick=()=>{dlg.close();openUF(current,b.dataset.proc)});
}
function blocoAmbiental(R,doc){
 const h=doc?'h2':'h3',sem='<p class="mut">Nenhum.</p>';
 const tabela=(cab,linhas)=>'<table class="reltab"><tr>'+cab.map(c=>'<th>'+E(c)+'</th>').join('')+'</tr>'+linhas.join('')+'</table>';
 let s='<'+h+'>Áreas protegidas tocadas pelos processos</'+h+'>';
 s+=R.ambOk?('<p>'+nf(R.procProt)+' de '+nf(R.ps.length)+' processos tocam alguma área: '+['uc','ti','quil','assent'].map(t=>nf(R.procTipos[t])+' em '+TIPO1[t].toLowerCase()).join(' · ')+'.</p>'+
  (R.porArea.length?tabela(['Área','Tipo e categoria','Processos','Maior sobreposição'],R.porArea.slice(0,40).map(o=>'<tr><td>'+E(o.a[1])+'</td><td>'+E([TIPO1[o.a[0]],o.a[2],o.a[4]].filter(Boolean).join(' · '))+'</td><td>'+nf(o.n)+'</td><td>'+(o.pcMax?o.pcMax.toLocaleString('pt-BR')+'%':'—')+'</td></tr>')):'')):'<p class="mut">Cruzamento indisponível agora.</p>';
 if(R.ambOk)s+='<p>'+nf(R.urb)+' processos sobre área urbana (IBGE) · '+nf(R.cav)+' com caverna a até 1 km · '+nf(R.arq)+' com sítio arqueológico a até 1 km (distâncias aproximadas).</p>';
 if(R.ext){const x=R.ext;s+='<'+h+'>Geologia da área (SGB, 1:1.000.000)</'+h+'>'+(x.geo===null?'<p class="mut">Serviço do SGB indisponível agora.</p>':x.geo.length?tabela(['Sigla','Unidade','Litotipos'],x.geo.slice(0,25).map(a=>'<tr><td>'+E(a.SIGLA)+'</td><td>'+E(a.NOME)+'</td><td>'+E(a.LITOTIPOS||'')+'</td></tr>')):'<p class="mut">Sem unidade mapeada.</p>');
  s+='<'+h+'>Infraestrutura num raio de 20 km</'+h+'>'+x.infra.map(([t,l])=>'<p><b>'+E(t)+':</b> '+(l===null?'consulta indisponível':l.length?E(l.slice(0,12).join('; '))+(l.length>12?' e mais '+nf(l.length-12):''):'nenhuma')+'</p>').join('');
  s+='<'+h+'>Imóveis rurais do CAR (SICAR) na área</'+h+'>'+(!x.car?'<p class="mut">SICAR indisponível agora.</p>':x.car.grande?'<p class="mut">Área grande demais para consultar o CAR de uma vez; desenhe uma área menor que 60.000 ha.</p>':'<p>'+nf(x.car.l.length)+(x.car.l.length>=400?'+':'')+' imóveis do CAR tocam a área'+(x.car.l.length?': '+E(x.car.l.slice(0,15).map(f=>f.properties.cod_imovel).join(', '))+(x.car.l.length>15?'…':''):'')+'. Limites declaratórios do SICAR; não comprovam domínio.</p>')}
 if(R.naArea){s+='<'+h+'>Áreas protegidas oficiais que tocam a área analisada</'+h+'>'+R.naArea.map(x=>'<p><b>'+E(x.t)+':</b> '+(x.erro?'consulta indisponível agora':x.itens.length?E(x.itens.slice(0,25).join('; '))+(x.itens.length>=60?' (e outras)':''):'nenhuma')+'</p>').join('')}
 s+='<'+h+'>Alertas de mineração do DETER (INPE) nos processos</'+h+'>'+(R.deter.length?'<p>'+nf(R.deter.length)+' processos com alertas, somando '+R.deter.reduce((a,[,d])=>a+d[1],0).toLocaleString('pt-BR',{maximumFractionDigits:2})+' km².</p>'+tabela(['Processo','Titular','Alertas','Área (km²)','Último'],R.deter.sort((a,b)=>b[1][1]-a[1][1]).slice(0,30).map(([p,d])=>'<tr><td>'+(doc?E(p.p):'<button class="linkbtn" data-proc="'+E(p.p)+'">'+E(p.p)+'</button>')+'</td><td>'+E(p.tit)+'</td><td>'+nf(d[0])+'</td><td>'+d[1].toLocaleString('pt-BR',{maximumFractionDigits:3})+'</td><td>'+E(brdate(d[2]))+'</td></tr>')):sem);
 s+='<'+h+'>Embargos do IBAMA ligados à mineração</'+h+'>'+(R.embL.length?tabela(['Termo','Local','Data','Descrição','Processos ANM'],R.embL.slice(0,40).map(x=>'<tr><td>'+E(x.tad)+'</td><td>'+E(x.mun+' ('+x.uf+')')+'</td><td>'+E(brdate(x.d))+'</td><td>'+E(txt(x.desc||x.inf))+'</td><td>'+E((x.anm||[]).filter(p=>!R.ps.length||true).slice(0,4).join(', '))+'</td></tr>')):sem);
 s+='<'+h+'>Licenças ambientais estaduais ligadas</'+h+'>'+(R.licL.length?tabela(['Empresa','Licença','Atividade','Validade','Processos ANM'],R.licL.slice(0,60).map(x=>'<tr><td>'+E(x.emp)+'</td><td>'+E(x.uf+' · '+x.tipo+' nº '+x.n)+'</td><td>'+E(txt(x.at))+'</td><td>'+(x.val?E(brdate(x.val))+(x.val<hoje?' <span class="tag old">vencida</span>':''):'—')+'</td><td>'+E((x.anm||[]).slice(0,4).join(', '))+'</td></tr>')):'<p class="mut">'+(current==='MG'||current==='GO'?'Nenhuma licença ligada a estes processos.':'Base estadual de licenças ainda não integrada para '+E(manifest.ufs[current]?.nome||current)+'.')+'</p>');
 return s}
function tela(R){
 const k=[{main:true,label:'Processos',value:nf(R.ps.length),note:nf(R.tits.length)+' titulares'},{label:'Títulos de lavra',value:nf(R.titulos)},{label:'Área dos processos',value:fmtHa(R.areaTot)},{label:'Com alerta ambiental',value:nf(new Set([...R.deter.map(([p])=>p.p),...R.embL.flatMap(x=>x.anm||[])]).size),note:'DETER ou embargo do IBAMA'}];
 return '<div class="relhead"><div><span class="eyebrow">Relatório da seleção</span><h2>'+E(R.recorte)+'</h2><p class="mut small">Gerado em '+R.data.toLocaleString('pt-BR')+' · base SIGMINE de '+brdate(manifest.base_anm)+(R.areaHa?' · área analisada: '+fmtHa(R.areaHa):'')+'</p></div><div class="row"><button class="button primary" id="relPDF">Imprimir / salvar PDF</button><button class="button" id="relCSV">Baixar planilha</button><a class="button" id="relDos" target="_blank" rel="noopener" href="dossie.html?n='+encodeURIComponent(R.ps.slice(0,25).map(p=>p.p).join(','))+'" title="Relatório completo de cada processo: mapa, imagens antes e depois, nota de risco, pendências e fontes">'+(R.ps.length>25?'Relatório completo dos 25 primeiros':'Relatório completo de cada processo')+' ↗</a></div></div>'+
  B.kpis(k)+'<div class="commgrid2">'+B.card('Fases',B.barList(R.fases.map(([f,n])=>[nice(f),n]),{fmt:nf,max:10}))+B.card('Substâncias',B.barList(R.subs,{fmt:nf,max:10}))+B.card('Titulares com mais processos',B.barList(R.tits,{fmt:nf,max:10}))+B.card('Municípios',B.barList(R.muns,{fmt:nf,max:10}))+'</div>'+
  '<section class="indicator-chart wide relamb">'+blocoAmbiental(R,false)+'</section>'+
  '<p class="notice small">Cruzamentos automáticos com bases públicas oficiais, feitos para orientar a análise. Não substituem certidões, consulta aos órgãos nem análise jurídica. Um processo minerário não é necessariamente uma mina em operação.</p>'}
function documento(R){
 const logo=new URL('logo.svg',location.href).href;
 const cores=R.fs.slice(0,1500).filter(f=>f.geometry).map(f=>({geom:f.geometry,stroke:phaseBorder(f.properties.fase),fill:phaseColor(f.properties.fase),fillOpacity:.45,width:.8}));
 const area=areaGeom?[{geom:areaGeom,stroke:'#e07b2e',width:2.2,dash:'7 5',fill:'#e07b2e',fillOpacity:.04}]:areaBounds?(()=>{const b=L.latLngBounds(areaBounds);return [{geom:{type:'Polygon',coordinates:[[[b.getWest(),b.getSouth()],[b.getEast(),b.getSouth()],[b.getEast(),b.getNorth()],[b.getWest(),b.getNorth()],[b.getWest(),b.getSouth()]]]},stroke:'#e07b2e',width:2.2,dash:'7 5',fill:'none'}]})():[];
 const mapa=B.svgMap([...cores,...area],720,420);
 const tb=(cab,linhas)=>'<table><tr>'+cab.map(c=>'<th>'+E(c)+'</th>').join('')+'</tr>'+linhas.join('')+'</table>';
 return '<div class="top"><img src="'+E(logo)+'" alt=""><b>Integra<i>Geo</i> Brasil</b><span>Relatório da seleção<br>Gerado em '+R.data.toLocaleString('pt-BR')+'</span></div>'+
  '<div class="noprint"><button onclick="print()">Imprimir / salvar PDF</button></div>'+
  '<h1>Relatório de diligência territorial</h1><p class="sub"><b>'+E(R.recorte)+'</b></p>'+
  '<h2>Resumo</h2><table>'+[['Processos minerários',nf(R.ps.length)],['Titulares',nf(R.tits.length)],['Títulos de lavra',nf(R.titulos)],['Área somada dos processos',fmtHa(R.areaTot)],...(R.areaHa?[['Área analisada',fmtHa(R.areaHa)]]:[]),['Processos que tocam áreas protegidas',nf(R.procProt)],['Processos com alerta DETER de mineração',nf(R.deter.length)],['Embargos do IBAMA ligados à mineração',nf(R.embL.length)],['Licenças estaduais ligadas',nf(R.licL.length)],['Base SIGMINE',brdate(manifest.base_anm)]].map(([a,b])=>'<tr><td class="k">'+E(a)+'</td><td>'+E(b)+'</td></tr>').join('')+'</table>'+
  '<h2>Localização</h2>'+(mapa||'<p>Sem poligonais válidas.</p>')+(R.fs.length>1500?'<p class="sub">Mapa com os primeiros 1.500 processos.</p>':'')+
  '<h2>Processos por fase</h2>'+tb(['Fase','Processos'],R.fases.map(([f,n])=>'<tr><td><span class="chip"><i style="background:'+phaseColor(f)+'"></i>'+E(nice(f))+'</span></td><td>'+nf(n)+'</td></tr>'))+
  '<h2>Principais substâncias e titulares</h2>'+tb(['Substância','Processos'],R.subs.slice(0,10).map(([s,n])=>'<tr><td>'+E(s)+'</td><td>'+nf(n)+'</td></tr>'))+tb(['Titular','Processos'],R.tits.slice(0,10).map(([s,n])=>'<tr><td>'+E(s)+'</td><td>'+nf(n)+'</td></tr>'))+
  blocoAmbiental(R,true)+
  '<h2>Lista de processos</h2>'+tb(['Processo','Titular','Fase','Substância','Área (ha)','Municípios'],R.ps.slice(0,400).map(p=>'<tr><td>'+E(p.p)+'</td><td>'+E(p.tit)+'</td><td>'+E(nice(p.fase))+'</td><td>'+E(nice(p.subs))+'</td><td>'+E(p.area!=null?Number(p.area).toLocaleString('pt-BR'):'—')+'</td><td>'+E((p.mun||[]).join(', '))+'</td></tr>'))+(R.ps.length>400?'<p class="sub">Mostrando 400 de '+nf(R.ps.length)+'. A lista completa está na planilha.</p>':'')+
  '<div class="foot">Fontes: ANM/SIGMINE; camadas oficiais de UC (ICMBio/MMA), TI (FUNAI), quilombolas e assentamentos (INCRA) via ANM; INPE/DETER; IBAMA (embargos); Semad-MG e Semad-GO (licenças). Cruzamentos automáticos para orientar a análise; não substituem certidões, consulta aos órgãos nem análise jurídica. · '+E(location.href)+'</div>'}
function csv(R){
 const amb=R.ambOk?window.IntegraAmbiente.sobSync():null,lic=R.licOk?window.IntegraAmbiente.licSync():null;
 const head=['Processo','Titular','Fase','Substância','Uso','Ano','Área (ha)','Municípios','Áreas protegidas tocadas','Alertas DETER de mineração','Embargos IBAMA (mineração)','Licenças estaduais','Área urbana (%)','Caverna mais próxima (km)','Sítio arqueológico mais próximo (km)'];
 const esc=v=>{const s=String(v??'');return /[";\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
 const rows=R.ps.map(p=>{const a=amb?.proc[p.p]||[],d=amb?.deter?.[p.p],l=lic?.proc?.[p.p]||{l:[],e:[]};
  return [p.p,p.tit,nice(p.fase),nice(p.subs),p.uso,p.ano,p.area,(p.mun||[]).join(', '),a.map(([i])=>amb.areas[i][1]).join('; '),d?d[0]+' ('+d[1]+' km²)':'',(l.e||[]).map(i=>'TAD '+lic.emb[i].tad).join('; '),(l.l||[]).map(i=>lic.lic[i].tipo+' '+lic.lic[i].n).join('; '),amb?.urb?.[p.p]??'',amb?.dist?.[p.p]?.[0]??'',amb?.dist?.[p.p]?.[2]??'']});
 const body=[head,...rows].map(r=>r.map(esc).join(';')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}));a.download='relatorio-integrageo-'+current+'-'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
window.IntegraRelatorio={gerar};
})();
