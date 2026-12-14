/* Вкладка «Внесение данных ДДС» */
(function () {
  'use strict';
  const D = window.DDSCore;
  const X = () => window.XLM; // общие функции из app.js
  const BACKUPS = 12;
  const ST = { cfg: null, proto: null, files: null, graf: null, agg: null, plan: null, when: null, result: null };
  const $ = s => document.querySelector(s);
  const el = (...a) => X().h(...a);
  const money = n => (n || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tick = () => new Promise(r => setTimeout(r, 30));
  const unb64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));

  async function unlockCfg(pw) {
    const A = window.XLM_DDS_ACCESS; if (!A) throw new Error('нет файла настроек dds-access.js');
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(A.salt), iterations: A.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(A.iv) }, key, unb64(A.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  }
  window.DDSUI = {
    async onLogin(pw) { ST.cfg = null; try { ST.cfg = await unlockCfg(pw); } catch (e) { console.warn(e); } renderStatus(); },
    onLogout() { Object.assign(ST, { cfg: null, proto: null, files: null, graf: null, agg: null, plan: null, result: null }); },
  };

  // ---------- Вкладки сайта ----------
  const TABS = {
    sales: ['Загрузка продаж с полок', 'Отчёты продавцов → вкладка «Исходник». Всё считается на вашем компьютере. Основной файл загружается с Диска.'],
    dds: ['Внесение данных ДДС', 'Факт прошедшего и текущего месяца и сверка плановых расходов до конца 2027 года по «Графику оплат» → прототип Cash Flow на Яндекс Диске.'],
    mp: ['Поставки на маркетплейсы', 'Расчёт поставок на Ozon, WB и Яндекс Маркет по остаткам и продажам. Всё считается на вашем компьютере.'],
    rm: ['Редактирование готовности макетов', 'Изменение месяца готовности к печати в Road Map со сдвигом выхода тиража и продаж → прототип Cash Flow на Яндекс Диске.'],
  };
  function showTab(t) {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $('#tabSales').classList.toggle('hidden', t !== 'sales'); $('#tabDds').classList.toggle('hidden', t !== 'dds');
    const rm = $('#tabRm'); if (rm) rm.classList.toggle('hidden', t !== 'rm');
    const mp = $('#tabMp'); if (mp) mp.classList.toggle('hidden', t !== 'mp');
    if (t === 'mp' && window.MPUI) window.MPUI.show();
    $('#btnSettings').classList.toggle('hidden', t !== 'sales');
    $('#topTitle').textContent = TABS[t][0]; $('#topSub').textContent = TABS[t][1];
    if (t === 'dds') renderStatus();
    if (t === 'rm' && window.RMUI) window.RMUI.status();
  }
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // ---------- Яндекс Диск (папка приложения) ----------
  const protoPath = () => 'app:/' + ST.cfg.protoName;
  async function ydMeta() {
    const r = await X().ydApi('GET', '/resources', { path: protoPath(), fields: 'name,size,modified,md5,revision' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('Яндекс Диск ответил ' + r.status + (r.j && r.j.message ? ': ' + r.j.message : ''));
    return r.j;
  }
  async function ydGet(path) {
    const r = await X().ydApi('GET', '/resources/download', { path });
    if (!r.ok || !r.j || !r.j.href) throw new Error('не удалось получить ссылку на файл на Яндекс Диске (' + r.status + ')');
    let f; try { f = await fetch(r.j.href, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); } catch (e) { throw new Error('браузер не смог скачать файл с Яндекс Диска'); }
    if (!f.ok) throw new Error('Яндекс Диск отдал файл с ошибкой ' + f.status);
    return new Uint8Array(await f.arrayBuffer());
  }
  async function ydPut(blob, path) {
    const r = await X().ydApi('GET', '/resources/upload', { path, overwrite: 'true' });
    if (!r.ok || !r.j || !r.j.href) throw new Error('не удалось получить ссылку для записи на Яндекс Диск (' + r.status + ')');
    let u; try { u = await fetch(r.j.href, { method: r.j.method || 'PUT', body: blob, credentials: 'omit', referrerPolicy: 'no-referrer' }); } catch (e) { throw new Error('браузер не смог отправить файл на Яндекс Диск'); }
    if (!(u.status === 201 || u.status === 202 || u.ok)) throw new Error('Яндекс Диск не принял файл (' + u.status + ')');
  }
  window.DDSUI.io = { ydMeta: (...a) => ydMeta(...a), ydGet: (...a) => ydGet(...a), ydPut: (...a) => ydPut(...a), ydBackup: (...a) => ydBackup(...a), protoPath: () => protoPath(), cfg: () => ST.cfg };
  async function ydBackup() {
    const api = X().ydApi, dir = 'app:/Архив'; await api('PUT', '/resources', { path: dir });
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    const base = ST.cfg.protoName.replace(/\.xlsx$/i, '');
    const name = `${base} ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}.xlsx`;
    const r = await api('POST', '/resources/copy', { from: protoPath(), path: dir + '/' + name, overwrite: 'true' });
    if (!(r.ok || r.status === 202)) throw new Error('не удалось сохранить копию прежней версии (' + r.status + ')');
    await X().ydWait(r);
    try {
      const l = await api('GET', '/resources', { path: dir, limit: '500', sort: '-created', fields: '_embedded.items.name,_embedded.items.type' });
      const items = ((l.j && l.j._embedded && l.j._embedded.items) || []).filter(i => i.type === 'file' && i.name.startsWith(base + ' '));
      for (const it of items.slice(BACKUPS)) await api('DELETE', '/resources', { path: dir + '/' + it.name, permanently: 'true' });
    } catch (e) { console.warn(e); }
    return name;
  }
  async function fetchGraf(onp) {
    let r;
    try { r = await fetch('https://docs.google.com/spreadsheets/d/' + ST.cfg.grafId + '/export?format=xlsx', { credentials: 'omit', cache: 'no-store' }); }
    catch (e) { throw new Error('нет связи с Google Диском (файл «График оплат»)'); }
    if (!r.ok) throw new Error('Google Диск ответил ' + r.status + ' на запрос «Графика оплат». Проверьте, что у файла включён доступ по ссылке');
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!(buf[0] === 0x50 && buf[1] === 0x4B)) throw new Error('вместо «Графика оплат» Google вернул страницу. Проверьте доступ по ссылке');
    return buf;
  }

  // ---------- Отображение ----------
  function renderStatus() {
    const box = $('#ddsStatus'); if (!box) return;
    const parts = [];
    if (!X() || !X().YD.token) parts.push(el('div', { class: 'info err' }, 'Яндекс Диск не подключён. Подключите его на вкладке «Загрузка продаж» (шаг 1).'));
    else if (!ST.cfg) parts.push(el('div', { class: 'info err' }, 'Не удалось прочитать настройки вкладки (dds-access.js). Обновите файлы сайта.'));
    else {
      parts.push(el('div', { class: 'info' }, `Прототип: «${ST.cfg.protoName}» в папке «${X().YD.folder}» на Яндекс Диске. Источник: Google Таблица «График оплат и задолженности» (только чтение).`));
      const [a, b] = D.targetMonths(); const F = D.futureMonths();
      parts.push(el('div', { class: 'muted small' }, `Месяцы загрузки по сегодняшней дате: ${D.monthName(a)} (прошедший) и ${D.monthName(b)} (текущий).` +
        (F.near.length ? ` Сверка всех статей расходов: ${D.monthName(F.near[0])} – ${D.monthName(F.near[F.near.length - 1])}.` : '') +
        (F.far.length ? ` Сверка основных статей: ${D.monthName(F.far[0])} – ${D.monthName(F.far[F.far.length - 1])}.` : '')));
    }
    box.replaceChildren(...parts);
    $('#ddsCheck').disabled = !(X() && X().YD.token && ST.cfg);
  }
  function progress(t) { const p = $('#ddsProgress'); p.classList.toggle('hidden', !t); p.textContent = t || ''; }

  async function check() {
    const btn = $('#ddsCheck'); btn.disabled = true; $('#ddsWrite').disabled = true; $('#ddsResult').replaceChildren(); $('#ddsWriteRes').replaceChildren();
    try {
      progress('Проверяю прототип на Яндекс Диске…'); await tick();
      const meta = await ydMeta(); if (!meta) throw new Error(`в папке «${X().YD.folder}» нет файла «${ST.cfg.protoName}»`);
      progress(`Скачиваю прототип (${(meta.size / 1048576).toFixed(1).replace('.', ',')} МБ)…`); await tick();
      const pbuf = await ydGet(protoPath());
      progress('Скачиваю «График оплат» с Google Диска…'); await tick();
      const gbuf = await fetchGraf();
      progress('Считаю…'); await tick();
      const files = D.normalize(await X().unzipAsync(pbuf));
      const wb = XLSX.read(gbuf, { type: 'array', cellFormula: false, cellHTML: false, cellText: false });
      const months = D.targetMonths(); const agg = D.aggregate(XLSX, wb, months);
      const F = D.futureMonths(); const fm = F.near.concat(F.far);
      const fagg = fm.length ? D.aggregate(XLSX, wb, fm) : null;
      const plan = D.plan(files, agg, months, fagg ? { near: F.near, far: F.far, agg: fagg } : null);
      Object.assign(ST, { proto: { meta, buf: pbuf }, files, agg, plan, when: new Date(), result: null });
      renderPlan(); progress('');
      $('#ddsWrite').disabled = false;
    } catch (e) { console.error(e); progress(''); $('#ddsResult').replaceChildren(el('div', { class: 'info err' }, 'Не удалось проверить: ' + (e.message || e))); }
    finally { btn.disabled = false; }
  }

  function renderPlan() {
    const P = ST.plan, A = ST.agg; const only = $('#ddsOnlyDiff').checked;
    const out = [];
    const cm = D.closedMonth(ST.files);
    const cmText = $('#ddsCloseText'); const nv = D.lastDaySerial(P.months[0]);
    cmText.textContent = cm ? `Сдвинуть «Последний закрытый месяц» на вкладке «Настройки»: сейчас ${D.serialToStr(cm.v)}, станет ${D.serialToStr(nv)}` : 'На вкладке «Настройки» не найден «Последний закрытый месяц»';
    $('#ddsCloseWrap').classList.toggle('hidden', !cm || cm.v === nv);
    for (const ym of P.fact || P.months) {
      const L = P.lines.filter(l => l.ym === ym); const t = P.tot[ym];
      const dInc = t.incNow - t.incWas, dExp = t.expNow - t.expWas;
      const rows = [];
      for (const tab of ['Доходы', 'Расходы']) {
        for (const l of L.filter(x => x.tab === tab && (!only || Math.abs(x.diff) >= 0.005)))
          rows.push(el('tr', { class: Math.abs(l.diff) >= 0.005 ? 'chg' : '' }, el('td', {}, l.tab), el('td', {}, l.article), el('td', { class: 'n' }, money(l.was)), el('td', { class: 'n' }, money(l.now)), el('td', { class: 'n ' + (l.diff > 0 ? 'pos' : l.diff < 0 ? 'neg' : '') }, money(l.diff)), el('td', { class: 'small muted' }, l.src)));
        const tw = tab === 'Доходы' ? [t.incWas, t.incNow] : [t.expWas, t.expNow];
        rows.push(el('tr', { class: 'tot' }, el('td', {}, tab), el('td', {}, tab + ' ИТОГО (по загружаемым статьям)'), el('td', { class: 'n' }, money(tw[0])), el('td', { class: 'n' }, money(tw[1])), el('td', { class: 'n' }, money(tw[1] - tw[0])), el('td', {})));
      }
      rows.push(el('tr', { class: 'tot' }, el('td', {}), el('td', {}, 'Влияние на остаток денег на конец месяца'), el('td', {}), el('td', {}), el('td', { class: 'n ' + (dInc - dExp >= 0 ? 'pos' : 'neg') }, money(dInc - dExp)), el('td', { class: 'small muted' }, 'и на все следующие месяцы Cash Flow')));
      out.push(el('h3', {}, D.monthName(ym) + (ym === (P.fact || P.months)[0] ? ' (прошедший)' : ' (текущий)')),
        el('div', { class: 'muted small' }, `Строк в «Поступлениях ДС»: ${A.res[ym].incRows}; в «Обязательствах по месяцам»: ${A.res[ym].expRows}.`),
        el('div', { class: 'tblwrap' }, el('table', { class: 'tbl dds' }, el('thead', {}, el('tr', {}, el('th', {}, 'Вкладка'), el('th', {}, 'Статья'), el('th', { class: 'n' }, 'Было'), el('th', { class: 'n' }, 'Стало'), el('th', { class: 'n' }, 'Отклонение'), el('th', {}, 'Откуда'))), el('tbody', {}, rows))));
    }
    // будущие месяцы: одна таблица на группу, только статьи с изменениями или расхождениями
    const kd = P.kind || {};
    for (const [g, title, hint] of [['near', 'Ближайшие 3 месяца — все статьи расходов', 'Сверка с вкладкой «Обязательства по месяцам». Кредиты МП — по вкладке «Кредиты». Печать и лицензии не исправляются, только предупреждение о расхождении.'],
      ['far', 'До конца 2027 года — основные статьи расходов', 'Кредиты, кредиты МП (по вкладке «Кредиты»), Сочи, займы, выплаты собственнику, налоги, НДС, ФОТ, аренда, транспорт, прочие, ФТГ.']]) {
      const ms = P.months.filter(ym => kd[ym] === g); if (!ms.length) continue;
      const rows = []; let same = 0, dSum = 0;
      for (const ym of ms) {
        const L = P.lines.filter(l => l.ym === ym);
        const show = L.filter(l => Math.abs(l.diff) >= 0.005 || l.warn); same += L.length - show.length;
        for (const l of show) rows.push(el('tr', { class: Math.abs(l.diff) >= 0.005 ? 'chg' : 'wrn' }, el('td', {}, D.monthName(ym)), el('td', {}, l.article), el('td', { class: 'n' }, money(l.was)), el('td', { class: 'n' }, money(l.now)), el('td', { class: 'n ' + (l.diff > 0 ? 'neg' : l.diff < 0 ? 'pos' : '') }, money(l.diff)), el('td', { class: 'small muted' }, l.src)));
        const t = P.tot[ym]; dSum += t.expNow - t.expWas;
      }
      if (!rows.length) rows.push(el('tr', {}, el('td', { colspan: '6', class: 'muted' }, 'Расхождений нет.')));
      rows.push(el('tr', { class: 'tot' }, el('td', {}), el('td', {}, 'Изменение расходов за период'), el('td', {}), el('td', {}), el('td', { class: 'n ' + (dSum > 0 ? 'neg' : dSum < 0 ? 'pos' : '') }, money(dSum)), el('td', { class: 'small muted' }, `остаток на конец периода изменится на ${money(-dSum)}`)));
      out.push(el('h3', {}, title + ` (${D.monthName(ms[0])} – ${D.monthName(ms[ms.length - 1])})`), el('div', { class: 'muted small' }, hint + (same ? ` Совпадают и не показаны: ${same} строк.` : '')),
        el('div', { class: 'tblwrap' }, el('table', { class: 'tbl dds' }, el('thead', {}, el('tr', {}, el('th', {}, 'Месяц'), el('th', {}, 'Статья'), el('th', { class: 'n' }, 'Было'), el('th', { class: 'n' }, 'Стало'), el('th', { class: 'n' }, 'Отклонение'), el('th', {}, 'Откуда'))), el('tbody', {}, rows))));
    }
    const notes = (P.notes || []).map(n => `${D.monthName(n.ym)}: ${n.text}`);
    if (notes.length) out.push(el('div', { class: 'info warn' }, el('b', {}, 'Расхождения в плановых месяцах:'), el('ul', {}, notes.map(w => el('li', {}, w)))));
    const warns = A.warn.map(w => `${D.monthName(w.ym)}, «${w.sheet}»${w.row ? ', строка ' + w.row : ''}${w.name ? ' (' + w.name + (w.amount != null ? ', ' + money(w.amount) : '') + ')' : ''}: ${w.text}`)
      .concat(P.unknownArt.map(u => `${D.monthName(u.ym)}: статья «${u.name}» на ${money(u.sum)} ${u.mp ? 'не переносится — выплаты по кредитам маркетплейсов берутся с вкладки «Кредиты»' : 'не найдена на вкладке «Расходы», сумма не учтена'}`));
    if (warns.length) out.unshift(el('div', { class: 'info warn' }, el('b', {}, 'Обратите внимание:'), el('ul', {}, warns.map(w => el('li', {}, w)))));
    out.unshift(el('div', { class: 'info ok' }, `Проверено ${ST.when.toLocaleString('ru-RU')}. Прототип изменён на Диске: ${new Date(ST.proto.meta.modified).toLocaleString('ru-RU')}. В файл пока ничего не записано.`));
    $('#ddsResult').replaceChildren(...out);
  }

  async function write() {
    const btn = $('#ddsWrite'); btn.disabled = true; $('#ddsCheck').disabled = true; const res = $('#ddsWriteRes'); res.replaceChildren();
    try {
      if (!ST.plan) throw new Error('сначала нажмите «Проверить»');
      progress('Проверяю, не изменился ли прототип на Яндекс Диске…'); await tick();
      const now = await ydMeta(); const was = ST.proto.meta;
      if (!now) throw new Error('прототип пропал из папки на Яндекс Диске');
      if ((now.md5 && was.md5 && now.md5 !== was.md5) || (!now.md5 && now.modified !== was.modified)) throw new Error('пока вы смотрели отклонения, прототип на Яндекс Диске изменился. Нажмите «Проверить» ещё раз');
      progress('Готовлю файл…'); await tick();
      const out = D.apply(ST.files, ST.plan, { closeMonth: $('#ddsClose').checked && !$('#ddsCloseWrap').classList.contains('hidden'), comment: ($('#ddsComment').value || '').trim() });
      const zipped = await X().zipAsync(D.ordered(out));
      const blob = new Blob([zipped], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      progress('Сохраняю копию прежней версии в «Архив»…'); await tick();
      const bak = await ydBackup();
      progress(`Записываю прототип на Яндекс Диск (${(blob.size / 1048576).toFixed(1).replace('.', ',')} МБ)…`); await tick();
      await ydPut(blob, protoPath());
      const meta = await ydMeta(); ST.proto = { meta, buf: zipped }; ST.files = out; ST.result = blob; ST.plan = null;
      progress('');
      res.replaceChildren(el('div', { class: 'info ok' },
        el('b', {}, `Прототип «${ST.cfg.protoName}» обновлён на Яндекс Диске.`),
        el('div', {}, 'Отклонения дописаны на вкладку «Журнал загрузок ДДС». Итоги и Cash Flow пересчитаются при открытии файла в Excel или Яндекс Таблицах.'),
        el('div', { class: 'small muted' }, `Прежняя версия сохранена в «${X().YD.folder} → Архив» под именем «${bak}». Хранятся последние ${BACKUPS} копий прототипа.`),
        el('div', { class: 'dl-row' }, el('button', { class: 'btn ghost small', type: 'button', onclick: () => X().download(ST.result, ST.cfg.protoName) }, 'Скачать прототип на компьютер'))));
      $('#ddsComment').value = '';
    } catch (e) { console.error(e); progress(''); res.replaceChildren(el('div', { class: 'info err' }, 'Ошибка при записи: ' + (e.message || e) + '. Прототип на Яндекс Диске не изменён.')); btn.disabled = false; }
    finally { $('#ddsCheck').disabled = false; }
  }

  function exportDiff() {
    const P = ST.plan; if (!P) return;
    const rows = [['Месяц', 'Вкладка', 'Статья', 'Было', 'Стало', 'Отклонение', 'Откуда']];
    const kd = P.kind || {}; const mn = ym => D.monthName(ym) + (kd[ym] && kd[ym] !== 'fact' ? ' (план)' : '');
    for (const l of P.lines) rows.push([mn(l.ym), l.tab, l.article, l.was, l.now, l.diff, l.src]);
    for (const ym of P.fact || P.months) { const t = P.tot[ym]; rows.push([D.monthName(ym), 'Доходы', 'Доходы ИТОГО', t.incWas, t.incNow, t.incNow - t.incWas, ''], [D.monthName(ym), 'Расходы', 'Расходы ИТОГО', t.expWas, t.expNow, t.expNow - t.expWas, '']); }
    const wb = XLSX.utils.book_new(); const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = [{ wch: 14 }, { wch: 10 }, { wch: 48 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 60 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Было vs Стало');
    XLSX.writeFile(wb, `ДДС было vs стало ${new Date().toLocaleDateString('ru-RU')}.xlsx`);
  }

  $('#ddsCheck').addEventListener('click', check);
  $('#ddsWrite').addEventListener('click', write);
  $('#ddsExport').addEventListener('click', exportDiff);
  $('#ddsOnlyDiff').addEventListener('change', () => ST.plan && renderPlan());
})();
