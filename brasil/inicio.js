/* IntegraGeo Brasil · página inicial e tour "Como usar". */
(function(){
'use strict';
const B=IntegraBR;
const money=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format(c/100);
const compact=n=>new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(n);
let comm=null;
async function commodities(){if(comm)return comm;const v=encodeURIComponent(manifest?.execucao||'');for(const base of [typeof dataBase!=='undefined'?dataBase:'','/brasil/dados/']){try{const r=await fetch(base+'commodities.json?v='+v);if(r.ok)return comm=await r.json()}catch{}}return null}
const ICO={mapa:'<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',comm:'<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18"/>',ind:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',nov:'<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="12" cy="12" r="4"/>',area:'<rect x="4" y="5" width="16" height="14" rx="1" stroke-dasharray="3 2.5"/><path d="M12 9v6M9 12h6"/>',cam:'<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/>'};
function atalho(id,ic,t,d){return '<button class="hcard" data-go="'+id+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+ICO[ic]+'</svg><b>'+safe(t)+'</b><span>'+safe(d)+'</span></button>'}
async function render(){try{return await draw()}catch(e){console.error(e);$('homeContent').innerHTML='<p class="mut">Não foi possível montar a página inicial agora. <button class="button" onclick="IntegraHome.render()">Tentar de novo</button></p>'}}
async function draw(){
 const root=$('homeContent');if(!manifest){root.innerHTML='<p class="mut">Conferindo a base nacional…</p>';return}
 const [c,nac]=await Promise.all([commodities(),Promise.resolve().then(()=>window.MineraExtra?.cfemNac?.()).catch(()=>null)]);
 const y=new Date().getFullYear(),cf=(nac||[]).filter(x=>+x[0]<y).at(-1);
 const titulos=c?Object.values(c.commodities).reduce((s,x)=>s+x.titulos,0):null;
 const topC=c?Object.entries(c.commodities).map(([n,x])=>[n,x.cfem.find(z=>z[0]===String(cf?.[0]))?.[1]||0,x]).sort((a,b)=>b[1]-a[1]).slice(0,8):[];
 const vals={};Object.entries(manifest.ufs).forEach(([u,m])=>vals[u]=m.total);
 const nov=window.IntegraNews?.();
 root.innerHTML=
 '<section class="hero"><div class="herotxt"><span class="eyebrow">Plataforma nacional de inteligência mineral</span><h2>Inteligência territorial e mineral do Brasil</h2><p>Processos minerários da ANM em todos os estados, com geologia, áreas protegidas, CAR, barragens, minerais críticos, CFEM e produção, num só mapa.</p>'+
  '<form class="herosearch" id="homeSearch" role="search"><label class="sr-only" for="homeQ">Buscar</label><input id="homeQ" class="input" placeholder="Número do processo ou commodity (ex.: 861.336/2004, lítio, ouro)" autocomplete="off"><button class="button primary">Buscar</button></form><p class="mut small" id="homeMsg" role="status"></p>'+
  '<div class="row"><button class="button heroBtn" data-go="explore">Abrir o mapa</button><button class="button heroBtn2" data-go="commodities">Ver commodities</button><button class="button heroBtn2" id="homeTour">Como usar</button></div></div>'+
  '<div class="heroart" aria-hidden="true"><img src="logo.svg" alt=""></div></section>'+
 '<div class="hstats">'+
  [['Processos ativos',nf(manifest.total),'em 27 estados'],['Títulos de lavra',titulos!=null?nf(titulos):'—','concessões, licenciamentos, PLG e registros'],['CFEM arrecadada · '+(cf?.[0]||''),cf?money(cf[1]):'—','compensação financeira (ANM)'],['Commodities',c?nf(Object.keys(c.commodities).length):'—','agrupando '+(c?nf(Object.values(c.commodities).reduce((s,x)=>s+x.subs.length,0)):'—')+' substâncias'],['Base SIGMINE',brdate(manifest.base_anm),'atualização diária automática']].map(([k,v,n])=>'<div><span>'+safe(k)+'</span><b>'+safe(v)+'</b><small>'+safe(n)+'</small></div>').join('')+'</div>'+
 '<h3 class="hsec">O que você pode fazer</h3><div class="hgrid">'+
  atalho('explore','mapa','Mapa de processos','Busque por número, estado, município, fase, substância ou titular e abra a ficha com CAR e PDF.')+
  atalho('commodities','comm','Commodities','Perfil de cada mineral: processos, títulos, CFEM, estados e maiores titulares.')+
  atalho('indicators','ind','Indicadores','CFEM, produção, exportações e empregos com gráficos e mapa por estado.')+
  atalho('news','nov','Novidades','O que mudou no SIGMINE de um dia para o outro em todo o Brasil.')+
  atalho('area','area','Buscar por área','Desenhe ou envie KML, KMZ ou shapefile e veja os processos que tocam a área.')+
  atalho('layers','cam','Camadas oficiais','Mais de 50 camadas: geologia, áreas protegidas, barragens, energia, logística e SGB.')+
 '</div>'+
 '<div class="hcols">'+
  (topC.length?B.card('Commodities que mais arrecadaram CFEM'+(cf?' · '+cf[0]:''),'<div class="htop">'+topC.map(([n,v,x],i)=>'<button class="htopi" data-comm="'+safe(n)+'"><i>'+(i+1)+'</i><b>'+safe(n)+'</b><span>'+money(v)+'</span>'+(x.critico?'<em class="crit">Crítico</em>':'')+'</button>').join('')+'</div>'):'')+
  B.card('Processos minerários por estado',B.ufMap(states,vals,{fmt:x=>nf(x)+' processos'}))+
 '</div>'+
 (nov?'<section class="hnews"><h3 class="hsec">Última atualização · '+brdate(nov.data)+'</h3><div class="hstats small">'+[['novo','Processos novos'],['fase','Mudanças de fase'],['titular','Mudanças de titular'],['evento','Novos eventos'],['saiu','Saíram da base']].map(([k,t])=>'<div><span>'+t+'</span><b>'+nf(nov.resumo?.[k]||0)+'</b></div>').join('')+'</div><button class="button" data-go="news">Ver todas as novidades</button></section>':'')+
 '<p class="hfoot">Fontes: ANM (SIGMINE, CFEM, RAL/AMB, SIGBM e serviços geográficos), SGB/CPRM, IBGE, SICAR, MDIC e MTE. Um processo minerário não é necessariamente uma mina em operação; confirme sempre no Cadastro Mineiro. · <a href="../">Minera GO</a></p>';
 root.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
 root.querySelectorAll('[data-comm]').forEach(b=>b.onclick=()=>window.IntegraCommodities?.open(b.dataset.comm));
 root.querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.onclick=()=>{showView('explore');openUF(p.dataset.uf)});
 $('homeTour').onclick=()=>{showView('explore');setTimeout(startTour,400)};
 $('homeSearch').onsubmit=async e=>{e.preventDefault();const q=$('homeQ').value.trim();if(!q)return;const d=String(q).replace(/\D/g,'');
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
