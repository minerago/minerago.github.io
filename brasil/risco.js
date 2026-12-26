/* IntegraGeo Brasil · Nota de risco 0–100 de um processo minerário.
   Regras explícitas, com pontos, justificativa e fonte para cada item. Nada aqui é "caixa-preta":
   cada ponto somado aparece no dossiê com o dado que o sustenta.
   Uso: IntegraRisco.avaliar(feature, {uf, todos, base}) → Promise<resultado>; IntegraRisco.html(resultado). */
(function(){
'use strict';
const RAW='https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/',LOCAL='/brasil/';
const ANM='https://geo.anm.gov.br/arcgis/rest/services/';
const VERSAO='1.6 (dez/2026)';
const h32=t=>{let x=0;for(const ch of t)x=(Math.imul(x,31)+ch.codePointAt(0))>>>0;return x};
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=n=>Number(n||0).toLocaleString('pt-BR');
const dec=(n,d=1)=>Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:d});
const brl=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0}).format(c/100);
const brd=s=>s?s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4):'';
const cache=new Map();
function get(path){
 if(!cache.has(path))cache.set(path,(async()=>{for(const base of [RAW,LOCAL]){try{const r=await fetch(base+path,{cache:'no-cache'});if(!r.ok)continue;let b=await r.arrayBuffer();const u=new Uint8Array(b);
  if(u[0]===31&&u[1]===139)b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();return JSON.parse(new TextDecoder().decode(b))}catch{}}throw Error('indisponível: '+path)})());
 const p=cache.get(path);p.catch(()=>cache.delete(path));return p}
async function anm(path,params){
 const body=new URLSearchParams({f:'json',outFields:'*',returnGeometry:'true',outSR:'4326',...params});
 const r=await fetch(ANM+path+'/query',{method:'POST',body,signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('ANM');const j=await r.json();if(j.error)throw Error('ANM');return j.features||[]}
const km=(a,b)=>{const R=6371,t=Math.PI/180,dLa=(b[1]-a[1])*t,dLo=(b[0]-a[0])*t,x=Math.sin(dLa/2)**2+Math.cos(a[1]*t)*Math.cos(b[1]*t)*Math.sin(dLo/2)**2;return 2*R*Math.asin(Math.sqrt(x))};
const polys=g=>!g?[]:g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
function bbox(g){let a=[180,90,-180,-90];polys(g).forEach(p=>p[0].forEach(([x,y])=>{a=[Math.min(a[0],x),Math.min(a[1],y),Math.max(a[2],x),Math.max(a[3],y)]}));return a}
function dentro(pt,ring){let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,yi]=ring[i],[xj,yj]=ring[j];if((yi>pt[1])!==(yj>pt[1])&&pt[0]<(xj-xi)*(pt[1]-yi)/(yj-yi)+xi)c=!c}return c}
const contem=(g,pt)=>polys(g).some(p=>dentro(pt,p[0])&&!p.slice(1).some(h=>dentro(pt,h)));
function sobrepoe(a,b){const A=a._bb||(a._bb=bbox(a.geometry)),Bb=b._bb||(b._bb=bbox(b.geometry));if(A[2]<Bb[0]||A[0]>Bb[2]||A[3]<Bb[1]||A[1]>Bb[3])return 0;
 let dentroA=0,ambos=0;const nx=24,ny=24,dx=(A[2]-A[0])/nx,dy=(A[3]-A[1])/ny;for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){const pt=[A[0]+(i+.5)*dx,A[1]+(j+.5)*dy];if(!contem(a.geometry,pt))continue;dentroA++;if(pt[0]>=Bb[0]&&pt[0]<=Bb[2]&&pt[1]>=Bb[1]&&pt[1]<=Bb[3]&&contem(b.geometry,pt))ambos++}return dentroA?ambos/dentroA:0}
function tocam(a,b){const A=a._bb||(a._bb=bbox(a.geometry)),Bb=b._bb||(b._bb=bbox(b.geometry));if(A[2]<Bb[0]||A[0]>Bb[2]||A[3]<Bb[1]||A[1]>Bb[3])return false;
 const pa=polys(a.geometry),pb=polys(b.geometry);const amostra=g=>g.flatMap(p=>p[0].filter((_,i)=>i%Math.max(1,Math.floor(p[0].length/30))===0));
 return amostra(pa).some(pt=>contem(b.geometry,pt))||amostra(pb).some(pt=>contem(a.geometry,pt))}
