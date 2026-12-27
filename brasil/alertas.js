/* UnificaGeo Brasil · Alertas: o que a pessoa acompanha (processos, empresas, estados, commodities),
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
async function iaAlertas(sv){
 const box=$('alertIA');if(!box)return;let d;try{const r=await fetch('/brasil/ia/novos.json?v='+encodeURIComponent(manifest?.execucao||''));if(!r.ok)return;d=await r.json()}catch{return}
 const meus=new Set(sv.map(x=>x.p)),ev=(d.eventos||[]).filter(e=>meus.has(e.p)||st.ufs.includes(e.uf)).sort((a,b)=>b.data.localeCompare(a.data));
 box.hidden=false;
 box.innerHTML='<div class="alerthead"><div><h3>Mineração nova vista por satélite</h3><p class="mut small">Quando o modelo de IA Amazon Mining Watch (Earth Genome) publica uma atualização, o UnificaGeo compara com a anterior e avisa aqui os processos salvos e os estados acompanhados que ganharam áreas novas com sinal de mineração. As atualizações saem a cada poucos meses e só cobrem a bacia amazônica. Última conferência: '+brdate(d.atualizado||'')+'.</p></div></div>'+
 (!ev.length?'<p class="empty">Nenhuma detecção nova nos processos salvos ou nos estados que você acompanha.</p>':
 '<div class="alertlist">'+ev.slice(0,60).map(e=>'<button class="alertitem" data-p="'+safe(e.p)+'" data-uf="'+safe(e.uf)+'" data-ia="1"><span class="ntype t-evento">IA</span><b>'+safe(e.p)+'</b><span>'+(meus.has(e.p)?'Processo salvo':'Estado acompanhado: '+safe(e.uf))+'</span><small>Áreas com sinal de mineração: '+nf(e.antes)+' → '+nf(e.agora)+'</small><em>'+brdate(e.data)+'</em></button>').join('')+'</div>'+(ev.length>60?'<p class="mut small">Mostrando 60 de '+nf(ev.length)+'.</p>':''));
 box.querySelectorAll('[data-ia]').forEach(b=>b.onclick=()=>window.open('processo.html?n='+encodeURIComponent(b.dataset.p)+'#ppSat','_blank'));
}
async function render(){
 const root=$('alertContent');if(!manifest){root.innerHTML='<p class="mut">Aguardando a base nacional.</p>';return}
 await Promise.all([loadSubs(),loadFeeds()]);
 const pend=pendentes(),sv=Object.values(saved||{});
 const coms=[...new Set(subMap.values())].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const ufs=Object.entries(manifest.ufs).sort((a,b)=>a[1].nome.localeCompare(b[1].nome,'pt-BR'));
 const temNov=!!manifest.novidades;
 root.innerHTML=
 '<section class="alertbox"><div class="alerthead"><div><h3>Mudanças nos itens que você acompanha</h3><p class="mut small">'+(st.visto?'Desde sua última visita ('+brdate(st.visto)+').':'Na atualização mais recente.')+'</p></div>'+(pend.length?'<button class="button" id="alertVisto">Marcar tudo como visto</button>':'')+'</div>'+
  (!temNov?'<p class="notice">As novidades começam a aparecer depois da próxima atualização diária. O que você escolher abaixo já fica guardado.</p>':
   !segueAlgo()?'<p class="empty">Você ainda não acompanha nada. Escolha estados, commodities ou empresas abaixo, ou salve processos nas fichas.</p>':
   !pend.length?'<p class="empty">Nenhuma mudança nova. Tudo em dia.</p>':
   '<p><b>'+nf(pend.length)+'</b> '+(pend.length>1?'mudanças':'mudança')+'.</p><div class="alertlist">'+pend.slice(0,80).map(i=>'<button class="alertitem" data-p="'+safe(i.p)+'" data-uf="'+safe(i.uf?.[0]||'')+'" data-t="'+i.t+'"><span class="ntype t-'+i.t+'">'+({novo:'Novo',fase:'Fase',titular:'Titular',evento:'Evento',saiu:'Saiu'}[i.t])+'</span><b>'+safe(i.p)+'</b><span>'+safe(i.ti||'—')+'</span><small>'+safe(nice(i.s)||'')+' · '+safe((i.m||[]).join(', ')||(i.uf||[]).join(', '))+(i.t==='fase'?' · '+safe(nice(i.fa))+' → '+safe(nice(i.f)):'')+'</small><em>'+safe(i.motivo)+' · '+brdate(i.dia)+'</em></button>').join('')+'</div>'+(pend.length>80?'<p class="mut small">Mostrando 80. Veja todas em Novidades com "Só o que acompanho".</p>':''))+
 '</section>'+
 '<section class="alertbox" id="alertIA" hidden></section>'+
 '<h3 class="hsec">O que você acompanha</h3><div class="alertgrid">'+
  '<section class="indicator-chart"><h4>Processos salvos <span class="mut">('+nf(sv.length)+')</span></h4>'+(sv.length?'<p class="chips">'+sv.slice(0,12).map(x=>'<span class="fchip">'+safe(x.p)+'</span>').join('')+(sv.length>12?' <span class="mut">+'+nf(sv.length-12)+'</span>':'')+'</p>':'<p class="mut small">Abra a ficha de um processo e toque em ☆ Salvar.</p>')+'<button class="button" data-go="saved">Ver salvos</button></section>'+
  '<section class="indicator-chart"><h4>Empresas <span class="mut">('+nf(st.empresas.length)+')</span></h4><p class="chips">'+st.empresas.map(v=>chip('empresas',v)).join('')+'</p><div class="addrow"><label class="sr-only" for="alertEmp">Buscar empresa</label><input class="input" id="alertEmp" type="search" placeholder="Nome da empresa" autocomplete="off" list="alertEmpList"><datalist id="alertEmpList"></datalist><button class="button" id="alertEmpAdd">Acompanhar</button></div><p class="mut small" id="alertEmpMsg" role="status"></p></section>'+
  '<section class="indicator-chart"><h4>Estados <span class="mut">('+nf(st.ufs.length)+')</span></h4><p class="chips">'+st.ufs.map(v=>chip('ufs',v,manifest.ufs[v]?.nome)).join('')+'</p><div class="addrow"><label class="sr-only" for="alertUF">Estado</label><select class="input" id="alertUF"><option value="">Escolha um estado</option>'+ufs.filter(([u])=>!st.ufs.includes(u)).map(([u,m])=>'<option value="'+u+'">'+safe(m.nome)+'</option>').join('')+'</select><button class="button" id="alertUFAdd">Acompanhar</button></div></section>'+
  '<section class="indicator-chart"><h4>Commodities <span class="mut">('+nf(st.commodities.length)+')</span></h4><p class="chips">'+st.commodities.map(v=>chip('commodities',v)).join('')+'</p><div class="addrow"><label class="sr-only" for="alertCom">Commodity</label><select class="input" id="alertCom"><option value="">Escolha uma commodity</option>'+coms.filter(c=>!st.commodities.includes(c)).map(c=>'<option>'+safe(c)+'</option>').join('')+'</select><button class="button" id="alertComAdd">Acompanhar</button></div></section>'+
 '</div>'+
 '<h3 class="hsec">Receber por e-mail, direto do UnificaGeo</h3><section class="indicator-chart wide mailbox"><p>O UnificaGeo confere a base da ANM todo dia e manda por e-mail as mudanças no que você acompanha (processos salvos, empresas, estados e commodities escolhidos acima). Dias sem mudança não geram mensagem.</p>'+
  '<ol class="small"><li>Escolha acima o que quer acompanhar.</li><li>Clique em <b>Criar alerta por e-mail</b>. Abre uma página do GitHub (onde o site fica hospedado) com o pedido pronto; é preciso uma conta gratuita do GitHub.</li><li>Clique em <b>Create</b> (Criar). Você recebe na hora um e-mail de confirmação e, depois, um e-mail por dia com mudanças.</li></ol>'+
  '<div class="mailopts"><label><input type="checkbox" id="mailEv"> Incluir novos eventos (são muitos; deixe desligado para receber só processos novos, mudanças de fase e de titular)</label></div>'+
  '<div class="row"><button class="button primary" id="mailCriar"'+(segueAlgo()?'':' disabled')+'>Criar alerta por e-mail</button></div>'+
  '<p class="mut small">'+(segueAlgo()?'Vai acompanhar: '+safe(resumoMail())+'.':'Escolha pelo menos um item acima para criar o alerta.')+' O pedido fica público no GitHub (a lista do que você acompanha aparece lá; seu e-mail não). Para parar de receber, feche a issue. Para mudar o que acompanha, crie um alerta novo e feche o antigo.</p></section>'+
 '<h3 class="hsec">Receber no leitor de notícias ou no e-mail (RSS)</h3><section class="indicator-chart wide rssbox"><p>Cada feed abaixo é atualizado todo dia pelo UnificaGeo. Copie o link e cole no seu leitor de RSS (Feedly, Inoreader, Outlook em "Feeds RSS") ou num serviço de RSS por e-mail para receber as mudanças na caixa de entrada.</p><details class="emailhow"><summary><b>Outra opção: RSS por e-mail, em 3 passos</b></summary><ol><li>Clique em <b>Copiar link</b> no feed que quer acompanhar (do Brasil, de um estado ou de uma commodity).</li><li>Abra um serviço gratuito que transforma RSS em e-mail, como o <a href="https://blogtrottr.com/" target="_blank" rel="noopener">Blogtrottr ↗</a> ou um applet “RSS para e-mail” do <a href="https://ifttt.com/" target="_blank" rel="noopener">IFTTT ↗</a>.</li><li>Cole o link, informe seu e-mail e escolha receber uma vez por dia. Pronto: a cada atualização chega um resumo das novidades.</li></ol><p class="mut small">O UnificaGeo não guarda seu e-mail: o envio é feito pelo serviço que você escolher.</p></details>'+feedRows()+
  '<details><summary>Todos os feeds ('+nf(feeds.feeds.length)+')</summary><div class="rssall">'+feeds.feeds.map(f=>'<a href="/brasil/rss/'+safe(f.arquivo)+'" target="_blank" rel="noopener">'+safe(f.nome.replace(/^(?:UnificaGeo|IntegraGeo)( Brasil)? · /,''))+'</a>').join('')+'</div></details></section>'+
 '<p class="mut small">Os itens acompanhados ficam guardados só neste navegador. Em outro aparelho, escolha de novo ou use os feeds RSS.</p>';
 root.querySelectorAll('.fchip button').forEach(b=>b.onclick=()=>toggle(b.dataset.k,b.dataset.v));
 root.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>showView(b.dataset.go));
 root.querySelectorAll('.alertitem').forEach(b=>b.onclick=()=>{if(b.dataset.t==='saiu'){window.igToast?.('Este processo saiu da base ativa do SIGMINE.');return}showView('explore');openUF(b.dataset.uf,b.dataset.p)});
 root.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>{navigator.clipboard?.writeText(b.dataset.copy).then(()=>{window.igToast?.('Link do feed copiado. Cole no seu leitor de RSS.')})});
 iaAlertas(sv);
 if($('mailCriar'))$('mailCriar').onclick=criarMail;
 if($('alertVisto'))$('alertVisto').onclick=()=>{st.visto=newsData?.dias?.[0]?.data||st.visto;salvar();render()};
 $('alertUFAdd').onclick=()=>{const v=$('alertUF').value;if(v&&!has('ufs',v))toggle('ufs',v)};
 $('alertComAdd').onclick=()=>{const v=$('alertCom').value;if(v&&!has('commodities',v))toggle('commodities',v)};
 let t;$('alertEmp').oninput=()=>{clearTimeout(t);t=setTimeout(async()=>{const r=await window.IntegraEmpresas?.buscar($('alertEmp').value).catch(()=>[])||[];$('alertEmpList').innerHTML=r.map(x=>'<option value="'+safe(x[0])+'">'+nf(x[2])+' processos</option>').join('')},250)};
 $('alertEmpAdd').onclick=async()=>{const v=$('alertEmp').value.trim();if(!v)return;const r=await window.IntegraEmpresas?.buscar(v).catch(()=>[])||[];const ex=r.find(x=>clean(x[0])===clean(v))||(r.length===1?r[0]:null);if(!ex){setText('alertEmpMsg',r.length?'Escolha um nome da lista.':'Empresa não encontrada na base atual.');return}if(!has('empresas',ex[0]))toggle('empresas',ex[0])};
}
function cfgMail(){return {processos:Object.keys(saved||{}).slice(0,250),empresas:st.empresas.slice(0,50),ufs:st.ufs.slice(),commodities:st.commodities.slice(0,40),tipos:['novo','fase','titular','saiu'].concat($('mailEv')?.checked?['evento']:[])}}
function resumoMail(){const c=cfgMail(),p=[];if(c.processos.length)p.push(nf(c.processos.length)+' processo(s) salvo(s)');if(c.empresas.length)p.push(c.empresas.length+' empresa(s)');if(c.ufs.length)p.push('estados '+c.ufs.join(', '));if(c.commodities.length)p.push(c.commodities.join(', '));return p.join('; ')}
function criarMail(){const c=cfgMail();const titulo='Alerta UnificaGeo · '+resumoMail().slice(0,120);
 const corpo='<!-- integrageo-alerta v1 -->\nQuero receber por e-mail as mudanças diárias do UnificaGeo Brasil nos itens abaixo.\nNão altere o bloco abaixo. Para parar de receber, feche esta issue.\n\n```json\n'+JSON.stringify(c)+'\n```\n';
 const u='https://github.com/minerago/minerago.github.io/issues/new?title='+encodeURIComponent(titulo)+'&body='+encodeURIComponent(corpo);
 if(u.length>7800){window.igToast?.('Lista grande demais para um alerta só. Acompanhe menos processos salvos ou divida em dois alertas.');return}
 window.open(u,'_blank','noopener')}
function feedRows(){
 const by=f=>feeds.feeds.find(f);const lista=[by(f=>f.arquivo==='brasil.xml'),...st.ufs.map(u=>by(f=>f.uf===u)),...st.commodities.map(c=>by(f=>f.commodity===c))].filter(Boolean);
 const abs=f=>new URL('/brasil/rss/'+f.arquivo,location.origin).href;
 return '<div class="rsslist">'+lista.map(f=>'<div class="rssrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19h.01M5 12a7 7 0 0 1 7 7M5 5a14 14 0 0 1 14 14"/></svg><b>'+safe(f.nome.replace(/^(?:UnificaGeo|IntegraGeo)( Brasil)? · /,''))+'</b><button class="button" data-copy="'+safe(abs(f))+'">Copiar link</button><a class="button" href="/brasil/rss/'+safe(f.arquivo)+'" target="_blank" rel="noopener">Abrir</a></div>').join('')+'</div>'+(st.ufs.length||st.commodities.length?'':'<p class="mut small">Ao acompanhar estados ou commodities, os feeds deles aparecem aqui.</p>')}
window.IntegraAlertas={render,update,has,toggle,matches,segue:segueAlgo};
setTimeout(update,0);
})();
