const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync('app.js','utf8'),code=s.slice(s.indexOf('window.IntegraRaster='),s.indexOf('/* Preferências locais */'));
let timers=new Map(),id=0;const ctx={window:{},L:{point:(x,y)=>({x,y})},setTimeout:(f,t)=>{timers.set(++id,{f,t});return id},clearTimeout:i=>timers.delete(i)};
vm.runInNewContext(code,ctx);
const h=ctx.window.IntegraRaster,W=40075016.68557849;
const m={options:{crs:{project:p=>p}},unproject:([x,y],z)=>({x:(x/(256*2**z)-.5)*W,y:(.5-y/(256*2**z))*W})};
const a=Array.from(h.bbox(m,{x:22,y:35,z:7},512)),b=Array.from(h.bbox(m,{x:44,y:70,z:7},256)),c=Array.from(h.bbox(m,{x:45,y:71,z:7},256));
assert.deepEqual(a,[b[0],c[1],c[2],b[3]]);
assert(a[0]<a[2]&&a[1]<a[3]);assert(a[0]<0&&a[3]<0); // região sul/ocidental
class Layer{constructor(){this.e={};this.redraws=0}on(k,f){(this.e[k]??=[]).push(f);return this}off(k,f){this.e[k]=(this.e[k]||[]).filter(x=>x!==f);return this}fire(k){for(const f of [...(this.e[k]||[])])f();return this}redraw(){this.redraws++;this.fire('loading')}}
function tick(){const [i,{f}]=timers.entries().next().value;timers.delete(i);f()}
let l=new Layer(),states=[];h.watch(l,s=>states.push(s));l.fire('loading').fire('tileload').fire('load');assert.equal(states.at(-1),'ready');assert.equal(timers.size,0);
l.fire('loading').fire('tileerror').fire('tileload').fire('load');assert.equal(states.at(-1),'partial');tick();assert.equal(l.redraws,1);l.fire('tileerror').fire('load');assert.equal(states.at(-1),'error');assert.equal(timers.size,0);
l.fire('loading').fire('tileload').fire('load');assert.equal(states.at(-1),'ready');
l.fire('loading');tick();assert.equal(states.at(-1),'timeout');tick();assert.equal(l.redraws,2);tick();assert.equal(states.at(-1),'timeout');assert.equal(timers.size,0);
l.fire('remove');l.fire('loading');assert.equal(timers.size,0);
l=new Layer();states=[];h.watch(l,s=>states.push(s));l.fire('load');assert.equal(states.at(-1),'empty');
const extra=fs.readFileSync('dados-extra.js','utf8');
assert(!extra.includes('z<10||uf!==carUf'));assert(!extra.includes('O CAR aparece a partir do zoom 10'));
assert(extra.includes("window.IntegraRaster.bbox(map,coords,ts)"));assert(extra.includes("setTheme({...c,8:{...c[8],pontos:null}},where,g.options.opacity)"));
console.log('OK: projeção 256/512, estados ready/partial/error/timeout/empty, retry limitado, limpeza e regressões CAR/cópia local');
