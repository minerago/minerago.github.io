/* IntegraGeo Brasil · Imagens próprias do Sentinel-2 (Copernicus).
   Procura a melhor cena Sentinel-2 L2A de uma área (catálogo STAC do Microsoft Planetary Computer)
   e monta, a partir dela, o recorte em PNG ou os ladrilhos para o mapa. Os dados Copernicus são livres,
   inclusive para uso comercial, com a atribuição abaixo. Nada de mosaicos de terceiros com licença não comercial. */
(function(){
'use strict';
const STAC='https://planetarycomputer.microsoft.com/api/stac/v1/search';
const DATA='https://planetarycomputer.microsoft.com/api/data/v1/item/';
const Q='collection=sentinel-2-l2a&assets=visual&asset_bidx=visual%7C1%2C2%2C3&nodata=0';
const ATRIB='Contém dados Copernicus Sentinel-2 modificados, processados pelo IntegraGeo (via Microsoft Planetary Computer)';
const cache=new Map();
const contem=(a,b)=>a[0]<=b[0]&&a[1]<=b[1]&&a[2]>=b[2]&&a[3]>=b[3];
function ss(k,v){try{if(v===undefined){const x=sessionStorage.getItem('s2:'+k);return x?JSON.parse(x):undefined}sessionStorage.setItem('s2:'+k,JSON.stringify(v))}catch{}}
/* bbox [oeste,sul,leste,norte]; periodo 'AAAA-MM-DD/AAAA-MM-DD'. Devolve {id,data,nuvem} ou null. */
function cena(bbox,periodo,nuvemMax=20){
 const b=bbox.map(x=>+x.toFixed(4)),k=b.join(',')+'|'+periodo;
 if(cache.has(k))return cache.get(k);const s=ss(k);if(s!==undefined){const p=Promise.resolve(s);cache.set(k,p);return p}
 const url=STAC+'?collections=sentinel-2-l2a&bbox='+b.join(',')+'&datetime='+periodo+'&limit=60&sortby=eo:cloud_cover&fields=id,bbox,properties.eo:cloud_cover,properties.datetime,properties.s2:nodata_pixel_percentage';
 const p=fetch(url,{signal:AbortSignal.timeout(25000)}).then(r=>{if(!r.ok)throw Error('STAC '+r.status);return r.json()}).then(j=>{
  const ok=(j.features||[]).filter(f=>f.bbox&&contem(f.bbox,b)&&(f.properties['eo:cloud_cover']??100)<=nuvemMax);
  // prefere cena sem faixa vazia (borda da órbita)
  ok.sort((x,y)=>((x.properties['s2:nodata_pixel_percentage']>30)-(y.properties['s2:nodata_pixel_percentage']>30))||(x.properties['eo:cloud_cover']-y.properties['eo:cloud_cover']));
  const f=ok[0],r=f?{id:f.id,data:String(f.properties.datetime||'').slice(0,10),nuvem:f.properties['eo:cloud_cover']}:null;ss(k,r);return r});
 cache.set(k,p);p.catch(()=>cache.delete(k));return p}
/* estação seca (julho a setembro) do ano; se o ano é o atual e a seca ainda não acabou, usa o que houver */
const seca=(bbox,ano)=>cena(bbox,ano+'-07-01/'+ano+'-09-30').then(r=>r||cena(bbox,ano+'-05-01/'+ano+'-10-31',35));
function recente(bbox){const h=new Date(),a=new Date(h-120*864e5);return cena(bbox,a.toISOString().slice(0,10)+'/'+h.toISOString().slice(0,10),15)}
const tiles=id=>DATA+'tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?'+Q+'&item='+encodeURIComponent(id);
/* recorte em lat/lon (EPSG:4326): pixel = proporcional ao grau, cabe certinho num SVG com viewBox em graus */
const recorte=(id,bbox,lado=900)=>DATA+'crop/'+bbox.map(x=>x.toFixed(5)).join(',')+'.png?'+Q+'&item='+encodeURIComponent(id)+'&max_size='+lado;
/* caixa ao redor das geometrias, com folga e formato mínimo */
function caixa(geoms,folga=.25){let a=[180,90,-180,-90];const pt=([x,y])=>{a=[Math.min(a[0],x),Math.min(a[1],y),Math.max(a[2],x),Math.max(a[3],y)]};
 const walk=c=>typeof c[0]==='number'?pt(c):c.forEach(walk);geoms.forEach(g=>g&&walk(g.coordinates));
 let w=a[2]-a[0],h=a[3]-a[1];const m=Math.max(w,h,.01)*folga;a=[a[0]-m,a[1]-m,a[2]+m,a[3]+m];
 w=a[2]-a[0];h=a[3]-a[1];if(w<h*.75){const d=(h*.75-w)/2;a[0]-=d;a[2]+=d}else if(h<w*.6){const d=(w*.6-h)/2;a[1]-=d;a[3]+=d}return a}
/* SVG com a imagem e o contorno do processo por cima */
function figura(url,bbox,geoms,o={}){
 const [x0,y0,x1,y1]=bbox,w=x1-x0,h=y1-y0,k=1000/w,H=Math.round(h*k);
 const path=g=>{const ps=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];return ps.map(p=>p.map(r=>'M'+r.map(([x,y])=>((x-x0)*k).toFixed(1)+' '+((y1-y)*k).toFixed(1)).join('L')+'Z').join('')).join('')};
 return '<svg class="s2fig" viewBox="0 0 1000 '+H+'" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+(o.rotulo||'Imagem Sentinel-2')+'"><rect width="1000" height="'+H+'" fill="#d9d4ca"/><image href="'+url+'" x="0" y="0" width="1000" height="'+H+'" preserveAspectRatio="none"/>'+
  geoms.filter(Boolean).map(g=>'<path d="'+path(g)+'" fill="none" stroke="#ffb347" stroke-width="4" stroke-linejoin="round" vector-effect="non-scaling-stroke" fill-rule="evenodd"/>').join('')+
  (o.rotulo?'<g><rect x="12" y="12" rx="14" width="'+(o.rotulo.length*13+28)+'" height="34" fill="rgba(10,47,92,.85)"/><text x="26" y="35" fill="#fff" font-family="Inter,Arial" font-weight="700" font-size="20">'+o.rotulo+'</text></g>':'')+'</svg>'}
/* Landsat (Collection 2 nível 2, USGS/NASA, domínio público) para os anos antes do Sentinel-2: 1985 a 2016, 30 m.
   Landsat 5 até 2011, Landsat 7 só até 2002 (depois a falha do SLC deixa listras), Landsat 8 a partir de 2013. */
function landsat(bbox,ano){
 const b=bbox.map(x=>+x.toFixed(4)),k='L|'+b.join(',')+'|'+ano;
 if(cache.has(k))return cache.get(k);const s=ss(k);if(s!==undefined){const p=Promise.resolve(s);cache.set(k,p);return p}
 const plat=ano<=2011?['landsat-5','landsat-4']:ano<=2012?['landsat-7']:['landsat-8','landsat-9'];if(ano<=2002)plat.push('landsat-7');
 const busca=per=>fetch(STAC+'?collections=landsat-c2-l2&bbox='+b.join(',')+'&datetime='+per+'&limit=100&sortby=eo:cloud_cover&fields=id,bbox,properties.eo:cloud_cover,properties.datetime,properties.platform',{signal:AbortSignal.timeout(25000)}).then(r=>{if(!r.ok)throw Error('STAC '+r.status);return r.json()})
  .then(j=>(j.features||[]).filter(f=>f.bbox&&contem(f.bbox,b)&&plat.includes(f.properties.platform)&&(f.properties['eo:cloud_cover']??100)<=30).sort((x,y)=>x.properties['eo:cloud_cover']-y.properties['eo:cloud_cover'])[0]);
 const p=busca(ano+'-06-01/'+ano+'-09-30').then(f=>f||busca(ano+'-04-01/'+ano+'-10-31')).then(f=>{const r=f?{id:f.id,data:String(f.properties.datetime||'').slice(0,10),nuvem:f.properties['eo:cloud_cover'],sat:f.properties.platform.replace('landsat-','Landsat ')}:null;ss(k,r);return r});
 cache.set(k,p);p.catch(()=>cache.delete(k));return p}
const tilesL=id=>DATA+'tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?collection=landsat-c2-l2&assets=red&assets=green&assets=blue&nodata=0&rescale=7273,16500&color_formula=Gamma+RGB+1.7,+Saturation+1.3&item='+encodeURIComponent(id);
const QL='collection=landsat-c2-l2&assets=red&assets=green&assets=blue&nodata=0&rescale=7273,16500&color_formula=Gamma+RGB+1.7,+Saturation+1.3';
/* recorte único em PNG (um pedido só; o servidor limita muitos ladrilhos Landsat ao mesmo tempo) */
const cropL=(id,b,lado=1400)=>DATA+'crop/'+b.map(x=>x.toFixed(5)).join(',')+'.png?'+QL+'&max_size='+lado+'&item='+encodeURIComponent(id);
window.IntegraS2={cena,seca,recente,tiles,recorte,caixa,figura,ATRIB,landsat,tilesL,cropL};
})();
