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
  const r=await BR.fetchRetry(u,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('SICAR indisponível');const d=await r.json();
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
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="100%" style="background:#f5f2ec;border:1px solid #d3cbbd;border-radius:8px"><defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#a7a294"/></pattern></defs><rect width="'+W+'" height="'+H+'" fill="url(#g)"/>'+
  camadas.filter(c=>c.geom).map(c=>'<path d="'+path(c.geom)+'" fill="'+(c.fill||'none')+'" fill-opacity="'+(c.fillOpacity??.3)+'" fill-rule="evenodd" stroke="'+c.stroke+'" stroke-width="'+(c.width||1.5)+'"'+(c.dash?' stroke-dasharray="'+c.dash+'"':'')+' stroke-linejoin="round"/>').join('')+
  '<g transform="translate(16 '+(H-18)+')"><rect x="-6" y="-16" width="'+(px+44)+'" height="26" rx="4" fill="#fff" opacity=".85"/><path d="M0 0h'+px.toFixed(1)+'" stroke="#12392a" stroke-width="3"/><text x="'+(px+6).toFixed(1)+'" y="4" font-size="11" font-family="Inter,Arial" fill="#12392a">'+(km<1?km*1000+' m':km+' km')+'</text></g>'+
  '<g transform="translate('+(W-26)+' 30)"><path d="M0 -14L6 4L0 0L-6 4Z" fill="#12392a"/><text y="16" text-anchor="middle" font-size="11" font-family="Inter,Arial" font-weight="700" fill="#12392a">N</text></g></svg>';
};

/* ---------- documento para imprimir / salvar em PDF ---------- */
BR.printCSS=null;BR.printDoc=function(titulo,html){
 if(window.IG_LANG&&window.IG_LANG!=='pt'&&window.IG_translate){const tmp=document.createElement('div');tmp.innerHTML=html;window.IG_translate(tmp);html=tmp.innerHTML;titulo=(window.IG_T||String)(titulo)}
 // Imprime por um quadro oculto: não depende de janela pop-up.
 document.getElementById('printFrame')?.remove();const fr=document.createElement('iframe');fr.id='printFrame';fr.title='Impressão';fr.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';document.body.append(fr);const w=fr.contentWindow;
 w.document.open();w.document.write('<!doctype html><html lang="'+(document.documentElement.lang||'pt-BR')+'"><head><meta charset="utf-8"><title>'+esc(titulo)+'</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@800;900&family=Inter:wght@400;600;700&display=swap"><style>'+
 '@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:11.5px/1.45 Inter,Arial,sans-serif;color:#1d2a24;margin:0}'+
 '.top{display:flex;align-items:center;gap:10px;background:#12392a;color:#fff;padding:10px 14px;border-bottom:3px solid #c8742f;-webkit-print-color-adjust:exact;print-color-adjust:exact}.top img{width:34px;height:34px}.top b{font:900 18px Montserrat,Arial}.top b i{color:#c8742f;font-style:normal}.top span{margin-left:auto;font-size:10px;opacity:.8;text-align:right}'+
 'h1{font-size:22px;margin:14px 0 2px}h2{font-size:13px;margin:16px 0 6px;color:#1f6b45;text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid #e4dfd5;padding-bottom:4px}.sub{color:#5b6660;margin:0 0 8px}'+
 'table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ebe6dc;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f7f4ef;font-size:10.5px}td.k{color:#5b6660;width:150px;font-weight:600}'+
 '.chip{display:inline-flex;align-items:center;gap:6px;border:1px solid #e4dfd5;border-radius:99px;padding:2px 9px;font-weight:600;-webkit-print-color-adjust:exact;print-color-adjust:exact}.chip i{width:10px;height:10px;border-radius:3px;display:inline-block;border:1px solid #0003}'+
 '.leg{display:flex;gap:14px;flex-wrap:wrap;font-size:10.5px;margin:6px 0}.leg i{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;margin-right:4px;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
 '.foot{margin-top:18px;border-top:1px solid #e4dfd5;padding-top:8px;color:#5b6660;font-size:9.5px}.noprint{margin:12px 0}@media print{.noprint{display:none}}button{font:inherit;padding:7px 12px;border-radius:7px;border:1px solid #1f6b45;background:#1f6b45;color:#fff;cursor:pointer}'+
 '</style></head><body>'+html+'</body></html>');
 w.document.close();
 const go=()=>{try{w.focus();w.print()}catch(e){}};const imgs=[...w.document.images];Promise.all(imgs.map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r}))).then(()=>setTimeout(go,350));
};