const LAVRA=/^(CONCESSÃO DE LAVRA|LAVRA GARIMPEIRA|LICENCIAMENTO|REGISTRO DE EXTRAÇÃO|MANIFESTO DE MINA)$/;
const CATS=[['tit','Titularidade',25,'O direito está válido? Há prazo, exigência ou sinal de perda em aberto?'],['ter','Território',25,'A área toca terra indígena, unidade de conservação, quilombo, cidade, caverna ou outro processo?'],['op','Operação',15,'Há sinal de atividade incompatível com a fase autorizada?'],['amb','Meio ambiente e barragens',20,'Há embargo, licença vencida ou barragem de risco por perto?'],['gov','Governança',15,'O histórico do titular e dos pagamentos de CFEM mostra sinais de alerta?']];
const CLASSES=[[60,'Alto','#b3261e'],[40,'Elevado','#d9731a'],[20,'Moderado','#c9a227'],[0,'Baixo','#2e8b57']];
const classe=n=>CLASSES.find(c=>n>=c[0]);
const FONTES={amw:['Amazon Mining Watch · detecção por IA (Earth Genome, CC BY 4.0)','https://amazonminingwatch.org'],receita:['Receita Federal · dados abertos do CNPJ','https://dados.gov.br/dados/conjuntos-dados/cadastro-nacional-da-pessoa-juridica---cnpj'],cgu:['CGU · CEIS e CNEP; MTE · lista suja','https://portaldatransparencia.gov.br/sancoes'],pgf:['ANM · dívida ativa (Procuradoria)','https://dadosabertos.anm.gov.br/SDA/'],sigmine:['ANM · SIGMINE','https://dados.gov.br/dados/conjuntos-dados/sistema-de-informacoes-geograficas-da-mineracao-sigmine'],
 cfem:['ANM · arrecadação da CFEM','https://dados.gov.br/dados/conjuntos-dados/sistema-arrecadacao'],
 funai:['FUNAI · terras indígenas (via ANM)','https://www.gov.br/funai/pt-br/atuacao/terras-indigenas/geoprocessamento-e-mapas'],
 icmbio:['MMA/ICMBio · unidades de conservação (via ANM)','https://cnuc.mma.gov.br/'],
 incra:['INCRA · quilombolas e assentamentos (via ANM)','https://certificacao.incra.gov.br/csv_shp/export_shp.py'],
 ibge:['IBGE · áreas urbanizadas (via ANM)','https://www.ibge.gov.br/geociencias/cartas-e-mapas/redes-geograficas/15789-areas-urbanizadas.html'],
 cecav:['ICMBio/CECAV · cavernas (via ANM)','https://www.gov.br/icmbio/pt-br/assuntos/centros-de-pesquisa/cecav'],
 iphan:['IPHAN · sítios arqueológicos (via ANM)','https://www.gov.br/iphan/pt-br'],
 deter:['INPE · DETER, alertas de mineração','https://terrabrasilis.dpi.inpe.br/'],
 ibama:['IBAMA · embargos públicos','https://servicos.ibama.gov.br/ctf/publico/areasembargadas/ConsultaPublicaAreasEmbargadas.php'],
 lic:['Semad-MG e Semad-GO · licenças ambientais','https://www.semad.go.gov.br/'],
 sigbm:['ANM · SIGBM, barragens de mineração','https://app.anm.gov.br/SIGBM/Publico'],
 s2:['Copernicus Sentinel-2 · índices IntegraGeo (40 m)','https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a'],
 scm:['ANM · Cadastro Mineiro','https://www.gov.br/anm/pt-br/assuntos/acesso-a-sistemas']};

