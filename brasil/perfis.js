/* IntegraGeo Brasil · Perfis: minerais críticos e estratégicos, commodities e municípios, no Brasil ou em cada estado. */
(function(){
'use strict';
const B=IntegraBR,E=B.esc;
const G=(p,o)=>window.IntegraMercado.getJSON(p,o);
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s*\([A-Z]{2}\)\s*$/,'').trim();
const brl=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format(c/100);
const brlFull=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0}).format(c/100);
const compact=n=>new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(n);
const TITULO=/^(CONCESSÃO DE LAVRA|LAVRA GARIMPEIRA|LICENCIAMENTO|REGISTRO DE EXTRAÇÃO|MANIFESTO DE MINA)$/;
const DESTAQUE=['Terras raras','Lítio','Nióbio','Grafita','Níquel','Cobre','Cobalto','Manganês','Tântalo','Titânio','Estanho','Tungstênio','Vanádio','Fosfato','Potássio','Ouro','Ferro','Alumínio','Calcário','Diamante'];
let escopo=null,sel=null,busca='',buscaMun='',primeira=true;
const ufNome=u=>manifest?.ufs?.[u]?.nome||u;
const cont=()=>$('profileContent');
const featCache=new Map();
function feats(uf){if(typeof current!=='undefined'&&current===uf&&Array.isArray(all)&&all.length)return Promise.resolve(all);if(!featCache.has(uf)){const p=G('dados/'+uf+'.json.gz',{raw:false}).then(d=>d.features||[]);featCache.set(uf,p);p.catch(()=>featCache.delete(uf))}return featCache.get(uf)}
const mesLbl=(a,m)=>String(m).padStart(2,'0')+'/'+String(a).slice(2);
function h32(t){let h=0;for(const ch of t){h=(Math.imul(h,31)+ch.codePointAt(0))>>>0}return h%32}
const CALOR=['#fbeee0','#f6d2ad','#eeaa6e','#e07b2e','#b4541a','#6e2f0c'];
async function mapaCalor(id,uf,contagem,label){
 const M=window.IntegraMercado;
 try{const [g,ids]=await Promise.all([M.malha(uf),M.municipiosIBGE(uf)]);const por=new Map();for(const [m,n] of contagem){const k=ids.get(M.normMun(m));if(k)por.set(k,{n:m.replace(/\s*\([A-Z]{2}\)$/,''),v:n})}
  const box=$(id);if(!box)return;box.innerHTML=M.coropletico(g,por,{fmt:v=>nf(v)+' processos',fmtLeg:v=>nf(Math.round(v)),vazio:'Sem processo',semLeg:'Nenhum',label,cores:CALOR})+'<p class="mut small">Cor mais forte = mais processos. Passe o mouse (ou toque) num município para ver o número.</p>'}
 catch{const box=$(id);if(box)box.innerHTML='<p class="mut small">Os limites municipais do IBGE não responderam agora. Tente de novo em instantes.</p>'}}
const contaMun=(fs,uf)=>{const m=new Map();fs.forEach(f=>(f.properties.mun||[]).forEach(x=>{if(x.endsWith('('+uf+')'))m.set(x,(m.get(x)||0)+1)}));return m};
const anoRef=()=>String(new Date().getFullYear()-1);

function render(){
 if(!manifest){setText('profileSubtitle','Aguardando a base nacional.');return}
 if(primeira){primeira=false;const q=new URLSearchParams(location.search),p=q.get('perfil');if(escopo===null)escopo=q.get('uf')||current||'';if(p){const [t,...r]=p.split(':');sel={t,k:r.join(':')}}}
 if(escopo===null)escopo=current||'';
 if(sel)return abrir(sel.t,sel.k);
 inicio();
}
function seletor(){
 return '<div class="pfbar"><label class="label" for="pfUF">Recorte</label><select class="input" id="pfUF"><option value="">Brasil – todos os estados</option>'+Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome)).map(([u,o])=>'<option value="'+u+'"'+(u===escopo?' selected':'')+'>'+E(o.nome)+'</option>').join('')+'</select></div>';
}
function bindSel(){$('pfUF').onchange=()=>{escopo=$('pfUF').value;sel=null;url();render()}}
function url(){try{const u=new URL(location.href);u.searchParams.set('view','profile');escopo?u.searchParams.set('uf',escopo):u.searchParams.delete('uf');sel?u.searchParams.set('perfil',sel.t+':'+sel.k):u.searchParams.delete('perfil');history.replaceState(null,'',u)}catch{}}

