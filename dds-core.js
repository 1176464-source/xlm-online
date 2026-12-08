/* Внесение данных ДДС: расчёт и запись в прототип Cash Flow (xlsx). Работает и в браузере, и в Node (для проверки). */
(function (root) {
  'use strict';
  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const MON_RE = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
  const INC_SHEET = 'Поступления ДС';
  const EXP_SHEETS = ['Обязательства по месяцам (2026)', 'Обязательства по месяцам (2027)'];
  const FIRST_YEAR = 2025, LAST_YEAR = 2027; // столбцы C..AL на вкладках «Доходы» и «Расходы»
  const MP_CREDIT = 'выплаты по кредитам маркетплейсов';

  const norm = s => String(s == null ? '' : s).replace(/[\s\u00a0]+/g, ' ').trim().toLowerCase();
  const monthName = ym => MONTHS[ym % 100 - 1] + ' ' + Math.floor(ym / 100);
  const fmtMoney = n => (Math.round((n || 0) * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const r2 = n => Math.round((n || 0) * 100) / 100;

  // «2026 ДЕКАБРЬ», «Ноябрь 2026», «Сентябрь2026» → 202612 и т.п.
  function hdrMonth(s) {
    s = norm(s); if (!s || s.length > 20) return null;
    const m = s.match(/^(\d{4}) ?([а-яё]+)$/) || s.match(/^([а-яё]+) ?(\d{4})$/); if (!m) return null;
    const yFirst = /\d/.test(m[1]); const y = +(yFirst ? m[1] : m[2]); const w = yFirst ? m[2] : m[1];
    const k = MON_RE.findIndex(p => p === 'ма' ? /^ма[йя]$/.test(w) : w.startsWith(p));
    return k < 0 ? null : y * 100 + k + 1;
  }
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const s = String(v == null ? '' : v).replace(/[\s\u00a0]/g, '').replace(',', '.');
    return s && !isNaN(+s) ? +s : null;
  }
  // прошедший и текущий месяц относительно даты нажатия
  function targetMonths(d) {
    d = d || new Date(); const y = d.getFullYear(), m = d.getMonth() + 1;
    const prev = m === 1 ? (y - 1) * 100 + 12 : y * 100 + m - 1;
    return [prev, y * 100 + m];
  }

  // будущие месяцы: три ближайших после текущего (все статьи) и далее до конца последнего года прототипа (выборочные статьи)
  function futureMonths(d) {
    const cur = targetMonths(d)[1], lim = LAST_YEAR * 100 + 12; const near = [], far = [];
    let ym = cur;
    for (let i = 1; i < 60; i++) { ym = ym % 100 === 12 ? (Math.floor(ym / 100) + 1) * 100 + 1 : ym + 1; if (ym > lim) break; (i <= 3 ? near : far).push(ym); }
    return { near, far };
  }
  // статьи, которые сверяются в дальних месяцах
  const FAR_ARTS = ['выплаты по кредитам', 'выплаты по кредитам маркетплейсов', 'сочи', 'выдача займов', 'выплаты собственнику', 'налоги подоходные', 'налоги', 'ндс', 'фот', 'аренда офиса и склада', 'транспортные расходы', 'прочие расходы (связь, юрист и т.п.)', 'выплаты на поддержку фтг'];
  // статьи, по которым только предупреждаем о расхождении (решение владельца 07.12.2026)
  const WARN_ONLY = k => k.startsWith('оплата печати') || k.startsWith('оплата новых лицензий');
  const OTHER_CREDIT = 'выплаты по кредитам';

  // ---------- Чтение «Графика оплат» (SheetJS workbook) ----------
  function aggregate(XLSX, wb, months) {
    const want = new Set(months);
    const res = {}; const warn = []; const src = {};
    for (const ym of months) { res[ym] = { inc: { 'Опт': 0, 'МП': 0, 'Прочие': 0, 'Кредитование': 0, 'Партнерские': 0 }, exp: {}, incRows: 0, expRows: 0 }; src[ym] = { inc: false, exp: false }; }
    const rows = n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' });
    if (!wb.Sheets[INC_SHEET]) throw new Error(`в «Графике оплат» нет вкладки «${INC_SHEET}»`);
    let cur = null;
    rows(INC_SHEET).forEach((r, i) => {
      const hm = hdrMonth(r[0]); if (hm) { cur = hm; if (want.has(hm)) src[hm].inc = true; return; }
      if (!want.has(cur)) return;
      const v = num(r[1]); if (v == null || v === 0) return;
      const name = String(r[0]).trim(), t = norm(r[3]);
      let c = /кредит/i.test(name) ? 'Кредитование' : t === 'опт' ? 'Опт' : t === 'мп' ? 'МП' : t === 'прочие' ? 'Прочие' : t.startsWith('партнерск') || t.startsWith('партнёрск') ? 'Партнерские' : null;
      if (!c) { warn.push({ ym: cur, sheet: INC_SHEET, row: i + 1, name, amount: v, text: `не указан тип (Опт / МП / Прочие / Партнерские заказы)${t ? ': «' + r[3] + '»' : ''}, строка не учтена` }); return; }
      res[cur].inc[c] += v; res[cur].incRows++;
    });
    for (const n of EXP_SHEETS) {
      if (!wb.Sheets[n]) continue; cur = null;
      rows(n).forEach((r, i) => {
        const hm = hdrMonth(r[0]); if (hm) { cur = hm; if (want.has(hm)) src[hm].exp = true; return; }
        if (!want.has(cur)) return;
        if (/^итого/i.test(String(r[0]).trim())) return;
        const v = num(r[1]); if (v == null || v === 0) return;
        const art = String(r[4] == null ? '' : r[4]).replace(/\s+/g, ' ').trim();
        if (!art) { warn.push({ ym: cur, sheet: n, row: i + 1, name: String(r[0]).trim(), amount: v, text: 'не указана статья, строка не учтена' }); return; }
        const e = res[cur].exp; const k = norm(art);
        if (!e[k]) e[k] = { name: art, sum: 0 }; e[k].sum += v; res[cur].expRows++;
      });
    }
    for (const ym of months) {
      if (!src[ym].inc) warn.push({ ym, sheet: INC_SHEET, text: `не найден раздел «${monthName(ym)}», доходы за месяц будут нулевыми` });
      if (!src[ym].exp) warn.push({ ym, sheet: EXP_SHEETS.join(' / '), text: `не найден раздел «${monthName(ym)}», расходы за месяц будут нулевыми` });
    }
    return { res, warn, src };
  }

  // ---------- Работа с xlsx на уровне XML ----------
  const dec = s => s.replace(/&(lt|gt|quot|apos|amp);/g, (m, k) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[k]);
  const enc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function colNum(c) { let n = 0; for (const ch of c) n = n * 26 + ch.charCodeAt(0) - 64; return n; }
  function colName(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - 1 - m) / 26; } return s; }
  const splitRef = ref => { const m = ref.match(/^([A-Z]+)(\d+)$/); return { c: colNum(m[1]), r: +m[2] }; };
  const td = new TextDecoder(), te = new TextEncoder();
  const txt = (files, p) => files[p] ? td.decode(files[p]) : null;

  function sheetPaths(files) {
    const wb = txt(files, 'xl/workbook.xml'), rels = txt(files, 'xl/_rels/workbook.xml.rels');
    const map = {}; const rid = {};
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) { const id = (m[0].match(/Id="([^"]+)"/) || [])[1], t = (m[0].match(/Target="([^"]+)"/) || [])[1]; if (id && t) rid[id] = t.replace(/^\/?xl\//, '').replace(/^\//, ''); }
    for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) { const name = dec((m[0].match(/name="([^"]*)"/) || [])[1] || ''), id = (m[0].match(/r:id="([^"]+)"/) || [])[1]; if (rid[id]) map[name] = 'xl/' + rid[id]; }
    return map;
  }
  function sharedStrings(files) {
    const x = txt(files, 'xl/sharedStrings.xml'); if (!x) return [];
    const out = [];
    for (const m of x.matchAll(/<si>([\s\S]*?)<\/si>/g)) { let s = ''; for (const t of m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) s += t[1]; out.push(dec(s)); }
    return out;
  }
  const CELL_RE = ref => new RegExp('<c r="' + ref + '"(?=[\\s/>])[^>]*?(?:/>|>[\\s\\S]*?</c>)');
  function getCell(xml, ref, sst) {
    const m = xml.match(CELL_RE(ref)); if (!m) return null;
    const c = m[0]; const head = c.match(/^<c\b[^>]*?\/?>/)[0];
    const s = (head.match(/\ss="(\d+)"/) || [])[1]; const t = (head.match(/\st="(\w+)"/) || [])[1];
    const fm = c.match(/<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/);
    const vm = c.match(/<v>([\s\S]*?)<\/v>/); const im = c.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/);
    let v = null;
    if (t === 's' && vm) v = (sst || [])[+vm[1]];
    else if (t === 'str' && vm) v = dec(vm[1]);
    else if (t === 'inlineStr' && im) v = dec(im[1]);
    else if (t === 'b' && vm) v = vm[1] === '1';
    else if (vm) v = +vm[1];
    return { raw: c, s, t, f: fm ? (fm[2] != null ? dec(fm[2]) : '') : null, fattr: fm ? fm[1] : '', v };
  }
  const numV = c => c && typeof c.v === 'number' && isFinite(c.v) ? c.v : 0;
  function cellXml(ref, s, val) {
    const sa = s != null ? ` s="${s}"` : '';
    if (val == null || val === '' ) return `<c r="${ref}"${sa}/>`;
    if (val.f != null) return `<c r="${ref}"${sa}><f>${enc(val.f)}</f>${val.v != null && val.v !== '' ? '<v>' + String(r2(val.v)) + '</v>' : ''}</c>`;
    if (typeof val === 'number') return `<c r="${ref}"${sa}><v>${String(val)}</v></c>`;
    return `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${enc(val)}</t></is></c>`;
  }
  function setCell(xml, ref, val) {
    const { c: cn, r: rn } = splitRef(ref);
    const old = xml.match(CELL_RE(ref));
    if (old) {
      const s = (old[0].match(/^<c\b[^>]*?\ss="(\d+)"/) || [])[1];
      if (/<f\b[^>]*\bref="/.test(old[0]) && /t="shared"/.test(old[0])) throw new Error('ячейка ' + ref + ' — начало группы общих формул');
      return xml.slice(0, old.index) + cellXml(ref, s, val) + xml.slice(old.index + old[0].length);
    }
    if (val == null || val === '') return xml; // нечего очищать
    const rowRe = new RegExp('<row r="' + rn + '"(?=[\\s>/])[^>]*?(?:/>|>([\\s\\S]*?)</row>)');
    const rm = xml.match(rowRe);
    if (rm) {
      const body = rm[1] || ''; let style = null, insertAt = body.length;
      for (const m of body.matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)) {
        const k = colNum(m[1]); if (k < cn) { style = (m[0].match(/^<c\b[^>]*?\ss="(\d+)"/) || [])[1] || style; } else { insertAt = m.index; break; }
      }
      const head = rm[0].match(/^<row\b[^>]*?(\/?)>/); const headClean = head[0].replace(/\sspans="[^"]*"/, '').replace(/\/>$/, '>');
      const nb = body.slice(0, insertAt) + cellXml(ref, style, val) + body.slice(insertAt);
      return xml.slice(0, rm.index) + headClean + nb + '</row>' + xml.slice(rm.index + rm[0].length);
    }
    // строки нет — вставляем по порядку
    const sd = xml.match(/<sheetData\s*\/>/);
    const rowXml = `<row r="${rn}">${cellXml(ref, null, val)}</row>`;
    if (sd) return xml.slice(0, sd.index) + '<sheetData>' + rowXml + '</sheetData>' + xml.slice(sd.index + sd[0].length);
    let pos = xml.indexOf('</sheetData>');
    for (const m of xml.matchAll(/<row r="(\d+)"/g)) if (+m[1] > rn) { pos = m.index; break; }
    return xml.slice(0, pos) + rowXml + xml.slice(pos);
  }

  // сдвиг относительных ссылок формулы (для разворота общих формул)
  function shiftFormula(f, dr, dc) {
    let out = '', i = 0;
    const re = /(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])|(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})(?![A-Za-z0-9_(])/y;
    while (i < f.length) {
      const ch = f[i];
      if (ch === '"' || ch === "'") { let j = i + 1; while (j < f.length) { if (f[j] === ch) { if (f[j + 1] === ch) { j += 2; continue; } break; } j++; } out += f.slice(i, j + 1); i = j + 1; continue; }
      const prev = i ? f[i - 1] : '';
      if (/[A-Z$]/.test(ch) && !/[A-Za-z0-9_.\u0400-\u04FF]/.test(prev)) {
        re.lastIndex = i; const m = re.exec(f);
        if (m) {
          if (m[2]) out += (m[1] ? '$' + m[2] : colName(colNum(m[2]) + dc)) + (m[3] ? '$' + m[4] : String(+m[4] + dr));
          else out += (m[5] ? '$' + m[6] : colName(colNum(m[6]) + dc)) + ':' + (m[7] ? '$' + m[8] : colName(colNum(m[8]) + dc));
          i = re.lastIndex; continue;
        }
      }
      out += ch; i++;
    }
    return out;
  }
  function expandShared(xml) {
    if (!/t="shared"/.test(xml)) return xml;
    const masters = {};
    for (const m of xml.matchAll(/<f\b([^>]*?\bt="shared"[^>]*?)(\/?)>/g)) {
      if (m[2] || !/\bref="/.test(m[1])) continue;
      const si = (m[1].match(/si="(\d+)"/) || [])[1];
      const cs = xml.lastIndexOf('<c r="', m.index); const ref = xml.slice(cs + 6, xml.indexOf('"', cs + 6));
      const fe = xml.indexOf('</f>', m.index); masters[si] = { ref, f: dec(xml.slice(m.index + m[0].length, fe)) };
    }
    for (const m of []) {
      const si = (m[2].match(/si="(\d+)"/) || [])[1]; if (si != null && /\bref="/.test(m[2])) masters[si] = { ref: m[1], f: dec(m[3]) };
    }
    return xml.replace(/<c r="([A-Z]+\d+)"([^>\/]*)>((?:(?!<\/c>)[\s\S])*?)<f\b([^>]*\bt="shared"[^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/g, (all, ref, attrs, pre, fa, ftext) => {
      const si = (fa.match(/si="(\d+)"/) || [])[1]; const M = masters[si];
      if (!M) return all;
      const a = splitRef(M.ref), b = splitRef(ref);
      const f = ref === M.ref ? M.f : shiftFormula(M.f, b.r - a.r, b.c - a.c);
      return `<c r="${ref}"${attrs}>${pre}<f>${enc(f)}</f>`;
    });
  }

  // ---------- План изменений ----------
  const INC_ROWS = { label: { 3: 'выручка от существующего каталога опт', 4: 'выручка от предзаказов', 5: 'выручка от новинок', 6: 'выручка от существующего каталога маркетплейсы', 7: 'выручка от новинок', 8: 'выручка от партнерских заказов', 9: 'прочие доходы', 13: 'кредитование', 26: 'опт', 27: 'мп', 28: 'проч', 29: 'кредит' } };

  // Файл, пересохранённый сторонним редактором, может хранить разметку с префиксом («<s:c>» вместо «<c>»).
  // Приводим такие части к обычному виду, чтобы чтение и запись ячеек работали одинаково.
  function normalize(files) {
    for (const k of Object.keys(files)) {
      if (!/\.(xml|rels)$/.test(k)) continue;
      let t = td.decode(files[k]);
      const m = t.match(/xmlns:(\w+)="http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main"/);
      if (!m || t.indexOf('<' + m[1] + ':') < 0) continue;
      if (/<[\w:]+[^>]*\sxmlns="/.test(t.slice(0, 600))) continue;
      const p = m[1];
      t = t.split('</' + p + ':').join('</').split('<' + p + ':').join('<').replace('xmlns:' + p + '="', 'xmlns="');
      files[k] = te.encode(t);
    }
    return files;
  }

  function readPrototype(files) {
    const paths = sheetPaths(files); const sst = sharedStrings(files);
    for (const n of ['Доходы', 'Расходы']) if (!paths[n]) throw new Error(`в прототипе нет вкладки «${n}»`);
    return { paths, sst, inc: txt(files, paths['Доходы']), exp: txt(files, paths['Расходы']), set: paths['Настройки'] ? txt(files, paths['Настройки']) : null };
  }
  function colOf(ym) {
    const y = Math.floor(ym / 100), m = ym % 100;
    if (y < FIRST_YEAR || y > LAST_YEAR) throw new Error(`месяц ${monthName(ym)} вне прототипа (столбцы есть с января ${FIRST_YEAR} по декабрь ${LAST_YEAR})`);
    return colName(3 + (y - FIRST_YEAR) * 12 + (m - 1));
  }
  const label = (xml, ref, sst) => { const c = getCell(xml, ref, sst); return c && c.v != null ? String(c.v) : ''; };

  function plan(files, agg, months, fut) {
    const P = readPrototype(files); const sst = P.sst;
    // проверка структуры «Доходов»
    for (const [r, want] of Object.entries(INC_ROWS.label)) {
      const got = norm(label(P.inc, 'B' + r, sst));
      if (!got.startsWith(want)) throw new Error(`на вкладке «Доходы» в строке ${r} ожидалась статья «${want}», а там «${got || 'пусто'}». Структура прототипа изменилась, запись остановлена`);
    }
    // «Расходы»: строки плана 3..24 и блок «Статья»
    let blockStart = 0, blockEnd = 0; const planRows = []; const block = {};
    for (let r = 3; r <= 80; r++) { const b = label(P.exp, 'B' + r, sst); if (norm(b) === 'статья') { blockStart = r; break; } }
    if (!blockStart) throw new Error('на вкладке «Расходы» не найден блок «Статья»');
    for (let r = blockStart + 1; r <= blockStart + 40; r++) { const b = label(P.exp, 'B' + r, sst); if (!b || /^итого/i.test(b.trim())) { blockEnd = r - 1; break; } block[norm(b)] = { row: r, name: b.trim() }; }
    for (let r = 3; r <= 24; r++) { const b = label(P.exp, 'B' + r, sst); const k = norm(b); if (k && block[k] && k !== MP_CREDIT) planRows.push({ row: r, key: k, name: b.trim() }); }
    const changes = []; const lines = []; const unknownArt = [];
    for (const ym of months) {
      const col = colOf(ym), cn = colNum(col), prev = colName(cn - 1);
      const hdrI = norm(label(P.inc, col + '2', sst)), hdrE = norm(label(P.exp, col + '2', sst)), mn = norm(MONTHS[ym % 100 - 1]);
      if (hdrI && !hdrI.startsWith(mn)) throw new Error(`на вкладке «Доходы» в столбце ${col} стоит «${hdrI}», а ожидался ${MONTHS[ym % 100 - 1]}`);
      if (hdrE && !hdrE.startsWith(mn)) throw new Error(`на вкладке «Расходы» в столбце ${col} стоит «${hdrE}», а ожидался ${MONTHS[ym % 100 - 1]}`);
      const A = agg.res[ym]; const ci = r => getCell(P.inc, col + r, sst); const ce = r => getCell(P.exp, col + r, sst);
      const mp9 = numV(getCell(P.exp, col + '9', sst)); // выплаты по кредитам МП того же месяца, как в исходном файле
      const incPlan = [
        { row: 3, val: r2(A.inc['Опт']), f: `${col}26`, src: 'Поступления ДС, тип «Опт»' },
        { row: 4, val: 0, f: null, src: 'предзаказы за прошедший и текущий месяц не заполняются' },
        { row: 5, val: 0, f: null, src: 'новинки за прошедший и текущий месяц не заполняются' },
        { row: 6, val: r2(A.inc['МП'] + mp9), f: `${col}27+'Расходы'!${col}9`, src: `Поступления ДС, тип «МП» + выплаты по кредитам МП за ${MONTHS[ym % 100 - 1].toLowerCase()} (Расходы!${col}9)` },
        { row: 7, val: 0, f: null, src: 'новинки за прошедший и текущий месяц не заполняются' },
        { row: 8, val: r2(A.inc['Партнерские']), f: `${col}30`, src: 'Поступления ДС, тип «Партнерские заказы»' },
        { row: 9, val: r2(A.inc['Прочие']), f: `${col}28`, src: 'Поступления ДС, тип «Прочие»' },
        { row: 13, val: r2(A.inc['Кредитование']), f: `${col}29`, src: 'Поступления ДС, строки с «кредит»' },
      ];
      for (const p of incPlan) {
        const c = ci(p.row); const was = r2(numV(c));
        lines.push({ ym, tab: 'Доходы', row: p.row, article: label(P.inc, 'B' + p.row, sst).trim(), was, now: p.val, diff: r2(p.val - was), src: p.src });
        changes.push({ sheet: 'inc', ref: col + p.row, val: p.f ? { f: p.f, v: p.val } : null });
      }
      changes.push({ sheet: 'inc', ref: col + 26, val: r2(A.inc['Опт']) || null });
      changes.push({ sheet: 'inc', ref: col + 27, val: r2(A.inc['МП']) || null });
      changes.push({ sheet: 'inc', ref: col + 28, val: r2(A.inc['Прочие']) || null });
      changes.push({ sheet: 'inc', ref: col + 29, val: r2(A.inc['Кредитование']) || null });
      changes.push({ sheet: 'inc', ref: col + 30, val: r2(A.inc['Партнерские']) || null });
      if (!label(P.inc, 'B30', sst).trim()) changes.push({ sheet: 'inc', ref: 'B30', val: 'партн' });
      // расходы
      const used = new Set();
      for (const pr of planRows) {
        const e = A.exp[pr.key]; used.add(pr.key); const v = r2(e ? e.sum : 0);
        const was = r2(numV(ce(pr.row)));
        lines.push({ ym, tab: 'Расходы', row: pr.row, article: pr.name, was, now: v, diff: r2(v - was), src: 'Обязательства по месяцам, статья «' + pr.name + '»' });
        changes.push({ sheet: 'exp', ref: col + block[pr.key].row, val: v || null });
        changes.push({ sheet: 'exp', ref: col + pr.row, val: { f: `VLOOKUP($B${pr.row},$B$${blockStart}:${col}$${blockEnd},${cn - 1},FALSE)`, v } });
      }
      for (const [k, e] of Object.entries(A.exp)) if (!used.has(k)) unknownArt.push({ ym, name: e.name, sum: e.sum, mp: k === MP_CREDIT });
    }
    const kind = {}; months.forEach(ym => { kind[ym] = 'fact'; });
    const notes = []; let allMonths = months.slice();
    if (fut && fut.agg) {
      const kp = P.paths['Кредиты']; const kx = kp ? txt(files, kp) : null;
      // строки вкладки «Кредиты»: столбец A — год (только в первой строке года), B — месяц
      const kRow = {};
      if (kx) { let y = null; for (let r = 3; r <= 200; r++) { const a = getCell(kx, 'A' + r, sst), b = label(kx, 'B' + r, sst); const av = a ? num(a.v) : null; if (av && av > 2000 && av < 2100) y = av; const k = MON_RE.findIndex(p => p === 'ма' ? /^ма[йя]$/.test(norm(b)) : norm(b).startsWith(p)); if (y && k >= 0) kRow[y * 100 + k + 1] = r; } }
      const kSum = (r, c1, c2) => { let t = 0; for (let c = colNum(c1); c <= colNum(c2); c++) t += numV(getCell(kx, colName(c) + r, sst)); return r2(t); };
      const expRows = []; for (let r = 3; r <= 24; r++) { const b = label(P.exp, 'B' + r, sst); if (b.trim() && !/^итого/i.test(b.trim())) expRows.push({ row: r, key: norm(b), name: b.trim() }); }
      const known = new Set(expRows.map(e => e.key));
      const groups = [['near', fut.near || []], ['far', fut.far || []]];
      for (const [kd, list] of groups) for (const ym of list) {
        let col; try { col = colOf(ym); } catch (e) { continue; }
        const hdrE = norm(label(P.exp, col + '2', sst)), mn = norm(MONTHS[ym % 100 - 1]);
        if (hdrE && !hdrE.startsWith(mn)) throw new Error(`на вкладке «Расходы» в столбце ${col} стоит «${hdrE}», а ожидался ${MONTHS[ym % 100 - 1]}`);
        if (!fut.agg.src[ym] || !fut.agg.src[ym].exp) { notes.push({ ym, text: `в «Обязательствах по месяцам» нет раздела «${monthName(ym)}», месяц не проверялся` }); continue; }
        kind[ym] = kd; allMonths.push(ym);
        const A = fut.agg.res[ym];
        for (const er of expRows) {
          if (kd === 'far' && !FAR_ARTS.includes(er.key)) continue;
          const c = getCell(P.exp, col + er.row, sst); const was = r2(numV(c));
          const e = A.exp[er.key]; const g = r2(e ? e.sum : 0);
          const base = { ym, kind: kd, tab: 'Расходы', row: er.row, article: er.name, was };
          if (er.key === MP_CREDIT) {
            const kr = kRow[ym]; if (!kx || !kr) { notes.push({ ym, text: `на вкладке «Кредиты» не найдена строка за ${monthName(ym)}, кредиты МП не проверены` }); continue; }
            const v = kSum(kr, 'C', 'J'); const f = `'Кредиты'!V${kr}`; const fOk = c && c.f != null && c.f.replace(/\$/g, '') === f;
            lines.push(Object.assign(base, { now: v, diff: r2(v - was), src: `вкладка «Кредиты», ${MONTHS[ym % 100 - 1].toLowerCase()} (V${kr})` + (fOk ? '' : '; восстановлена ссылка на вкладку «Кредиты»') }));
            if (!fOk || Math.abs(v - was) >= 0.005) changes.push({ sheet: 'exp', ref: col + er.row, val: { f, v } });
            if (Math.abs(g) >= 0.005 && Math.abs(g - v) >= 0.005) notes.push({ ym, text: `«${er.name}»: в «Обязательствах» ${fmtMoney(g)}, на вкладке «Кредиты» ${fmtMoney(v)} — взято по вкладке «Кредиты»` });
            continue;
          }
          if (WARN_ONLY(er.key)) {
            const srcName = c && c.f ? (/Бюджеты на печать/.test(c.f) ? '«Бюджеты на печать»' : /Road Map/.test(c.f) ? 'Road Map' : 'формула ' + c.f) : 'значение в прототипе';
            const d = r2(was - g);
            lines.push(Object.assign(base, { now: was, diff: 0, ref: g, warn: Math.abs(d) >= 0.005, src: `не исправляется, остаётся ${srcName}` + (Math.abs(d) >= 0.005 ? `; в «Обязательствах» ${fmtMoney(g)}, расхождение ${fmtMoney(d)}` : '; совпадает с «Обязательствами»') }));
            if (Math.abs(d) >= 0.005) notes.push({ ym, warn: true, text: `«${er.name}»: в прототипе ${fmtMoney(was)} (${srcName}), в «Обязательствах» ${fmtMoney(g)}, расхождение ${fmtMoney(d)}. Не исправляется` });
            continue;
          }
          let src = 'Обязательства по месяцам, статья «' + er.name + '»';
          if (er.key === OTHER_CREDIT && kx && kRow[ym]) {
            const w = kSum(kRow[ym], 'L', 'R');
            if (Math.abs(w - g) >= 0.005) { src += `; на вкладке «Кредиты» ${fmtMoney(w)}`; notes.push({ ym, warn: true, text: `«${er.name}»: в «Обязательствах» ${fmtMoney(g)}, на вкладке «Кредиты» (кредиты прочие) ${fmtMoney(w)}, расхождение ${fmtMoney(r2(g - w))}. Взято по «Обязательствам»` }); }
          }
          lines.push(Object.assign(base, { now: g, diff: r2(g - was), src }));
          if (Math.abs(g - was) >= 0.005) changes.push({ sheet: 'exp', ref: col + er.row, val: g || null });
        }
        for (const [k, e] of Object.entries(A.exp)) if (!known.has(k)) unknownArt.push({ ym, name: e.name, sum: e.sum, mp: false });
      }
    }
    const tot = {};
    for (const ym of allMonths) {
      const L = lines.filter(l => l.ym === ym);
      const s = (tab, k) => r2(L.filter(l => l.tab === tab).reduce((a, l) => a + l[k], 0));
      tot[ym] = { incWas: s('Доходы', 'was'), incNow: s('Доходы', 'now'), expWas: s('Расходы', 'was'), expNow: s('Расходы', 'now') };
    }
    return { months: allMonths, fact: months, kind, notes, lines, changes, unknownArt, tot, blockStart, blockEnd };
  }

  function lastDaySerial(ym) { const y = Math.floor(ym / 100), m = ym % 100; return Math.round((Date.UTC(y, m, 0) - Date.UTC(1899, 11, 30)) / 864e5); }
  function serialToStr(n) { if (typeof n !== 'number') return n == null ? '' : String(n); const d = new Date(Date.UTC(1899, 11, 30) + n * 864e5); const p = x => String(x).padStart(2, '0'); return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`; }
  function closedMonth(files) {
    const P = readPrototype(files); if (!P.set) return null;
    for (let r = 1; r <= 30; r++) if (/последний закрытый месяц/i.test(label(P.set, 'A' + r, P.sst))) { const c = getCell(P.set, 'B' + r, P.sst); return { ref: 'B' + r, v: c ? c.v : null }; }
    return null;
  }

  // запись: возвращает новый набор файлов (входной не меняется)
  function apply(files, pl, opts) {
    opts = opts || {};
    const out = Object.assign({}, files);
    const P = readPrototype(files);
    let inc = expandShared(P.inc), exp = expandShared(P.exp);
    for (const ch of pl.changes) { if (ch.sheet === 'inc') inc = setCell(inc, ch.ref, ch.val); else exp = setCell(exp, ch.ref, ch.val); }
    out[P.paths['Доходы']] = te.encode(inc); out[P.paths['Расходы']] = te.encode(exp);
    const journal = [];
    if (opts.closeMonth && P.set) {
      const cm = closedMonth(files);
      if (cm) { const nv = lastDaySerial(pl.months[0]); out[P.paths['Настройки']] = te.encode(setCell(P.set, cm.ref, nv));
        journal.push(['Настройки', 'Последний закрытый месяц (факт)', null, null, null, `было ${serialToStr(cm.v)}, стало ${serialToStr(nv)}`]); }
    }
    // журнал
    const jp = P.paths['Журнал загрузок ДДС'];
    if (jp) {
      let j = txt(files, jp);
      let last = 1;
      for (const m of j.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) if (/<v>|<is>|<f>/.test(m[2])) last = Math.max(last, +m[1]);
      const stamp = opts.stamp || new Date(); const p = x => String(x).padStart(2, '0');
      const ts = `${p(stamp.getDate())}.${p(stamp.getMonth() + 1)}.${stamp.getFullYear()} ${p(stamp.getHours())}:${p(stamp.getMinutes())}`;
      const rows = [];
      for (const ym of pl.months) {
        const L = pl.lines.filter(l => l.ym === ym && Math.abs(l.diff) >= 0.005);
        const fact = !pl.kind || pl.kind[ym] === 'fact';
        if (!fact && !L.length) continue;
        for (const l of L) rows.push([ts, monthName(ym) + (fact ? '' : ' (план)'), l.tab, l.article, l.was, l.now, l.diff, l.src]);
        const t = pl.tot[ym];
        if (!fact) { rows.push([ts, monthName(ym) + ' (план)', 'Расходы', 'Расходы ИТОГО (по проверяемым статьям)', t.expWas, t.expNow, r2(t.expNow - t.expWas), '']); continue; }
        rows.push([ts, monthName(ym), 'Доходы', 'Доходы ИТОГО (по загружаемым статьям)', t.incWas, t.incNow, r2(t.incNow - t.incWas), L.length ? '' : 'без изменений']);
        rows.push([ts, monthName(ym), 'Расходы', 'Расходы ИТОГО (по загружаемым статьям)', t.expWas, t.expNow, r2(t.expNow - t.expWas), '']);
      }
      for (const jr of journal) rows.push([ts, '', ...jr]);
      if (opts.comment) rows.push([ts, '', '', 'Комментарий', null, null, null, opts.comment]);
      rows.forEach((r, i) => { const rn = last + 1 + i; r.forEach((v, k) => { if (v != null && v !== '') j = setCell(j, colName(k + 1) + rn, v); }); });
      out[jp] = te.encode(j);
    }
    // пересчёт при открытии и сброс цепочки вычислений
    let wb = txt(out, 'xl/workbook.xml');
    if (/<calcPr\b[^>]*fullCalcOnLoad=/.test(wb)) wb = wb.replace(/fullCalcOnLoad="[^"]*"/, 'fullCalcOnLoad="1"');
    else if (/<calcPr\b/.test(wb)) wb = wb.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"');
    else wb = wb.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
    out['xl/workbook.xml'] = te.encode(wb);
    if (out['xl/calcChain.xml']) {
      delete out['xl/calcChain.xml'];
      out['[Content_Types].xml'] = te.encode(txt(out, '[Content_Types].xml').replace(/<Override[^>]*calcChain[^>]*\/>/g, ''));
      out['xl/_rels/workbook.xml.rels'] = te.encode(txt(out, 'xl/_rels/workbook.xml.rels').replace(/<Relationship[^>]*calcChain[^>]*\/>/g, ''));
    }
    return out;
  }
  // порядок файлов в архиве: [Content_Types].xml и связи первыми
  function ordered(files) {
    const first = ['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'docProps/app.xml', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels'];
    const o = {}; for (const k of first) if (files[k]) o[k] = files[k]; for (const k of Object.keys(files)) if (!(k in o)) o[k] = files[k]; return o;
  }

  root.DDSCore = { colNum, colName, normalize, MONTHS, monthName, hdrMonth, num, targetMonths, futureMonths, aggregate, plan, apply, ordered, closedMonth, serialToStr, lastDaySerial, expandShared, shiftFormula, getCell, setCell, sheetPaths, sharedStrings, colOf, INC_SHEET, EXP_SHEETS };
})(typeof window !== 'undefined' ? window : globalThis);
