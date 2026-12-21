/* Cabeçalho e rodapé padrão das páginas avulsas do IntegraGeo Brasil.
   Uso: <script src="topo.js" defer></script>. Troca o <header> simples da página
   pelo cabeçalho com a marca e o menu, e acrescenta o rodapé com fontes e avisos. */
(function () {

  // tema escuro escolhido no portal vale também nas páginas avulsas
  try { if (localStorage.getItem('integrageo:escuro') === '1') { document.documentElement.classList.add('escuro'); const st = document.createElement('style');
    st.textContent = 'html.escuro body{background:#0f1713!important;color:#e3ebe6}html.escuro main,html.escuro .pp,html.escuro section,html.escuro .card,html.escuro table,html.escuro td,html.escuro th,html.escuro input,html.escuro select,html.escuro textarea,html.escuro dialog{background-color:#16211c!important;color:#e3ebe6!important;border-color:#2b3a33!important}html.escuro a{color:#8fd3a9}html.escuro .mut,html.escuro .small{color:#a3b3aa}html.escuro .leaflet-tile-pane{filter:brightness(.82)}';
    document.head.append(st); } } catch (e) { }
  var MENU = [
    ['./', 'Mapa'],
    ['busca.html', 'Busca'],
    ['dossie.html', 'Dossiê'],
    ['municipio.html', 'Municípios'],
    ['substancia.html', 'Substâncias'],
    ['boletim.html', 'Boletim'],
    ['barragens.html', 'Barragens'],
    ['remineralizadores.html', 'Remineralizadores'],
    ['corretivos.html', 'Corretivos'],
    ['favorabilidade.html', 'Favorabilidade'],
    ['viabilidade.html', 'Viabilidade'],
    ['guia.html', 'Guia']
  ];
  var aqui = (location.pathname.split('/').pop() || 'index.html');

  var css = '' +
    '@import url("https://fonts.googleapis.com/css2?family=Montserrat:wght@900&display=swap");' +
    '.ig-topo{display:flex;align-items:center;gap:6px 18px;flex-wrap:wrap;padding:10px 20px;background:#12392a;color:#fff;border-bottom:3px solid #e0975a;position:relative;z-index:1000}' +
    '.ig-marca{display:flex;align-items:center;gap:10px;color:#fff!important;text-decoration:none!important;margin-right:auto}' +
    '.ig-marca img{width:36px;height:36px;filter:drop-shadow(0 1px 2px #0005)}' +
    '.ig-marca span{font:900 21px/1 Montserrat,Inter,system-ui,sans-serif;letter-spacing:-.02em;white-space:nowrap}' +
    '.ig-marca span b{color:#e0975a}' +
    '.ig-marca em{font:700 10px/1 Inter,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;font-style:normal;color:#12392a;background:#e0975a;border-radius:999px;padding:4px 8px}' +
    '.ig-menu{display:flex;flex-wrap:wrap;gap:2px}' +
    '.ig-menu a{color:#dbe7df!important;text-decoration:none!important;font:600 13.5px/1 Inter,system-ui,sans-serif;padding:8px 10px;border-radius:8px}' +
    '.ig-menu a:hover{background:#ffffff1a;color:#fff!important}' +
    '.ig-menu a[aria-current=page]{background:#ffffff22;color:#fff!important;box-shadow:inset 0 -2px 0 #e0975a}' +
    '.ig-lang{display:flex;gap:2px;background:#ffffff14;border-radius:8px;padding:2px}.ig-lang button{background:none;border:0;color:#dbe7df;font:700 11.5px Inter,system-ui,sans-serif;padding:5px 7px;border-radius:6px;cursor:pointer}.ig-lang button[aria-pressed=true]{background:#e0975a;color:#12392a}' +
    '.ig-pagina{font:600 12px/1 Inter,system-ui,sans-serif;color:#bfd3c4}' +
    '.ig-rodape{margin-top:40px;background:#0b2619;color:#bfd3c4;font:13px/1.6 Inter,system-ui,sans-serif;padding:22px 20px}' +
    '.ig-rodape .in{max-width:1200px;margin:0 auto;display:flex;flex-wrap:wrap;gap:10px 28px;justify-content:space-between}' +
    '.ig-rodape a{color:#e8f0ea!important}' +
    '.ig-rodape p{margin:0;max-width:640px}' +
    '.ig-rodape nav{display:flex;flex-wrap:wrap;gap:4px 16px}' +
    '@media(max-width:700px){.ig-topo{padding:8px 12px}.ig-marca span{font-size:19px}.ig-marca img{width:32px;height:32px}.ig-lang{order:1}.ig-menu{order:2;width:100%;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin:0 -4px}.ig-menu::-webkit-scrollbar{display:none}.ig-menu a{white-space:nowrap;padding:8px}}' +
    '@media print{.ig-topo,.ig-rodape,.ig-pular{display:none!important}}' +
    ':focus-visible{outline:3px solid #e0975a!important;outline-offset:2px}' +
    '.ig-pular{position:absolute;left:8px;top:-60px;z-index:2000;background:#fff;color:#12392a!important;padding:8px 12px;border-radius:8px;font:700 14px Inter,system-ui,sans-serif}.ig-pular:focus{top:8px}' +
    '@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important;animation:none!important}}';

  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }

  function montar() {
    if (document.querySelector('.ig-topo')) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var antigo = document.querySelector('body > header');
    var extra = antigo ? antigo.querySelector('span:not(:first-child)') : null;
    var menu = MENU.map(function (m) {
      var atual = m[0] === aqui || (m[0] === './' && aqui === 'index.html');
      return '<a href="' + m[0] + '"' + (atual ? ' aria-current="page"' : '') + '>' + m[1] + '</a>';
    }).join('');
    var topo = el('<header class="ig-topo"><a class="ig-marca" href="./" aria-label="IntegraGeo Brasil, página inicial">' +
      '<img src="logo.svg" alt="" width="36" height="36"><span>Integra<b>Geo</b></span><em>Brasil</em></a>' +
      '<nav class="ig-menu" aria-label="Menu principal">' + menu + '</nav>' +
      '<span class="ig-lang" data-notr role="group" aria-label="Idioma"><button data-lang="pt">PT</button><button data-lang="en">EN</button><button data-lang="es">ES</button></span></header>');
    if (extra && extra.id) { extra.classList.add('ig-pagina'); topo.insertBefore(extra, topo.querySelector('.ig-menu')); }
    if (antigo) antigo.replaceWith(topo); else document.body.insertBefore(topo, document.body.firstChild);
    var principal = document.querySelector('main');
    if (principal) {
      if (!principal.id) principal.id = 'conteudo';
      var pular = el('<a class="ig-pular" href="#' + principal.id + '">Ir para o conteúdo</a>');
      document.body.insertBefore(pular, document.body.firstChild);
    }
    var lang = (window.IG_LANG || 'pt');
    topo.querySelectorAll('.ig-lang button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
      b.onclick = function () {
        try { localStorage.setItem('integrageo:lang', b.dataset.lang); } catch (e) { }
        var u = new URL(location.href); u.searchParams.delete('lang'); if (b.dataset.lang !== 'pt') u.searchParams.set('lang', b.dataset.lang); location.href = u.href;
      };
    });

    var ano = new Date().getFullYear();
    var rodape = el('<footer class="ig-rodape"><div class="in">' +
      '<p><b style="color:#fff">IntegraGeo Brasil</b> reúne dados públicos da ANM, SGB, IBGE, INPE, ANA e outros órgãos para consulta e triagem. ' +
      'Não é um serviço oficial: confirme sempre a situação nos órgãos competentes.</p>' +
      '<nav aria-label="Links do rodapé"><a href="./?view=about">Sobre os dados</a><a href="status.html">Atualizações</a>' +
      '<a href="guia.html">Guia do regime</a><a href="termos.html">Termos de uso</a><a href="privacidade.html">Privacidade</a><a href="https://minerago.github.io/">Minera GO</a></nav>' +
      '<p style="width:100%;font-size:12px;opacity:.8">© ' + ano + ' IntegraGeo · dados abertos, com as fontes citadas em cada página.</p>' +
      '</div></footer>');
    document.body.appendChild(rodape);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
