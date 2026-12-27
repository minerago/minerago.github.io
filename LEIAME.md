# Minera GO

Explorador de processos minerários de Goiás: busca por número, titular, município, fase, substância, uso e ano; mapa com os polígonos; ficha de cada processo; novidades do dia; processos salvos; exportar KML.

A base se atualiza **sozinha todo dia** com os dados abertos do SIGMINE (ANM), por um robô gratuito do GitHub.

## O que tem na pasta

| Arquivo | Para que serve |
|---|---|
| `index.html` | O site inteiro (funciona no celular e no computador) |
| `data/processos.json` | A base de processos (vem com **dados de exemplo**; o robô troca pela base real na primeira execução) |
| `data/municipios.json` | Limites dos 246 municípios de Goiás (IBGE) |
| `data/mudancas.json` | Histórico do que mudou (últimos 90 dias) |
| `data/remineralizadores.json` | 13 remineralizadores com registro ativo no MAPA/SIPEAGRO |
| `data/rodovias.json` | Malha rodoviária estadual (SRE/GOINFRA, out/2026), simplificada |
| `data/regioes.json` | 10 regiões de planejamento (IMB) |
| `data/minas.json` | 376 minas declaradas no RAL 2025 (camada Mina da ANM) |
| `data/geo_goias2008.json` | Litologia do Mapa Geológico de Goiás 2008 (SGB/CPRM, 1:500.000), cores oficiais |
| `data/solos.json`, `aquiferos.json`, `geomorfologia.json`, `biomas.json`, `ucs.json`, `prioritarias.json`, `urbanas.json`, `ferrovias.json`, `estruturas.json`, `cavernas.json`, `sitios.json` | Camadas ambientais e de território (ver aba Sobre os dados) |
| `data/drenagem_principal.json`, `data/drenagem/`, `data/nascentes/` | Drenagem IBGE 1:100.000 e nascentes FBDS, em blocos de 1 grau carregados com o zoom |
| `scripts/camadas_ambiente.py` | Converte essas camadas (`--pasta` com os shapes extraídos) |
| `scripts/restricoes.py` | Cruza os processos com as camadas de restrição e grava `data/restricoes.json` (roda sozinho no fim do `atualizar.py`) |
| `scripts/camadas_infra.py` | Converte bloqueios e reservas garimpeiras (ANM), assentamentos (INCRA), massas d'água e regiões hidrográficas (ANA), linhas de transmissão e subestações (EPE) |
| `data/geo_oeste.json` | Litologia do Projeto Oeste de Goiás (SGB/CPRM, 1:250.000), cores oficiais |
| `scripts/camadas.py` | Converte os shapes dessas três camadas para o site |
| `scripts/atualizar.py` | Baixa o SIGMINE de GO, converte e compara com o dia anterior |
| `.github/workflows/atualizar.yml` | Agenda o robô para rodar todo dia às 06:17 |

## Colocar no ar (grátis), passo a passo

1. Crie uma conta em github.com e um repositório novo chamado `minera-go` (público).
2. Clique em **Add file → Upload files** e envie todo o conteúdo desta pasta (inclusive a pasta `.github`; se o navegador esconder, use o GitHub Desktop).
3. Em **Settings → Actions → General → Workflow permissions**, marque **Read and write permissions** e salve.
4. Em **Actions → Atualizar base SIGMINE → Run workflow**, rode a primeira vez. Em poucos minutos a base de exemplo é trocada pela real.
5. Em **Settings → Pages**, em *Source* escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`. O site fica em `https://SEU-USUARIO.github.io/minera-go/`.

Pronto: todo dia o robô baixa o SIGMINE, e se algo mudou ele salva e o site já mostra a versão nova.

## Endereço próprio (ex.: minerago.com.br)

1. Registre o domínio em registro.br (veja se `minerago.com.br` está livre).
2. No GitHub, em **Settings → Pages → Custom domain**, escreva `minerago.com.br` e salve.
3. No registro.br, em DNS, crie os registros que o GitHub mostrar (4 registros `A` para o domínio e um `CNAME` `www` apontando para `SEU-USUARIO.github.io`).
4. Depois de propagar, marque **Enforce HTTPS**.

Alternativas iguais de fáceis: Netlify ou Cloudflare Pages (conecte o repositório; o robô do GitHub continua atualizando os dados).

## Rodar no seu computador

```
pip install shapely pyshp requests
python scripts/atualizar.py           # baixa da ANM
python -m http.server 8000            # abra http://localhost:8000
```

Se a ANM mudar o endereço do arquivo, defina a variável `SIGMINE_URL` (no GitHub: Settings → Secrets and variables → Actions → Variables) com o link novo do `GO.zip`.

## Observações

- O SIGMINE traz o último evento de cada processo, não o histórico completo. O Minera GO monta o próprio histórico comparando um dia com o outro, por isso a aba Novidades começa a encher a partir do segundo dia.
- Polígonos são simplificados (~20 m) só para o mapa ficar leve. Para uso técnico ou jurídico, confirme sempre na ANM.
- Não é um serviço oficial da ANM.

## Atualizar as camadas extras

Quando sair uma versão nova dos shapes (remineralizadores, rodovias, regiões ou minas), extraia cada .zip numa pasta e rode:

