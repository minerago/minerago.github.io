/* IntegraGeo Brasil · Alertas: o que a pessoa acompanha (processos, empresas, estados, commodities),
   mudanças desde a última visita e feeds RSS para receber no leitor ou no e-mail. Tudo fica neste navegador. */
(function(){
'use strict';
const B=IntegraBR;
const KEY='alertas';
const VAZIO={empresas:[],ufs:[],commodities:[],visto:null};
let st=Object.assign({},VAZIO,readLocal(KEY,{}));['empresas','ufs','commodities'].forEach(k=>{if(!Array.isArray(st[k]))st[k]=[]});
let feeds=null,subMap=null;
const salvar=()=>{writeLocal(KEY,st);update()};
const has=(k,v)=>st[k]?.includes(v);
function toggle(k,v){const i=st[k].indexOf(v);if(i>=0)st[k].splice(i,1);else st[k].push(v);salvar();if(view==='alertas')render();return i<0}
async function loadFeeds(){if(feeds)return feeds;for(const u of ['/brasil/rss/feeds.json']){try{const r=await B.fetchRetry(u+'?v='+encodeURIComponent(manifest?.execucao||''));if(r.ok)return feeds=await r.json()}catch{}}return feeds={feeds:[]}}
async function loadSubs(){if(subMap)return subMap;subMap=new Map();try{const base=typeof dataBase!=='undefined'?dataBase:'/brasil/dados/';let r=await fetch(base+'commodities.json?v='+encodeURIComponent(manifest?.execucao||'')).catch(()=>null);if(!r||!r.ok)r=await fetch('/brasil/dados/commodities.json');const d=await r.json();Object.entries(d.commodities).forEach(([n,c])=>c.subs.forEach(([s])=>subMap.set(s,n)))}catch{}return subMap}
const segueAlgo=()=>Object.keys(typeof saved==='object'?saved:{}).length||st.empresas.length||st.ufs.length||st.commodities.length;
function motivo(i){
 if(saved?.[i.p])return 'Processo salvo';
 if(st.empresas.includes(i.ti)||(i.ta&&st.empresas.includes(i.ta)))return 'Empresa';
 const c=subMap?.get(i.s);if(c&&st.commodities.includes(c))return c;
 const u=(i.uf||[]).find(u=>st.ufs.includes(u));if(u)return manifest?.ufs?.[u]?.nome||u;
 return null}
function pendentes(){
 const dias=(typeof newsData!=='undefined'&&newsData?.dias)||[];if(!dias.length||!segueAlgo())return [];
 const novos=st.visto?dias.filter(d=>d.data>st.visto):dias.slice(0,1);const out=[];
 novos.forEach(d=>d.itens.forEach(i=>{const m=motivo(i);if(m)out.push({...i,dia:d.data,motivo:m})}));return out}
async function update(){await loadSubs();const n=pendentes().length,b=$('alertCount');if(!b)return;b.textContent=n>999?Math.round(n/1000)+' mil':n;b.hidden=!n}
const matches=i=>!!motivo(i);
function chip(k,v,t){return '<span class="fchip">'+safe(t||v)+'<button type="button" aria-label="Deixar de acompanhar '+safe(t||v)+'" data-k="'+k+'" data-v="'+safe(v)+'">×</button></span>'}
async function render(){
 const root=$('alertContent');if(!manifest){root.innerHTML='<p class="mut">Aguardando a base nacional.</p>';return}
 await Promise.all([loadSubs(),loadFeeds()]);
 const pend=pendentes(),sv=Object.values(saved||{});
 const coms=[...new Set(subMap.values())].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const ufs=Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR'));
 const temNov=!!manifest.novidades;
 root.innerHTML=
 '<section class="alertbox"><div class="alerthead"><div><h3>Mudanças nos itens que você acompanha</h3><p class="mut small">'+(st.visto?'Desde sua última visita ('+brdate(st.visto)+').':'Na atualização mais recente.')+'</p></div>'+(pend.length?'<button class="button" id="alertVisto">Marcar tudo como visto</button>':'')+'</div>'+
  (!temNov?'<p class="notice">As novidades começam a aparecer depois da próxima atualização diária do robô. O que você escolher abaixo já fica guardado.</p>':
   !segueAlgo()?'<p class="empty">Você ainda não acompanha nada. Escolha estados, commodities ou empresas abaixo, ou salve processos nas fichas.</p>':
   !pend.length?'<p class="empty">Nenhuma mudança nova. Tudo em dia.</p>':
   '<p><b>'+nf(pend.length)+'</b> '+(pend.length>1?'mudanças':'mudança')+'.</p><div class="alertlist">'+pend.slice(0,80).map(i=>'<button class="alertitem" data-p="'+safe(i.p)+'" data-uf="'+safe(i.uf?.[0]||'')+'" data-t="'+i.t+'"><span class="ntype t-'+i.t+'">'+({novo:'Novo',fase:'Fase',titular:'Titular',evento:'Evento',saiu:'Saiu'}[i.t])+'</span><b>'+safe(i.p)+'</b><span>'+safe(i.ti||'—')+'</span><small>'+safe(nice(i.s)||'')+' · '+safe((i.m||[]).join(', ')||(i.uf||[]).join(', '))+(i.t==='fase'?' · '+safe(nice(i.fa))+' → '+safe(nice(i.f)):'')+'</small><em>'+safe(i.motivo)+' · '+brdate(i.dia)+'</em></button>').join('')+'</div>'+(pend.length>80?'<p class="mut small">Mostrando 80. Veja todas em Novidades com "Só o que acompanho".</p>':''))+
 '</section>'+
 '<h3 class="hsec">O que você acompanha</h3><div class="alertgrid">'+
  '<section class="indicator-chart"><h4>Processos salvos <span class="mut">('+nf(sv.length)+')</span></h4>'+(sv.length?'<p class="chips">'+sv.slice(0,12).map(x=>'<span class="fchip">'+safe(x.p)+'</span>').join('')+(sv.length>12?' <span class="mut">+'+nf(sv.length-12)+'</span>':'')+'</p>':'<p class="mut small">Abra a ficha de um processo e toque em ☆ Salvar.</p>')+'<button class="button" data-go="saved">Ver salvos</button></section>'+
  '<section class="indicator-chart"><h4>Empresas <span class="mut">('+nf(st.empresas.length)+')</span></h4><p class="chips">'+st.empresas.map(v=>chip('empresas',v)).join('')+'</p><div class="addrow"><label class="sr-only" for="alertEmp">Buscar empresa</label><input class="input" id="alertEmp" type="search" placeholder="Nome da empresa" autocomplete="off" list="alertEmpList"><datalist id="alertEmpList"></datalist><button class="button" id="alertEmpAdd">Acompanhar</button></div><p class="mut small" id="alertEmpMsg" role="status"></p></section>'+
  '<section class="indicator-chart"><h4>Estados <span class="mut">('+nf(st.ufs.length)+')</span></h4><p class="chips">'+st.ufs.map(v=>chip('ufs',v,manifest.ufs[v]?.nome)).join('')+'</p><div class="addrow"><label class="sr-only" for="alertUF">Estado</label><select class="input" id="alertUF"><option value="">Escolha um estado</option>'+ufs.filter(([u])=>!st.ufs.includes(u)).map(([u,m])=>'<option value="'+u+'">'+safe(m.nome)+'</option>').join('')+'</select><button class="button" id="alertUFAdd">Acompanhar</button></div></section>'+
  '<section class="indicator-chart"><h4>Commodities <span class="mut">('+nf(st.commodities.length)+')</span></h4><p class="chips">'+st.commodities.map(v=>chip('commodities',v)).join('')+'</p><div class="addrow"><label class="sr-only" for="alertCom">Commodity</label><select class="input" id="alertCom"><option value="">Escolha uma commodity</option>'+coms.filter(c=>!st.commodities.includes(c)).map(c=>'<option>'+safe(c)+'</option>').join('')+'</select><button class="button" id="alertComAdd">Acompanhar</button></div></section>'+
 '</div>'+
 '<h3 class="hsec">Receber no leitor de notícias ou no e-mail (RSS)</h3><section class="indicator-chart wide rssbox"><p>Cada feed abaixo é atualizado todo dia pelo robô do IntegraGeo. Copie o link e cole no seu leitor de RSS (Feedly, Inoreader, Outlook em "Feeds RSS") ou num serviço de RSS por e-mail para receber as mudanças na caixa de entrada.</p><details class="emailhow" open><summary><b>Receber por e-mail, em 3 passos</b></summary><ol><li>Clique em <b>Copiar link</b> no feed que quer acompanhar (do Brasil, de um estado ou de uma commodity).</li><li>Abra um serviço gratuito que transforma RSS em e-mail, como o <a href="https://blogtrottr.com/" target="_blank" rel="noopener">Blogtrottr ↗</a> ou um applet “RSS para e-mail” do <a href="https://ifttt.com/" target="_blank" rel="noopener">IFTTT ↗</a>.</li><li>Cole o link, informe seu e-mail e escolha receber uma vez por dia. Pronto: a cada atualização do robô chega um resumo das novidades.</li></ol><p class="mut small">O IntegraGeo não guarda seu e-mail: o envio é feito pelo serviço que você escolher.</p></details>'+feedRows()+
  '<details><summary>Todos os feeds ('+nf(feeds.feeds.length)+')</summary><div class="rssall">'+feeds.feeds.map(f=>'<a href="/brasil/rss/'+safe(f.arquivo)+'" target="_blank" rel="noopener">'+safe(f.nome.replace(/^IntegraGeo( Brasil)? · /,''))+'</a>').join('')+'</div></details></section>'+
 '<p class="mut small">Os itens acompanhados ficam guardados só neste navegador. Em outro aparelho, escolha de novo ou use os feeds RSS.</p>';
 root.querySelectorAll('.fchip button').forEach(b=>b.onclick=()=>toggle(b.dataset.k,b.dataset.v));
 root.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>showView(b.dataset.go));
 root.querySelectorAll('.alertitem').forEach(b=>b.onclick=()=>{if(b.dataset.t==='saiu'){window.igToast?.('Este processo saiu da base ativa do SIGMINE.');return}showView('explore');openUF(b.dataset.uf,b.dataset.p)});
 root.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>{navigator.clipboard?.writeText(b.dataset.copy).then(()=>{window.igToast?.('Link do feed copiado. Cole no seu leitor de RSS.')})});
 if($('alertVisto'))$('alertVisto').onclick=()=>{st.visto=newsData?.dias?.[0]?.data||st.visto;salvar();render()};
 $('alertUFAdd').onclick=()=>{const v=$('alertUF').value;if(v&&!has('ufs',v))toggle('ufs',v)};
 $('alertComAdd').onclick=()=>{const v=$('alertCom').value;if(v&&!has('commodities',v))toggle('commodities',v)};
 let t;$('alertEmp').oninput=()=>{clearTimeout(t);t=setTimeout(async()=>{const r=await window.IntegraEmpresas?.buscar($('alertEmp').value).catch(()=>[])||[];$('alertEmpList').innerHTML=r.map(x=>'<option value="'+safe(x[0])+'">'+nf(x[2])+' processos</option>').join('')},250)};
 $('alertEmpAdd').onclick=async()=>{const v=$('alertEmp').value.trim();if(!v)return;const r=await window.IntegraEmpresas?.buscar(v).catch(()=>[])||[];const ex=r.find(x=>clean(x[0])===clean(v))||(r.length===1?r[0]:null);if(!ex){setText('alertEmpMsg',r.length?'Escolha um nome da lista.':'Empresa não encontrada na base atual.');return}if(!has('empresas',ex[0]))toggle('empresas',ex[0])};
}
function feedRows(){
 const by=f=>feeds.feeds.find(f);const lista=[by(f=>f.arquivo==='brasil.xml'),...st.ufs.map(u=>by(f=>f.uf===u)),...st.commodities.map(c=>by(f=>f.commodity===c))].filter(Boolean);
 const abs=f=>new URL('/brasil/rss/'+f.arquivo,location.origin).href;
 return '<div class="rsslist">'+lista.map(f=>'<div class="rssrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19h.01M5 12a7 7 0 0 1 7 7M5 5a14 14 0 0 1 14 14"/></svg><b>'+safe(f.nome.replace(/^IntegraGeo( Brasil)? · /,''))+'</b><button class="button" data-copy="'+safe(abs(f))+'">Copiar link</button><a class="button" href="/brasil/rss/'+safe(f.arquivo)+'" target="_blank" rel="noopener">Abrir</a></div>').join('')+'</div>'+(st.ufs.length||st.commodities.length?'':'<p class="mut small">Ao acompanhar estados ou commodities, os feeds deles aparecem aqui.</p>')}
window.IntegraAlertas={render,update,has,toggle,matches,segue:segueAlgo};
setTimeout(update,0);
})();
