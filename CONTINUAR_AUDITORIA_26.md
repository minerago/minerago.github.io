# Continuação da auditoria — 26/12/2026

Registro complementar público, sem informações pessoais ou operacionais privadas.

- Minera GO: correções publicadas no código de Goiás, com validação pós-serialização das geometrias, tratamento de município sem interseção positiva, cobertura individual das restrições e datas/avisos de fontes SGB. O robô de Goiás foi acionado para reprocessar a base oficial, com proteção da base anterior em caso de falha.
- Testes locais: 44 testes Python aplicáveis ao código de produção de Goiás e teste JS de indicadores/exportação com uma cópia anterior da base. Testes do robô usam o checkout atual. O reprocessamento real precisa ser confirmado.
- IntegraGeo: rótulo da soma de áreas declaradas distingue sobreposição, áreas interestaduais e área efetivamente minerada; correções de tradução PT/EN/ES nos novos avisos, indicadores e página inicial; periodicidade das fontes explicada.
- Pendências: validar processamento nacional e recuperar histórico de novidades sem alterar a base durante a rodada em andamento. Conferir diferenças GO x BR com datas e critérios equivalentes, sem forçar contagens. Testar fontes ambientais e cobertura por estado; revisar traduções das demais páginas. Detector segue em validação e não deve ser publicado antes de avaliação externa independente.

O documento de continuidade principal não foi alterado nesta etapa devido à proteção de conteúdo potencialmente sensível. Este registro é complementar.

## Resultado do reprocessamento e da recuperação

- Goiás: commit de correções 0d2341203554067a457f28a33228bac78b94cb80. GitHub Actions 51973319538: testes, processamento e gravação bem-sucedidos. A etapa de aviso ficou vermelha porque a consulta SGB/P3M falhou na verificação do certificado TLS. Mantidos arquivos anteriores; SIGMINE, restrições, CFEM, licenças e feeds registrados como OK. Base ANM 24/12/2026: 17.156 processos, 27 áreas indeterminadas, 64 municípios não confirmados; 17.156 geometrias avaliadas no cruzamento, 6.491 processos com algum registro de restrição/vizinhança. A ausência de registro não prova ausência de restrição legal. Não desativar TLS.
- IntegraGeo: ajustes de interface publicados (commit 65e4d915e72de16b0799b642d0da29e805c8143b, GitHub Pages sucesso).
- Histórico: recuperado o dia 24/12, 472 mudanças — 36 novas, 3 fases, 1 titular, 430 eventos, 2 saídas. SHA do arquivo histórico conferido contra manifesto de 25/12. Restauração idempotente preparada na branch nacional de auditoria, sem alterar arquivos nacionais em produção enquanto há processamento em curso.
- Comparação GO/BR preparada no processamento nacional: relatório por ID, fases, áreas, UFs declaradas, múltiplas UFs e datas, sem forçar igualdade. Testes sintéticos passaram, falta executar sobre bases atuais de mesma data após reprocessamento nacional. 49 testes Python locais (incluindo os da branch nacional) passaram; JS Goiás e sintaxe nacional verificados.
- Próxima etapa: concluir a rodada em andamento, revisar os resultados e a validação independente, só então aplicar alterações de processamento nacional. Permanecem as fontes externas indisponíveis e a revisão geral das traduções/coverage ambiental.
