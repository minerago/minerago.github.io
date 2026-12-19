/* IntegraGeo Brasil · Mercado: preços internacionais, minerais críticos, CFEM por município e produção × exportação. */
(function(){
'use strict';
const B=IntegraBR,E=B.esc;
const RAW='https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/';
const UFCOD={RO:11,AC:12,AM:13,RR:14,PA:15,AP:16,TO:17,MA:21,PI:22,CE:23,RN:24,PB:25,PE:26,AL:27,SE:28,BA:29,MG:31,ES:32,RJ:33,SP:35,PR:41,SC:42,RS:43,MS:50,MT:51,GO:52,DF:53};
const AMB={'Ferro':['FERRO'],'Ouro':['OURO'],'Cobre':['COBRE'],'Alumínio':['ALUMÍNIO (BAUXITA)'],'Manganês':['MANGANÊS'],'Níquel':['NÍQUEL'],'Estanho':['ESTANHO'],'Zinco':['ZINCO'],'Chumbo':['CHUMBO'],'Nióbio':['NIÓBIO'],'Lítio':['LÍTIO'],'Grafita':['GRAFITA'],'Terras raras':['MONAZITA E TERRAS-RARAS'],'Fosfato':['FOSFATO'],'Potássio':['POTÁSSIO'],'Calcário':['CALCÁRIO','DOLOMITO E MAGNESITA'],'Areia':['AREIA','AREIAS INDUSTRIAIS'],'Argila':['ARGILAS'],'Caulim e argilas especiais':['CAULIM'],'Titânio':['TITÂNIO'],'Tântalo':['COLUMBITA-TANTALITA'],'Cromo':['CROMO'],'Tungstênio':['TUNGSTÊNIO'],'Vanádio':['VANÁDIO'],'Cobalto':['COBALTO'],'Prata':['PRATA'],'Molibdênio':['MOLIBDÊNIO'],'Diamante':['DIAMANTE'],'Gipsita':['GIPSITA'],'Talco':['TALCO E OUTRAS CARGAS MINERAIS'],'Feldspato':['FELDSPATO, LEUCITA E NEFELINA-SIENITO'],'Berílio':['BERÍLIO'],'Carvão':['CARVÃO MINERAL'],'Turfa':['TURFA'],'Urânio':['URÂNIO E OUTROS RADIOATIVOS'],'Sal-gema':['SAL'],'Granito':['ROCHAS ORNAMENTAIS'],'Rochas para brita':['ROCHAS (BRITADAS) E CASCALHO'],'Saibro':['SAIBRO'],'Quartzo':['QUARTZO (CRISTAL) E OUTROS PIEZELÉTRICOS'],'Mica e vermiculita':['VERMICULITA E PERLITA','MICA']};
const SH4={'Ferro':['2601'],'Manganês':['2602'],'Cobre':['2603'],'Níquel':['2604'],'Cobalto':['2605'],'Alumínio':['2606'],'Chumbo':['2607'],'Zinco':['2608'],'Estanho':['2609'],'Cromo':['2610'],'Tungstênio':['2611'],'Urânio':['2612'],'Molibdênio':['2613'],'Titânio':['2614'],'Nióbio':['2615'],'Ouro':['7108'],'Sal-gema':['2501'],'Grafita':['2504'],'Areia':['2505'],'Quartzo':['2506'],'Caulim e argilas especiais':['2507'],'Argila':['2508'],'Calcário':['2521','2518'],'Mármore':['2515'],'Granito':['2516'],'Rochas para brita':['2517'],'Gipsita':['2520'],'Talco':['2526'],'Feldspato':['2529'],'Fosfato':['2510'],'Mica e vermiculita':['2525']};
const nfc=n=>new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(n);
const brl=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format(c/100);
const brlFull=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0}).format(c/100);
const usd=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'USD',maximumFractionDigits:v<10?2:0}).format(v);
const cache=new Map();
async function getJSON(path,{gz=false,raw=true}={}){
 if(cache.has(path))return cache.get(path);
 const p=(async()=>{let last;for(const base of raw?[RAW,'/brasil/']:['/brasil/',RAW]){try{const r=await B.fetchRetry(base+path+'?v='+encodeURIComponent(manifest?.execucao||Date.now()),{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status);let b=await r.arrayBuffer();const u=new Uint8Array(b);if(u[0]===31&&u[1]===139)b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();return JSON.parse(new TextDecoder().decode(b))}catch(e){last=e}}throw last||Error('indisponível')})();
 cache.set(path,p);p.catch(()=>cache.delete(path));return p}
const commData=()=>getJSON('dados/commodities.json',{raw:false});

/* ---------- abas da página de commodities ---------- */
let aba='commodities';
const ABAS=[['commodities','Commodities'],['precos','Preços internacionais'],['criticos','Minerais críticos'],['municipios','CFEM por município']];
function barra(){
 let bar=$('mercadoTabs');
 if(!bar){bar=document.createElement('div');bar.id='mercadoTabs';bar.className='envtabs';bar.setAttribute('role','tablist');$('commContent').before(bar)}
 bar.innerHTML=ABAS.map(([k,t])=>'<button type="button" role="tab" aria-selected="'+(k===aba)+'" class="'+(k===aba?'on':'')+'" data-k="'+k+'">'+E(t)+'</button>').join('');
 bar.querySelectorAll('button').forEach(b=>b.onclick=()=>{aba=b.dataset.k;render()});
}
const orig=IntegraCommodities.render;
function render(){barra();if(aba==='commodities')return orig();const root=$('commContent');root.innerHTML='<p class="mut">Carregando…</p>';
 ({precos:telaPrecos,criticos:telaCriticos,municipios:telaMunicipios})[aba](root).catch(e=>{root.innerHTML='<p class="notice">Não foi possível carregar agora ('+E(e.message)+'). Tente de novo em instantes.</p>'})}
IntegraCommodities.render=render;
const openOrig=IntegraCommodities.open;IntegraCommodities.open=n=>{aba='commodities';openOrig(n)};

/* ---------- Preços internacionais ---------- */
let precoSel='Ferro';
const var12=d=>{if(d.length<13)return null;const a=d.at(-1)[1],b=d.at(-13)[1];return b?(a/b-1)*100:null};
async function telaPrecos(root){
 const P=await getJSON('economia/precos.json',{raw:true});const S=P.series,nomes=Object.keys(S).filter(k=>S[k].dados.length);
 if(!nomes.includes(precoSel))precoSel=nomes[0];const s=S[precoSel],d=s.dados,ult=d.at(-1),v=var12(d);
 const desde=d.filter(x=>x[0]>=String(new Date().getFullYear()-10));const max5=Math.max(...d.slice(-60).map(x=>x[1])),min5=Math.min(...d.slice(-60).map(x=>x[1]));
 root.innerHTML='<p class="mut">Preços médios mensais no mercado internacional, em dólares, publicados pelo Banco Mundial (Pink Sheet). Servem de referência de mercado; o preço recebido por cada mina depende de teor, frete e contrato.</p>'+
  '<div class="pricegrid">'+nomes.map(n=>{const x=S[n].dados,vv=var12(x);return '<button class="pricetile'+(n===precoSel?' on':'')+'" data-n="'+E(n)+'"><b>'+E(n)+'</b><span>'+usd(x.at(-1)[1])+'</span><small>'+E(S[n].unid.replace(/[()]/g,''))+'</small>'+(vv!=null?'<em class="'+(vv>=0?'up':'down')+'">'+(vv>=0?'▲ ':'▼ ')+Math.abs(vv).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% em 12 meses</em>':'')+'</button>'}).join('')+'</div>'+
  B.kpis([{main:true,label:precoSel+' · '+mes(ult[0]),value:usd(ult[1]),note:s.unid},{label:'Variação em 12 meses',value:v==null?'—':(v>=0?'+':'')+v.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'},{label:'Máxima em 5 anos',value:usd(max5)},{label:'Mínima em 5 anos',value:usd(min5)}])+
  B.card('Preço mensal · '+precoSel+' ('+s.serie+')',B.lineChart(desde.map(x=>[mes(x[0]),x[1]]),{fmt:usd,fmtAxis:x=>nfc(x)}),{wide:true,note:'Fonte: Banco Mundial, Commodity Price Data. Unidade: '+s.unid+'. Lítio, nióbio e terras raras não têm série aberta confiável e por isso não aparecem.'})+
  '<p class="mut small">Atualizado em '+brdate(P.atualizado)+' · <a href="'+E(P.pagina||P.fonte)+'" target="_blank" rel="noopener">fonte oficial ↗</a></p>';
 root.querySelectorAll('.pricetile').forEach(b=>b.onclick=()=>{precoSel=b.dataset.n;telaPrecos(root)});
}
const MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const mes=k=>MES[+k.slice(5,7)-1]+'/'+k.slice(2,4);

/* ---------- Minerais críticos ---------- */
const ultimoCompleto=s=>{const y=new Date().getFullYear();return s.filter(x=>+x[0]<y).at(-1)||s.at(-1)||[null,0]};
async function telaCriticos(root){
 const [d,amb,cx]=await Promise.all([commData(),getJSON('indicadores/amb_bruta.json.gz').catch(()=>null),comexAnos()]);
 const crit=Object.entries(d.commodities).filter(([,c])=>c.critico===true||c.critico==='True'||c.classe==='criticos').sort((a,b)=>b[1].total-a[1].total);
 const prodAno=amb?Math.max(...amb.dados.map(x=>x[1])):null;
 const linhas=crit.map(([n,c])=>{const cf=ultimoCompleto(c.cfem);const pr=amb&&AMB[n]?amb.dados.filter(x=>x[1]===prodAno&&AMB[n].includes(x[2])).reduce((a,x)=>a+x[4],0):null;const ex=exportacao(cx,n);return {n,c,cf,pr,un:amb&&AMB[n]?(amb.dados.find(x=>AMB[n].includes(x[2]))?.[3]||'t'):'',ex}});
 const tot=crit.reduce((a,[,c])=>a+c.total,0),tit=crit.reduce((a,[,c])=>a+c.titulos,0),cfT=linhas.reduce((a,l)=>a+(l.cf[1]||0),0);
 root.innerHTML='<p class="mut">Minerais considerados críticos ou estratégicos para a transição energética e a indústria (lítio, terras raras, nióbio, grafita, níquel, cobalto e outros), com processos, títulos, CFEM, produção e exportação.</p>'+
  B.kpis([{main:true,label:'Processos de minerais críticos',value:nf(tot),note:nf(crit.length)+' commodities'},{label:'Títulos de lavra',value:nf(tit)},{label:'CFEM · '+(linhas[0]?.cf[0]||''),value:brl(cfT)},{label:'Com título de lavra',value:nf(crit.filter(([,c])=>c.titulos).length)+' de '+nf(crit.length),note:'commodities críticas já em lavra'}])+
  '<div class="row" style="margin:6px 0 12px"><button class="button primary" id="critMapa">Ver no mapa: minas, ocorrências e investimento em pesquisa</button></div>'+
  '<div class="commgrid2">'+B.card('Processos por mineral crítico',B.barList(crit.map(([n,c])=>[n,c.total]),{fmt:nf,max:15}))+B.card('Títulos de lavra',B.barList(crit.filter(([,c])=>c.titulos).map(([n,c])=>[n,c.titulos]).sort((a,b)=>b[1]-a[1]),{fmt:nf,max:15}))+'</div>'+
  '<section class="indicator-chart wide"><h3 class="sectiontitle">Quadro dos minerais críticos</h3><div class="tablewrap"><table class="reltab"><tr><th>Commodity</th><th>Processos</th><th>Títulos</th><th>Estados</th><th>CFEM ('+E(linhas[0]?.cf[0]||'')+')</th><th>Produção bruta '+(prodAno||'')+'</th><th>Exportação '+E(cx?.ano||'')+'</th></tr>'+
  linhas.map(l=>'<tr><td><button class="linkbtn" data-c="'+E(l.n)+'">'+E(l.n)+'</button></td><td>'+nf(l.c.total)+'</td><td>'+nf(l.c.titulos)+'</td><td>'+nf(Object.keys(l.c.ufs).length)+'</td><td>'+(l.cf[1]?brl(l.cf[1]):'—')+'</td><td>'+(l.pr?nfc(l.pr)+' '+E(l.un):'—')+'</td><td>'+(l.ex?usdC(l.ex.fob)+' · '+nfc(l.ex.kg/1000)+' t':'—')+'</td></tr>').join('')+'</table></div><p class="mut small">Produção: ANM/AMB (produção bruta declarada). Exportação: Comex Stat (posições SH4 de minério; algumas posições reúnem mais de um metal). CFEM: arrecadação nominal.</p></section>';
 root.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>IntegraCommodities.open(b.dataset.c));
 $('critMapa').onclick=()=>{showView('explore');['critmina','critocorr','explora'].forEach(k=>window.MineraExtra?.setLayer?.(k,true));window.igToast?.('Camadas de minerais críticos ligadas. Escolha um estado para ver os processos junto.')};
}
const usdC=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:1}).format(v);
async function comexAnos(){const y=new Date().getFullYear();for(const a of [y-1,y,y-2]){try{const d=await getJSON('economia/comex-'+a+'.json',{raw:false});if(d?.data&&d.meses===12)return d}catch{}}try{return await getJSON('economia/comex-'+y+'.json',{raw:false})}catch{return null}}
function exportacao(cx,n,uf){if(!cx||!SH4[n])return null;const r=cx.data.filter(x=>SH4[n].includes(x[2])&&(!uf||x[0]===uf));if(!r.length)return null;return {fob:r.reduce((a,x)=>a+x[3],0),kg:r.reduce((a,x)=>a+x[4],0)}}

/* ---------- CFEM por município ---------- */
let munUF=null,munAno=null;const malhas=new Map();
async function malha(uf){if(malhas.has(uf))return malhas.get(uf);const p=fetch('https://servicodados.ibge.gov.br/api/v3/malhas/estados/'+UFCOD[uf]+'?intrarregiao=municipio&formato=application/vnd.geo%2Bjson&qualidade=minima',{signal:AbortSignal.timeout(30000)}).then(r=>{if(!r.ok)throw Error('IBGE');return r.json()});malhas.set(uf,p);p.catch(()=>malhas.delete(uf));return p}
async function telaMunicipios(root){
 munUF=munUF||current||'MG';
 const d=await getJSON('indicadores/cfem-'+munUF+'.json.gz');const anos=[...new Set(d.mun.map(x=>x[0]))].sort();
 const y=String(new Date().getFullYear());if(!anos.includes(munAno))munAno=anos.filter(a=>a<y).at(-1)||anos.at(-1);
 const por=new Map();d.mun.filter(x=>x[0]===munAno&&x[1]&&!/^\*+$/.test(x[2]||'')).forEach(x=>{const o=por.get(x[1])||{n:x[2],v:0};o.v+=x[3];por.set(x[1],o)});
 const tot=[...por.values()].reduce((a,o)=>a+o.v,0),rank=[...por].sort((a,b)=>b[1].v-a[1].v);
 const prev=new Map();d.mun.filter(x=>+x[0]===+munAno-1).forEach(x=>prev.set(x[1],(prev.get(x[1])||0)+x[3]));
 root.innerHTML='<div class="indicator-controls"><div><label class="label" for="munUF">Estado</label><select class="input" id="munUF">'+Object.keys(UFCOD).sort((a,b)=>(manifest.ufs[a]?.nome||a).localeCompare(manifest.ufs[b]?.nome||b)).map(u=>'<option value="'+u+'"'+(u===munUF?' selected':'')+'>'+E(manifest.ufs[u]?.nome||u)+'</option>').join('')+'</select></div><div><label class="label" for="munAno">Ano</label><select class="input" id="munAno">'+anos.slice().reverse().map(a=>'<option'+(a===munAno?' selected':'')+'>'+a+'</option>').join('')+'</select></div></div>'+
  B.kpis([{main:true,label:'CFEM arrecadada nos municípios · '+munAno,value:brl(tot),note:manifest.ufs[munUF]?.nome},{label:'Municípios com arrecadação',value:nf(por.size)},{label:'Maior arrecadador',value:rank[0]?nice(rank[0][1].n):'—',note:rank[0]?brl(rank[0][1].v):''},{label:'Parcela estimada dos municípios produtores',value:brl(tot*.6),note:'60% da CFEM, pela Lei 13.540/2017'}])+
  '<div class="commgrid2"><section class="indicator-chart"><h3 class="sectiontitle">Mapa da arrecadação por município · '+munAno+'</h3><div id="munMapa"><p class="mut small">Carregando limites municipais do IBGE…</p></div></section>'+
  B.card('Municípios que mais arrecadam',B.barList(rank.map(([,o])=>[nice(o.n),o.v]),{fmt:brl,max:12}))+'</div>'+
  '<section class="indicator-chart wide"><h3 class="sectiontitle">Arrecadação e distribuição estimada por município · '+munAno+'</h3><div class="tablewrap"><table class="reltab"><tr><th>#</th><th>Município</th><th>CFEM arrecadada</th><th>Variação</th><th>Parte do estado</th><th>Estimativa para o município produtor (60%)</th></tr>'+
  rank.slice(0,100).map(([k,o],i)=>{const p=prev.get(k);return '<tr><td>'+(i+1)+'</td><td>'+E(nice(o.n))+'</td><td>'+brlFull(o.v)+'</td><td>'+(p?((o.v/p-1)*100).toLocaleString('pt-BR',{maximumFractionDigits:0})+'%':'—')+'</td><td>'+(o.v/tot*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%</td><td>'+brlFull(o.v*.6)+'</td></tr>'}).join('')+'</table></div>'+
  '<p class="mut small">A arrecadação é distribuída por lei: 60% ao município produtor, 15% ao estado, 15% aos municípios afetados (vizinhos, ferrovias, portos) e 10% à União. A coluna de estimativa aplica os 60%; os valores efetivamente repassados mês a mês, inclusive aos municípios afetados, estão nos <a href="https://www.gov.br/anm/pt-br/assuntos/arrecadacao" target="_blank" rel="noopener">relatórios de distribuição da ANM ↗</a>. Valores nominais.</p></section>';
 $('munUF').onchange=()=>{munUF=$('munUF').value;munAno=null;render()};$('munAno').onchange=()=>{munAno=$('munAno').value;render()};
 malha(munUF).then(g=>{const box=$('munMapa');if(!box)return;box.innerHTML=coropletico(g,por)}).catch(()=>{const box=$('munMapa');if(box)box.innerHTML='<p class="mut small">Limites municipais do IBGE indisponíveis agora; veja o ranking ao lado.</p>'});
}
function coropletico(g,por,o={}){
 const fmtV=o.fmt||brlFull,fmtL=o.fmtLeg||brl,vazioT=o.vazio||'Sem arrecadação',semT=o.semLeg||'Sem CFEM';
 const fs=g.features||[];if(!fs.length)return '';const pol=f=>B.polysOf(f.geometry);
 const all=fs.flatMap(f=>pol(f).flat()),b=[Infinity,Infinity,-Infinity,-Infinity];all.forEach(r=>r.forEach(c=>{b[0]=Math.min(b[0],c[0]);b[1]=Math.min(b[1],c[1]);b[2]=Math.max(b[2],c[0]);b[3]=Math.max(b[3],c[1])}));
 const W=640,H=440,k=Math.cos((b[1]+b[3])/2*Math.PI/180),s=Math.min((W-20)/((b[2]-b[0])*k),(H-20)/(b[3]-b[1])),ox=(W-(b[2]-b[0])*k*s)/2,oy=(H-(b[3]-b[1])*s)/2;
 const P=c=>(ox+(c[0]-b[0])*k*s).toFixed(1)+' '+(oy+(b[3]-c[1])*s).toFixed(1);
 const vals=[...por.values()].map(o=>o.v).filter(v=>v>0).sort((a,b)=>a-b),q=[.2,.4,.6,.8].map(p=>vals[Math.floor(p*(vals.length-1))]||0);
 const CORES=o.cores||['#e8f1e9','#b9d9bf','#7fb98b','#3f8f58','#1f6b45','#12392a'];
 const cor=v=>!v?'#f4f1ea':v<=q[0]?CORES[1]:v<=q[1]?CORES[2]:v<=q[2]?CORES[3]:v<=q[3]?CORES[4]:CORES[5];
 return '<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="'+E(o.label||'Mapa coroplético da CFEM por município')+'">'+fs.map(f=>{const id=String(f.properties.codarea),ob=por.get(id)||por.get(id.slice(0,6));return '<path d="'+pol(f).map(p=>p.map(r=>'M'+r.map(P).join('L')+'Z').join('')).join('')+'" fill="'+cor(ob?.v)+'" stroke="#fff" stroke-width=".4"><title>'+E(ob?nice(ob.n)+': '+fmtV(ob.v):vazioT)+'</title></path>'}).join('')+'</svg>'+
  '<div class="legendrow">'+[semT,'até '+fmtL(q[0]),'até '+fmtL(q[1]),'até '+fmtL(q[2]),'até '+fmtL(q[3]),'acima'].map((t,i)=>'<span><i style="background:'+(i?CORES[i]:'#f4f1ea')+'"></i>'+E(t)+'</span>').join('')+'</div>'}

/* ---------- No perfil de cada commodity: preço e produção × exportação ---------- */
document.addEventListener('igcommodity',async ev=>{
 const n=ev.detail,grid=$('commContent')?.querySelector('.commgrid2');if(!grid)return;
 const [P,amb,cxs]=await Promise.all([getJSON('economia/precos.json').catch(()=>null),getJSON('indicadores/amb_bruta.json.gz').catch(()=>null),Promise.all([2024,2025,2026].map(a=>getJSON('economia/comex-'+a+'.json',{raw:false}).catch(()=>null)))]);
 if(!grid.isConnected)return;
 const s=P?.series?.[n];
 if(s&&s.dados.length){const d=s.dados.filter(x=>x[0]>=String(new Date().getFullYear()-10));grid.insertAdjacentHTML('afterbegin',B.card('Preço internacional · '+s.serie,B.lineChart(d.map(x=>[mes(x[0]),x[1]]),{fmt:usd,fmtAxis:x=>nfc(x)}),{wide:true,note:'Banco Mundial (Pink Sheet), '+s.unid+'. Último: '+usd(d.at(-1)[1])+' em '+mes(d.at(-1)[0])+'.'}))}
 const prod=amb&&AMB[n]?(()=>{const m=new Map();amb.dados.filter(x=>AMB[n].includes(x[2])).forEach(x=>m.set(x[1],(m.get(x[1])||0)+x[4]));return [...m].sort((a,b)=>a[0]-b[0])})():[];
 const un=amb&&AMB[n]?(amb.dados.find(x=>AMB[n].includes(x[2]))?.[3]||'t'):'t';
 const exp=cxs.filter(Boolean).map(cx=>{const e=exportacao(cx,n);return e?[cx.ano,e.kg/1000,cx.meses]:null}).filter(Boolean);
 if(prod.length||exp.length)grid.insertAdjacentHTML('beforeend',B.card('Produção × exportação',duplo(prod,exp,un),{wide:true,note:'Produção bruta declarada à ANM (AMB) e toneladas exportadas (Comex Stat, posições SH4 '+(SH4[n]||[]).join(', ')+'). Produção bruta é minério extraído; exportação é o produto embarcado, por isso os números não se comparam um a um. * ano parcial.'}));
});
function duplo(prod,exp,un){
 const anos=[...new Set([...prod.map(x=>+x[0]),...exp.map(x=>+x[0])])].sort();if(!anos.length)return '';
 const max=Math.max(1,...prod.map(x=>x[1]),...(un==='t'?exp.map(x=>x[1]):[]));const W=640,H=240,l=56,r=12,t=14,bt=34,cw=(W-l-r)/anos.length;
 const y=v=>t+(H-t-bt)*(1-v/max),X=i=>l+cw*i+cw/2;
 const linha=(arr,cor,lbl)=>{const pts=arr.map(([a,v])=>[X(anos.indexOf(+a)),y(v)]);return pts.length?'<polyline fill="none" stroke="'+cor+'" stroke-width="2.5" points="'+pts.map(p=>p.join(',')).join(' ')+'"/>'+pts.map((p,i)=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="3.5" fill="'+cor+'"><title>'+E(lbl+' '+arr[i][0]+': '+nfc(arr[i][1])+' t')+'</title></circle>').join(''):''};
 return '<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="Produção e exportação por ano">'+[0,.5,1].map(f=>'<line x1="'+l+'" x2="'+(W-r)+'" y1="'+y(max*f)+'" y2="'+y(max*f)+'" stroke="#e4dfd5"/><text x="'+(l-6)+'" y="'+(y(max*f)+4)+'" text-anchor="end" font-size="11" fill="#5b6660">'+nfc(max*f)+'</text>').join('')+
  anos.map((a,i)=>'<text x="'+X(i)+'" y="'+(H-12)+'" text-anchor="middle" font-size="11" fill="#5b6660">'+a+(exp.find(x=>+x[0]===a&&x[2]<12)?'*':'')+'</text>').join('')+
  (un==='t'||!prod.length?linha(prod.map(x=>[x[0],x[1]]),'#1f6b45','Produção'):'')+linha(exp.map(x=>[x[0],x[1]]),'#b5652b','Exportação')+'</svg>'+
  '<div class="legendrow"><span><i style="background:#1f6b45"></i>Produção bruta ('+E(un)+')'+(un!=='t'&&prod.length?' — em '+E(un)+', fora da escala':'')+'</span><span><i style="background:#b5652b"></i>Exportação (t)</span></div>'}

const nomesIBGE=new Map();
function municipiosIBGE(uf){if(nomesIBGE.has(uf))return nomesIBGE.get(uf);const p=fetch('https://servicodados.ibge.gov.br/api/v1/localidades/estados/'+uf+'/municipios',{signal:AbortSignal.timeout(30000)}).then(r=>{if(!r.ok)throw Error('IBGE');return r.json()}).then(l=>{const m=new Map();l.forEach(x=>m.set(normMun(x.nome),String(x.id)));return m});nomesIBGE.set(uf,p);p.catch(()=>nomesIBGE.delete(uf));return p}
const normMun=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s*\([A-Z]{2}\)\s*$/,'').replace(/[^A-Z0-9]+/g,' ').trim();
window.IntegraMercado={render,getJSON,malha,coropletico,municipiosIBGE,normMun};
})();