async function avaliar(f,o={}){
 const p=f.properties,n=p.p,base=o.base||new Date().toISOString().slice(0,10),anoBase=+base.slice(0,4),uf=o.uf||(p.uf||[])[0];
 const itens=[],bons=[],faltou=[];
 const add=(cat,pts,txt,fonte,imp,perda)=>itens.push({cat,pts,txt:String(txt).replace(/\s{2,}/g,' ').replace(/\s+,/g,','),fonte,imp:!!imp,perda:!!perda});
 const sat=await get('satelite/'+uf+'.json.gz').catch(()=>null);
 const [sobRaw,licRaw,cf,nov,barr,manifest]=await Promise.all([
  get('ambiental/sobreposicoes.json.gz').catch(()=>{faltou.push('checagem de áreas protegidas');return null}),
  get('ambiental/licencas.json.gz').catch(()=>{faltou.push('licenças e embargos');return null}),
  get('indicadores/cfem-proc-'+n[0]+'.json.gz').catch(()=>{faltou.push('CFEM do processo');return null}),
  get('dados/novidades.json.gz').catch(()=>null),
  p.c?anm('Producao/Barragens_Dashboard_Publico/MapServer/0',{geometry:p.c[0]+','+p.c[1],geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',distance:'10000',units:'esriSRUnit_Meter',resultRecordCount:'50'}).catch(()=>{faltou.push('barragens do SIGBM (serviço da ANM fora do ar)');return null}):Promise.resolve(null),get('dados/manifest.json').catch(()=>null)]);
 // A data sozinha não comprova que a mesma geometria foi cruzada.
 const atual=d=>!!(d&&manifest&&d.base_anm===base&&manifest.base_anm===base&&d.assinaturas_ufs?.[uf]&&d.assinaturas_ufs[uf]===manifest.ufs?.[uf]?.sha256);
 const sob=atual(sobRaw)&&sobRaw.verificados?.includes(n)?sobRaw:null;
 const lic=atual(licRaw)?licRaw:null;
 const ok=k=>sob?.status?.[k]==='ok';
 const coberturaAmb=!!(sob&&ok('protegidas')&&ok('urb')&&ok('dist')&&ok('deter')&&lic?.status?.embargos==='ok'&&lic?.status?.[uf]==='ok');
 if(!coberturaAmb)faltou.push('checagem ambiental: cobertura parcial ou cruzamento sem comprovação da versão atual da poligonal');
 const fase=String(p.fase||'').toUpperCase(),ev=String(p.ev||'').toUpperCase(),lavra=LAVRA.test(fase);
 /* ---- Titularidade ---- */
 const m=ev.match(/(\d{2})\/(\d{2})\/(\d{4})/),dEv=m?m[3]+'-'+m[2]+'-'+m[1]:null,anosEv=dEv?(new Date(base)-new Date(dEv))/31557600000:null;
 if(/CADUCIDADE|NULIDADE|INDEFER|CANCELAD|EXTIN/.test(ev)&&!/CESS[ÃA]O|TRANSF|PRORROGA|PROTOC|EXIG[ÊE]NCIA/.test(ev))add('tit',15,'O último evento registrado na ANM indica caducidade, nulidade, indeferimento ou extinção: o direito pode estar sendo perdido.','sigmine',true);
 if(/RENÚNCIA|RENUNCIA|DESIST/.test(ev))add('tit',8,/PROTOC/.test(ev)?'Foi protocolado pedido de renúncia ou desistência; isso não confirma o encerramento.':'O último evento registrado é de renúncia ou desistência; confira a situação no Cadastro Mineiro.','sigmine');
 if(/CUMPRIMENTO.{0,4}EXIG/.test(ev))bons.push('A última exigência da ANM foi respondida ('+(dEv?brd(dEv):'data não informada')+').');
 else if(/PRORROGA.{0,20}EXIG/.test(ev))add('tit',4,'O titular pediu mais prazo para cumprir uma exigência da ANM ('+(dEv?brd(dEv):'data não informada')+'). Confira se foi atendida.','scm');
 else if(/EXIG[EÊ]NCIA PUBL/.test(ev))add('tit',8,'Há exigência da ANM publicada e ainda sem resposta registrada'+(dEv?' (publicada em '+brd(dEv)+')':'')+'. Confira o prazo no Cadastro Mineiro.','scm');
 if(/DISPONIBILIDADE/.test(fase))add('tit',10,'A área está em disponibilidade: o direito anterior caiu e a área pode ser oferecida a terceiros.','sigmine',0,1);
 if(fase==='REQUERIMENTO DE PESQUISA')add('tit',4,'Ainda é um requerimento: o direito de pesquisa não foi outorgado.','sigmine');
 if(fase==='AUTORIZAÇÃO DE PESQUISA'&&p.ano&&anoBase-p.ano>=6)add('tit',6,'Autorização de pesquisa de '+p.ano+' ('+(anoBase-p.ano)+' anos). O alvará costuma valer de 1 a 3 anos, prorrogáveis: confirme a vigência e o relatório final.','scm');
 if(anosEv!=null&&anosEv>=6)add('tit',10,'Sem movimentação na ANM há '+dec(anosEv,0)+' anos (último evento em '+brd(dEv)+').','sigmine');
 else if(anosEv!=null&&anosEv>=3)add('tit',6,'Sem movimentação na ANM há '+dec(anosEv,0)+' anos (último evento em '+brd(dEv)+').','sigmine');
 else if(anosEv!=null&&anosEv<1)bons.push('Processo movimentado no último ano ('+brd(dEv)+').');
 if(!dEv)faltou.push('data do último evento (não informada no SIGMINE)');
 /* ---- Território ---- */
 const sobre=ok('protegidas')?(sob?.proc?.[n]||[]):[];
 sobre.forEach(([i,pc])=>{const a=sob.areas[i];if(!a)return;const [t,nome,cat]=a,txtP=' ('+dec(pc)+'% da área do processo)';
  if(t==='ti')add('ter',25,'Toca a terra indígena '+nome+(cat?' · '+cat:'')+txtP+'. Mineração em terra indígena não é permitida sem lei específica.','funai',true);
  else if(pc<1)add('ter',2,'Encosta '+({uc:'na unidade de conservação',ti:'na terra indígena',quil:'no território quilombola',assent:'no assentamento'}[t]||'em')+' '+nome+' (menos de 1% da área do processo). Confira o limite.',{uc:'icmbio',ti:'funai',quil:'incra',assent:'incra'}[t]||'sigmine');
  else if(t==='uc'&&/integral/i.test(cat))add('ter',25,'Toca a unidade de conservação de proteção integral '+nome+txtP+'. A mineração é vedada nessas unidades.','icmbio',true);
  else if(t==='uc')add('ter',pc>=50?10:6,'Toca a unidade de conservação de uso sustentável '+nome+txtP+'. Depende do plano de manejo e de anuência do órgão gestor.','icmbio');
  else if(t==='quil')add('ter',12,'Toca o território quilombola '+nome+txtP+'. Exige consulta prévia às comunidades.','incra');
  else if(t==='assent')add('ter',5,'Toca o assentamento '+nome+txtP+'.','incra')});
 const urb=ok('urb')?sob?.urb?.[n]:null;if(urb>=1)add('ter',urb>=20?8:4,'Cerca de '+dec(urb)+'% da área está sobre mancha urbana.','ibge');
 const ds=ok('dist')?sob?.dist?.[n]:null;
 if(ds&&ds[0]!=null){if(ds[0]<=0.25)add('ter',10,(ds[0]<0.1?'Caverna dentro da área ou a menos de 100 m':'Caverna a '+dec(ds[0],2)+' km')+': provável área de influência de cavidade, que exige estudo espeleológico.','cecav');else if(ds[0]<=1)add('ter',6,'Caverna a '+dec(ds[0],2)+' km.','cecav')}
 if(ds&&ds[2]!=null&&ds[2]<=1)add('ter',5,ds[2]<0.1?'Sítio arqueológico do IPHAN dentro da área ou a menos de 100 m. Exige avaliação de impacto ao patrimônio.':'Sítio arqueológico a '+dec(ds[2],2)+' km.','iphan');
 if(o.todos&&f.geometry){const viz=o.todos.filter(g=>g!==f&&g.properties.p!==n&&g.geometry).map(g=>[g,sobrepoe(f,g)]).filter(x=>x[1]>=0.05).sort((a,b)=>b[1]-a[1]);if(viz.length)add('ter',5,'Sobreposição de '+dec(viz[0][1]*100,0)+'% ou mais da área com '+nf(viz.length)+' outro(s) processo(s): '+viz.slice(0,4).map(x=>x[0].properties.p+' ('+dec(x[1]*100,0)+'%)').join(', ')+(viz.length>4?'…':'')+'. Confira prioridade e limites (pode ser área em disponibilidade sobre o próprio título).','sigmine')}
 if(ok('protegidas')&&ok('urb')&&!sobre.length&&!urb)bons.push('Nenhum registro nas camadas protegidas e urbanas consultadas.');
 /* ---- Operação ---- */
 const dt=ok('deter')?sob?.deter?.[n]:null;
 if(dt)add('op',lavra?6:15,(lavra?'':'Sem título de lavra, mas ')+nf(dt[0])+' alerta(s) de mineração do INPE dentro da área (último em '+brd(dt[2])+')'+(lavra?'. Confira se a atividade está dentro do licenciado.':'. Pode indicar lavra sem autorização.'),'deter');
 
 const sv=sat?.proc?.[n];
 if(sv){const [ha,b0,b1,haA,a0,a1,n0,n1,c0,c1]=sv,A=sat.meta.antes,Bn=sat.meta.depois,ok=c0>=60&&c1>=60;
  const d=b1!=null&&b0!=null?b1-b0:0,dha=d*ha/100,dA=a1!=null&&a0!=null?a1-a0:0,dhaA=dA*(haA||0)/100;
  if(!ok)faltou.push('satélite: muita nuvem nas cenas de '+A+' ou '+Bn+' para esta área');
  else{
   const exIn=d-dA,exA=dA-d;
   if(d>=45&&exIn>=15&&dha>=10)add('op',lavra?4:12,'Solo exposto dentro da área passou de '+dec(b0)+'% para '+dec(b1)+'% entre '+A+' e '+Bn+' (cerca de '+dec(dha,0)+' ha a mais), bem acima da mudança no entorno'+(lavra?'.':', sem título de lavra: verifique se há extração sem autorização.'),'s2');
   if(dA>=45&&exA>=15&&dhaA>=10)add('op',8,'No entorno de 500 m fora do limite, o solo exposto passou de '+dec(a0)+'% para '+dec(a1)+'% (cerca de '+dec(dhaA,0)+' ha a mais), mais do que dentro da área: possível atividade fora da poligonal (ou de vizinhos).','s2');
   if(n0!=null&&n1!=null&&n0-n1>=0.2&&exIn>=10)add('op',4,'A vegetação dentro da área caiu mais do que no entorno (NDVI médio de '+dec(n0,2)+' para '+dec(n1,2)+' entre '+A+' e '+Bn+').','s2');
   {const w0=sv[10],w1=sv[11];if(w0!=null&&w1!=null&&w1-w0>=10&&(w1-w0)*(sv[0]||0)/100>=2)add('op',lavra?2:5,'Surgiu água dentro da área: de '+dec(w0)+'% para '+dec(w1)+'% dos pixels entre '+A+' e '+Bn+' (cava alagada, barragem ou desvio de curso d’água'+(lavra?')':'; sem título de lavra, confira')+').','s2');else if(w0!=null&&w1!=null&&w0-w1>=10&&(w0-w1)*(sv[0]||0)/100>=2)add('op',3,'A água dentro da área diminuiu de '+dec(w0)+'% para '+dec(w1)+'% entre '+A+' e '+Bn+' (pode ser seca do ano ou alteração de corpo hídrico).','s2')}
   if(d<20&&dA<20)bons.push('Sem aumento relevante de solo exposto dentro nem em volta da área entre '+A+' e '+Bn+' (Sentinel-2).')}}
 else faltou.push(sat?'satélite: processo sem cena válida que cubra a área':'satélite: índices ainda não calculados para '+uf+' (os estados ainda estão sendo processados)');
 /* ---- Meio ambiente e barragens ---- */
 const L=lic?.proc?.[n];
 if(lic?.status?.embargos==='ok'&&L?.e?.length){const es=L.e.map(i=>lic.emb[i]).filter(Boolean);add('amb',15,nf(es.length)+' embargo(s) do IBAMA ligado(s) ao processo'+(es[0]?.d?' (o mais recente em '+brd(es.map(x=>x.d).sort().pop())+')':'')+'.','ibama')}
 const ls=(L?.l||[]).map(i=>lic.lic[i]).filter(x=>x&&lic.status?.[x.uf]==='ok');
 const venc=ls.filter(x=>x.val&&x.val<base),vig=ls.filter(x=>x.val&&x.val>=base);
 if(venc.length===ls.length&&venc.length&&!vig.length)add('amb',8,nf(venc.length)+' licença(s) ambiental(is) ligada(s) ao processo, todas vencidas (a mais recente venceu em '+brd(venc.map(x=>x.val).sort().pop())+').','lic');
 else if(vig.length)bons.push(nf(vig.length)+' licença(s) ambiental(is) estadual(is) vigente(s) ligada(s) ao processo.');
 if(lavra&&!ls.length&&lic?.status?.[uf]==='ok'&&lic?.verificados?.includes(n))add('amb',3,'Nenhuma licença ambiental estadual ligada automaticamente a este título de lavra. A base aberta do estado é parcial e a ligação (por número ou localização) pode falhar: confira no órgão ambiental.','lic');
 if(!lic||lic.status?.[uf]!=='ok')faltou.push('licenças estaduais de '+uf+' (só MG e GO têm base aberta integrada por enquanto)');
 if(barr&&p.c){const bs=barr.map(b=>({a:b.attributes,d:b.geometry?km(p.c,[b.geometry.x,b.geometry.y]):null})).filter(b=>b.d!=null).sort((a,b)=>a.d-b.d);
  const alto=b=>/alto/i.test(b.a.DSCategoriaRisco||'')||/alto/i.test(b.a.DSDanoPotencialAssociado||'');
  const perto=bs.filter(b=>b.d<=2),pertoAlto=perto.filter(alto),longeAlto=bs.filter(b=>b.d>2&&alto(b));
  if(pertoAlto.length)add('amb',10,'Barragem de mineração com risco ou dano potencial alto a '+dec(pertoAlto[0].d,1)+' km: '+(pertoAlto[0].a.NMBarragem||'sem nome')+' (risco '+(pertoAlto[0].a.DSCategoriaRisco||'?')+', dano potencial '+(pertoAlto[0].a.DSDanoPotencialAssociado||'?')+').','sigbm');
  else if(perto.length)add('amb',4,nf(perto.length)+' barragem(ns) de mineração a até 2 km (a mais próxima: '+(perto[0].a.NMBarragem||'sem nome')+', '+dec(perto[0].d,1)+' km).','sigbm');
  if(!pertoAlto.length&&longeAlto.length)add('amb',4,'Barragem com risco ou dano potencial alto a '+dec(longeAlto[0].d,1)+' km: '+(longeAlto[0].a.NMBarragem||'sem nome')+'.','sigbm');
  if(!bs.length)bons.push('Nenhuma barragem de mineração cadastrada no SIGBM num raio de 10 km.')}
 /* ---- Governança ---- */
 const cfl=(cf||[]).filter(x=>x[0]===n);const cfAno=a=>cfl.filter(x=>+x[1]===a).reduce((s,x)=>s+x[2],0);
 if(cf){const u1=cfAno(anoBase-1),u2=cfAno(anoBase-2);
  const irmaos=o.todos&&p.tit?o.todos.filter(g=>g.properties.tit===p.tit&&g.properties.p!==n&&LAVRA.test(String(g.properties.fase).toUpperCase())).length:0;
  if(lavra&&!u1&&!u2&&!/GARIMPEIRA/.test(fase)){if(irmaos>=2)add('gov',4,'Nenhuma CFEM recolhida neste número em '+(anoBase-2)+' e '+(anoBase-1)+'. O titular tem outros '+nf(irmaos)+' títulos de lavra no estado; em complexos minerários a CFEM costuma ser paga por um processo só. Confira.','cfem');
   else add('gov',10,'Título de lavra sem CFEM recolhida em '+(anoBase-2)+' nem '+(anoBase-1)+': a mina pode estar parada ou os royalties em atraso.','cfem')}
  else if(lavra&&u2&&!u1)add('gov',6,'CFEM recolhida em '+(anoBase-2)+' ('+brl(u2)+'), mas nada em '+(anoBase-1)+'.','cfem');
  else if(u1)bons.push('CFEM recolhida em '+(anoBase-1)+': '+brl(u1)+'.')}
 const tit=String(p.tit||'').toUpperCase();
 if(/RECUPERA[CÇ][AÃ]O JUDICIAL|FAL[EÊ]NCIA|MASSA FALIDA/.test(tit))add('gov',8,'O nome do titular indica recuperação judicial ou falência.','sigmine');
 if(!tit||/DADO N[AÃ]O CADASTRADO/.test(tit))add('gov',5,'Titular não informado na base da ANM.','sigmine');
 if(/MULTA|AUTO DE INFRA/.test(ev))add('gov',10,'O último evento registrado na ANM é de multa ou auto de infração.','scm');
 if(/CESS[AÃ]O|TRANSF/.test(ev)&&anosEv!=null&&anosEv<1)add('gov',3,'Cessão ou transferência de direitos no último ano ('+brd(dEv)+'): confira a cadeia de titulares.','sigmine');
 const mud=(nov?.dias||[]).flatMap(d=>d.itens.filter(i=>i.p===n&&i.t==='titular').map(i=>({...i,data:d.data})));
 if(mud.length)add('gov',3,'Mudou de titular em '+brd(mud[0].data)+': '+(mud[0].ta||'?')+' → '+(mud[0].ti||'?')+'.','sigmine');
 if(o.todos&&p.tit){const cart=o.todos.filter(g=>g.properties.tit===p.tit).length;if(cart>=20)bons.push('Titular com '+nf(cart)+' processos no estado: carteira estabelecida.')}
 /* empresa: situação do CNPJ, sanções públicas e dívida ativa na ANM */
 const [cnd,sanc,div]=await Promise.all([p.tit?get('empresas/cnpj-'+String(h32(p.tit)%32).padStart(2,'0')+'.json.gz').catch(()=>null):null,get('empresas/sancoes.json.gz').catch(()=>null),get('empresas/divida-ativa-anm.json.gz').catch(()=>null)]);
 const cn=cnd?.[p.tit]||null;
 if(cn){const sit=String(cn.situacao||'');
  if(/baixad|inapt|suspens|nula/i.test(sit))add('gov',8,'O CNPJ do titular ('+cn.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5')+') está '+sit.toLowerCase()+' na Receita Federal.','receita');
  else if(/ativa/i.test(sit))bons.push('CNPJ do titular ativo na Receita Federal.');
  const sx=sanc?.cnpj?.[cn.cnpj]||[];
  if(sx.length){const lista=[...new Set(sx.map(x=>x[0]))].join(', ');add('gov',/suja|MTE/i.test(lista)?15:10,'Empresa com sanção pública registrada ('+lista+'): '+(sx[0][1]||'')+'.','cgu')}
  else if(sanc)bons.push('Nenhuma sanção no CEIS, no CNEP nem na lista suja do trabalho escravo.');
  const dv=div?.cnpj?.[cn.cnpj];
  if(dv&&dv[2]>0)add('gov',dv[1]>=100000?8:5,'Dívida ativa na ANM: '+nf(dv[2])+' inscrição(ões) em aberto'+(dv[1]?' (R$ '+dec(dv[1],0)+')':'')+'.','pgf');
  else if(div)bons.push('Nenhuma inscrição em aberto na dívida ativa da ANM.')}
 else if(p.tit&&!/^Pessoa/i.test(p.tit))faltou.push('situação cadastral do CNPJ (titular não ligado automaticamente a um CNPJ)');
 /* mineração detectada por IA (Amazon Mining Watch, bacia amazônica) */
 const iad=await get('ia/'+uf+'.json.gz').catch(()=>null),iap=iad?.proc?.[n];
 if(iap){if(!lavra)add('amb',10,'Inteligência artificial detectou sinais de mineração dentro da área desde '+iap[1]+' ('+nf(iap[0])+' quadrado(s) de ~480 m), mas o processo ainda não tem título de lavra ou licenciamento.','amw');
  else bons.push('A detecção de mineração por IA dentro da área ('+iap[1]+') é compatível com a fase de lavra.')}
 /* prazos, exigências, alvará, TAH e multas (microdados do Cadastro Mineiro) */
 const pzd=await get('prazos/'+uf+'.json.gz').catch(()=>null),pr=pzd?.procs?.[n];
 if(!pzd)faltou.push('prazos, exigências e multas do Cadastro Mineiro (arquivo indisponível agora)');
 else if(pr){const hoje=+base.replace(/-/g,''),bd=x=>{x=String(x);return x.slice(6,8)+'/'+x.slice(4,6)+'/'+x.slice(0,4)},ja=t=>itens.some(i=>i.txt.includes(t));
  for(const [tipo,d] of pr.s||[]){
   if(tipo==='alv_vencido')add('tit',10,'O alvará de pesquisa venceu em '+bd(d)+' sem relatório final registrado: a área pode ser declarada disponível.','scm',0,1);
   if(tipo==='lavra_vencido')add('tit',8,'O prazo de 1 ano para requerer a lavra após a aprovação do relatório venceu em '+bd(d)+'.','scm',0,1);
   if(tipo==='rfp_nao'){const av=(pr.pz||[]).find(x=>x[0]==='alv'&&x[1]<hoje);add('tit',10,'A ANM não aprovou o relatório final de pesquisa (publicado em '+bd(d)+')'+(av?' e o alvará venceu em '+bd(av[1])+', sem evento posterior que reabra a pesquisa':'')+'. Sem relatório aprovado, o titular não pode requerer a lavra e a área tende a ir para disponibilidade.','scm',0,1)}
   if(tipo==='disp'&&!ja('em disponibilidade'))add('tit',12,'A área está em disponibilidade'+(+d?' desde '+bd(d):'')+': o titular original perdeu o direito e a área pode ser oferecida em edital (leilão) da ANM.','scm',0,1);
   if(tipo==='tah')add('gov',6,'Débito de TAH (taxa anual por hectare) registrado em '+bd(d)+', sem pagamento posterior.','scm')}
  const ex=(pr.pz||[]).find(x=>x[0]==='exig');
  if(ex&&!ja('exigência da ANM publicada'))ex[1]<hoje?add('tit',8,'Exigência da ANM publicada em '+bd(ex[2])+' com prazo vencido em '+bd(ex[1])+' e sem resposta registrada.','scm'):add('tit',4,'Exigência da ANM em aberto: publicada em '+bd(ex[2])+', prazo até '+bd(ex[1])+(ex[3]?'':' (prazo estimado em 60 dias)')+'.','scm');
  if(pr.m){const [qt,ult,pg]=pr.m;add('gov',Math.min(12,4*qt),nf(qt)+' multa(s) ou auto(s) de infração publicados nos últimos 5 anos (o último em '+bd(ult)+')'+(pg?'; '+nf(pg)+' pagamento(s) de multa registrado(s)':'')+'.','scm')}
  else bons.push('Nenhuma multa ou auto de infração publicado nos últimos 5 anos.')}
 faltou.push('processos judiciais: o CNJ (DataJud) não permite buscar processos pelo CNPJ ou nome das partes, e não há consulta aberta unificada dos tribunais. Consulte o titular nos sites dos tribunais.');
 /* ---- Nota ---- */
 const cats=CATS.map(([id,nome,max,perg])=>{const its=itens.filter(i=>i.cat===id).sort((a,b)=>b.pts-a.pts);const bruto=its.reduce((s,i)=>s+i.pts,0);return {id,nome,max,perg,pts:Math.min(max,bruto),bruto,itens:its}});
 const soma=cats.reduce((s,c)=>s+c.pts,0),imp=itens.filter(i=>i.imp),perda=itens.some(i=>i.perda),nota=imp.length?Math.max(soma,70):perda?Math.max(soma,40):soma,cl=classe(nota);
 return {processo:n,nota,soma,impeditivos:imp.map(i=>i.txt),classe:!coberturaAmb&&nota<40?'Inconclusivo':cl[1],cor:!coberturaAmb&&nota<40?'#777':cl[2],parcial:!coberturaAmb,cats,bons,faltou:[...new Set(faltou)],base,versao:VERSAO,resumo:(!coberturaAmb?'Triagem parcial: faltam cruzamentos ambientais atuais ou completos. ':'')+resumo(p,nota,!coberturaAmb&&nota<40?'inconclusivo':cl[1],cats,bons,imp.length,perda&&!imp.length&&soma<40)};
}
const frase=t=>t.split(/\.\s/)[0].replace(/\.$/,'').replace(/^./,c=>c.toLowerCase());
function resumo(p,nota,cl,cats,bons,imp,perda){
 const top=cats.flatMap(c=>c.itens.map(i=>({...i,c:c.nome}))).sort((a,b)=>b.pts-a.pts).slice(0,3);
 const fase=String(p.fase||'').toLowerCase();
 let t='Processo '+p.p+', '+fase+' de '+String(p.subs||'').toLowerCase()+' em nome de '+String(p.tit||'').replace(/\s+/g,' ').replace(/\s+,/g,',').replace(/\.+$/,'')+'. Nota de risco '+nota+' de 100 ('+cl.toLowerCase()+').';
 if(imp)t+=' Há fator impeditivo, por isso a nota parte de 70.';
 if(perda)t+=' Há sinal forte de que o direito minerário pode ter terminado ou estar perto de terminar, por isso a nota parte de 40.';
 t+=top.length?' Os pontos que mais pesam: '+top.map(i=>frase(i.txt)).join('; ')+'.':' Nenhum dos critérios verificados acendeu alerta.';
 if(bons.length)t+=' A favor: '+bons.slice(0,2).map(frase).join('; ')+'.';
 return t}
function html(r){
 const barra=c=>'<div class="rkcat"><div class="rkcath"><b>'+E(c.nome)+'</b><span>'+c.pts+' de '+c.max+'</span></div><div class="rkbar"><i style="width:'+(c.pts/c.max*100)+'%;background:'+(c.pts/c.max>=.6?'#b3261e':c.pts/c.max>=.3?'#d9731a':c.pts?'#c9a227':'#2e8b57')+'"></i></div><p class="mut small">'+E(c.perg)+'</p>'+
  (c.itens.length?'<ul class="rkitens">'+c.itens.map(i=>'<li><span class="rkpts">+'+i.pts+(i.imp?'<em class="rkimptag">impede</em>':'')+'</span><span>'+E(i.txt)+' <a href="'+E(FONTES[i.fonte]?.[1]||'#')+'" target="_blank" rel="noopener" class="rkfonte">'+E(FONTES[i.fonte]?.[0]||i.fonte)+' ↗</a></span></li>').join('')+'</ul>'+(c.bruto>c.max?'<p class="mut small">Soma limitada ao máximo da categoria ('+c.max+').</p>':''):'<p class="rkok">Nenhum alerta nesta categoria.</p>')+'</div>';
 return '<div class="rkhead"><div class="rknota" style="--c:'+r.cor+'"><b>'+r.nota+'</b><small>de 100</small></div><div><span class="rkclasse" style="background:'+r.cor+'">Risco '+E(r.classe.toLowerCase())+'</span><p class="rkresumo">'+E(r.resumo)+'</p>'+(r.impeditivos.length?'<p class="rkimp"><b>Fator impeditivo:</b> '+E(r.impeditivos.map(t=>t.split(/\.\s/)[0]).join('; '))+'. Quando há impedimento legal, a nota é no mínimo 70 (soma dos critérios: '+r.soma+').</p>':'')+'<p class="mut small">Escala: 0–19 baixo · 20–39 moderado · 40–59 elevado · 60–100 alto. Regras versão '+E(r.versao)+', avaliadas em '+brd(r.base)+'.</p></div></div>'+
  '<div class="rkgrid">'+r.cats.map(barra).join('')+'</div>'+
  (r.bons.length?'<div class="rkbons"><h3>Pontos a favor</h3><ul>'+r.bons.map(b=>'<li>'+E(b)+'</li>').join('')+'</ul></div>':'')+
  '<div class="rkfalta"><h3>O que esta nota ainda não cobre</h3><ul>'+r.faltou.map(b=>'<li>'+E(b)+'</li>').join('')+'</ul><p class="mut small">A nota é uma triagem automática feita com dados públicos, para orientar a análise. Não substitui parecer jurídico, laudo geológico, certidões nem consulta aos órgãos. O resumo acima é montado por regras a partir dos itens listados; não há texto inventado.</p></div>'}
window.IntegraRisco={avaliar,html,FONTES,CATS,VERSAO};
})();

