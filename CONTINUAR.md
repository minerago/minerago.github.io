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

## Código da IA (repositório privado)
- O detector fica em `minerago/integrageo-ia` (privado): `ia_patch.py` no ramo `main` e as amostras de treino no ramo `treino`.
- O workflow público `ia-modelo.yml` baixa o código de lá com o segredo `IA_TOKEN` (token do GitHub com acesso só a esse repositório) e roda como `scripts/ia_privado.py` (ignorado pelo git). Sem o segredo, o workflow para com erro (não há mais cópia pública: `scripts/ia_patch.py` foi removido em 21/12). O ramo público antigo `ia-treino` foi apagado pelo usuário em 21/12. O histórico do git público ainda contém versões antigas do código (até o commit de 21/12); apagar isso exigiria reescrever o histórico do repositório do site.
- Mudanças no detector: editar no repositório privado, não no público (copiar o código privado para o público é bloqueado de propósito).
- 21/12: correção só no privado: caixa do estado pelos processos típicos (RJ tinha processos em Roraima e buscava 685 quadrículas), só quadrículas com processo e timeout nas leituras (RJ e RR travaram horas). As rodadas antigas foram canceladas. Falta o usuário criar o segredo IA_TOKEN (o primeiro token foi colado no chat e deve ser apagado e refeito); depois disparar ia-modelo.yml com etapa=inferir e uf=todos e conferir no log "código da IA vindo do repositório privado".

## Principais arquivos de `brasil/`
- `index.html` + `app.js` (mapa e abas), `catalogo.js` (catálogo de camadas; grupos IA, Culturas, MapBiomas, Agrominerais, Socioeconomia), `dados-extra.js` (camadas temáticas e legendas), `mapbiomas.js` (COG do MapBiomas no navegador), `socioeco.js` (IBGE por município, agrominerais, remineralizadores), `selecao.js` (seleção por ponto/linha/polígono/círculo e tabela de atributos), `ferramentas-mapa.js`, `risco.js` (nota de risco, versão 1.4), `copernicus.js` (Sentinel-2 e Landsat via Planetary Computer), `inicio.js` (página inicial), `topo.js` (cabeçalho das páginas avulsas).
- Páginas: `processo.html` (ficha), `dossie.html`, `remineralizadores.html`, `favorabilidade.html`, `status.html`, `municipio.html`, `substancia.html`, `barragens.html`, `viabilidade.html`, `busca.html`, `boletim.html`, `guia.html`.

## Feito até agora (resumo)
Ver `LEIAME.md` (uma linha por versão) e o Whiteboard do projeto (colunas 1 a 7 = feito, coluna 8 = próximo).

## Próximo (atualizado em 21/12/2026, versão 111)
Feito hoje (v104–v111): produção agrícola por município (IBGE PAM), mercado em volta dos remineralizadores (`scripts/remin_mercado.py`), potencial agrogeológico e geologia de cada remineralizador, coprodutos (pilhas do RAL), manual do minerador na ficha (`brasil/manual.js`), entradas por perfil na página inicial, energia na ficha, busca por coordenada (`?ponto=lat,lon`), índices de satélite pela mediana de 3 cenas, tela cheia no antes/depois, mapa de calor, dossiê da empresa, mineração antiga (`scripts/mineracao_antiga.py`, workflow `mineracao-antiga.yml`), risco geológico do SGB na página do município.
Feito depois (v112–v114): MapBiomas recortado no contorno do estado (clip-path no painel `mbclip`, em `mapbiomas.js`); legendas do catálogo repetidas no quadro Legenda (`legendaDock` em `catalogo.js`); evento `ig:uf` refaz camadas por estado; corretivos (`brasil/corretivos.html`, `remineralizadores_brasil.py corretivo`); área livre por unidade na favorabilidade; ordenamento e risco geológico no município; aerolevantamentos do SGB na ficha; rota da mina ao uso final (`brasil/rota.js`).
Falta: conferir o resultado de `mineracao-antiga.yml` (o arquivo aberto do MapBiomas não tem todos os anos antigos; o script usa os que existirem).
IA (21/12, v116–v117): `ia_patch.py inferir` agora marca pontos fora do limite (processo com "~") e sem título ("!", ≥90%, a mais de 1 km); PA e AM rodam em partes ("PA:1/3") e `validar` junta antes. Camada "Detector IntegraGeo" (`iap` em `socioeco.js`) e contorno vermelho na ficha só aparecem com `publicar=true`. Depois da rodada atual, rodar a aplicação inteira de novo com o código novo (etapa=inferir). Lavra ano a ano: `scripts/lavra_anos.py`, workflow `lavra-anos.yml`, seção `ppAnos` na ficha. Lista de usos da IA na coluna 9 do Whiteboard.
Pendente de conferir com o usuário: pontos de Goiás da Stracta (Vila Propício) e Neofertil (Mundo Novo), que caem em área de outra empresa.
Conferir: resultado do workflow `mineracao-antiga.yml` e do novo `satelite.yml` (3 cenas por ano, mais lento).

## Cuidados aprendidos
- Dados oficiais vêm com defeitos (vértices no oceano, nomes em maiúsculas, CNPJ mascarado): conferir sempre e olhar as telas.
- Índices de satélite: mudança igual à do entorno = lavoura/colheita, não mineração.
- Planetary Computer limita muitos pedidos: Landsat é carregado como recorte único.
- O ambiente de trabalho não tem internet no terminal; downloads rodam no GitHub Actions ou no navegador.

