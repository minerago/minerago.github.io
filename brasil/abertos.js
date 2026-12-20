/* IntegraGeo Brasil · Dados abertos e API: arquivos estáticos documentados, prontos para outros sistemas. */
(function(){
'use strict';
const B=IntegraBR,E=B.esc;
const BASE=location.origin+'/brasil/';
const mb=b=>b>=1048576?(b/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MB':Math.max(1,Math.round(b/1024))+' kB';
const GRUPOS=[
 ['Processos minerários (ANM/SIGMINE)','Diariamente, de manhã',[
  ['dados/manifest.json','Índice da publicação: data da base ANM, totais, arquivo e hash de cada estado.','JSON'],
  ['dados/{UF}.json.gz','Poligonais de cada estado em GeoJSON (FeatureCollection, EPSG:4674/WGS84), compactado em gzip. Campos: p (processo), ano, fase, tit (titular), subs (substância), uso, ev (último evento), area (ha), uf, mun, c (centro [lon, lat]).','GeoJSON.gz'],
  ['dados/indice.json.gz','Índice nacional de processos para busca por número.','JSON.gz'],
  ['dados/novidades.json.gz','Mudanças detectadas a cada atualização: processos novos, mudanças de fase, titular e evento.','JSON.gz'],
  ['dados/empresas.json.gz','Ranking nacional de titulares, com processos por estado, fase e commodity.','JSON.gz'],
  ['dados/commodities.json','Commodities minerais: substâncias da ANM agrupadas, processos, títulos, estados, titulares e CFEM.','JSON']]],
 ['Meio ambiente e licenças','Semanalmente',[
  ['ambiental/resumo.json','Panorama por estado: áreas protegidas × processos, DETER e queimadas.','JSON'],
  ['ambiental/sobreposicoes.json.gz','Por processo: áreas protegidas tocadas e % sobreposto (proc), alertas DETER de mineração (deter), % sobre área urbana (urb) e distância a cavernas e sítios arqueológicos (dist).','JSON.gz'],
  ['ambiental/licencas.json.gz','Licenças estaduais (MG, GO) e embargos do IBAMA ligados à mineração, com o vínculo aos processos (proc). Sem CPF/CNPJ.','JSON.gz']]],
 ['Economia','CFEM e AMB: diariamente · Comex, emprego e preços: semanalmente',[
  ['indicadores/manifest.json','Índice dos arquivos de CFEM e AMB com hash e data de cada fonte.','JSON'],
  ['indicadores/cfem-{UF}.json.gz','CFEM por substância, município (código IBGE) e mês do estado.','JSON.gz'],
  ['indicadores/cfem-proc-{0-9}.json.gz','CFEM por processo e ano: [processo, ano, valor em centavos].','JSON.gz'],
  ['indicadores/amb_bruta.json.gz','Produção bruta declarada (AMB) por estado, ano e substância.','JSON.gz'],
  ['economia/comex-{ano}.json','Exportações minerais por estado e posição SH4 (US$ FOB e kg).','JSON'],
  ['economia/precos.json','Preços internacionais mensais (Banco Mundial) de ferro, ouro, cobre, níquel, alumínio e outros.','JSON'],
  ['economia/emprego.json','Pessoal ocupado na indústria extrativa (IBGE).','JSON']]],
 ['Cadastro Mineiro, prazos e leilões (ANM/SCM e SOPLE)','Diariamente',[
  ['prazos/resumo.json.gz','Prazos que vencem (alvará, exigência, requerer lavra) e sinais de área que pode ir a leilão.','JSON.gz'],
  ['prazos/{UF}.json.gz','Por processo: alvará, prazos, sinais, últimos eventos, histórico de titulares (pessoa física sem nome) e tempo de tramitação.','JSON.gz'],
  ['prazos/boletim.json.gz','Boletim mensal: novos processos, alvarás, portarias, relatórios aprovados, substâncias, estados e requerentes.','JSON.gz'],
  ['prazos/tempos.json.gz','Tempo de tramitação na ANM (mediana e quartis) por estado e substância.','JSON.gz'],
  ['leiloes/leiloes.json.gz','Rodadas de disponibilidade de áreas, áreas, lances vencedores e estoque por estado.','JSON.gz'],
  ['indicadores/pesquisa.json.gz','Investimento em pesquisa mineral (DIPEM) e relatórios finais aprovados.','JSON.gz'],
  ['empresas/divida-ativa-anm.json.gz','Dívida ativa na ANM por CNPJ (só empresas).','JSON.gz'],
  ['empresas/sancoes.json.gz','Sanções públicas (CEIS, CNEP, lista suja) dos titulares com CNPJ.','JSON.gz']]],
 ['Mapas, geologia e água','Semanalmente ou mensalmente',[
  ['dados/brasil.pmtiles','Todas as poligonais do Brasil em blocos vetoriais (PMTiles, camada "p" com processo e fase). Abre no QGIS 3.32 ou mais novo: Camada › Adicionar camada › Vector Tile, com a URL deste arquivo.','PMTiles'],
  ['favorabilidade/{UF}.json.gz','Favorabilidade geológica: lavras por unidade geológica do SGB e razão sobre a média do estado.','JSON.gz'],
  ['agua/{UF}.json.gz','Outorgas de uso de água vigentes (ANA e estados, via SNIRH), em pontos. Pessoa física sem nome.','JSON.gz'],
  ['ambiental/garimpo-sem-titulo.json.gz','Alertas DETER de mineração que não tocam nenhum processo ativo.','JSON.gz'],
  ['indicadores/dependencia-cfem.json.gz','Peso da CFEM na receita corrente de cada município (SICONFI).','JSON.gz']]],
 ['Alertas','Diariamente',[
  ['rss/feeds.json','Lista de feeds RSS (Brasil, por estado e por commodity).','JSON'],
  ['rss/brasil.xml','Feed RSS com as novidades do Brasil.','RSS']]]];
function html(){
 const ufs=Object.entries(manifest?.ufs||{}).sort((a,b)=>a[1].nome.localeCompare(b[1].nome));
 return '<section class="abertos" id="dadosAbertos"><span class="eyebrow">Para desenvolvedores e analistas</span><h2 class="title">Dados abertos e API</h2>'+
  '<p>Todo o conteúdo do IntegraGeo fica em arquivos estáticos abertos, com endereço fixo, liberados para qualquer site ou sistema (CORS aberto). Não precisa de chave nem cadastro. Use à vontade citando as fontes oficiais (ANM, INPE, IBAMA, SGB, IBGE, MDIC, Banco Mundial) e o IntegraGeo.</p>'+
  '<p class="mut small">Endereço base: <code>'+E(BASE)+'</code> · espelho: <code>https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/</code></p>'+
  GRUPOS.map(([t,freq,arqs])=>'<h3 class="hsec">'+E(t)+' <span class="tag">'+E(freq)+'</span></h3><div class="tablewrap"><table class="reltab"><tr><th>Arquivo</th><th>Conteúdo</th><th>Formato</th></tr>'+arqs.map(([p,d,f])=>'<tr><td><code>'+(p.includes('{')?E(p):'<a href="'+E(BASE+p)+'" target="_blank" rel="noopener">'+E(p)+'</a>')+'</code></td><td>'+E(d)+'</td><td>'+E(f)+'</td></tr>').join('')+'</table></div>').join('')+
  '<h3 class="hsec">Download em lote por estado</h3><p class="mut small">Poligonais completas de cada estado (GeoJSON compactado). Para um filtro específico, use <b>Exportar GIS</b> no mapa (shapefile, KML ou GeoJSON).</p><div class="ufdl">'+ufs.map(([u,o])=>'<a href="'+E(BASE+'dados/'+o.arquivo)+'" download><b>'+E(u)+'</b><span>'+nf(o.total)+' proc.</span><small>'+mb(o.bytes||0)+'</small></a>').join('')+'</div>'+
  '<h3 class="hsec">Exemplos</h3><pre class="code"><code>'+E(`// JavaScript (navegador)
const r = await fetch('${BASE}dados/GO.json.gz');
const geo = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
console.log(geo.features.length, 'processos em Goiás');`)+'</code></pre><pre class="code"><code>'+E(`# Python
import gzip, json, requests
dados = json.loads(gzip.decompress(requests.get('${BASE}dados/MG.json.gz').content))
print(len(dados['features']), 'processos em Minas Gerais')`)+'</code></pre><pre class="code"><code>'+E(`# QGIS: Camada > Adicionar camada vetorial > Protocolo HTTP(S)
/vsigzip//vsicurl/${BASE}dados/PA.json.gz`)+'</code></pre>'+
  '<p class="mut small">Os arquivos mudam de conteúdo, não de endereço. O <code>manifest.json</code> de cada pasta diz quando cada fonte foi atualizada. Processo minerário não é mina em operação; confirme sempre no Cadastro Mineiro da ANM.</p></section>'}
function injetar(){const root=$('aboutContent');if(!root||!manifest)return;let s=$('dadosAbertos');if(s)s.remove();root.insertAdjacentHTML('beforeend',html())}
new MutationObserver(()=>{if($('aboutContent')&&!$('dadosAbertos')&&$('aboutContent').childElementCount)injetar()}).observe($('aboutContent'),{childList:true});
window.IntegraAbertos={injetar};
})();