```
python scripts/camadas.py --remin pasta_remineralizadores --rodo pasta_rodovias --regioes pasta_regioes --minas pasta_minas --geo2008 pasta_sig_goias --geooeste pasta_sig_oeste
```

Pode passar só a camada que mudou. Cores oficiais usadas: fases = legenda do SIGMINE (ANM); minas = camada Mina da ANM; geologia = arquivos de estilo (.qml) do SGB/CPRM; rodovias = arquivo SRE da GOINFRA; regiões = mapa oficial do IMB.

## Acessibilidade

O site segue o eMAG e o WCAG 2.1 AA: barra com atalhos Alt+1 (conteúdo), Alt+2 (menu), Alt+3 (busca) e Alt+4 (mapa), alto contraste, aumento de texto, VLibras (só fora de iframes de terceiros) e página "Acessibilidade". Para conferir depois de mudanças, rode o axe-core (por exemplo, a extensão axe DevTools) na página inicial e na ficha de um processo.

## Contador de visitas (GoatCounter)

O site conta visitas sem cookies e sem guardar IP (LGPD). Para ligar: crie uma conta gratuita em https://www.goatcounter.com com o código desejado (por exemplo `minerago`) e preencha `const CONTADOR='minerago';` no `index.html`. Os números ficam em https://minerago.goatcounter.com.

## Funções da consulta

- **Baixar planilha (Excel)**: baixa os processos filtrados, com restrições, numa planilha .xlsx (biblioteca SheetJS, carregada só quando o botão é usado).
- **Copiar link desta consulta**: os filtros ficam no endereço (`?sub=FOSFATO&reg=Sudoeste+Goiano`, `raio=lat,lon,km`, `area=lat,lon;lat,lon;...`).
- **Buscar por área**: raio a partir de um ponto, área desenhada no mapa ou arquivo enviado pela pessoa (KML, KMZ, GeoJSON ou shapefile .zip, como o do CAR). O arquivo é lido só no navegador e não vai para servidor nenhum; shapefiles são reprojetados pelo .prj (biblioteca shpjs) e o KMZ é aberto com JSZip, ambas carregadas só quando usadas. A área do arquivo não entra no link copiado.
- **Imprimir / salvar PDF**: na ficha do processo.
- **Títulos de lavra sem CFEM** (Painel, perfis e filtro `?scf=1`): concessões, PLGs e licenciamentos sem recolhimento de CFEM com o próprio número nos 3 últimos anos completos. Ficam de fora os títulos que fazem parte de um grupamento mineiro da ANM (`data/grupamentos.json`), os cujo titular recolhe com outro processo no mesmo município e os que fazem parte de mina declarada (RAL) que recolhe. Registro de extração não entra.
- **Sobreposição com a área de busca**: para raio, área desenhada ou arquivo, a lista mostra quanto de cada processo cai dentro da área (% e hectares), calculado no navegador com a biblioteca polygon-clipping; vai também para a planilha.
- **Medir distância e área**: botão “Medir” no canto do mapa; clique nos pontos e aparecem a distância, a área (ha e km²) e o perímetro. Esc fecha.
- **Camadas do SGB/P3M**: barragens de mineração (ANM/SIGBM), ocorrências minerais e distritos auríferos (SGB). O resumo do processo cita barragens dentro da área e o grupamento mineiro, quando houver.

## Robô: o que roda todo dia (scripts/atualizar.py)

1. Baixa o SIGMINE de Goiás e atualiza `data/processos.json` e `data/mudancas.json`.
2. `scripts/restricoes.py`: cruza os processos com as camadas de restrição (`data/restricoes.json`).
3. `scripts/resumos.py`: alertas RSS (`data/feeds/`) e histórico diário (`data/historico.json`).
4. `scripts/cfem.py`: arrecadação de CFEM em Goiás, dos dados abertos da ANM (`data/cfem.json`).
5. `scripts/licencas.py`: licenças ambientais de mineração emitidas pela SEMAD (Sistema Ipê), do Portal Dados Abertos Goiás (`data/licencas.json`). A planilha da SEMAD é mensal e não traz o número do processo da ANM: a ligação com o processo só é feita quando o empreendedor citou o número no nome do empreendimento.
6. `scripts/sgb.py`: camadas do GeoServer do Serviço Geológico do Brasil, as mesmas do P3M (`opendata.sgb.gov.br/geoserver/p3m`): barragens de mineração de Goiás (`data/barragens.json`), grupamentos mineiros das minas ativas (`data/grupamentos.json`), ocorrências minerais (`data/ocorrencias.json`) e distritos auríferos (`data/distritos_au.json`). Se o SGB estiver fora do ar, os arquivos anteriores são mantidos.

Se uma etapa falhar, as outras continuam. O resultado de cada etapa fica em `data/status.json`.

### Aviso quando o robô falha (scripts/alerta.py)

No fim de cada execução, `scripts/alerta.py` confere se algo deu errado: o download do SIGMINE, o salvamento no repositório, alguma etapa acima, ou o arquivo da ANM parado há mais de 10 dias. Se houver problema:

- abre uma issue **"Robô com problema"** no repositório (ou comenta na que já estiver aberta), com o motivo e o link da execução;
- marca a execução como falha (X vermelho em Actions).

O GitHub manda e-mail das duas coisas para quem acompanha o repositório. Quando o robô volta a rodar sem erro, a issue fecha sozinha.

