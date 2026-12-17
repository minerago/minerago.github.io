/* Exportação GIS e acompanhamento: funções puras, também usadas pelos testes. */
(function(root){
'use strict';
const campos=['fase','tit','ev','area','disp'];
const snapshot=p=>p?{fase:p.fase,tit:p.tit,ev:p.ev,area:p.area??null,disp:p.disponibilidade?.area??null}:null;
function mudancas(s,p){
 if(!p)return ['Processo não localizado na base publicada; consulte a ANM'];
 const atual=snapshot(p), labels={fase:'Fase',tit:'Titular',ev:'Último evento',area:'Área SIGMINE',disp:'Disponibilidade associada'};
 return campos.filter(k=>Object.prototype.hasOwnProperty.call(s,k)&&s[k]!==atual[k]).map(k=>labels[k]+': '+(s[k]??'não determinada')+' → '+(atual[k]??'não determinada'));
}
function features(fs,base){
 return fs.map(f=>{const p=f.properties;return {type:'Feature',geometry:f.geometry,properties:{processo:p.p,titular:p.tit,fase:p.fase,substancia:p.subs,uso:p.uso,ano:p.ano,area_ha:p.area??null,disp_ha:p.disponibilidade?.area??null,municipios:p.mun.join('; '),evento:p.ev,alertas:(p.alertas_dados||[]).join('; '),base_anm:base}}});
}
const fields=[['PROCESSO','C',12,0,'processo'],['TITULAR','C',254,0,'titular'],['FASE','C',90,0,'fase'],['SUBSTANC','C',100,0,'substancia'],['USO','C',100,0,'uso'],['ANO','N',4,0,'ano'],['AREA_HA','N',18,2,'area_ha'],['DISP_HA','N',18,2,'disp_ha'],['MUNICIPIO','C',254,0,'municipios'],['EVENTO','C',254,0,'evento'],['ALERTAS','C',254,0,'alertas'],['BASE_ANM','C',10,0,'base_anm']];
const enc=new TextEncoder();
function textBytes(s,n){let a=enc.encode(String(s??''));if(a.length<=n)return a;let i=n;while(i>0&&(a[i]&192)===128)i--;return a.slice(0,i)}
function dbf(fs){
 const h=33+32*fields.length,r=1+fields.reduce((s,f)=>s+f[2],0),a=new Uint8Array(h+r*fs.length+1),v=new DataView(a.buffer),d=new Date();
 a[0]=3;a[1]=d.getFullYear()-1900;a[2]=d.getMonth()+1;a[3]=d.getDate();v.setUint32(4,fs.length,true);v.setUint16(8,h,true);v.setUint16(10,r,true);
 fields.forEach(([name,type,len,dec],i)=>{let o=32+i*32;a.set(enc.encode(name),o);a[o+11]=type.charCodeAt(0);a[o+16]=len;a[o+17]=dec});a[h-1]=13;a.fill(32,h,a.length-1);a[a.length-1]=26;
 fs.forEach((f,i)=>{let o=h+i*r+1;for(const [,type,len,dec,k] of fields){let x=f.properties[k];if(type==='N'){if(x!==null&&x!==undefined&&Number.isFinite(Number(x))){let b=enc.encode(Number(x).toFixed(dec));if(b.length<=len)a.set(b,o+len-b.length)}}else a.set(textBytes(x,len),o);o+=len}});
 return a;
}
function rings(g){
 if(!g||!['Polygon','MultiPolygon'].includes(g.type))throw Error('Geometria incompatível');
 const out=[];for(const poly of g.type==='Polygon'?[g.coordinates]:g.coordinates){
 for(let i=0;i<poly.length;i++){let r=poly[i].map(p=>[p[0],p[1]]);
 if(r.length<3||r.some(p=>!p.every(Number.isFinite)))throw Error('Anel inválido');
 if(r[0][0]!==r.at(-1)[0]||r[0][1]!==r.at(-1)[1])r.push(r[0]);
 if(r.length<4)throw Error('Anel inválido');
 let s=0;const [x,y]=r[0];for(let j=1;j<r.length;j++)s+=(r[j-1][0]-x)*(r[j][1]-y)-(r[j][0]-x)*(r[j-1][1]-y);
 if((i===0&&s>0)||(i>0&&s<0))r.reverse();out.push(r);
 }}if(!out.length)throw Error('Geometria vazia');return out;
}
function bounds(rs){let b=[Infinity,Infinity,-Infinity,-Infinity];for(const r of rs)for(const [x,y] of r){b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y)}return b}
function header(v,b){v.setInt32(0,9994);v.setInt32(24,v.byteLength/2);v.setInt32(28,1000,true);v.setInt32(32,5,true);b.forEach((x,i)=>v.setFloat64(36+i*8,x,true))}
function shape(fs){
 if(!fs.length)throw Error('Sem processos para exportar');
 const rs=fs.map(f=>rings(f.geometry)),sizes=rs.map(r=>44+r.length*4+r.reduce((s,a)=>s+a.length*16,0)),bb=rs.map(bounds);
 const b=bb.reduce((a,t)=>[Math.min(a[0],t[0]),Math.min(a[1],t[1]),Math.max(a[2],t[2]),Math.max(a[3],t[3])]);
 const shp=new DataView(new ArrayBuffer(100+sizes.reduce((s,n)=>s+n+8,0))),shx=new DataView(new ArrayBuffer(100+8*rs.length));header(shp,b);header(shx,b);
 let o=100;rs.forEach((rr,i)=>{let size=sizes[i];shx.setInt32(100+i*8,o/2);shx.setInt32(104+i*8,size/2);shp.setInt32(o,i+1);shp.setInt32(o+4,size/2);o+=8;shp.setInt32(o,5,true);bb[i].forEach((x,j)=>shp.setFloat64(o+4+j*8,x,true));shp.setInt32(o+36,rr.length,true);shp.setInt32(o+40,rr.reduce((s,r)=>s+r.length,0),true);let at=0;rr.forEach((r,j)=>{shp.setInt32(o+44+j*4,at,true);at+=r.length});let k=o+44+rr.length*4;rr.forEach(r=>r.forEach(([x,y])=>{shp.setFloat64(k,x,true);shp.setFloat64(k+8,y,true);k+=16}));o+=size});
 return {shp:new Uint8Array(shp.buffer),shx:new Uint8Array(shx.buffer),dbf:dbf(fs),cpg:'UTF-8',prj:'GEOGCS["SIRGAS 2000",DATUM["Sistema_de_Referencia_Geocentrico_para_las_AmericaS_2000",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4674"]]'};
}
const api={snapshot,mudancas,features,shape};
if(typeof module!=='undefined')module.exports=api;else root.MineraFerramentas=api;
})(typeof window!=='undefined'?window:globalThis);
