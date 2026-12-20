/* IntegraGeo Brasil · Indicadores › Pesquisa mineral.
   Investimento declarado nos relatórios de pesquisa (DIPEM/ANM) e relatórios finais aprovados (SCM/ANM).
   Dados do robô scripts/pesquisa_brasil.py em indicadores/pesquisa.json.gz. */
(function(){
'use strict';
const B=IntegraBR;
const money=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format(v);
const nice=s=>{s=String(s||'');if(!s||s==='-')return 'Não informado';return s.charAt(0)+s.slice(1).toLocaleLowerCase('pt-BR')};
const titulo=s=>String(s||'').toLocaleLowerCase('pt-BR').replace(/(^|\s|-)(\p{L})/gu,(m,a,b)=>a+b.toLocaleUpperCase('pt-BR')).replace(/ (De|Da|Do|Das|Dos|E) /g,x=>x.toLowerCase());
let ano=null;
async function render(root,uf,status){
 let d;try{d=await window.IntegraMercado.getJSON('indicadores/pesquisa.json.gz')}catch(e){root.innerHTML='<div class="notice">Dados de pesquisa mineral ainda não publicados pelo robô.</div>';return}
 const serie=uf?Object.entries(d.uf.filter(x=>x[1]===uf).reduce((o,x)=>(o[x[0]]=(o[x[0]]||0)+x[2],o),{})).sort():d.nac.map(x=>[x[0],x[1]]);
 const anos=serie.filter(x=>x[1]>0).map(x=>x[0]).reverse();if(!anos.includes(ano))ano=anos[0];
 const val=a=>serie.find(x=>x[0]===a)?.[1]||0,tot=val(ano),ant=val(String(+ano-1));
 const soma=(arr,key,filt)=>{const o={};arr.filter(filt).forEach(x=>{const k=key(x);o[k]=(o[k]||0)+x[x.length-1]});return Object.entries(o).sort((a,b)=>b[1]-a[1])};
 const subs=soma(d.sub,x=>nice(x[1]),x=>x[0]===ano&&(!uf||x[2]===uf)),etapas=soma(d.etapa,x=>x[1],x=>x[0]===ano&&(!uf||x[2]===uf));
 const muns=soma(d.mun,x=>(x[2]?titulo(x[2]):x[1])+(uf?'':' ('+x[3]+')'),x=>x[0]===ano&&(!uf||x[3]===uf));
 const porUF={};d.uf.filter(x=>x[0]===ano).forEach(x=>porUF[x[1]]=(porUF[x[1]]||0)+x[2]);
 const rfp=uf?(d.rfp_aprovados.uf[uf]||0):d.rfp_aprovados.total;
 const rfpSub=soma(d.rfp_aprovados.sub.map(x=>[x[1],x[0],x[2]]),x=>nice(x[1]),x=>!uf||x[0]===uf);
 root.innerHTML='<label class="label" for="pesqAno">Ano</label><select class="input" id="pesqAno">'+anos.map(a=>'<option'+(a===ano?' selected':'')+'>'+a+'</option>').join('')+'</select>'+
  B.kpis([{main:true,label:'Investimento em pesquisa · '+ano,value:money(tot),delta:ant?(tot/ant-1)*100:null,deltaLabel:'vs '+(+ano-1)},
   (s1=>({label:'Substância com mais investimento',value:s1?.[0]||'—',note:s1?money(s1[1])+' em '+ano:''}))(subs.find(x=>x[0]!=='Não informado')),
   {label:'Etapa com mais gasto',value:etapas[0]?.[0]||'—',note:etapas[0]?money(etapas[0][1]):''},
   {label:'Relatórios finais aprovados',value:nf(rfp),note:'processos com relatório de pesquisa aprovado pela ANM'}])+
  B.card('Investimento declarado em pesquisa mineral'+(uf?' · '+(manifest?.ufs?.[uf]?.nome||uf):' · Brasil'),B.columnChart(serie,{fmt:money,fmtAxis:money,highlight:ano}),{wide:true,note:'Valores nominais declarados pelos titulares nos relatórios de pesquisa entregues à ANM. O ano mais recente costuma estar incompleto, porque os relatórios chegam com atraso.'})+
  (uf?'':B.card('Investimento por estado · '+ano,B.ufMap(states,porUF,{fmt:money})))+
  B.card('Substâncias · '+ano,B.barList(subs,{fmt:money,max:12}))+
  B.card('Etapas da pesquisa · '+ano,B.barList(etapas,{fmt:money,max:12}))+
  B.card('Municípios com mais investimento · '+ano,B.barList(muns,{fmt:money,max:12}),{note:'Parte do investimento declarado não informa município ou estado; por isso a soma do mapa e desta lista fica abaixo do total.'})+
  B.card('Relatórios finais aprovados por substância',B.barList(rfpSub,{fmt:nf,max:12}),{note:'Total acumulado da base aberta da ANM. O volume das reservas declaradas não é publicado em dados abertos (só no Anuário Mineral, em PDF).'})+
  (d.descartadas?.length?'<p class="mut small">'+d.descartadas.length+' declaração(ões) com valor acima de R$ 1 bi numa única linha (erro evidente de digitação na base da ANM) ficaram fora das somas.</p>':'')+'<p class="mut small">Fontes: DIPEM e SCM, dados abertos da ANM, '+safe(d.gerado.split('-').reverse().join('/'))+'.</p>';
 $('pesqAno').onchange=()=>{ano=$('pesqAno').value;render(root,uf,status)};
 root.querySelector('.ufmap select')?.addEventListener('change',e=>{$('indUF').value=e.target.value;$('indUF').dispatchEvent(new Event('change'))});
 root.querySelectorAll('.ufmap path[data-uf]').forEach(p=>p.addEventListener('click',()=>{$('indUF').value=p.dataset.uf;$('indUF').dispatchEvent(new Event('change'))}));
 status&&status('Pesquisa mineral · DIPEM e SCM / ANM');
}
// municípios que mais dependem da CFEM (cartão dentro da aba CFEM)
async function dependencia(el,uf){
 if(!el)return;let d;try{d=await window.IntegraMercado.getJSON('indicadores/dependencia-cfem.json.gz')}catch{el.innerHTML='';return}
 const L=d.municipios.filter(x=>!uf||x[2]===uf).filter(x=>x[6]>0);if(!L.length){el.innerHTML='';return}
 const nome=x=>{const n=String(x[1]||x[0]);return (n===n.toUpperCase()?n.charAt(0)+n.slice(1).toLocaleLowerCase('pt-BR'):n)+(uf?'':' ('+x[2]+')')};
 const pct=v=>v.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
 const acima10=L.filter(x=>x[6]>=10).length,acima5=L.filter(x=>x[6]>=5).length;
 el.innerHTML=B.card('Municípios que mais dependem da CFEM'+(uf?' · '+(manifest?.ufs?.[uf]?.nome||uf):''),
  '<p class="mut small">'+nf(acima10)+' municípios recebem 10% ou mais da sua receita corrente em CFEM; '+nf(acima5)+' recebem 5% ou mais.</p>'+B.barList(L.slice(0,15).map(x=>[nome(x)+' · '+money(x[4])+' em '+x[3],x[6]]),{fmt:pct,max:15}),
  {note:'Cota-parte da CFEM recebida dividida pela receita corrente bruta da prefeitura, na Declaração de Contas Anuais (SICONFI/Tesouro Nacional) mais recente entregue. Mostra o quanto o orçamento do município depende da mineração.'});
}
window.IntegraPesquisa={render,dependencia};
})();