Para garantir o e-mail: no GitHub, clique em **Watch → All Activity** no repositório e confira em *Settings → Notifications* (do seu usuário) que "Actions" e "Watching" estão com e-mail ligado.

No site, se a base ficar mais de 2 dias sem atualizar, aparece uma faixa amarela acima da linha "SIGMINE / ANM" avisando o visitante.

## Idiomas

O site tem português, inglês e espanhol (botões PT | EN | ES no topo, ou `?lang=en` / `?lang=es` no link). As traduções ficam em `i18n/en.json` e `i18n/es.json`; os textos longos (Sobre, Termos, Acessibilidade) estão no próprio `index.html`, em blocos `.en` e `.es`.

## Fale conosco

As mensagens dos botões "Fale conosco" e "Reportar erro" vão para o e-mail em `const CONTATO_EMAIL` no `index.html`.

## Conferência de fase e área (metodologia 2)

- Cada número de processo continua aparecendo uma única vez. Quando os registros espaciais contêm uma única fase conhecida além de disponibilidade (incluindo apto para disponibilidade), a poligonal dessa fase e suas áreas declaradas formam o registro principal. A disponibilidade associada fica separada na ficha, em contorno tracejado, **não** integra a área principal, os cruzamentos, as estatísticas nem o KML.
- Fases incompatíveis sem uma fase única conhecida não são tratadas como uma fase administrativa: o registro fica marcado para conferir na ANM. Áreas não determináveis, sobreposições positivas (além da tolerância numérica) e duplicatas com áreas conflitantes ficam sem valor, não zero. Duplicatas geométricas exatas com o mesmo valor são contadas uma vez.
- Fase, área e eventos do SIGMINE são informações espaciais da base diária, não confirmação jurídica ou atualização em tempo real do Cadastro Mineiro. Conferências manuais ficam em `data/conferencias_cadastro.json` com data própria e não sobrescrevem automaticamente a informação do SIGMINE.
- `data/auditoria_processos.json`, gerado pelo robô, traz a quantidade de registros com fases mistas, disponibilidades separadas, áreas indeterminadas e os atributos originais dos registros com múltiplas partes ou alertas. A reclassificação decorrente da migração não é notificada como ato novo da ANM.
- Testes de regressão: `python -m unittest discover -s tests -v`. Para uma conferência da base em uma cópia/branch de teste sem rodar as etapas complementares: `python scripts/atualizar.py --somente-processos` (ou `--zip GO.zip`). Os testes usam geometrias sintéticas e a diferença de 677,81 ha é um cenário ilustrativo, não confirmação de área de uma poligonal real.

## Proteção da atualização automática

- Antes de publicar, o robô valida ZIP/CRC, componentes SHP/SHX/DBF, quantidade de formas e atributos, campos essenciais, data de origem, identificadores de processos e envelope geográfico de Goiás. Se um endereço fornecer dados inválidos, tenta o endereço alternativo.
- Compara a nova base com a última base válida: bloqueia redução superior a **5%** ou aumento superior a **20%** na quantidade de registros ou processos únicos, desaparecimento superior a **5%** dos números anteriores, regressão da data e perdas expressivas de atributos (mais de 100 novos valores ausentes e mais de 2 pontos percentuais). Isso é um filtro conservador de anomalias, não uma prova de completude; mudanças oficiais excepcionais exigem conferência antes de alterar os limites no código.
- Uma rejeição no SIGMINE interrompe a publicação e preserva a base, o histórico e as camadas anteriores. A issue do robô registra o motivo. Os arquivos JSON são serializados e validados antes da substituição; o GitHub só publica após execução bem-sucedida do processamento principal.
- Etapas complementares têm recuperação independente: em caso de erro ou de perda anormal de cobertura, restauram suas saídas anteriores, registram a falha e não impedem a atualização segura do SIGMINE. CFEM, SEMAD e SGB têm checagens de cobertura e mudanças anormais; cruzamentos ambientais usam a assinatura SHA-256 da versão exata de processos. Se o cruzamento não corresponder, a ficha não apresenta ausência de restrição como resultado confirmado.
- A faixa de aviso do site também informa quando a fonte da ANM permanece desatualizada mesmo com o robô executando. O agendamento não mudou (06:17 de Brasília).
- Testes automáticos antes da publicação: `python -m unittest discover -s tests -v` e `node tests/test_indicadores.js`. Não há liberação automática de uma base rejeitada; a revisão do arquivo oficial precede qualquer ajuste das barreiras.

### Ferramentas de consulta (etapa 3)
- Datas das fontes: referência do arquivo, período disponível e última execução registrada; não equivale à última tentativa do robô.
- Salvos: comparação local com a última conferência (fase, titular, evento, área e disponibilidade); alertas exibidos ao abrir o painel, sem envio de mensagens. Exportação/importação JSON para migração de navegador ou domínio.
- Comparar: até três números de processo, com dados SIGMINE, CFEM, SEMAD por número e cruzamentos quando disponíveis.
- GIS: exporta a seleção filtrada completa ou uma ficha em GeoJSON e Shapefile ZIP (SIRGAS 2000, EPSG:4674; poligonais simplificadas). Disponibilidade associada em atributo separado; áreas indeterminadas permanecem nulas. Para demarcação, solicitar dados oficiais.
- Histórico: mudanças da base MineraGO e atalho para consulta oficial, sujeita à verificação da ANM.
- Carregamento: rodovias sob demanda; legenda inicialmente recolhida e expansível no celular.

