/* UnificaGeo Brasil · Consulta às fontes públicas. */
(function(){
'use strict';
function html(){return '<section class="abertos" id="dadosAbertos"><h2 class="title">Fontes públicas e uso dos dados</h2>'+
'<p>O portal reúne dados de instituições oficiais para consulta e triagem. Consulte as condições de uso, licenças e atribuição de cada fonte. Alguns arquivos da versão atual são acessíveis publicamente por serem usados no mapa; isso não significa autorização geral para reutilizar o conteúdo do portal.</p>'+
'<p>Os modelos, análises e produtos próprios do UnificaGeo não são oferecidos como API aberta. Serviços profissionais com acesso controlado estão em desenvolvimento.</p>'+
'<p>Para consultar ou exportar uma área específica, use as ferramentas disponíveis no mapa. Veja também os <a href="termos.html">termos de uso</a> e a <a href="privacidade.html">política de privacidade</a>.</p></section>'}
function injetar(){const root=$('aboutContent');if(!root)return;let s=$('dadosAbertos');if(s)s.remove();root.insertAdjacentHTML('beforeend',html())}
const root=$('aboutContent');if(root)new MutationObserver(()=>{if(!$('dadosAbertos')&&root.childElementCount)injetar()}).observe(root,{childList:true});
window.IntegraAbertos={injetar};
})();
