/* IntegraGeo Brasil · Commodities minerais (classes, perfil de cada commodity, titulares). */
(function(){
'use strict';
const B=IntegraBR;
const ICON={metalicos:'<path d="M4 17l8-12 8 12z"/><path d="M8 17l4-6 4 6"/>',criticos:'<path d="M12 3l2.6 5.6L20 9.3l-4 4.1.9 5.8L12 16.6 7.1 19.2 8 13.4 4 9.3l5.4-.7z"/>',agro:'<path d="M12 21V9"/><path d="M12 13c-4 0-6-3-6-7 4 0 6 3 6 7zM12 11c0-4 2-7 6-7 0 4-2 7-6 7z"/>',industriais:'<path d="M3 21V10l6 4V10l6 4V6h6v15z"/>',construcao:'<path d="M3 20h18"/><path d="M5 20V9l7-5 7 5v11"/><path d="M10 20v-6h4v6"/>',ornamentais:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12l6-4 4 6 6-3"/>',gemas:'<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18M9 4l3 5 3-5M12 9v11"/>',energeticos:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',agua:'<path d="M12 3c4 5 7 8.5 7 12a7 7 0 0 1-14 0c0-3.5 3-7 7-12z"/>'};
let data=null,classe='',busca='',atual=null,anoCfem=null;
const money=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format(c/100);
const moneyFull=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0}).format(c/100);
const compact=n=>new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(n);
async function load(){if(data)return data;const base=(typeof dataBase!=='undefined'?dataBase:'/brasil/dados/');const v=encodeURIComponent(manifest?.execucao||Date.now());let r=await fetch(base+'commodities.json?v='+v).catch(()=>null);if(!r||!r.ok)r=await fetch('/brasil/dados/commodities.json?v='+v);if(!r.ok)throw Error('Resumo de commodities indisponível');return data=await r.json()}
function ultimoAnoCompleto(series){const y=new Date().getFullYear();const full=series.filter(x=>+x[0]<y);return (full.at(-1)||series.at(-1)||[null,0])}
function spark(series){const s=series.slice(-10);if(s.length<2)return '';const max=Math.max(...s.map(x=>x[1]),1),W=110,H=30;return '<svg class="spark" viewBox="0 0 '+W+' '+H+'"><polyline fill="none" stroke="var(--brand-500)" stroke-width="2" points="'+s.map((x,i)=>(i*(W-4)/(s.length-1)+2).toFixed(1)+','+(H-3-(x[1]/max)*(H-6)).toFixed(1)).join(' ')+'"/></svg>'}
function render(){
 const root=$('commContent');if(!manifest){root.innerHTML='<p class="mut">Aguardando a base nacional.</p>';return}
 root.innerHTML='<p class="mut">Carregando commodities…</p>';
 load().then(d=>{if(atual&&d.commodities[atual])return perfil(atual);lista(d)}).catch(e=>{root.innerHTML='<p class="notice">'+safe(e.message)+'.</p>'});
}
function lista(d){
 const root=$('commContent'),C=Object.entries(d.commodities);
 const porClasse=new Map(d.classes.map(c=>[c.id,{...c,n:0,proc:0}]));C.forEach(([,c])=>{const k=porClasse.get(c.classe);if(k){k.n++;k.proc+=c.total}});
 const termo=clean(busca),vis=C.filter(([n,c])=>(!classe||c.classe===classe||(classe==='criticos'&&c.critico))&&(!termo||clean(n+' '+c.subs.map(s=>s[0]).join(' ')).includes(termo)));
 root.innerHTML='<h3 class="commh">Principais classes de commodities</h3><div class="classgrid">'+[...porClasse.values()].map(c=>'<button class="classcard'+(classe===c.id?' on':'')+'" data-c="'+c.id+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+(ICON[c.id]||'')+'</svg><b>'+safe(c.nome)+'</b><small>'+safe(c.desc)+'</small><span>'+nf(c.n)+' commodities · '+compact(c.proc)+' processos</span></button>').join('')+'</div>'+
  '<div class="commbar"><input class="input" id="commBusca" type="search" placeholder="Buscar commodity ou substância (ex.: lítio, cassiterita, granito)" value="'+safe(busca)+'">'+(classe?'<button class="button" id="commTodas">Ver todas as classes</button>':'')+'</div>'+
  '<div class="commgrid">'+vis.map(([n,c])=>{const [ano,val]=ultimoAnoCompleto(c.cfem);return '<button class="commtile" data-n="'+safe(n)+'"><span class="ctop"><b>'+safe(n)+'</b>'+(c.critico?'<em class="crit">Crítico</em>':'')+'</span><small>'+safe(d.classes.find(x=>x.id===c.classe)?.nome||'')+'</small><span class="cnum"><span><i>'+nf(c.total)+'</i>processos</span><span><i>'+nf(c.titulos)+'</i>títulos de lavra</span><span><i>'+(val?money(val):'—')+'</i>CFEM '+(ano||'')+'</span></span>'+spark(c.cfem)+'</button>'}).join('')+'</div>'+(vis.length?'':'<p class="empty">Nenhuma commodity encontrada.</p>')+
  B.card('Maiores titulares de direitos minerários do Brasil',B.barList(d.titulares.map(t=>[t[0]+(t[2].length?' — '+t[2].join(', '):''),t[1]]),{fmt:x=>nf(x)+' processos',max:20}),{wide:true,note:'Número de processos ativos no SIGMINE por titular, em todo o Brasil.'})+
  '<p class="mut small">Base SIGMINE de '+brdate(d.base_anm)+'. Substâncias da ANM agrupadas em commodities pelo IntegraGeo; a lista de substâncias de cada commodity aparece no perfil. CFEM: arrecadação nominal (ANM).</p>';
 root.querySelectorAll('.classcard').forEach(b=>b.onclick=()=>{classe=classe===b.dataset.c?'':b.dataset.c;lista(d)});
 root.querySelectorAll('.commtile').forEach(b=>b.onclick=()=>{atual=b.dataset.n;anoCfem=null;perfil(atual);$('view-commodities').scrollIntoView?.()});
 const q=$('commBusca');let t;q.oninput=()=>{clearTimeout(t);t=setTimeout(()=>{busca=q.value;lista(d);const n=$('commBusca');n.focus();n.setSelectionRange(n.value.length,n.value.length)},250)};
 if($('commTodas'))$('commTodas').onclick=()=>{classe='';lista(d)};
}
function perfil(nome){
 const d=data,c=d.commodities[nome],root=$('commContent');if(!c){atual=null;return lista(d)}
 const cfem=c.cfem,anos=cfem.map(x=>x[0]);if(!anos.includes(anoCfem))anoCfem=ultimoAnoCompleto(cfem)[0];
 const val=cfem.find(x=>x[0]===anoCfem)?.[1]||0,prev=cfem.find(x=>+x[0]===+anoCfem-1)?.[1];
 const fases=Object.entries(c.fases).sort((a,b)=>phaseRank(a[0])-phaseRank(b[0]));
 const topUF=Object.entries(c.ufs).sort((a,b)=>b[1]-a[1]);
 const cfemUf=c.cfem_uf[anoCfem]||{};
 root.innerHTML='<div class="commback"><button class="button" id="commVoltar">← Todas as commodities</button><span class="eyebrow">'+safe(d.classes.find(x=>x.id===c.classe)?.nome||'')+'</span>'+(c.critico?'<span class="eyebrow crit">Mineral crítico</span>':'')+'</div><h3 class="commtitle">'+safe(nome)+'</h3>'+
  '<div class="indicator-controls"><div><label class="label" for="commAno">Ano da CFEM</label><select class="input" id="commAno">'+anos.slice().reverse().map(a=>'<option'+(a===anoCfem?' selected':'')+'>'+a+'</option>').join('')+'</select></div><div class="row" style="align-self:end"><button class="button primary" id="commMapa">Ver no mapa · '+safe(manifest.ufs[topUF[0]?.[0]]?.nome||'')+'</button></div></div>'+
  B.kpis([{main:true,label:'Processos ativos',value:nf(c.total),note:'em '+topUF.length+' estados'},{label:'Títulos de lavra',value:nf(c.titulos),note:'concessões, licenciamentos, PLG e registros'},{label:'Área requerida',value:compact(c.area)+' ha',note:'soma das áreas determinadas'},{label:'CFEM · '+anoCfem,value:money(val),delta:prev?(val-prev)/prev*100:null,deltaLabel:'vs '+(+anoCfem-1)}])+
  '<div class="commgrid2">'+
  B.card('Processos por estado',B.ufMap(states,c.ufs,{fmt:x=>nf(x)+' processos'}),{note:'Clique num estado para abrir o mapa filtrado por '+nome+'.'})+
  '<section class="indicator-chart"><h3 class="sectiontitle">Fases dos processos</h3>'+phaseDonut(fases,c.total)+'</section>'+
  B.card('Arrecadação de CFEM por ano',B.columnChart(cfem,{fmt:moneyFull,fmtAxis:money,highlight:anoCfem}),{wide:true,note:'Soma da CFEM das substâncias desta commodity em todos os estados, valores nominais. O ano corrente pode estar incompleto.'})+
  B.card('CFEM por estado · '+anoCfem,B.barList(Object.entries(cfemUf).map(([u,v])=>[manifest.ufs[u]?.nome||u,v]).sort((a,b)=>b[1]-a[1]),{fmt:money,max:10}))+
  B.card('Maiores titulares',B.barList(c.titulares,{fmt:x=>nf(x)+' proc.',max:12}))+
  B.card('Processos por ano de protocolo',B.columnChart(Object.entries(c.anos).filter(x=>+x[0]>=1990),{fmt:x=>nf(x)+' processos',fmtAxis:nf}),{wide:true})+
  B.card('Municípios com mais processos',B.barList(c.municipios,{fmt:nf,max:10}))+
  B.card('Estados com mais títulos de lavra',B.barList(Object.entries(c.uf_titulos).map(([u,v])=>[manifest.ufs[u]?.nome||u,v]).sort((a,b)=>b[1]-a[1]),{fmt:nf,max:10}))+
  B.card('Substâncias da ANM incluídas',B.barList(c.subs.map(([s,n])=>[nice(s),n]),{fmt:nf,max:15}),{note:'Usos declarados: '+c.usos.map(u=>u[0]+' ('+nf(u[1])+')').join(', ')})+
  '</div>';
 $('commVoltar').onclick=()=>{atual=null;lista(d)};
 $('commAno').onchange=()=>{anoCfem=$('commAno').value;perfil(nome)};
 const abrir=uf=>{showView('explore');window.setCommodityFilter?.(nome,new Set(c.subs.map(s=>s[0])),uf)};
 $('commMapa').onclick=()=>abrir(topUF[0]?.[0]);
 root.querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.onclick=()=>{if(c.ufs[p.dataset.uf])abrir(p.dataset.uf)});
 document.dispatchEvent(new CustomEvent('igcommodity',{detail:nome}));
}
function phaseDonut(fases,tot){let a=-Math.PI/2,o='';fases.forEach(([k,v])=>{const da=v/tot*Math.PI*2,a2=a+da,L=da>Math.PI?1:0,P=(r,g)=>(90+r*Math.cos(g)).toFixed(2)+' '+(90+r*Math.sin(g)).toFixed(2);o+=fases.length===1?'<circle cx="90" cy="90" r="57" fill="none" stroke="'+phaseColor(k)+'" stroke-width="26"/>':'<path d="M'+P(70,a)+'A70 70 0 '+L+' 1 '+P(70,a2)+'L'+P(44,a2)+'A44 44 0 '+L+' 0 '+P(44,a)+'Z" fill="'+phaseColor(k)+'" stroke="#fff" stroke-width="1.2"><title>'+safe(nice(k)+': '+nf(v))+'</title></path>';a=a2});
 return '<div class="donut"><svg viewBox="0 0 180 180">'+o+'<text x="90" y="88" text-anchor="middle" class="dc1">'+nf(tot)+'</text><text x="90" y="105" text-anchor="middle" class="dc2">processos</text></svg><ul>'+fases.map(([k,v])=>'<li><i style="background:'+phaseColor(k)+';border:1px solid '+phaseBorder(k)+'"></i><span>'+safe(nice(k))+'</span><b>'+nf(v)+'</b></li>').join('')+'</ul></div>'}
window.IntegraCommodities={phaseDonut,render,open:n=>{atual=n;showView('commodities')}};
})();
