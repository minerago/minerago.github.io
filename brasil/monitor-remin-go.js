/* Monitor GO: publicação validada pelo robô SIGMINE; sem HTML de dados externos. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const root = $("monitor-go");
  if (!root) return;
  const node = (tag, text) => { const el = document.createElement(tag); if (text != null) el.textContent = text; return el; };
  const date = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : "—";
  const show = r => r ? [r.titular || "Não informado", (r.municipios || []).join(", ") || "Não identificado",
                         r.substancia || "Não informada", r.fase || "Não informada",
                         r.situacao_recorte || "—"].join(" · ") : "Não localizado na base SIGMINE";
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
      if(d.schema !== 1 || !Array.isArray(d.mudancas) || !Array.isArray(d.processos)) throw Error("Formato inválido");
      const history = d.mudancas.slice().reverse();
      const latest=history.filter(e=>e.base_atual===d.base_atual.data);
      $("mgo-status").textContent = "Referência anterior (SIGMINE apenas, ainda sem confirmação SCM; publicação de novas alterações suspensa) · Base SIGMINE: " + date(d.base_atual.data) + " · comparação com " + date(d.base_anterior.data) + " · histórico desde " + date(d.inicio_monitoramento);
      $("mgo-kpis").replaceChildren(kpi("Processos no recorte",d.total),
        kpi("Inclusões na data da base",latest.filter(x=>x.tipo==="Inclusão no recorte").length),
        kpi("Saídas na data da base",latest.filter(x=>x.tipo.startsWith("Exclusão")||x.tipo.startsWith("Ausente")).length),
        kpi("Alterações e conferências",latest.filter(x=>x.tipo==="Alteração cadastral"||x.tipo==="Conferência necessária").length));
      for(const link of root.querySelectorAll("[data-monitor-download]")) link.hidden=false;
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
        if(!rows.length) empty(tb,6,"Nenhuma mudança registrada para estes filtros.");
        const current=d.processos.filter(r=>(!cat||r.categoria===cat)&&match(r.processo,r,null));
        const cb=$("mgo-current"); cb.replaceChildren();
        for(const r of current){
          const tr=node("tr");procCell(tr,r.processo);cell(tr,r.titular);cell(tr,r.municipios.join(", "));
          cell(tr,r.substancia);cell(tr,r.fase);cell(tr,r.situacao_recorte);cb.append(tr);
        }
        if(!current.length)empty(cb,6,"Nenhum processo com estes filtros.");
        $("mgo-count").textContent=nf(rows.length)+" alterações no histórico · "+nf(current.length)+" processos no recorte atual";
      }
      for(const id of ["mgo-q","mgo-type","mgo-cat"]) $(id).addEventListener("input",render);
      render();
    })
    .catch(() => {
      $("mgo-status").textContent="Aguardando a primeira publicação válida do robô, ou arquivo temporariamente indisponível. Nenhuma exclusão foi presumida.";
      empty($("mgo-history"),6,"Dados ainda não disponíveis.");
      empty($("mgo-current"),6,"Dados ainda não disponíveis.");
    });
})();
