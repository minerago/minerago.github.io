// Auditoria da nota de risco: roda risco.js em Node com os arquivos do repositório (sem rede)
// numa amostra de processos de cada estado e procura textos quebrados e notas incoerentes.
// Uso: node tests/auditar_risco.mjs [por_uf=300]
import fs from 'fs'; import zlib from 'zlib'; import vm from 'vm'; import path from 'path';
const R = path.resolve('brasil');
const ler = p => { let b = fs.readFileSync(path.join(R, p)); if (b[0] === 31 && b[1] === 139) b = zlib.gunzipSync(b); return b; };
globalThis.fetch = async (url) => {
  const m = String(url).match(/\/brasil\/(.+)$/);
  if (!m || String(url).includes('arcgis')) throw new Error('sem rede');
  try { const b = ler(decodeURIComponent(m[1])); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; }
  catch { return { ok: false }; }
};
const ctx = { window: {}, fetch: globalThis.fetch, Response, Blob, DecompressionStream, TextDecoder, URLSearchParams, AbortSignal, Intl, console, Math, Date, JSON, Promise, Map, Set, Uint8Array };
vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(R, 'risco.js'), 'utf8'), ctx);
const RISCO = ctx.window.IntegraRisco;
const man = JSON.parse(ler('dados/manifest.json').toString());
const base = man.base_anm || new Date().toISOString().slice(0, 10);
const N = +(process.argv[2] || 300);
const UFS = fs.readdirSync(path.join(R, 'dados')).filter(f => /^[A-Z]{2}\.json\.gz$/.test(f)).map(f => f.slice(0, 2));
const RUIM = [/undefined/, /NaN/, /\bnull\b/, /\.\./, /  /, / ,/, /foi não/, /\(\)/, /de 0 /, /Infinity/];
const prob = []; const classes = {}; let total = 0;
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
for (const uf of UFS) {
  const fc = JSON.parse(ler('dados/' + uf + '.json.gz').toString()); const todos = fc.features || fc;
  const am = todos.length <= N ? todos : Array.from({ length: N }, () => todos[Math.floor(rnd() * todos.length)]);
  const pz = (() => { try { return JSON.parse(ler('prazos/' + uf + '.json.gz').toString()).procs; } catch { return {}; } })();
  for (const f of am) {
    let r; try { r = await RISCO.avaliar(f, { uf, todos, base }); } catch (e) { prob.push([uf, f.properties.p, 'erro: ' + e.message]); continue; }
    total++; classes[r.classe] = (classes[r.classe] || 0) + 1;
    const textos = [r.resumo, ...r.cats.flatMap(c => c.itens.map(i => i.txt)), ...r.bons];
    for (const t of textos) for (const re of RUIM) if (re.test(t)) prob.push([uf, f.properties.p, 'texto ' + re + ': ' + t.slice(0, 160)]);
    const fase = String(f.properties.fase || '');
    const s = ((pz[f.properties.p] || {}).s || []).filter(x => x[0] !== 'tah');
    if (s.length && r.nota < 40) prob.push([uf, f.properties.p, 'sinal de perda ' + JSON.stringify(s) + ' mas nota ' + r.nota]);
    if (/DISPONIBILIDADE/.test(fase) && r.classe === 'Baixo') prob.push([uf, f.properties.p, 'fase disponibilidade com risco baixo']);
    if (r.cats.some(c => c.pts > c.max)) prob.push([uf, f.properties.p, 'categoria acima do máximo']);
    if (r.nota > 100 || r.nota < 0) prob.push([uf, f.properties.p, 'nota fora de 0–100: ' + r.nota]);
  }
  process.stderr.write(uf + ' ');
}
console.log('\nprocessos avaliados:', total, 'classes:', JSON.stringify(classes));
const tipos = {}; for (const [, , m] of prob) { const k = m.replace(/\[\[.*\]\]/, '[..]').replace(/nota \d+/, 'nota N').split(':')[0].slice(0, 60); tipos[k] = (tipos[k] || 0) + 1; }
console.log('problemas por tipo:', JSON.stringify(tipos, null, 1));
for (const p of prob.slice(0, 60)) console.log(p.join(' | '));