/* ---------- gráficos (SVG/HTML, sem biblioteca externa) ---------- */
const CH={blue:'#1f6b45',teal:'#55a6c3',navy:'#12392a',yellow:'#c8742f',grid:'#e4dfd5',mut:'#5b6660'};
const PAL=['#1f6b45','#c8742f','#55a6c3','#12392a','#9bbf4a','#7b61c9','#c94f3d','#a8cbb3','#a6761d','#7d7566'];
BR.PAL=PAL;
function niceMax(v){if(v<=0)return 1;const e=Math.pow(10,Math.floor(Math.log10(v))),f=v/e;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*e}
/* série temporal: dados [[rótulo,valor]] */
BR.lineChart=function(data,{fmt=String,fmtAxis=fmt,height=230,color=CH.blue,highlight=null}={}){
 if(!data.length)return '<p class="mut">Sem dados neste recorte.</p>';
 const W=640,H=height,l=64,r=16,t=16,b=30,max=niceMax(Math.max(...data.map(d=>d[1]||0))),n=data.length;
 const X=i=>l+(n===1?(W-l-r)/2:i*(W-l-r)/(n-1)),Y=v=>t+(H-t-b)*(1-(v||0)/max);
 const id='g'+Math.random().toString(36).slice(2,8);
 let g='';for(let k=0;k<=4;k++){const v=max*k/4,y=Y(v);g+='<line x1="'+l+'" x2="'+(W-r)+'" y1="'+y+'" y2="'+y+'" stroke="'+CH.grid+'"'+(k?' stroke-dasharray="3 4"':'')+'/><text x="'+(l-8)+'" y="'+(y+4)+'" text-anchor="end" class="ax">'+esc(fmtAxis(v))+'</text>'}
 const step=Math.ceil(n/10);let xl='';data.forEach((d,i)=>{const ult=i===n-1;if((i%step===0&&(ult||n-1-i>=step*.7))||ult)xl+='<text x="'+X(i)+'" y="'+(H-8)+'" text-anchor="'+(ult&&n>1?'end':i===0&&n>1?'start':'middle')+'" class="ax">'+esc(d[0])+'</text>'});
 const pts=data.map((d,i)=>X(i).toFixed(1)+','+Y(d[1]).toFixed(1));
 const area='M'+X(0)+','+Y(0)+'L'+pts.join('L')+'L'+X(n-1)+','+Y(0)+'Z';
 const dots=data.map((d,i)=>{const hl=highlight!=null&&String(d[0])===String(highlight);return '<g class="pt"><circle cx="'+X(i)+'" cy="'+Y(d[1])+'" r="'+(hl?6:3.5)+'" fill="'+(hl?CH.yellow:'#fff')+'" stroke="'+(hl?'#fff':color)+'" stroke-width="2"/><circle cx="'+X(i)+'" cy="'+Y(d[1])+'" r="14" fill="transparent"><title>'+esc(d[0]+': '+fmt(d[1]))+'</title></circle></g>'}).join('');
 const last=data[n-1],hlv=highlight!=null?data.find(d=>String(d[0])===String(highlight)):last,hi=data.indexOf(hlv);
 const lab=hlv?'<g><rect x="'+Math.min(W-r-120,Math.max(l,X(hi)-60))+'" y="'+Math.max(2,Y(hlv[1])-34)+'" width="120" height="22" rx="6" fill="'+CH.navy+'"/><text x="'+(Math.min(W-r-120,Math.max(l,X(hi)-60))+60)+'" y="'+(Math.max(2,Y(hlv[1])-34)+15)+'" text-anchor="middle" fill="#fff" font-size="11.5" font-weight="700">'+esc(fmt(hlv[1]))+'</text></g>':'';
 return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img"><defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+CH.teal+'" stop-opacity=".45"/><stop offset="1" stop-color="'+CH.teal+'" stop-opacity=".03"/></linearGradient></defs>'+g+xl+'<path d="'+area+'" fill="url(#'+id+')"/><polyline points="'+pts.join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>'+dots+lab+'</svg>';
};
/* colunas verticais por ano */
BR.columnChart=function(data,{fmt=String,fmtAxis=fmt,height=230,highlight=null}={}){
 if(!data.length)return '<p class="mut">Sem dados neste recorte.</p>';
 const W=640,H=height,l=64,r=12,t=16,b=30,max=niceMax(Math.max(...data.map(d=>d[1]||0))),n=data.length,bw=(W-l-r)/n;
 const Y=v=>t+(H-t-b)*(1-(v||0)/max);let g='';for(let k=0;k<=4;k++){const v=max*k/4,y=Y(v);g+='<line x1="'+l+'" x2="'+(W-r)+'" y1="'+y+'" y2="'+y+'" stroke="'+CH.grid+'"'+(k?' stroke-dasharray="3 4"':'')+'/><text x="'+(l-8)+'" y="'+(y+4)+'" text-anchor="end" class="ax">'+esc(fmtAxis(v))+'</text>'}
 const step=Math.ceil(n/12);
 const bars=data.map((d,i)=>{const hl=highlight!=null&&String(d[0])===String(highlight),x=l+i*bw+bw*.14,w=bw*.72,y=Y(d[1]);return '<g class="col"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+Math.max(0,Y(0)-y)+'" rx="3" fill="'+(hl?CH.yellow:CH.blue)+'"'+(hl?' stroke="'+CH.navy+'" stroke-width="1.5"':'')+'><title>'+esc(d[0]+': '+fmt(d[1]))+'</title></rect>'+((i%step===0||i===n-1)?'<text x="'+(x+w/2)+'" y="'+(H-8)+'" text-anchor="middle" class="ax">'+esc(d[0])+'</text>':'')+'</g>'}).join('');
 return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img">'+g+bars+'</svg>';
};
/* ranking horizontal */
BR.barList=function(entries,{fmt=String,max=10,colors=null,share=true}={}){
 if(!entries.length)return '<p class="mut">Sem dados neste recorte.</p>';
 const rows=entries.slice(0,max),top=Math.max(...rows.map(x=>Math.abs(x[1])),1),tot=entries.reduce((s,x)=>s+(x[1]||0),0);
 return '<ol class="hbars">'+rows.map(([k,v],i)=>'<li><span class="rk">'+(i+1)+'</span><span class="nm" title="'+esc(k)+'">'+esc(k)+'</span><span class="tr"><i style="width:'+(Math.abs(v)/top*100).toFixed(1)+'%;'+(colors?'background:'+colors[i%colors.length]:'')+'"></i></span><b>'+esc(fmt(v))+'</b><em>'+(share&&tot?(v/tot*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'')+'</em></li>').join('')+'</ol>';
};
/* rosca com legenda */
BR.donut=function(entries,{fmt=String,max=7,center=''}={}){
 const pos=entries.filter(x=>x[1]>0);if(!pos.length)return '<p class="mut">Sem dados neste recorte.</p>';
 let rows=pos.slice(0,max);const rest=pos.slice(max).reduce((s,x)=>s+x[1],0);if(rest>0)rows=[...rows,['Outras',rest]];
 const tot=rows.reduce((s,x)=>s+x[1],0),R=70,rI=44,C=90;let a=-Math.PI/2,arcs='';
 rows.forEach(([k,v],i)=>{const da=v/tot*Math.PI*2,a2=a+da,large=da>Math.PI?1:0,p=(r,ang)=>(C+r*Math.cos(ang)).toFixed(2)+' '+(C+r*Math.sin(ang)).toFixed(2);
  arcs+=rows.length===1?'<circle cx="'+C+'" cy="'+C+'" r="'+(R+rI)/2+'" fill="none" stroke="'+PAL[0]+'" stroke-width="'+(R-rI)+'"><title>'+esc(k+': '+fmt(v))+'</title></circle>':'<path d="M'+p(R,a)+'A'+R+' '+R+' 0 '+large+' 1 '+p(R,a2)+'L'+p(rI,a2)+'A'+rI+' '+rI+' 0 '+large+' 0 '+p(rI,a)+'Z" fill="'+(k==='Outras'?'#d3cbbd':PAL[i%PAL.length])+'" stroke="#fff" stroke-width="1.5"><title>'+esc(k+': '+fmt(v)+' ('+(v/tot*100).toFixed(1)+'%)')+'</title></path>';a=a2});
 return '<div class="donut"><svg viewBox="0 0 180 180" role="img">'+arcs+'<text x="90" y="86" text-anchor="middle" class="dc1">'+esc(center||fmt(tot))+'</text><text x="90" y="104" text-anchor="middle" class="dc2">total</text></svg><ul>'+rows.map(([k,v],i)=>'<li><i style="background:'+(k==='Outras'?'#d3cbbd':PAL[i%PAL.length])+'"></i><span>'+esc(k)+'</span><b>'+(v/tot*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%</b></li>').join('')+'</ul></div>';
};
/* mapa do Brasil por UF (coroplético), clicável: data-uf */
BR.ufMap=function(states,values,{fmt=String,selected=''}={}){
 if(!states)return '';const W=420,H=420;const all=states.features.flatMap(f=>polysOf(f.geometry).map(p=>p[0])).flat();const b=bboxRings([all]);const k=Math.cos(((b[1]+b[3])/2)*Math.PI/180);const s=Math.min((W-20)/((b[2]-b[0])*k),(H-20)/(b[3]-b[1]));
 const P=c=>(10+(c[0]-b[0])*k*s).toFixed(1)+' '+(10+(b[3]-c[1])*s).toFixed(1);
 const vals=Object.values(values).filter(v=>v>0).sort((a,b)=>a-b),q=p=>vals.length?vals[Math.min(vals.length-1,Math.floor(p*vals.length))]:0;const br=[q(.2),q(.4),q(.6),q(.8)];
 const ramp=['#e2eee5','#a8cbb3','#5e9d74','#1f6b45','#12392a'],col=v=>!(v>0)?'#f5f2ec':ramp[br.filter(x=>v>x).length];
 const paths=states.features.map(f=>{const u=f.properties.uf,v=values[u],d=polysOf(f.geometry).map(p=>'M'+p[0].filter((_,i)=>i%2===0||i===p[0].length-1).map(P).join('L')+'Z').join('');return '<path data-uf="'+u+'" d="'+d+'" fill="'+col(v)+'" stroke="'+(u===selected?CH.yellow:'#fff')+'" stroke-width="'+(u===selected?2.5:.8)+'"><title>'+esc((f.properties.nome||u)+': '+(v>0?fmt(v):'sem valor'))+'</title></path>'}).join('');
 // sigla de cada UF no centro do maior polígono (centroide em coordenadas da tela)
 const XY=c=>[10+(c[0]-b[0])*k*s,10+(b[3]-c[1])*s];
 const PEQ={DF:1,SE:1,AL:1,RN:1,PB:1,PE:0,ES:1,RJ:1,SC:0};
 const labels=states.features.map(f=>{const u=f.properties.uf,v=values[u];let best=null,ba=0;
  for(const p of polysOf(f.geometry)){const r=p[0].map(XY);let A=0,cx=0,cy=0;for(let i=0,j=r.length-1;i<r.length;j=i++){const t=r[j][0]*r[i][1]-r[i][0]*r[j][1];A+=t;cx+=(r[j][0]+r[i][0])*t;cy+=(r[j][1]+r[i][1])*t}
   if(Math.abs(A)>ba){ba=Math.abs(A);best=[cx/(3*A),cy/(3*A)]}}
  if(!best)return '';if(u==='GO')best[0]-=9;const esc2=ramp.indexOf(col(v))>=2,fs=PEQ[u]?7.5:10;
  return '<text x="'+best[0].toFixed(1)+'" y="'+(best[1]+fs/3).toFixed(1)+'" text-anchor="middle" font-size="'+fs+'" font-weight="700" fill="'+(esc2?'#fff':'#12392a')+'" style="pointer-events:none;font-family:Inter,Arial">'+u+'</text>'}).join('');
 const nomes=Object.fromEntries(states.features.map(f=>[f.properties.uf,f.properties.nome||f.properties.uf]));
 const opts=Object.keys(nomes).sort((x,y)=>(values[y]||0)-(values[x]||0)||nomes[x].localeCompare(nomes[y],'pt-BR')).map(u=>'<option value="'+u+'"'+(u===selected?' selected':'')+'>'+esc(nomes[u]+' ('+u+') · '+(values[u]>0?fmt(values[u]):'sem valor'))+'</option>').join('');
 const selP=paths.match(new RegExp('<path data-uf="'+selected+'"[^]*?</path>'));const paths2=selected&&selP?paths.replace(selP[0],'')+selP[0]:paths;
 return '<div class="ufmap"><label class="ufmapsel">Estado <select><option value="">'+(selected?'Brasil – todos os estados':'Escolha um estado (do maior para o menor)')+'</option>'+opts+'</select></label><svg viewBox="0 0 '+W+' '+H+'" role="img">'+paths2+labels+'</svg><div class="ufleg"><span>menor</span>'+ramp.map(c=>'<i style="background:'+c+'"></i>').join('')+'<span>maior</span></div><p class="mut small">Passe o mouse para ver o valor; clique num estado ou escolha na lista acima.</p></div>';
};
/* cartões de destaque */
BR.kpis=function(items){return '<div class="kpis">'+items.map(it=>'<div class="kpi'+(it.main?' main':'')+'"><span>'+esc(it.label)+'</span><b>'+esc(it.value)+'</b>'+(it.delta!=null&&isFinite(it.delta)?'<em class="'+(it.delta>=0?'up':'down')+'">'+(it.delta>=0?'▲ ':'▼ ')+Math.abs(it.delta).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% '+esc(it.deltaLabel||'')+'</em>':it.note?'<em>'+esc(it.note)+'</em>':'')+'</div>').join('')+'</div>'};
BR.card=(title,body,{wide=false,note=''}={})=>'<section class="indicator-chart'+(wide?' wide':'')+'"><h3 class="sectiontitle">'+esc(title)+'</h3>'+body+(note?'<p class="mut small">'+esc(note)+'</p>':'')+'</section>';

/* fetch com uma nova tentativa automática em falha de rede ou erro 5xx */
BR.fetchRetry=async function(url,opts={},tries=2){let last;for(let i=0;i<tries;i++){try{const r=await fetch(url,opts);if(r.status>=500&&i<tries-1){last=Error('HTTP '+r.status);await new Promise(s=>setTimeout(s,1500));continue}return r}catch(e){last=e;if(opts.signal?.aborted&&!/timeout/i.test(String(e)))throw e;if(i<tries-1)await new Promise(s=>setTimeout(s,1500))}}throw last};
BR.esc=esc;
document.addEventListener('change',e=>{const sel=e.target.closest?.('.ufmapsel select');if(!sel)return;const box=sel.closest('.ufmap');
 const alvo=sel.value?box.querySelector('path[data-uf="'+sel.value+'"]'):box.querySelector('path[stroke-width="2.5"]');
 if(alvo)alvo.dispatchEvent(new MouseEvent('click',{bubbles:true}))});
window.IntegraBR=BR;
})();