async function inicio(){
 setText('profileSubtitle',(escopo?ufNome(escopo):'Brasil')+' · base SIGMINE de '+brdate(manifest.base_anm));
 cont().innerHTML=seletor()+'<p class="mut">'+(escopo?'Carregando os processos de '+E(ufNome(escopo))+'… (na primeira vez pode levar alguns segundos)':'Carregando…')+'</p>';bindSel();
 const d=await G('dados/commodities.json',{raw:false});let fs=null;
 if(escopo){try{fs=await feats(escopo)}catch{cont().innerHTML=seletor()+'<p class="notice">Não foi possível carregar os processos de '+E(ufNome(escopo))+' agora.</p>';bindSel();return}}
 const C=Object.entries(d.commodities);
 const contagem=new Map();
 if(fs){const idx=new Map();C.forEach(([n,c])=>c.subs.forEach(([s])=>idx.set(s,n)));fs.forEach(f=>{const n=idx.get(f.properties.subs);if(n)contagem.set(n,(contagem.get(n)||0)+1)})}
 else C.forEach(([n,c])=>contagem.set(n,c.total));
 const card=([n,c])=>{const v=contagem.get(n)||0;return '<button class="pfcard'+(v?'':' zero')+'" data-sub="'+E(n)+'"><b>'+E(n)+'</b>'+(c.critico===true||c.classe==='criticos'?'<em class="crit">Crítico</em>':'')+'<small>'+nf(v)+' processos</small></button>'};
 const crit=C.filter(([n,c])=>(c.critico===true||c.classe==='criticos')&&(contagem.get(n)||0)>0).sort((a,b)=>(contagem.get(b[0])||0)-(contagem.get(a[0])||0));
 const top=C.filter(([n])=>!crit.some(x=>x[0]===n)).sort((a,b)=>(contagem.get(b[0])||0)-(contagem.get(a[0])||0)).slice(0,12);
 const critN=new Set(crit.map(x=>x[0]));const critUF={};C.forEach(([n,c])=>{if(c.critico===true||c.classe==='criticos')Object.entries(c.ufs||{}).forEach(([u,v])=>critUF[u]=(critUF[u]||0)+v)});
 let muns=[];if(fs){const m=new Map();fs.forEach(f=>(f.properties.mun||[]).forEach(x=>{if(x.endsWith('('+escopo+')'))m.set(x,(m.get(x)||0)+1)}));muns=[...m].sort((a,b)=>a[0].localeCompare(b[0],'pt'))}
 cont().innerHTML=seletor()+
  '<p class="mut">Resumos prontos para apresentar e compartilhar, com link próprio e versão para imprimir. Escolha o recorte (Brasil ou um estado) e abra o perfil de um mineral ou de um município.</p>'+
  '<div class="pftools"><a class="button" href="carteira.html">Carteira de processos · painel de risco</a><a class="button" href="demo.html">Dossiê demonstrativo</a></div>'+
  '<h3 class="pfh">Minerais críticos e estratégicos</h3><div class="pfgrid">'+crit.map(card).join('')+'</div>'+
  (escopo==='GO'?'<section class="indicator-chart wide amic"><h3 class="sectiontitle">Política estadual de minerais críticos (AMIC/GO)</h3><p>Goiás criou a Autoridade Estadual de Minerais Críticos (Lei 23.597/2025) e regulamentou em junho de 2026 o credenciamento de empreendimentos e as Zonas Especiais de Minerais Críticos (Decreto 10.921/2026). As zonas serão delimitadas por ato do governador depois de estudos técnicos; até agora o governo não publicou os polígonos nem a lista de empreendimentos credenciados. Assim que forem publicados, entram aqui como camada e filtro.</p><div class="row"><button class="button primary" id="amicMapa">Ver no mapa os processos de minerais críticos de Goiás</button><a class="button" href="https://goias.gov.br/governo/autoridade-estadual-de-minerais-criticos-do-estado-de-goias-amic-go/" target="_blank" rel="noopener">Página oficial da AMIC/GO ↗</a></div></section>':'')+
  (escopo?'<h3 class="pfh">Onde estão os minerais críticos em '+E(ufNome(escopo))+'</h3><section class="indicator-chart wide"><div id="pfCalorCrit"><p class="mut small">Carregando o mapa de calor…</p></div></section>':'<h3 class="pfh">Onde estão os minerais críticos no Brasil</h3><section class="indicator-chart wide">'+B.ufMap(states,critUF,{fmt:x=>nf(x)+' processos de minerais críticos'})+'<p class="mut small">Escolha um estado no recorte para ver o mapa de calor por município.</p></section>')+
  '<h3 class="pfh">Comparar lado a lado</h3><section class="indicator-chart wide pfcmp"><div class="pfcmprow"><label class="label" for="cmpT">Comparar</label><select class="input" id="cmpT"><option value="sub">Duas commodities</option>'+(escopo?'<option value="mun">Dois municípios</option>':'')+'</select></div><div class="pfcmprow"><label class="label" for="cmpA">Primeiro</label><select class="input" id="cmpA"></select></div><div class="pfcmprow"><label class="label" for="cmpB">Segundo</label><select class="input" id="cmpB"></select></div><button class="button primary" id="cmpGo">Comparar</button><p class="mut small" id="cmpMsg" role="status">'+(escopo?'':'Para comparar municípios, escolha um estado no recorte.')+'</p></section>'+
  '<h3 class="pfh">Principais commodities '+(escopo?'em '+E(ufNome(escopo)):'do Brasil')+'</h3><div class="pfgrid">'+top.map(card).join('')+'</div>'+
  '<h3 class="pfh">Todas as commodities</h3><input class="input" id="pfQ" type="search" placeholder="Buscar commodity (ex.: lítio, granito, água mineral)" value="'+E(busca)+'"><div class="pfgrid" id="pfTodas"></div>'+
  '<h3 class="pfh">Municípios</h3>'+(escopo?'<input class="input" id="pfMQ" type="search" placeholder="Buscar município de '+E(ufNome(escopo))+'" value="'+E(buscaMun)+'"><div class="pfmuns" id="pfMuns"></div>':'<p class="mut">Escolha um estado no recorte acima para ver o perfil de cada município.</p>');
 bindSel();
 const todas=()=>{const q=norm(busca);$('pfTodas').innerHTML=C.filter(([n,c])=>(contagem.get(n)||0)>0).filter(([n,c])=>!q||norm(n+' '+c.subs.map(s=>s[0]).join(' ')).includes(q)).sort((a,b)=>(contagem.get(b[0])||0)-(contagem.get(a[0])||0)).map(card).join('');bindCards()};
 const lm=()=>{if(!$('pfMuns'))return;const q=norm(buscaMun);$('pfMuns').innerHTML=muns.filter(([m])=>!q||norm(m).includes(q)).map(([m,n])=>'<button data-mun="'+E(m)+'"><span>'+E(m.replace(/\s*\([A-Z]{2}\)$/,''))+'</span><small>'+nf(n)+'</small></button>').join('')||'<p class="mut">Nenhum município encontrado.</p>';$('pfMuns').querySelectorAll('[data-mun]').forEach(b=>b.onclick=()=>{sel={t:'mun',k:b.dataset.mun};url();abrir('mun',b.dataset.mun)})};
 const bindCards=()=>cont().querySelectorAll('[data-sub]').forEach(b=>b.onclick=()=>{sel={t:'sub',k:b.dataset.sub};url();abrir('sub',b.dataset.sub);window.scrollTo?.(0,0)});
 let t;$('pfQ').oninput=()=>{clearTimeout(t);t=setTimeout(()=>{busca=$('pfQ').value;todas()},200)};
 if($('pfMQ'))$('pfMQ').oninput=()=>{clearTimeout(t);t=setTimeout(()=>{buscaMun=$('pfMQ').value;lm()},200)};
 todas();lm();bindCards();
 if($('amicMapa'))$('amicMapa').onclick=()=>{const subs=new Set();crit.forEach(([n,c])=>c.subs.forEach(([x])=>subs.add(x)));showView('explore');window.setCommodityFilter?.('Minerais críticos',subs,'GO')};
 if(fs){const idx=new Map();C.forEach(([n,c])=>{if(critN.has(n))c.subs.forEach(([s])=>idx.set(s,n))});mapaCalor('pfCalorCrit',escopo,contaMun(fs.filter(f=>idx.has(f.properties.subs)),escopo),'Mapa de calor dos processos de minerais críticos por município')}
 else cont().querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.onclick=()=>{escopo=p.dataset.uf;url();inicio()});
 const opts=()=>{const t=$('cmpT').value;const lista=t==='mun'?muns.map(([m,n])=>[m,n]):C.filter(([n])=>(contagem.get(n)||0)>0).map(([n])=>[n,contagem.get(n)]);
  lista.sort((x,y)=>String(x[0]).localeCompare(String(y[0]),'pt-BR'));
  const html=lista.map(([v,n])=>'<option value="'+E(v)+'">'+E(v)+(typeof n==='number'?' ('+nf(n)+')':'')+'</option>').join('');
  $('cmpA').innerHTML='<option value="">'+(t==='mun'?'Escolha um município':'Escolha uma commodity')+'</option>'+html;$('cmpB').innerHTML=$('cmpA').innerHTML;setText('cmpMsg','')};
 $('cmpT').onchange=opts;opts();
 $('cmpGo').onclick=()=>{const t=$('cmpT').value,a=$('cmpA').value.trim(),b=$('cmpB').value.trim();const ok=v=>t==='mun'?muns.some(([m])=>m===v):!!d.commodities[v];
  if(!ok(a)||!ok(b)){setText('cmpMsg','Escolha os dois itens nas listas.');return}if(a===b){setText('cmpMsg','Escolha dois itens diferentes.');return}
  sel={t:'cmp',k:t+':'+a+'|'+t+':'+b};url();abrir('cmp',sel.k);window.scrollTo?.(0,0)};
}

