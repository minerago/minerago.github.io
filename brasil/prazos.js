/* IntegraGeo Brasil · Prazos e oportunidades.
   Lê brasil/prazos/resumo.json.gz (robô prazos_brasil.py, microdados do Cadastro Mineiro da ANM):
   prazos que vencem nos próximos 90 dias e sinais de que a área pode voltar à disponibilidade (leilão). */
(function(){
'use strict';
const B=IntegraBR;
const TIPOS={alv:['Alvará de pesquisa vence','O titular precisa entregar o relatório final de pesquisa ou pedir prorrogação até a data.'],
 exig:['Prazo de exigência','Prazo para cumprir uma exigência publicada pela ANM. Quando a ANM não informa o prazo no evento, usamos 60 dias.'],
 lavra:['Prazo para requerer lavra','Um ano após a aprovação do relatório final de pesquisa para pedir a concessão de lavra.']};
const SINAIS={alv_vencido:['Alvará vencido sem relatório final','O alvará venceu e não há relatório final nem pedido de prorrogação no Cadastro Mineiro.'],
 rfp_nao:['Relatório de pesquisa não aprovado','A ANM não aprovou o relatório final; a área tende a ir para disponibilidade.'],
 lavra_vencido:['Prazo de requerer lavra vencido','Passou um ano da aprovação do relatório sem requerimento de lavra.'],
 tah:['Taxa anual (TAH) em cobrança','Há notificação ou cobrança da TAH sem pagamento registrado depois; a falta de pagamento pode levar à nulidade do alvará.'],
 disp:['Já em disponibilidade','A área já está na fase de disponibilidade da ANM e pode entrar num edital de leilão.']};
let dados=null,leil=null,aba='prazos',fUF='',fTipo='',fBusca='',fRod='',pag=100;
const brd=n=>{n=String(n);return n.slice(6,8)+'/'+n.slice(4,6)+'/'+n.slice(0,4)};
const hojeN=()=>{const d=new Date();return d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate()};
const dias=n=>{n=String(n);return Math.round((new Date(+n.slice(0,4),+n.slice(4,6)-1,+n.slice(6,8))-new Date(new Date().toDateString()))/864e5)};
const ND=x=>/^DADO N.O CADASTRADO$/i.test(String(x||''))?'—':x;
const nomeUF=u=>manifest?.ufs?.[u]?.nome||u;

async function carregar(){return dados||(dados=await window.IntegraMercado.getJSON('prazos/resumo.json.gz'))}
function render(){
 const root=$('przContent');if(!root)return;
 if(!dados)root.innerHTML='<p class="mut">Carregando os prazos do Cadastro Mineiro…</p>';
 carregar().then(desenhar).catch(e=>{root.innerHTML='<div class="notice">Os prazos ainda não foram publicados ou estão indisponíveis agora ('+safe(e.message)+'). <button class="button" id="przRetry">Tentar de novo</button></div>';$('przRetry').onclick=()=>{dados=null;render()}});
}
function linhasAtuais(){
 const base=aba==='prazos'?dados.prazos:dados.sinais,t=clean(fBusca),d=dig(fBusca);
 return base.filter(r=>(!fUF||r[1]===fUF)&&(!fTipo||r[2]===fTipo)&&(!t||clean(r[0]+' '+r[4]+' '+r[5]+' '+r[7]).includes(t)||(d.length>3&&dig(r[0]).includes(d))));
}
const ABAS=()=>'<div class="seg" role="tablist" style="margin:6px 0 12px"><button class="button'+(aba==='prazos'?' primary':'')+'" data-aba="prazos">Prazos dos próximos '+(dados?.janela||90)+' dias</button> <button class="button'+(aba==='sinais'?' primary':'')+'" data-aba="sinais">Áreas que podem ir para leilão</button> <button class="button'+(aba==='leiloes'?' primary':'')+'" data-aba="leiloes">Leilões da ANM</button></div>';
function ligarAbas(root,fn){root.querySelectorAll('[data-aba]').forEach(b=>b.onclick=()=>{aba=b.dataset.aba;fTipo='';fRod='';pag=100;fn()})}
const brl=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0}).format(v);
function leiloes(){
 const root=$('przContent');
 if(!leil){root.innerHTML=ABAS()+'<p class="mut">Carregando os leilões da ANM…</p>';ligarAbas(root,desenhar);
  window.IntegraMercado.getJSON('leiloes/leiloes.json.gz').then(d=>{leil=d;if(aba==='leiloes')leiloes()}).catch(e=>{root.innerHTML=ABAS()+'<div class="notice">Leilões indisponíveis agora ('+safe(e.message)+').</div>';ligarAbas(root,desenhar)});return}
 const D=leil,t=clean(fBusca),d=dig(fBusca),GANHA=/arrematada|conquistada|requerido/i;
 const A=D.areas.filter(a=>(!fUF||a[7]===fUF)&&(!fTipo||a[3]===fTipo)&&(!fRod||String(a[0])===fRod)&&(!t||clean(a[2]+' '+a[6]+' '+a[10]).includes(t)||(d.length>3&&dig(a[2]).includes(d))));
 const sits={};D.areas.filter(a=>(!fUF||a[7]===fUF)&&(!fRod||String(a[0])===fRod)).forEach(a=>sits[a[3]]=(sits[a[3]]||0)+1);
 const ganhas=A.filter(a=>GANHA.test(a[3])),soma=A.reduce((s,a)=>s+(a[9]||0),0),aguard=A.filter(a=>/aguardando/i.test(a[3])).length;
 const porUF={};Object.entries(D.estoque).forEach(([u,c])=>porUF[u]=(c['Apta para Disponibilidade']||0));
 const ufs=Object.keys(manifest?.ufs||{}).sort((a,b)=>nomeUF(a).localeCompare(nomeUF(b),'pt-BR'));
 const ord=A.slice().sort((x,y)=>y[0]-x[0]||(y[9]||0)-(x[9]||0)||x[1]-y[1]);
 const tab=D.rodadas.slice().reverse().map(r=>{const s=r.situacao,g=Object.entries(s).filter(([k])=>GANHA.test(k)).reduce((a,[,v])=>a+v,0);
  return '<tr><td><a href="#" data-rod="'+r.rodada+'">'+r.rodada+'ª</a></td><td>'+nf(r.areas)+'</td><td>'+nf(g)+'</td><td>'+nf(s['Livre']||0)+'</td><td>'+nf(s['Aguardando Leilão']||0)+'</td><td>'+(r.lances?brl(r.lances):'—')+'</td><td>'+(r.maior?brl(r.maior):'—')+'</td></tr>'}).join('');
 root.innerHTML=ABAS()+
  '<div class="envbar"><label class="label">Estado <select class="input" id="przUF"><option value="">Brasil</option>'+ufs.map(u=>'<option value="'+u+'"'+(u===fUF?' selected':'')+'>'+safe(nomeUF(u))+'</option>').join('')+'</select></label>'+
  '<label class="label">Rodada <select class="input" id="przRod"><option value="">Todas</option>'+D.rodadas.map(r=>'<option value="'+r.rodada+'"'+(String(r.rodada)===fRod?' selected':'')+'>'+r.rodada+'ª rodada</option>').join('')+'</select></label>'+
  '<label class="label">Situação <select class="input" id="przTipo"><option value="">Todas</option>'+Object.entries(sits).sort((a,b)=>b[1]-a[1]).map(([k,v])=>'<option value="'+safe(k)+'"'+(k===fTipo?' selected':'')+'>'+safe(k)+' ('+nf(v)+')</option>').join('')+'</select></label>'+
  '<label class="label">Buscar <input class="input" id="przBusca" placeholder="Processo, município ou vencedor" value="'+safe(fBusca)+'"></label></div>'+
  B.kpis([{label:'Áreas ofertadas'+(fUF?' · '+nomeUF(fUF):''),value:nf(A.length),main:true},{label:'Arrematadas ou requeridas',value:nf(ganhas.length)},{label:'Com situação "Aguardando leilão"',value:nf(aguard)},{label:'Soma dos lances vencedores',value:new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format(soma)}])+
  '<div class="commgrid2">'+B.card('Rodadas de disponibilidade','<div class="tablewrap"><table class="reltab"><thead><tr><th>Rodada</th><th>Áreas</th><th>Arrematadas</th><th>Sem interessado</th><th>Aguardando</th><th>Lances</th><th>Maior lance</th></tr></thead><tbody>'+tab+'</tbody></table></div>',{note:'Contagem por linha de resultado: uma área pode aparecer em mais de uma modalidade na mesma rodada.'})+
  B.card('Áreas aptas para disponibilidade (estoque da ANM)',B.ufMap(states,porUF,{fmt:x=>nf(x)+' áreas',selected:fUF}),{note:'Áreas que a ANM já considera aptas para entrar num próximo edital.'})+'</div>'+
  '<h3 class="pfh">'+nf(ord.length)+' áreas</h3>'+
  (ord.length?'<div class="tablewrap"><table class="reltab"><thead><tr><th>Rodada</th><th>Processo</th><th>Situação</th><th>Modalidade</th><th>Regime</th><th>Município</th><th>Área (ha)</th><th>Lance vencedor</th><th>Vencedor</th></tr></thead><tbody>'+
   ord.slice(0,pag).map(a=>'<tr><td>'+a[0]+'ª · nº '+a[1]+'</td><td><a href="processo.html?n='+encodeURIComponent(a[2])+'">'+safe(a[2])+'</a></td><td>'+safe(a[3])+'</td><td>'+safe(a[4])+'</td><td>'+safe(a[5])+'</td><td>'+safe(a[6])+' ('+a[7]+')</td><td>'+nf(a[8])+'</td><td>'+(a[9]?brl(a[9]):'—')+'</td><td>'+safe(a[10]||'—')+'</td></tr>').join('')+'</tbody></table></div>'+
   '<p>'+(ord.length>pag?'<button class="button" id="przMais">Mostrar mais '+nf(Math.min(100,ord.length-pag))+'</button> ':'')+'<button class="button" id="przCsv">Baixar planilha (CSV)</button></p>':'<p class="mut">Nada encontrado com esses filtros.</p>')+
  '<p class="mut small">Desde 2020 a ANM oferece em rodadas de disponibilidade as áreas que voltam a ficar livres: primeiro em oferta pública e, havendo mais de um interessado, em leilão por proposta fechada. "Livre" quer dizer que a área não teve interessado naquela rodada. Vencedor pessoa física aparece sem nome. Fonte: SOPLE, dados abertos da ANM, '+brd(D.gerado.replace(/-/g,''))+'.</p>';
 ligarAbas(root,desenhar);
 $('przUF').onchange=e=>{fUF=e.target.value;pag=100;leiloes()};$('przRod').onchange=e=>{fRod=e.target.value;pag=100;leiloes()};$('przTipo').onchange=e=>{fTipo=e.target.value;pag=100;leiloes()};
 let tm;$('przBusca').oninput=e=>{clearTimeout(tm);tm=setTimeout(()=>{fBusca=e.target.value;pag=100;leiloes();const i=$('przBusca');i.focus();i.setSelectionRange(i.value.length,i.value.length)},350)};
 root.querySelectorAll('[data-rod]').forEach(x=>x.onclick=ev=>{ev.preventDefault();fRod=x.dataset.rod;pag=100;leiloes()});
 root.querySelector('.ufmap select')?.addEventListener('change',e=>{fUF=e.target.value;pag=100;leiloes()});
 root.querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.addEventListener('click',()=>{fUF=fUF===p.dataset.uf?'':p.dataset.uf;pag=100;leiloes()}));
 if($('przMais'))$('przMais').onclick=()=>{pag+=100;leiloes()};
 if($('przCsv'))$('przCsv').onclick=()=>{const csv=[D.campos.join(';')].concat(ord.map(a=>a.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(';'))).join('\n');
  const l=document.createElement('a');l.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));l.download='integrageo-leiloes'+(fUF?'-'+fUF:'')+'.csv';l.click()};
}
function desenhar(){
 if(aba==='leiloes')return leiloes();
 const root=$('przContent'),D=dados,TT=aba==='prazos'?TIPOS:SINAIS,L=linhasAtuais();
 const porUF={};(aba==='prazos'?D.prazos:D.sinais).filter(r=>!fTipo||r[2]===fTipo).forEach(r=>porUF[r[1]]=(porUF[r[1]]||0)+1);
 const porTipo={};(aba==='prazos'?D.prazos:D.sinais).filter(r=>!fUF||r[1]===fUF).forEach(r=>porTipo[r[2]]=(porTipo[r[2]]||0)+1);
 const h=hojeN(),prox30=D.prazos.filter(r=>(!fUF||r[1]===fUF)&&r[3]>=h&&dias(r[3])<=30).length,venc=D.prazos.filter(r=>(!fUF||r[1]===fUF)&&r[3]<h).length;
 const ufs=Object.keys(manifest?.ufs||{}).sort((a,b)=>nomeUF(a).localeCompare(nomeUF(b),'pt-BR'));
 const ord=aba==='prazos'?L.slice().sort((a,b)=>{const fa=a[3]>=h,fb=b[3]>=h;return fa!==fb?(fa?-1:1):fa?a[3]-b[3]:b[3]-a[3]}):L.slice().sort((a,b)=>(b[3]||0)-(a[3]||0));
 root.innerHTML=ABAS()+
  '<div class="envbar"><label class="label">Estado <select class="input" id="przUF"><option value="">Brasil</option>'+ufs.map(u=>'<option value="'+u+'"'+(u===fUF?' selected':'')+'>'+safe(nomeUF(u))+'</option>').join('')+'</select></label>'+
  '<label class="label">Tipo <select class="input" id="przTipo"><option value="">Todos</option>'+Object.entries(TT).map(([k,[t]])=>'<option value="'+k+'"'+(k===fTipo?' selected':'')+'>'+safe(t)+' ('+nf(porTipo[k]||0)+')</option>').join('')+'</select></label>'+
  '<label class="label">Buscar <input class="input" id="przBusca" placeholder="Processo, substância, titular ou município" value="'+safe(fBusca)+'"></label></div>'+
  (aba==='prazos'?B.kpis([{label:'Prazos na lista'+(fUF?' · '+nomeUF(fUF):''),value:nf(Object.values(porTipo).reduce((a,b)=>a+b,0)),main:true},{label:'Vencem nos próximos 30 dias',value:nf(prox30)},{label:'Vencidos há até '+D.atras+' dias',value:nf(venc)},{label:'Base do Cadastro Mineiro',value:brd(D.gerado.replace(/-/g,''))}]):
   B.kpis([{label:'Processos com sinal'+(fUF?' · '+nomeUF(fUF):''),value:nf(Object.values(porTipo).reduce((a,b)=>a+b,0)),main:true},...Object.entries(SINAIS).slice(0,3).map(([k,[t]])=>({label:t,value:nf(porTipo[k]||0)}))]))+
  '<div class="commgrid2">'+B.card(aba==='prazos'?'Prazos por estado':'Sinais por estado',B.ufMap(states,porUF,{fmt:x=>nf(x)+' processos',selected:fUF}))+
  B.card('O que significa cada tipo','<ul class="pplist">'+Object.entries(TT).map(([k,[t,d]])=>'<li><b>'+safe(t)+'.</b> '+safe(d)+'</li>').join('')+'</ul>',{note:aba==='sinais'?'Desde 2020 a ANM coloca áreas que voltam a ficar livres em disponibilidade e as oferece em leilão eletrônico. Um sinal aqui não garante que a área será liberada: depende de decisão da ANM e de recursos do titular.':'Prazos calculados a partir dos eventos e títulos do Cadastro Mineiro. Confirme sempre no processo SEI e no Cadastro Mineiro antes de agir.'})+'</div>'+
  '<h3 class="pfh">'+nf(ord.length)+' processos'+(fUF?' em '+safe(nomeUF(fUF)):'')+'</h3>'+
  (ord.length?'<div class="tablewrap"><table class="reltab"><thead><tr><th>'+(aba==='prazos'?'Data':'Desde')+'</th><th>Processo</th><th>Tipo</th><th>Substância</th><th>Titular</th><th>Município</th><th>Área (ha)</th></tr></thead><tbody>'+
   ord.slice(0,pag).map(r=>{const dd=r[3]?dias(r[3]):null;const quando=r[3]?brd(r[3])+(aba==='prazos'?' <span class="mut small">('+(dd<0?'vencido há '+(-dd)+' d':dd===0?'hoje':'em '+dd+' d')+')</span>':''):'—';
    return '<tr><td>'+quando+'</td><td><a href="processo.html?n='+encodeURIComponent(r[0])+'">'+safe(r[0])+'</a> <a class="mut small" href="./?uf='+r[1]+'&processo='+encodeURIComponent(r[0])+'" title="Ver no mapa">mapa</a></td><td>'+safe(TT[r[2]]?.[0]||r[2])+'</td><td>'+safe(ND(r[4]))+'</td><td>'+safe(ND(r[5]))+'</td><td>'+safe(r[7])+'</td><td>'+nf(r[6])+'</td></tr>'}).join('')+'</tbody></table></div>'+
   (ord.length>pag?'<p><button class="button" id="przMais">Mostrar mais '+nf(Math.min(100,ord.length-pag))+'</button> <button class="button" id="przCsv">Baixar planilha (CSV)</button></p>':'<p><button class="button" id="przCsv">Baixar planilha (CSV)</button></p>'):'<p class="mut">Nada encontrado com esses filtros.</p>')+
  '<p class="mut small">Fonte: microdados do Cadastro Mineiro (SCM), dados abertos da ANM, atualizados todo dia. Gerado em '+brd(D.gerado.replace(/-/g,''))+'.</p>';
 ligarAbas(root,desenhar);
 $('przUF').onchange=e=>{fUF=e.target.value;pag=100;desenhar()};
 $('przTipo').onchange=e=>{fTipo=e.target.value;pag=100;desenhar()};
 let tm;$('przBusca').oninput=e=>{clearTimeout(tm);tm=setTimeout(()=>{fBusca=e.target.value;pag=100;desenhar();const i=$('przBusca');i.focus();i.setSelectionRange(i.value.length,i.value.length)},350)};
 root.querySelector('.ufmap select')?.addEventListener('change',e=>{fUF=e.target.value;pag=100;desenhar()});
 root.querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.addEventListener('click',()=>{fUF=fUF===p.dataset.uf?'':p.dataset.uf;pag=100;desenhar()}));
 if($('przMais'))$('przMais').onclick=()=>{pag+=100;desenhar()};
 $('przCsv').onclick=()=>{const cab=['data','processo','uf','tipo','substancia','titular','municipio','area_ha'];
  const csv=[cab.join(';')].concat(ord.map(r=>[r[3]?brd(r[3]):'',r[0],r[1],TT[r[2]]?.[0]||r[2],r[4],r[5],r[7],String(r[6]).replace('.',',')].map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(';'))).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download='integrageo-'+aba+(fUF?'-'+fUF:'')+'.csv';a.click()};
}
window.IntegraPrazos={render};
})();
