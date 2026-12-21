/* Rota tecnológica: caminho de cada substância da mina até o uso final (etapas qualitativas, sem números de mercado).
   Para participação do Brasil no mundo, a página aponta o USGS (Mineral Commodity Summaries), que publica os números a cada ano. */
(function () {
  'use strict';
  const R = [
    [/NI[OÓ]BIO/i, ['Minério com pirocloro', 'Concentração (flotação)', 'Concentrado de nióbio', 'Ferronióbio e óxido de nióbio', 'Aço microligado, superligas, baterias e ímãs'], 'Aço de carros, pontes, gasodutos e turbinas de avião.'],
    [/COBRE/i, ['Minério sulfetado ou oxidado', 'Britagem, moagem e flotação', 'Concentrado de cobre (ou lixiviação)', 'Fundição e refino eletrolítico: catodo', 'Vergalhão, fio e cabo', 'Energia, motores, eletrônicos e construção'], 'O fio elétrico é o maior uso do cobre.'],
    [/FERRO/i, ['Minério de ferro (hematita, itabirito)', 'Britagem, peneiramento e concentração', 'Granulado, sinter feed e pellet feed', 'Pelotização', 'Alto-forno ou redução direta: ferro-gusa', 'Aciaria: aço'], 'Aço para construção, carros, máquinas e embalagens.'],
    [/OURO/i, ['Minério aurífero ou aluvião', 'Moagem, gravimetria e lixiviação', 'Bullion (ouro impuro)', 'Refino', 'Barras, joias, eletrônicos e reserva dos bancos centrais'], 'O ouro de garimpo deve ser vendido a instituição autorizada pelo Banco Central.'],
    [/L[IÍ]TIO/i, ['Pegmatito com espodumênio', 'Concentração (meio denso, flotação)', 'Concentrado de espodumênio', 'Conversão química', 'Carbonato ou hidróxido de lítio', 'Cátodos e baterias de carros elétricos'], 'A conversão química costuma ser feita fora do país; é onde fica a maior parte do valor.'],
    [/N[IÍ]QUEL/i, ['Minério laterítico ou sulfetado', 'Pirometalurgia ou lixiviação ácida', 'Ferroníquel, mate ou intermediário', 'Refino: níquel metálico ou sulfato', 'Aço inoxidável e baterias'], ''],
    [/ALUM[IÍ]NIO|BAUXITA/i, ['Bauxita', 'Lavagem e beneficiamento', 'Refinaria (processo Bayer): alumina', 'Eletrólise (Hall-Héroult): alumínio primário', 'Chapas, perfis, latas e cabos'], 'A eletrólise consome muita energia elétrica.'],
    [/MANGAN[EÊ]S/i, ['Minério de manganês', 'Britagem e concentração', 'Minério granulado e fino', 'Ligas (ferromanganês, silicomanganês)', 'Aço e baterias'], ''],
    [/FOSFATO/i, ['Rocha fosfática (apatita)', 'Moagem e flotação', 'Concentrado fosfático', 'Ácido sulfúrico + ácido fosfórico', 'Fertilizantes (MAP, DAP, superfosfato)'], 'O Brasil importa a maior parte do fosfato que a agricultura usa.'],
    [/POT[AÁ]SSIO|SILVINITA/i, ['Silvinita (sal de potássio)', 'Dissolução e flotação', 'Cloreto de potássio (KCl)', 'Mistura NPK', 'Lavoura'], 'O Brasil importa a maior parte do potássio que usa.'],
    [/CALC[AÁ]RIO|DOLOM/i, ['Calcário ou dolomito', 'Britagem', 'Moagem', 'Calcário agrícola, brita, cal ou cimento (clínquer)', 'Correção do solo, construção e indústria'], 'O mesmo calcário pode virar corretivo agrícola, cal ou cimento, conforme a química.'],
    [/TERRAS RARAS|MONAZITA/i, ['Minério (argila iônica, monazita, carbonatito)', 'Concentração ou lixiviação', 'Concentrado misto', 'Separação química dos elementos', 'Óxidos e metais (neodímio, praseodímio…)', 'Ímãs permanentes: motores elétricos e turbinas eólicas'], 'A separação dos elementos é a etapa mais difícil e concentrada em poucos países.'],
    [/GRAFITA/i, ['Grafita natural', 'Moagem e flotação', 'Concentrado de grafita', 'Purificação e esferonização', 'Ânodos de bateria, refratários, lubrificantes'], ''],
    [/ESTANHO|CASSITERITA/i, ['Cassiterita', 'Gravimetria', 'Concentrado', 'Fundição', 'Estanho metálico: solda de eletrônicos e folha-de-flandres'], ''],
    [/AREIA|BRITA|CASCALHO|GRANITO|BASALTO|GNAISSE/i, ['Areia, cascalho ou rocha', 'Extração e britagem', 'Classificação por tamanho', 'Areia lavada, brita, pó de pedra', 'Concreto, asfalto, obras e remineralizador (pó de rocha)'], 'Agregado é pesado e barato: o frete limita o mercado a algumas dezenas de quilômetros.'],
    [/ARGILA|CAULIM/i, ['Argila ou caulim', 'Desagregação e beneficiamento', 'Argila preparada ou caulim branqueado', 'Cerâmica, papel, tintas, borracha'], '']
  ];
  window.IntegraRota = function (nome) {
    const it = R.find(([r]) => r.test(String(nome || '')));
    if (!it) return '';
    return '<section class="card" style="margin-top:18px"><h2>Da mina ao uso final</h2><div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0">' +
      it[1].map((t, i) => (i ? '<span aria-hidden="true" style="color:#9aa">→</span>' : '') + '<span style="background:' + (i === 0 ? '#f3e7d6' : i === it[1].length - 1 ? '#e3f1e8' : '#eef1f4') + ';border-radius:8px;padding:6px 10px;font-size:13px">' + t + '</span>').join('') + '</div>' +
      (it[2] ? '<p class="small">' + it[2] + '</p>' : '') +
      '<p class="mut small">Etapas típicas da cadeia. Produção mundial, reservas e participação do Brasil: <a href="https://www.usgs.gov/centers/national-minerals-information-center/mineral-commodity-summaries" target="_blank" rel="noopener">USGS, Mineral Commodity Summaries</a> (anual) e <a href="https://www.gov.br/anm" target="_blank" rel="noopener">publicações da ANM (Anuário Mineral)</a>.</p></section>';
  };
})();
