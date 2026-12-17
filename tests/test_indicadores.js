// Testa a lógica efetiva do HTML com a base publicada e casos de regressão.
// Não exige navegador nem acesso a serviços externos: node tests/test_indicadores.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const js = html.match(/<script>\s*\{[\s\S]*?<\/script>/)[0].slice(8, -9);
new vm.Script(js); // sintaxe do script inteiro
const trecho = (a,b) => {
  const x=js.indexOf(a), y=js.indexOf(b,x);
  assert(x>=0 && y>x, a);
  return js.slice(x,y);
};
const elementos = {};
const base = JSON.parse(fs.readFileSync(path.join(root,'data/processos.json'),'utf8')).features;
const MUNREG = {};
JSON.parse(fs.readFileSync(path.join(root,'data/municipios.json'),'utf8')).features.forEach(f=>MUNREG[f.properties.nome]=f.properties.reg);
const ctx = vm.createContext({
  TODOS:base, res:base, MUNREG, F:{}, AREAHIT:null, REGCOR:{}, LANG:'pt', LOC:'pt-BR',
  $:s=>elementos[s]??=( {innerHTML:'',hidden:false} ),
  esc:s=>String(s), T3:(pt,en,es)=>pt, cor:()=>'', cap:s=>s, hbars:()=>{},
  painelCfem:()=>{},painelScf:()=>{},painelLic:()=>{},painelHist:()=>{},semCfem:()=>false
});
vm.runInContext([
  trecho('const fmt=n','const areaTexto='),
  trecho('const areaConhecida=','// aviso quando'),
  trecho('function passa(p,skip)','function opcoes('),
  trecho('function topN(','$(\'#painel\').addEventListener'),
  trecho('const ETAPAS=','function scfAnos('),
  trecho('function legendaDisponibilidade(','function legExtra(')
].join('\n'),ctx);
const run=expr=>vm.runInContext(expr,ctx);
const titulos=['CONCESSÃO DE LAVRA','LICENCIAMENTO','LAVRA GARIMPEIRA','REGISTRO DE EXTRAÇÃO'];
const reqs=['REQUERIMENTO DE LAVRA','REQUERIMENTO DE LICENCIAMENTO','REQUERIMENTO DE LAVRA GARIMPEIRA','REQUERIMENTO DE REGISTRO DE EXTRAÇÃO','DIREITO DE REQUERER A LAVRA'];
for(const fase of titulos.concat(reqs,'DISPONIBILIDADE','FASES DIVERGENTES - CONFERIR ANM','DADO NÃO CADASTRADO')){
  ctx.p={fase};
  assert.equal(run('temTituloLavra(p)'),titulos.includes(fase),fase);
  assert.equal(run("etapa(p.fase)==='lav'"),titulos.includes(fase),fase);
}
assert.equal(run("ehTitulo({fase:'REGISTRO DE EXTRAÇÃO'})"),false,'CFEM exclui registro de extração');
const n=base.filter(f=>titulos.includes(f.properties.fase)).length;
const fmt=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:0});
run('painel()');
assert(elementos['#kpis'].innerHTML.includes('<span>Com título de lavra</span><b>'+fmt(n)+'</b>'));
assert(elementos['#etaC'].innerHTML.includes('<span class="l">Com título de lavra</span><span class="v">'+fmt(n)+'</span>'));
assert(elementos['#kpis'].innerHTML.includes('Soma das áreas (SIGMINE)'));
assert(elementos['#kpis'].innerHTML.includes('pode haver sobreposição'));
assert(elementos['#etaC'].innerHTML.includes('Municípios com título de lavra'));
assert(!elementos['#etaC'].innerHTML.includes('Municípios produtores'));
assert(!elementos['#etaC'].innerHTML.includes('Território de Goiás com título de lavra'));
const req=base.filter(f=>f.properties.fase==='REQUERIMENTO DE LICENCIAMENTO');
ctx.res=req; ctx.F={fase:'REQUERIMENTO DE LICENCIAMENTO'};
run('painel()');
assert(elementos['#kpis'].innerHTML.includes('<span>Com título de lavra</span><b>0</b>'));
run('legendaDisponibilidade(true)');
assert.equal(elementos['#legA'].hidden,false);
assert(elementos['#legA'].innerHTML.includes('Disponibilidade associada (fora da área principal)'));
run('legendaDisponibilidade(false)');
assert.equal(elementos['#legA'].hidden,true);
assert.equal(elementos['#legA'].innerHTML,'');
assert(html.includes('lista.filter(f=>temTituloLavra(f.properties))'),'perfis usam mesma classificação');
console.log('OK:',base.length,'processos;',n,'títulos de lavra;',req.length,'requerimentos de licenciamento excluídos dos títulos.');

// Uma restrição do mesmo dia, mas de outra versão, não pode parecer atual.
vm.runInContext(trecho('const restricoesValidas=',';')+';',ctx);
ctx.META={atualizado:'2026-12-16',metodologia:2,assinatura:'atual'};
ctx.RESTR={base:'2026-12-16',metodologia:2,assinatura:'anterior'};
assert.equal(run('restricoesValidas()'),false);
ctx.RESTR.assinatura='atual';
assert.equal(run('restricoesValidas()'),true);

// Etapa 3: acompanhamento de alterações e exportação GIS da base efetiva.
const ferramentas=require('../js/ferramentas.js');
const p0=base.find(f=>f.properties.p==='861.336/2004');
if(p0){
 const p=p0.properties,s=ferramentas.snapshot(p);
 assert.deepEqual(ferramentas.mudancas(s,p),[]);
 assert(ferramentas.mudancas(s,{...p,ev:'Evento diferente'}).some(x=>x.startsWith('Último evento')));
 assert(ferramentas.mudancas(s,null).length);
 assert.deepEqual(ferramentas.mudancas({fase:p.fase},p),[]);
}
const geo=ferramentas.features(base,'2026-12-16');
assert.equal(geo.length,base.length);
assert.equal(geo.filter(f=>f.properties.area_ha===null).length,base.filter(f=>f.properties.area==null).length);
const ix=base.findIndex(f=>f.properties.disponibilidade?.geometry);
if(ix>=0){
 assert.deepEqual(geo[ix].geometry,base[ix].geometry);
 assert.equal(geo[ix].properties.disp_ha,base[ix].properties.disponibilidade.area??null);
}
const shp=ferramentas.shape(geo),sv=new DataView(shp.shp.buffer),sx=new DataView(shp.shx.buffer),db=new DataView(shp.dbf.buffer);
assert.equal(sv.getInt32(0),9994);assert.equal(sv.getInt32(24)*2,shp.shp.length);
assert.equal(sv.getInt32(32,true),5);assert.equal(db.getUint32(4,true),base.length);
assert.equal((sx.byteLength-100)/8,base.length);
for(let i=0;i<base.length;i++){const o=sx.getInt32(100+i*8)*2;assert.equal(sv.getInt32(o),i+1);assert.equal(sv.getInt32(o+4),sx.getInt32(104+i*8));}
console.log('OK: exportação Shapefile, índice, atributos e acompanhamento de alterações.');
