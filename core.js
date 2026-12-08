/* Ядро загрузчика продаж: работа с файлом «Продажи с полок» на уровне XML,
   без пересохранения через библиотеки — сводная таблица, стили и формулы сохраняются. */
(function (root) {
  'use strict';

  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const quarterOf = (m) => 'Q' + (Math.floor(m / 3) + 1); // m: 0..11

  // ---------- XML helpers ----------
  const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const attr = (attrs, name) => { const m = new RegExp('\\s' + name + '="([^"]*)"').exec(attrs); return m ? m[1] : null; };
  const colOf = (ref) => ref.replace(/\d+/g, '').replace(/\$/g, '');
  const colNum = (c) => { let n = 0; for (const ch of c) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
  const colName = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const textOf = (inner) => { let out = ''; const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g; let m; while ((m = re.exec(inner))) out += m[1] ? unesc(m[1]) : ''; return out; };
  const numStr = (v) => { if (typeof v !== 'number' || !isFinite(v)) return '0'; const r = Math.round(v * 1e6) / 1e6; return String(r); };

  const ROW_RE = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  const CELL_RE = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

  function parseCells(rowInner) {
    const cells = []; let m; CELL_RE.lastIndex = 0;
    while ((m = CELL_RE.exec(rowInner || ''))) {
      const a = m[1]; const ref = attr(a, 'r');
      cells.push({ ref, col: colOf(ref), attrs: a, inner: m[2] || '', raw: m[0] });
    }
    return cells;
  }
  function cellValue(c, sst) {
    const t = attr(c.attrs, 't');
    if (t === 'inlineStr') return textOf(c.inner);
    const vm = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(c.inner);
    if (!vm) return null;
    const v = unesc(vm[1]);
    if (t === 's') return sst[+v];
    if (t === 'str' || t === 'e') return v;
    if (t === 'b') return v === '1';
    const n = Number(v); return isNaN(n) ? v : n;
  }

  // Ячейка: value: string | number | null; opts: {s, f}
  function cellXml(ref, value, opts) {
    opts = opts || {};
    const s = opts.s != null ? ` s="${opts.s}"` : '';
    if (opts.f) {
      if (value == null) value = 0;
      if (typeof value === 'number') return `<c r="${ref}"${s}><f>${esc(opts.f)}</f><v>${numStr(value)}</v></c>`;
      const sp = value !== value.trim() ? ' xml:space="preserve"' : '';
      return `<c r="${ref}"${s} t="str"><f>${esc(opts.f)}</f><v${sp}>${esc(value)}</v></c>`;
    }
    if (value == null || value === '') return s ? `<c r="${ref}"${s}/>` : '';
    if (typeof value === 'number') return `<c r="${ref}"${s}><v>${numStr(value)}</v></c>`;
    if (opts.sstIndex != null) return `<c r="${ref}"${s} t="s"><v>${opts.sstIndex}</v></c>`;
    const sp = value !== value.trim() ? ' xml:space="preserve"' : '';
    return `<c r="${ref}"${s} t="inlineStr"><is><t${sp}>${esc(value)}</t></is></c>`;
  }

  // Установить/заменить ячейку в строке (строка — полный XML <row ...>...</row>)
  function setCellInRow(rowXml, col, newCell) {
    const open = /^<row\b[^>]*?(\/?)>/.exec(rowXml);
    let head = open[0], inner = '';
    if (open[1] === '/') { head = head.replace(/\/>$/, '>'); } else { inner = rowXml.slice(open[0].length, rowXml.length - 6); }
    const cells = parseCells(inner);
    const n = colNum(col); let out = ''; let done = false;
    for (const c of cells) {
      const cn = colNum(c.col);
      if (!done && cn === n) { out += newCell; done = true; continue; }
      if (!done && cn > n) { out += newCell; done = true; }
      out += c.raw;
    }
    if (!done) out += newCell;
    head = head.replace(/\sspans="[^"]*"/, '');
    return head + out + '</row>';
  }

  // ---------- Normalisation ----------
  function normId(v) {
    if (v == null) return '';
    if (typeof v === 'number') { if (!isFinite(v)) return ''; return String(Math.round(v)); }
    let s = String(v).trim().replace(/^'+/, '').replace(/[\s\u00a0\-–—]/g, '');
    if (/^\d+[.,]0+$/.test(s)) s = s.replace(/[.,]0+$/, '');
    if (/^\d+(\.\d+)?e\+\d+$/i.test(s)) s = String(Math.round(Number(s)));
    if (/^0\d{13}$/.test(s)) s = s.slice(1); // GTIN-14 с ведущим нулём → EAN-13
    return s.toUpperCase();
  }
  const toNum = (v) => {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    const s = String(v).replace(/[\s\u00a0]/g, '').replace(',', '.');
    const n = Number(s); return isNaN(n) ? 0 : n;
  };

  // ---------- Master workbook ----------
  function decode(u8) { return new TextDecoder('utf-8').decode(u8); }
  function encode(s) { return new TextEncoder().encode(s); }

  function openMaster(files) {
    const wbXml = decode(files['xl/workbook.xml']);
    const relsXml = decode(files['xl/_rels/workbook.xml.rels']);
    const rels = {};
    relsXml.replace(/<Relationship\b([^>]*)\/?>/g, (_, a) => { rels[attr(a, 'Id')] = attr(a, 'Target'); });
    const sheets = {};
    wbXml.replace(/<sheet\b([^>]*)\/?>/g, (_, a) => {
      const name = unesc(attr(a, 'name')); const rid = attr(a, 'r:id');
      let t = rels[rid]; if (!t) return; t = t.replace(/^\/?xl\//, '').replace(/^\//, ''); sheets[name] = 'xl/' + t;
    });
    if (!sheets['Каталог']) throw new Error('В файле нет вкладки «Каталог»');
    if (!sheets['Исходник']) throw new Error('В файле нет вкладки «Исходник»');
    // shared strings
    const sst = []; const sstIndex = new Map();
    if (files['xl/sharedStrings.xml']) {
      const x = decode(files['xl/sharedStrings.xml']);
      const re = /<si>([\s\S]*?)<\/si>|<si\/>/g; let m;
      while ((m = re.exec(x))) { const t = m[1] ? textOf(m[1]) : ''; if (!sstIndex.has(t)) sstIndex.set(t, sst.length); sst.push(t); }
    }
    const M = { files, wbXml, sheets, sst, sstIndex };
    M.catalog = parseCatalog(decode(files[sheets['Каталог']]), sst);
    M.sourceXml = decode(files[sheets['Исходник']]);
    M.source = scanSource(M.sourceXml, sst);
    M.kitCols = String(M.source.header.U || '').trim() === 'Вид учёта';
    M.kitSheet = !!sheets['Состав комплектов'];
    M.kits = M.kitSheet ? parseKits(decode(files[sheets['Состав комплектов']]), sst) : Object.assign(new Map(), { notKits: new Set() });
    return M;
  }

  // «Состав комплектов»: A — ISBN комплекта, D — ISBN книги, F — себ-ть книги, G — кол-во в комплекте
  function parseKits(xml, sst) {
    const kits = new Map(); const notKits = new Set(); kits.notKits = notKits; kits.names = new Map(); kits.check = new Set(); let m; ROW_RE.lastIndex = 0;
    while ((m = ROW_RE.exec(xml))) {
      if (+attr(m[1], 'r') === 1) continue;
      const v = {}; for (const c of parseCells(m[2] || '')) v[c.col] = cellValue(c, sst);
      const kit = normId(v.A), book = normId(v.D); if (!kit) continue;
      if (v.B && !kits.names.has(kit)) kits.names.set(kit, String(v.B));
      if (/провер/i.test(String(v.I || ''))) kits.check.add(kit);
      if (!book) { if (/не\s*комплект/i.test(String(v.I || ''))) notKits.add(kit); continue; }
      const qty = toNum(v.G) || 1, cost = toNum(v.F);
      if (!kits.has(kit)) kits.set(kit, []);
      kits.get(kit).push({ book, qty, cost });
    }
    return kits;
  }
  // состав комплекта для позиции каталога (по основному или доп. ISBN)
  function kitOf(M, it) {
    if (!M.kits || !M.kits.size || !it) return null;
    if (isNotKit(M, it)) return null;
    for (const k of [it.key, normId(it['ISBN']), ...(it.alt || [])]) if (k && M.kits.has(k)) return M.kits.get(k);
    return null;
  }

  function isNotKit(M, it) {
    const nk = M.kits && M.kits.notKits; if (!nk || !nk.size || !it) return false;
    return [it.key, normId(it['ISBN']), ...(it.alt || [])].some(k => k && nk.has(k));
  }
  const isKitFlag = (it) => !!it && /^да$/i.test(String(it['Комплект'] || '').trim());
  // комплекты, для которых нужен состав: в Каталоге «Комплект» = Да, а в «Составе комплектов» их нет
  function needsKit(M, it) { return !!M.kitSheet && isKitFlag(it) && !it.foreign && !kitOf(M, it) && !isNotKit(M, it); }

  // ---- Подсказка состава комплекта по названию ----
  const kNorm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"!.,:;()\-–]/g, ' ').replace(/\s+/g, ' ').trim();
  const KIT_PFX = /^(новелла|полное собрание манги|собрание манги|комплект манги|комплект ранобэ|комплект новелл|комплект|набор манги|манга|ранобэ)\s+/;
  const volOf = (name) => { const m = /(?:т\.|том|кн\.)\s*(\d+)/i.exec(String(name || '')); return m ? +m[1] : null; };
  const isRan = (name) => /ранобэ|новелл|кн\./i.test(String(name || ''));
  function suggestKit(M, kitIt) {
    const name = String(kitIt['Название'] || ''); const notes = [];
    const books = M.catalog.items.filter(i => !i.foreign && !isKitFlag(i));
    const m = /(\d+)\s*-\s*(\d+)\s*(?:том|\))/i.exec(name) || /т\.(\d+)-(\d+)/i.exec(name);
    let rng = m ? [+m[1], +m[2]] : (/том\s*1\s*\+/i.test(name) ? [1, 1] : null);
    const merch = /мерч/i.test(name);
    const cm = !merch && (/из\s*(\d+)/i.exec(name) || /\((\d+)\s*книг/i.exec(name));
    let cnt = cm ? +cm[1] : (rng ? rng[1] - rng[0] + 1 : null);
    let k = kNorm(name).replace(KIT_PFX, '').replace(KIT_PFX, '');
    const km = /^(.*?)(?=\s\d|\sкомплект|\sранобэ|\sколлекц|\sвсе тома|\sтом|\sиз\s|$)/.exec(k); k = (km ? km[1] : k).trim();
    const re = k ? new RegExp('(^|\\s)' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\s|$)') : null;
    let cand = re ? books.filter(i => re.test(kNorm(i['Название']))) : [];
    const fr = String(kitIt['Франшиза'] || '').trim().toLowerCase();
    if (!cand.length && fr) { cand = books.filter(i => String(i['Франшиза'] || '').trim().toLowerCase() === fr); if (cand.length) notes.push('книги подобраны по франшизе'); }
    const frs = new Set(cand.map(i => String(i['Франшиза'] || '').trim().toLowerCase()));
    const ran = /ранобэ|новелл/i.test(name);
    const zero = /Штейна 0/.test(name); if (/Штейна/.test(name)) cand = cand.filter(i => /Штейна 0/.test(i['Название']) === zero);
    cand = cand.filter(i => !/бокс/i.test(i['Название']));
    if (/все тома/i.test(name)) { const vs = [...new Set(cand.map(i => volOf(i['Название'])).filter(Boolean))]; if (vs.length) { rng = [1, Math.max(...vs)]; cnt = vs.length; notes.push(`«все тома» = 1–${rng[1]} по Каталогу`); } }
    const out = [];
    if (rng) {
      for (let v = rng[0]; v <= rng[1]; v++) {
        let c0 = cand.filter(i => volOf(i['Название']) === v);
        if (!c0.length) c0 = books.filter(i => frs.has(String(i['Франшиза'] || '').trim().toLowerCase()) && volOf(i['Название']) === v && kNorm(i['Название']).replace(/\s/g, '').includes(k.replace(/\s/g, '')));
        let c = c0.filter(i => isRan(i['Название']) === ran); if (!c.length) c = c0;
        c.sort((a, b) => (String(a['ISBN']).startsWith('978') ? 0 : 1) - (String(b['ISBN']).startsWith('978') ? 0 : 1));
        if (!c.length) { notes.push(`не найден т.${v}`); continue; }
        out.push({ it: c[0], qty: 1, vol: v });
      }
    } else if (cnt) {
      const c = cand.slice().sort((a, b) => (volOf(a['Название']) || 0) - (volOf(b['Название']) || 0));
      if (c.length === cnt) c.forEach(i => out.push({ it: i, qty: 1, vol: volOf(i['Название']) }));
      else notes.push(`тома в названии не указаны, в серии ${c.length} книг — укажите состав`);
    } else notes.push('по названию состав не определить — укажите книги');
    if (merch) notes.push('мерч в состав не входит');
    if (cnt && out.length !== cnt) notes.push(`в названии ${cnt} книг, подобрано ${out.length}`);
    return { comps: out, notes, expected: cnt };
  }

  // ---- Запись в «Состав комплектов» ----
  // ops: {kits:[{kitIsbn, kitName, comps:[{isbn, name, cost, qty}]}], notKits:[{kitIsbn, kitName}]}
  function applyKits(M, ops) {
    const path = M.sheets['Состав комплектов']; if (!path) return { added: 0 };
    let xml = decode(M.files[path]);
    // перезапись состава: старые строки комплекта удаляем (пустые номера строк Excel допускает)
    const repl = new Set((ops.replace || []).map(normId).filter(Boolean)); let dropped = 0;
    if (repl.size) {
      xml = xml.replace(/<row\b[^>]*?\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g, (row, rs, inner) => {
        if (rs === '1') return row;
        const a = parseCells(inner || '').find(c => c.col === 'A'); const k = a ? normId(cellValue(a, M.sst)) : '';
        if (k && repl.has(k)) { dropped++; return ''; } return row;
      });
      for (const k of repl) { M.kits.delete(k); M.kits.notKits.delete(k); if (M.kits.check) M.kits.check.delete(k); }
    }
    let maxRow = 1; xml.replace(/<row\b[^>]*?\br="(\d+)"/g, (_, r) => { maxRow = Math.max(maxRow, +r); return _; });
    const N = 5000; // диапазон формулы доли
    xml = xml.replace(/\$([AFG])\$2:\$\1\$\d+/g, (s0, c) => `$${c}$2:$${c}$${N}`);
    const num = (v) => { const k = normId(v); return /^\d{1,15}$/.test(k) ? Number(k) : String(v); };
    const rows = []; let r = maxRow; let added = 0;
    for (const k of ops.kits || []) {
      const tw = k.comps.reduce((u, c) => u + (toNum(c.cost) || 0) * (c.qty || 1), 0);
      for (const c of k.comps) {
        r++; added++;
        const share = tw ? (toNum(c.cost) || 0) * (c.qty || 1) / tw : 1 / k.comps.length;
        rows.push(`<row r="${r}">` + [
          cellXml('A' + r, num(k.kitIsbn)), cellXml('B' + r, k.kitName || ''), cellXml('C' + r, c.vol != null ? c.vol : null),
          cellXml('D' + r, num(c.isbn)), cellXml('E' + r, c.name || ''), cellXml('F' + r, c.cost === '' || c.cost == null ? null : toNum(c.cost)),
          cellXml('G' + r, c.qty || 1),
          cellXml('H' + r, share, { f: `IFERROR(F${r}*G${r}/SUMPRODUCT(($A$2:$A$${N}=A${r})*$F$2:$F$${N}*$G$2:$G$${N}),"")` }),
          cellXml('I' + r, 'OK')].join('') + '</row>');
      }
      const key = normId(k.kitIsbn); M.kits.set(key, k.comps.map(c => ({ book: normId(c.isbn), qty: c.qty || 1, cost: toNum(c.cost) })));
    }
    for (const k of ops.notKits || []) {
      r++; added++;
      rows.push(`<row r="${r}">` + [cellXml('A' + r, num(k.kitIsbn)), cellXml('B' + r, k.kitName || ''), cellXml('I' + r, 'Не комплект')].join('') + '</row>');
      M.kits.notKits.add(normId(k.kitIsbn));
    }
    if (!rows.length && !dropped) return { added: 0 };
    const end = xml.lastIndexOf('</sheetData>'); xml = xml.slice(0, end) + rows.join('') + xml.slice(end);
    xml = xml.replace(/<dimension ref="A1:([A-Z]+)\d+"\/>/, `<dimension ref="A1:$1${r}"/>`);
    xml = xml.replace(/<autoFilter ref="A1:([A-Z]+)\d+"/, `<autoFilter ref="A1:$1${r}"`);
    xml = xml.replace(/sqref="I2:I\d+"/, `sqref="I2:I${N}"`);
    ({ xml, wbXml: M.wbXml } = syncFilter(xml, M.wbXml, 'Состав комплектов', r));
    M.files[path] = encode(xml); M.healed = (M.healed || 0) + 1; // пересчитать доли при открытии
    return { added };
  }

  const CAT_FIELDS = ['BOOK_ID', 'ISBN', 'Франшиза', 'Рейтинг Франшизы', 'Рейтинг Книги', 'Сопоставимая база', 'Первый том', 'Новинка', 'Название', 'Себ-ть', 'Комплект'];
  const EXTRA_FIELDS = ['Доп. ISBN', 'Чужая'];

  function parseCatalog(xml, sst) {
    const rows = []; let m; ROW_RE.lastIndex = 0;
    let header = null;
    while ((m = ROW_RE.exec(xml))) {
      const r = +attr(m[1], 'r'); const cells = parseCells(m[2]);
      const vals = {}; const styles = {};
      for (const c of cells) { vals[c.col] = cellValue(c, sst); styles[c.col] = attr(c.attrs, 's'); }
      if (r === 1) { header = vals; header._styles = styles; continue; }
      rows.push({ r, vals, styles });
    }
    if (!header) throw new Error('В Каталоге нет строки заголовков');
    const colByName = {};
    for (const [col, v] of Object.entries(header)) if (col !== '_styles' && v != null) colByName[String(v).trim()] = col;
    const expected = { 'BOOK_ID': 'A', 'ISBN': 'B', 'Франшиза': 'C', 'Рейтинг Франшизы': 'D', 'Рейтинг Книги': 'E', 'Сопоставимая база': 'F', 'Первый том': 'G', 'Новинка': 'H', 'Название': 'I', 'Себ-ть': 'J', 'Комплект': 'K' };
    const problems = [];
    for (const [n, c] of Object.entries(expected)) if (colByName[n] !== c) problems.push(`«${n}» ожидается в столбце ${c}`);
    let lastCol = 0; for (const c of Object.keys(header)) if (c !== '_styles') lastCol = Math.max(lastCol, colNum(c));
    const extraCols = {};
    for (const f of EXTRA_FIELDS) { if (colByName[f]) extraCols[f] = colByName[f]; else { lastCol++; extraCols[f] = colName(lastCol); extraCols['_new_' + f] = true; } }
    const items = rows.filter(r => r.vals.B != null && String(r.vals.B).trim() !== '').map(r => {
      const it = { r: r.r, styles: r.styles };
      for (const [n, c] of Object.entries(expected)) it[n] = r.vals[c] == null ? null : r.vals[c];
      it.alt = String(r.vals[extraCols['Доп. ISBN']] || '').split(/[;,\s]+/).map(normId).filter(Boolean);
      it.foreign = /^(да|yes|1|чуж)/i.test(String(r.vals[extraCols['Чужая']] || '').trim());
      it.key = normId(it['ISBN']);
      return it;
    });
    const maxRow = rows.reduce((a, r) => Math.max(a, r.r), 1);
    return { xml, items, header, extraCols, problems, maxRow, lastCol };
  }

  function buildIndex(catalog) {
    const byKey = new Map(), byBook = new Map();
    for (const it of catalog.items) {
      if (it.key && !byKey.has(it.key)) byKey.set(it.key, it);
      for (const a of it.alt) if (!byKey.has(a)) byKey.set(a, it);
      const b = normId(it['BOOK_ID']); if (b && !byBook.has(b)) byBook.set(b, it);
    }
    return { byKey, byBook };
  }

  // Исходник: последняя строка, периоды по компаниям
  function scanSource(xml, sst) {
    const dataEnd = xml.lastIndexOf('</sheetData>');
    if (dataEnd < 0) throw new Error('Вкладка «Исходник» повреждена');
    const header = {};
    const hm = /<row\b[^>]*\br="1"[^>]*>([\s\S]*?)<\/row>/.exec(xml.slice(0, 20000));
    if (hm) for (const c of parseCells(hm[1])) header[c.col] = cellValue(c, sst);
    const periods = new Map(); // "2026|Сентябрь|Читай-Город" -> {count, first}
    let lastRow = 1, rows = 0;
    const re = /<row\b[^>]*?\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g; re.lastIndex = 0; let m;
    const quick = /<c r="([A-F])\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    const bookByIsbn = new Map();
    while ((m = re.exec(xml))) {
      const r = +m[1]; lastRow = Math.max(lastRow, r); if (r === 1) continue; rows++;
      const inner = m[2].slice(0, 900); const v = {}; let q; quick.lastIndex = 0;
      while ((q = quick.exec(inner))) v[q[1]] = cellValue({ attrs: q[2], inner: q[3] || '' }, sst);
      if (v.E != null && v.E !== '' && v.F != null) { const k = normId(v.F); if (k) bookByIsbn.set(k, normId(v.E)); }
      const key = `${v.A}|${v.C}|${String(v.D || '').toLowerCase()}`;
      const p = periods.get(key); if (p) { p.count++; } else periods.set(key, { year: v.A, month: v.C, company: v.D, count: 1, first: r });
    }
    return { header, lastRow, rows, periods, dataEnd, bookByIsbn };
  }


  // ---- Проверка основного файла при открытии ----
  // unknown: ISBN из Исходника (столбец F), которых нет в Каталоге (ВПР даёт #Н/Д);
  // altOnly: ISBN, которые есть в Каталоге только как доп. ISBN (ВПР по основному ISBN их тоже не находит);
  // kits: позиции Каталога с «Комплект» = Да без состава.
  function masterIssues(M) {
    const idx = buildIndex(M.catalog); const main = new Set(M.catalog.items.map(i => normId(i['ISBN'])).filter(Boolean));
    const acc = new Map(); const re = /<row\b[^>]*?\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g; let m;
    while ((m = re.exec(M.sourceXml))) {
      const r = +m[1]; if (r === 1) continue;
      const v = {}; for (const c of parseCells(m[2])) if (/^[ACDEFMQS]$/.test(c.col)) v[c.col] = cellValue(c, M.sst);
      const k = normId(v.F); if (!k || main.has(k)) continue;
      const it = idx.byKey.get(k) || null;
      let a = acc.get(k); if (!a) { a = { id: k, raw: v.F, item: it, rows: [], qty: 0, rub: 0, name: '', book: normId(v.E), companies: new Set(), periods: new Set() }; acc.set(k, a); }
      a.rows.push(r); a.qty += toNum(v.Q); a.rub += toNum(v.S); if (v.D) a.companies.add(String(v.D));
      if (v.A) a.periods.add(`${v.C || ''} ${v.A}`.trim());
      const nm = v.M != null && !/^#/.test(String(v.M)) && String(v.M) !== '0' ? String(v.M) : ''; if (nm && !a.name) a.name = nm;
    }
    const list = Array.from(acc.values()).sort((x, y) => y.rows.length - x.rows.length);
    const kits = M.catalog.items.filter(i => needsKit(M, i));
    // похожие на комплект по названию, но «Комплект» ≠ Да и решения ещё не было
    const kitLike = M.kitSheet ? M.catalog.items.filter(i => !i.foreign && !isKitFlag(i) && !kitOf(M, i) && !isNotKit(M, i) && looksLikeKit(i['Название'])) : [];
    // комплекты со статусом «Проверить» во вкладке «Состав комплектов»
    const chk = M.kits.check || new Set();
    const check = Array.from(chk).filter(k => !M.kits.notKits.has(k)).map(k => {
      const it = idx.byKey.get(k);
      return { key: it ? it.key : k, kitKey: k, it: it || { key: k, alt: [], 'ISBN': k, 'Название': M.kits.names.get(k) || '', 'Себ-ть': null }, comps: (M.kits.get(k) || []).map(c => ({ it: idx.byKey.get(c.book) || null, isbn: c.book, qty: c.qty, cost: c.cost })) };
    });
    const ck = new Set(check.map(c => c.key));
    return { unknown: list.filter(a => !a.item), altOnly: list.filter(a => a.item), kits: kits.filter(i => !ck.has(i.key)), kitLike: kitLike.filter(i => !ck.has(i.key)), check };
  }
  const looksLikeKit = (name) => /комплект|набор|бокс|\bbox\b|\d\s*[-–]\s*\d+\s*(т\.|том|тт)/i.test(String(name || ''));
  // Разложить на книги уже загруженные строки Исходника для комплектов, у которых появился состав
  // redo — комплекты, у которых изменился состав: старые строки «По книгам» удаляются и строятся заново;
  // undo — комплекты, которые оказались «не комплектом»: строки «По книгам» удаляются, «Комплектом» → «Оба».
  function explodeHistory(M, keys, redo, undo) {
    keys = keys || new Set(); redo = redo || new Set(); undo = undo || new Set();
    if (!M.kitCols || !(keys.size || undo.size)) return { kitRows: 0, kitLines: 0, removed: 0 };
    const idx = buildIndex(M.catalog); let xml = M.sourceXml; let removed = 0;
    let r = M.source.lastRow; const add = []; let kitLines = 0;
    const drop = new Set([...redo, ...undo]);
    if (drop.size) {
      const ids = new Set(); for (const k of drop) { ids.add(k); const it = idx.byKey.get(k); if (it) { ids.add(normId(it['ISBN'])); for (const a of it.alt) ids.add(a); } }
      const isOld = (v) => String(v.U || '').trim() === 'По книгам' && ids.has(normId(v.V));
      let first = Infinity; const rq = /<row\b[^>]*?\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g; let mm;
      while ((mm = rq.exec(xml))) { if (!/По книгам|t="s"/.test(mm[2])) continue; const v = {}; for (const c of parseCells(mm[2])) if (c.col === 'U' || c.col === 'V') v[c.col] = cellValue(c, M.sst); if (isOld(v)) { first = +mm[1]; break; } }
      if (first !== Infinity) { const res = removeRows(xml, M.sst, isOld, first, 'A-DUV'); xml = res.xml; removed = res.removed; r = res.lastRow; }
    }
    xml = xml.replace(/<row\b[^>]*?\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g, (row, rs, inner) => {
      if (rs === '1') return row;
      const v = {}; for (const c of parseCells(inner)) if (/^[ACDFQSU]$/.test(c.col)) v[c.col] = cellValue(c, M.sst);
      const it = idx.byKey.get(normId(v.F)); if (!it) return row;
      const vid = String(v.U || '').trim();
      if (undo.has(it.key)) return vid === 'Комплектом' ? setCellInRow(row, 'U', cellXml('U' + rs, 'Оба', { sstIndex: M.sstIndex.has('Оба') ? M.sstIndex.get('Оба') : null })) : row;
      if (!keys.has(it.key)) return row;
      if (vid === 'По книгам' || (vid === 'Комплектом' && !redo.has(it.key))) return row;
      const kit = kitOf(M, it); const mi = MONTHS.indexOf(String(v.C || '')); if (!kit || mi < 0) return row;
      const qty = toNum(v.Q), rubV = toNum(v.S);
      const parts = kit.map(p => ({ p, it: idx.byKey.get(p.book) })).filter(x => !!x.it); if (!parts.length) return row;
      const w = parts.map(x => (x.p.cost || toNum(x.it['Себ-ть']) || 0) * x.p.qty); const tw = w.reduce((u, z) => u + z, 0);
      const from = normId(it['ISBN']);
      parts.forEach((x, i) => { const share = tw ? w[i] / tw : 1 / parts.length; r++;
        add.push(sourceRowXml(r, v.A, mi, String(v.D || ''), x.it, Math.round(qty * x.p.qty * 1e6) / 1e6, Math.round(rubV * share * 1e4) / 1e4, M.sstIndex, { vid: 'По книгам', from })); });
      kitLines++;
      return setCellInRow(row, 'U', cellXml('U' + rs, 'Комплектом', { sstIndex: M.sstIndex.has('Комплектом') ? M.sstIndex.get('Комплектом') : null }));
    });
    if (add.length || removed) {
      const endIdx = xml.lastIndexOf('</sheetData>'); xml = xml.slice(0, endIdx) + add.join('') + xml.slice(endIdx);
      xml = xml.replace(/<dimension ref="A1:([A-Z]+)\d+"\/>/, `<dimension ref="A1:$1${r}"/>`);
      ({ xml, wbXml: M.wbXml } = syncFilter(xml, M.wbXml, 'Исходник', r));
    }
    M.sourceXml = xml; M.files[M.sheets['Исходник']] = encode(xml); M.source = scanSource(xml, M.sst); M.healed = (M.healed || 0) + 1;
    return { kitRows: add.length, kitLines, removed };
  }
  // Переписать ISBN в строках Исходника на основной ISBN позиции (и BOOK_ID), формулы ВПР остаются
  function remapSource(M, maps) {
    if (!maps || !maps.length) return 0;
    const byRow = new Map(); for (const mp of maps) for (const r of mp.rows) byRow.set(r, mp.item);
    let n = 0;
    M.sourceXml = M.sourceXml.replace(/<row\b[^>]*?\br="(\d+)"[^>]*>[\s\S]*?<\/row>/g, (row, rs) => {
      const it = byRow.get(+rs); if (!it) return row;
      const isbnN = normId(it['ISBN']); const isbnV = /^\d{1,15}$/.test(isbnN) ? Number(isbnN) : String(it['ISBN']);
      row = setCellInRow(row, 'F', cellXml('F' + rs, isbnV, { s: 19 }));
      const book = it['BOOK_ID']; if (book != null && book !== '') row = setCellInRow(row, 'E', cellXml('E' + rs, typeof book === 'number' ? book : String(book), { s: 23 }));
      n++; return row;
    });
    M.files[M.sheets['Исходник']] = encode(M.sourceXml); M.source = scanSource(M.sourceXml, M.sst); M.healed = (M.healed || 0) + 1;
    return n;
  }

  function lastPeriods(source) {
    const best = {};
    for (const p of source.periods.values()) {
      const mi = MONTHS.indexOf(p.month); if (mi < 0 || typeof p.year !== 'number') continue;
      const k = String(p.company || ''); const n = p.year * 12 + mi; const kk = k.toLowerCase();
      if (!best[kk] || best[kk].n < n) best[kk] = { company: k, n, year: p.year, month: p.month, count: p.count };
    }
    return Object.values(best).sort((a, b) => a.company.localeCompare(b.company, 'ru'));
  }

  // ---------- Источники (файлы продавцов) ----------
  // profile: {company, fields:{id, bookId, name, qty, rub, qtyMinus, rubMinus}} — названия столбцов
  const lc = (v) => v == null ? '' : String(v).trim().toLowerCase();
  const isText = (v) => typeof v === 'string' && v.trim() !== '' && isNaN(Number(v.trim()));
  // Заголовки строки i. Поддержка двухуровневой шапки (как в отчёте Озона):
  // если следующая строка состоит только из текста и есть ячейки под пустыми ячейками строки i,
  // имена столбцов = «Группа / Подзаголовок».
  // deep: шапка в несколько строк (отчёт 1С «Партии товаров»: «Штрихкод» в одной строке,
  // «Количество расход» двумя строками ниже) — текстовые строки под шапкой добавляют имена столбцов.
  function rowLabels(aoa, i, deep) {
    const top = aoa[i] || [], sub = aoa[i + 1] || [];
    const subCells = sub.map((v, c) => ({ v, c })).filter(x => x.v != null && String(x.v).trim() !== '');
    const two = subCells.length >= 2 && subCells.every(x => isText(x.v)) && subCells.some(x => !lc(top[x.c]));
    const n = Math.max(top.length, two ? sub.length : 0);
    const out = []; let group = '';
    for (let c = 0; c < n; c++) {
      const t = top[c] == null ? '' : String(top[c]).trim();
      const u = two && sub[c] != null ? String(sub[c]).trim() : '';
      if (t) group = u ? t : '';
      let name = t, alts = [];
      if (two && u) { name = group ? `${group} / ${u}` : u; alts = [u]; if (t && t !== group) alts.push(t); }
      if (name) out.push({ i: c, name, alts });
    }
    let dataStart = i + (two ? 2 : 1);
    if (deep) {
      for (let j = dataStart; j < Math.min(aoa.length, i + 5); j++) {
        const cells = (aoa[j] || []).map((v, c) => ({ v, c })).filter(x => x.v != null && String(x.v).trim() !== '');
        if (!cells.length || !cells.every(x => isText(x.v))) break;
        for (const { v, c } of cells) {
          const t = String(v).trim(); const l = out.find(x => x.i === c);
          if (!l) out.push({ i: c, name: t, alts: [] }); else if (lc(l.name) !== lc(t) && !l.alts.some(a => lc(a) === lc(t))) l.alts.push(t);
        }
        dataStart = j + 1;
      }
      out.sort((a, b) => a.i - b.i);
    }
    return { labels: out, dataStart };
  }
  function findCol(labels, name) {
    const w = lc(name); if (!w) return -1;
    let x = labels.find(l => lc(l.name) === w); if (x) return x.i;
    x = labels.find(l => l.alts.some(a => lc(a) === w)); return x ? x.i : -1;
  }
  function findHeader(aoa, profile) { return findHeaderEx(aoa, profile).i; }
  function findHeaderEx(aoa, profile) {
    const want = Object.values(profile.fields || {}).filter(Boolean);
    let best = -1, bestScore = -1, bestDeep = false;
    for (const deep of [false, true]) {
      for (let i = 0; i < Math.min(aoa.length, 40); i++) {
        if (want.length) {
          const L = rowLabels(aoa, i, deep).labels;
          const hit = want.filter(w => findCol(L, w) >= 0).length;
          if (hit === want.length) return { i, deep };
          if (hit > bestScore) { bestScore = hit; best = i; bestDeep = deep; }
        }
      }
    }
    if (want.length && bestScore > 0) return { i: best, deep: bestDeep };
    // иначе — строка с наибольшим числом текстовых ячеек
    best = 0; bestScore = -1;
    for (let i = 0; i < Math.min(aoa.length, 40); i++) {
      const n = (aoa[i] || []).filter(isText).length;
      if (n > bestScore) { bestScore = n; best = i; }
    }
    return { i: best, deep: false };
  }

  // ISBN/штрих-код внутри названия: «Берсерк. Том 1. 9785919962908», «… 978-5-91996-196-3», «… 7802620001671»
  function isbnInText(t) {
    if (!t) return '';
    const s = String(t).replace(/(\d)[-‐–](?=\d)/g, '$1');
    const all = s.match(/(?<!\d)\d{13}(?!\d)/g) || [];
    return all.find(x => /^97[89]/.test(x)) || all[all.length - 1] || '';
  }
  function normClient(c) {
    return String(c || '').toUpperCase().replace(/Ё/g, 'Е').replace(/[«»"'`.,]/g, ' ')
      .replace(/(^|\s)(ООО|ОАО|ЗАО|ПАО|АО|ИП)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function headersOf(aoa, hi, deep) { return rowLabels(aoa, hi, deep).labels.map(l => ({ i: l.i, name: l.name })); }
  // строка с нумерацией столбцов (1, 2, 3 …) под шапкой
  function isNumberingRow(row) {
    const v = row.filter(x => x != null && String(x).trim() !== '').map(x => Number(String(x).trim()));
    if (v.length < 3 || v.some(x => !Number.isInteger(x))) return false;
    for (let k = 1; k < v.length; k++) if (v[k] !== v[k - 1] + 1) return false;
    return true;
  }

  function readSourceSheet(aoa, profile) {
    const { i: hi, deep } = findHeaderEx(aoa, profile);
    const { labels, dataStart } = rowLabels(aoa, hi, deep);
    const idx = {}; const missing = [];
    for (const [k, name] of Object.entries(profile.fields || {})) {
      if (!name) continue; const i = findCol(labels, name);
      if (i < 0) missing.push(name); else idx[k] = i;
    }
    if (idx.id == null && idx.bookId == null && !(profile.isbnFromName && idx.name != null)) missing.push('идентификатор (ISBN/артикул)');
    if (idx.qty == null) missing.push('продажи, шт');
    if (idx.rub == null) missing.push('продажи, руб');
    const lines = []; const pairs = new Map(); let reportTotal = null, firstGroupTotal = null;
    let fIdx = null, cIdx = null;
    if (profile.filter && profile.filter.col) { const i = findCol(labels, profile.filter.col); if (i < 0) missing.push(profile.filter.col); else fIdx = i; }
    if (profile.clientCol) { const i = findCol(labels, profile.clientCol); if (i < 0) missing.push(profile.clientCol); else cIdx = i; }
    const exSet = new Set((profile.excludeClients || []).map(normClient).filter(Boolean));
    const excluded = { qty: 0, rub: 0, lines: 0, clients: new Map() };
    let curClient = '';
    const hasLevels = Array.isArray(aoa.levels) && aoa.levels.some(x => x > 0);
    // клиент исключается, если его название совпадает с названием из списка или начинается с него
    // («РВБ Р/С 40702810801850006584 ООО» → «РВБ»)
    const isExcluded = (c) => { const n = normClient(c); if (!n) return false; for (const e of exSet) if (n === e || n.startsWith(e + ' ')) return true; return false; };
    const valQ = (row) => toNum(row[idx.qty]) - (idx.qtyMinus != null ? toNum(row[idx.qtyMinus]) : 0);
    const valR = (row) => toNum(row[idx.rub]) - (idx.rubMinus != null ? toNum(row[idx.rubMinus]) : 0);
    if (!missing.length) {
      for (let r = dataStart; r < aoa.length; r++) {
        const row = aoa[r] || [];
        if (isNumberingRow(row)) continue;
        const id = idx.id != null ? normId(row[idx.id]) : '';
        const id2 = idx.id2 != null ? normId(row[idx.id2]) : '';
        const book = idx.bookId != null ? normId(row[idx.bookId]) : '';
        const nameStr = idx.name != null && row[idx.name] != null ? String(row[idx.name]).trim() : '';
        const nameIsbn = profile.isbnFromName ? isbnInText(nameStr) : '';
        const qty = valQ(row), rub = valR(row);
        const isTotal = row.some(v => typeof v === 'string' && /^\s*(итого|всего)/i.test(v));
        if (isTotal) { if (profile.groupRows && (qty || rub)) reportTotal = { qty, rub, row: r + 1 }; continue; }
        const noKey = !id && !id2 && !book && !nameIsbn;
        // если в файле есть уровни группировки строк (1С), группа — строка, у которой есть вложенные строки,
        // а строка товара без ISBN остаётся товаром («Путеводитель по миру NieR…»)
        const isGroupRow = !hasLevels || (aoa.levels[r + 1] || 0) > (aoa.levels[r] || 0);
        if (profile.groupRows && noKey && isGroupRow) {
          // строка группы (например, контрагент) в иерархическом отчёте 1С
          if (profile.clientFromGroup) curClient = nameStr || String(row.find(v => typeof v === 'string' && v.trim()) || '').trim();
          if (!firstGroupTotal && (qty || rub)) firstGroupTotal = { qty, rub, row: r + 1 };
          continue;
        }
        if (fIdx != null && lc(row[fIdx]) !== lc(profile.filter.val)) continue; // фильтр строк (например, Номенклатура.Группа = Издательство)
        const rubRaw = row[idx.rub]; const rubMissing = !!profile.rubFromCost && (rubRaw == null || String(rubRaw).trim() === '');
        if (id && book) pairs.set(id, book);
        const client = cIdx != null ? String(row[cIdx] == null ? '' : row[cIdx]).trim() : curClient;
        if (exSet.size && isExcluded(client)) { // продажи клиентам из списка исключений не учитываем
          if (qty || rub) { excluded.qty += qty; excluded.rub += rub; excluded.lines++; excluded.clients.set(client, (excluded.clients.get(client) || 0) + qty); }
          continue;
        }
        if (noKey) {
          const texts = row.filter(v => typeof v === 'string' && v.trim() && v.trim() !== "'");
          if ((qty || rub) && texts.length && !texts.some(t => /итог|всего|total/i.test(t))) lines.push({ noId: true, qty, rub, row: r + 1 });
          continue;
        }
        if (!qty && !rub) continue;
        lines.push({ id, id2, nameIsbn, book, name: nameStr, client, qty, rub, rubMissing: rubMissing && qty > 0, row: r + 1 });
      }
      if (!reportTotal && profile.groupRows) reportTotal = firstGroupTotal;
      if (reportTotal && excluded.lines) reportTotal = { ...reportTotal, qty: reportTotal.qty - excluded.qty, rub: reportTotal.rub - excluded.rub, lessExcluded: true };
      if (profile.id2UniqueOnly) { // столбец ISBN используем, только если значение не повторяется в файле
        const cnt = new Map(); for (const l of lines) if (l.id2) cnt.set(l.id2, (cnt.get(l.id2) || 0) + 1);
        for (const l of lines) if (l.id2 && cnt.get(l.id2) > 1) { l.id2dup = l.id2; l.id2 = ''; }
      }
    }
    return { headerRow: hi, headers: headersOf(aoa, hi, deep), missing, lines, pairs, reportTotal, excluded };
  }

  function detectPeriod(aoa) {
    for (let i = 0; i < Math.min(aoa.length, 10); i++) for (const v of aoa[i] || []) {
      if (typeof v !== 'string') continue;
      const d = /(?:период[а-я]*:?|^|\n|\s)\s*с\s+\d{1,2}\.(\d{1,2})\.(20\d\d)/i.exec(v) || /период[а-я]*\s*:\s*\d{1,2}\.(\d{1,2})\.(20\d\d)/i.exec(v) || /(?:начало периода|дата начала)\s*:?\s*\d{1,2}\.(\d{1,2})\.(20\d\d)/i.exec(v);
      if (d && +d[1] >= 1 && +d[1] <= 12) return { month: +d[1] - 1, year: +d[2] };
      const m = /(январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-яё]*\s+(20\d\d)/i.exec(v);
      if (m) {
        const pref = m[1].toLowerCase().slice(0, 3);
        const mi = MONTHS.findIndex(x => x.toLowerCase().startsWith(pref));
        if (mi >= 0) return { month: mi, year: +m[2] };
      }
    }
    return null;
  }

  // Сопоставление
  function matchLines(lines, idx) {
    const found = [], foreign = [], unknown = [], noId = [];
    for (const l of lines) {
      if (l.noId) { noId.push(l); continue; }
      let it = l.id ? idx.byKey.get(l.id) : null; let via = 'isbn';
      if (!it && l.nameIsbn) { it = idx.byKey.get(l.nameIsbn); via = 'nameIsbn'; }
      if (!it && l.id2) { it = idx.byKey.get(l.id2); via = 'isbn2'; }
      if (!it && l.book) { it = idx.byBook.get(l.book); via = 'bookId'; }
      if (it && it.foreign) { foreign.push({ ...l, item: it }); continue; }
      if (it) found.push({ ...l, item: it, via });
      else {
        // для неизвестных показываем ISBN/штрих-код, а не внутренний артикул продавца
        const eanLike = (x) => /^\d{8,14}$/.test(x || '');
        const alt = l.nameIsbn || (eanLike(l.id2) ? l.id2 : '');
        unknown.push(alt && !eanLike(l.id) ? { ...l, id: alt, sellerArt: l.id } : l);
      }
    }
    return { found, foreign, unknown, noId };
  }

  // Подсказки похожих позиций каталога
  const STOP = new Set(['комикс', 'манга', 'супер', 'м', 'т', 'том', 'тома', 'ранобэ', 'кн', 'книга', 'мманга', 'и', 'в', 'на', 'с', 'the', 'of', 'издание', 'новелла']);
  function tokens(s) {
    s = String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\d+\s*\+/g, ' ').replace(/\d+\s*-\s*\d+\s*(том|тт)/g, ' комплект ');
    const words = s.split(/[^a-zа-я0-9]+/i).filter(w => w && !STOP.has(w) && !/^\d{10,}$/.test(w));
    const nums = words.filter(w => /^\d{1,3}$/.test(w)); const txt = words.filter(w => !/^\d+$/.test(w) && w.length > 1);
    return { txt: new Set(txt), nums: new Set(nums) };
  }
  function suggest(name, catalog, n) {
    const a = tokens(name); if (!a.txt.size) return [];
    const res = [];
    for (const it of catalog.items) {
      if (it.foreign) continue;
      const b = it._tok || (it._tok = tokens(it['Название'] + ' ' + (it['Франшиза'] || '')));
      let inter = 0; for (const w of a.txt) if (b.txt.has(w)) inter++;
      if (!inter) continue;
      let score = inter / (a.txt.size + b.txt.size - inter);
      if (a.nums.size || b.nums.size) { let hit = 0; for (const x of a.nums) if (b.nums.has(x)) hit++; score += (hit && hit === a.nums.size && hit === b.nums.size) ? 0.6 : hit ? 0.2 : -0.2; }
      res.push({ it, score });
    }
    res.sort((x, y) => y.score - x.score);
    return res.slice(0, n || 5);
  }

  // ---------- Запись ----------
  // plan: {year, month(0..11), batches:[{company, lines(found incl. resolved)}], replace:bool,
  //        catalogOps:{setBook:[{item, value}], addAlt:[{item, key}], newItems:[{fields, foreign}]}}
  function applyCatalog(M, ops) {
    const cat = M.catalog; let xml = cat.xml;
    const altCol = cat.extraCols['Доп. ISBN'], forCol = cat.extraCols['Чужая'];
    const hdrStyle = (cat.header._styles && (cat.header._styles.K || cat.header._styles.A)) || null;
    const rowEdits = new Map(); // r -> [{col, cell}]
    const edit = (r, col, cell) => { if (!rowEdits.has(r)) rowEdits.set(r, []); rowEdits.get(r).push({ col, cell }); };
    if (cat.extraCols['_new_Доп. ISBN']) edit(1, altCol, cellXml(altCol + '1', 'Доп. ISBN', { s: hdrStyle }));
    if (cat.extraCols['_new_Чужая']) edit(1, forCol, cellXml(forCol + '1', 'Чужая', { s: hdrStyle }));
    for (const op of ops.setBook || []) {
      const v = /^\d+$/.test(op.value) ? Number(op.value) : op.value;
      edit(op.item.r, 'A', cellXml('A' + op.item.r, v, { s: op.item.styles.A || op.item.styles.C || null })); op.item['BOOK_ID'] = v;
    }
    for (const it of ops.setKitFlag || []) { edit(it.r, 'K', cellXml('K' + it.r, 'Да', { s: it.styles.K || it.styles.J || null })); it['Комплект'] = 'Да'; }
    const altAdd = new Map();
    for (const op of ops.addAlt || []) { if (!altAdd.has(op.item)) altAdd.set(op.item, []); altAdd.get(op.item).push(op.key); }
    for (const [it, keys] of altAdd) {
      const all = Array.from(new Set([...it.alt, ...keys])); it.alt = all;
      edit(it.r, altCol, cellXml(altCol + it.r, all.join('; '), { s: it.styles.I || it.styles.C || null }));
    }
    // правки существующих строк
    xml = xml.replace(/<row\b[^>]*?\br="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g, (row, r) => {
      const e = rowEdits.get(+r); if (!e) return row;
      for (const { col, cell } of e) row = setCellInRow(row, col, cell);
      return row;
    });
    // новые строки
    let r = cat.maxRow; const add = [];
    const st = (cat.items[cat.items.length - 1] || {}).styles || {};
    for (const n of ops.newItems || []) {
      r++; const f = n.fields; const cells = [];
      const put = (col, v) => { const c = cellXml(col + r, v, { s: st[col] || st.C || null }); if (c) cells.push(c); };
      const num = (v) => (v !== '' && v != null && /^-?\d+([.,]\d+)?$/.test(String(v).trim())) ? Number(String(v).replace(',', '.')) : (v === '' ? null : v);
      put('A', num(f['BOOK_ID'])); put('B', num(f['ISBN'])); put('C', f['Франшиза']); put('D', f['Рейтинг Франшизы']); put('E', f['Рейтинг Книги']);
      put('F', f['Сопоставимая база']); put('G', f['Первый том']); put('H', num(f['Новинка'])); put('I', f['Название']); put('J', num(f['Себ-ть'])); put('K', f['Комплект']);
      if (f['Доп. ISBN']) put(altCol, f['Доп. ISBN']);
      if (n.foreign) put(forCol, 'да');
      cells.sort((a, b) => colNum(colOf(/r="([A-Z]+)/.exec(a)[1])) - colNum(colOf(/r="([A-Z]+)/.exec(b)[1])));
      add.push(`<row r="${r}">${cells.join('')}</row>`);
      const item = { r, styles: st, key: normId(f['ISBN']), alt: f['Доп. ISBN'] ? String(f['Доп. ISBN']).split(/[;,\s]+/).map(normId).filter(Boolean) : [], foreign: !!n.foreign };
      for (const k of CAT_FIELDS) item[k] = num(f[k]) ?? null;
      item['Новинка'] = num(f['Новинка']); n.item = item; cat.items.push(item);
    }
    if (add.length) xml = xml.replace('</sheetData>', add.join('') + '</sheetData>');
    const lastColName = colName(Math.max(cat.lastCol, colNum(forCol)));
    const ref = `A1:${lastColName}${r}`;
    xml = xml.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="${ref}"/>`);
    ({ xml, wbXml: M.wbXml } = syncFilter(xml, M.wbXml, 'Каталог', r));
    { const hz = healIds(xml, 'B'); xml = hz.xml; M.healed = (M.healed || 0) + hz.n; }
    cat.maxRow = r; cat.xml = xml;
    M.files[M.sheets['Каталог']] = encode(xml);
    return { catalogRows: r };
  }

  function sourceRowXml(r, year, month, company, it, qty, rub, sstIndex, extra) {
    const s = (txt) => sstIndex.has(txt) ? sstIndex.get(txt) : null;
    const cells = [];
    cells.push(cellXml('A' + r, year, { s: 23 }));
    cells.push(cellXml('B' + r, quarterOf(month), { s: 23, sstIndex: s(quarterOf(month)) }));
    cells.push(cellXml('C' + r, MONTHS[month], { s: 23, sstIndex: s(MONTHS[month]) }));
    cells.push(cellXml('D' + r, company, { s: 23, sstIndex: s(company) }));
    const book = it['BOOK_ID']; if (book != null && book !== '') cells.push(cellXml('E' + r, typeof book === 'number' ? book : String(book), { s: 23 }));
    // ISBN пишем целым числом, как в Каталоге (normId убирает «хвосты» вида 9785919960719.998 после Google Таблиц)
    const isbnN = normId(it['ISBN']);
    const isbnV = /^\d{1,15}$/.test(isbnN) ? Number(isbnN) : String(it['ISBN']);
    cells.push(cellXml('F' + r, isbnV, { s: 19 }));
    const lk = [['G', 2, 'I', 'Франшиза'], ['H', 3, 'I', 'Рейтинг Франшизы'], ['I', 4, 'I', 'Рейтинг Книги'], ['J', 5, 'I', 'Сопоставимая база'], ['K', 6, 'I', 'Первый том'], ['L', 7, 'I', 'Новинка'], ['M', 8, 'I', 'Название'], ['N', 9, 'J', 'Себ-ть'], ['O', 10, 'K', 'Комплект']];
    for (const [col, ci, rng, fld] of lk) {
      let v = it[fld]; if (v == null || v === '') v = 0;
      cells.push(cellXml(col + r, v, { f: `VLOOKUP($F${r},Каталог!$B:$${rng},${ci},FALSE)`, s: (col === 'N' || col === 'O') ? 21 : null }));
    }
    const cost = typeof it['Себ-ть'] === 'number' ? it['Себ-ть'] : 0;
    cells.push(cellXml('P' + r, cost * qty, { f: `N${r}*Q${r}`, s: 21 }));
    cells.push(cellXml('Q' + r, qty, { s: 162 }));
    cells.push(cellXml('S' + r, rub, { s: 162 }));
    if (extra && extra.vid) {
      cells.push(cellXml('U' + r, extra.vid, { sstIndex: s(extra.vid) }));
      if (extra.from != null && extra.from !== '') cells.push(cellXml('V' + r, /^\d{1,15}$/.test(extra.from) ? Number(extra.from) : extra.from));
    }
    return `<row r="${r}">${cells.join('')}</row>`;
  }

  // удалить строки периода/компании и перенумеровать хвост
  function removeRows(xml, sst, matchFn, fromRow, cols) {
    const startIdx = xml.search(new RegExp(`<row\\b[^>]*?\\br="${fromRow}"`));
    const endIdx = xml.lastIndexOf('</sheetData>');
    const head = xml.slice(0, startIdx), tail = xml.slice(startIdx, endIdx), rest = xml.slice(endIdx);
    const out = []; let next = fromRow; let removed = 0; let m;
    const re = /<row\b[^>]*?\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
    const quick = new RegExp(`<c r="([${cols || 'A-D'}])\\d+"([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/c>)`, 'g');
    while ((m = re.exec(tail))) {
      const old = +m[1]; const inner = m[2] || ''; const v = {}; let q; quick.lastIndex = 0;
      const head600 = cols ? inner : inner.slice(0, 600);
      while ((q = quick.exec(head600))) v[q[1]] = cellValue({ attrs: q[2], inner: q[3] || '' }, sst);
      if (matchFn(v)) { removed++; continue; }
      let row = m[0];
      // общие формулы столбца P -> явные
      row = row.replace(/(<c r="P\d+"[^>]*>)<f t="shared"[^>]*?(?:\/>|>[^<]*<\/f>)/g, (s0, open) => `${open}<f>N${old}*Q${old}</f>`);
      if (old !== next) {
        row = row.replace(new RegExp(`(<row\\b[^>]*?\\br=")${old}"`), `$1${next}"`)
          .replace(new RegExp(`(\\sr="[A-Z]{1,3})${old}"`, 'g'), `$1${next}"`)
          .replace(/<f>([^<]*)<\/f>/g, (s0, f) => `<f>${f.replace(new RegExp(`(^|[^A-Za-z0-9_!])(\\$?[A-Z]{1,3}\\$?)${old}(?!\\d)`, 'g'), `$1$2${next}`)}</f>`);
      }
      out.push(row); next++;
    }
    return { xml: head + out.join('') + rest, removed, lastRow: next - 1 };
  }

  function writeSource(M, plan) {
    let xml = M.sourceXml; const src = M.source; const sst = M.sst;
    let lastRow = src.lastRow; let removed = 0;
    const companiesLc = new Set(plan.batches.map(b => b.company.toLowerCase()));
    const monthName = MONTHS[plan.month];
    if (plan.replace) {
      let first = Infinity;
      for (const p of src.periods.values()) if (p.year === plan.year && p.month === monthName && companiesLc.has(String(p.company || '').toLowerCase())) first = Math.min(first, p.first);
      if (first !== Infinity) {
        const res = removeRows(xml, sst, (v) => v.A === plan.year && v.C === monthName && companiesLc.has(String(v.D || '').toLowerCase()), first);
        xml = res.xml; removed = res.removed; lastRow = res.lastRow;
      }
    }
    const rows = []; let r = lastRow; let totQ = 0, totR = 0, count = 0, nonPos = 0;
    let kitCount = 0, kitRows = 0; const kitMissing = new Set(); const idx = buildIndex(M.catalog);
    for (const b of plan.batches) {
      const agg = new Map();
      for (const l of b.lines) { const k = l.item; const a = agg.get(k) || { qty: 0, rub: 0 }; a.qty += l.qty; a.rub += lineRub(l); agg.set(k, a); }
      for (const [it, a] of agg) {
        if (!a.qty && !a.rub) continue;
        if (a.qty <= 0) { nonPos++; continue; } // возвратов больше или столько же, сколько продаж — не загружаем
        const qty = Math.round(a.qty * 1e6) / 1e6, rubV = Math.round(a.rub * 1e4) / 1e4;
        const kit = M.kitCols ? kitOf(M, it) : null;
        r++; rows.push(sourceRowXml(r, plan.year, plan.month, b.company, it, qty, rubV, M.sstIndex, M.kitCols ? { vid: kit ? 'Комплектом' : 'Оба' } : null));
        totQ += a.qty; totR += a.rub; count++;
        if (kit) {
          // раскладка на книги: шт = шт комплекта × кол-во в комплекте, руб — пропорционально себестоимости
          const parts = kit.map(p => ({ p, it: idx.byKey.get(p.book) })).filter(x => { if (!x.it) kitMissing.add(x.p.book); return !!x.it; });
          const w = parts.map(x => (x.p.cost || toNum(x.it['Себ-ть']) || 0) * x.p.qty); const tw = w.reduce((u, v) => u + v, 0);
          const from = normId(it['ISBN']);
          parts.forEach((x, i) => {
            const share = tw ? w[i] / tw : 1 / parts.length;
            r++; rows.push(sourceRowXml(r, plan.year, plan.month, b.company, x.it, Math.round(qty * x.p.qty * 1e6) / 1e6, Math.round(rubV * share * 1e4) / 1e4, M.sstIndex, { vid: 'По книгам', from }));
            kitRows++;
          });
          kitCount++;
        }
      }
    }
    const endIdx = xml.lastIndexOf('</sheetData>');
    xml = xml.slice(0, endIdx) + rows.join('') + xml.slice(endIdx);
    xml = xml.replace(/<dimension ref="A1:([A-Z]+)\d+"\/>/, `<dimension ref="A1:$1${r}"/>`);
    ({ xml, wbXml: M.wbXml } = syncFilter(xml, M.wbXml, 'Исходник', r));
    { const hz = healIds(xml, 'F'); xml = hz.xml; M.healed = (M.healed || 0) + hz.n; }
    M.files[M.sheets['Исходник']] = encode(xml);
    return { added: count, removed, totQ, totR, nonPos, firstRow: lastRow + 1, lastRow: r, kitCount, kitRows, kitMissing: Array.from(kitMissing) };
  }

  // Длинные коды (ISBN, штрих-коды) с дробным «хвостом» (9785919960719.998) — округляем до целого,
  // иначе ВПР не находит их в Каталоге, хотя на экране число выглядит так же.
  function healIds(xml, col) {
    let n = 0;
    xml = xml.replace(new RegExp(`(<c r="${col}\\d+"[^>]*><v>)(\\d{10,}\\.\\d+)</v>`, 'g'), (s0, a, v) => {
      const x = Number(v), r = Math.round(x); if (Math.abs(x - r) >= 0.01) return s0; n++; return a + r + '</v>';
    });
    return { xml, n };
  }

  // Фильтр листа (<autoFilter>) и скрытое имя _FilterDatabase в workbook.xml должны совпадать,
  // иначе Excel сообщает об ошибке в файле. Столбцы берём из имени (если есть), строку — последнюю.
  function syncFilter(xml, wbXml, sheet, r) {
    const re = new RegExp(`(<definedName\\b[^>]*name="_xlnm\\._FilterDatabase"[^>]*>'?${sheet}'?!)\\$?A\\$?1:\\$?([A-Z]+)\\$?\\d+`);
    const m = re.exec(wbXml); const fm = /<autoFilter ref="\$?A\$?1:\$?([A-Z]+)\$?\d+"/.exec(xml);
    const col = m ? m[2] : fm ? fm[1] : null; if (!col) return { xml, wbXml };
    const ref = `$A$1:$${col}$${r}`;
    if (m) wbXml = wbXml.replace(re, (s0, g1) => g1 + ref);
    if (fm) xml = xml.replace(/<autoFilter ref="[^"]*"/, `<autoFilter ref="A1:${col}${r}"`);
    return { xml, wbXml };
  }

  function finalize(M) {
    // если исправляли коды — пусть Excel пересчитает ВПР при открытии
    if (M.healed) M.wbXml = M.wbXml.replace(/<calcPr\b([^>]*?)\s*\/>/, (s0, a) => `<calcPr${a.replace(/\s*fullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"/>`);
    M.files['xl/workbook.xml'] = encode(M.wbXml);
    // calcChain пересоберёт Excel сам
    if (M.files['xl/calcChain.xml']) {
      delete M.files['xl/calcChain.xml'];
      const rp = 'xl/_rels/workbook.xml.rels';
      M.files[rp] = encode(decode(M.files[rp]).replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, ''));
      const ct = '[Content_Types].xml';
      M.files[ct] = encode(decode(M.files[ct]).replace(/<Override\b[^>]*calcChain[^>]*\/>/, ''));
    }
    // [Content_Types].xml и связи — первыми в архиве (некоторые программы этого требуют)
    const first = ['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'docProps/app.xml', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels'];
    const out = {};
    for (const k of first) if (M.files[k]) out[k] = M.files[k];
    for (const k of Object.keys(M.files)) if (!(k in out)) out[k] = M.files[k];
    M.files = out;
    return M.files;
  }

  // Автоматические правки каталога: BOOK_ID из отчёта/истории, доп. ISBN при совпадении по BOOK_ID
  function autoCatalogOps(M, foundLines, pairs) {
    const setBook = [], addAlt = []; const seenB = new Set(), seenA = new Set();
    const idx = buildIndex(M.catalog);
    if (pairs) for (const [id, book] of pairs) {
      const it = idx.byKey.get(id);
      if (it && !it.foreign && (it['BOOK_ID'] == null || it['BOOK_ID'] === '') && !seenB.has(it)) { setBook.push({ item: it, value: book, from: 'отчёт' }); seenB.add(it); }
    }
    for (const l of foundLines) {
      const it = l.item;
      if (l.book && (it['BOOK_ID'] == null || it['BOOK_ID'] === '') && !seenB.has(it)) { setBook.push({ item: it, value: l.book, from: 'отчёт' }); seenB.add(it); }
      if (l.via === 'bookId' && l.id && l.id !== it.key && !it.alt.includes(l.id) && !seenA.has(it.key + '|' + l.id)) { addAlt.push({ item: it, key: l.id, from: 'BOOK_ID' }); seenA.add(it.key + '|' + l.id); }
    }
    const used = new Set(M.catalog.items.map(i => normId(i['BOOK_ID'])).filter(Boolean));
    for (const s of setBook) used.add(s.value);
    for (const it of M.catalog.items) {
      if ((it['BOOK_ID'] != null && it['BOOK_ID'] !== '') || seenB.has(it) || it.foreign) continue;
      const b = M.source.bookByIsbn.get(it.key);
      if (b && !used.has(b)) { setBook.push({ item: it, value: b, from: 'история' }); used.add(b); seenB.add(it); }
    }
    return { setBook, addAlt };
  }

  // руб строки: если в отчёте сумма пустая — шт × Себ-ть из Каталога
  function lineRub(l, it) { it = it || l.item; if (!l.rubMissing) return l.rub; const c = toNum(it && it['Себ-ть']); return l.qty * c; }
  function aggregateByItem(lines) {
    const m = new Map();
    for (const l of lines) { const a = m.get(l.item) || { qty: 0, rub: 0, lines: 0, calc: 0 }; a.qty += l.qty; a.rub += lineRub(l); a.lines++; if (l.rubMissing) a.calc++; m.set(l.item, a); }
    return m;
  }
  // Некоторые выгрузки (например, отчёты Озона) пишут текст в ячейках t="str" числовыми
  // ссылками &#x...; — SheetJS их искажает. Заменяем ссылки на сами символы до чтения.
  function fixXlsxEntities(u8, fflateLib) {
    const ff = fflateLib || root.fflate; if (!ff) return u8;
    let files; try { files = ff.unzipSync(u8); } catch (e) { return u8; }
    let changed = false;
    for (const name of Object.keys(files)) {
      if (!/^xl\/(worksheets\/[^/]+|sharedStrings)\.xml$/i.test(name)) continue;
      const xml = decode(files[name]);
      if (!/&#x?[0-9a-f]+;/i.test(xml)) continue;
      const fixed = xml.replace(/&#(x[0-9a-f]+|\d+);/gi, (m, g) => {
        const cp = g[0].toLowerCase() === 'x' ? parseInt(g.slice(1), 16) : parseInt(g, 10);
        if (cp === 38 || cp === 60 || cp === 62 || cp === 34 || cp === 39 || (cp < 32 && cp !== 9 && cp !== 10 && cp !== 13) || cp > 0x10FFFF) return m;
        return String.fromCodePoint(cp);
      });
      if (fixed !== xml) { files[name] = encode(fixed); changed = true; }
    }
    return changed ? ff.zipSync(files, { level: 0 }) : u8;
  }
  root.Core = { explodeHistory, looksLikeKit, masterIssues, remapSource, kitOf, needsKit, suggestKit, applyKits, isKitFlag, normClient, isbnInText, lineRub, fixXlsxEntities, aggregateByItem, rowLabels, autoCatalogOps, MONTHS, quarterOf, normId, toNum, openMaster, buildIndex, lastPeriods, findHeader, headersOf, readSourceSheet, detectPeriod, matchLines, suggest, applyCatalog, writeSource, finalize, CAT_FIELDS };
})(typeof window !== 'undefined' ? window : globalThis);
