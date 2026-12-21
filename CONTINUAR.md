# Como continuar o projeto (para outro Claude ou outra pessoa)

Atualizado a cada versão publicada. Leia tudo antes de mexer.

## O que é
- Repositório `minerago/minerago.github.io` (GitHub Pages). Dono: Francisco (login `francisco-azeved0`), fala português, fuso America/Sao_Paulo.
- **Minera GO** = raiz do site (Goiás). **Não mexer.**
- **IntegraGeo Brasil** = `/brasil/`, https://minerago.github.io/brasil/ — é onde todo o trabalho acontece.
- **Não publicar ainda:** manter `noindex`, não enviar sitemap, pular domínio/hospedagem.
- O usuário deixa decidir design e próximos passos e quer que o trabalho siga sem pedir permissão a cada passo. Ele gosta de listas curtas para aprovar e de saber o que é certeza e o que não é.
- Privacidade: sem CPF, sem endereço, sem nome de pessoa física (mostrar "Pessoa física"); sem nome de titular de embargo do IBAMA.

## Como publicar uma versão
1. Mudar arquivos em `brasil/`.
2. Subir a versão em todos os HTML: `sed -i 's/?v=NN/?v=MM/g' brasil/*.html` (versão atual: ver o `?v=` em `brasil/index.html`).
3. Linha nova em `LEIAME.md`.
4. `git add -A && git commit -m "..." && git pull --rebase && git push`.
5. Esperar o `pages-build-deployment` (~1,5 min) e testar no navegador.
- Textos novos de interface: traduzir em `brasil/i18n-paginas.js` (lista `[pt, en, es]` no fim do arquivo).
- O site não fala em "robô" para o público: "atualizado automaticamente".

## Robôs (GitHub Actions, `.github/workflows/`)
- Diários: SIGMINE, prazos/Cadastro Mineiro, mapa nacional, Amazon Mining Watch (`ia-mineracao.yml`), conferência dos números (`conferencia_brasil.py`, inclui checagem de coordenadas fora do Brasil), vigia (avisa por e-mail se um robô falha 2 dias).
- Semanais: ambiente/licenças, sanções, mapas geológicos do SGB (`sgb_brasil.py`), pontos do SGB (`copia-sgb-pontos.yml`), rodovias estaduais do DNIT (o DNIT recusa conexões do GitHub; a camada usa o serviço direto).
- Detector de IA próprio (`ia-modelo.yml`, `scripts/ia_patch.py`): treina aos domingos (30 recortes Sentinel-2 novos por semana, amostras acumuladas no branch `ia-treino`; desde 21/12 inclui radar Sentinel-1), aplica nos 27 estados todo mês (dia 12) e só aparece nas fichas quando passa na conferência automática com o MapBiomas (`brasil/ia/modelo.json`, campo `publicar`). Versão 2.1: AUC 0,941, acerta 88%/encontra 75% com ≥70%. Status em `brasil/status.html`.
- Remineralizadores (`remineralizadores.yml`): roda quando `fontes/sipeagrofertilizante.csv` muda. O site do MAPA recusa conexões de fora do Brasil, então o usuário baixa a planilha (dados.agricultura.gov.br, SIPEAGRO > Fertilizantes) e manda; ela vai para `fontes/`.

## Principais arquivos de `brasil/`
- `index.html` + `app.js` (mapa e abas), `catalogo.js` (catálogo de camadas; grupos IA, Culturas, MapBiomas, Agrominerais, Socioeconomia), `dados-extra.js` (camadas temáticas e legendas), `mapbiomas.js` (COG do MapBiomas no navegador), `socioeco.js` (IBGE por município, agrominerais, remineralizadores), `selecao.js` (seleção por ponto/linha/polígono/círculo e tabela de atributos), `ferramentas-mapa.js`, `risco.js` (nota de risco, versão 1.4), `copernicus.js` (Sentinel-2 e Landsat via Planetary Computer), `inicio.js` (página inicial), `topo.js` (cabeçalho das páginas avulsas).
- Páginas: `processo.html` (ficha), `dossie.html`, `remineralizadores.html`, `favorabilidade.html`, `status.html`, `municipio.html`, `substancia.html`, `barragens.html`, `viabilidade.html`, `busca.html`, `boletim.html`, `guia.html`.

## Feito até agora (resumo)
Ver `LEIAME.md` (uma linha por versão) e o Whiteboard do projeto (colunas 1 a 7 = feito, coluna 8 = próximo).

## Próximo (aprovado pelo usuário em 21/12/2026)
Produtores rurais: produção agrícola por município (IBGE PAM: soja, milho, cana, café); mercado em volta de cada remineralizador (área plantada a 50/100/200 km, frete); potencial agrogeológico do SGB e rocha de cada lavra pelo mapa geológico; coprodutos (pilhas de estéril/rejeito do RAL).
Investidores: manual do minerador na ficha ("seu processo está na fase X": próximos passos, prazos, documentos, órgãos); rota tecnológica por substância (nióbio, cobre até o fio); áreas livres com potencial.
Prefeituras: áreas degradadas e passivos; painel do município (ordenamento, risco geológico SGB, CFEM).
Pesquisadores: downloads de geofísica/geoquímica do SGB; laboratórios credenciados.
Geral: entradas por público na página inicial; energia perto do processo; índices de satélite pelo mesmo mês com média de cenas; mapas maiores no celular; busca por coordenada; dossiê da empresa em PDF; mapa de calor dos pedidos de pesquisa.
Pendente de conferir com o usuário: pontos de Goiás da Stracta (Vila Propício) e Neofertil (Mundo Novo), que caem em área de outra empresa.

## Cuidados aprendidos
- Dados oficiais vêm com defeitos (vértices no oceano, nomes em maiúsculas, CNPJ mascarado): conferir sempre e olhar as telas.
- Índices de satélite: mudança igual à do entorno = lavoura/colheita, não mineração.
- Planetary Computer limita muitos pedidos: Landsat é carregado como recorte único.
- O ambiente de trabalho não tem internet no terminal; downloads rodam no GitHub Actions ou no navegador.
