/* UnificaGeo Brasil · página inicial e tour "Como usar". */
(function(){
'use strict';
const B=IntegraBR;
const money=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format(c/100);
const compact=n=>new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(n);
let comm=null;
async function commodities(){if(comm)return comm;const v=encodeURIComponent(manifest?.execucao||'');for(const base of [typeof dataBase!=='undefined'?dataBase:'','/brasil/dados/']){try{const r=await fetch(base+'commodities.json?v='+v);if(r.ok)return comm=await r.json()}catch{}}return null}
const ICO={perf:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',emp:'<path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4M9 10h.01M15 10h.01M9 14h.01M15 14h.01"/>',sino:'<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21h4"/>',folha:'<path d="M5 21c0-9 5-15 15-16-1 10-7 15-15 16zM5 21l7-7"/>',estrela:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',compara:'<path d="M4 4h6v16H4zM14 4h6v16h-6z"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',pulso:'<path d="M3 12h4l3-7 4 14 3-7h4"/>',mapa:'<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',comm:'<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18"/>',ind:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',nov:'<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="12" cy="12" r="4"/>',area:'<rect x="4" y="5" width="16" height="14" rx="1" stroke-dasharray="3 2.5"/><path d="M12 9v6M9 12h6"/>',cam:'<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/>',busca:'<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',barr:'<path d="M3 20h18M5 20V9l7-4 7 4v11"/><path d="M9 20v-6h6v6"/>',doc:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',cart:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5h8v2M3 12h18"/>',calc:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M16 12h0M8 16h2M12 16h2"/>',geo:'<path d="M3 18c3-2 5-2 9 0s6 2 9 0M3 13c3-2 5-2 9 0s6 2 9 0M3 8c3-2 5-2 9 0s6 2 9 0"/>',praz:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',bol:'<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',guia:'<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',pin:'<path d="M3 21h18M5 21V10l7-5 7 5v11"/><path d="M10 21v-5h4v5"/>',sat:'<rect x="3" y="9" width="6" height="6" rx="1"/><rect x="15" y="9" width="6" height="6" rx="1"/><path d="M9 12h6M12 4v4M12 16v4"/>',gps:'<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>'};
function grupo(t,sub,itens){return '<section class="hgrupo"><h4>'+safe(t)+'</h4><p>'+safe(sub)+'</p>'+itens.map(([id,ic,n,d])=>{const ext=/\.html|\?/.test(id);return (ext?'<a class="hitem" href="'+id+'"':'<button class="hitem" data-go="'+id+'"')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+ICO[ic]+'</svg><b>'+safe(n)+'</b><span>'+safe(d)+'</span>'+(ext?'</a>':'</button>')}).join('')+'</section>'}
function atalho(id,ic,t,d){return '<button class="hcard" data-go="'+id+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+ICO[ic]+'</svg><b>'+safe(t)+'</b><span>'+safe(d)+'</span></button>'}
async function render(){try{return await draw()}catch(e){console.error(e);$('homeContent').innerHTML='<p class="mut">Não foi possível montar a página inicial agora. <button class="button" onclick="IntegraHome.render()">Tentar de novo</button></p>'}}
async function draw(){
 const root=$('homeContent');if(!manifest){root.innerHTML='<p class="mut">Conferindo a base nacional…</p>';return}
 const [c,nac]=await Promise.all([commodities(),(async()=>{for(let i=0;i<40&&!window.MineraExtra?.cfemNac;i++)await new Promise(r=>setTimeout(r,150));return window.MineraExtra?.cfemNac?.()})().catch(()=>null)]);
 const y=new Date().getFullYear(),cf=(nac||[]).filter(x=>+x[0]<y).at(-1);
 const titulos=c?Object.values(c.commodities).reduce((s,x)=>s+x.titulos,0):null;
 const topC=c?Object.entries(c.commodities).map(([n,x])=>[n,x.cfem.find(z=>z[0]===String(cf?.[0]))?.[1]||0,x]).sort((a,b)=>b[1]-a[1]).slice(0,8):[];
 const vals={};Object.entries(manifest.ufs).forEach(([u,m])=>vals[u]=m.total);
 const nov=window.IntegraNews?.();
 root.innerHTML=
 '<section class="hero"><div class="herotxt"><span class="eyebrow">Plataforma brasileira de inteligência geoespacial</span><h2>Tecnologia e Inteligência Geoespacial</h2><p>Mineração, geologia, meio ambiente, território, imagens de satélite e indicadores econômicos: dados oficiais integrados em mapas e painéis de todo o Brasil.</p>'+
  '<form class="herosearch" id="homeSearch" role="search"><label class="sr-only" for="homeQ">Buscar</label><input id="homeQ" class="input" placeholder="Processo, commodity ou coordenada (ex.: 861.336/2004, lítio, -16.68, -49.25)" autocomplete="off"><button class="button primary">Buscar</button></form><p class="mut small" id="homeMsg" role="status"></p>'+
  '<div class="row"><button class="button heroBtn" data-go="explore">Abrir o mapa</button><button class="button heroBtn2" data-go="commodities">Ver commodities</button><button class="button heroBtn2" id="homeTour">Como usar</button></div></div>'+
  '<div class="heroart" aria-hidden="true"><img src="logo.svg" alt=""></div></section>'+
 '<div class="hstats">'+
  [['Processos no SIGMINE',nf(manifest.total),'em 27 estados'],['Títulos de lavra',titulos!=null?nf(titulos):'—','concessões, licenciamentos, PLG e registros'],['CFEM arrecadada · '+(cf?.[0]||''),cf?money(cf[1]):'—','compensação financeira (ANM)'],['Commodities',c?nf(Object.keys(c.commodities).length):'—','agrupando '+(c?nf(Object.values(c.commodities).reduce((s,x)=>s+x.subs.length,0)):'—')+' substâncias'],['Base SIGMINE',brdate(manifest.base_anm),'atualização diária automática']].map(([k,v,n])=>'<div><span>'+safe(k)+'</span><b>'+safe(v)+'</b><small>'+safe(n)+'</small></div>').join('')+'</div>'+
 '<h3 class="hsec">Comece pelo seu perfil</h3><div class="hpub">'+
  [['Investidor ou minerador','emp',[['dossie.html','Dossiê de diligência de um processo'],['favorabilidade.html','Onde a geologia favorece cada minério'],['viabilidade.html','Calculadora de viabilidade e frete'],['busca.html','Busca em linguagem comum']]],
   ['Prefeitura ou órgão público','pin',[['municipio.html','Página do município: processos e CFEM'],['barragens.html','Barragens de mineração e risco'],['boletim.html','Boletim de novidades'],['layers','Camadas de território e meio ambiente']]],
   ['Produtor rural','folha',[['remineralizadores.html','Remineralizadores perto de você e frete'],['layers','Culturas e produção agrícola no mapa'],['corretivos.html','Calcário e corretivos registrados no MAPA']]],
   ['Pesquisador ou estudante','geo',[['layers','Geologia, geofísica e geoquímica do SGB'],['guia.html','Guia: fases e termos da mineração'],['coordenadas.html','Conversor de coordenadas'],['status.html','Fontes e atualização dos dados']]]]
  .map(([t,ic,l])=>'<div class="hpubc"><h4><svg viewBox="0 0 24 24" aria-hidden="true">'+ICO[ic]+'</svg>'+safe(t)+'</h4><ul>'+l.map(([h,n])=>'<li>'+(/\.html/.test(h)?'<a href="'+h+'">'+safe(n)+'</a>':'<button class="lnk" data-go="'+h+'">'+safe(n)+'</button>')+'</li>').join('')+'</ul></div>').join('')+'</div>'+
 '<h3 class="hsec">O que você pode fazer</h3><div class="hgrupos">'+
  grupo('Encontrar','Achar processos e áreas',[
   ['explore','mapa','Mapa de processos','Número, estado, município, fase, substância ou titular'],
   ['busca.html','busca','Busca em linguagem comum','Ex.: “ouro no MT a 50 km de ferrovia, sem terra indígena”'],
   ['area','area','Buscar por área','Desenhe ou envie KML, KMZ ou shapefile'],
   ['coordenadas.html','gps','Conversor de coordenadas','Graus, GMS e UTM; SIRGAS, SAD 69 e Córrego Alegre; em lote'],
   ['municipio.html','pin','Página do município','Processos, titulares e CFEM de cada cidade'],
   ['substancia.html','comm','Página da substância','Processos, estados, CFEM e preço de cada minério'],
   ['layers','cam','Camadas oficiais','Geologia, áreas protegidas, energia, logística e SGB'],
   ['empresas','emp','Empresas e titulares','Quem tem mais processos, CNPJ, CFEM e mapa da empresa']])+
  grupo('Analisar','Decidir sobre uma área ou empresa',[
   ['dossie.html','doc','Dossiê de diligência','Relatório em PDF de um ou vários processos, com nota de risco'],
   ['carteira.html','cart','Carteira de processos','Painel de risco de uma lista de processos'],
   ['viabilidade.html','calc','Calculadora de viabilidade','Receita, CFEM, frete, VPL e TIR de um depósito'],
   ['favorabilidade.html','geo','Favorabilidade geológica','Onde a geologia parece com a das minas que já existem'],
   ['./?view=environment&aba=satelite','sat','Satélite: antes e depois','Processos com mais solo exposto novo; na ficha, imagens comparativas'],
   ['indicators','ind','Indicadores','CFEM, produção, exportação e empregos'],
   ['profile','perf','Perfil do estado','Fases, substâncias, municípios e titulares de cada UF'],
   ['commodities','comm','Commodities e preços','Preços internacionais, produção e exportação'],
   ['environment','folha','Panorama ambiental','Áreas protegidas, DETER, queimadas e licenças'],
   ['compare','compara','Comparar processos','Até três processos lado a lado']])+
  grupo('Acompanhar e aprender','Ficar em dia com a ANM',[
   ['news','nov','Novidades do dia','O que mudou no SIGMINE de um dia para o outro'],
   ['prazos','praz','Prazos e leilões','Alvarás que vencem e áreas que vão a leilão'],
   ['barragens.html','barr','Barragens de mineração','Nível de emergência, risco e mancha de inundação'],
   ['remineralizadores.html','folha','Remineralizadores (pó de rocha)','Registros do MAPA no Brasil, rochas e lavras da ANM'],
   ['corretivos.html','folha','Corretivos de solo (calcário)','Produtores registrados no MAPA, lavras, mercado e frete'],
   ['boletim.html','bol','Boletim mensal','Resumo do mês, com PDF e planilha'],
   ['guia.html','guia','Guia do regime minerário','Regimes, fases, obrigações, CFEM e glossário'],
   ['campo.html','gps','App de campo','Pelo GPS, em qual processo você está, sem internet']])+
  grupo('Seus dados e o portal','Acompanhar o que importa a você',[
   ['alertas','sino','Alertas','Avisos quando um processo ou área muda, por RSS ou e-mail'],
   ['saved','estrela','Processos salvos','Sua lista, guardada neste navegador'],
   ['about','info','Sobre os dados','Fontes oficiais, datas e conferência dos números'],
   ['status.html','pulso','Situação das atualizações','Atualizações diárias, conferência e IA']])+
 '</div>'+
 '<div class="hcols">'+
  (topC.length?B.card('Commodities que mais arrecadaram CFEM'+(cf?' · '+cf[0]:''),'<div class="htop">'+topC.map(([n,v,x],i)=>'<button class="htopi" data-comm="'+safe(n)+'"><i>'+(i+1)+'</i><b>'+safe(n)+'</b><span>'+money(v)+'</span>'+(x.critico?'<em class="crit">Crítico</em>':'')+'</button>').join('')+'</div>'):'')+
  B.card('Processos minerários por estado',B.ufMap(states,vals,{fmt:x=>nf(x)+' processos'}))+
 '</div>'+
 (nov?'<section class="hnews"><h3 class="hsec">Últimas mudanças registradas · '+brdate(nov.data)+'</h3><div class="hstats small">'+[['novo','Processos novos'],['fase','Mudanças de fase'],['titular','Mudanças de titular'],['evento','Novos eventos'],['saiu','Saíram da base']].map(([k,t])=>'<div><span>'+t+'</span><b>'+nf(nov.resumo?.[k]||0)+'</b></div>').join('')+'</div><button class="button" data-go="news">Ver todas as novidades</button></section>':'')+
 '<p class="hfoot">Fontes: ANM (SIGMINE, CFEM, RAL/AMB, SIGBM e serviços geográficos), SGB/CPRM, IBGE, SICAR, MDIC e MTE. Um processo minerário não é necessariamente uma mina em operação; confirme sempre no Cadastro Mineiro. · <a href="termos.html">Termos de uso</a> · <a href="privacidade.html">Privacidade</a> · <a href="status.html">Atualizações e conferência</a> · <a href="../">Minera GO</a></p>';
 root.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
 root.querySelectorAll('[data-comm]').forEach(b=>b.onclick=()=>window.IntegraCommodities?.open(b.dataset.comm));
 root.querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.onclick=()=>{showView('explore');openUF(p.dataset.uf)});
 $('homeTour').onclick=()=>{showView('explore');setTimeout(startTour,400)};
 $('homeSearch').onsubmit=async e=>{e.preventDefault();const q=$('homeQ').value.trim();if(!q)return;const pt=window.IntegraLeCoord?.(q);if(pt){window.IntegraPonto(pt[0],pt[1]);return}const d=String(q).replace(/\D/g,'');
  if(d.length>=5&&/^[\d.\/\s-]+$/.test(q)){showView('explore');$('num').value=q;$('pesquisaNacional').requestSubmit();return}
  const cc=await commodities();const t=clean(q);const hit=cc&&Object.entries(cc.commodities).find(([n,x])=>clean(n).includes(t)||x.subs.some(s=>clean(s[0]).includes(t)));
  if(hit){window.IntegraCommodities.open(hit[0]);return}
  setText('homeMsg','Nada encontrado. Use o número do processo (ex.: 861.336/2004) ou o nome de uma commodity.')};
}
function go(k){if(k==='area'){showView('explore');$('areaToggle').click();return}if(k==='layers'){showView('explore');if($('layerPanel').hidden)$('layerToggle').click();return}showView(k)}

/* ---------- tour ---------- */
const PASSOS=[
 ['#num','Busque um processo','Digite o número do processo para encontrá-lo em qualquer estado do Brasil.'],
 ['#uf','Escolha um estado','Veja as poligonais no mapa e filtre por município, fase, substância, uso, ano ou titular.'],
 ['#layerToggle','Camadas oficiais','Ligue geologia, áreas protegidas, barragens, minas, minerais críticos, energia e o mapa de fundo.'],
 ['#legendDock','Legenda clicável','Clique numa fase ou numa unidade (UC, terra indígena, unidade geológica) para filtrar e localizar no mapa.'],
 ['#areaToggle','Buscar por área','Desenhe um retângulo ou envie KML, KMZ ou shapefile e veja os processos que tocam a área.'],
 ['#lista','Ficha do processo','Cada processo abre uma ficha com CAR, restrições, CFEM e botões para PDF, KML, shapefile e planilha.'],
 ['[data-view=commodities]','Commodities','Perfil de cada mineral com mapa por estado, CFEM, fases e maiores titulares.'],
 ['#langSwitch','Idioma e acessibilidade','Português, inglês ou espanhol, alto contraste e tamanho do texto.']];
let ti=-1,ov=null,last=null;
function startTour(){if(ov)return;last=document.activeElement;ov=document.createElement('div');ov.className='tour';ov.innerHTML='<div class="tspot"></div><div class="tcard" role="dialog" aria-modal="true" aria-labelledby="tTit"><p class="tstep"></p><h3 id="tTit"></h3><p class="ttxt"></p><div class="row"><button class="button" data-t="skip">Pular</button><span style="flex:1"></span><button class="button" data-t="prev">Anterior</button><button class="button primary" data-t="next">Próximo</button></div></div>';document.body.append(ov);
 ov.querySelector('[data-t=skip]').onclick=endTour;ov.querySelector('[data-t=prev]').onclick=()=>step(ti-1);ov.querySelector('[data-t=next]').onclick=()=>step(ti+1);
 ov.addEventListener('keydown',e=>{if(e.key==='Escape')endTour();if(e.key==='ArrowRight')step(ti+1);if(e.key==='ArrowLeft')step(ti-1)});
 try{localStorage.setItem('integrageo:tour','1')}catch{}step(0)}
function visible(el){if(!el)return false;const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&!el.closest('[hidden]')}
function step(i){
 if(i<0)i=0;if(i>=PASSOS.length)return endTour();
 // pula passos cujo alvo não está visível (ex.: legenda antes de escolher um estado)
 let k=i,dir=i>=ti?1:-1;while(k>=0&&k<PASSOS.length&&!visible(document.querySelector(PASSOS[k][0])))k+=dir;if(k<0||k>=PASSOS.length)return endTour();ti=k;
 const [sel,t,x]=PASSOS[ti],el=document.querySelector(sel);el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect(),pad=6;
 const sp=ov.querySelector('.tspot');Object.assign(sp.style,{left:(r.left-pad)+'px',top:(r.top-pad)+'px',width:(r.width+2*pad)+'px',height:(r.height+2*pad)+'px'});
 const card=ov.querySelector('.tcard');ov.querySelector('.tstep').textContent=(window.IG_T||String)('Passo')+' '+(ti+1)+' / '+PASSOS.length;ov.querySelector('#tTit').textContent=(window.IG_T||String)(t);ov.querySelector('.ttxt').textContent=(window.IG_T||String)(x);
 ov.querySelector('[data-t=next]').textContent=(window.IG_T||String)(ti===PASSOS.length-1?'Concluir':'Próximo');ov.querySelector('[data-t=prev]').disabled=ti===0;
 const W=Math.min(330,innerWidth-24),below=r.bottom+14+190<innerHeight;card.style.width=W+'px';card.style.left=Math.max(12,Math.min(innerWidth-W-12,r.left))+'px';card.style.top=(below?r.bottom+14:Math.max(12,r.top-14-card.offsetHeight))+'px';
 ov.querySelector('[data-t=next]').focus();
}
function endTour(){ov?.remove();ov=null;ti=-1;last?.focus?.()}
if(!$('view-home').hidden&&manifest)setTimeout(render,0);
window.IntegraHome={render,startTour,autoTour(){try{if(window.igSkipTour){window.igSkipTour=false;return}if(!localStorage.getItem('integrageo:tour')&&!matchMedia('(max-width:760px)').matches)setTimeout(startTour,1200)}catch{}}};
})();

