/* Вкладка «Редактирование готовности макетов» */
(function () {
  'use strict';
  const D = window.DDSCore, M = window.RMCore;
  const X = () => window.XLM; const IO = () => window.DDSUI.io;
  const $ = s => document.querySelector(s);
  const el = (...a) => X().h(...a);
  const money = n => Math.round(n || 0).toLocaleString('ru-RU');
  const tick = () => new Promise(r => setTimeout(r, 30));
  const ST = { meta: null, files: null, RM: null, edits: new Map(), plan: null, result: null };

  function progress(t) { const p = $('#rmProgress'); p.classList.toggle('hidden', !t); p.textContent = t || ''; }
  function months(from) { const o = []; for (let ym = from; ym <= M.LAST_YM; ym = M.addM(ym, 1)) o.push(ym); return o; }
  function firstOf(bk, st) { const r = bk.rows[st]; for (let i = ST.RM.curIdx; i <= ST.RM.endIdx; i++) { const c = ST.RM.cell(r, D.colName(i)); if (c && c.v != null && c.v !== '' && c.v !== 0) return M.idxYm(i); } return null; }

  window.RMUI = {
    status() {
      const ok = X() && X().YD.token && IO() && IO().cfg();
      $('#rmLoad').disabled = !ok;
      $('#rmStatus').replaceChildren(ok ? el('div', { class: 'info' }, `Прототип: «${IO().cfg().protoName}» на Яндекс Диске. Можно менять месяц готовности книг, у которых он ещё не наступил и нет продаж и тиражей в прошедших месяцах.`)
        : el('div', { class: 'info err' }, 'Яндекс Диск не подключён или не прочитаны настройки. Подключите Диск на вкладке «Загрузка продаж».'));
    },
  };

  async function load() {
    const btn = $('#rmLoad'); btn.disabled = true; $('#rmPreview').replaceChildren(); $('#rmWriteRes').replaceChildren(); $('#rmWrite').disabled = true;
    try {
      progress('Скачиваю прототип с Яндекс Диска…'); await tick();
      const meta = await IO().ydMeta(); if (!meta) throw new Error('на Диске нет файла прототипа');
      const buf = await IO().ydGet(IO().protoPath());
      progress('Читаю Road Map…'); await tick();
      const files = D.normalize(await X().unzipAsync(buf));
      const RM = M.readRoadMap(files);
      Object.assign(ST, { meta, files, RM, plan: null }); ST.edits.clear();
      progress(''); renderList();
    } catch (e) { console.error(e); progress(''); $('#rmList').replaceChildren(el('div', { class: 'info err' }, 'Не удалось загрузить: ' + (e.message || e))); }
    finally { btn.disabled = false; }
  }

  function renderList() {
    const RM = ST.RM; if (!RM) return;
    const q = ($('#rmFilter').value || '').trim().toLowerCase(); const all = $('#rmShowBlocked').checked;
    const opts = months(RM.cur);
    const rows = [];
    for (const bk of RM.books) {
      if (!all && bk.block.length) continue;
      if (q && !(bk.name.toLowerCase().includes(q) || bk.isbn.includes(q))) continue;
      const sel = el('select', { disabled: bk.block.length ? 'disabled' : null, onchange: e => { const v = +e.target.value; if (v === bk.ready[0]) ST.edits.delete(bk.key); else ST.edits.set(bk.key, v); ST.plan = null; $('#rmWrite').disabled = true; renderCount(); e.target.closest('tr').classList.toggle('chg', ST.edits.has(bk.key)); } },
        (bk.block.length ? [bk.ready[0]] : opts).map(ym => el('option', { value: String(ym), selected: (ST.edits.get(bk.key) || bk.ready[0]) === ym ? 'selected' : null }, D.monthName(ym))));
      const rel = firstOf(bk, 4), sale = firstOf(bk, 6);
      rows.push(el('tr', { class: ST.edits.has(bk.key) ? 'chg' : '' }, el('td', {}, bk.name), el('td', { class: 'small muted' }, bk.year), el('td', {}, D.monthName(bk.ready[0])), el('td', {}, sel),
        el('td', { class: 'small' }, rel ? D.monthName(rel) : '—'), el('td', { class: 'small' }, sale ? D.monthName(sale) : '—'), el('td', { class: 'small muted' }, bk.block.join('; '))));
    }
    $('#rmList').replaceChildren(
      el('div', { class: 'muted small' }, `Книг с месяцем готовности: ${RM.books.length}, можно изменить: ${RM.books.filter(b => !b.block.length).length}. Прототип изменён на Диске: ${new Date(ST.meta.modified).toLocaleString('ru-RU')}.`),
      el('div', { class: 'tblwrap' }, el('table', { class: 'tbl dds' }, el('thead', {}, el('tr', {}, el('th', {}, 'Наименование'), el('th', {}, 'Год'), el('th', {}, 'Готовность сейчас'), el('th', {}, 'Новый месяц готовности'), el('th', {}, 'Выход из печати'), el('th', {}, 'Начало продаж'), el('th', {}, 'Почему нельзя'))),
        el('tbody', {}, rows.length ? rows : [el('tr', {}, el('td', { colspan: '7', class: 'muted' }, 'Ничего не найдено.'))]))));
    renderCount();
  }
  function renderCount() { const n = ST.edits.size; $('#rmCount').textContent = n ? `Выбрано книг: ${n}` : ''; $('#rmPreviewBtn').disabled = !n; }

  function preview() {
    try {
      const edits = [...ST.edits].map(([key, ym]) => ({ key, ym }));
      const pl = M.plan(ST.RM, edits); ST.plan = pl;
      const out = [];
      for (const b of pl.books) {
        const lines = [];
        for (const st of [3, 4, 6]) { const mv = b.moves[st] || []; if (!mv.length) continue;
          lines.push(el('li', {}, `${M.STAGES[st]}: ` + mv.map(m => `${D.monthName(m.from)} → ${D.monthName(m.to)}${st === 3 ? '' : ' (' + money(m.v) + ' шт)'}`).join('; '))); }
        lines.push(el('li', {}, '5. Оплата печати и 7. Прогноз продаж, руб — пересчитаются от новых месяцев (36% в месяц выхода, 64% через 4 месяца; вычет предзаказов — в новый первый месяц продаж).'));
        out.push(el('div', { class: 'info ' + (b.errors.length ? 'err' : 'ok') },
          el('b', {}, `${b.book.name}: ${D.monthName(b.from)} → ${D.monthName(b.to)} (${b.k > 0 ? '+' : ''}${b.k} мес.)`),
          el('ul', {}, lines),
          b.errors.length ? el('div', {}, 'Нельзя сдвинуть: ' + b.errors.join('; ')) : null,
          b.warns.length ? el('ul', { class: 'small' }, b.warns.map(w => el('li', {}, w))) : null));
      }
      // влияние на Cash Flow
      let cum = 0; const rows = [];
      for (const ym of Object.keys(pl.impact).map(Number).sort((a, b) => a - b)) {
        const x = pl.impact[ym]; cum += x.inc - x.exp; if (!x.inc && !x.exp && !cum) continue;
        rows.push(el('tr', {}, el('td', {}, D.monthName(ym)), el('td', { class: 'n ' + (x.inc > 0 ? 'pos' : x.inc < 0 ? 'neg' : '') }, money(x.inc)), el('td', { class: 'n ' + (x.exp > 0 ? 'neg' : x.exp < 0 ? 'pos' : '') }, money(x.exp)), el('td', { class: 'n ' + (cum >= 0 ? 'pos' : 'neg') }, money(cum))));
      }
      out.push(el('h3', {}, 'Влияние на Cash Flow (оценка)'), el('div', { class: 'muted small' }, 'Доходы — выручка новинок (ОПТ + маркетплейсы) из п.7. Расходы — оплата печати из п.5 только в тех месяцах, где «Расходы» берут печать из Road Map. Точные суммы пересчитаются при открытии файла.'),
        el('div', { class: 'tblwrap' }, el('table', { class: 'tbl dds' }, el('thead', {}, el('tr', {}, el('th', {}, 'Месяц'), el('th', { class: 'n' }, 'Доходы'), el('th', { class: 'n' }, 'Расходы'), el('th', { class: 'n' }, 'Остаток на конец месяца'))),
          el('tbody', {}, rows.length ? rows : [el('tr', {}, el('td', { colspan: '4', class: 'muted' }, 'Cash Flow не меняется.'))]))));
      if (!pl.ok) out.unshift(el('div', { class: 'info err' }, 'Есть книги, которые нельзя сдвинуть. Уберите их из выбора — запись недоступна.'));
      $('#rmPreview').replaceChildren(...out);
      $('#rmWrite').disabled = !pl.ok;
    } catch (e) { console.error(e); $('#rmPreview').replaceChildren(el('div', { class: 'info err' }, 'Ошибка расчёта: ' + (e.message || e))); }
  }

  async function write() {
    const btn = $('#rmWrite'); btn.disabled = true; const res = $('#rmWriteRes'); res.replaceChildren();
    try {
      if (!ST.plan || !ST.plan.ok) throw new Error('сначала нажмите «Показать изменения»');
      progress('Проверяю, не изменился ли прототип на Яндекс Диске…'); await tick();
      const now = await IO().ydMeta(); const was = ST.meta;
      if (!now) throw new Error('прототип пропал с Яндекс Диска');
      if ((now.md5 && was.md5 && now.md5 !== was.md5) || (!now.md5 && now.modified !== was.modified)) throw new Error('прототип на Диске изменился после загрузки. Нажмите «Загрузить Road Map» ещё раз');
      progress('Готовлю файл…'); await tick();
      const out = M.apply(ST.files, ST.RM, ST.plan, { comment: ($('#rmComment').value || '').trim() });
      const zipped = await X().zipAsync(D.ordered(out));
      const blob = new Blob([zipped], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      progress('Сохраняю копию прежней версии в «Архив»…'); await tick();
      const bak = await IO().ydBackup();
      progress('Записываю прототип на Яндекс Диск…'); await tick();
      await IO().ydPut(blob, IO().protoPath());
      const meta = await IO().ydMeta(); const n = ST.plan.books.length;
      Object.assign(ST, { meta, files: out, RM: M.readRoadMap(out), plan: null, result: blob }); ST.edits.clear();
      progress(''); renderList(); $('#rmPreview').replaceChildren(); $('#rmComment').value = '';
      res.replaceChildren(el('div', { class: 'info ok' }, el('b', {}, `Готово: сдвинуто книг — ${n}.`),
        el('div', {}, 'Изменения записаны в Road Map и в «Журнал загрузок ДДС». Cash Flow пересчитается при открытии файла.'),
        el('div', { class: 'small muted' }, `Прежняя версия сохранена в «Архив» под именем «${bak}».`),
        el('div', { class: 'dl-row' }, el('button', { class: 'btn ghost small', type: 'button', onclick: () => X().download(ST.result, IO().cfg().protoName) }, 'Скачать прототип на компьютер'))));
    } catch (e) { console.error(e); progress(''); res.replaceChildren(el('div', { class: 'info err' }, 'Ошибка при записи: ' + (e.message || e) + '. Прототип на Диске не изменён.')); btn.disabled = false; }
  }

  $('#rmLoad').addEventListener('click', load);
  $('#rmFilter').addEventListener('input', renderList);
  $('#rmShowBlocked').addEventListener('change', renderList);
  $('#rmPreviewBtn').addEventListener('click', preview);
  $('#rmWrite').addEventListener('click', write);
})();
