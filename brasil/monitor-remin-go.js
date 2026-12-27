/* Monitor GO: validação cruzada SCM + SIGMINE; sem HTML de dados externos. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const root = $("monitor-go");
  if (!root) return;
  const node = (tag, text) => { const el = document.createElement(tag); if (text != null) el.textContent = text; return el; };
  const date = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : "—";
  const show = r => r ? [r.titular || "Não informado", (r.arrendatarios || []).length ? "Arrendatário: "+r.arrendatarios.join(", ") : "", (r.municipios || []).join(", ") || "Não identificado",
                         r.substancia || "Não informada", r.fase || "Não informada",
                         r.situacao_recorte || "—"].filter(Boolean).join(" · ") : "Sem registro confirmado anteriormente";
  const nf = n => Number(n).toLocaleString("pt-BR");
  const plain = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const procCell = (tr,p) => {
    const td = node("td"); const a = node("a",p); a.href = "processo.html?n=" + encodeURIComponent(p);
    td.append(a); tr.append(td);
  };
  const cell = (tr, s) => tr.append(node("td", s || "—"));
  const empty = (tbody, count, message) => {
    const tr=node("tr"), td=node("td",message); td.colSpan=count; tr.append(td); tbody.append(tr);
  };
  const kpi = (label, number) => {
    const k = node("div"); k.className = "kpi";
    k.append(node("b",nf(number)), node("span",label)); return k;
  };
  fetch("../data/remineralizadores_monitor_go.json", {cache:"no-cache"})
    .then(r => { if(!r.ok) throw Error("Dados indisponíveis"); return r.json(); })
    .then(d => {
      const cross=d.schema===2 && d.validacao?.status==="confirmada";
      if((!cross && d.schema!==1) || !Array.isArray(d.mudancas) || !Array.isArray(d.processos)) throw Error("Formato inválido");
      const history = cross ? d.mudancas.slice().reverse() : [];
      const latest=history.filter(e=>e.base_atual===d.base_atual.data);
      $("mgo-status").textContent = cross ? "SCM e SIGMINE: "+date(d.base_atual.data)+" · "+nf(d.validacao.confirmados_nesta_base)+" confirmados nesta base · "+nf(d.validacao.pendencias)+" candidatos pendentes (não publicados como mudanças) · "+nf(d.validacao.retidos)+" registros preservados até reconferência" : "REFERÊNCIA ANTERIOR: base SIGMINE "+date(d.base_atual.data)+" — ainda não validada com SCM. Novas publicações aguardam confirmação cruzada.";
      $("mgo-kpis").replaceChildren(...(cross ? [kpi("Confirmados nas duas fontes",d.validacao.confirmados_nesta_base),kpi("Pendências de conferência",d.validacao.pendencias),kpi("Registros preservados",d.validacao.retidos),kpi("Mudanças confirmadas na base",latest.length)] : [kpi("Processos na referência preliminar",d.total)]));
      for(const link of root.querySelectorAll("[data-monitor-download]")) link.hidden=!cross;
      const select=$("mgo-cat");
      for(const c of (d.categorias || [])) { const opt=node("option",c);opt.value=c;select.append(opt); }
      function render(){
        const query=plain($("mgo-q").value), type=$("mgo-type").value, cat=select.value;
        const match=(p, a, b) => !query || plain([p,show(a),show(b)].join(" ")).includes(query);
        const rows=history.filter(e=>(!type||e.tipo===type) && (!cat||[e.antes?.categoria,e.depois?.categoria].includes(cat)) && match(e.processo,e.antes,e.depois));
        const tb=$("mgo-history"); tb.replaceChildren();
        for(const e of rows) {
          const tr=node("tr");cell(tr,date(e.base_atual));procCell(tr,e.processo);cell(tr,e.tipo);
          cell(tr,(e.campos||[]).join(", "));cell(tr,show(e.antes));cell(tr,show(e.depois));tb.append(tr);
        }
        if(!rows.length) empty(tb,6,cross?"Nenhuma mudança confirmada para estes filtros.":"Histórico aguardando validação conjunta das fontes.");
        const current=d.processos.filter(r=>(!cat||r.categoria===cat)&&match(r.processo,r,null));
        const cb=$("mgo-current"); cb.replaceChildren();
        for(const r of current){
          const tr=node("tr");procCell(tr,r.processo);cell(tr,r.titular);cell(tr,(r.arrendatarios||[]).join(", "));cell(tr,r.municipios.join(", "));
          cell(tr,r.substancia);cell(tr,r.fase);cell(tr,cross ? r.situacao_recorte : "Referência SIGMINE (sem confirmação SCM)");cell(tr,cross ? date(r.confirmado_em)+(r.pendente_revalidacao?" · aguardando reconferência":"") : "Não validado");cb.append(tr);
        }
        if(!current.length)empty(cb,8,"Nenhum processo com estes filtros.");
        $("mgo-count").textContent=nf(rows.length)+" alterações confirmadas · "+nf(current.length)+(cross?" processos com confirmação registrada":" processos na referência anterior");
      }
      for(const id of ["mgo-q","mgo-type","mgo-cat"]) $(id).addEventListener("input",render);
      render();
    })
    .catch(() => {
      $("mgo-status").textContent="Aguardando a validação cruzada ou arquivo temporariamente indisponível. Nenhuma exclusão foi presumida.";
      empty($("mgo-history"),6,"Dados ainda não disponíveis.");
      empty($("mgo-current"),8,"Dados ainda não disponíveis.");
    });
})();