async function abrir(tipo,chave){
 cont().innerHTML=seletor()+'<p class="mut">Montando o perfil…</p>';bindSel();
 try{tipo==='cmp'?await comparar(chave):tipo==='mun'?await perfilMun(chave):await perfilSub(chave)}catch(e){cont().innerHTML=seletor()+'<p class="notice">Não foi possível montar o perfil agora ('+E(e.message)+').</p><button class="button" id="pfVolta">← Perfis</button>';bindSel();$('pfVolta').onclick=voltar}
}
function voltar(){sel=null;url();inicio()}
const resumo=(fs)=>{const t=new Set();let area=0,tit=0;fs.forEach(f=>{const p=f.properties;t.add(p.tit);area+=p.area||0;if(TITULO.test(p.fase))tit++});return {n:fs.length,area,tit,titulares:t.size}};
const conta=(fs,fn,max=10)=>{const m=new Map();fs.forEach(f=>[].concat(fn(f.properties)).forEach(v=>{if(v)m.set(v,(m.get(v)||0)+1)}));return [...m].sort((a,b)=>b[1]-a[1]).slice(0,max)};
function ambiente(fs,sob){
 if(!sob)return '';let prot=0,urb=0,det=0,cav=0;const tipos={ucpi:0,ucus:0,ti:0,quil:0,assent:0};
 fs.forEach(f=>{const p=f.properties.p,l=(sob.proc?.[p]||[]).filter(([,pc])=>pc>=1);if(l.length){prot++;new Set(l.map(([i])=>sob.areas[i][0]==='uc'?(/integral/i.test(sob.areas[i][2]||'')?'ucpi':'ucus'):sob.areas[i][0])).forEach(x=>tipos[x]=(tipos[x]||0)+1)}if(sob.urb?.[p])urb++;if(sob.deter?.[p])det++;const d=sob.dist?.[p];if(d&&d[0]!=null&&d[0]<=1)cav++});
 const linhas=[['Tocam UC de proteção integral',tipos.ucpi],['Tocam UC de uso sustentável (APA etc.)',tipos.ucus],['Tocam terra indígena',tipos.ti],['Tocam território quilombola',tipos.quil],['Tocam assentamento',tipos.assent],['Sobre área urbana',urb],['Com alerta DETER de mineração',det],['Com caverna a até 1 km',cav]].filter(x=>x[1]);
 return B.card('Checagem ambiental dos processos',linhas.length?'<ul class="pfamb">'+linhas.map(([t,v])=>'<li><span>'+E(t)+'</span><b>'+nf(v)+'</b><i style="--w:'+Math.max(2,v/fs.length*100)+'%"></i><small>'+(v/fs.length*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% dos processos</small></li>').join('')+'</ul>':'<p class="mut">Nenhum processo com sobreposição nas camadas oficiais.</p>',{note:nf(prot)+' de '+nf(fs.length)+' processos tocam (em pelo menos 1% da área) alguma área protegida ou assentamento. Cruzamento automático; confirme nos órgãos.'})}
function botoes(extra=''){return '<div class="row pfacts"><button class="button primary" id="pfMapa">Ver os processos no mapa</button><button class="button" id="pfCSV">Baixar planilha</button><button class="button" id="pfLink">Copiar link do perfil</button><button class="button" id="pfPrint">Imprimir / salvar PDF</button>'+extra+'</div>'}
function bindComuns(nome,fs,mapa){
 $('pfVolta').onclick=voltar;$('pfMapa').onclick=mapa;
 $('pfLink').onclick=()=>navigator.clipboard?.writeText(location.href).then(()=>window.igToast?.('Link do perfil copiado.'));
 $('pfPrint').onclick=()=>B.printDoc('Perfil · '+nome+' · IntegraGeo',$('pfDoc').innerHTML.replace(/<button[^>]*>.*?<\/button>/g,''));
 $('pfCSV').onclick=async()=>{let lista=fs;if(!lista){window.igToast?.('Escolha um estado no recorte para baixar a lista de processos.');return}
  const esc=v=>{const s=String(v??'');return /[";\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
  const body=[['Processo','Titular','Fase','Substância','Uso','Ano','Área (ha)','Municípios'],...lista.map(f=>{const p=f.properties;return [p.p,p.tit,nice(p.fase),nice(p.subs),p.uso,p.ano,p.area,(p.mun||[]).join(', ')]})].map(r=>r.map(esc).join(';')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}));a.download='perfil-'+norm(nome).toLowerCase().replace(/[^a-z0-9]+/g,'-')+(escopo?'-'+escopo:'')+'.csv';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)};
}

async function cfemSub(c,nome){
 if(!escopo)return c.cfem;let serie=Object.keys(c.cfem_uf||{}).sort().map(a=>[a,c.cfem_uf[a]?.[escopo]||0]);
 try{const cf=await G('indicadores/cfem-'+escopo+'.json.gz');const alvo=new Set(c.subs.map(s=>norm(s[0])).concat([norm(nome)]));const m=new Map();(cf.sub||[]).forEach(x=>{const s=norm(x[1]);if(alvo.has(s)||[...alvo].some(a=>a.length>3&&(s.startsWith(a+' ')||s.endsWith(' '+a))))m.set(x[0],(m.get(x[0])||0)+x[2])});if(m.size)serie=[...m].sort((a,b)=>a[0].localeCompare(b[0]))}catch{}
 return serie}
const graficoCfem=(serie,ano)=>serie.some(x=>x[1]>0)?B.columnChart(serie,{fmt:brlFull,fmtAxis:brl,highlight:ano}):'<p class="mut">Sem arrecadação de CFEM registrada.</p>';
async function perfilSub(nome){
 const d=await G('dados/commodities.json',{raw:false}),c=d.commodities[nome];if(!c)throw Error('commodity não encontrada');
 const subs=new Set(c.subs.map(s=>s[0]));const ano=anoRef();
 const [fs,sob,P]=await Promise.all([escopo?feats(escopo).then(l=>l.filter(f=>subs.has(f.properties.subs))):Promise.resolve(null),window.IntegraAmbiente?.sob?.().catch(()=>null),G('economia/precos.json').catch(()=>null)]);
 const r=fs?resumo(fs):{n:c.total,area:c.area,tit:c.titulos,titulares:null};
 const serie=await cfemSub(c,nome);
 const cfAno=(serie.find(x=>x[0]===ano)||[ano,0])[1],cfPrev=(serie.find(x=>+x[0]===+ano-1)||[0,0])[1];
 const fases=fs?conta(fs,p=>p.fase,20):Object.entries(c.fases).sort((a,b)=>b[1]-a[1]);
 const muns=fs?conta(fs,p=>(p.mun||[]).filter(m=>m.endsWith('('+escopo+')')),12):c.municipios.slice(0,12);
 const tits=fs?conta(fs,p=>p.tit,10):c.titulares.slice(0,10);
 const preco=P?.series?.[nome];
 const crit=c.critico===true||c.classe==='criticos';
 cont().innerHTML=seletor()+'<div id="pfDoc"><button class="button" id="pfVolta">← Perfis</button><span class="eyebrow">Perfil da commodity'+(crit?' · mineral crítico':'')+'</span><h2 class="pftit">'+E(nome)+(escopo?' em '+E(ufNome(escopo)):' no Brasil')+'</h2>'+
  '<p class="mut small">Substâncias da ANM incluídas: '+E(c.subs.slice(0,8).map(s=>nice(s[0])).join(', '))+(c.subs.length>8?'…':'')+'</p>'+
  B.kpis([{main:true,label:'Processos minerários',value:nf(r.n),note:escopo?((r.n/Math.max(1,c.total))*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% do Brasil':nf(Object.keys(c.ufs).length)+' estados'},{label:'Títulos de lavra',value:nf(r.tit),note:'concessão, licença, PLG ou registro'},{label:'Área requerida',value:compact(r.area)+' ha'},{label:'CFEM '+ano,value:brl(cfAno),delta:cfPrev?(cfAno/cfPrev-1)*100:null,deltaLabel:'vs '+(+ano-1)}])+
  botoes()+
  '<div class="commgrid2">'+
  B.card('Arrecadação de CFEM por ano'+(escopo?' · '+ufNome(escopo):''),B.columnChart(serie.filter(x=>+x[0]>=2005),{fmt:brlFull,fmtAxis:brl,highlight:ano}),{wide:true,note:'Valores nominais (ANM). O ano corrente pode estar incompleto.'})+
  (preco?B.card('Preço internacional · '+preco.serie,B.lineChart(preco.dados.slice(-60).map(x=>[x[0].slice(5,7)+'/'+x[0].slice(2,4),x[1]]),{fmt:v=>'US$ '+v.toLocaleString('pt-BR',{maximumFractionDigits:2}),fmtAxis:compact}),{wide:true,note:'Banco Mundial, '+preco.unid+', últimos 5 anos.'}):'')+
  '<section class="indicator-chart"><h3 class="sectiontitle">Fases dos processos</h3>'+(window.IntegraCommodities?.phaseDonut?IntegraCommodities.phaseDonut(fases,fases.reduce((a,x)=>a+x[1],0)):B.barList(fases.map(([k,v])=>[nice(k),v]),{fmt:nf}))+'</section>'+
  (escopo?'<section class="indicator-chart"><h3 class="sectiontitle">Mapa de calor por município</h3><div id="pfCalorSub"><p class="mut small">Carregando…</p></div></section>':'')+
  (escopo?'':B.card('Processos por estado',B.ufMap(states,c.ufs,{fmt:x=>nf(x)+' processos'}),{note:'Clique num estado para ver o perfil só dele.'}))+
  B.card('Municípios com mais processos',B.barList(muns,{fmt:nf,max:12}))+
  B.card('Principais titulares',B.barList(tits,{fmt:nf,max:10}))+
  (fs?ambiente(fs,sob):'')+
  '</div><p class="mut small">Fontes: ANM (SIGMINE de '+brdate(manifest.base_anm)+', CFEM), Banco Mundial e camadas oficiais. Processo minerário não é necessariamente mina em operação.</p></div>';
 bindSel();
 cont().querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.onclick=()=>{if(c.ufs[p.dataset.uf]){escopo=p.dataset.uf;url();abrir('sub',nome)}});
 if(fs)mapaCalor('pfCalorSub',escopo,contaMun(fs,escopo),'Mapa de calor de '+nome+' por município');
 const ufMapa=escopo||Object.entries(c.ufs).sort((a,b)=>b[1]-a[1])[0]?.[0];
 bindComuns(nome,fs,()=>{showView('explore');window.setCommodityFilter?.(nome,subs,ufMapa)});
}

async function perfilMun(mun){
 if(!escopo)throw Error('escolha um estado');
 const all=await feats(escopo),fs=all.filter(f=>(f.properties.mun||[]).includes(mun));const ano=anoRef(),nome=mun.replace(/\s*\([A-Z]{2}\)$/,'');
 const [cf,sob,d]=await Promise.all([G('indicadores/cfem-'+escopo+'.json.gz').catch(()=>null),window.IntegraAmbiente?.sob?.().catch(()=>null),G('dados/commodities.json',{raw:false})]);
 const alvo=norm(nome),serieM=new Map();(cf?.mun||[]).forEach(x=>{if(norm(x[2])===alvo)serieM.set(x[0],(serieM.get(x[0])||0)+x[3])});
 const serie=[...serieM].sort((a,b)=>a[0].localeCompare(b[0]));const cfAno=serieM.get(ano)||0,cfPrev=serieM.get(String(+ano-1))||0;
 const totUF=(cf?.mun||[]).filter(x=>x[0]===ano).reduce((a,x)=>a+x[3],0);
 const idx=new Map();Object.entries(d.commodities).forEach(([n,c])=>c.subs.forEach(([s])=>idx.set(s,n)));
 const comms=conta(fs,p=>idx.get(p.subs)||nice(p.subs),12),r=resumo(fs);
 const rank=(()=>{const m=new Map();(cf?.mun||[]).filter(x=>x[0]===ano).forEach(x=>m.set(norm(x[2]),(m.get(norm(x[2]))||0)+x[3]));const l=[...m].sort((a,b)=>b[1]-a[1]);const i=l.findIndex(x=>x[0]===alvo);return i>=0?i+1:null})();
 cont().innerHTML=seletor()+'<div id="pfDoc"><button class="button" id="pfVolta">← Perfis</button><span class="eyebrow">Perfil mineral do município</span><h2 class="pftit">'+E(nome)+' · '+E(ufNome(escopo))+'</h2>'+
  B.kpis([{main:true,label:'Processos minerários',value:nf(r.n),note:((r.n/Math.max(1,all.length))*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% do estado'},{label:'Títulos de lavra',value:nf(r.tit),note:'concessão, licença, PLG ou registro'},{label:'Titulares',value:nf(r.titulares),note:'empresas e pessoas'},{label:'CFEM '+ano,value:brl(cfAno),delta:cfPrev?(cfAno/cfPrev-1)*100:null,deltaLabel:'vs '+(+ano-1),note:rank?rank+'º do estado · '+(totUF?((cfAno/totUF)*100).toLocaleString('pt-BR',{maximumFractionDigits:1}):'0')+'% da CFEM estadual':''}])+
  botoes()+
  '<div class="commgrid2">'+
  (serie.length?B.card('Arrecadação de CFEM por ano',B.columnChart(serie,{fmt:brlFull,fmtAxis:brl,highlight:ano}),{wide:true,note:'Valores nominais (ANM). Pela lei, cerca de 60% fica com o município produtor.'}):B.card('Arrecadação de CFEM','<p class="mut">Sem arrecadação de CFEM registrada para este município.</p>'))+
  '<section class="indicator-chart"><h3 class="sectiontitle">Fases dos processos</h3>'+(window.IntegraCommodities?.phaseDonut?IntegraCommodities.phaseDonut(conta(fs,p=>p.fase,20),fs.length):'')+'</section>'+
  B.card('Commodities',B.barList(comms,{fmt:nf,max:12}))+
  B.card('Principais titulares',B.barList(conta(fs,p=>p.tit,10),{fmt:nf,max:10}))+
  ambiente(fs,sob)+
  '<section class="indicator-chart wide" id="pfHist"><h3 class="sectiontitle">Histórico mês a mês</h3><p class="mut small">Carregando…</p></section>'+
  '</div><p class="mut small">Fontes: ANM (SIGMINE de '+brdate(manifest.base_anm)+', CFEM) e camadas oficiais. Processos que tocam mais de um município aparecem em todos eles.</p></div>';
 bindSel();
 bindComuns(nome,fs,()=>{pendingParams=new URLSearchParams({municipio:mun});showView('explore');openUF(escopo)});
 historicoMun(mun,fs,cf,alvo);
}
async function historicoMun(mun,fs,cf,alvo){
 const uf=escopo,box=()=>$('pfHist');
 const anos=conta(fs,p=>p.ano>=1990?String(p.ano):null,60).sort((a,b)=>a[0].localeCompare(b[0]));
 const cod=new Set((cf?.mun||[]).filter(x=>norm(x[2])===alvo).map(x=>x[1]));
 const mm=new Map();(cf?.munmes||[]).forEach(x=>{if(cod.has(x[2])){const k=x[0]+'-'+String(x[1]).padStart(2,'0');mm.set(k,(mm.get(k)||0)+x[3])}});
 const cfm=[...mm].sort((a,b)=>a[0].localeCompare(b[0])).slice(-36).map(([k,v])=>[mesLbl(k.slice(0,4),k.slice(5)),v]);
 let h=null;try{h=await G('historico/'+uf+'.json.gz')}catch{}
 const ativos=h?Object.entries(h.meses).map(([k,o])=>[mesLbl(k.slice(0,4),k.slice(5)),o.mun?.[mun]||0]):[];
 if(!box())return;
 box().innerHTML='<h3 class="sectiontitle">Histórico mês a mês</h3><div class="commgrid2">'+
  B.card('CFEM arrecadada por mês',cfm.length?B.columnChart(cfm,{fmt:brlFull,fmtAxis:brl}):'<p class="mut">'+(cf?.munmes?'Sem arrecadação mensal registrada nos últimos 3 anos.':'O detalhamento mensal da CFEM entra na próxima atualização do robô de indicadores.')+'</p>',{note:'Últimos 36 meses, valores nominais (ANM).'})+
  B.card('Processos ativos no município, mês a mês',ativos.length?B.columnChart(ativos,{fmt:v=>nf(v)+' processos',fmtAxis:nf}):'<p class="mut">Histórico ainda não disponível.</p>',{note:'Foto da base SIGMINE no fim de cada mês. O histórico começou em dezembro de 2026 e cresce a cada mês.'})+
  (anos.length>1?B.card('Novos processos por ano de protocolo',B.columnChart(anos,{fmt:v=>nf(v)+' processos',fmtAxis:nf}),{wide:true,note:'Ano do número do processo na ANM, só dos processos que continuam ativos hoje.'}):'')+'</div>';
}

/* ---------- Comparar lado a lado ---------- */
async function metricas(t,k){
 const ano=anoRef();
 if(t==='sub'){
  const d=await G('dados/commodities.json',{raw:false}),c=d.commodities[k];if(!c)throw Error(k+' não encontrada');const subs=new Set(c.subs.map(s=>s[0]));
  const fs=escopo?(await feats(escopo)).filter(f=>subs.has(f.properties.subs)):null;const r=fs?resumo(fs):{n:c.total,area:c.area,tit:c.titulos,titulares:Object.keys(c.titulares||{}).length||null};
  const serie=await cfemSub(c,k);
  const fases=fs?conta(fs,p=>p.fase,20):Object.entries(c.fases).sort((a,b)=>b[1]-a[1]);
  const top=fs?conta(fs,p=>(p.mun||[]).filter(m=>m.endsWith('('+escopo+')')),3):c.municipios.slice(0,3);
  return {nome:k,tipo:'Commodity',fs,r,serie,fases,top,topLbl:'Municípios com mais processos',ano}}
 const uf=(k.match(/\(([A-Z]{2})\)$/)||[])[1]||escopo;const all=await feats(uf),fs=all.filter(f=>(f.properties.mun||[]).includes(k));const nome=k.replace(/\s*\([A-Z]{2}\)$/,''),alvo=norm(nome);
 const [cf,d]=await Promise.all([G('indicadores/cfem-'+uf+'.json.gz').catch(()=>null),G('dados/commodities.json',{raw:false})]);
 const m=new Map();(cf?.mun||[]).forEach(x=>{if(norm(x[2])===alvo)m.set(x[0],(m.get(x[0])||0)+x[3])});
 const idx=new Map();Object.entries(d.commodities).forEach(([n,c])=>c.subs.forEach(([s])=>idx.set(s,n)));
 return {nome:nome+' ('+uf+')',tipo:'Município',fs,r:resumo(fs),serie:[...m].sort((a,b)=>a[0].localeCompare(b[0])),fases:conta(fs,p=>p.fase,20),top:conta(fs,p=>idx.get(p.subs)||nice(p.subs),3),topLbl:'Principais commodities',ano}
}
async function comparar(chave){
 const [a,b]=chave.split('|').map(x=>{const [t,...r]=x.split(':');return [t,r.join(':')]});
 const sob=await (window.IntegraAmbiente?.sob?.().catch(()=>null));
 const [A,Bm]=await Promise.all([metricas(...a),metricas(...b)]),X=[A,Bm],ano=A.ano;
 const cf=(m,y)=>(m.serie.find(x=>x[0]===String(y))||[0,0])[1];
 // só sobreposição de pelo menos 1% da área do processo; separa as áreas que restringem de fato (TI, quilombo, UC de proteção integral)
 const RESTR=a=>a[0]==='ti'||a[0]==='quil'||(a[0]==='uc'&&/integral/i.test(a[2]||''));
 const protPor=(m,fn)=>{if(!sob||!m.fs)return null;let n=0;m.fs.forEach(f=>{const l=sob.proc?.[f.properties.p];if(l&&l.some(([i,pc])=>pc>=1&&fn(sob.areas[i])))n++});return m.fs.length?n/m.fs.length*100:0};
 const prot=m=>protPor(m,RESTR),protOutras=m=>protPor(m,a=>!RESTR(a));
 const pct=v=>v==null?'—':v.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
 const linhas=[['Processos minerários',m=>nf(m.r.n)],['Títulos de lavra',m=>nf(m.r.tit)],['Área requerida',m=>compact(m.r.area)+' ha'],['Titulares',m=>m.r.titulares!=null?nf(m.r.titulares):'—'],['CFEM '+ano,m=>brl(cf(m,ano))],['CFEM '+(+ano-1),m=>brl(cf(m,+ano-1))],['Variação da CFEM',m=>{const x=cf(m,ano),y=cf(m,+ano-1);return y?((x/y-1)*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—'}],['Tocam terra indígena, quilombo ou UC de proteção integral',m=>pct(prot(m))],['Tocam APA/UC de uso sustentável ou assentamento',m=>pct(protOutras(m))],[A.topLbl,m=>E(m.top.map(x=>(x[0]||'').replace(/\s*\([A-Z]{2}\)$/,'')).join(', ')||'—')]];
 cont().innerHTML=seletor()+'<div id="pfDoc"><button class="button" id="pfVolta">← Perfis</button><span class="eyebrow">Comparação lado a lado</span><h2 class="pftit">'+E(A.nome)+' × '+E(Bm.nome)+(A.tipo==='Commodity'?(escopo?' em '+E(ufNome(escopo)):' no Brasil'):'')+'</h2>'+
  '<div class="tablewrap"><table class="reltab pfcmptab"><tr><th></th><th>'+E(A.nome)+'</th><th>'+E(Bm.nome)+'</th></tr>'+linhas.map(([t,f])=>'<tr><th>'+E(t)+'</th><td>'+X.map(f).join('</td><td>')+'</td></tr>').join('')+'</table></div>'+
  '<div class="row pfacts"><button class="button" id="pfLink">Copiar link da comparação</button><button class="button" id="pfPrint">Imprimir / salvar PDF</button></div>'+
  '<div class="commgrid2">'+X.map(m=>B.card('CFEM por ano · '+m.nome,graficoCfem(m.serie.filter(x=>+x[0]>=2010),ano),{note:'Valores nominais (ANM).'})).join('')+
  X.map(m=>'<section class="indicator-chart"><h3 class="sectiontitle">Fases · '+E(m.nome)+'</h3>'+(window.IntegraCommodities?.phaseDonut?IntegraCommodities.phaseDonut(m.fases,m.fases.reduce((a,x)=>a+x[1],0)):'')+'</section>').join('')+
  '</div><p class="mut small">Fontes: ANM (SIGMINE de '+brdate(manifest.base_anm)+', CFEM) e camadas oficiais.</p></div>';
 bindSel();$('pfVolta').onclick=voltar;
 $('pfLink').onclick=()=>navigator.clipboard?.writeText(location.href).then(()=>window.igToast?.('Link da comparação copiado.'));
 $('pfPrint').onclick=()=>B.printDoc('Comparação · '+A.nome+' × '+Bm.nome+' · IntegraGeo',$('pfDoc').innerHTML.replace(/<button[^>]*>.*?<\/button>/g,''));
}
renderProfile=render;
window.IntegraPerfis={render};
})();
