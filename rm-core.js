/* Редактирование готовности макетов: сдвиг пунктов 3–7 книги в Road Map прототипа. Работает в браузере и в Node. */
(function (root) {
  'use strict';
  const D = root.DDSCore;
  const SHEET = 'Road Map';
  const FIRST_YEAR = 2025, LAST_YEAR = 2027, FIRST_COL = 6; // F = январь 2025, AO = декабрь 2027
  const STAGES = { 1: '1. Оплата лицензий', 2: '2. Размещение предзаказов', 3: '3. Готовность к печати', 4: '4. Выходит из печати', 5: '5. Оплата печати', 6: '6. Прогноз продаж, шт', 7: '7. Прогноз продаж, руб' };
  const MOVE = [3, 4, 6, 7]; // строки, которые переносятся; п.5 пересчитывается формулами от п.4
  const norm = s => String(s == null ? '' : s).replace(/[\s\u00a0]+/g, ' ').trim().toLowerCase();
  const r2 = n => Math.round((n || 0) * 100) / 100;
  const td = new TextDecoder(), te = new TextEncoder();
  const { colNum, colName } = D;
  const LAST_YM = LAST_YEAR * 100 + 12;

  const rmColIdx = ym => FIRST_COL + (Math.floor(ym / 100) - FIRST_YEAR) * 12 + (ym % 100 - 1);
  const rmCol = ym => colName(rmColIdx(ym));
  const idxYm = i => { const n = i - FIRST_COL; return (FIRST_YEAR + Math.floor(n / 12)) * 100 + (n % 12) + 1; };
  const addM = (ym, k) => { const n = Math.floor(ym / 100) * 12 + (ym % 100 - 1) + k; return Math.floor(n / 12) * 100 + (n % 12) + 1; };
  const diffM = (a, b) => (Math.floor(b / 100) * 12 + b % 100) - (Math.floor(a / 100) * 12 + a % 100);
  const curYm = d => { d = d || new Date(); return d.getFullYear() * 100 + d.getMonth() + 1; };
  const filled = c => c && (c.f != null && c.f !== '' || (c.v != null && c.v !== '' && c.v !== 0));
  const nonZeroVal = c => c && c.v != null && c.v !== '' && c.v !== 0;

  // строки листа: номер → {start, end, xml}
  function indexRows(xml) {
    const rows = new Map();
    for (const m of xml.matchAll(/<row r="(\d+)"(?=[\s>\/])[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)) rows.set(+m[1], { start: m.index, end: m.index + m[0].length, xml: m[0] });
    return rows;
  }

  // сдвиг столбца только у ссылок на строки книги (rows) и только у относительных столбцов
  function shiftBookRefs(f, k, rows) {
    let out = '', i = 0;
    const re = /(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/y;
    while (i < f.length) {
      const ch = f[i];
      if (ch === '"' || ch === "'") { let j = i + 1; while (j < f.length) { if (f[j] === ch) { if (f[j + 1] === ch) { j += 2; continue; } break; } j++; } out += f.slice(i, j + 1); i = j + 1; continue; }
      const prev = i ? f[i - 1] : '';
      if (/[A-Z$]/.test(ch) && !/[A-Za-z0-9_.\u0400-\u04FF!]/.test(prev)) {
        re.lastIndex = i; const m = re.exec(f);
        if (m) { const row = +m[4]; const sc = !m[1] && rows.has(row); out += (m[1] ? '$' + m[2] : colName(colNum(m[2]) + (sc ? k : 0))) + (m[3] ? '$' : '') + m[4]; i = re.lastIndex; continue; }
      }
      out += ch; i++;
    }
    return out;
  }

  function readRoadMap(files, today) {
    const paths = D.sheetPaths(files); const sst = D.sharedStrings(files);
    if (!paths[SHEET]) throw new Error('в прототипе нет вкладки «Road Map»');
    const xml = D.expandShared(td.decode(files[paths[SHEET]]));
    const rows = indexRows(xml);
    const cell = (r, c) => { const R = rows.get(r); return R ? D.getCell(R.xml, c + r, sst) : null; };
    const txt = (r, c) => { const x = cell(r, c); return x && x.v != null ? String(x.v) : ''; };
    // проверка шапки: строка 3 — месяцы, F3 = Январь, AO3 = Декабрь
    if (!/^январ/i.test(txt(3, 'F')) || !/^декабр/i.test(txt(3, 'AO')) || norm(txt(3, 'E')) !== 'этапы') throw new Error('структура вкладки «Road Map» изменилась: ожидались «Этапы» в E3, январь 2025 в F3 и декабрь 2027 в AO3');
    const cur = curYm(today); const curIdx = Math.max(FIRST_COL, rmColIdx(Math.min(cur, LAST_YM))); const endIdx = rmColIdx(LAST_YM);
    const settings = readShares(files, paths, sst);
    const books = []; let b = null;
    const maxRow = Math.max(...rows.keys());
    for (let r = 4; r <= maxRow; r++) {
      const e = norm(txt(r, 'E')); const st = Object.keys(STAGES).find(k => norm(STAGES[k]) === e);
      if (!st) continue;
      const name = txt(r, 'B').trim(), isbn = txt(r, 'C').trim();
      if (!b || b.name !== name || b.isbn !== isbn || b.rows[st]) { b = { name, isbn, no: txt(r, 'A'), year: txt(r, 'D'), rows: {} }; books.push(b); }
      b.rows[st] = r;
    }
    const out = [];
    for (const bk of books) {
      if (!bk.rows[3] || !bk.rows[4] || !bk.rows[6] || !bk.rows[7]) continue;
      const ready = [];
      for (let i = FIRST_COL; i <= endIdx; i++) if (nonZeroVal(cell(bk.rows[3], colName(i)))) ready.push(idxYm(i));
      if (!ready.length) continue;
      const block = [];
      if (ready[0] < cur) block.push(`готовность уже наступила (${D.monthName(ready[0])})`);
      for (const st of [4, 6]) for (let i = FIRST_COL; i < curIdx; i++) if (nonZeroVal(cell(bk.rows[st], colName(i)))) { block.push(st === 4 ? 'есть тиражи в прошедших месяцах' : 'есть продажи в прошедших месяцах (факт)'); break; }
      bk.key = bk.rows[3]; bk.ready = ready; bk.block = block;
      out.push(bk);
    }
    return { xml, rows, sst, paths, books: out, cur, curIdx, endIdx, settings, cell };
  }

  // доли ОПТ/МП для новинок и признак «Расходы/Доходы считают из Road Map» по месяцам
  function readShares(files, paths, sst) {
    const res = { opt: 0.75, mp: 0.25, incFromRm: {}, expFromRm: {} };
    if (paths['Настройки']) {
      const x = td.decode(files[paths['Настройки']]);
      for (let r = 1; r <= 40; r++) { const a = D.getCell(x, 'A' + r, sst); const v = D.getCell(x, 'B' + r, sst); if (!a || !v || typeof v.v !== 'number') continue; const t = norm(a.v);
        if (/доля опт в выручке новинок/.test(t)) res.opt = v.v; if (/доля маркетплейсов в выручке новинок/.test(t)) res.mp = v.v; }
    }
    const inc = paths['Доходы'] && td.decode(files[paths['Доходы']]); const exp = paths['Расходы'] && td.decode(files[paths['Расходы']]);
    for (let ym = FIRST_YEAR * 100 + 1; ym <= LAST_YM; ym = addM(ym, 1)) {
      const c = D.colOf(ym);
      const f5 = inc && D.getCell(inc, c + '5', sst), f7 = inc && D.getCell(inc, c + '7', sst), f6 = exp && D.getCell(exp, c + '6', sst);
      const rm = x => x && x.f && /Road Map/.test(x.f) && /7\. Прогноз продаж, руб/.test(x.f);
      res.incFromRm[ym] = (rm(f5) ? res.opt : 0) + (rm(f7) ? res.mp : 0);
      res.expFromRm[ym] = !!(f6 && f6.f && /Road Map/.test(f6.f) && /5\. Оплата печати/.test(f6.f));
    }
    return res;
  }

  // план сдвига: edits = [{key, ym}] (новый месяц готовности)
  function plan(RM, edits) {
    const { cell, curIdx, endIdx, settings } = RM;
    const changes = []; const res = []; const impact = {};
    for (let ym = idxYm(curIdx); ym <= LAST_YM; ym = addM(ym, 1)) impact[ym] = { inc: 0, exp: 0 };
    for (const ed of edits) {
      const bk = RM.books.find(b => b.key === ed.key); if (!bk) throw new Error('книга не найдена в Road Map');
      const k = diffM(bk.ready[0], ed.ym); if (!k) continue;
      const R = { book: bk, from: bk.ready[0], to: ed.ym, k, moves: {}, dropped: [], errors: bk.block.slice(), warns: [] };
      if (ed.ym < RM.cur) R.errors.push('новый месяц готовности в прошлом');
      if (ed.ym > LAST_YM) R.errors.push('новый месяц готовности позже декабря ' + LAST_YEAR);
      const bookRows = new Set([3, 4, 5, 6, 7].map(st => bk.rows[st]).filter(Boolean));
      const cellCh = [];
      const val = c => !c ? null : c.f != null && c.f !== '' ? { f: c.f, v: typeof c.v === 'number' ? c.v : null } : (c.v === '' ? null : c.v);
      const numOf = c => c && typeof c.v === 'number' ? c.v : 0;
      const r4old = {}, r4new = {}, r7old = {}, r7new = {};
      for (const st of MOVE) {
        const r = bk.rows[st]; const src = {}; const mv = [];
        for (let i = curIdx; i <= endIdx; i++) src[i] = cell(r, colName(i));
        for (let i = curIdx; i <= endIdx; i++) {
          const c = src[i]; const j = i + k;
          if (st !== 7 && nonZeroVal(c)) {
            if (j > endIdx) R.dropped.push({ st, ym: idxYm(i), v: c.v });
            else if (j < curIdx) R.errors.push(`${STAGES[st]}: ${D.monthName(idxYm(i))} уйдёт в прошлое (${D.monthName(idxYm(j))})`);
            else mv.push({ from: idxYm(i), to: idxYm(j), v: c.v });
          }
          if (st === 7 && c && c.f && /\)-/.test(c.f) && j > endIdx) R.warns.push(`первый месяц продаж с вычетом предзаказов уходит за декабрь ${LAST_YEAR}`);
        }
        R.moves[st] = mv;
        for (let i = curIdx; i <= endIdx; i++) {
          const s = src[i - k] !== undefined && i - k >= curIdx && i - k <= endIdx ? src[i - k] : null;
          let nv = val(s);
          if (nv && nv.f != null) nv = { f: shiftBookRefs(nv.f, k, bookRows), v: nv.v };
          const ov = val(src[i]);
          const same = JSON.stringify(ov) === JSON.stringify(nv);
          if (!same) cellCh.push({ ref: colName(i) + r, val: nv });
          if (st === 4) { r4old[i] = numOf(src[i]); r4new[i] = s ? numOf(s) : 0; }
          if (st === 7) { r7old[i] = numOf(src[i]); r7new[i] = s ? numOf(s) : 0; }
        }
      }
      // п.5: формулы в будущих месяцах должны считать оплату от п.4 того же столбца (36%) и столбца на 4 раньше (64%)
      const r5 = bk.rows[5]; const p5 = r5 ? numOf(cell(r5, 'AP')) : 0; const cost5 = {};
      if (r5) for (let i = curIdx; i <= endIdx; i++) {
        const c = cell(r5, colName(i)); const r4 = bk.rows[4];
        const ok = c && c.f && c.f.includes(colName(i) + r4 + '*0.36') && c.f.includes(colName(i - 4) + r4 + '*0.64');
        if (!ok && (r4new[i] || r4new[i - 4] || r4old[i] || r4old[i - 4])) R.warns.push(`«5. Оплата печати» в ${D.monthName(idxYm(i))} задана не по общему правилу (36% / 64%), проверьте вручную`);
        const g = x => (x[i] || 0) * 0.36 + (x[i - 4] != null ? x[i - 4] : numOf(cell(r4, colName(i - 4)))) * 0.64;
        cost5[i] = (g(r4new) - g(r4old)) * p5; // в Road Map цена печати отрицательная → расход = −сумма
      }
      if (!p5 && (R.moves[4] || []).length) R.warns.push('не указана цена печати (столбец AP строки «5. Оплата печати»)');
      for (let i = curIdx; i <= endIdx; i++) {
        const ym = idxYm(i); const di = (r7new[i] || 0) - (r7old[i] || 0);
        impact[ym].inc += di * (settings.incFromRm[ym] || 0);
        if (settings.expFromRm[ym]) impact[ym].exp += -(cost5[i] || 0);
      }
      R.cells = cellCh;
      R.printBudget = Object.keys(cost5).some(i => Math.abs(cost5[i]) > 0.5 && !settings.expFromRm[idxYm(+i)]);
      if (R.printBudget) R.warns.push('часть оплат печати попадает в месяцы, где «Расходы» берут печать из «Бюджетов на печать» — там Cash Flow не изменится');
      if (R.dropped.length) R.warns.push(`за декабрь ${LAST_YEAR} уходят и отбрасываются: ` + R.dropped.map(d => `${STAGES[d.st].slice(3)} ${D.monthName(d.ym)} (${Math.round(d.v).toLocaleString('ru-RU')})`).join('; '));
      R.warns = [...new Set(R.warns)];
      res.push(R);
      if (!R.errors.length) changes.push(...cellCh);
    }
    for (const ym of Object.keys(impact)) { impact[ym].inc = r2(impact[ym].inc); impact[ym].exp = r2(impact[ym].exp); }
    return { books: res, changes, impact, ok: res.length > 0 && res.every(r => !r.errors.length) };
  }

  function apply(files, RM, pl, opts) {
    opts = opts || {};
    if (!pl.ok) throw new Error('есть книги, которые нельзя сдвинуть');
    const out = Object.assign({}, files);
    let xml = RM.xml;
    // правки по строкам, с конца файла к началу
    const byRow = new Map();
    for (const ch of pl.changes) { const r = +ch.ref.match(/\d+$/)[0]; if (!byRow.has(r)) byRow.set(r, []); byRow.get(r).push(ch); }
    const rows = [...byRow.keys()].sort((a, b) => b - a);
    for (const r of rows) {
      const R = RM.rows.get(r); if (!R) throw new Error('в Road Map нет строки ' + r);
      let rx = R.xml; for (const ch of byRow.get(r)) rx = D.setCell(rx, ch.ref, ch.val);
      xml = xml.slice(0, R.start) + rx + xml.slice(R.end);
    }
    out[RM.paths[SHEET]] = te.encode(xml);
    // журнал
    const jp = RM.paths['Журнал загрузок ДДС'];
    if (jp) {
      let j = td.decode(files[jp]); let last = 1;
      for (const m of j.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) if (/<v>|<is>|<f>/.test(m[2])) last = Math.max(last, +m[1]);
      const st = opts.stamp || new Date(); const p = x => String(x).padStart(2, '0');
      const ts = `${p(st.getDate())}.${p(st.getMonth() + 1)}.${st.getFullYear()} ${p(st.getHours())}:${p(st.getMinutes())}`;
      const lines = [];
      for (const b of pl.books) lines.push([ts, D.monthName(b.to), 'Road Map', `Готовность: ${b.book.name}`, D.monthName(b.from), D.monthName(b.to), b.k, `пункты 3–7 сдвинуты на ${b.k} мес.` + (b.dropped.length ? `; отброшено за декабрь ${LAST_YEAR}: ${b.dropped.length}` : '')]);
      if (opts.comment) lines.push([ts, '', '', 'Комментарий', null, null, null, opts.comment]);
      lines.forEach((row, i) => { const rn = last + 1 + i; row.forEach((v, c) => { if (v != null && v !== '') j = D.setCell(j, colName(c + 1) + rn, v); }); });
      out[jp] = te.encode(j);
    }
    let wb = td.decode(out['xl/workbook.xml']);
    if (/<calcPr\b[^>]*fullCalcOnLoad=/.test(wb)) wb = wb.replace(/fullCalcOnLoad="[^"]*"/, 'fullCalcOnLoad="1"');
    else if (/<calcPr\b/.test(wb)) wb = wb.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"');
    else wb = wb.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
    out['xl/workbook.xml'] = te.encode(wb);
    if (out['xl/calcChain.xml']) {
      delete out['xl/calcChain.xml'];
      out['[Content_Types].xml'] = te.encode(td.decode(out['[Content_Types].xml']).replace(/<Override[^>]*calcChain[^>]*\/>/g, ''));
      out['xl/_rels/workbook.xml.rels'] = te.encode(td.decode(out['xl/_rels/workbook.xml.rels']).replace(/<Relationship[^>]*calcChain[^>]*\/>/g, ''));
    }
    return out;
  }

  root.RMCore = { readRoadMap, plan, apply, rmCol, idxYm, rmColIdx, addM, diffM, curYm, shiftBookRefs, STAGES, LAST_YM };
})(typeof window !== 'undefined' ? window : globalThis);
