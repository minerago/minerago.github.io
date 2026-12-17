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