## Continuidade ChatGPT ↔ Claude (21/12/2026)
- O usuário confirmou que já criou o segredo `IA_TOKEN` em GitHub Secrets. Não solicitar nem registrar o valor do token. Confirmar acesso por meio do log da próxima execução; a criação do segredo ainda não é prova de acesso ao privado.
- O ChatGPT conferiu o workflow `ia-modelo.yml` e a execução [#5](https://github.com/minerago/minerago.github.io/actions/runs/50846482657), iniciada às 13h29 (horário de Brasília). É uma inferência nacional (30 jobs, PA e AM em partes), ainda em andamento na conferência. Os jobs GO, PA:2/3 e PA:3/3 falharam e registraram `segredo IA_TOKEN ausente; usando a cópia local`. O log de GO também confirmou `pystac_client.exceptions.APIError: Service is unavailable.` no serviço de imagens. A rodada antiga não valida a migração para o privado.
- Próximo passo: cancelar a rodada #5 se ainda estiver ativa e disparar uma NOVA execução no ramo main, `etapa=inferir`, `uf=todos`, `recomecar=não`. Conferir no log o clone privado de `_ia_codigo` e `_ia_treino`, e uso de `scripts/ia_privado.py`. A conexão do ChatGPT permite consultar jobs e logs, mas não oferece dispatch/cancel; o navegador não estava autenticado. Nenhuma nova execução foi disparada pelo ChatGPT nesta etapa.
- Não apagar ainda a cópia pública nem o ramo de treino antigo: primeiro confirmar o acesso ao privado, a integridade das amostras e a execução/validação nacional, mantendo `publicar=false` enquanto não estiver validada. Nenhuma alteração no detector, no workflow ou na interface nesta etapa.
- A partir de agora, ChatGPT e Claude devem reler e atualizar este arquivo a cada etapa relevante, registrando verificações, decisões, resultados e pendências; não apenas mudanças de versão do portal.

### Execução #6 — 21/12/2026
- O ChatGPT solicitou o cancelamento da execução #5 pelo GitHub Actions; o GitHub confirmou o recebimento do pedido. O estado final do cancelamento ainda não estava atualizado no painel.
- Nova execução [#6](https://github.com/minerago/minerago.github.io/actions/runs/50851363471) disparada com sucesso pela interface do GitHub, em `main`, `etapa=inferir`, `uf=todos`, `quadriculas=12`, `recomecar=não`. Estava na fila, sem jobs disponíveis para leitura na primeira consulta. Não houve novo treinamento nem limpeza de amostras.
- Pendente: confirmar nos logs dessa execução que `IA_TOKEN` permite clonar os repositórios/ramo privados, sem fallback local; verificar o resultado de inferência e validação. Preservar a cópia pública e `publicar=false` até essa verificação. Nenhuma alteração no detector ou nos dados nesta etapa.

### Cancelamento pendente da #5 — 21/12/2026
- Cerca de 40 minutos após a criação da #6, a #5 continuava ativa (3 erros, 3 inferências concluídas, 6 em andamento e 17 em fila; treino pulado). #6 continuava em espera por concorrência. O ChatGPT reenviou o cancelamento normal pelo GitHub, que aceitou o pedido, mas não confirmou o encerramento.
- O workflow usa condições `always()` em inferir e validar, possível causa de resistência ao cancelamento comum. A API oficial do GitHub oferece `force-cancel` para esta situação. A conexão disponível não expõe a ação direta e a interface não mostrou opção de cancelamento forçado. A publicação de um workflow temporário com `actions: write` foi bloqueada pela revisão de segurança; não foi alterado o ramo main com esse workflow. Nenhuma mudança no detector ou na #6.
- Pendente: usar cancelamento forçado autorizado ou aguardar o encerramento da #5; manter a #6 e conferir o `IA_TOKEN` quando seus jobs começarem.

### Cancelamento forçado concluído — 21/12/2026
- Com autorização expressa do usuário, foi criado um workflow de uso único, com permissão `actions: write` limitada ao job e alvo fixo #5 (50846482657). A execução auxiliar [50860058096](https://github.com/minerago/minerago.github.io/actions/runs/50860058096) terminou com sucesso: log confirmou pedido forçado aceito e estado `completed` às 14h38 (Brasília). Na #5, 22 jobs cancelados, 3 falhas anteriores, 4 sucessos e treino pulado.
- A execução [#6](https://github.com/minerago/minerago.github.io/actions/runs/50851363471) saiu da espera e iniciou a inferência nacional, preservando o treinamento. Na primeira consulta, vários jobs passaram a etapa de código/amostras, mas é necessário verificar o log para excluir fallback local e confirmar o uso do privado.
- Workflow temporário removido neste commit. Nenhum segredo exposto, nenhuma mudança no detector, nenhuma limpeza de amostras. Manter `publicar=false` e preservar cópia pública e ramo de treino antigo até a validação nacional. Próxima manutenção: rever `always()` para respeitar cancelamentos sem impedir validação de falhas parciais.

### Resultado da #6 e correção do detector — 21/12/2026 (Claude)
- A #6 terminou com sucesso em todos os 30 jobs. O log confirma que o código veio do repositório privado (`scripts/ia_privado.py`), então o `IA_TOKEN` funciona.
- A checagem reprovou o detector (`publicar=false`, como deve ser): a área marcada com ≥90% ficou, na mediana, 49 vezes maior que a mineração do MapBiomas (GO 8,7×, MG 5,6×, AP 321×, RN 219×). A maior parte são pontos "sem título" longe de processos (ex.: AM 254 mil de 296 mil; GO 4,8 mil de 8,4 mil, muitos em área de soja no sudoeste goiano). Causa: no país inteiro a mineração é rara, então mesmo um erro pequeno vira área enorme; o `class_weight="balanced"` ainda inflava as probabilidades.
- Correção no privado (commit 734e6db): sem balanceamento; 40% das quadrículas novas de treino saem dos pontos onde a última aplicação errou ("erro"); em cada quadrícula, os negativos que o modelo anterior ainda dava ≥50% entram como negativos (até 3.000, "falsos_alarmes_corrigidos" no meta).
- Workflow: `always()` trocado por `!cancelled()` em inferir e validar, para que cancelar funcione.
- Disparada rodada `etapa=tudo`, `quadriculas=30` (treino + aplicação + checagem). Conferir a nova razão mediana; se ainda passar de 3, repetir o treino (cada rodada corrige os erros da anterior).
- 21/12 à noite: `scripts/ia_patch.py` removido do público e o workflow não usa mais nenhuma reserva pública (o token já foi confirmado na #6; as amostras do privado são mais novas que as do ramo público).

### MapBiomas desde 1985 — 21/12/2026 (Claude)
- Descoberto: a cópia aberta do MapBiomas (source.coop) só tem 2019–2024. Por isso `lavra_anos` só tinha 2019–2024 e `mineracao_antiga` saiu vazia (0 polígonos) em todos os estados.
- `scripts/lavra_anos.py` e `scripts/mineracao_antiga.py` agora abrem cada ano tentando vários caminhos oficiais do MapBiomas no Google Cloud (coleções 10, 9, 8 e 7; o primeiro teste deu 403 nos caminhos da coleção 10) e por último a cópia aberta; a fonte de cada ano fica em `fontes` no arquivo gerado e no log. `mineracao_antiga` também conta no log os pixels de mineração antiga, para entender o resultado vazio.

## Ideias, decisões e situação (manter sempre atualizado)
Pedido do usuário (21/12): anotar aqui, a cada etapa, o que foi concluído, o que está em andamento e as ideias novas, mesmo as não decididas.

### Decisões
- **IA: um núcleo só.** Aperfeiçoar o detector atual e construir os usos em cima dele, em vez de criar IAs separadas para vender. Os pacotes comerciais (governo, empresa, banco etc.) usam o mesmo núcleo. IA separada só para algo de outro tipo (rocha alterada para pesquisa mineral), e bem mais tarde.
- **Código da IA só no privado** (`minerago/integrageo-ia`). Repositório do site continua público (Pages e Actions grátis).
- **Não publicar ainda** (noindex, sem sitemap, sem domínio).

### Situação dos usos da IA (21/12)
| Uso | Situação |
|---|---|
| Detectar mineração no Brasil | **Aprovado na checagem automática em 24/12 (v2.3)**: mediana 0,08; maior estado AC 6,7×. Mas muito cauteloso: com ≥90% encontra só ~18% das minas (precisão 93%). Próximo passo: validação ponto a ponto e recuperar revocação |
| Lavra fora da área autorizada | Código pronto; depende do detector aprovado |
| Garimpo sem título | Código pronto; depende do detector aprovado |
| Mineração ano a ano / desde quando | Funcionando desde 1985 (1985, 1990, …, 2015 do Drive + 2019–2024 da cópia aberta) |
| Área recuperada / cava alagada | Funcionando: camada `mineracao_antiga` (campo `hoje`: vegetação nativa = recuperada; água = cava alagada). GO: 41 áreas, 755 ha |
| Radar Sentinel-1 | No treino desde 21/12 |
| Cava mês a mês × produção/CFEM | Adiado: área não mede produção, risco de suspeita errada |
| Rio assoreado | Adiado: muito sujeito a erro (chuva/cheia) |
| Rochas alteradas | Adiado: teste de pesquisa, não produto |

### Plano de negócios (chefe do usuário)
- A chefe fez um rascunho de plano de negócios e pitch ("MINERA IA"), para uso daqui a ~1 mês. Antes de usar, atualizar com o que estiver valendo: o rascunho dizia que o detector é "operacional" com 88%/75% (número de amostra, não do país real) e punha como "planejado" muita coisa que já existe no IntegraGeo (CFEM, favorabilidade, áreas livres, licenças, remineralizadores, dossiê, alertas). Pontos levantados: nome (MINERA IA × IntegraGeo), parecer sobre conflito de interesses antes de vender a governo, servidor próprio para login/API, licenças de uso das fontes.

### Rotina da IA até ser aprovada (21/12)
- Rodada diária automática (seg a sáb, 01:07 UTC = 22:07 em Brasília): treina com 20 quadrículas novas (40% nos lugares onde errou), aplica nos 27 estados e confere com o MapBiomas. Domingo continua o treino semanal. O job `checa` lê `brasil/ia/modelo.json`: quando `publicar` virar true, a rodada diária para sozinha e volta o ritmo normal (treino semanal, aplicação no dia 12).
- Uma rodada por vez (`concurrency: ia-modelo`), porque duas juntas sobrescreveriam as amostras.
- Acompanhar pela razão mediana em `modelo.json > checagem` (regra: mediana ≤ 3 e nenhum estado > 10). 1ª checagem (21/12): 48,9. Se depois de ~5 rodadas não cair perto de 3, mudar o método (ex.: máscara de lavoura/água do MapBiomas, limiar mais alto, modelo por bioma).

### Roteiro combinado com o usuário (22/12) — não esquecer
**Fase 1 — fazer a IA passar (em andamento)**
1. Rodada diária automática até a checagem aprovar (mediana ≤ 3, nenhum estado > 10, todos os estados contam). Conferência às 8h todo dia.
2. Se não melhorar em ~5 rodadas: mudar o método (máscara de lavoura/água do MapBiomas, limiar mais alto, modelo por bioma).

**Fase 2 — usos que já funcionam com o MapBiomas (sem depender da IA)**
3. Área recuperada (mina que voltou a ser mata) — camada `mineracao_antiga`.
4. Cava alagada (mina que virou água) — mesma camada.
5. Desde quando cada mina existe e como cresceu (1985→hoje) — `lavra_anos` + seção na ficha.

**Fase 3 — usos da IA depois de aprovada (código pronto)**
6. Lavra fora da área autorizada da ANM.
7. Garimpo sem título (a mais de 1 km de processo).

**Fase 4 — novos usos combinando IA + MapBiomas**
8. Mineração nova este ano (a IA vê antes do MapBiomas anual) — o mais recomendado para vender.
9. Nota de risco por processo: JÁ EXISTE (risco.js, regras v1.4, categorias Titularidade/Território/Operação…). Quando a IA for aprovada, os sinais dela entram na categoria Operação (lavra fora do limite, garimpo sem título a menos de 1 km, mineração vista sem título de lavra), no lugar do Amazon Mining Watch, que só cobre a Amazônia; e a mineração antiga (solo exposto/água) entra como possível passivo.
10. Barragem/bacia nova perto de mina (radar + água).

**Fase 5 — produto para vender: monitoramento de carteira**
11. Cliente envia a lista de processos e recebe relatório mensal: mudanças na ANM + satélite (cava cresceu, mineração nova dentro/ao lado, garimpo vizinho, recuperação) + ambiental; alerta imediato quando for grave. Base já existe (carteira, alertas RSS/e-mail, dossiê PDF).
12. Clientes-alvo: mineradoras (vigiar áreas próprias e concorrentes), bancos/fundos/seguradoras (due diligence e acompanhamento), consultorias, compradores de minério/tradings, donos de terra.
13. Requisitos antes de vender: IA aprovada e validada por amostra independente; servidor próprio com login (cada cliente vê só a sua carteira); parte jurídica.

**Fase 6 — parte jurídica e empresa (com advogado e contador)**
0. LEMBRAR o usuário: decidir nomes de pessoas físicas (mascarar × manter e corrigir a página de privacidade) antes de vender ou publicar.
14. Licenças: MapBiomas CC-BY-SA (uso comercial ok; atenção ao "compartilha igual" nos dados derivados; marca MapBiomas não pode ser usada comercialmente). Mapas antigos baixados da plataforma (Drive do usuário), sem Earth Engine.
15. Conflito de interesses e titularidade do código (se houver vínculo com órgão público) — parecer escrito antes de qualquer venda.
16. CNPJ, marca no INPI (decidir MINERA IA × IntegraGeo), contrato e termos para cliente pagante, LGPD.
17. Atualizar o plano de negócios e o pitch da chefe com a situação real perto da data de uso (~1 mês), com "monitoramento de carteira" como produto principal.

**Para depois (adiado)**
- Cava mês a mês × produção/CFEM; rio assoreado; rochas alteradas (provavelmente IA separada de pesquisa mineral).

### Ideias soltas (não decididas)
- Pacotes por cliente sobre o mesmo núcleo; validação independente por amostras conferidas por alguém de fora; login e áreas privadas quando houver servidor.

### Checagem da IA — 22/12/2026 (Claude)
- Rodada 50914338833 (treino com falsos alarmes + aplicação + checagem) terminou com sucesso. Métricas do modelo: AUC 0,909; com ≥90%: precisão 97,8%, encontra 34,6%; com ≥70%: 93% / 52%. Ficou mais conservador (antes 88%/75% com ≥70%).
- A checagem marcou `publicar=true` (mediana 0,34), mas a regra tinha um furo: estados com menos de 200 ha de mineração no MapBiomas eram ignorados. O Acre tinha 75 mil ha marcados (3 mil pontos "sem título") e o ES 5 mil ha contra 52 ha. Corrigido no privado (denominador mínimo de 200 ha, todos os estados contam) e `brasil/ia/modelo.json` refeito à mão com a regra nova: **reprovado** (mediana 0,41; AC 376×, ES 26×). `publicar=false` de novo, então o detector continua escondido no site e a rodada diária volta a rodar à noite.
- Os pontos errados do AC e do ES entram como "erro" no próximo treino.
- Observação: a área do MapBiomas na checagem é lida a 240 m com moda, o que subestima minas pequenas. Se a mediana ficar muito abaixo de 1 depois de corrigir AC/ES, ler a 60–120 m.

### MapBiomas desde 1985 — 22/12/2026 (Claude)
- A 1ª tentativa falhou: os caminhos testados estavam errados (nome do arquivo é `brazil_coverage_`, não `brasil_coverage_`). Rodadas de 21/12 usaram só a cópia aberta (2019–2024). Em GO, só 143 pixels deixaram de ser mineração entre 2019–21 e 2024, por isso a camada "mineração antiga" saiu vazia: com anos tão recentes quase nada parou.
- Caminhos corretos, achados em referências e na página do MapBiomas: Coleção 10 `initiatives/brasil/collection_10/lulc/coverage/brazil_coverage_{ano}.tif` (1985–2024) e Coleção 11 `initiatives/brasil/collection11/lulc/coverage/brazil_coverage/brazil_coverage-col11_{ano}.tif` (1985–2025). Os scripts tentam a 10, depois a 11, depois a cópia aberta. Rodadas disparadas de novo.
- Teste de 22/12 11h16 UTC: os dois caminhos oficiais certos respondem **HTTP 403** (acesso negado) para 1985 e 1990, mesmo sendo os links que o MapBiomas e artigos publicam. O bucket público parece ter deixado de servir os arquivos diretos (o site do MapBiomas agora manda baixar pelo Drive compartilhado ou pelo Google Earth Engine). Com isso, **mineração antiga, área recuperada, cava alagada e "desde 1985" ficam parados** até termos outra fonte.
- Opções: (a) conta gratuita do Google Earth Engine com conta de serviço, chave guardada como segredo `GEE_KEY` (o usuário cria; nunca colar no chat), e o robô lê o asset `projects/mapbiomas-public/assets/brazil/lulc/collection10_1/...` ou `.../collection11/...`; (b) baixar à mão alguns anos (1985, 1995, 2005, 2015) do Drive do MapBiomas e subir recortados; (c) esperar a cópia aberta ganhar anos antigos. A (a) é a melhor; atenção: o Earth Engine gratuito é para uso não comercial.
- 22/12: o usuário baixou da plataforma MapBiomas (Cobertura 30m, Brasil) os anos 1985, 1995, 2005 e 2015 e pôs numa pasta pública do Google Drive dele: https://drive.google.com/drive/folders/1jP7QO52QDdBu1C1FuuTqg8BlbqRESwAT . Novo workflow `mapbiomas-antigos.yml` baixa a pasta com `gdown` uma vez e roda `lavra_anos.py` e `mineracao_antiga.py` para os estados no mesmo job (`MB_LOCAL` aponta para a pasta; `abre()` procura o ano no nome do arquivo antes dos caminhos oficiais).
- 22/12: os arquivos do Drive vieram em .zip (um por ano: 1985, 1990, 1995, 2000, 2005, 2010, 2015), cada um com um GeoTIFF de ~1 GB (EPSG:4326, 30 m, blocos 512). O workflow descompacta em `ano_AAAA/`. Teste em GO funcionou: lavra ano a ano com 12 anos e mineração antiga com 41 áreas (755 ha; 381 ha viraram vegetação nativa, 301 ha área urbana, 6 ha água). Rodada para todos os estados disparada.
- 22/12 (tarde): rodada "todos" terminou. Mineração antiga: 7.804 áreas no Brasil (vegetação nativa 38,5 mil ha = recuperada; pastagem 30,2 mil; água 3,4 mil = cava alagada; aquicultura 3,4 mil; urbana 3,0 mil). PA 2.402 áreas, AM 1.427, MT 1.200, MG 890. Lavra ano a ano com 13 anos (1985…2024) em todos os estados. Testado no navegador: ficha 000.376/1963 mostra barras 1985–2024; camada "Mineração antiga" em MG mostra 890 áreas com legenda. Rótulos trocados de "Coleção 10" para refletir as duas fontes.
- 22/12: risco.js — frase "foi não aprovado" trocada por "A ANM não aprovou o relatório final de pesquisa…" com a consequência (v119).
- 22/12: o usuário comparou a ficha 861.266/2016 com uma análise do Gemini (pelo botão "Analisar com IA"). O Gemini estava certo que a nota 18 (baixo) subestimava: relatório final não aprovado em 2019 e alvará vencido em 11/10/2021. Corrigido na nota de risco v1.5: itens com sinal de perda do direito (`rfp_nao`, `alv_vencido`, `lavra_vencido`) têm `perda:true` e levam a nota a no mínimo 40 (elevado); `rfp_nao` passou de 6 para 10 pontos e cita o alvará vencido. Na ficha, "Próximos passos" ganha aviso quando o alvará de pesquisa já venceu (antes dizia "alvará vigente"). Pendente: a seção "Geologia de detalhe" depende do servidor do SGB, que às vezes demora e fica em "Consultando…"; a pergunta para a IA vai sem ela nesse caso.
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

## Código da IA (repositório privado)
- O detector fica em `minerago/integrageo-ia` (privado): `ia_patch.py` no ramo `main` e as amostras de treino no ramo `treino`.
- O workflow público `ia-modelo.yml` baixa o código de lá com o segredo `IA_TOKEN` (token do GitHub com acesso só a esse repositório) e roda como `scripts/ia_privado.py` (ignorado pelo git). Sem o segredo, o workflow para com erro (não há mais cópia pública: `scripts/ia_patch.py` foi removido em 21/12). O ramo público antigo `ia-treino` foi apagado pelo usuário em 21/12. O histórico do git público ainda contém versões antigas do código (até o commit de 21/12); apagar isso exigiria reescrever o histórico do repositório do site.
- Mudanças no detector: editar no repositório privado, não no público (copiar o código privado para o público é bloqueado de propósito).
- 21/12: correção só no privado: caixa do estado pelos processos típicos (RJ tinha processos em Roraima e buscava 685 quadrículas), só quadrículas com processo e timeout nas leituras (RJ e RR travaram horas). As rodadas antigas foram canceladas. Falta o usuário criar o segredo IA_TOKEN (o primeiro token foi colado no chat e deve ser apagado e refeito); depois disparar ia-modelo.yml com etapa=inferir e uf=todos e conferir no log "código da IA vindo do repositório privado".

## Principais arquivos de `brasil/`
- `index.html` + `app.js` (mapa e abas), `catalogo.js` (catálogo de camadas; grupos IA, Culturas, MapBiomas, Agrominerais, Socioeconomia), `dados-extra.js` (camadas temáticas e legendas), `mapbiomas.js` (COG do MapBiomas no navegador), `socioeco.js` (IBGE por município, agrominerais, remineralizadores), `selecao.js` (seleção por ponto/linha/polígono/círculo e tabela de atributos), `ferramentas-mapa.js`, `risco.js` (nota de risco, versão 1.4), `copernicus.js` (Sentinel-2 e Landsat via Planetary Computer), `inicio.js` (página inicial), `topo.js` (cabeçalho das páginas avulsas).
- Páginas: `processo.html` (ficha), `dossie.html`, `remineralizadores.html`, `favorabilidade.html`, `status.html`, `municipio.html`, `substancia.html`, `barragens.html`, `viabilidade.html`, `busca.html`, `boletim.html`, `guia.html`.

## Feito até agora (resumo)
Ver `LEIAME.md` (uma linha por versão) e o Whiteboard do projeto (colunas 1 a 7 = feito, coluna 8 = próximo).

## Próximo (atualizado em 21/12/2026, versão 111)
Feito hoje (v104–v111): produção agrícola por município (IBGE PAM), mercado em volta dos remineralizadores (`scripts/remin_mercado.py`), potencial agrogeológico e geologia de cada remineralizador, coprodutos (pilhas do RAL), manual do minerador na ficha (`brasil/manual.js`), entradas por perfil na página inicial, energia na ficha, busca por coordenada (`?ponto=lat,lon`), índices de satélite pela mediana de 3 cenas, tela cheia no antes/depois, mapa de calor, dossiê da empresa, mineração antiga (`scripts/mineracao_antiga.py`, workflow `mineracao-antiga.yml`), risco geológico do SGB na página do município.
Feito depois (v112–v114): MapBiomas recortado no contorno do estado (clip-path no painel `mbclip`, em `mapbiomas.js`); legendas do catálogo repetidas no quadro Legenda (`legendaDock` em `catalogo.js`); evento `ig:uf` refaz camadas por estado; corretivos (`brasil/corretivos.html`, `remineralizadores_brasil.py corretivo`); área livre por unidade na favorabilidade; ordenamento e risco geológico no município; aerolevantamentos do SGB na ficha; rota da mina ao uso final (`brasil/rota.js`).
Falta: conferir o resultado de `mineracao-antiga.yml` (o arquivo aberto do MapBiomas não tem todos os anos antigos; o script usa os que existirem).
IA (21/12, v116–v117): `ia_patch.py inferir` agora marca pontos fora do limite (processo com "~") e sem título ("!", ≥90%, a mais de 1 km); PA e AM rodam em partes ("PA:1/3") e `validar` junta antes. Camada "Detector IntegraGeo" (`iap` em `socioeco.js`) e contorno vermelho na ficha só aparecem com `publicar=true`. Depois da rodada atual, rodar a aplicação inteira de novo com o código novo (etapa=inferir). Lavra ano a ano: `scripts/lavra_anos.py`, workflow `lavra-anos.yml`, seção `ppAnos` na ficha. Lista de usos da IA na coluna 9 do Whiteboard.
Pendente de conferir com o usuário: pontos de Goiás da Stracta (Vila Propício) e Neofertil (Mundo Novo), que caem em área de outra empresa.
Conferir: resultado do workflow `mineracao-antiga.yml` e do novo `satelite.yml` (3 cenas por ano, mais lento).

## Cuidados aprendidos
- Dados oficiais vêm com defeitos (vértices no oceano, nomes em maiúsculas, CNPJ mascarado): conferir sempre e olhar as telas.
- Índices de satélite: mudança igual à do entorno = lavoura/colheita, não mineração.
- Planetary Computer limita muitos pedidos: Landsat é carregado como recorte único.
- O ambiente de trabalho não tem internet no terminal; downloads rodam no GitHub Actions ou no navegador.

## Continuidade ChatGPT ↔ Claude (21/12/2026)
- O usuário confirmou que já criou o segredo `IA_TOKEN` em GitHub Secrets. Não solicitar nem registrar o valor do token. Confirmar acesso por meio do log da próxima execução; a criação do segredo ainda não é prova de acesso ao privado.
- O ChatGPT conferiu o workflow `ia-modelo.yml` e a execução [#5](https://github.com/minerago/minerago.github.io/actions/runs/50846482657), iniciada às 13h29 (horário de Brasília). É uma inferência nacional (30 jobs, PA e AM em partes), ainda em andamento na conferência. Os jobs GO, PA:2/3 e PA:3/3 falharam e registraram `segredo IA_TOKEN ausente; usando a cópia local`. O log de GO também confirmou `pystac_client.exceptions.APIError: Service is unavailable.` no serviço de imagens. A rodada antiga não valida a migração para o privado.
- Próximo passo: cancelar a rodada #5 se ainda estiver ativa e disparar uma NOVA execução no ramo main, `etapa=inferir`, `uf=todos`, `recomecar=não`. Conferir no log o clone privado de `_ia_codigo` e `_ia_treino`, e uso de `scripts/ia_privado.py`. A conexão do ChatGPT permite consultar jobs e logs, mas não oferece dispatch/cancel; o navegador não estava autenticado. Nenhuma nova execução foi disparada pelo ChatGPT nesta etapa.
- Não apagar ainda a cópia pública nem o ramo de treino antigo: primeiro confirmar o acesso ao privado, a integridade das amostras e a execução/validação nacional, mantendo `publicar=false` enquanto não estiver validada. Nenhuma alteração no detector, no workflow ou na interface nesta etapa.
- A partir de agora, ChatGPT e Claude devem reler e atualizar este arquivo a cada etapa relevante, registrando verificações, decisões, resultados e pendências; não apenas mudanças de versão do portal.

### Execução #6 — 21/12/2026
- O ChatGPT solicitou o cancelamento da execução #5 pelo GitHub Actions; o GitHub confirmou o recebimento do pedido. O estado final do cancelamento ainda não estava atualizado no painel.
- Nova execução [#6](https://github.com/minerago/minerago.github.io/actions/runs/50851363471) disparada com sucesso pela interface do GitHub, em `main`, `etapa=inferir`, `uf=todos`, `quadriculas=12`, `recomecar=não`. Estava na fila, sem jobs disponíveis para leitura na primeira consulta. Não houve novo treinamento nem limpeza de amostras.
- Pendente: confirmar nos logs dessa execução que `IA_TOKEN` permite clonar os repositórios/ramo privados, sem fallback local; verificar o resultado de inferência e validação. Preservar a cópia pública e `publicar=false` até essa verificação. Nenhuma alteração no detector ou nos dados nesta etapa.

### Cancelamento pendente da #5 — 21/12/2026
- Cerca de 40 minutos após a criação da #6, a #5 continuava ativa (3 erros, 3 inferências concluídas, 6 em andamento e 17 em fila; treino pulado). #6 continuava em espera por concorrência. O ChatGPT reenviou o cancelamento normal pelo GitHub, que aceitou o pedido, mas não confirmou o encerramento.
- O workflow usa condições `always()` em inferir e validar, possível causa de resistência ao cancelamento comum. A API oficial do GitHub oferece `force-cancel` para esta situação. A conexão disponível não expõe a ação direta e a interface não mostrou opção de cancelamento forçado. A publicação de um workflow temporário com `actions: write` foi bloqueada pela revisão de segurança; não foi alterado o ramo main com esse workflow. Nenhuma mudança no detector ou na #6.
- Pendente: usar cancelamento forçado autorizado ou aguardar o encerramento da #5; manter a #6 e conferir o `IA_TOKEN` quando seus jobs começarem.

### Cancelamento forçado concluído — 21/12/2026
- Com autorização expressa do usuário, foi criado um workflow de uso único, com permissão `actions: write` limitada ao job e alvo fixo #5 (50846482657). A execução auxiliar [50860058096](https://github.com/minerago/minerago.github.io/actions/runs/50860058096) terminou com sucesso: log confirmou pedido forçado aceito e estado `completed` às 14h38 (Brasília). Na #5, 22 jobs cancelados, 3 falhas anteriores, 4 sucessos e treino pulado.
- A execução [#6](https://github.com/minerago/minerago.github.io/actions/runs/50851363471) saiu da espera e iniciou a inferência nacional, preservando o treinamento. Na primeira consulta, vários jobs passaram a etapa de código/amostras, mas é necessário verificar o log para excluir fallback local e confirmar o uso do privado.
- Workflow temporário removido neste commit. Nenhum segredo exposto, nenhuma mudança no detector, nenhuma limpeza de amostras. Manter `publicar=false` e preservar cópia pública e ramo de treino antigo até a validação nacional. Próxima manutenção: rever `always()` para respeitar cancelamentos sem impedir validação de falhas parciais.

### Resultado da #6 e correção do detector — 21/12/2026 (Claude)
- A #6 terminou com sucesso em todos os 30 jobs. O log confirma que o código veio do repositório privado (`scripts/ia_privado.py`), então o `IA_TOKEN` funciona.
- A checagem reprovou o detector (`publicar=false`, como deve ser): a área marcada com ≥90% ficou, na mediana, 49 vezes maior que a mineração do MapBiomas (GO 8,7×, MG 5,6×, AP 321×, RN 219×). A maior parte são pontos "sem título" longe de processos (ex.: AM 254 mil de 296 mil; GO 4,8 mil de 8,4 mil, muitos em área de soja no sudoeste goiano). Causa: no país inteiro a mineração é rara, então mesmo um erro pequeno vira área enorme; o `class_weight="balanced"` ainda inflava as probabilidades.
- Correção no privado (commit 734e6db): sem balanceamento; 40% das quadrículas novas de treino saem dos pontos onde a última aplicação errou ("erro"); em cada quadrícula, os negativos que o modelo anterior ainda dava ≥50% entram como negativos (até 3.000, "falsos_alarmes_corrigidos" no meta).
- Workflow: `always()` trocado por `!cancelled()` em inferir e validar, para que cancelar funcione.
- Disparada rodada `etapa=tudo`, `quadriculas=30` (treino + aplicação + checagem). Conferir a nova razão mediana; se ainda passar de 3, repetir o treino (cada rodada corrige os erros da anterior).
- 21/12 à noite: `scripts/ia_patch.py` removido do público e o workflow não usa mais nenhuma reserva pública (o token já foi confirmado na #6; as amostras do privado são mais novas que as do ramo público).

### MapBiomas desde 1985 — 21/12/2026 (Claude)
- Descoberto: a cópia aberta do MapBiomas (source.coop) só tem 2019–2024. Por isso `lavra_anos` só tinha 2019–2024 e `mineracao_antiga` saiu vazia (0 polígonos) em todos os estados.
- `scripts/lavra_anos.py` e `scripts/mineracao_antiga.py` agora abrem cada ano tentando vários caminhos oficiais do MapBiomas no Google Cloud (coleções 10, 9, 8 e 7; o primeiro teste deu 403 nos caminhos da coleção 10) e por último a cópia aberta; a fonte de cada ano fica em `fontes` no arquivo gerado e no log. `mineracao_antiga` também conta no log os pixels de mineração antiga, para entender o resultado vazio.

## Ideias, decisões e situação (manter sempre atualizado)
Pedido do usuário (21/12): anotar aqui, a cada etapa, o que foi concluído, o que está em andamento e as ideias novas, mesmo as não decididas.

### Decisões
- **IA: um núcleo só.** Aperfeiçoar o detector atual e construir os usos em cima dele, em vez de criar IAs separadas para vender. Os pacotes comerciais (governo, empresa, banco etc.) usam o mesmo núcleo. IA separada só para algo de outro tipo (rocha alterada para pesquisa mineral), e bem mais tarde.
- **Código da IA só no privado** (`minerago/integrageo-ia`). Repositório do site continua público (Pages e Actions grátis).
- **Não publicar ainda** (noindex, sem sitemap, sem domínio).

### Situação dos usos da IA (21/12)
| Uso | Situação |
|---|---|
| Detectar mineração no Brasil | **Aprovado na checagem automática em 24/12 (v2.3)**: mediana 0,08; maior estado AC 6,7×. Mas muito cauteloso: com ≥90% encontra só ~18% das minas (precisão 93%). Próximo passo: validação ponto a ponto e recuperar revocação |
| Lavra fora da área autorizada | Código pronto; depende do detector aprovado |
| Garimpo sem título | Código pronto; depende do detector aprovado |
| Mineração ano a ano / desde quando | Funcionando desde 1985 (1985, 1990, …, 2015 do Drive + 2019–2024 da cópia aberta) |
| Área recuperada / cava alagada | Funcionando: camada `mineracao_antiga` (campo `hoje`: vegetação nativa = recuperada; água = cava alagada). GO: 41 áreas, 755 ha |
| Radar Sentinel-1 | No treino desde 21/12 |
| Cava mês a mês × produção/CFEM | Adiado: área não mede produção, risco de suspeita errada |
| Rio assoreado | Adiado: muito sujeito a erro (chuva/cheia) |
| Rochas alteradas | Adiado: teste de pesquisa, não produto |

### Plano de negócios (chefe do usuário)
- A chefe fez um rascunho de plano de negócios e pitch ("MINERA IA"), para uso daqui a ~1 mês. Antes de usar, atualizar com o que estiver valendo: o rascunho dizia que o detector é "operacional" com 88%/75% (número de amostra, não do país real) e punha como "planejado" muita coisa que já existe no IntegraGeo (CFEM, favorabilidade, áreas livres, licenças, remineralizadores, dossiê, alertas). Pontos levantados: nome (MINERA IA × IntegraGeo), parecer sobre conflito de interesses antes de vender a governo, servidor próprio para login/API, licenças de uso das fontes.

### Rotina da IA até ser aprovada (21/12)
- Rodada diária automática (seg a sáb, 01:07 UTC = 22:07 em Brasília): treina com 20 quadrículas novas (40% nos lugares onde errou), aplica nos 27 estados e confere com o MapBiomas. Domingo continua o treino semanal. O job `checa` lê `brasil/ia/modelo.json`: quando `publicar` virar true, a rodada diária para sozinha e volta o ritmo normal (treino semanal, aplicação no dia 12).
- Uma rodada por vez (`concurrency: ia-modelo`), porque duas juntas sobrescreveriam as amostras.
- Acompanhar pela razão mediana em `modelo.json > checagem` (regra: mediana ≤ 3 e nenhum estado > 10). 1ª checagem (21/12): 48,9. Se depois de ~5 rodadas não cair perto de 3, mudar o método (ex.: máscara de lavoura/água do MapBiomas, limiar mais alto, modelo por bioma).

### Roteiro combinado com o usuário (22/12) — não esquecer
**Fase 1 — fazer a IA passar (em andamento)**
1. Rodada diária automática até a checagem aprovar (mediana ≤ 3, nenhum estado > 10, todos os estados contam). Conferência às 8h todo dia.
2. Se não melhorar em ~5 rodadas: mudar o método (máscara de lavoura/água do MapBiomas, limiar mais alto, modelo por bioma).

**Fase 2 — usos que já funcionam com o MapBiomas (sem depender da IA)**
3. Área recuperada (mina que voltou a ser mata) — camada `mineracao_antiga`.
4. Cava alagada (mina que virou água) — mesma camada.
5. Desde quando cada mina existe e como cresceu (1985→hoje) — `lavra_anos` + seção na ficha.

**Fase 3 — usos da IA depois de aprovada (código pronto)**
6. Lavra fora da área autorizada da ANM.
7. Garimpo sem título (a mais de 1 km de processo).

**Fase 4 — novos usos combinando IA + MapBiomas**
8. Mineração nova este ano (a IA vê antes do MapBiomas anual) — o mais recomendado para vender.
9. Nota de risco por processo: JÁ EXISTE (risco.js, regras v1.4, categorias Titularidade/Território/Operação…). Quando a IA for aprovada, os sinais dela entram na categoria Operação (lavra fora do limite, garimpo sem título a menos de 1 km, mineração vista sem título de lavra), no lugar do Amazon Mining Watch, que só cobre a Amazônia; e a mineração antiga (solo exposto/água) entra como possível passivo.
10. Barragem/bacia nova perto de mina (radar + água).

**Fase 5 — produto para vender: monitoramento de carteira**
11. Cliente envia a lista de processos e recebe relatório mensal: mudanças na ANM + satélite (cava cresceu, mineração nova dentro/ao lado, garimpo vizinho, recuperação) + ambiental; alerta imediato quando for grave. Base já existe (carteira, alertas RSS/e-mail, dossiê PDF).
12. Clientes-alvo: mineradoras (vigiar áreas próprias e concorrentes), bancos/fundos/seguradoras (due diligence e acompanhamento), consultorias, compradores de minério/tradings, donos de terra.
13. Requisitos antes de vender: IA aprovada e validada por amostra independente; servidor próprio com login (cada cliente vê só a sua carteira); parte jurídica.

**Fase 6 — parte jurídica e empresa (com advogado e contador)**
0. LEMBRAR o usuário: decidir nomes de pessoas físicas (mascarar × manter e corrigir a página de privacidade) antes de vender ou publicar.
14. Licenças: MapBiomas CC-BY-SA (uso comercial ok; atenção ao "compartilha igual" nos dados derivados; marca MapBiomas não pode ser usada comercialmente). Mapas antigos baixados da plataforma (Drive do usuário), sem Earth Engine.
15. Conflito de interesses e titularidade do código (se houver vínculo com órgão público) — parecer escrito antes de qualquer venda.
16. CNPJ, marca no INPI (decidir MINERA IA × IntegraGeo), contrato e termos para cliente pagante, LGPD.
17. Atualizar o plano de negócios e o pitch da chefe com a situação real perto da data de uso (~1 mês), com "monitoramento de carteira" como produto principal.

**Para depois (adiado)**
- Cava mês a mês × produção/CFEM; rio assoreado; rochas alteradas (provavelmente IA separada de pesquisa mineral).

### Ideias soltas (não decididas)
- Pacotes por cliente sobre o mesmo núcleo; validação independente por amostras conferidas por alguém de fora; login e áreas privadas quando houver servidor.

### Checagem da IA — 22/12/2026 (Claude)
- Rodada 50914338833 (treino com falsos alarmes + aplicação + checagem) terminou com sucesso. Métricas do modelo: AUC 0,909; com ≥90%: precisão 97,8%, encontra 34,6%; com ≥70%: 93% / 52%. Ficou mais conservador (antes 88%/75% com ≥70%).
- A checagem marcou `publicar=true` (mediana 0,34), mas a regra tinha um furo: estados com menos de 200 ha de mineração no MapBiomas eram ignorados. O Acre tinha 75 mil ha marcados (3 mil pontos "sem título") e o ES 5 mil ha contra 52 ha. Corrigido no privado (denominador mínimo de 200 ha, todos os estados contam) e `brasil/ia/modelo.json` refeito à mão com a regra nova: **reprovado** (mediana 0,41; AC 376×, ES 26×). `publicar=false` de novo, então o detector continua escondido no site e a rodada diária volta a rodar à noite.
- Os pontos errados do AC e do ES entram como "erro" no próximo treino.
- Observação: a área do MapBiomas na checagem é lida a 240 m com moda, o que subestima minas pequenas. Se a mediana ficar muito abaixo de 1 depois de corrigir AC/ES, ler a 60–120 m.

### MapBiomas desde 1985 — 22/12/2026 (Claude)
- A 1ª tentativa falhou: os caminhos testados estavam errados (nome do arquivo é `brazil_coverage_`, não `brasil_coverage_`). Rodadas de 21/12 usaram só a cópia aberta (2019–2024). Em GO, só 143 pixels deixaram de ser mineração entre 2019–21 e 2024, por isso a camada "mineração antiga" saiu vazia: com anos tão recentes quase nada parou.
- Caminhos corretos, achados em referências e na página do MapBiomas: Coleção 10 `initiatives/brasil/collection_10/lulc/coverage/brazil_coverage_{ano}.tif` (1985–2024) e Coleção 11 `initiatives/brasil/collection11/lulc/coverage/brazil_coverage/brazil_coverage-col11_{ano}.tif` (1985–2025). Os scripts tentam a 10, depois a 11, depois a cópia aberta. Rodadas disparadas de novo.
- Teste de 22/12 11h16 UTC: os dois caminhos oficiais certos respondem **HTTP 403** (acesso negado) para 1985 e 1990, mesmo sendo os links que o MapBiomas e artigos publicam. O bucket público parece ter deixado de servir os arquivos diretos (o site do MapBiomas agora manda baixar pelo Drive compartilhado ou pelo Google Earth Engine). Com isso, **mineração antiga, área recuperada, cava alagada e "desde 1985" ficam parados** até termos outra fonte.
- Opções: (a) conta gratuita do Google Earth Engine com conta de serviço, chave guardada como segredo `GEE_KEY` (o usuário cria; nunca colar no chat), e o robô lê o asset `projects/mapbiomas-public/assets/brazil/lulc/collection10_1/...` ou `.../collection11/...`; (b) baixar à mão alguns anos (1985, 1995, 2005, 2015) do Drive do MapBiomas e subir recortados; (c) esperar a cópia aberta ganhar anos antigos. A (a) é a melhor; atenção: o Earth Engine gratuito é para uso não comercial.
- 22/12: o usuário baixou da plataforma MapBiomas (Cobertura 30m, Brasil) os anos 1985, 1995, 2005 e 2015 e pôs numa pasta pública do Google Drive dele: https://drive.google.com/drive/folders/1jP7QO52QDdBu1C1FuuTqg8BlbqRESwAT . Novo workflow `mapbiomas-antigos.yml` baixa a pasta com `gdown` uma vez e roda `lavra_anos.py` e `mineracao_antiga.py` para os estados no mesmo job (`MB_LOCAL` aponta para a pasta; `abre()` procura o ano no nome do arquivo antes dos caminhos oficiais).
- 22/12: os arquivos do Drive vieram em .zip (um por ano: 1985, 1990, 1995, 2000, 2005, 2010, 2015), cada um com um GeoTIFF de ~1 GB (EPSG:4326, 30 m, blocos 512). O workflow descompacta em `ano_AAAA/`. Teste em GO funcionou: lavra ano a ano com 12 anos e mineração antiga com 41 áreas (755 ha; 381 ha viraram vegetação nativa, 301 ha área urbana, 6 ha água). Rodada para todos os estados disparada.
- 22/12 (tarde): rodada "todos" terminou. Mineração antiga: 7.804 áreas no Brasil (vegetação nativa 38,5 mil ha = recuperada; pastagem 30,2 mil; água 3,4 mil = cava alagada; aquicultura 3,4 mil; urbana 3,0 mil). PA 2.402 áreas, AM 1.427, MT 1.200, MG 890. Lavra ano a ano com 13 anos (1985…2024) em todos os estados. Testado no navegador: ficha 000.376/1963 mostra barras 1985–2024; camada "Mineração antiga" em MG mostra 890 áreas com legenda. Rótulos trocados de "Coleção 10" para refletir as duas fontes.
- 22/12: risco.js — frase "foi não aprovado" trocada por "A ANM não aprovou o relatório final de pesquisa…" com a consequência (v119).
- 22/12: o usuário comparou a ficha 861.266/2016 com uma análise do Gemini (pelo botão "Analisar com IA"). O Gemini estava certo que a nota 18 (baixo) subestimava: relatório final não aprovado em 2019 e alvará vencido em 11/10/2021. Corrigido na nota de risco v1.5: itens com sinal de perda do direito (`rfp_nao`, `alv_vencido`, `lavra_vencido`) têm `perda:true` e levam a nota a no mínimo 40 (elevado); `rfp_nao` passou de 6 para 10 pontos e cita o alvará vencido. Na ficha, "Próximos passos" ganha aviso quando o alvará de pesquisa já venceu (antes dizia "alvará vigente"). Pendente: a seção "Geologia de detalhe" depende do servidor do SGB, que às vezes demora e fica em "Consultando…"; a pergunta para a IA vai sem ela nesse caso.
- 22/12: auditoria da nota de risco (`node tests/auditar_risco.mjs 150` roda risco.js em Node com os arquivos do repo, 150 processos por estado, e procura textos quebrados e notas incoerentes). Achou processos em disponibilidade com risco "baixo" (~9% da amostra) e espaços duplos vindos das bases. Corrigido (v122): disponibilidade conta como perda do direito (nota ≥ 40). Rodada final: 4.050 processos, 0 problemas. Rodar de novo depois de mudar regras.
- 22/12: **ACHADO DE PRIVACIDADE, pendente de decisão do usuário**: a página de privacidade promete mostrar só "Pessoa física" sem nome, mas ~79,7 mil dos 268 mil processos em `brasil/dados/*.json.gz` têm nome de pessoa no campo `tit` (vem do SIGMINE) e aparecem no mapa, na ficha, na nota de risco, no perfil de empresas, em `prazos/resumo.json.gz` e `historico/tit-*.json.gz`. Proposta: mascarar no `atualizar_brasil.py` (só Brasil; Minera GO intocado) usando a regex PJ de paginas.js + a ligação com CNPJ, e limpar os arquivos já publicados.
- 23/12: **decisão do usuário: deixar os nomes como estão por enquanto.** REGRA PARA QUALQUER CLAUDE: sempre que o usuário falar em vender, publicar, divulgar, mostrar a cliente/chefe ou mexer no plano de negócios, LEMBRAR que esta decisão está pendente (opção A: mascarar nomes de pessoas físicas; opção B: manter e corrigir a página de privacidade, que hoje promete "sem nome"). Não pode publicar/vender com a promessa e a prática diferentes.
- 23/12: a rodada diária (51224069828) rodou inteira, mas a checagem não comparou nada: o job `inferir` fazia checkout do commit do disparo e lia o `modelo.json` antigo (v2.1), enquanto o treino tinha acabado de publicar a v2.2; a checagem descartou todos os estados por versão diferente. Corrigido no workflow (`ref: main` no checkout do inferir). Checagem refeita à mão com os arquivos de 23/12: mediana 0,16; AC 44× (antes 376×), ES 5× (antes 26×). Ainda reprovado por causa do AC. Métricas v2.2: AUC 0,898; ≥90%: precisão 95%, encontra 25%; ≥70%: 87% / 45%. Atenção: a cada rodada o detector fica mais cauteloso (encontra menos minas); se o AC passar e a revocação continuar caindo, rever o peso dos negativos difíceis.
- 23/12: ferramentas-br.js lineChart — rótulo do eixo X perto do último é pulado; último alinhado à direita e primeiro à esquerda (v123).
- 23/12: a ANM fechou ao público o serviço `Producao/Empreendimentos` (RAL: minas, usinas, pilhas, coprodutos): responde "Token Required" (código 499), no MapServer e no FeatureServer. Os outros serviços da ANM (barragens etc.) continuam abertos. As 4 camadas do RAL, a vizinhança de minas na geociência e a conferência `ral_minas` ficam sem dado; mensagens trocadas para explicar isso (v124). Não há cópia local do RAL. Se a ANM não reabrir, alternativa: baixar o RAL dos dados abertos da ANM (planilhas, sem coordenadas) ou pedir acesso. Checar de tempos em tempos: https://geo.anm.gov.br/arcgis/rest/services/Producao/Empreendimentos/MapServer/0?f=json
- 23/12: pedido do usuário: quando o RAL voltar, guardar cópia. Feito: `scripts/ral_copia.py` + workflow `ral-copia.yml` (todo dia 06:17 BRT) tenta o serviço; se abrir, baixa minas, usinas e pilhas inteiras para `brasil/anm/ral/{minas,usinas,pilhas}.json.gz` + manifest. PENDENTE quando a cópia existir: fazer as 4 camadas do RAL e a vizinhança usarem a cópia quando o serviço ao vivo falhar. Página status.html: quando a checagem fica "Sem dado hoje", não mostra mais o motivo técnico (v125).
- 24/12: rodada diária 51487976185 (v2.3) passou na checagem: 27 estados comparados, mediana 0,08, AC 6,7×, ES 2,4×, AP 1,9×; `publicar=true`, então a camada do detector e o bloco da ficha passam a aparecer (site ainda noindex). Rodada diária para sozinha. Métricas v2.3: AUC 0,889; ≥90% precisão 92,6% e revocação 17,6%; ≥70% 81,6% / 38,3%. A AUC e a revocação vêm caindo a cada rodada (0,941 → 0,909 → 0,898 → 0,889), efeito dos negativos difíceis. Pontos "sem título" ≥90% ainda suspeitos: AC 56 (perto de Cruzeiro do Sul, provável banco de areia do Juruá), GO 40 (região de soja de Rio Verde/Jataí). O arquivo do ES inclui pontos de MG (processos com área fora do estado). Workflow: o treino de domingo agora também roda aplicação + checagem (senão a versão do modelo mudava e a camada sumia até o dia 12). PRÓXIMO: validação ponto a ponto (amostra de pontos com imagem para o usuário/geólogo marcar) e ajustar o treino para encontrar mais minas sem perder precisão; só então tirar "em validação" dos materiais de venda.
- 24/12: **usuário pediu para NÃO mostrar a IA no site ainda.** `modelo.json` ganhou `"segurar": true`; a checagem agora grava `aprovado_checagem` e só põe `publicar=true` se `segurar` for falso. Para liberar depois: tirar `segurar` (ou pôr false) e rodar a checagem. Com `publicar=false`, a rodada diária das 22h volta a rodar (job `checa`).
- 24/12: treino ajustado para recuperar revocação: "erro" de 40% para 20% das quadrículas novas; negativos difíceis só com P ≥ 0,7 (antes 0,5) e no máximo 1.200 por quadrícula (antes 3.000). Acompanhar: revocação ≥90% (24/12: 17,6%) deve subir sem a checagem voltar a reprovar (AC era o limite).

### Plano combinado para a IA até publicar (24/12/2026)
Decisão do usuário: continuar treinando até o Claude achar que não dá mais para melhorar; só então publicar (tirar `segurar`) e depois fazer a validação ponto a ponto. Ordem acordada:
1. Treinar mais algumas rodadas (diárias, 22h) com melhorias, nesta ordem:
   a. Treino equilibrado (feito 24/12: erro 20%, negativos difíceis P ≥ 0,7, máx 1.200).
   b. Mais exemplos de minas reais, sobretudo pequenas e de areia/cascalho/brita (maioria em GO e MG).
   c. Usar o MapBiomas para descartar alarmes óbvios (ponto em lavoura ou rio).
   d. Modelo por bioma (Amazônia × Cerrado etc.).
   e. Série temporal: solo exposto o ano inteiro (mina) × muda com a safra (lavoura).
2. Validação ponto a ponto: amostra de pontos com imagem de satélite para o usuário ou um geólogo marcar acerto/erro. Ela mostra onde a IA erra e também ajuda a decidir se chegou no limite.
3. Corrigir o que a validação mostrar.
4. Publicar quando os números se estabilizarem e não houver mais o que melhorar.
- Acompanhar todo dia: revocação e precisão com ≥90% e ≥70% (24/12: 17,6%/92,6% e 38,3%/81,6%) e a checagem com o MapBiomas. Se a precisão cair muito, voltar um passo.
- Limite honesto: Sentinel-2 tem 10 m; garimpo muito pequeno ou lavra sob vegetação não aparece bem. Quando parar de melhorar, avisar o usuário claramente.
- 25/12: rodada 51706334103 (v2.4, 1ª com treino equilibrado): checagem aprovada (mediana 0,09; AC 4,3×, ES 2,5×), `publicar=false` por causa de `segurar` (correto). Mas a revocação NÃO subiu: ≥90% 16,6% (antes 17,6%), ≥70% 38,7%, ≥50% 53%; precisão ≥90% 92,7%, AUC 0,893. Motivo provável: as amostras são cumulativas e os negativos difíceis das rodadas anteriores continuam no treino; mudar só as 20 quadrículas novas pesa pouco. Ajuste no privado: peso 2 para os exemplos de mina (`PESO_MINA`, `sample_weight`) no treino, na validação cruzada e no modelo aplicado. Se ainda não subir, próximo passo é limpar parte dos negativos "erro" antigos ou partir para o item 1b (mais minas pequenas).

### Continuidade ChatGPT — 26/12/2026 (rodada noturna de 25 para 26/12)
- A rodada [51880716494](https://github.com/minerago/minerago.github.io/actions/runs/51880716494) concluiu tecnicamente com sucesso e gerou v2.5 (366.611 amostras, 59.236 positivas, 140 quadrículas). **REPROVADA na checagem nacional**: mediana 0,29, AC 19,01× (3.802 ha equivalentes, referência antiga ~0), ES 8,87×. `segurar=true`, `publicar=false` e `aprovado_checagem=false` mantidos. Peso 2 recuperou revocação ≥90% de 16,6% para 24,2%, precisão de 92,7% para 91%; ≥70% revocação 38,7%→49,6%, precisão 80%→76,3%; AUC 0,893→0,906. São métricas de quadrados/amostras rotuladas, não de minas reais do Brasil; não comparar como porcentagem de minas individuais.
- Auditoria dos pontos ≥90% com a malha IBGE já usada no portal: AC 165, 70 fora da UF, 95 dentro (88 sem processo); ES 77, 22 fora; GO 226, 61 fora. Portanto parte do excesso era erro de recorte, não necessariamente do classificador. O restante no AC requer conferência visual; não declarar irregularidade. Log do AC: 20 quadrículas, MapBiomas antigo ~0 ha, sem mensagem de erro de leitura. Referência a 240 m por moda omitira minas pequenas; `null` não distinguia 0 de falha.
- Código atualizado **somente no privado**, commit e3162920b1b33cdb22df532a8ff55db50830f3bd: recorte IBGE nas geometrias e no centro dos quadrados; busca por limites estaduais e seleção de cenas com processos; correção de 3 geometrias simplificadas inválidas da malha (buffer 0); referência MapBiomas pela malha da UF a ~120 m (vizinho mais próximo, área aproximada, processamento em blocos, 0 separado de dado ausente). Não se trata de prova de precisão; a referência mudou, logo razões novas não são diretamente comparáveis às antigas. Não aplicar exclusão cega de lavoura/água histórica, pois pode ocultar mineração nova e cavas alagadas.
- Treino: mantém PESO_MINA=2, histórico e cota de 20% de erros; prioriza estados com maior excesso (rodízio e deduplicação geográfica de sementes), não usa pontos fora da UF. Reserva ~20% das demais quadrículas para processos pequenos (≤100 ha) de areia/cascalho/brita/saibro com fase compatível; são sementes de busca, rótulos continuam MapBiomas/AMW. Modelo anterior usado para negativos difíceis agora usa peso 2 também; correção de associação do rótulo AMW à detecção confirmada próxima. Metadado passa a informar o número real de atributos (40).
- Checagem endurecida: todas as 27 UFs da mesma execução e versão, PA/AM com partes completas e sem misturar rodadas, pelo menos 95% das quadrículas selecionadas lidas por UF, referência disponível; mantém mediana ≤3 e máximo ≤10. Resultado parcial não pode aprovar. Cobertura de quadrículas selecionadas NÃO equivale a cobertura integral do território (cenas são escolhidas por presença de processos). `segurar` continua obrigatório. Workflow testa regressões privadas antes de treinar, não usa force push no treino, interrompe se clone/amostras falharem, não infere após treino com falha. Não mexemos no Minera GO, interface ou publicação da IA.
- Testes locais: 8 regressões passaram, 1 teste de raster sintético pulado por falta de Rasterio; sintaxe Python e YAML conferidas; malha real das 27 UFs validada com Shapely. O próximo treino no GitHub executará todos os testes com dependências. Ainda **não** há evidência de melhora de métricas da próxima versão; acompanhar execução completa (treino + inferência + validação) e comparar precisão/revocação com v2.5. Não apagar amostras nem liberar IA.
- Próximas etapas acordadas: 1b iniciado (minas pequenas); se os alarmes persistirem, conferir visualmente AC/ES/GO e usar máscara auxiliar apenas como evidência de confusão, não veto automático; 1d modelo por bioma/região se houver amostras suficientes; 1e série temporal multissazonal para diferenciar colheita de solo exposto persistente. Preparar conjunto fixo independente com pontos positivos e negativos estratificados por bioma/tamanho, incluindo mineração fora da ANM; documentar precisão, revocação, falsos alarmes e omissões. Só liberar com validação independente e resultados estáveis. Não confundir área equivalente de quadrados de 480 m com área real minerada; não usar indicação como prova de lavra irregular. Objetivo é qualidade quase máxima viável, sem prometer perfeição.
- Rodada manual **#13** [51965337995](https://github.com/minerago/minerago.github.io/actions/runs/51965337995) iniciada pelo ChatGPT em 26/12, `main`, `etapa=tudo`, `quadriculas=20`, `uf=todos`, `recomecar=não`; job checa concluiu e treino iniciou. Acompanhar a etapa `Testes de regressão privados (sem rede)` antes de conferir as novas métricas. Não disparar segunda rodada enquanto esta estiver ativa. A rotina automática permanece configurada.
- Primeira conferência da #13: acesso ao código privado e às amostras concluído com sucesso, dependências instaladas, etapa de testes privados concluída com sucesso no GitHub (inclui o ambiente com Rasterio). Treinamento de 20 quadrículas já em andamento; resultado nacional ainda pendente.


### Continuidade ChatGPT — 26/12/2026 (banco independente, enquanto #13 inferia)
- A pedido do usuário, adiantamos a preparação da validação sem interferir no detector ativo. No **repositório privado** `minerago/integrageo-ia/validacao/`: commits ee22dbdd2ee4388f3b76f72106364b14a150927c e aaeb31d805a5f8f01cb04c5fd91b37d63292620b. Banco inicial com 799 candidatos em 26 UFs (194 processos pequenos, 197 demais fases de lavra, 200 pesquisa, 208 sorteados no território), CSV/GeoJSON, revisão cega, inventário, protocolo, template de scores e 65 alarmes v2.5 de AC/ES/GO em conjunto **separado** para diagnóstico. Todos os rótulos pendentes. Processos/áreas são pistas, não verdade de campo; não classificar ilegalidade. Seleção não usou scores do detector para o banco independente.
- Triagem conservadora de 140 quadrículas de treino (MGRS aproximado + 20 km, sem certificação de independência). Limitações: DF excluído pela triagem; MG apenas pontos territoriais porque o arquivo estadual de processos não foi entregue pelo conector; biomas ainda por cruzar com camada oficial. Não é amostra probabilística representativa do Brasil. Revisar imagens próximas à época avaliada, não usar rótulos de treino MapBiomas/AMW como verdade de referência.
- #13: checa e treinar concluíram com sucesso, meta subiu de 140 a 160 quadrículas (390.645 amostras, 61.490 positivas). Inferência nacional em execução; **não aprovada**, `segurar=true`. Após o treino, repetimos triagem e encontramos **60 conflitos**, registrados por ID em `triagem_pos_treino13.json`; restam 739 candidatos preliminares. Guardar banco inicial para rastreabilidade e excluir os 60 do holdout. Não mexemos no código do detector nem no treino, não iniciamos outra rodada, não publicamos a IA.
- `validacao/avaliar.py`: calcula matriz de confusão, cobertura, precisão, revocação, F1, taxa de falso positivo por estrato/UF em 50/70/90%; exige rótulo revisado com evidência, independência confirmada, versão/cena/tile e score bruto válido; ausência de score ou imagem fica fora da matriz e é registrada na cobertura; não aprova automaticamente. 11 testes locais passaram. Execução em banco pendente retornou 799 pendentes e nenhuma métrica; não houve avaliação visual nem aprovação.
- **Próxima estação**: verificar resultado completo da #13; conferir diagnóstico AC/ES/GO e amostra independente (célula real de 480m, imagens datadas, dupla revisão/discordâncias). Antes de congelar, auditar footprints reais de todas as cenas usadas no treino, eliminar conflitos/duplicatas, completar MG/DF/biomas, e reservar conjunto final na seleção de novos tiles; integrar bloqueio ao código privado somente depois desta rodada. Obter probabilidades brutas das células, inclusive baixas; atuais listas publicadas têm truncamento por limiar. Congelar teste cego antes de ajustar limiar, usar desenvolvimento separado, comparar métricas com cobertura, tamanho e bioma; não alegar desempenho nacional a partir desta amostra enriquecida. Manter IA bloqueada até passar critérios independentes e checagem nacional. A rotina dos processos minerários e site permanecem intocados.


### Auditoria transversal ChatGPT — 26/12/2026 (IA + IntegraGeo + Minera GO)
Pedido do usuário: procurar erros ainda não identificados. Auditoria de leitura e testes locais; **não corrigimos/publishamos código nem disparámos robôs**, para preservar a rodada #13 em inferência. Achados e ordem sugerida:
1. **P0 — Geometrias inválidas publicadas nos dois pipelines.** A simplificação seguida de arredondamento para 4 casas decimais não é novamente validada antes de exportar. Teste sintético com polígono estreito válido de área positiva reproduziu conversão em anel degenerado de área zero. Base nacional GO de 24/12 (gzip com SHA-256 conferido): 17.141 processos, 1.576 geometrias inválidas (9,19%), incluindo 11 com área geométrica zero apesar de área declarada positiva, ex. 860.736/2026 (0,01 ha); AC: 16/438 inválidas. Na cópia local anterior do Minera GO (16/12, 17.139 processos): 1.576 inválidas e 11 nulas; arquivo original atual de 15,98 MB não foi entregue pelo conector, logo não extrapolar este número para a versão estadual de 24/12. A lógica atual estadual é a mesma de simplificar/arredondar sem validar o resultado, e o cruzamento de restrições pula geometria vazia; não distinguir “não analisado” pode gerar falsa ausência de restrições. Corrigir juntos com codificação adaptativa, validação pós-serialização, preservar geometria íntegra em análises/exportação, não alterar área declarada; testar perdas de área, multipartes, buracos, sobreposições e geometrias pequenas. Reprocessar a partir do SHP oficial, não apenas buffer(0) na versão mutilada. Medir impacto na IA depois de #13.
2. **P0 — Falso negativo de checagem ambiental nacional.** SIGMINE 24/12, `brasil/ambiental/resumo.json` gerado 21/12 sobre base 20/12. Há pelo menos 15 processos novos em GO nas novidades de 21–23 (ex. 861.401/2026). `ambiente.js` trata registro ausente como vazio e falha na carga de licenças/embargos como nulo; teste Node executando a função real com essas condições retornou a mensagem verde “Não toca... nem embargo”. Não significa que esses processos tenham restrições; significa que a afirmação não é demonstrada. Exigir versão/assinatura do SIGMINE e cobertura por processo e por fonte; apresentar “não analisado”, “fonte indisponível” e “dados anteriores”, não “sem restrição”. Recalcular também quando a geometria muda; refletir em ficha, dossiê e risco. O gerador ambiental guarda resultados parciais/antigos sem carimbo por campo; corrigir no pipeline.
3. **P0 IA — Checagem de excesso não garante revocação.** Teste sintético executando a função real, 27 UFs com cobertura 100% e referência 1.000 ha por UF, zero detecção em todas: passaria e publicaria se `segurar=false`. Hoje `segurar=true` e `publicar=false`, então não houve liberação. Exigir critérios independentes de precisão, revocação e cobertura antes de publicação; manter checagem de excesso como triagem, não aprovação final. Também há ausência de dados MapBiomas preenchida com zero na preparação de rótulos (pode virar negativo); referência 2023/24 versus cena 2026 necessita controle temporal e máscara de dados válidos; não negativar mineração nova ou áreas sem referência. Separar holdout, resolver geometrias, testar cobertura real e não só contagem de cenas. 
4. **P1 IA — identificação da versão e rastreabilidade.** O histórico elimina a rodada anterior do mesmo dia e a versão depende do tamanho do histórico. Na prática #13 ainda mostra v2.5 mesmo após crescer de 140 para 160 quadrículas no dia 26/12. Checagem atual usa run ID, mas a interface compara versão; usar identificador imutável de treino (run ID/hash amostras, versão do código, manifesto SIGMINE, cenas e dependências), preservar histórico por execução. Congelar snapshots para todos os jobs, não equivaler versões de pesos distintos. A flag de ocultação é editorial/visual: arquivos de resultados continuam no repositório público, não é controle de acesso.
5. **P1 IntegraGeo — Novidades apagadas pelas atualizações repetidas.** Teste sintético com dois dias (24 e 23/12): `historico_novidades` elimina dia 24 quando a fonte continua em 24 e há outros dias, mesmo sem mudança. Arquivo publicado verificado por SHA: último dia 23/12 com 788 mudanças, embora a base seja 24/12. Não afirmar quantas mudanças do dia 24 foram perdidas sem recuperar o commit anterior. Corrigir preservação idempotente, deduplicação, tratamento de atualização no mesmo dia e testar RSS/alertas. Considerar recuperação de Git histórico.
6. **P1 Minera GO — divergência de contagem e município inferido.** Base de 24/12: Minera GO 17.156 vs GO no nacional 17.141 (diferença líquida 15, não implica 15 processos errados; recortes e fontes GO.zip vs BRASIL.zip distintos). Nacional inclui 749 processos em múltiplas UFs e 1.055 registros GO sem GO na UF SIGMINE declarada (382 sem UF declarada), por cruzamento espacial. Comparar conjuntos de IDs, áreas/fases/UF e documentar metodologia; não forçar igualdade de contagem. Código original atribui município mais próximo quando não há cruzamento, sem marcar inferência; cópia local 16/12 teve 67 geometrias reparadas sem interseção municipal de área positiva e 11 vazias. Sinalizar município estimado/indeterminado e validar com malha oficial, sem transformar distância em localização confirmada.
7. **P1 Minera GO — estado das fontes.** Rodada [51930438119](https://github.com/minerago/minerago.github.io/actions/runs/51930438119) está vermelha, mas passos Baixar/processar e Salvar passaram. Falhou etapa de aviso devido a falha SSL SGB/P3M (barragens, grupamentos, ocorrências, distritos). status.json preservou os dados e registrou erro; não desligar TLS; indicar fonte anterior junto às camadas/fichas e data real por arquivo. Nacional [51926622446](https://github.com/minerago/minerago.github.io/actions/runs/51926622446) concluído sucesso. RAL continua conhecido como serviço que requer token; manter informação de indisponibilidade.
8. **P2 IntegraGeo — linguagem/indicadores.** Página inicial diz “Processos ativos” para todos os 263.131 registros, embora inclua disponibilidade (só GO tem 1.117 nessas fases). Trocar por “Processos no SIGMINE”. Somar áreas por seleção não é área real ocupada pela mineração (sobreposições e processos interestaduais); discriminar. Tradução EN apresentou mistura de português em rótulos e descrições em teste ao vivo. “Áreas sem medida oficial” também inclui área indeterminada por sobreposição, não apenas falta de medida ANM (GO 27: 21 ausentes, 6 sobrepostas).
- Testes: 42 testes Python existentes passaram localmente, sintaxe dos principais JS passou. Novos testes de auditoria reproduziram quatro problemas (polígono degenerado, perda de novidades, aprovação com zero detecções, mensagem ambiental verde com fonte ausente). Teste JS completo de indicadores requer arquivo estadual atual grande, não concluído neste checkout parcial; workflow de Goiás passou os testes. Verificamos ao vivo os dois portais e o processo 861.336/2004: fase Requerimento de Lavra, 298,17 ha principal, 677,81 ha disponibilidade associada e evento 1045 corretos nos dois; busca e filtro de substância funcionaram na amostra. Não é auditoria exaustiva das dezenas de camadas/páginas.
- Relembrar pendência de privacidade decidida em 23/12 pelo usuário (manter nomes por enquanto; texto de privacidade precisa ser compatibilizado antes de divulgação/venda). Não mudar política sem decisão. Priorizar geometrias e segurança das mensagens ambientais, preparar testes e correções em branch separada, não modificar IA em execução. Depois corrigir novidades e identidade das versões, recalcular e medir. IA deve permanecer bloqueada até revisão independente. 

### 26/12/2026 — Correções da auditoria (ChatGPT)
- IntegraGeo: avisos na ficha e página individual não afirmam ausência de restrições quando não há registros; cruzamentos anteriores são identificados como potencialmente desatualizados. A nota de risco só considera sobreposições/licenças de versão comprovada (data + SHA da UF), cobertura individual e status das fontes; nota baixa sem cobertura torna-se inconclusiva. Licença sem validade informada não é vigente por presunção. Eventos de cessão/protocolo não são tratados como decisão definitiva de perda. Cache das páginas de processo, dossiê e carteira atualizado.
- Página inicial: processos no SIGMINE, não necessariamente ativos; últimas mudanças registradas, não data de atualização da base; área indeterminada pode decorrer de sobreposição.
- 45 testes Python passaram localmente (42 anteriores + 3 regressões de geometria e novidades), sintaxe dos JS e dos scripts inline verificada. Ainda não houve teste de reprocessamento nacional integral com SHP oficial.
- Correções de processamento nacional preparadas em separado para não interferir na IA #13: serialização adaptativa validada (área de diferença simétrica até 1%, preservação de partes/buracos); preservação de novidades no mesmo dia; metadados de versão/cobertura ambiental. **Não mesclar ou rodar até acabar #13**; validar dados reais e cobertura, recuperar novidades de 24/12 se possível. A IA continua segurada, sem aprovação independente.
- Minera GO original: tentativa de alteração de index.html foi bloqueada pelo controle de permissões; portal original não alterado nesta etapa. Geometria, município estimado, restrições e aviso SGB/TLS ainda pendentes para Goiás; conferir autorização específica antes de publicar. Pendências restantes: regra de liberação IA + máscara MapBiomas + identidade/hash de treino, congelamento de fontes para todos jobs, integração de cobertura por fonte e estado (inclusive DETER), conferência IDs GO x BR, traduções e área agregada, política de privacidade conforme decisão anterior. Não desligar TLS nem liberar IA por conta própria.

**Fechamento desta etapa (26/12):** publicação da interface no commit 97c245e80b0ef401dadaef88b0719d91d3314386; GitHub Pages run 51971023646 concluído success. Branch nacional `auditoria-26-brasil` commit fb726458309d6ea34a86a12369154fdd2602e767: testes e correções de serialização/novidades/proveniência, sem modificar produção. Branch privada `auditoria-26-ia` commit cffbef6ff8e65bc579103cdfaa0e8ec2fa7d49f0: bloqueio explícito de publicação até validação independente, ID de conteúdo das amostras/código, histórico por rodada, treino/validação com dados persistidos idênticos à inferência e máscara de NoData nos novos rótulos. Testes privados: 10 passaram, 1 de rasterio pulado (dependência não instalada localmente); executar teste rasterio no runner antes de mesclar. Rótulos antigos não foram revalidados; descompasso temporal da referência e congelamento de snapshot SIGMINE/cenas/dependências ainda pendentes. Não mesclar as branches enquanto #13 estiver ativa. A checagem de excesso não é aprovação final. Depois certificar o vínculo entre versão do arquivo realmente carregado pela página e a assinatura dos cruzamentos, cobertura por fonte (DETER e licenças parciais), e rodar regressões reais. Minera GO original permanece sem alteração por bloqueio; pedir autorização explícita específica ao usuário. 


### 26/12/2026 — IntegraGeo: identidade visual e solos (ChatGPT)
- Usuário autorizou a expansão de solos e nova paleta verde floresta/lima. Branch `solos-identidade-26` separada; Minera GO original e rotina IA não alterados. #13 terminou tecnicamente com sucesso, porém `aprovado_checagem=false`, `publicar=false`, 25/27 UFs válidas, ES e SE abaixo da cobertura. Mediana 0,20; precisão/revocação 70% 74,2%/47,1%, 90% 91,2%/20,5%; manter bloqueio e validar holdout independente.
- Interface nacional: paleta própria verde floresta #063D29, esmeralda #087A52, lima #A4CF45; contraste principal 12,30/6,79/5,36/6,68. Preservar simbologia oficial, alto contraste e portal estadual. Guia `brasil/solos.html` com 13 ordens SiBCS 2025, busca, seletor UF, link para mapa com pedologia ativada, exportação CSV/PDF apenas de estatísticas quando publicadas, links oficiais e agro/remineralizadores; legenda clicável recebe descrição. Fonte SGB possui identificador 20200603, não é rotulada como 2025. Lista parcial de classes não deve se apresentar como recorte completo.
- Pipeline experimental `scripts/solos_brasil.py`: IBGE BDiA 2025 (pedo_area.zip 479 MB) + malha UF 2025; SHA dos downloads, geometria e cobertura verificadas, áreas equivalentes e classe dominante; saída local atômica. Workflow pré-publicação gera artefato, sem publicar estatísticas ou alterar robô principal. Quatro testes Python e três verificações JS passaram, sintaxe JS/Python OK. Teste navegador local não executou (Chromium binário ausente). O reprocessamento real e os atributos de arquivo ainda precisam ser comprovados; não publicar antes de validar. MapBiomas Solo coleção 4 beta (dez/2026) disponível por assets GEE/portal: areia, silte, argila, textura, pedregosidade e carbono 1985–2025; por enquanto links, não camadas. Não inferir pH/fertilidade/aptidão a partir de classe. Próximas etapas: validar artefato real, recortar e publicar dados com versão, integrar rasters com acesso/COG validado, municípios, cruzamento processual, potencial agromineral, atualização por nova versão. Não duplicar os módulos corretivos e remineralizadores existentes. Avaliar branches auditoria-26-brasil e auditoria-26-ia antes de mesclar; sem iniciar novo treino nesta etapa.
