// IntegraGeo · Campo: guarda a página e as bibliotecas para abrir sem internet.
// As poligonais dos estados ficam no cache 'integrageo-campo-dados-v1', preenchido pela própria página.
const APP='integrageo-campo-app-v1';
const ARQ=['campo.html','campo.webmanifest','logo.svg','https://unpkg.com/leaflet@1.9.4/dist/leaflet.css','https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(APP).then(c=>Promise.all(ARQ.map(u=>c.add(new Request(u,{mode:u.startsWith('http')?'no-cors':'same-origin'})).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(self.clients.claim())});
self.addEventListener('fetch',e=>{const u=e.request.url;
 if(e.request.method!=='GET')return;
 // imagem de satélite: usa a rede e guarda o que já foi visto, para ver de novo sem sinal
 if(u.includes('World_Imagery')){e.respondWith(caches.open('integrageo-campo-mapa-v1').then(async c=>{try{const r=await fetch(e.request);c.put(e.request,r.clone());return r}catch{return (await c.match(e.request))||Response.error()}}));return}
 if(u.includes('/dados/')&&u.endsWith('.json.gz')){e.respondWith(caches.open('integrageo-campo-dados-v1').then(async c=>(await c.match(u))||fetch(e.request)));return}
 if(ARQ.some(a=>u.endsWith(a)||u===a)||u.endsWith('/campo.html')){e.respondWith(fetch(e.request).then(r=>{caches.open(APP).then(c=>c.put(e.request,r.clone()));return r}).catch(()=>caches.match(e.request)))}
});
