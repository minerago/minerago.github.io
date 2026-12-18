/* IntegraGeo Brasil · ferramentas: geometria, arquivos (KML/KMZ/SHP/GeoJSON), CAR, KML, mapa estático e impressão.
   Tudo roda no navegador: arquivos enviados não saem do computador. */
(function(){
'use strict';
const BR={};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- geometria ---------- */
function polysOf(g){if(!g)return [];if(g.type==='Polygon')return [g.coordinates];if(g.type==='MultiPolygon')return g.coordinates;if(g.type==='GeometryCollection')return (g.geometries||[]).flatMap(polysOf);return []}
function bboxRings(rs){const b=[Infinity,Infinity,-Infinity,-Infinity];for(const r of rs)for(const c of r){if(c[0]<b[0])b[0]=c[0];if(c[1]<b[1])b[1]=c[1];if(c[0]>b[2])b[2]=c[0];if(c[1]>b[3])b[3]=c[1]}return b}
function bboxGeom(g){return bboxRings(polysOf(g).flat())}
function pip(p,r){let i,j,ins=false;for(i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])ins=!ins}return ins}
function inPoly(p,poly){if(!pip(p,poly[0]))return false;for(let k=1;k<poly.length;k++)if(pip(p,poly[k]))return false;return true}
const orient=(a,b,c)=>Math.sign((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));
function segX(a,b,c,d){const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);return o1!==o2&&o3!==o4}
function overlapBox(a,b){return a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1]}
function polysIntersect(A,B){
 for(const pa of A){const ba=bboxRings([pa[0]]);for(const pb of B){if(!overlapBox(ba,bboxRings([pb[0]])))continue;
  if(inPoly(pa[0][0],pb)||inPoly(pb[0][0],pa))return true;
  const ra=pa[0],rb=pb[0];for(let i=1;i<ra.length;i++)for(let j=1;j<rb.length;j++)if(segX(ra[i-1],ra[i],rb[j-1],rb[j]))return true}}
 return false;
}
BR.polysOf=polysOf;BR.bbox=bboxGeom;BR.intersects=(ga,gb)=>!!ga&&!!gb&&polysIntersect(polysOf(ga),polysOf(gb));
BR.areaHa=g=>{const R=6378137,rad=Math.PI/180;let t=0;for(const p of polysOf(g))p.forEach((r,i)=>{let a=0;for(let k=0;k<r.length-1;k++){const x=r[k],y=r[k+1];a+=(y[0]-x[0])*rad*(2+Math.sin(x[1]*rad)+Math.sin(y[1]*rad))}a=Math.abs(a*R*R/2);t+=i?-a:a});return t/1e4};