## IntegraGeo Brasil (pasta `brasil/`)

- **Trocar as cores:** abra `brasil/interface.css` e altere só o primeiro bloco (`:root`). `--brand-*` são os verdes da marca (paleta "Pedra e floresta"), `--accent` é o cobre (#e0975a) dos destaques sobre fundo escuro e `--accent-600` o cobre para texto sobre branco; o fundo é pedra clara (#f5f2ec) e `--teal` o azul Carolina. O resto do site usa essas variáveis.
- **Logo:** está desenhada em SVG direto no `brasil/index.html` (cabeçalho) e repetida como favicon na tag `<link rel="icon">`.
- **Legenda:** cada camada ligada ganha uma seção recolhível. Fases são clicáveis (filtram mapa e lista); nas camadas temáticas, a aba *Unidades* lista UCs, terras indígenas, rios, rodovias etc. do estado e, ao clicar, destaca, aproxima e mostra a ficha; em Geologia/Pedologia, clicar numa unidade filtra o mapa, aproxima e mostra a descrição oficial.
- **Camadas novas:** acrescente uma linha em `configs` no `brasil/dados-extra.js` (`[chave, título, serviço, id da camada, cor, é restrição?, campo do nome, fonte]`).
- Depois de editar CSS/JS, aumente o número `?v=` no `brasil/index.html` para o navegador não usar a versão antiga em cache.

### IntegraGeo Brasil · Empresas, alertas e RSS (Etapa 2)
- `scripts/empresas_brasil.py` gera `brasil/dados/empresas.json.gz` (índice dos titulares) e `brasil/dados/empresas/NN.json.gz` (64 fatias com o perfil de cada titular). Tela: `brasil/empresas.js`.
- `scripts/rss_brasil.py` gera os feeds em `brasil/rss/` (Brasil, um por UF e um por commodity) a partir das novidades. Tela de alertas: `brasil/alertas.js` (o que a pessoa acompanha fica só no navegador).
- Os dois rodam todo dia no robô `atualizar-brasil.yml`, depois de `commodities_brasil.py`.

### IntegraGeo Brasil · Ambiente (Etapa 3)
- `scripts/ambiental_brasil.py` (robô `atualizar-ambiental.yml`, segundas 07:17) gera `brasil/ambiental/resumo.json` e `sobreposicoes.json.gz`:
  - processos minerários × UC, TI, quilombolas e assentamentos (camadas oficiais via ANM/SIGMINE), por UF e Brasil;
  - alertas DETER (INPE) por UF e ano, com a classe MINERAÇÃO cruzada com processos e áreas protegidas;
  - focos de queimadas do satélite de referência (INPE) por UF, ano, bioma e município.
- Tela: `brasil/ambiente.js` (aba Ambiente, camadas do INPE no mapa e "Checagem ambiental" na ficha). Se uma fonte falhar, o robô mantém o bloco anterior e registra o status.

### IntegraGeo Brasil · Licenças e embargos (Etapa 4)
- `scripts/licencas_brasil.py` (no robô `atualizar-ambiental.yml`) gera `brasil/ambiental/licencas.json.gz`:
  - MG: licenças do SLA da Semad (IDE-Sisema, listagem A, atividades minerárias), ligadas aos processos da ANM pelo ponto da licença;
  - GO: licenças de mineração já tratadas em `data/licencas.json`, ligadas pelo número do processo citado;
  - Brasil: embargos do IBAMA (lista pública, espelho no geoportal da Sedam-RO), com os ligados à mineração cruzados com os processos.
- CPF/CNPJ que venham colados em nomes ou descrições são removidos antes de publicar.
- Para integrar outro estado, acrescente uma função `lic_<uf>()` que devolva o mesmo formato de registro.

## Etapa 5 · Relatório da seleção

Botão **📄 Relatório da seleção** (na barra de ações e no aviso de área desenhada/enviada) gera, para os processos filtrados no mapa,
um relatório de diligência territorial: resumo (processos, titulares, títulos de lavra, área), fases, substâncias, titulares e municípios,
áreas protegidas tocadas por cada processo (UC, TI, quilombola, assentamento), alertas DETER de mineração, embargos do IBAMA,
licenças estaduais (MG/GO) e, quando há área, a consulta ao vivo das áreas protegidas oficiais que tocam a própria área.
Sai em tela, em PDF (com mapa) e em planilha CSV com uma linha por processo. Código: `brasil/relatorio.js`.

## Lista completa de melhorias (dezembro/2026)

- **Geociência** (`brasil/geociencia.js`): perfil geológico do ponto (geologia 1:1M, 1:250 mil e mapa estadual do SGB, províncias, bacias, solos, geodiversidade, aerolevantamentos, ocorrências, sondagens, geocronologia, geoquímica, minas e barragens num raio de 10 km), vizinhança na ficha do processo, cortina para comparar o mapa com satélite/relevo/ruas, e novas camadas do SGB (geologia 1:250 mil, mapas estaduais, estruturas, geoquímica, cartas de anomalia, gamaespectrometria, magnetometria e gravimetria). Consultas ao SGB usam JSONP.
- **Território**: áreas livres de processos (grade na área desenhada ou na vista, com GeoJSON), relatório de área com geologia, infraestrutura em 20 km e CAR, e triagem por processo de área urbana e distância a cavernas e sítios arqueológicos (robô ambiental: chaves `urb` e `dist` em `sobreposicoes.json.gz`).
- **Mercado** (`brasil/mercado.js`): preços internacionais mensais do Banco Mundial (`economia/precos.json`, robô de economia), minerais críticos, CFEM por município com mapa e estimativa da parcela municipal (60%), e produção × exportação e preço no perfil de cada commodity.
- **Plataforma**: página "Dados abertos e API" em Sobre os dados (`brasil/abertos.js`), downloads por estado, KML/GeoJSON e CFEM no perfil de empresa, e passo a passo para receber os alertas por e-mail via RSS.

## Melhorias de 19/12/2026 (v31)
- Perfis: mapa de calor por município (minerais críticos e cada commodity), comparação lado a lado (commodities ou municípios) e histórico mês a mês (CFEM mensal, processos ativos por mês, processos por ano).
- Empresas: histórico mês a mês (CFEM mensal e processos ativos).
- Áreas livres: separa livre de fato, com restrição (UC de uso sustentável, quilombola, reserva garimpeira, área militar) e bloqueada (terra indígena, UC integral, bloqueio ANM).
- Geologia do estado sempre disponível: cópia semanal do mapa do SGB (robô `copia-sgb.yml`, pasta `brasil/geologia/`); usada também no perfil do ponto quando o SGB cai.
- Alertas por e-mail direto do site: o pedido vira uma issue no GitHub e o robô `alertas-email.yml` comenta as mudanças do dia (o GitHub manda o e-mail).
- Página própria de cada processo (`brasil/processo.html?n=...`) e mapa do site para o Google (`brasil/sitemap.xml`, `robots.txt`).
- Robôs novos: CFEM mensal por município e por processo; histórico mensal (`brasil/historico/`).
- Traduções das telas novas para inglês e espanhol.

## v36 — Etapa 2 (satélite) e extras
- Busca de processo mostra só ele no mapa (com botão "Ver todos").
- Dossiê (processo.html): imagens Sentinel-2 antes/depois (EOX 2018–2025 e Esri atual), índices de solo exposto dentro e em volta (robô satelite_brasil.py, Goiás primeiro), previsão de desfecho por idade e titularidade/CNPJ.
- Nota de risco usa os índices de satélite; correções de falsos positivos.
- Empresas: busca por CNPJ, cartão da Receita (robô cnpj_brasil.py) e grafo de transferências.
- Perfis de GO: seção AMIC/GO. Ficha: barragem mais próxima.
- Novas páginas: carteira.html (modo consultoria) e demo.html (dossiê demonstrativo).

## v37 — Relatório em PDF e imagens próprias do Copernicus
- `dossie.html?n=...` (um ou até 25 processos): relatório de diligência para salvar em PDF, com análise automática por regras, identificação, situação na ANM, localização, restrições, imagens antes e depois, nota por dimensão, pendências e fontes com links. Código de conferência por relatório.
- Botões: "Relatório em PDF" na página do processo, "Relatório completo em PDF" na carteira e "Relatório completo de cada processo" no relatório da seleção.
- `copernicus.js`: busca a melhor cena Sentinel-2 L2A da estação seca no catálogo do Planetary Computer e gera recortes e ladrilhos próprios (dados Copernicus, uso comercial permitido com atribuição). Substitui o mosaico EOX (não comercial) na página do processo; EOX fica só como reserva e na cortina do mapa, marcado como não comercial.
- Robô de satélite roda para os 27 estados (matriz, 6 em paralelo) e pula quadrículas sem processos.

## v38 — Camadas só no estado escolhido
- Com um estado aberto, as camadas de imagem só pedem ladrilhos dentro da UF (bem mais rápido) e a máscara fora do estado fica mais forte.
- Camadas de pontos (barragens, RAL, minerais críticos, pesquisa) são consultadas pela caixa da UF e filtradas pelo limite estadual, em vez de baixar o Brasil inteiro.
- Minas declaradas (RAL): conta minas (empreendimentos), não polígonos de cava; um marcador por mina; texto explica que uma mina com várias substâncias conta em cada uma. Usinas e pilhas idem.
- Atributos das camadas não mostram mais CPF/CNPJ no texto.
- `teste-camadas.html?uf=GO`: diagnóstico de todas as camadas (metadados, feições na UF, imagem).
- Enquadramento do estado desconta a barra de ferramentas da direita.

## v39 — RAL: minas com produção
- Camada Minas declaradas (RAL) abre mostrando só as minas com produção declarada no ano-base 2025 (Goiás: 371 de 895); caixa na legenda mostra todas.

## v40 — Mapas por UF
- Mapas do Brasil por UF (indicadores, perfis, ambiente etc.) mostram a sigla dentro de cada estado e têm uma lista "Estado" ordenada do maior para o menor valor, que filtra igual ao clique no mapa.

## v41 — Comparar com listas
- Em Perfis > Comparar lado a lado, os campos Primeiro e Segundo viraram listas de seleção (commodities em ordem alfabética com o número de processos, ou municípios).

## IntegraGeo Brasil v42 — auditoria dos números (19/12/2026)
- CFEM do ano corrente: compara só os meses já publicados pela ANM com os mesmos meses do ano anterior (antes comparava ano parcial com ano cheio).
- "Processos que tocam área protegida": separa TI/quilombo/UC de proteção integral de APA/uso sustentável/assentamento e ignora sobreposições abaixo de 1% da área.
- Página de auditoria (brasil/auditoria.html, noindex) confere a base com o SIGMINE da ANM.

## IntegraGeo Brasil v43 — Prazos (fase 1 do roteiro) (20/12/2026)
- Robô diário `scripts/prazos_brasil.py` lê os microdados do Cadastro Mineiro (SCM/ANM) e gera `brasil/prazos/`.
- Nova aba **Prazos**: alvarás de pesquisa que vencem, exigências com prazo correndo e prazo para requerer lavra (próximos 90 dias), e sinais de que a área pode ir para disponibilidade/leilão.
- Ficha do processo: prazos, histórico de titulares (pessoa física sem nome) e últimos eventos com marca de publicação no DOU.
- v45: robô `scripts/leiloes_brasil.py` (SOPLE/ANM) e aba **Leilões da ANM** dentro de Prazos: rodadas, áreas, lances vencedores (pessoa física sem nome) e estoque de áreas aptas para disponibilidade; leilões também na ficha do processo.
- v47: aba **Pesquisa mineral** em Indicadores (investimento declarado em pesquisa, DIPEM/ANM, e relatórios finais aprovados); cartão **Municípios que mais dependem da CFEM** (cota-parte da CFEM ÷ receita corrente, SICONFI/Tesouro); dívida ativa da empresa na ANM na ficha do processo (só CNPJ). Robôs `pesquisa_brasil.py` e `dependencia_cfem.py`.
- v50: sanções públicas da empresa titular na ficha (CEIS e CNEP da CGU, lista suja do MTE), robô semanal `sancoes_brasil.py`.
- v51: mapa nacional com os polígonos de todos os processos sem escolher estado (PMTiles semanal, robô `pmtiles_brasil.py`).
- v51: página `status.html` com a situação de cada robô (consulta a API pública do GitHub), ligada em Sobre os dados.
- v51: `guia.html` com regimes, passo a passo, fases, obrigações anuais, CFEM, calculadora de prazos e glossário.
- v51: boletim mensal (`boletim.html`, dados em `prazos/boletim.json.gz` gerados pelo robô de prazos): novos processos, alvarás, portarias, relatórios aprovados, substâncias, estados e requerentes, com impressão e CSV.
- v52: página `barragens.html` (SIGBM ao vivo: nível de emergência, motivo, mancha de inundação no mapa) e lista de alertas DETER de mineração fora de processos (`ambiental/garimpo-sem-titulo.json.gz`) na aba Desmatamento.
- v53: Ambiente › Mudanças no satélite: ranking por estado de processos com solo exposto novo dentro e em volta (anel de 500 m), a partir dos índices Sentinel-2.
- v54: calculadora de viabilidade (`viabilidade.html`): preços do Banco Mundial, câmbio PTAX, CFEM por substância, frete, VPL, TIR e retorno; botão na ficha do processo.
- v55: ficha › Comparar com os vizinhos (mesma substância em 20 km, fases) e tempo de tramitação na ANM comparado à mediana (`prazos/tempos.json.gz`).
- v56: busca em linguagem comum (`busca.html`): estado, município, substância, fase, área, ano, titular, áreas protegidas e distância de ferrovia, porto ou rodovia.
- v57: busca confere distância de infraestrutura no serviço da ANM (a ANM não publica o traçado); ficha › Logística com faixa de distância até ferrovia, porto, rodovia federal e linha de transmissão.
- v58: ficha › Água: outorgas de uso de recursos hídricos (ANA e estados, SNIRH) num raio de 5 km.
- v59: ficha › Geologia de detalhe (ocorrências, furos, geoquímica, geocronologia e aerolevantamentos do SGB dentro da área, com download GeoJSON recortado) e Água (outorgas ANA/estados, robô mensal `agua_brasil.py`).
- v60: mapa de favorabilidade geológica (`favorabilidade.html`, robô semanal `favorabilidade_brasil.py`) e seção na ficha.
- v60: app de campo (`campo.html`, PWA): GPS mostra em qual processo você está, funciona sem internet com os estados baixados, marca pontos com anotação e foto e exporta GeoJSON/CSV.
- v61: Dados abertos documenta os novos arquivos (prazos, boletim, leilões, sanções, PMTiles para QGIS, favorabilidade, água, garimpo sem título).
- v62: revisão para celular (páginas não estouram a largura, tabelas largas roláveis); geologia de BA, DF e PB pelo mapa nacional 1:1.000.000 do SGB recortado no limite do IBGE, favorabilidade agora nos 27 estados; câmbio PTAX guardado pelo robô (`economia/cambio.json`) para a calculadora de viabilidade.
- v63: data da base explicada no topo ("conferida em", com dica de que a ANM publica em dias úteis); botões de acessibilidade visíveis no celular; descrição e ícone em todas as páginas; calculadora sem estouro no celular.
- v64–v65: cabeçalho com a marca, menu e rodapé em todas as páginas avulsas; topo do celular reorganizado; corrigido erro que às vezes impedia a página inicial de abrir (CFEM nacional ainda não carregada); carregamento do mapa nacional sem aviso no console.
- v66–v68: página inicial com as ferramentas agrupadas em Encontrar, Analisar e Acompanhar (inclui dossiê, carteira, busca, barragens, viabilidade, favorabilidade, boletim, guia e app de campo); Dossiê no menu das páginas avulsas; CFEM do cartão inicial espera o dado carregar.

- v69–v71: termos de uso e privacidade (LGPD); robô diário de conferência dos números (`conferencia.yml`, resultado em `brasil/conferencia.json` e na página de status); vigia dos robôs (`vigia.yml`) que abre uma issue atribuída ao responsável, e o GitHub manda e-mail, quando um robô falha duas vezes seguidas, fica dias sem rodar ou a conferência diverge; páginas por município (`municipio.html?m=`) e por substância (`substancia.html?c=`), no sitemap; "O que mudou no SIGMINE" na ficha (registro diário em `brasil/historico/mudancas/`); inglês e espanhol nas páginas avulsas (`i18n-paginas.js`); imagem de prévia (`og.jpg`) e metatags; mapa nacional só baixa quando o mapa está na tela; link para pular ao conteúdo e foco visível.

## Checklist para lançar o IntegraGeo Brasil (quando decidir publicar)
1. Domínio: comprar o domínio, criar o arquivo `CNAME` e apontar o DNS para o GitHub Pages (Settings › Pages › Custom domain).
2. Buscadores: `python scripts/publicar_brasil.py --lancar` (tira o noindex), ajustar as URLs do sitemap para o domínio e enviar `/brasil/sitemap.xml` no Google Search Console.
3. Revisar `termos.html` e `privacidade.html` (contato, órgão responsável) antes de divulgar.
4. Imagem de prévia: as metatags `og:` usam endereço absoluto; trocar `minerago.github.io` pelo domínio novo.
- v72–v74: dossiê com tela de entrada; atalho para o satélite no início; catálogo completo de camadas SGB/P3M e ANM (`catalogo.js`, `camadas/catalogo.json`, robô mensal `catalogo-camadas.yml`) com busca, transparência, legenda, identificação por clique e "Adicionar dados" (WMS, ArcGIS, GeoJSON, KML); ferramentas de coordenadas (GD, GMS, UTM), desenho com notas e exportação, impressão do mapa (`ferramentas-mapa.js`); nota de risco 1.1 com situação do CNPJ, sanções, dívida ativa e mudança de água no satélite; índice de água (Sentinel-2) no robô de satélite; mapa nacional refeito todo dia no ramo `mapa-nacional` (sem crescer o histórico).
- v76 (21/12/2026): "Sobre os dados" reorganizado em cartões; conversor de coordenadas (coordenadas.html, SIRGAS/WGS/SAD69/Córrego Alegre, lote, KML/GeoJSON); nota de risco 1.2 com multas, exigências, alvará e TAH; botão de satélite na ficha do mapa.
- v77 (21/12/2026): mineração detectada por IA (Amazon Mining Watch, redes neurais sobre Sentinel-2, CC BY 4.0) cruzada com os processos pelo robô ia-mineracao.yml (diário, só baixa quando a fonte muda); quadrados no satélite da ficha, duas camadas no catálogo (fora/dentro de processos), nota de risco 1.3.
- v79 (21/12/2026): detector próprio de mineração (scripts/ia_patch.py + ia-modelo.yml): quadrados de 480 m do Sentinel-2, rótulos MapBiomas (cópia COG na Source Cooperative) + Amazon Mining Watch; treino semanal somando cenas novas (amostras no ramo ia-treino), aplicação mensal por estado; resultado na ficha (satélite) e evolução em status.html#ia.
- v80 (21/12/2026): busca de processo na aba Mudanças no satélite; legendas com significado e unidades (geoquímica, gamaespectrometria ternária, magnetometria, gravimetria…); Desligar todas / Recolher grupos; ladrilhos de 512 px (4× menos pedidos); rodovias estaduais (DNIT/CIDE) por estado; nomes do catálogo traduzidos e sem 'SIG'; enquadrar camada do catálogo; botão Analisar com IA na ficha.
- v83 (21/12/2026): rodovias estaduais com cópia própria (scripts/copia_rodovias.py, semanal); legendas explicadas; desligar todas/recolher; catálogo traduzido e com enquadrar; busca no satélite; analisar com IA (Claude/ChatGPT/Gemini com pergunta pronta); detector próprio de mineração v2.1 (AUC 0,97 em cenas não vistas).
- v85 (21/12/2026): detector próprio v2.1 dava alarme falso em áreas agrícolas (GO: 13 mil de 16 mil processos). Fora da ficha até passar na checagem automática (área ≥90% ÷ mineração do MapBiomas por estado). Treino refeito com negativos difíceis (lavoura, pasto, urbano com solo exposto) e mais cenas agrícolas.
- v89–v91 (21/12/2026): MapBiomas uso e cobertura (COG aberto, 2019–2024 + filtros agro/pasto/nativa/mineração); selecionar por ponto/linha/polígono/círculo; tabela de atributos com expressão, gráficos e CSV; tema escuro; aviso de camada pesada; população e PIB per capita por município (IBGE); agrominerais (calcário, fosfato, potássio, remineralizadores); início com todas as abas.
- v92–v93 (21/12/2026): alerta de mineração nova vista por satélite (Amazon Mining Watch, compara cada atualização) na aba Alertas; cópia semanal dos pontos do SGB (ocorrências, furos, datações, fontes hidrominerais) com volta automática ao serviço oficial.
- v94–v97 (21/12/2026): antes e depois com Landsat desde 1985 (recorte único); radar Sentinel-1 no detector próprio (entra no próximo treino de domingo).
- v98 (21/12/2026): listas de barras se ajustam ao quadro (resumo das novidades não corta); grupos do catálogo com nomes padronizados; textos sem menção a robôs, página de situação em tom institucional.
- v99 (21/12/2026): índices de satélite com leitura automática (mudança igual à do entorno = lavoura/colheita, não mineração); nota de risco 1.4 só pontua queda de NDVI quando a área muda mais que o entorno.
- v101 (21/12/2026): remineralizadores do Brasil (MAPA/SIPEAGRO, 116 registros, 84 localizados por lavra ANM ou ponto conferido); aviso nos índices de satélite; favorabilidade ordenada por razão ajustada; agrominerais incluem empresas de fertilizantes.
- v102 (21/12/2026): página Remineralizadores no Brasil (mapa, gráficos por estado e rocha, lista, CSV, exigências da IN 5/2016); geologia de GO e RN sem vértices fora do lugar (mapa de favorabilidade não enquadrava o estado).
- v103 (21/12/2026): menu à esquerda + menu Ferramentas; culturas agrícolas separadas (MapBiomas 2024); conferência diária de coordenadas fora do Brasil.
- v104 (21/12/2026): produção agrícola por município (IBGE PAM: soja, milho, cana, café, algodão, valor das lavouras); mercado em volta de cada remineralizador (lavouras e pastagens a 50/100/200 km, MapBiomas 2024) com calculadora de frete; CONTINUAR.md.
- v105 (21/12/2026): rochas com potencial de remineralizador (mapa geológico SGB, por estado); unidade geológica de cada remineralizador na página e no CSV.
- v106 (21/12/2026): próximos passos por fase na ficha do processo (manual do minerador); entradas por perfil na página inicial; camada de coprodutos (pilhas por substância).
- v107 (21/12/2026): busca por coordenada (página inicial e ?ponto=lat,lon; link no conversor); logística e energia na ficha com gasoduto e hidrelétrica.
- v108 (21/12/2026): índices de satélite pela mediana de até 3 cenas por ano, nos mesmos meses; antes e depois em tela cheia e maior no celular.
- v109 (21/12/2026): mapa de calor da corrida mineral (pedidos de pesquisa recentes, segue os filtros); dossiê em PDF da empresa (25 processos mais avançados).
- v110 (21/12/2026): mineração antiga e o que existe hoje no lugar (MapBiomas, possíveis passivos); busca por coordenada centraliza no ponto.
- v111 (21/12/2026): risco geológico do SGB na página do município (setores, pessoas, tipo); link para laboratórios credenciados do MAPA.
- v112 (21/12/2026): MapBiomas desenhado só dentro do estado escolhido (mais leve); legendas das camadas do catálogo também no quadro Legenda do mapa; camadas por estado se refazem ao trocar de estado.
- v113 (21/12/2026): página de corretivos (calcário) do MAPA; área livre por unidade geológica na favorabilidade; ordenamento do território no município; aerolevantamentos do SGB com download na ficha; rota da mina ao uso final na página da substância.
- v116 (21/12/2026): mineração ano a ano na ficha (MapBiomas, quando a lavra começou e como cresceu, `scripts/lavra_anos.py`); detector marca possível lavra fora do limite (até 1 km) em vermelho.
- v117 (21/12/2026): detector próprio também procura mineração longe de qualquer processo (sem título, ≥90%); camada do detector IntegraGeo com dentro/fora do limite/sem título (aparece depois de aprovado).
- v118 (22/12/2026): mineração ano a ano desde 1985 e camada "Mineração antiga" com dados de 1985–2015 (área recuperada, cava alagada) em todos os estados.
- v119 (22/12/2026): nota de risco — texto do relatório final não aprovado corrigido e explicado.
- v120 (22/12/2026): resumo da nota de risco sem ponto duplo quando o nome do titular termina em ponto (LTDA.).
- v121 (22/12/2026): nota de risco 1.5 — sinais de perda do direito (relatório não aprovado, alvará vencido, prazo de lavra vencido) levam a nota a no mínimo 40 (elevado); aviso de alvará vencido nos próximos passos da ficha.
- v122 (22/12/2026): nota de risco — área em disponibilidade conta como perda do direito (nota mínima 40); espaços duplos nos textos; auditoria automática tests/auditar_risco.mjs.
- v123 (23/12/2026): gráficos de linha — o último rótulo de data não fica mais em cima do penúltimo.
- v124 (23/12/2026): aviso claro quando a ANM fecha um serviço ao público (RAL: minas, usinas, pilhas e coprodutos).
- v125 (23/12/2026): página de conferência mostra só "Sem dado hoje" quando uma fonte não responde.

- v128 (26/12/2026): versão nacional passa a chamar UnificaGeo — Tecnologia e Inteligência Geoespacial; cabeçalhos, metadados, relatórios e compartilhamento atualizados. Endereço, noindex, robôs, dados, compatibilidade dos alertas e Minera GO preservados.
