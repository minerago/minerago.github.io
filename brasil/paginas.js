/* Ajudantes das páginas de município e de substância. */
window.IG = (function () {
  const RAW = 'https://raw.githubusercontent.com/minerago/minerago.github.io/main/brasil/', LOCAL = '/brasil/';
  async function get(path) {
    for (const base of [LOCAL, RAW]) {
      try {
        const r = await fetch(base + path, { cache: 'no-cache' }); if (!r.ok) continue;
        let b = await r.arrayBuffer(); const u = new Uint8Array(b);
        if (u[0] === 31 && u[1] === 139) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        return JSON.parse(new TextDecoder().decode(b));
      } catch (e) { }
    }
    throw Error('arquivo indisponível: ' + path);
  }
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = (n, d = 0) => Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
  const brl = v => { v = +v || 0; const a = Math.abs(v); return 'R$ ' + (a >= 1e9 ? nf(v / 1e9, 2) + ' bi' : a >= 1e6 ? nf(v / 1e6, 1) + ' mi' : a >= 1e3 ? nf(v / 1e3, 0) + ' mil' : nf(v, 0)); };
  const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  const PJ = /(LTDA|LIMITADA|\bS\.?\s?\/?A\b|EIRELI|MINERA|COOPER|COMPANHIA|\bCIA\b|IND[UÚ]STRIA|COM[EÉ]RCIO|EMPREEND|PARTICIPA|\bEPP\b|\bME\b|GRUPO|HOLDING|EXTRA[CÇT]|PEDREIRA|AREAL|CER[AÂ]MICA|METAL|MIN[EÉ]RIO|FERTILIZ|AGREGADOS|CONSTRU|TERRAPLEN|PREFEITURA|MUNIC[IÍ]PIO|ESTADO D|SECRETARIA|DEPARTAMENTO|FUNDA[CÇ]|INSTITUTO|CONS[OÓ]RCIO|ASSOCIA|EMPRESA|SOCIEDADE|SERVI[CÇ]OS|NUCLEARES|PETR[OÓ]LEO|BRASIL)/i;
  const titular = n => { n = String(n || '').trim(); if (!n) return '—'; if (/^\d{2}\.?\d{3}\.?\d{3}/.test(n)) return 'Pessoa física (MEI)'; return PJ.test(n) ? n : 'Pessoa física'; };
  const nice = s => { s = String(s || ''); return s ? s.charAt(0) + s.slice(1).toLowerCase() : ''; };
  const TITULOS = new Set(['CONCESSÃO DE LAVRA', 'LICENCIAMENTO', 'LAVRA GARIMPEIRA', 'REGISTRO DE EXTRAÇÃO']);
  /* barras horizontais: [[rótulo, valor, link?], ...] */
  function barras(itens, fmt = nf, max = 12) {
    itens = itens.filter(x => x[1] > 0).slice(0, max); if (!itens.length) return '<p class="mut">Sem dados.</p>';
    const m = Math.max(...itens.map(x => x[1]));
    return '<div class="barras">' + itens.map(([r, v, l]) => '<div class="barra"><span class="br-r">' + (l ? '<a href="' + E(l) + '">' + E(r) + '</a>' : E(r)) + '</span><span class="br-b"><i style="width:' + (v / m * 100).toFixed(1) + '%"></i></span><span class="br-v">' + fmt(v) + '</span></div>').join('') + '</div>';
  }
  /* colunas verticais em SVG: [[rótulo, valor], ...] */
  function colunas(itens, fmt = nf, titulo = '') {
    if (!itens.length) return '<p class="mut">Sem dados.</p>';
    const W = 720, H = 220, pad = 34, n = itens.length, m = Math.max(...itens.map(x => x[1]), 1), bw = (W - pad - 4) / n;
    const passo = Math.ceil(n / 12);
    return '<svg class="cols" viewBox="0 0 ' + W + ' ' + (H + 24) + '" role="img" aria-label="' + E(titulo) + '">' +
      itens.map(([r, v], i) => { const h = v / m * (H - 20), x = pad + i * bw; return '<rect x="' + (x + 2).toFixed(1) + '" y="' + (H - h).toFixed(1) + '" width="' + Math.max(1, bw - 4).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"><title>' + E(r) + ': ' + E(fmt(v)) + '</title></rect>' + ((i % passo === 0 && (n - 1 - i >= passo / 2 || i === n - 1)) || i === n - 1 ? '<text x="' + (i === n - 1 ? x + bw : x + bw / 2).toFixed(1) + '" y="' + (H + 16) + '" text-anchor="' + (i === n - 1 ? 'end' : 'middle') + '">' + E(r) + '</text>' : ''); }).join('') +
      '<text x="0" y="12" class="max">' + E(fmt(m)) + '</text><line x1="' + pad + '" y1="' + H + '" x2="' + W + '" y2="' + H + '"/></svg>';
  }
  function linha(pontos, fmt = nf, titulo = '') {
    if (pontos.length < 2) return '<p class="mut">Sem dados suficientes.</p>';
    const W = 720, H = 200, pad = 40, vs = pontos.map(p => p[1]), mn = Math.min(...vs), mx = Math.max(...vs), rg = mx - mn || 1;
    const X = i => pad + i * (W - pad - 6) / (pontos.length - 1), Y = v => 10 + (H - 20) * (1 - (v - mn) / rg);
    const d = pontos.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
    return '<svg class="linha" viewBox="0 0 ' + W + ' ' + (H + 22) + '" role="img" aria-label="' + E(titulo) + '"><path d="' + d + '"/>' +
      '<text x="0" y="14" class="max">' + E(fmt(mx)) + '</text><text x="0" y="' + (H - 4) + '" class="max">' + E(fmt(mn)) + '</text>' +
      '<text x="' + pad + '" y="' + (H + 18) + '">' + E(pontos[0][0]) + '</text><text x="' + W + '" y="' + (H + 18) + '" text-anchor="end">' + E(pontos.at(-1)[0]) + '</text></svg>';
  }
  const CSS = `
:root{--verde:#16402f;--claro:#e8f0ea;--borda:#e3ded3;--bg:#f6f4ef;--lar:#e0975a}
*{box-sizing:border-box}body{margin:0;font:15px/1.55 Inter,system-ui,Arial,sans-serif;color:#1d2520;background:#fff}
main{max-width:1100px;width:100%;margin:0 auto;padding:20px}
h1{font:800 30px/1.15 Montserrat,Inter,sans-serif;margin:4px 0 4px;color:var(--verde)}h2{font-size:19px;margin:30px 0 10px;color:var(--verde)}
.eyebrow{display:inline-block;font:700 11px Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;background:var(--claro);color:var(--verde);padding:4px 9px;border-radius:99px}
.mut{color:#5b665f}.small{font-size:12.5px}a{color:#1f6a45}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:16px 0}.kpi{border:1px solid var(--borda);border-radius:12px;padding:12px 14px;background:#fff}.kpi b{display:block;font:800 23px Montserrat,Inter,sans-serif;color:var(--verde)}.kpi span{font-size:12.5px;color:#5b665f}
.duas{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:18px}.duas>*{min-width:0}
.card{border:1px solid var(--borda);border-radius:14px;padding:14px 16px;background:#fff}.card h2{margin-top:0}
.barras{display:grid;gap:6px}.barra{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) auto;gap:8px;align-items:center;font-size:13.5px}.br-r{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.br-b{background:var(--bg);border-radius:4px;height:12px;overflow:hidden}.br-b i{display:block;height:100%;background:linear-gradient(90deg,#2e7d4f,#16402f);border-radius:4px}.br-v{font-variant-numeric:tabular-nums;color:#33413a;font-size:12.5px}
svg.cols,svg.linha{width:100%;height:auto;font:11px Inter,sans-serif;fill:#5b665f}svg.cols rect{fill:#2e7d4f}svg.cols rect:hover{fill:var(--lar)}svg.cols line{stroke:#c9c2b4}svg.linha path{fill:none;stroke:#2e7d4f;stroke-width:2.5}
table{width:100%;border-collapse:collapse;font-size:13.5px}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--borda);vertical-align:top}th{background:var(--bg);font-size:12.5px}
.acoes{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}.btn{display:inline-block;border:1px solid var(--borda);border-radius:10px;padding:8px 12px;text-decoration:none;color:var(--verde);font-weight:600;font-size:13.5px;background:#fff}.btn.pri{background:var(--verde);color:#fff;border-color:var(--verde)}
#mapa{height:420px;border-radius:14px;border:1px solid var(--borda)}
.busca{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}.busca select,.busca input{font:inherit;padding:8px 10px;border:1px solid #c9c2b4;border-radius:8px;min-width:0}
.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}.grade a{display:block;border:1px solid var(--borda);border-radius:10px;padding:9px 12px;text-decoration:none;color:#1d2520}.grade a:hover{border-color:#2e7d4f}.grade a small{display:block;color:#5b665f}
.carregando{padding:40px 0;color:#5b665f}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
@media(max-width:700px){main{padding:14px}h1{font-size:25px}#mapa{height:300px}main table{display:block;overflow-x:auto}}`;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  return { get, E, nf, brl, semAcento, titular, nice, TITULOS, barras, colunas, linha };
})();