/* ---------- arquivos enviados ---------- */
const loadJS=(u,g)=>new Promise((ok,er)=>{if(window[g])return ok(window[g]);const s=document.createElement('script');s.src=u;s.onload=()=>window[g]?ok(window[g]):er(Error(g));s.onerror=()=>er(Error('Não foi possível carregar '+u));document.head.append(s)});
BR.loadJS=loadJS;
const JSZIP='https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',SHPJS='https://cdn.jsdelivr.net/npm/shpjs@6.2.0/dist/shp.min.js';
function kmlCoords(el){return el.textContent.trim().split(/\s+/).map(t=>t.split(',').map(Number)).filter(a=>a.length>=2&&isFinite(a[0])&&isFinite(a[1])).map(a=>[a[0],a[1]])}
function kmlToFeatures(txt){
 const d=new DOMParser().parseFromString(txt,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('KML inválido');
 const out=[];const marks=[...d.getElementsByTagNameNS('*','Placemark')];
 for(const m of marks.length?marks:[d.documentElement]){const name=m.getElementsByTagNameNS('*','name')[0]?.textContent?.trim()||'';
  const polys=[...m.getElementsByTagNameNS('*','Polygon')].map(p=>{const o=p.getElementsByTagNameNS('*','outerBoundaryIs')[0]?.getElementsByTagNameNS('*','coordinates')[0]||p.getElementsByTagNameNS('*','coordinates')[0];if(!o)return null;const rings=[kmlCoords(o)];for(const ib of p.getElementsByTagNameNS('*','innerBoundaryIs')){const c=ib.getElementsByTagNameNS('*','coordinates')[0];if(c)rings.push(kmlCoords(c))}return rings[0].length>=3?rings:null}).filter(Boolean);
  if(polys.length)out.push({type:'Feature',properties:{nome:name},geometry:{type:'MultiPolygon',coordinates:polys}})}
 return out;
}
function geoFeatures(gj){const out=[];const walk=o=>{if(!o)return;if(Array.isArray(o))return o.forEach(walk);if(o.type==='FeatureCollection')return (o.features||[]).forEach(walk);if(o.type==='Feature'){if(polysOf(o.geometry).length)out.push({type:'Feature',properties:o.properties||{},geometry:{type:'MultiPolygon',coordinates:polysOf(o.geometry)}});return}if(polysOf(o).length)out.push({type:'Feature',properties:{},geometry:{type:'MultiPolygon',coordinates:polysOf(o)}})};walk(gj);return out}
BR.readAreaFile=async function(file){
 const ext=(file.name.split('.').pop()||'').toLowerCase();if(file.size>25*1024*1024)throw Error('Arquivo maior que 25 MB. Envie só o contorno da área.');
 let fs;
 if(ext==='kml')fs=kmlToFeatures(await file.text());
 else if(ext==='geojson'||ext==='json')fs=geoFeatures(JSON.parse(await file.text()));
 else if(ext==='kmz'){const Z=await loadJS(JSZIP,'JSZip');const z=await Z.loadAsync(await file.arrayBuffer());const k=Object.values(z.files).find(f=>/\.kml$/i.test(f.name));if(!k)throw Error('O KMZ não tem arquivo .kml dentro.');fs=kmlToFeatures(await k.async('text'))}
 else if(ext==='zip'){const shp=await loadJS(SHPJS,'shp');fs=geoFeatures(await shp(await file.arrayBuffer()))}
 else throw Error('Formato não aceito. Use .kml, .kmz, .geojson ou shapefile em .zip.');
 if(!fs.length)throw Error('Nenhum polígono no arquivo (pontos e linhas não servem como área).');
 if(fs.some(f=>polysOf(f.geometry).flat(2).some(c=>Math.abs(c[0])>180||Math.abs(c[1])>90)))throw Error('As coordenadas não estão em graus (talvez UTM). No shapefile, inclua o .prj no .zip; em KML/GeoJSON use WGS84 ou SIRGAS 2000 geográfico.');
 // simplifica arquivos muito detalhados para manter o navegador leve
 let tot=fs.reduce((s,f)=>s+polysOf(f.geometry).flat().reduce((a,r)=>a+r.length,0),0);const passo=Math.max(1,Math.ceil(tot/20000));
 if(passo>1)fs.forEach(f=>{f.geometry.coordinates=f.geometry.coordinates.map(p=>p.map(r=>{const q=r.filter((_,i)=>i%passo===0||i===r.length-1);return q.length>=4?q:r}))});
 return {nome:file.name,features:fs};
};

/* ---------- CAR (SICAR) ---------- */
BR.carQuery=async function(geom,ufs){
 const b=bboxGeom(geom),pad=.002,out=[],seen=new Set();
 for(const uf of ufs){
  const u='https://geoserver.car.gov.br/geoserver/sicar/wfs?service=WFS&version=1.0.0&request=GetFeature&typeName=sicar:sicar_imoveis_'+uf.toLowerCase()+'&outputFormat=application/json&maxFeatures=400&bbox='+[b[0]-pad,b[1]-pad,b[2]+pad,b[3]+pad].map(x=>x.toFixed(6)).join(',');
  const r=await fetch(u,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('SICAR indisponível');const d=await r.json();
  for(const f of d.features||[]){const k=f.properties?.cod_imovel||f.id;if(seen.has(k)||!f.geometry||!BR.intersects(f.geometry,geom))continue;seen.add(k);out.push(f)}
 }
 return out.sort((a,b)=>(b.properties.area||0)-(a.properties.area||0));
};

/* ---------- KML ---------- */
const kmlCol=(hex,a)=>{const h=hex.replace('#','');return a+h.slice(4,6)+h.slice(2,4)+h.slice(0,2)};
const ringTxt=r=>r.map(c=>(+c[0]).toFixed(7)+','+(+c[1]).toFixed(7)).join(' ');
function kmlGeom(g){const ps=polysOf(g);if(!ps.length)return '';return '<MultiGeometry>'+ps.map(p=>'<Polygon><outerBoundaryIs><LinearRing><coordinates>'+ringTxt(p[0])+'</coordinates></LinearRing></outerBoundaryIs>'+p.slice(1).map(h=>'<innerBoundaryIs><LinearRing><coordinates>'+ringTxt(h)+'</coordinates></LinearRing></innerBoundaryIs>').join('')+'</Polygon>').join('')+'</MultiGeometry>'}
/* folders: [{nome, itens:[{nome, geom, cor, borda, dados:{chave:valor}}]}] */
BR.kml=function(titulo,folders){
 const styles=new Map();let body='';
 for(const fo of folders){body+='<Folder><name>'+esc(fo.nome)+'</name>';for(const it of fo.itens){if(!it.geom)continue;const sk='s'+(it.cor+it.borda).replace(/#/g,'');styles.set(sk,'<Style id="'+sk+'"><LineStyle><color>'+kmlCol(it.borda||it.cor,'ff')+'</color><width>2</width></LineStyle><PolyStyle><color>'+kmlCol(it.cor,'66')+'</color></PolyStyle></Style>');
  body+='<Placemark><name>'+esc(it.nome)+'</name><styleUrl>#'+sk+'</styleUrl><ExtendedData>'+Object.entries(it.dados||{}).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>'<Data name="'+esc(k)+'"><value>'+esc(v)+'</value></Data>').join('')+'</ExtendedData>'+kmlGeom(it.geom)+'</Placemark>'}body+='</Folder>'}
 return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>'+esc(titulo)+'</name>'+[...styles.values()].join('')+body+'</Document></kml>';
};

/* ---------- mapa estático em SVG (para a ficha impressa) ---------- */
/* camadas: [{geom, stroke, fill, fillOpacity, width, dash}] */
BR.svgMap=function(camadas,W=640,H=380){
 const all=camadas.filter(c=>c.geom).flatMap(c=>polysOf(c.geom).flat());if(!all.length)return '';
 const b=bboxRings(all),k=Math.cos(((b[1]+b[3])/2)*Math.PI/180),pad=24;
 const sx=(W-2*pad)/Math.max((b[2]-b[0])*k,1e-9),sy=(H-2*pad)/Math.max(b[3]-b[1],1e-9),s=Math.min(sx,sy);
 const ox=(W-(b[2]-b[0])*k*s)/2,oy=(H-(b[3]-b[1])*s)/2;
 const P=c=>(ox+(c[0]-b[0])*k*s).toFixed(1)+' '+(oy+(b[3]-c[1])*s).toFixed(1);
 const path=g=>polysOf(g).map(p=>p.map(r=>'M'+r.map(P).join('L')+'Z').join('')).join('');
 // barra de escala
 const kmPerPx=(1/s)*111.32,targets=[.1,.2,.5,1,2,5,10,20,50,100,200,500];const km=targets.find(t=>t/kmPerPx>=70)||500,px=km/kmPerPx;
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="100%" style="background:#eef2f6;border:1px solid #c5d1de;border-radius:8px"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#9fb0c3"/></pattern></defs><rect width="'+W+'" height="'+H+'" fill="url(#g)"/>'+
  camadas.filter(c=>c.geom).map(c=>'<path d="'+path(c.geom)+'" fill="'+(c.fill||'none')+'" fill-opacity="'+(c.fillOpacity??.3)+'" fill-rule="evenodd" stroke="'+c.stroke+'" stroke-width="'+(c.width||1.5)+'"'+(c.dash?' stroke-dasharray="'+c.dash+'"':'')+' stroke-linejoin="round"/>').join('')+
  '<g transform="translate(16 '+(H-18)+')"><rect x="-6" y="-16" width="'+(px+44)+'" height="26" rx="4" fill="#fff" opacity=".85"/><path d="M0 0h'+px.toFixed(1)+'" stroke="#1b2b3c" stroke-width="3"/><text x="'+(px+6).toFixed(1)+'" y="4" font-size="11" font-family="Inter,Arial" fill="#1b2b3c">'+(km<1?km*1000+' m':km+' km')+'</text></g>'+
  '<g transform="translate('+(W-26)+' 30)"><path d="M0 -14L6 4L0 0L-6 4Z" fill="#1b2b3c"/><text y="16" text-anchor="middle" font-size="11" font-family="Inter,Arial" font-weight="700" fill="#1b2b3c">N</text></g></svg>';
};

/* ---------- documento para imprimir / salvar em PDF ---------- */
BR.printDoc=function(titulo,html){
 const w=window.open('','_blank');if(!w){alert('Permita janelas pop-up para gerar o PDF.');return}
 w.document.write('<!doctype html><html lang="'+(document.documentElement.lang||'pt-BR')+'"><head><meta charset="utf-8"><title>'+esc(titulo)+'</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@800;900&family=Inter:wght@400;600;700&display=swap"><style>'+
 '@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:11.5px/1.45 Inter,Arial,sans-serif;color:#142030;margin:0}'+
 '.top{display:flex;align-items:center;gap:10px;background:#1b2b3c;color:#fff;padding:10px 14px;border-bottom:3px solid #f2e33d;-webkit-print-color-adjust:exact;print-color-adjust:exact}.top img{width:34px;height:34px}.top b{font:900 18px Montserrat,Arial}.top b i{color:#f2e33d;font-style:normal}.top span{margin-left:auto;font-size:10px;opacity:.8;text-align:right}'+
 'h1{font-size:22px;margin:14px 0 2px}h2{font-size:13px;margin:16px 0 6px;color:#0b4fa6;text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid #dbe3ec;padding-bottom:4px}.sub{color:#56677a;margin:0 0 8px}'+
 'table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e4eaf1;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f1f5fa;font-size:10.5px}td.k{color:#56677a;width:150px;font-weight:600}'+
 '.chip{display:inline-flex;align-items:center;gap:6px;border:1px solid #dbe3ec;border-radius:99px;padding:2px 9px;font-weight:600;-webkit-print-color-adjust:exact;print-color-adjust:exact}.chip i{width:10px;height:10px;border-radius:3px;display:inline-block;border:1px solid #0003}'+
 '.leg{display:flex;gap:14px;flex-wrap:wrap;font-size:10.5px;margin:6px 0}.leg i{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;margin-right:4px;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
 '.foot{margin-top:18px;border-top:1px solid #dbe3ec;padding-top:8px;color:#56677a;font-size:9.5px}.noprint{margin:12px 0}@media print{.noprint{display:none}}button{font:inherit;padding:7px 12px;border-radius:7px;border:1px solid #0b4fa6;background:#0b4fa6;color:#fff;cursor:pointer}'+
 '</style></head><body>'+html+'<script>window.onload=()=>setTimeout(()=>window.print(),500)<\/script></body></html>');
 w.document.close();
};
BR.esc=esc;
window.IntegraBR=BR;
})();
