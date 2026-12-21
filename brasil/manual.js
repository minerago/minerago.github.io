/* Manual do minerador: o que fazer na fase em que o processo está. Resumo prático do Código de Mineração e das
   regras da ANM; prazos exatos estão no título e no Cadastro Mineiro, que prevalecem. */
(function () {
  'use strict';
  const ANM = '<a href="https://www.gov.br/anm" target="_blank" rel="noopener">ANM</a>';
  const F = [
    [/^REQUERIMENTO DE PESQUISA/, 'Pedido de pesquisa em análise',
      'A ANM ainda vai decidir se concede o alvará de pesquisa. A área fica reservada para este requerimento enquanto ele estiver em análise.',
      ['Acompanhar o Cadastro Mineiro e o Diário Oficial: a ANM pode publicar exigências, e quem não responde no prazo perde o pedido.',
        'Quando o alvará sair, a área passa a pagar a Taxa Anual por Hectare (TAH).',
        'Não se pode extrair minério nesta fase.'],
      'Alvará de pesquisa publicado ou pedido indeferido.'],
    [/^AUTORIZA[CÇ][AÃ]O DE PESQUISA/, 'Pesquisa autorizada (alvará vigente)',
      'O titular pode pesquisar a área dentro do prazo do alvará. É a fase de provar que existe uma jazida que vale a pena lavrar.',
      ['Pagar a TAH todo ano; atraso gera multa e pode levar à nulidade do alvará.',
        'Fazer os trabalhos de pesquisa (mapeamento, sondagem, análises, ensaios) com responsável técnico.',
        'Entregar o Relatório Final de Pesquisa antes do vencimento do alvará, ou pedir prorrogação com relatório parcial também antes do vencimento.',
        'Para tirar minério antes da concessão (amostras grandes, teste de mercado) é preciso Guia de Utilização da ANM e licença ambiental.'],
      'Relatório aprovado → direito de requerer a lavra. Relatório negativo ou não entregue → área volta a ficar livre ou vai para disponibilidade.'],
    [/^DIREITO DE REQUERER A LAVRA/, 'Relatório aprovado: hora de pedir a lavra',
      'A ANM aprovou a pesquisa e reconheceu a jazida. O titular tem um prazo, contado da aprovação do relatório, para requerer a concessão de lavra.',
      ['Montar o Plano de Aproveitamento Econômico (PAE): método de lavra, produção prevista, beneficiamento, investimento.',
        'Começar o licenciamento ambiental no órgão estadual (ou no Ibama, quando for o caso).',
        'Protocolar o requerimento de lavra dentro do prazo; perdido o prazo, a área pode ir para disponibilidade.'],
      'Requerimento de lavra protocolado.'],
    [/^REQUERIMENTO DE LAVRA GARIMP/, 'Pedido de lavra garimpeira em análise',
      'Pedido de Permissão de Lavra Garimpeira (PLG), regime para garimpo de ouro, gemas, cassiterita e outros minerais garimpáveis.',
      ['A PLG depende de licença ambiental: providenciar no órgão ambiental competente.',
        'Responder às exigências da ANM no prazo.'],
      'Permissão publicada ou pedido indeferido.'],
    [/^REQUERIMENTO DE LAVRA/, 'Pedido de lavra em análise',
      'A ANM analisa o PAE. A concessão só sai quando a licença ambiental de instalação for apresentada.',
      ['Obter a licença ambiental (prévia e de instalação) e entregar à ANM.',
        'Responder às exigências técnicas sobre o PAE no prazo.',
        'Enquanto não houver concessão, extrair minério só com Guia de Utilização.'],
      'Portaria de concessão de lavra publicada.'],
    [/^CONCESS[AÃ]O DE LAVRA/, 'Mina concedida',
      'O título de lavra foi outorgado. Agora as obrigações são de operação.',
      ['Iniciar os trabalhos dentro do prazo previsto na lei após a publicação da portaria e não interromper sem comunicar à ANM.',
        'Recolher a CFEM sobre o faturamento e entregar o Relatório Anual de Lavra (RAL) todo ano.',
        'Manter a licença de operação válida e atualizar o plano de fechamento de mina.',
        'Se houver barragem de rejeito, cadastrá-la e mantê-la em dia no SIGBM.'],
      'Fase final; o título vale enquanto houver lavra regular.'],
    [/^REQUERIMENTO DE LICENCIAMENTO/, 'Pedido de licenciamento em análise',
      'Regime simplificado para areia, cascalho, brita, argila para cerâmica vermelha, calcário para corretivo e outros minerais de uso direto.',
      ['Ter a licença da prefeitura (dono da terra ou autorização dele) e a licença ambiental.',
        'Responder às exigências da ANM no prazo.'],
      'Registro de licença publicado.'],
    [/^LICENCIAMENTO/, 'Lavra por licenciamento',
      'Extração autorizada no regime de licenciamento, ligado à licença municipal.',
      ['Manter válidas a licença municipal e a licença ambiental; o registro na ANM acompanha a licença municipal.',
        'Recolher a CFEM e entregar o RAL todo ano.'],
      'Renovar antes do vencimento da licença municipal.'],
    [/^LAVRA GARIMPEIRA/, 'Permissão de lavra garimpeira',
      'Garimpo autorizado pela ANM, por prazo determinado e renovável.',
      ['Manter a licença ambiental válida e recuperar a área lavrada.',
        'Recolher a CFEM; o ouro deve ser vendido a instituição autorizada pelo Banco Central.',
        'Pedir renovação antes do vencimento.'],
      'Renovação ou fim da permissão.'],
    [/REGISTRO DE EXTRA/, 'Registro de extração',
      'Regime exclusivo de órgãos públicos para retirar material de uso imediato em obras públicas, sem venda.',
      ['Usar o material só na obra pública indicada.', 'Manter a licença ambiental válida.'],
      'Fim da obra ou do prazo.'],
    [/DISPONIBILIDADE/, 'Área em disponibilidade',
      'A ANM retomou a área e vai oferecê-la de novo, normalmente em leilão ou oferta pública.',
      ['Ver o edital na página de leilões da ANM e o mapa de leilões do IntegraGeo.'],
      'Nova titularidade após o leilão.']
  ];
  window.IntegraManual = function (fase) {
    const f = String(fase || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const it = F.find(([r]) => r.test(f) || r.test(String(fase || '').toUpperCase()));
    if (!it) return '<h2>Próximos passos nesta fase</h2><p class="mut">Fase sem roteiro no IntegraGeo. Consulte o Cadastro Mineiro na ' + ANM + '.</p>';
    return '<h2>Próximos passos nesta fase</h2><p><b>' + it[1] + '.</b> ' + it[2] + '</p><ul class="pplist">' + it[3].map(x => '<li>' + x + '</li>').join('') + '</ul>' +
      '<p class="small"><b>Próxima etapa:</b> ' + it[4] + '</p><p class="mut small">Resumo prático das regras do Código de Mineração e da ' + ANM + '. Prazos e exigências deste processo estão no título e no Cadastro Mineiro, que prevalecem. Não substitui orientação de geólogo ou advogado.</p>';
  };
})();
