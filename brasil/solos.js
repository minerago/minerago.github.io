/* SiBCS 2025 (Embrapa), resumos próprios; não são diagnóstico agronômico. */
(function(root){'use strict';
const items=[
['Argissolos','Aumento de argila em subsuperfície; drenagem e fertilidade variáveis.','#16844a'],['Cambissolos','Desenvolvimento pedogenético incipiente; profundidade e relevo variáveis.','#b4a36d'],['Chernossolos','Horizonte superficial escuro e rico em bases; condições locais variam.','#75523e'],['Espodossolos','Acúmulo subsuperficial de matéria orgânica associada a alumínio e/ou ferro.','#9470b4'],['Gleissolos','Sinais de saturação por água e redução de ferro.','#488ab0'],['Latossolos','Solos muito intemperizados, normalmente profundos; fertilidade variável.','#a4cf45'],['Luvissolos','Horizonte textural com argila de alta atividade e elevada saturação por bases.','#d5824e'],['Neossolos','Pouco desenvolvimento pedogenético; incluem solos rasos, arenosos e aluviais.','#e9ba3e'],['Nitossolos','Horizonte B nítico, com estrutura característica.','#41a99b'],['Organossolos','Elevado teor de material orgânico em horizontes diagnósticos.','#65576a'],['Planossolos','Mudança textural abrupta e horizonte subsuperficial de drenagem restrita.','#b55b79'],['Plintossolos','Presença diagnóstica de plintita, petroplintita ou outras feições pertinentes.','#ab6045'],['Vertissolos','Argilas expansivas, com retração, expansão e fendas características.','#657b92']];
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const describe=s=>items.find(x=>normalize(s).includes(normalize(x[0]).slice(0,-1)))||null;
root.IntegraSolos={items,describe};
if(typeof module!=='undefined')module.exports=root.IntegraSolos;
})(typeof window!=='undefined'?window:globalThis);
