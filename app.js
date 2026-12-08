/* Интерфейс загрузчика продаж */
  // Сайт: настройки хранятся только на время сеанса (сохранить их можно кнопкой «Сохранить настройки в файл»)
  const memStore = (() => { try { const t = '__polki_t'; localStorage.setItem(t, '1'); localStorage.removeItem(t); return localStorage; } catch (e) { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; } })();
(function () {
  'use strict';
  const C = window.Core;
  const $ = (s, el) => (el || document).querySelector(s);
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  };
  const fmt = (n, d) => (n || 0).toLocaleString('ru-RU', { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 0 : d });
  const rub = (n) => fmt(n, 2);

  // ---------- Профили продавцов ----------
  const DEFAULT_PROFILES = [
    { key: 'cg', company: 'Читай-Город', files: 1, hint: 'Ежемесячный отчёт. Шт — «Продажи Сеть+ИМ, шт», руб — «Продажи Сеть+ИМ, ФИФО».', fields: { id: 'ISBN', bookId: 'BookID', name: 'Название', qty: 'Продажи Сеть+ИМ, шт', rub: 'Продажи Сеть+ИМ, ФИФО', qtyMinus: '', rubMinus: '' } },
    { key: 'xlm', company: 'XLM', files: 1, filter: { col: 'Номенклатура.Группа', val: 'Издательство' }, isbnFromName: true, id2UniqueOnly: true, rubFromCost: true,
      hint: 'Отчёт «Валовая прибыль предприятия». Берутся только строки с «Номенклатура.Группа» = Издательство. Шт — «Количество», руб — «Себестоимость товаров» (если пусто — шт × Себ-ть из Каталога). Позиция ищется по артикулу (запомненному в «Доп. ISBN»), затем по ISBN из названия, затем по столбцу ISBN, если он не повторяется в файле.',
      fields: { id: 'Артикул', id2: 'Аналитика учета номенклатуры.Номенклатура.ISBN', bookId: '', name: 'Номенклатура.Наименование', qty: 'Количество', rub: 'Себестоимость товаров', qtyMinus: '', rubMinus: '' } },
    { key: 'wb', company: 'ВБ', files: 3, hint: 'Отчёт «Данные поставщика» (supplier-goods) по каждому юрлицу: ЭКСЭЛ МЕДИА, ЭКСЭЛ МЕДИА РЕТЕЙЛ, АВРОРА. Шт — «Выкупили, шт.», руб — «К перечислению за товар, руб.». Строки по складам суммируются. Позиция ищется по баркоду, затем по артикулу продавца.',
      fields: { id: 'Баркод', id2: 'Артикул продавца', bookId: '', name: 'Наименование', qty: 'Выкупили, шт.', rub: 'К перечислению за товар, руб.', qtyMinus: '', rubMinus: '' } },
    { key: 'ozon', company: 'Озон', files: 3, hint: 'Отчёт о реализации по каждому юрлицу. Шт = Реализовано «Кол-во» − Возвращено «Кол-во», руб = «Реализовано на сумму» − «Возвращено на сумму». Позиция ищется по артикулу, затем по штрих-коду.', fields: { id: 'Артикул', id2: 'Штрих-код товара', bookId: '', name: 'Название товара', qty: 'Реализовано / Кол-во', rub: 'Реализовано на сумму, руб.', qtyMinus: 'Возвращено клиентом / Кол-во', rubMinus: 'Возвращено на сумму, руб.' } },
    { key: 'gp', company: 'Геймпарк', files: 3, groupRows: true, hint: 'Отчёты КомТрейдХолдинга по продажам поставщиков (XL и ЭксЭлЕм): шт — «Кол-во продаж», руб — «Себест. продаж». Отчёт «Партии товаров» (ЧС): шт — «Количество расход», руб — «Стоимость регл расход». Формат каждого файла определяется сам, продажи суммируются по ISBN.',
      fields: { id: 'Артикул', id2: '', bookId: '', name: 'Номенклатура', qty: 'Кол-во продаж', rub: 'Себест. продаж', qtyMinus: '', rubMinus: '' },
      formats: [{ name: 'Партии товаров (ЧС)', fields: { id: 'Штрихкод', id2: '', bookId: '', name: 'Номенклатура', qty: 'Количество расход', rub: 'Стоимость регл расход', qtyMinus: '', rubMinus: '' } }] },
    { key: 'opt', company: 'ОПТ', files: 3, mainFormat: 'Валовая прибыль ЭксЭл Медиа',
      excludeClients: ['ПАРТНЕР АЙ ДИ', 'ЭКСЭЛ МЕДИА РЕТЕЙЛ', 'ЭКСЭЛ МЕДИА', 'Озон', 'РВБ', 'АВРОРА', 'КОМТРЕЙДХОЛДИНГ', 'ЭКСЭЛЭМ', 'ПЛЕЙМЕДИА'],
      hint: 'Отчёт ЭксЭл Медиа «Валовая прибыль» по клиентам (шт — «Количество», руб — «Выручка») и отчёт АВРОРЫ «Продажи» по контрагентам (шт и руб — «Итого»). Отчёт ЭксЭлЕм «Валовая прибыль» (ISBN — из названия). Продажи клиентам ПАРТНЕР АЙ ДИ, ЭКСЭЛ МЕДИА РЕТЕЙЛ, ЭКСЭЛ МЕДИА, Озон, РВБ, АВРОРА, КОМТРЕЙДХОЛДИНГ, ЭКСЭЛЭМ и ПЛЕЙМЕДИА не учитываются. ISBN берётся из столбца ISBN или из названия.',
      opts: { clientCol: 'Клиент', isbnFromName: true },
      fields: { id: 'Аналитика учета номенклатуры.Номенклатура.ISBN', id2: '', bookId: '', name: 'Аналитика учета номенклатуры.Наименование', qty: 'Количество', rub: 'Выручка', qtyMinus: '', rubMinus: '' },
      formats: [{ name: 'Продажи АВРОРЫ по контрагентам', opts: { groupRows: true, clientFromGroup: true, isbnFromName: true },
        fields: { id: '', id2: '', bookId: '', name: 'Номенклатура', qty: 'Итого / Количество', rub: 'Итого / Сумма', qtyMinus: '', rubMinus: '' } },
        { name: 'Валовая прибыль ЭксЭлЕм', opts: { clientCol: 'Клиент', isbnFromName: true },
        fields: { id: '', id2: '', bookId: '', name: 'Аналитика учета номенклатуры.Номенклатура', qty: 'Количество', rub: 'Выручка', qtyMinus: '', rubMinus: '' } }] },
  ];
  const FIELD_LABELS = { id: 'ISBN / артикул', id2: 'Запасной ISBN / штрих-код', bookId: 'BOOK_ID (если есть)', name: 'Название (для подсказок)', qty: 'Продажи, шт', rub: 'Продажи, руб', qtyMinus: 'Минус шт (возвраты)', rubMinus: 'Минус руб (возвраты)' };
  const LS = 'polki-loader-profiles-v1';
  let profiles = loadProfiles();
  function mergeFormats(def, saved) {
    const out = (def || []).map(x => JSON.parse(JSON.stringify(x)));
    for (const f of saved || []) { const i = out.findIndex(x => x.name === f.name); if (i >= 0) out[i].fields = mergeFields(out[i].fields, f.fields); else out.push(f); }
    return out;
  }
  function mergeFields(def, saved) { const out = { ...def }; for (const [k, v] of Object.entries(saved || {})) if (v || !def[k]) out[k] = v; return out; }
  function loadProfiles() {
    try {
      const saved = JSON.parse(memStore.getItem(LS) || 'null');
      if (Array.isArray(saved)) return DEFAULT_PROFILES.map(d => { const s = saved.find(x => x.key === d.key); return s ? { ...d, company: s.company || d.company, fields: mergeFields(d.fields, s.fields), formats: mergeFormats(d.formats, s.formats) } : JSON.parse(JSON.stringify(d)); });
    } catch (e) { /* ignore */ }
    return JSON.parse(JSON.stringify(DEFAULT_PROFILES));
  }
  function saveProfiles() { try { memStore.setItem(LS, JSON.stringify(profiles.map(p => ({ key: p.key, company: p.company, fields: p.fields, formats: p.formats || [] })))); } catch (e) { /* ignore */ } }

  // ---------- Состояние ----------
  const S = { M: null, masterName: '', sellerFiles: {}, match: null, unknown: [], log: null };

  // ---------- Шаг 1: основной файл ----------
  const fileMaster = $('#fileMaster');
  fileMaster.addEventListener('change', () => fileMaster.files[0] && openMasterFile(fileMaster.files[0]));
  const drop = $('#dropMaster');
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', async e => {
    const it = e.dataTransfer.items && e.dataTransfer.items[0];
    let hnd = null;
    try { if (it && it.getAsFileSystemHandle) { const x = await it.getAsFileSystemHandle(); if (x && x.kind === 'file') hnd = x; } } catch (er) { hnd = null; }
    const f = hnd ? await hnd.getFile() : e.dataTransfer.files[0];
    if (f) { S.handle = hnd; S.drive = null; S.yd = null; openMasterFile(f); }
  });
  // Chrome/Edge: открываем через File System Access API, чтобы потом сохранить прямо в этот же файл
  // (например, в папку Google Диска, подключённую через Google Drive для компьютера)
  const FSA = typeof window.showOpenFilePicker === 'function';
  if (FSA) drop.addEventListener('click', async e => {
    e.preventDefault();
    try {
      const [hnd] = await window.showOpenFilePicker({ types: [{ description: 'Excel', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] });
      S.handle = hnd; S.drive = null; S.yd = null; openMasterFile(await hnd.getFile());
    } catch (er) { if (er && er.name !== 'AbortError') { console.error(er); fileMaster.click(); } }
  });
  fileMaster.addEventListener('click', () => { S.handle = null; S.drive = null; S.yd = null; });

  // ---------- Вход по паролю: пароль расшифровывает ссылку на файл ----------
  const AUTH = { fileId: null, fileName: 'Продажи с полок + прогноз с продаж.xlsx', pw: null };
  const unb64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
  async function unlock(pw) {
    const A = window.POLKI_ACCESS; if (!A || !crypto.subtle) throw new Error('Браузер не поддерживает вход. Обновите браузер');
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(A.salt), iterations: A.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    let plain; try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(A.iv) }, key, unb64(A.ct)); } catch (e) { throw new Error('Неверный пароль'); }
    return JSON.parse(new TextDecoder().decode(plain));
  }
  async function login(ev) {
    ev.preventDefault();
    const err = $('#loginErr'); err.classList.add('hidden'); $('#loginBtn').disabled = true;
    try {
      const pw = $('#loginPw').value;
      const cfg = await unlock(pw);
      AUTH.fileId = cfg.fileId; if (cfg.fileName) AUTH.fileName = cfg.fileName; AUTH.pw = pw;
      await ydInit(pw);
      if (window.DDSUI) await window.DDSUI.onLogin(pw);
      $('#loginPw').value = '';
      $('#login').classList.add('hidden'); $('#appRoot').classList.remove('hidden');
      setTimeout(openFromDrive, 50);
    } catch (e) { await new Promise(r => setTimeout(r, 500)); err.textContent = e.message || String(e); err.classList.remove('hidden'); }
    finally { $('#loginBtn').disabled = false; }
  }
  $('#loginForm').addEventListener('submit', login);
  function logoutWith(msg) {
    AUTH.fileId = null; AUTH.pw = null; YD.token = null; if (window.DDSUI) window.DDSUI.onLogout(); $('#appRoot').classList.add('hidden'); $('#login').classList.remove('hidden');
    const err = $('#loginErr'); err.textContent = msg; err.classList.remove('hidden'); $('#loginPw').focus();
  }
  async function openFromDrive() {
    const info = $('#masterInfo'); info.classList.remove('hidden'); info.className = 'info';
    S.yd = null; S.origBuf = null;
    if (YD.token) {
      YD.missing = false; YD.error = ''; YD.file = null; YD.many = null;
      try {
        info.textContent = 'Подключаюсь к Яндекс Диску…'; await tick();
        const meta = await ydMeta();
        if (meta) {
          const buf = await ydDownload(meta, t => { info.textContent = t; });
          if (!(buf[0] === 0x50 && buf[1] === 0x4B)) throw new Error('файл на Яндекс Диске не похож на xlsx');
          S.handle = null; S.drive = null; S.yd = { meta };
          await openMasterFile(new File([buf], meta.name || AUTH.fileName));
          renderYd(); return;
        }
        YD.missing = true;
      } catch (e) {
        console.error(e); YD.error = e.message || String(e);
      }
      renderYd();
    }
    try {
      if (!AUTH.fileId) return logoutWith('Войдите, чтобы загрузить файл');
      info.textContent = 'Подключаюсь к Google Диску…'; await tick();
      let r;
      try { r = await fetch('https://docs.google.com/spreadsheets/d/' + AUTH.fileId + '/export?format=xlsx', { credentials: 'omit', cache: 'no-store' }); }
      catch (e) { throw new Error('нет связи с Google Диском. Проверьте интернет и что у файла включён доступ «Все, у кого есть ссылка»'); }
      if (!r.ok) throw new Error(`Google Диск ответил ${r.status}. Проверьте, что у файла включён доступ «Все, у кого есть ссылка»`);
      const total = +r.headers.get('content-length') || 0;
      const reader = r.body && r.body.getReader ? r.body.getReader() : null;
      let buf;
      if (reader) {
        const parts = []; let got = 0;
        for (;;) {
          const { done, value } = await reader.read(); if (done) break;
          parts.push(value); got += value.length;
          info.textContent = `Скачиваю файл с Google Диска: ${fmt(got / 1048576, 1)}${total ? ' из ' + fmt(total / 1048576, 1) : ''} МБ…`;
        }
        buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
      } else buf = new Uint8Array(await r.arrayBuffer());
      if (!(buf[0] === 0x50 && buf[1] === 0x4B)) throw new Error('вместо файла Диск вернул страницу. Проверьте, что у файла включён доступ «Все, у кого есть ссылка»');
      const name = AUTH.fileName;
      S.handle = null; S.drive = { name }; S.origBuf = buf;
      await openMasterFile(new File([buf], name));
      renderYd();
    } catch (e) {
      console.error(e); S.drive = null; info.className = 'info err'; info.textContent = 'Не удалось открыть файл с Google Диска: ' + (e.message || e);
      $('#localBox').open = true; renderYd();
    }
  }
  $('#btnGd').addEventListener('click', openFromDrive);

  // ---------- Яндекс Диск: доступ только к папке приложения («Приложения/<название приложения>») ----------
  const YD_CLIENT = '4ab4000363334c6cb8476dfd48b9de11';
  const YD_API = 'https://cloud-api.yandex.net/v1/disk';
  const YD_BACKUPS = 12;
  const YD = { token: null, created: null, missing: false, error: '', folder: 'Приложения → XLM Online', file: null };
  const ydPath = () => 'app:/' + (YD.file || AUTH.fileName);
  const b64 = u8 => { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(t); };
  async function pwKey(pw, salt, iter, usage) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [usage]);
  }
  async function ydInit(pw) {
    YD.token = null; YD.created = null; YD.missing = false; YD.error = ''; YD.file = null; YD.many = null;
    const A = window.POLKI_YADISK; if (!A || !A.ct) return;
    try {
      const key = await pwKey(pw, unb64(A.salt), A.iter, 'decrypt');
      const o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(A.iv) }, key, unb64(A.ct))));
      YD.token = o.token; YD.created = o.created || null;
    } catch (e) { YD.error = 'ключ Яндекс Диска зашифрован другим паролем, подключите Диск заново'; }
  }
  async function ydEncryptFile(pw, obj) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 600000;
    const key = await pwKey(pw, salt, iter, 'encrypt');
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj))));
    return '// Ключ доступа к папке приложения на Яндекс Диске, зашифрован паролем сайта (AES-GCM, PBKDF2)\nwindow.POLKI_YADISK = ' + JSON.stringify({ salt: b64(salt), iv: b64(iv), ct: b64(ct), iter }) + ';\n';
  }
  async function ydApi(method, path, params, token) {
    const qs = new URLSearchParams(params || {}).toString();
    let r;
    try { r = await fetch(YD_API + path + (qs ? '?' + qs : ''), { method, referrerPolicy: 'no-referrer', headers: { Authorization: 'OAuth ' + (token || YD.token), Accept: 'application/json' }, cache: 'no-store' }); }
    catch (e) { throw new Error('нет связи с Яндекс Диском'); }
    let j = null; try { j = await r.json(); } catch (e) { /* пустой ответ */ }
    if (r.status === 401 || r.status === 403) { const er = new Error('Яндекс Диск не принял ключ доступа (срок истёк или доступ отозван). Подключите Диск заново'); er.auth = true; throw er; }
    return { status: r.status, ok: r.ok, j };
  }
  async function ydFindFile() {
    // настоящее имя папки приложения и файл xlsx в ней
    const r = await ydApi('GET', '/resources', { path: 'app:/', limit: '200', fields: 'path,_embedded.items.name,_embedded.items.type' });
    if (r.j && r.j.path) YD.folder = String(r.j.path).replace(/^disk:\/?/, '').split('/').filter(Boolean).join(' → ') || YD.folder;
    const items = ((r.j && r.j._embedded && r.j._embedded.items) || []).filter(i => i.type === 'file' && /\.xlsx$/i.test(i.name) && !/^~\$/.test(i.name) && !/cash ?flow/i.test(i.name));
    const want = AUTH.fileName.toLowerCase();
    const pick = items.find(i => i.name.toLowerCase() === want) || items.find(i => /продажи с полок/i.test(i.name)) || (items.length === 1 ? items[0] : null);
    YD.file = pick ? pick.name : null; YD.many = !pick && items.length > 1 ? items.map(i => i.name) : null;
    return !!pick;
  }
  async function ydMeta() {
    if (!YD.file && !(await ydFindFile())) return null;
    const r = await ydApi('GET', '/resources', { path: ydPath(), fields: 'name,size,modified,md5,revision' });
    if (r.status === 404) { YD.file = null; if (!(await ydFindFile())) return null; return ydMeta(); }
    if (!r.ok) throw new Error('Яндекс Диск ответил ' + r.status + (r.j && r.j.message ? ': ' + r.j.message : ''));
    return r.j;
  }
  async function ydDownload(meta, onProgress) {
    const r = await ydApi('GET', '/resources/download', { path: ydPath() });
    if (!r.ok || !r.j || !r.j.href) throw new Error('не удалось получить ссылку на файл на Яндекс Диске (' + r.status + ')');
    let f; try { f = await fetch(r.j.href, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); } catch (e) { throw new Error('браузер не смог скачать файл с Яндекс Диска'); }
    if (!f.ok) throw new Error('Яндекс Диск отдал файл с ошибкой ' + f.status);
    const total = +f.headers.get('content-length') || meta.size || 0;
    const reader = f.body && f.body.getReader ? f.body.getReader() : null;
    if (!reader) return new Uint8Array(await f.arrayBuffer());
    const parts = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length;
      onProgress && onProgress(`Скачиваю файл с Яндекс Диска: ${fmt(got / 1048576, 1)}${total ? ' из ' + fmt(total / 1048576, 1) : ''} МБ…`); }
    const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; } return buf;
  }
  async function ydWait(r) {
    if (r.status !== 202 || !r.j || !r.j.href) return;
    const id = r.j.href.split('/operations/')[1];
    for (let i = 0; i < 120; i++) {
      await new Promise(res => setTimeout(res, 1000));
      const s = await ydApi('GET', '/operations/' + id);
      if (s.j && s.j.status === 'success') return;
      if (s.j && s.j.status === 'failed') throw new Error('Яндекс Диск не смог выполнить операцию');
    }
    throw new Error('Яндекс Диск слишком долго выполняет операцию');
  }
  async function ydUpload(blob, path) {
    const r = await ydApi('GET', '/resources/upload', { path: path || ydPath(), overwrite: 'true' });
    if (!r.ok || !r.j || !r.j.href) throw new Error('не удалось получить ссылку для записи на Яндекс Диск (' + r.status + (r.j && r.j.message ? ': ' + r.j.message : '') + ')');
    let u; try { u = await fetch(r.j.href, { method: r.j.method || 'PUT', body: blob, credentials: 'omit', referrerPolicy: 'no-referrer' }); } catch (e) { throw new Error('браузер не смог отправить файл на Яндекс Диск'); }
    if (!(u.status === 201 || u.status === 202 || u.ok)) throw new Error('Яндекс Диск не принял файл (' + u.status + ')');
  }
  async function ydBackup() {
    const dir = 'app:/Архив';
    await ydApi('PUT', '/resources', { path: dir });
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}`;
    const name = (YD.file || AUTH.fileName).replace(/\.xlsx$/i, '') + ' ' + stamp + '.xlsx';
    const r = await ydApi('POST', '/resources/copy', { from: ydPath(), path: dir + '/' + name, overwrite: 'true' });
    if (!(r.ok || r.status === 202)) throw new Error('не удалось сохранить копию прежней версии (' + r.status + ')');
    await ydWait(r);
    try { // храним только последние копии
      const l = await ydApi('GET', '/resources', { path: dir, limit: '200', sort: '-created', fields: '_embedded.items.name,_embedded.items.path,_embedded.items.created,_embedded.items.type' });
      const base = (YD.file || AUTH.fileName).replace(/\.xlsx$/i, '') + ' ';
      const items = ((l.j && l.j._embedded && l.j._embedded.items) || []).filter(it => it.type !== 'dir' && it.name.startsWith(base));
      for (const it of items.slice(YD_BACKUPS)) await ydApi('DELETE', '/resources', { path: 'app:/Архив/' + it.name, permanently: 'true' });
    } catch (e) { console.warn(e); }
    return name;
  }

  function renderYd() {
    const box = $('#ydBox'); if (!box) return;
    const parts = [];
    const age = YD.created ? Math.floor((Date.now() - Date.parse(YD.created)) / 86400000) : 0;
    if (YD.token && S.yd) parts.push(h('div', { class: 'info ok' }, `Файл открыт с Яндекс Диска (папка «${YD.folder}»). Кнопка «Записать» сохранит изменения прямо в него.`));
    else if (YD.token && YD.missing) parts.push(h('div', { class: 'info warn' },
      h('div', {}, YD.many ? `В папке «${YD.folder}» на Яндекс Диске несколько файлов xlsx (${YD.many.join(', ')}), непонятно, какой основной. Назовите основной «${AUTH.fileName}». Пока файл открыт с Google Диска.` : `В папке «${YD.folder}» на Яндекс Диске нет файла xlsx. Пока файл открыт с Google Диска.`),
      S.origBuf ? h('button', { class: 'btn primary small', type: 'button', id: 'ydCopyBtn' }, 'Скопировать файл с Google Диска на Яндекс Диск') : null));
    else if (YD.token && YD.error) parts.push(h('div', { class: 'info err' }, 'Яндекс Диск: ' + YD.error));
    else if (YD.error) parts.push(h('div', { class: 'info err' }, 'Яндекс Диск: ' + YD.error));
    if (YD.token && age > 330) parts.push(h('div', { class: 'info warn' }, `Ключу доступа к Яндекс Диску ${age} дней. Обычно он действует около года, подключите Диск заново.`));
    const setup = h('details', { class: 'local', id: 'ydSetup' },
      h('summary', {}, YD.token ? 'Подключить Яндекс Диск заново' : 'Подключить Яндекс Диск (делается один раз владельцем файла)'),
      h('ol', { class: 'small' },
        h('li', {}, h('button', { class: 'btn ghost small', type: 'button', id: 'ydAuthBtn' }, 'Открыть страницу Яндекса'), ' и нажмите «Разрешить» (войдите в аккаунт, на Диске которого будет файл).'),
        h('li', {}, 'Яндекс покажет ключ доступа (токен). Скопируйте его и вставьте сюда:'),
        h('li', { style: 'list-style:none' }, h('input', { type: 'password', id: 'ydToken', placeholder: 'Ключ доступа', autocomplete: 'off', style: 'width:100%;max-width:420px' })),
        h('li', {}, h('button', { class: 'btn primary small', type: 'button', id: 'ydSaveBtn' }, 'Проверить и сохранить ключ'), ' — сайт скачает файл yadisk-access.js. Загрузите его в бакет вместо старого.')),
      h('div', { class: 'small', id: 'ydSetupMsg' }));
    box.replaceChildren(...parts, setup);
    const cp = $('#ydCopyBtn'); if (cp) cp.addEventListener('click', ydCopyFromGoogle);
    $('#ydAuthBtn').addEventListener('click', () => window.open('https://oauth.yandex.ru/authorize?response_type=token&force_confirm=yes&client_id=' + YD_CLIENT, '_blank', 'noopener'));
    $('#ydSaveBtn').addEventListener('click', ydSaveToken);
  }
  async function ydSaveToken() {
    const msg = $('#ydSetupMsg'); const raw = ($('#ydToken').value || '').trim();
    const m = raw.match(/access_token=([^&\s]+)/); const token = m ? m[1] : raw;
    if (!token) { msg.textContent = 'Вставьте ключ доступа.'; return; }
    msg.className = 'small'; msg.textContent = 'Проверяю ключ…';
    try {
      const r = await ydApi('GET', '/resources', { path: 'app:/', limit: '1' }, token);
      if (!(r.ok || r.status === 404)) throw new Error('Яндекс Диск ответил ' + r.status + (r.j && r.j.message ? ': ' + r.j.message : ''));
      if (r.status === 404) await ydApi('PUT', '/resources', { path: 'app:/' }, token);
      const created = new Date().toISOString();
      const js = await ydEncryptFile(AUTH.pw, { token, created });
      download(new Blob([js], { type: 'text/javascript' }), 'yadisk-access.js');
      YD.token = token; YD.created = created; YD.error = ''; $('#ydToken').value = '';
      msg.className = 'small ok-t'; msg.textContent = 'Ключ подходит. Файл yadisk-access.js скачан: загрузите его в бакет xlm-online (и пришлите для версии на GitHub). Без него другие компьютеры Диск не увидят.';
      await openFromDrive();
      const m2 = $('#ydSetupMsg'); if (m2) { m2.className = 'small ok-t'; m2.textContent = msg.textContent; }
    } catch (e) { console.error(e); msg.className = 'small err-t'; msg.textContent = 'Ключ не подошёл: ' + (e.message || e); }
  }
  async function ydCopyFromGoogle() {
    const btn = $('#ydCopyBtn'); btn.disabled = true; btn.textContent = 'Копирую на Яндекс Диск…';
    try {
      await ydUpload(new Blob([S.origBuf]));
      await openFromDrive();
    } catch (e) { console.error(e); btn.disabled = false; btn.textContent = 'Повторить копирование'; alert('Не удалось скопировать: ' + (e.message || e)); }
  }

  window.XLM = { get YD() { return YD; }, ydApi: (...a) => ydApi(...a), ydWait: (...a) => ydWait(...a), h, download: (...a) => download(...a), unzipAsync: (...a) => unzipAsync(...a), zipAsync: (...a) => zipAsync(...a) };
  function unzipAsync(u8) { return new Promise((res, rej) => fflate.unzip(u8, (err, data) => err ? rej(err) : res(data))); }
  function zipAsync(files) { return new Promise((res, rej) => fflate.zip(files, { level: 6 }, (err, data) => err ? rej(err) : res(data))); }
  const tick = () => new Promise(r => setTimeout(r, 30));

  async function openMasterFile(file) {
    const info = $('#masterInfo'); info.classList.remove('hidden'); info.className = 'info';
    info.textContent = `Читаю «${file.name}» (${fmt(file.size / 1048576, 1)} МБ)…`;
    try {
      await tick();
      const files = await unzipAsync(new Uint8Array(await file.arrayBuffer()));
      info.textContent = 'Разбираю Каталог и Исходник…'; await tick();
      S.M = C.openMaster(files); S.masterName = file.name;
      S.fileBlob = file; S.fileEdited = false; // для кнопки «Скачать файл на компьютер»
      afterMasterLoaded();
    } catch (e) {
      console.error(e); info.className = 'info err'; info.textContent = 'Не удалось прочитать файл: ' + (e.message || e);
    }
  }

  function afterMasterLoaded() {
    const M = S.M; const info = $('#masterInfo'); info.className = 'info ok';
    $('#inPlaceWrap').classList.toggle('hidden', !S.handle);
    if (S.drive || S.yd) $('#localBox').open = false;
    updWriteLabel();
    const lp = C.lastPeriods(M.source);
    const own = M.catalog.items.filter(i => !i.foreign).length, foreign = M.catalog.items.length - own;
    const noBook = M.catalog.items.filter(i => !i.foreign && (i['BOOK_ID'] == null || i['BOOK_ID'] === '')).length;
    info.innerHTML = '';
    info.append(...[
      h('div', { class: 'kpis' },
        kpi('Позиций в Каталоге', fmt(own) + (foreign ? ` + ${fmt(foreign)} чужих` : '')),
        kpi('Без BOOK_ID', fmt(noBook)),
        kpi('Строк в Исходнике', fmt(M.source.rows))),
      M.catalog.problems.length ? h('p', { class: 'warn' }, 'Внимание: структура Каталога отличается от ожидаемой — ' + M.catalog.problems.join('; ')) : null,
      h('p', { class: 'small muted' }, 'Последние загруженные месяцы:'),
      h('div', { class: 'chips' }, lp.map(p => h('span', { class: 'chip' }, `${p.company}: ${p.month} ${p.year} · ${fmt(p.count)} строк`))),
      S.fileBlob ? h('div', { class: 'dl-row' }, downloadBtn(S.fileEdited ? 'Скачать итоговый файл на компьютер' : 'Скачать основной файл на компьютер')) : null
    ].filter(Boolean));
    // datalists
    const fr = Array.from(new Set(M.catalog.items.filter(i => !i.foreign).map(i => String(i['Франшиза'] || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ru'));
    $('#dlFranchise').replaceChildren(...fr.map(f => h('option', { value: f })));
    $('#dlCatalog').replaceChildren(...M.catalog.items.filter(i => !i.foreign).map(i => h('option', { value: `${i['ISBN']} — ${i['Название'] || ''}` })));
    // период по умолчанию: месяц после последнего загруженного
    if (lp.length && !S.periodInit) {
      S.periodInit = true;
      const maxN = Math.max(...lp.map(p => p.n)) + 1;
      setPeriod(Math.floor(maxN / 12), maxN % 12);
    }
    resetMatch();
    checkMaster();
  }

  // ---------- Шаг 1б: проверка основного файла ----------
  // Несопоставленные ISBN в Исходнике и комплекты без состава нужно решить и сохранить до загрузки отчётов.
  S.fixSkip = new Set();
  function setGate(open) { for (const id of ['#step2', '#step3']) $(id).classList.toggle('disabled', !open); $('#gateNote').classList.toggle('hidden', open); }
  function checkMaster() {
    const M = S.M; const I = C.masterIssues(M);
    const unk = I.unknown.filter(a => !S.fixSkip.has('u:' + a.id)).map(a => ({
      key: a.id, id: a.id, book: a.book, name: a.name, sellers: a.companies, qty: a.qty, rub: a.rub, lines: [], decision: null, rows: a.rows,
      note: `в Исходнике ${fmt(a.rows.length)} строк${a.periods.size ? ' (' + Array.from(a.periods).slice(0, 3).join(', ') + (a.periods.size > 3 ? '…' : '') + ')' : ''}, ВПР не находит ISBN в Каталоге`,
    }));
    const kits = I.kits.concat(I.kitLike).filter(it => !S.fixSkip.has('k:' + it.key)).map(it => ({ key: it.key, it, qty: null, rub: 0, like: !C.isKitFlag(it),
      note: C.isKitFlag(it) ? 'в Каталоге «Комплект» = Да, состава нет' : `похоже на комплект по названию, а в Каталоге «Комплект» = ${it['Комплект'] || 'пусто'}` }));
    const check = I.check.filter(c => !S.fixSkip.has('c:' + c.kitKey)).map(c => ({ key: c.key, kitKey: c.kitKey, it: c.it, comps: c.comps, qty: null, rub: 0, check: true,
      note: 'статус «Проверить» во вкладке «Состав комплектов»' + (c.it.r ? '' : ' · нет в Каталоге') }));
    S.fix = { unk, kits, check, altOnly: I.altOnly, kitDec: new Map() };
    const any = unk.length || kits.length || check.length || I.altOnly.length;
    $('#step1c').classList.toggle('hidden', !any); $('#fixBody').classList.remove('hidden'); $('#fixResult').replaceChildren(); $('#fixprogress').classList.add('hidden');
    if (!any) { setGate(true); return; }
    setGate(false);
    const ul = $('#fixUnknown'); ul.replaceChildren();
    $('#fixUnkH').classList.toggle('hidden', !unk.length);
    for (const g of unk) ul.append(unknownCard(g, updateFixState));
    const kl = $('#fixKits'); kl.replaceChildren();
    $('#fixKitsH').classList.toggle('hidden', !kits.length);
    for (const k of kits) kl.append(kitCard(k, S.fix.kitDec, updateFixState));
    const cl = $('#fixCheck'); cl.replaceChildren();
    $('#fixCheckH').classList.toggle('hidden', !check.length);
    for (const k of check) cl.append(kitCard(k, S.fix.kitDec, updateFixState));
    $('#fixAlt').replaceChildren(...(I.altOnly.length ? [h('p', { class: 'small' }, `Исправится автоматически: ${fmt(I.altOnly.length)} ISBN записаны в Исходнике как доп. ISBN — строки (${fmt(I.altOnly.reduce((u, a) => u + a.rows.length, 0))}) будут переписаны на основной ISBN позиции, чтобы ВПР их находил.`)] : []));
    updateFixState();
  }
  function updateFixState() {
    const F = S.fix; if (!F) return;
    const allK = F.kits.concat(F.check);
    const pu = F.unk.filter(g => !g.decision).length, pk = F.kits.filter(k => !F.kitDec.get(k.key)).length, pc = F.check.filter(k => !F.kitDec.get(k.key)).length;
    const work = F.altOnly.length || F.unk.some(g => g.decision && g.decision.action !== 'skip') || allK.some(k => { const d = F.kitDec.get(k.key); return d && d.action !== 'skip'; });
    const btn = $('#btnFixSave'); btn.disabled = pu + pk + pc > 0;
    btn.textContent = (work || pu + pk + pc) ? (S.yd ? 'Сохранить решения на Яндекс Диск' : 'Сохранить решения в основной файл') : 'Продолжить без изменений';
    $('#fixSummary').replaceChildren(...[
      F.unk.length ? h('div', {}, `ISBN без позиции в Каталоге: ${F.unk.length}` + (pu ? `, без решения ${pu}` : '')) : null,
      F.kits.length ? h('div', {}, `Комплекты без состава: ${F.kits.length}` + (pk ? `, без решения ${pk}` : '')) : null,
      F.check.length ? h('div', {}, `Комплекты со статусом «Проверить»: ${F.check.length}` + (pc ? `, без решения ${pc}` : '')) : null,
      pu + pk + pc ? h('div', { class: 'warn' }, 'Примите решение по каждой позиции, затем сохраните. Загрузка отчётов откроется после сохранения.') : null,
    ].filter(Boolean));
  }
  $('#bulkFixSkip').addEventListener('click', () => {
    const F = S.fix; if (!F) return;
    for (const g of F.unk) if (!g.decision) g.decision = { action: 'skip' };
    for (const k of F.kits.concat(F.check)) if (!F.kitDec.get(k.key)) F.kitDec.set(k.key, { action: 'skip' });
    $('#fixUnknown').replaceChildren(...F.unk.map(g => unknownCard(g, updateFixState)));
    $('#fixKits').replaceChildren(...F.kits.map(k => kitCard(k, F.kitDec, updateFixState)));
    $('#fixCheck').replaceChildren(...F.check.map(k => kitCard(k, F.kitDec, updateFixState)));
    updateFixState();
  });
  $('#btnFixSave').addEventListener('click', async () => {
    const F = S.fix; const M = S.M; const btn = $('#btnFixSave'); btn.disabled = true; S.prog = 'fix';
    try {
      const addAlt = [], newItems = [], remap = [], setKitFlag = [], kitOps = { kits: [], notKits: [], replace: [] }, keys = new Set(), redo = new Set(), undo = new Set(); const L = { alt: 0, newI: 0, foreign: 0, kits: 0, notKits: 0, skip: 0, rows: 0, checked: 0, changed: 0 };
      for (const g of F.unk) {
        const d = g.decision;
        if (d.action === 'alt') { addAlt.push({ item: d.item, key: g.id }); remap.push({ item: d.item, rows: g.rows }); L.alt++; }
        else if (d.action === 'new') { newItems.push({ fields: d.fields }); L.newI++; }
        else if (d.action === 'foreign') { newItems.push({ fields: { 'ISBN': g.id, 'BOOK_ID': g.book || '', 'Название': cleanName(g.name) || '(из Исходника)' }, foreign: true }); L.foreign++; }
        else { S.fixSkip.add('u:' + g.id); L.skip++; }
      }
      for (const a of F.altOnly) remap.push({ item: a.item, rows: a.rows });
      for (const k of F.kits) {
        const d = F.kitDec.get(k.key);
        if (d.action === 'kit') { kitOps.kits.push({ kitIsbn: k.it['ISBN'], kitName: k.it['Название'], comps: d.comps.map(c => ({ isbn: c.it['ISBN'], name: c.it['Название'], cost: c.it['Себ-ть'], qty: c.qty, vol: c.vol })) }); if (k.like) setKitFlag.push(k.it); keys.add(k.key); L.kits++; }
        else if (d.action === 'notkit') { kitOps.notKits.push({ kitIsbn: k.it['ISBN'], kitName: k.it['Название'] }); L.notKits++; }
        else { S.fixSkip.add('k:' + k.key); L.skip++; }
      }
      const sig = (arr) => arr.map(c => `${C.normId(c.isbn)}x${c.qty || 1}`).sort().join(',');
      for (const k of F.check) {
        const d = F.kitDec.get(k.key);
        if (d.action === 'skip') { S.fixSkip.add('c:' + k.kitKey); L.skip++; continue; }
        kitOps.replace.push(k.kitKey); L.checked++;
        if (d.action === 'kit') {
          const comps = d.comps.map(c => ({ isbn: c.it['ISBN'], name: c.it['Название'], cost: c.it['Себ-ть'], qty: c.qty, vol: c.vol }));
          kitOps.kits.push({ kitIsbn: k.it['ISBN'], kitName: k.it['Название'], comps });
          if (sig(comps) !== sig(k.comps.filter(c => c.it).map(c => ({ isbn: c.isbn, qty: c.qty })))) { redo.add(k.key); keys.add(k.key); L.changed++; }
        } else { kitOps.notKits.push({ kitIsbn: k.it['ISBN'], kitName: k.it['Название'] }); if (k.comps.length) undo.add(k.key); }
      }
      const work = addAlt.length || newItems.length || remap.length || kitOps.kits.length || kitOps.notKits.length || kitOps.replace.length;
      if (!work) { $('#step1c').classList.add('hidden'); setGate(true); return; }
      setProgress(0.05, 'Вношу решения в Каталог…'); await tick();
      if (addAlt.length || newItems.length || setKitFlag.length) C.applyCatalog(M, { addAlt, newItems, setKitFlag });
      if (remap.length) { setProgress(0.15, 'Исправляю ISBN в Исходнике…'); await tick(); L.rows = C.remapSource(M, remap); }
      if (kitOps.kits.length || kitOps.notKits.length || kitOps.replace.length) C.applyKits(M, kitOps);
      let ex = { kitRows: 0, kitLines: 0, removed: 0 };
      if (keys.size || undo.size) { setProgress(0.25, 'Пересчитываю раскладку прошлых продаж комплектов на книги…'); await tick(); ex = C.explodeHistory(M, keys, redo, undo); }
      setProgress(0.45, 'Упаковываю файл (это может занять до минуты)…'); await tick();
      const files = C.finalize(M); const zipped = await zipAsync(files);
      const blob = new Blob([zipped], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      setProgress(0.95, 'Сохраняю…'); await tick();
      const sv = await saveMaster(blob);
      S.resultBlob = blob; S.M = C.openMaster(files); S.fileBlob = blob; S.fileEdited = true;
      setProgress(1, 'Готово');
      const res = h('div', { class: 'info ok' },
        h('b', {}, sv.ydSaved ? `Решения сохранены в файл «${YD.file || AUTH.fileName}» на Яндекс Диске.` : sv.savedInPlace ? `Решения сохранены в файл «${S.masterName}».` : 'Решения записаны в файл — он скачан на компьютер. Замените им старый файл.'),
        L.alt || L.newI || L.foreign ? h('div', {}, `Каталог: доп. ISBN ${L.alt}, новых позиций ${L.newI}, чужих ${L.foreign}.`) : null,
        L.rows ? h('div', {}, `В Исходнике исправлен ISBN в ${fmt(L.rows)} строках.`) : null,
        L.kits || L.notKits ? h('div', {}, `«Состав комплектов»: добавлено комплектов ${L.kits}, отмечено «Не комплект» ${L.notKits}.`) : null,
        L.checked ? h('div', {}, `Комплекты «Проверить»: проверено ${L.checked}, состав изменён у ${L.changed}. Статус заменён на «OK».`) : null,
        ex.removed ? h('div', {}, `Удалено прежних строк «По книгам»: ${fmt(ex.removed)}.`) : null,
        ex.kitRows ? h('div', {}, `Прошлые продажи новых комплектов (${fmt(ex.kitLines)} строк) разложены на ${fmt(ex.kitRows)} строк «По книгам».`) : null,
        L.skip ? h('div', { class: 'small muted' }, `Отложено: ${L.skip}. Программа спросит о них при следующем открытии файла.`) : null,
        sv.ydSaved ? h('div', { class: 'small muted' }, `Прежняя версия — в «${YD.folder} → Архив» («${sv.ydBak}»).`) : null);
      afterMasterLoaded();
      if ($('#step1c').classList.contains('hidden')) {
        $('#step1c').classList.remove('hidden'); $('#fixBody').classList.add('hidden');
      }
      $('#fixResult').replaceChildren(res);
    } catch (e) {
      console.error(e); $('#fixResult').replaceChildren(h('div', { class: 'info err' }, 'Ошибка при сохранении: ' + (e.message || e) + (S.yd ? '. Файл на Яндекс Диске не изменён.' : '')));
      btn.disabled = false;
    } finally { S.prog = ''; }
  });
  const kpi = (l, v) => h('div', { class: 'kpi' }, h('div', { class: 'kpi-v' }, v), h('div', { class: 'kpi-l' }, l));

  // ---------- Шаг 2: период и продавцы ----------
  const selMonth = $('#selMonth'), selYear = $('#selYear');
  const period = () => ({ year: +selYear.value, month: +selMonth.value });
  C.MONTHS.forEach((m, i) => selMonth.append(h('option', { value: i }, m)));
  const now = new Date();
  for (let y = now.getFullYear() + 1; y >= 2020; y--) selYear.append(h('option', { value: y }, y));
  { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); setPeriod(d.getFullYear(), d.getMonth()); }
  function setPeriod(y, m) { selYear.value = y; selMonth.value = m; updatePeriodHint(); }
  selMonth.addEventListener('change', () => { updatePeriodHint(); resetMatch(); renderSellers(); });
  selYear.addEventListener('change', () => { updatePeriodHint(); resetMatch(); renderSellers(); });
  function updatePeriodHint() { const p = period(); $('#periodHint').textContent = `Квартал ${C.quarterOf(p.month)}`; }

  function renderSellers() {
    const box = $('#sellers'); box.replaceChildren();
    for (const p of profiles) box.append(sellerCard(p));
  }
  function sellerCard(p) {
    const st = S.sellerFiles[p.key] || (S.sellerFiles[p.key] = []);
    const configured = p.fields.id || p.fields.bookId;
    const input = h('input', { type: 'file', multiple: true, accept: '.xlsx,.xls,.xlsm,.csv', hidden: true, onchange: (e) => addSellerFiles(p, e.target.files) });
    const card = h('div', { class: 'seller' + (st.length ? ' has' : '') },
      h('div', { class: 'seller-h' },
        h('div', {}, h('div', { class: 'seller-name' }, p.company), h('div', { class: 'small muted' }, `обычно файлов: ${p.files}`)),
        h('label', { class: 'btn small' + (st.length ? ' ghost' : '') }, st.length ? 'Добавить файл' : 'Выбрать файлы', input)),
      h('div', { class: 'small muted hint' }, p.hint),
      !configured ? h('div', { class: 'small warn' }, 'Столбцы ещё не настроены — после выбора файла программа предложит указать их.') : null,
      ...st.map((f, i) => fileRow(p, f, i))
    );
    card.addEventListener('dragover', e => { e.preventDefault(); card.classList.add('over'); });
    card.addEventListener('dragleave', () => card.classList.remove('over'));
    card.addEventListener('drop', e => { e.preventDefault(); card.classList.remove('over'); addSellerFiles(p, e.dataTransfer.files); });
    return card;
  }
  function fileRow(p, f, i) {
    const r = f.res; const pr = period();
    const rm = h('button', { class: 'x', type: 'button', title: 'Убрать файл', onclick: () => { S.sellerFiles[p.key].splice(i, 1); resetMatch(); renderSellers(); } }, '×');
    if (f.error) return h('div', { class: 'file err' }, h('span', {}, f.name + ': ' + f.error), rm);
    const lines = r.lines.filter(l => !l.noId);
    const q = lines.reduce((a, l) => a + l.qty, 0), s = lines.reduce((a, l) => a + l.rub, 0);
    // сверка с итогом отчёта — по всем строкам, включая строки без ISBN (они показаны отдельно)
    const qa = r.lines.reduce((a, l) => a + l.qty, 0), sa = r.lines.reduce((a, l) => a + l.rub, 0);
    const wrongPeriod = f.period && (f.period.year !== pr.year || f.period.month !== pr.month);
    return h('div', { class: 'file' + (r.missing.length ? ' err' : '') },
      h('div', { class: 'file-main' },
        h('div', { class: 'file-name' }, f.name, f.sheet ? h('span', { class: 'muted small' }, ` · лист «${f.sheet}»`) : null, f.format ? h('span', { class: 'muted small' }, ` · ${f.format}`) : null),
        r.missing.length
          ? h('div', { class: 'small' }, 'Не найдены столбцы: ' + r.missing.join(', '))
          : h('div', { class: 'small muted' }, `${fmt(lines.length)} строк с продажами · ${fmt(q)} шт · ${rub(s)} руб`),
        wrongPeriod ? h('div', { class: 'small warn' }, `В файле указан период ${C.MONTHS[f.period.month]} ${f.period.year}, а выбран ${C.MONTHS[pr.month]} ${pr.year}.`) : null,
        r.excluded && r.excluded.lines ? h('div', { class: 'small muted' }, `Не учитываются продажи клиентам из списка исключений: ${fmt(r.excluded.qty)} шт · ${rub(r.excluded.rub)} руб (${Array.from(r.excluded.clients.keys()).join(', ')}).`) : null,
        r.reportTotal && (Math.abs(r.reportTotal.qty - qa) > 0.001 || Math.abs(r.reportTotal.rub - sa) > Math.max(1, Math.abs(r.reportTotal.rub) * 0.0001))
          ? h('div', { class: 'small warn' }, `Итог в отчёте (строка ${r.reportTotal.row}${r.reportTotal.lessExcluded ? ', без исключённых клиентов' : ''}): ${fmt(r.reportTotal.qty)} шт · ${rub(r.reportTotal.rub)} руб — не совпадает с суммой строк товаров (разница ${fmt(r.reportTotal.qty - qa)} шт · ${rub(r.reportTotal.rub - sa)} руб). Загрузится сумма строк; проверьте выгрузку у клиента.`) : null,
        r.noIdCount ? h('div', { class: 'small warn' }, `${r.noIdCount} строк с продажами без ISBN — не будут загружены.`) : null,
        r.missing.length ? mappingPanel(p, f) : null),
      rm);
  }
  function mappingPanel(p, f) {
    const heads = f.res.headers.map(x => x.name);
    const sel = {};
    const grid = h('div', { class: 'map-grid' });
    for (const k of Object.keys(FIELD_LABELS)) {
      const s = h('select', {}, h('option', { value: '' }, '— нет —'), heads.map(n => h('option', { value: n, selected: (p.fields[k] || '').toLowerCase() === n.toLowerCase() }, n)));
      sel[k] = s; grid.append(h('label', {}, h('span', {}, FIELD_LABELS[k] + (['qty', 'rub'].includes(k) || k === 'id' ? ' *' : '')), s));
    }
    return h('div', { class: 'map' },
      h('div', { class: 'small' }, `Укажите столбцы для «${p.company}» (заголовки найдены в строке ${f.res.headerRow + 1}). Настройка сохранится для следующих месяцев.`),
      grid,
      h('button', { class: 'btn primary small', type: 'button', onclick: () => {
        const v = {}; for (const k of Object.keys(sel)) v[k] = sel[k].value;
        if (p.fields.id || p.fields.bookId) { // основной формат уже настроен — запоминаем как ещё один формат файла
          p.formats = p.formats || []; p.formats.push({ name: 'Формат ' + (p.formats.length + 2), fields: v });
        } else p.fields = v;
        saveProfiles(); reparseSeller(p); } }, 'Применить'));
  }

  async function addSellerFiles(p, fileList) {
    const arr = S.sellerFiles[p.key];
    for (const file of Array.from(fileList)) {
      const f = { name: file.name };
      try {
        const wb = XLSX.read(C.fixXlsxEntities(new Uint8Array(await file.arrayBuffer())), { type: 'array', cellDates: false, cellStyles: true });
        f.sheets = wb.SheetNames.map(n => {
          const ws = wb.Sheets[n]; const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
          // уровни группировки строк (иерархические отчёты 1С)
          const rows = ws['!rows'] || []; const r0 = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']).s.r : 0;
          aoa.levels = aoa.map((_, i) => (rows[i + r0] && rows[i + r0].level) || 0);
          return { name: n, aoa };
        });
      } catch (e) { f.error = 'не удалось прочитать (' + (e.message || e) + ')'; }
      arr.push(f);
    }
    S.adoptPeriod = true; reparseSeller(p);
  }
  function parseFile(p, f) {
    if (f.error && !f.sheets) return;
    let best = null;
    const variants = [{ name: p.mainFormat || '', fields: p.fields, opts: p.opts }].concat((p.formats || []).filter(x => x.fields && (x.fields.id || x.fields.bookId || ((x.opts || {}).isbnFromName && x.fields.name))));
    outer: for (const sh of f.sheets) {
      for (const v of variants) {
        const res = C.readSourceSheet(sh.aoa, { ...p, ...(v.opts || {}), fields: v.fields });
        const cand = { res, sheet: sh.name, aoa: sh.aoa, format: v.name };
        if (!res.missing.length) { best = cand; break outer; }
        if (!best || (v === variants[0] && res.headers.length > best.res.headers.length)) best = cand;
      }
    }
    f.res = best.res; f.sheet = f.sheets.length > 1 ? best.sheet : ''; f.format = best.res.missing.length ? '' : best.format;
    f.res.noIdCount = f.res.lines.filter(l => l.noId).length;
    f.period = C.detectPeriod(best.aoa);
  }
  function reparseSeller(p) {
    for (const f of S.sellerFiles[p.key]) parseFile(p, f);
    // авто-период по первому файлу
    const withP = S.sellerFiles[p.key].find(f => f.period);
    if (withP && S.adoptPeriod) { setPeriod(withP.period.year, withP.period.month); }
    S.adoptPeriod = false;
    resetMatch(); renderSellers();
  }

  // ---------- Шаг 3: сверка ----------
  function resetMatch() {
    S.match = null; S.unknown = []; S.kitsNeed = []; $('#matchInfo').replaceChildren(); $('#step4').classList.add('hidden'); $('#step4k').classList.add('hidden');
    $('#step5').classList.add('disabled'); $('#btnWrite').disabled = true; $('#writeSummary').textContent = '';
    $('#replaceWrap').classList.add('hidden'); $('#writeResult').replaceChildren();
  }
  $('#btnMatch').addEventListener('click', runMatch);
  function runMatch() {
    const M = S.M; if (!M) return;
    const idx = C.buildIndex(M.catalog);
    const pr = period(); const res = []; const unkMap = new Map(); const pairs = new Map();
    for (const p of profiles) {
      const files = (S.sellerFiles[p.key] || []).filter(f => f.res && !f.res.missing.length);
      if (!files.length) continue;
      const lines = files.flatMap(f => f.res.lines);
      for (const f of files) for (const [a, b] of f.res.pairs) pairs.set(a, b);
      const m = C.matchLines(lines, idx);
      const key = `${pr.year}|${C.MONTHS[pr.month]}|${p.company.toLowerCase()}`;
      const existing = M.source.periods.get(key);
      res.push({ p, m, existing });
      for (const u of m.unknown) {
        const k = u.id || ('BOOK:' + u.book);
        let g = unkMap.get(k);
        if (!g) { g = { key: k, id: u.id, book: u.book, name: u.name, sellers: new Set(), qty: 0, rub: 0, lines: [], decision: null }; unkMap.set(k, g); }
        g.sellers.add(p.company); g.qty += u.qty; g.rub += u.rub; g.lines.push({ ...u, company: p.company }); if (!g.name && u.name) g.name = u.name;
      }
    }
    if (!res.length) { $('#matchInfo').replaceChildren(h('p', { class: 'warn' }, 'Нет ни одного обработанного файла продавца. Добавьте отчёты на шаге 2.')); return; }
    S.match = { res, pairs, period: pr };
    S.unknown = Array.from(unkMap.values()).filter(g => g.qty > 0).sort((a, b) => b.qty - a.qty);
    const unkPos = new Set(S.unknown.map(g => g.key));
    const tbl = h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ['Продавец', 'Найдено в Каталоге', 'шт', 'руб', 'Чужие', 'Нет в Каталоге', 'Уже загружено за период'].map((t, i) => h('th', { class: i >= 2 && i <= 5 ? 'n' : null }, t)))),
      h('tbody', {}, res.map(({ p, m, existing }) => {
        const agg = C.aggregateByItem(m.found); let q = 0, s = 0, pos = 0, nonPos = 0;
        for (const a of agg.values()) { if (a.qty > 0) { pos++; q += a.qty; s += a.rub; } else if (a.qty || a.rub) nonPos++; }
        const byBook = new Set(m.found.filter(l => l.via === 'bookId').map(l => l.item)).size;
        const nUnk = new Set(m.unknown.map(u => u.id || ('BOOK:' + u.book)).filter(k => unkPos.has(k))).size;
        const nFor = new Set(m.foreign.map(l => l.item)).size;
        const notes = [byBook ? `по BOOK_ID: ${byBook}` : '', nonPos ? `не загружаются (возвратов не меньше продаж): ${nonPos}` : ''].filter(Boolean).join('; ');
        return h('tr', {},
          h('td', {}, p.company),
          h('td', {}, fmt(pos), notes ? h('span', { class: 'muted small' }, ` (${notes})`) : null),
          h('td', { class: 'n' }, fmt(q)), h('td', { class: 'n' }, rub(s)),
          h('td', { class: 'n' }, fmt(nFor)),
          h('td', { class: 'n' + (nUnk ? ' warn-t' : '') }, fmt(nUnk)),
          h('td', {}, existing ? h('span', { class: 'warn-t' }, `да, ${fmt(existing.count)} строк`) : 'нет'));
      })));
    $('#matchInfo').replaceChildren(tbl);
    renderUnknown(); computeKits(true); updateWriteState();
    $('#step5').classList.remove('disabled');
  }

  // ---------- Шаг 4: неизвестные позиции ----------
  function distinct(field) {
    return Array.from(new Set(S.M.catalog.items.filter(i => !i.foreign).map(i => i[field]).filter(v => v != null && v !== '').map(String))).sort();
  }
  function franchiseRating(fr) { const it = S.M.catalog.items.find(i => String(i['Франшиза'] || '').trim().toLowerCase() === String(fr || '').trim().toLowerCase()); return it ? it['Рейтинг Франшизы'] : null; }
  function cleanName(n) { return String(n || '').replace(/^(Комикс|Манга)\s+/i, '').replace(/^_+/, '').replace(/\s*\d{13}\s*$/, '').trim(); }

  function renderUnknown() {
    const list = $('#unknownList'); list.replaceChildren();
    if (!S.unknown.length) { $('#step4').classList.add('hidden'); return; }
    $('#step4').classList.remove('hidden');
    for (const g of S.unknown) list.append(unknownCard(g));
  }
  function unknownCard(g, onChange) {
    onChange = onChange || updateWriteState;
    const sug = C.suggest(g.name, S.M.catalog, 4);
    const best = sug[0] && sug[0].it;
    const card = h('div', { class: 'unk' });
    const status = h('span', { class: 'badge' });
    const body = h('div', { class: 'unk-body' });
    const setDecision = (d) => { g.decision = d; paint(); onChange(); };
    function paint() {
      const d = g.decision;
      status.className = 'badge ' + (d ? 'done' : 'todo');
      status.textContent = !d ? 'нужно решение' : d.action === 'alt' ? 'доп. ISBN' : d.action === 'new' ? 'новая позиция' : d.action === 'foreign' ? 'чужая' : 'пропустить';
      card.classList.toggle('decided', !!d);
      for (const b of card.querySelectorAll('.seg button')) b.classList.toggle('on', !!d && b.dataset.a === d.action || (!d && b.dataset.a === S.openTab?.[g.key]));
    }
    const seg = h('div', { class: 'seg' },
      [['alt', 'Это доп. ISBN позиции из Каталога'], ['new', 'Новая позиция Каталога'], ['foreign', 'Чужая'], ['skip', 'Пропустить']].map(([a, t]) =>
        h('button', { type: 'button', 'data-a': a, onclick: () => openTab(a) }, t)));
    function openTab(a) {
      S.openTab = S.openTab || {}; S.openTab[g.key] = a; body.replaceChildren();
      if (a === 'alt') body.append(altForm()); else if (a === 'new') body.append(newForm());
      else { setDecision({ action: a }); body.append(h('p', { class: 'small muted' }, a === 'foreign' ? 'Позиция будет добавлена в Каталог с отметкой «Чужая» = да и больше не будет запрашиваться. В Исходник не попадёт.' : 'В этот раз позиция не будет загружена. В следующем месяце программа спросит снова.')); }
      paint();
    }
    function altForm() {
      const inp = h('input', { type: 'text', list: 'dlCatalog', placeholder: 'Начните вводить ISBN или название', value: g.decision?.action === 'alt' ? `${g.decision.item['ISBN']} — ${g.decision.item['Название']}` : '' });
      const msg = h('div', { class: 'small' });
      const apply = () => {
        const k = C.normId(String(inp.value).split('—')[0]);
        const it = S.M.catalog.items.find(i => i.key === k && !i.foreign);
        if (!it) { msg.className = 'small warn'; msg.textContent = 'Позиция с таким ISBN не найдена в Каталоге'; g.decision = null; paint(); onChange(); return; }
        msg.className = 'small ok-t'; msg.textContent = `${/^\d{8,14}$/.test(g.id || '') ? 'ISBN' : 'Код'} ${g.id || '(нет)'}${[...new Set(g.lines.map(l => l.sellerArt).filter(a => a && a !== g.id))].map(a => ' и артикул ' + a).join('')} будет записан в «Доп. ISBN» позиции «${it['Название']}», продажи пойдут под ISBN ${it['ISBN']}.`;
        setDecision({ action: 'alt', item: it });
      };
      inp.addEventListener('change', apply);
      return h('div', {}, h('label', { class: 'full' }, h('span', { class: 'small muted' }, 'Позиция Каталога'), inp), msg);
    }
    function newForm() {
      const pre = g.decision?.action === 'new' ? g.decision.fields : {
        'BOOK_ID': g.book || '', 'ISBN': g.id || '', 'Франшиза': best ? best['Франшиза'] : '', 'Рейтинг Франшизы': best ? best['Рейтинг Франшизы'] : '',
        'Рейтинг Книги': best ? best['Рейтинг Книги'] : '', 'Сопоставимая база': 'нет', 'Первый том': /\b(т\.?\s*1|том\s*1)\b/i.test(g.name || '') ? 'да' : 'нет',
        'Новинка': String(S.match ? S.match.period.year : period().year), 'Название': cleanName(g.name), 'Себ-ть': '', 'Комплект': /комплект|1-\d+\s*том/i.test(g.name || '') ? 'Да' : 'нет',
      };
      const f = {}; const grid = h('div', { class: 'form-grid' });
      const sel = (name, opts) => { const s = h('select', {}, opts.map(o => h('option', { value: o, selected: String(pre[name]) === o }, o))); if (pre[name] && !opts.includes(String(pre[name]))) s.append(h('option', { value: pre[name], selected: true }, pre[name])); return s; };
      f['BOOK_ID'] = h('input', { type: 'text', value: pre['BOOK_ID'] });
      f['ISBN'] = h('input', { type: 'text', value: pre['ISBN'] });
      f['Название'] = h('input', { type: 'text', value: pre['Название'] });
      f['Франшиза'] = h('input', { type: 'text', list: 'dlFranchise', value: pre['Франшиза'] || '' });
      const ratings = Array.from(new Set(['А', 'В', 'С', ...distinct('Рейтинг Франшизы'), ...distinct('Рейтинг Книги')]));
      f['Рейтинг Франшизы'] = sel('Рейтинг Франшизы', ratings);
      f['Рейтинг Книги'] = sel('Рейтинг Книги', ratings);
      f['Сопоставимая база'] = sel('Сопоставимая база', ['да', 'нет']);
      f['Первый том'] = sel('Первый том', ['да', 'нет']);
      f['Новинка'] = h('input', { type: 'text', value: pre['Новинка'], placeholder: 'нет или год, напр. 2026' });
      f['Себ-ть'] = h('input', { type: 'text', inputmode: 'decimal', value: pre['Себ-ть'], placeholder: 'например 214' });
      f['Комплект'] = sel('Комплект', ['нет', 'Да']);
      f['Франшиза'].addEventListener('change', () => { const r = franchiseRating(f['Франшиза'].value); if (r) f['Рейтинг Франшизы'].value = r; });
      const order = ['Название', 'Франшиза', 'ISBN', 'BOOK_ID', 'Рейтинг Франшизы', 'Рейтинг Книги', 'Сопоставимая база', 'Первый том', 'Новинка', 'Себ-ть', 'Комплект'];
      for (const k of order) grid.append(h('label', { class: k === 'Название' || k === 'Франшиза' ? 'wide' : '' }, h('span', { class: 'small muted' }, k), f[k]));
      const msg = h('div', { class: 'small' });
      const apply = () => {
        const v = {}; for (const k of order) v[k] = String(f[k].value || '').trim();
        const errs = [];
        if (!v['Название']) errs.push('название'); if (!v['Франшиза']) errs.push('франшиза'); if (!v['ISBN']) errs.push('ISBN');
        if (v['Себ-ть'] && isNaN(Number(v['Себ-ть'].replace(',', '.')))) errs.push('себ-ть должна быть числом');
        const dup = S.M.catalog.items.find(i => i.key === C.normId(v['ISBN']));
        if (dup) errs.push('такой ISBN уже есть в Каталоге');
        if (errs.length) { msg.className = 'small warn'; msg.textContent = 'Проверьте: ' + errs.join(', '); g.decision = null; paint(); onChange(); return; }
        msg.className = 'small ok-t'; msg.textContent = v['Себ-ть'] ? 'Позиция будет добавлена в Каталог.' : 'Позиция будет добавлена в Каталог. Себ-ть пустая — «Продажи в себ-ти» будут 0, пока вы её не заполните.';
        setDecision({ action: 'new', fields: v });
      };
      return h('div', {}, grid, h('div', { class: 'row-btns' }, h('button', { class: 'btn primary small', type: 'button', onclick: apply }, 'Сохранить позицию'), msg));
    }
    card.append(...[
      h('div', { class: 'unk-h' },
        h('div', {},
          h('div', { class: 'unk-name' }, g.name || '(без названия)'),
          h('div', { class: 'small muted' }, `${/^\d{8,14}$/.test(g.id || '') || !g.id ? 'ISBN ' + (g.id || '—') : 'артикул ' + g.id}${g.book ? ' · BOOK_ID ' + g.book : ''}${g.lines[0] && g.lines[0].sellerArt ? ' · артикул ' + g.lines[0].sellerArt : ''} · ${Array.from(g.sellers).join(', ')}${g.lines.some(l => l.rubMissing) ? ' · в отчёте нет суммы — руб = шт × Себ-ть' : ''}${g.note ? ' · ' + g.note : ''}`)),
        h('div', { class: 'unk-num' }, h('b', {}, fmt(g.qty) + ' шт'), h('span', { class: 'small muted' }, rub(g.rub) + ' руб')),
        status),
      sug.length ? h('div', { class: 'sug' }, h('span', { class: 'small muted' }, 'Похожие в Каталоге:'),
        sug.map(s => h('button', { type: 'button', class: 'chip btnchip', title: 'Это та же книга — записать как доп. ISBN', onclick: () => { openTab('alt'); const inp = body.querySelector('input'); inp.value = `${s.it['ISBN']} — ${s.it['Название']}`; inp.dispatchEvent(new Event('change')); } }, `${s.it['Название']} · ${s.it['ISBN']}`))) : null,
      seg, body].filter(Boolean));
    paint();
    if (g.decision) openTab(g.decision.action);
    return card;
  }
  $('#bulkSkip').addEventListener('click', () => { for (const g of S.unknown) if (!g.decision) g.decision = { action: 'skip' }; renderUnknown(); updateWriteState(); });
  $('#bulkForeign').addEventListener('click', () => { for (const g of S.unknown) if (!g.decision) g.decision = { action: 'foreign' }; renderUnknown(); updateWriteState(); });

  // ---------- Шаг 4б: комплекты без состава ----------
  S.kitDec = new Map(); S.kitsNeed = [];
  function computeKits(force) {
    const M = S.M; if (!S.match || !M || !M.kitSheet) { S.kitsNeed = []; $('#step4k').classList.add('hidden'); return; }
    const acc = new Map();
    const add = (it, qty, rubV, seller) => {
      if (!it || !it.key) return;
      let k = acc.get(it.key); if (!k) { k = { key: it.key, it, qty: 0, rub: 0, sellers: new Set() }; acc.set(it.key, k); }
      k.qty += qty; k.rub += rubV; if (seller) k.sellers.add(seller);
    };
    for (const r of S.match.res) for (const [it, a] of C.aggregateByItem(r.m.found)) if (a.qty > 0 && C.needsKit(M, it)) add(it, a.qty, a.rub, r.p.company);
    for (const g of S.unknown) {
      const d = g.decision; if (!d) continue;
      if (d.action === 'alt' && C.needsKit(M, d.item)) add(d.item, g.qty, g.rub, [...g.sellers].join(', '));
      if (d.action === 'new' && /^да$/i.test(String(d.fields['Комплект'] || ''))) {
        const key = C.normId(d.fields['ISBN']);
        if (key && !M.kits.has(key) && !M.kits.notKits.has(key)) add({ key, alt: [], isNew: true, ...d.fields, 'Себ-ть': C.toNum(d.fields['Себ-ть']) || null }, g.qty, g.rub, [...g.sellers].join(', '));
      }
    }
    const list = Array.from(acc.values()).sort((a, b) => b.qty - a.qty);
    const sig = list.map(k => k.key).join('|');
    S.kitsNeed = list;
    if (!force && sig === S.kitSig) return; S.kitSig = sig;
    const box = $('#kitList'); box.replaceChildren();
    if (!list.length) { $('#step4k').classList.add('hidden'); return; }
    $('#step4k').classList.remove('hidden');
    for (const k of list) box.append(kitCard(k, S.kitDec, updateWriteState));
  }
  function kitCard(k, store, onChange) {
    const M = S.M; const idx = C.buildIndex(M.catalog);
    const card = h('div', { class: 'unk' }); const status = h('span', { class: 'badge' }); const body = h('div', { class: 'unk-body' });
    const dec = () => store.get(k.key) || null;
    const setDec = (d) => { if (d) store.set(k.key, d); else store.delete(k.key); paint(); onChange(); };
    let tab = dec() ? dec().action : 'kit';
    function paint() {
      const d = dec();
      status.className = 'badge ' + (d ? 'done' : 'todo');
      status.textContent = !d ? 'нужно решение' : d.action === 'kit' ? `состав: ${d.comps.length} кн.` : d.action === 'notkit' ? 'не комплект' : 'пропустить';
      card.classList.toggle('decided', !!d);
      for (const b of card.querySelectorAll('.seg button')) b.classList.toggle('on', b.dataset.a === (d ? d.action : tab));
    }
    const seg = h('div', { class: 'seg' }, [['kit', 'Указать состав'], ['notkit', 'Это не комплект'], ['skip', 'Пропустить']].map(([a, t]) =>
      h('button', { type: 'button', 'data-a': a, onclick: () => openTab(a) }, t)));
    function openTab(a) {
      tab = a; body.replaceChildren();
      if (a === 'kit') { if (dec() && dec().action !== 'kit') setDec(null); body.append(kitForm()); }
      else {
        setDec({ action: a });
        body.append(h('p', { class: 'small muted' }, a === 'notkit'
          ? 'Позиция будет записана во вкладку «Состав комплектов» с отметкой «Не комплект» и больше не будет запрашиваться. В Исходнике её продажи пойдут одной строкой («Вид учёта» = «Оба»).'
          : 'В этот раз продажи пойдут одной строкой («Вид учёта» = «Оба»), без раскладки на книги. В следующий раз программа спросит снова.'));
      }
      paint();
    }
    function kitForm() {
      const d = dec();
      let rows = d && d.action === 'kit' ? d.comps.map(c => ({ it: c.it, qty: c.qty, vol: c.vol })) : null; let notes = [];
      if (!rows && k.comps) {
        rows = k.comps.map((c, i) => ({ it: c.it, qty: c.qty, vol: i + 1, raw: c.it ? '' : c.isbn }));
        const miss = k.comps.filter(c => !c.it).length; if (miss) notes.push(`книг нет в Каталоге: ${miss}`);
        const sg = C.suggestKit(M, k.it); if (sg.expected && sg.expected !== k.comps.length) notes.push(`по названию в комплекте ${sg.expected} кн., в составе ${k.comps.length}`);
        if (!k.comps.length) { rows = sg.comps.map(c => ({ it: c.it, qty: c.qty, vol: c.vol })); notes.push(...sg.notes); }
      }
      if (!rows) { const sg = C.suggestKit(M, k.it); rows = sg.comps.map(c => ({ it: c.it, qty: c.qty, vol: c.vol })); notes = sg.notes; }
      if (!rows.length) rows.push({ it: null, qty: 1 });
      const tbody = h('tbody'); const sumBox = h('div', { class: 'small muted' }); const msg = h('div', { class: 'small' });
      const label = (it) => it ? `${it['ISBN']} — ${it['Название'] || ''}` : '';
      const find = (v) => { const kk = C.normId(String(v || '').split('—')[0]); const it = kk && idx.byKey.get(kk); return it && !it.foreign ? it : null; };
      const recalc = () => {
        const cost = rows.reduce((u, r) => u + (r.it ? (C.toNum(r.it['Себ-ть']) || 0) * (C.toNum(r.qty) || 1) : 0), 0);
        sumBox.textContent = `Книг: ${rows.filter(r => r.it).length}, себ-ть книг: ${rub(cost)}${k.it['Себ-ть'] ? `, себ-ть комплекта в Каталоге: ${rub(C.toNum(k.it['Себ-ть']))}` : ''}. Рубли продаж комплекта делятся между книгами пропорционально себ-ти.`;
      };
      const draw = () => {
        tbody.replaceChildren(...rows.map((r, i) => {
          const inp = h('input', { type: 'text', list: 'dlCatalog', placeholder: 'ISBN или название книги', value: label(r.it) || r.raw || '' });
          if (!r.it && r.raw) inp.classList.add('bad');
          const cost = h('span', { class: 'cost' }, r.it && r.it['Себ-ть'] != null ? rub(C.toNum(r.it['Себ-ть'])) + ' руб' : '');
          inp.addEventListener('change', () => { r.it = find(inp.value); inp.classList.toggle('bad', !r.it && !!inp.value); cost.textContent = r.it && r.it['Себ-ть'] != null ? rub(C.toNum(r.it['Себ-ть'])) + ' руб' : ''; if (dec()) setDec(null); recalc(); });
          const q = h('input', { type: 'text', inputmode: 'numeric', value: String(r.qty || 1), title: 'Сколько экземпляров этой книги в одном комплекте' });
          q.addEventListener('change', () => { r.qty = Math.max(1, Math.round(C.toNum(q.value) || 1)); q.value = r.qty; if (dec()) setDec(null); recalc(); });
          return h('tr', {}, h('td', { class: 'vol' }, r.vol ? 'т.' + r.vol : String(i + 1)), h('td', { class: 'b' }, inp), h('td', { class: 'q' }, q), h('td', {}, cost),
            h('td', { class: 'x' }, h('button', { type: 'button', class: 'btn ghost small', title: 'Убрать книгу', onclick: () => { rows.splice(i, 1); if (dec()) setDec(null); draw(); } }, '×')));
        }));
        recalc();
      };
      const save = () => {
        const bad = rows.filter(r => !r.it).length; const good = rows.filter(r => r.it);
        if (!good.length || bad) { msg.className = 'small warn'; msg.textContent = !good.length ? 'Добавьте хотя бы одну книгу из Каталога.' : `Не найдено в Каталоге: ${bad} строк. Выберите книгу из списка или уберите строку.`; setDec(null); return; }
        msg.className = 'small ok-t'; msg.textContent = `Состав из ${good.length} книг будет записан во вкладку «Состав комплектов».`;
        setDec({ action: 'kit', comps: good.map(r => ({ it: r.it, qty: r.qty || 1, vol: r.vol || C.toNum(String(r.it['Название']).match(/(?:т\.|том|кн\.)\s*(\d+)/i)?.[1]) || null })) });
      };
      draw();
      return h('div', {},
        notes.length ? h('div', { class: 'small warn kit-notes' }, 'Подсказка: ' + notes.join('; ') + '.') : (dec() ? null : h('div', { class: 'small muted kit-notes' }, k.comps ? 'Текущий состав из вкладки «Состав комплектов» — проверьте и сохраните.' : 'Состав подобран по названию — проверьте.')),
        h('table', { class: 'kit-tbl' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', { class: 'small muted' }, 'Книга из Каталога'), h('th', { class: 'small muted' }, 'Кол-во'), h('th', { class: 'small muted' }, 'Себ-ть'), h('th', {}, ''))), tbody),
        sumBox,
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn ghost small', type: 'button', onclick: () => { rows.push({ it: null, qty: 1 }); if (dec()) setDec(null); draw(); } }, '+ Добавить книгу'),
          h('button', { class: 'btn primary small', type: 'button', onclick: save }, 'Сохранить состав'), msg));
    }
    card.append(
      h('div', { class: 'unk-h' },
        h('div', {}, h('div', { class: 'unk-name' }, k.it['Название'] || '(без названия)'),
          h('div', { class: 'small muted' }, `ISBN ${k.it['ISBN'] || '—'}${k.it.isNew ? ' · новая позиция Каталога' : ''}${k.sellers && k.sellers.size ? ' · ' + Array.from(k.sellers).filter(Boolean).join(', ') : ''}${k.note ? ' · ' + k.note : ''}`)),
        k.qty != null ? h('div', { class: 'unk-num' }, h('b', {}, fmt(k.qty) + ' шт'), h('span', { class: 'small muted' }, rub(k.rub) + ' руб')) : h('div'),
        status),
      seg, body);
    openTab(tab); paint();
    return card;
  }
  $('#bulkKitSkip').addEventListener('click', () => { for (const k of S.kitsNeed) if (!S.kitDec.get(k.key)) S.kitDec.set(k.key, { action: 'skip' }); computeKits(true); updateWriteState(); });

  // ---------- Шаг 5: запись ----------
  function updateWriteState() {
    if (!S.match) return;
    const pending = S.unknown.filter(g => !g.decision).length;
    if (!S.inKitUpdate) { S.inKitUpdate = true; try { computeKits(false); } finally { S.inKitUpdate = false; } }
    const kitPending = (S.kitsNeed || []).filter(k => !S.kitDec.get(k.key)).length;
    const conflicts = S.match.res.filter(r => r.existing);
    const rw = $('#replaceWrap');
    if (conflicts.length) {
      rw.classList.remove('hidden');
      $('#replaceText').textContent = `За ${C.MONTHS[S.match.period.month]} ${S.match.period.year} уже загружены данные: ${conflicts.map(r => `${r.p.company} (${fmt(r.existing.count)} строк)`).join(', ')}. Удалить их и загрузить заново.`;
    } else rw.classList.add('hidden');
    const blocked = pending > 0 || kitPending > 0 || (conflicts.length && !$('#chkReplace').checked);
    const sum = [];
    for (const r of S.match.res) { let n = 0; for (const a of C.aggregateByItem(r.m.found).values()) if (a.qty > 0) n++; sum.push(`${r.p.company}: ${fmt(n)} позиций`); }
    const cnt = (a) => S.unknown.filter(g => g.decision && g.decision.action === a).length;
    $('#writeSummary').innerHTML = '';
    $('#writeSummary').append(...[
      h('div', {}, 'К загрузке: ' + sum.join(' · ')),
      S.unknown.length ? h('div', {}, `Нет в Каталоге: ${S.unknown.length} — доп. ISBN ${cnt('alt')}, новые ${cnt('new')}, чужие ${cnt('foreign')}, пропустить ${cnt('skip')}` + (pending ? `, без решения ${pending}` : '')) : null,
      pending ? h('div', { class: 'warn' }, `Примите решение по ${pending} позициям на шаге 4.`) : null,
      (S.kitsNeed || []).length ? h('div', {}, `Комплекты без состава: ${S.kitsNeed.length}` + (kitPending ? `, без решения ${kitPending}` : '')) : null,
      kitPending ? h('div', { class: 'warn' }, `Примите решение по ${kitPending} комплектам на шаге 4б.`) : null,
      conflicts.length && !$('#chkReplace').checked ? h('div', { class: 'warn' }, 'Подтвердите замену уже загруженных данных.') : null].filter(Boolean));
    $('#btnWrite').disabled = !!blocked;
  }
  $('#chkReplace').addEventListener('change', updateWriteState);

  function setProgress(p, t) { const x = S.prog || ''; $('#' + x + 'progress').classList.remove('hidden'); $('#' + x + 'bar').style.width = Math.round(p * 100) + '%'; $('#' + x + 'progressText').textContent = t; }

  $('#btnWrite').addEventListener('click', async () => {
    const btn = $('#btnWrite'); btn.disabled = true;
    try {
      const M = S.M; const pr = S.match.period;
      setProgress(0.05, 'Готовлю изменения Каталога…'); await tick();
      const foundAll = S.match.res.flatMap(r => r.m.found);
      const auto = C.autoCatalogOps(M, foundAll, S.match.pairs);
      const addAlt = auto.addAlt.slice(); const newItems = []; const extraLines = {}; const log = { alt: [], newI: [], foreign: [], skip: [], book: auto.setBook, autoAlt: auto.addAlt };
      for (const g of S.unknown) {
        const d = g.decision;
        if (d.action === 'alt') { if (g.id) addAlt.push({ item: d.item, key: g.id });
          const arts = new Set(g.lines.map(l => l.sellerArt).filter(a => a && a !== g.id)); for (const a of arts) addAlt.push({ item: d.item, key: a });
          if (g.book && (d.item['BOOK_ID'] == null || d.item['BOOK_ID'] === '') && !auto.setBook.some(b => b.item === d.item)) auto.setBook.push({ item: d.item, value: g.book, from: 'отчёт' }); log.alt.push({ g, item: d.item }); for (const l of g.lines) (extraLines[l.company] = extraLines[l.company] || []).push({ ...l, item: d.item }); }
        else if (d.action === 'new') { const n = { fields: d.fields, g }; newItems.push(n); log.newI.push(n); }
        else if (d.action === 'foreign') { const n = { fields: { 'ISBN': g.id || g.book, 'BOOK_ID': g.book || '', 'Название': cleanName(g.name) }, foreign: true, g }; newItems.push(n); log.foreign.push(g); }
        else log.skip.push(g);
      }
      C.applyCatalog(M, { setBook: auto.setBook, addAlt, newItems });
      for (const n of newItems) if (!n.foreign) for (const l of n.g.lines) (extraLines[l.company] = extraLines[l.company] || []).push({ ...l, item: n.item });
      const kitOps = { kits: [], notKits: [] }; log.kits = []; log.notKits = []; log.kitSkip = [];
      for (const k of S.kitsNeed || []) {
        const d = S.kitDec.get(k.key); if (!d) continue;
        if (d.action === 'kit') { kitOps.kits.push({ kitIsbn: k.it['ISBN'], kitName: k.it['Название'], comps: d.comps.map(c => ({ isbn: c.it['ISBN'], name: c.it['Название'], cost: c.it['Себ-ть'], qty: c.qty, vol: c.vol })) }); log.kits.push({ k, d }); }
        else if (d.action === 'notkit') { kitOps.notKits.push({ kitIsbn: k.it['ISBN'], kitName: k.it['Название'] }); log.notKits.push(k); }
        else { log.kitSkip.push(k); S.fixSkip.add('k:' + k.key); }
      }
      if (kitOps.kits.length || kitOps.notKits.length) C.applyKits(M, kitOps);
      setProgress(0.25, 'Записываю строки в Исходник…'); await tick();
      const batches = S.match.res.map(r => ({ company: r.p.company, lines: r.m.found.concat(extraLines[r.p.company] || []) }));
      const res = C.writeSource(M, { year: pr.year, month: pr.month, replace: $('#chkReplace').checked, batches });
      setProgress(0.45, 'Упаковываю файл (это может занять до минуты)…'); await tick();
      const files = C.finalize(M);
      const zipped = await zipAsync(files);
      setProgress(0.95, 'Сохраняю…'); await tick();
      const blob = new Blob([zipped], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const { savedInPlace, ydSaved, ydBak } = await saveMaster(blob);
      S.resultBlob = blob;
      S.log = { pr, res, batches, log };
      setProgress(1, 'Готово');
      const box = $('#writeResult');
      box.replaceChildren(h('div', { class: 'info ok' },
        h('b', {}, `Записано ${fmt(res.added)} строк в Исходник (строки ${fmt(res.firstRow)}–${fmt(res.lastRow)}) · ${fmt(res.totQ)} шт · ${rub(res.totR)} руб.`),
        savedInPlace ? h('div', { class: 'dl-row' }, downloadBtn('Скачать итоговый файл на компьютер')) : null,
        res.removed ? h('div', {}, `Удалено старых строк за период: ${fmt(res.removed)}.`) : null,
        res.nonPos ? h('div', {}, `Не загружено позиций, где возвратов не меньше продаж: ${fmt(res.nonPos)}.`) : null,
        log.kits.length || log.notKits.length ? h('div', {}, `«Состав комплектов»: добавлено комплектов ${fmt(log.kits.length)}, отмечено «Не комплект» ${fmt(log.notKits.length)}.`) : null,
        res.kitCount ? h('div', {}, `Комплекты: ${fmt(res.kitCount)} шт. разложены на ${fmt(res.kitRows)} строк «По книгам» (в сводной выбирайте «Вид учёта»: «Комплектом» + «Оба» или «По книгам» + «Оба»).`) : null,
        res.kitMissing && res.kitMissing.length ? h('div', { class: 'warn' }, `В «Составе комплектов» есть книги, которых нет в Каталоге (не разложены): ${res.kitMissing.join(', ')}.`) : null,
        h('div', {}, `Каталог: BOOK_ID заполнено ${auto.setBook.length}, доп. ISBN добавлено ${addAlt.length}, новых позиций ${log.newI.length}, чужих ${log.foreign.length}. Пропущено: ${log.skip.length}.`),
        ydSaved ? h('div', { class: 'gd-next' }, h('b', {}, `Файл «${YD.file || AUTH.fileName}» обновлён на Яндекс Диске (папка «${YD.folder}»).`),
          h('div', { class: 'small muted' }, `Прежняя версия сохранена в «${YD.folder} → Архив» под именем «${ydBak}». Хранятся последние ${YD_BACKUPS} копий.`)) : null,
        S.drive ? h('div', { class: 'gd-next' },
          h('b', {}, 'Обновлённый файл скачан на компьютер. Чтобы он появился по ссылке, загрузите его на Диск новой версией:'),
          h('ol', {},
            h('li', {}, 'Откройте Google Диск (кнопка ниже) и найдите файл (в «Моём диске» или «Доступные мне»).'),
            h('li', {}, 'Правый щелчок по файлу → «Информация о файле» → «Управление версиями» → «Загрузить новую версию».'),
            h('li', {}, `Выберите скачанный файл «${S.masterName}» из папки «Загрузки». Ссылка на файл не изменится, прежняя версия останется в истории.`)),
          h('a', { class: 'btn primary small', href: 'https://drive.google.com/drive/search?q=' + encodeURIComponent(S.masterName.replace(/\.xlsx$/i, '')), target: '_blank', rel: 'noopener' }, 'Открыть Google Диск'),
          h('div', { class: 'small muted' }, 'Загрузить новую версию может только тот, у кого есть права редактора на файл.')) : null,
        h('div', { class: 'small muted' }, (S.drive || ydSaved ? '' : savedInPlace ? `Изменения сохранены прямо в файл «${S.masterName}». Если он лежит в папке Google Диска, синхронизация пройдёт автоматически; прежняя версия остаётся в истории версий Диска.` : 'Скачанный файл замените вместо старого (или загрузите на Google Диск: ПКМ по файлу → Управление версиями → Загрузить новую версию).') + ' При открытии Excel пересчитает формулы; сводную на вкладке «Компании» обновите: Данные → Обновить всё.')));
      $('#btnLog').disabled = false;
      // перечитать состояние из нового файла, чтобы можно было продолжить
      setProgress(1, 'Готово. Перечитываю обновлённый файл…'); await tick();
      S.M = C.openMaster(files); S.fileBlob = S.resultBlob; S.fileEdited = true;
      S.sellerFiles = {}; renderSellers(); afterMasterLoadedKeepResult();
      setProgress(1, 'Готово');
    } catch (e) {
      console.error(e); $('#writeResult').replaceChildren(h('div', { class: 'info err' }, 'Ошибка при записи: ' + (e.message || e) + (S.yd ? '. Файл на Яндекс Диске не изменён.' : '. Исходный файл не изменён — загрузите его заново.')));
      btn.disabled = false;
    }
  });
  // Сохранить основной файл: на Яндекс Диск (с копией прежней версии), в открытый файл или скачать
  async function saveMaster(blob) {
    let savedInPlace = false, ydSaved = false, ydBak = '';
    if (S.yd) {
      setProgress(0.96, 'Проверяю, не изменился ли файл на Яндекс Диске…'); await tick();
      const now = await ydMeta();
      if (!now) throw new Error('файл пропал из папки на Яндекс Диске');
      if ((now.md5 && S.yd.meta.md5 && now.md5 !== S.yd.meta.md5) || (now.modified !== S.yd.meta.modified && !(now.md5 && now.md5 === S.yd.meta.md5))) throw new Error('пока вы работали, файл на Яндекс Диске изменил кто-то другой. Нажмите «Загрузить заново» и повторите загрузку отчётов');
      setProgress(0.97, 'Сохраняю копию прежней версии…'); await tick();
      ydBak = await ydBackup();
      setProgress(0.98, `Записываю файл на Яндекс Диск (${fmt(blob.size / 1048576, 1)} МБ)…`); await tick();
      await ydUpload(blob);
      S.yd.meta = (await ydMeta()) || S.yd.meta; ydSaved = true; savedInPlace = true;
    }
    if (!S.yd && S.handle && $('#chkInPlace') && $('#chkInPlace').checked) {
      try {
        let perm = await S.handle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') perm = await S.handle.requestPermission({ mode: 'readwrite' });
        if (perm === 'granted') { const w = await S.handle.createWritable(); await w.write(blob); await w.close(); savedInPlace = true; }
      } catch (er) { console.error(er); }
    }
    if (!savedInPlace) download(blob, S.masterName || 'Продажи с полок.xlsx');
    return { savedInPlace, ydSaved, ydBak };
  }
  function afterMasterLoadedKeepResult() {
    // переносим сами элементы (а не копию), чтобы кнопки в результате продолжали работать
    const kids = Array.from($('#writeResult').childNodes); const logEnabled = !$('#btnLog').disabled;
    afterMasterLoaded(); $('#writeResult').replaceChildren(...kids); $('#btnLog').disabled = !logEnabled;
    $('#step5').classList.remove('disabled');
  }

  function updWriteLabel() { $('#btnWrite').textContent = S.yd ? 'Записать на Яндекс Диск' : (S.handle && $('#chkInPlace').checked) ? 'Записать в файл' : 'Записать и скачать файл'; }
  $('#chkInPlace').addEventListener('change', updWriteLabel);
  function masterFileName() {
    const n = (S.yd && (S.yd.meta && S.yd.meta.name)) || S.masterName || AUTH.fileName || 'Продажи с полок.xlsx';
    return /\.xlsx$/i.test(n) ? n : n + '.xlsx';
  }
  function downloadBtn(label) {
    return h('button', { class: 'btn ghost small', type: 'button', onclick: () => {
      if (!S.fileBlob) return; download(S.fileBlob, masterFileName());
    } }, label);
  }
  function download(blob, name) {
    const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  }

  $('#btnLog').addEventListener('click', () => {
    const L = S.log; if (!L) return; const wb = XLSX.utils.book_new();
    const per = `${C.MONTHS[L.pr.month]} ${L.pr.year}`;
    const sum = [['Период', per], ['Строк добавлено', L.res.added], ['Строк удалено (замена)', L.res.removed], ['Продажи, шт', L.res.totQ], ['Продажи, руб', L.res.totR], ['Комплектов разложено на книги', L.res.kitCount || 0], ['Строк «По книгам»', L.res.kitRows || 0]];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), 'Итог');
    const rows = [['Компания', 'ISBN (Каталог)', 'Название', 'ISBN в отчёте', 'Продажи, шт', 'Продажи, руб']];
    for (const b of L.batches) for (const l of b.lines) rows.push([b.company, l.item['ISBN'], l.item['Название'], l.id, l.qty, l.rub]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Загружено');
    const nw = [['ISBN', 'BOOK_ID', 'Название', 'Франшиза', 'Себ-ть', 'шт', 'руб']].concat(L.log.newI.map(n => [n.fields['ISBN'], n.fields['BOOK_ID'], n.fields['Название'], n.fields['Франшиза'], n.fields['Себ-ть'], n.g.qty, n.g.rub]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(nw), 'Новые в Каталоге');
    const al = [['ISBN в отчёте', 'Название в отчёте', 'ISBN в Каталоге', 'Название в Каталоге', 'Основание']]
      .concat(L.log.autoAlt.map(a => [a.key, '', a.item['ISBN'], a.item['Название'], 'совпал BOOK_ID']))
      .concat(L.log.alt.map(a => [a.g.id, a.g.name, a.item['ISBN'], a.item['Название'], 'указано вручную']));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(al), 'Доп. ISBN');
    const bk = [['ISBN', 'Название', 'BOOK_ID', 'Источник']].concat(L.log.book.map(b => [b.item['ISBN'], b.item['Название'], b.value, b.from]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(bk), 'BOOK_ID');
    const fs = [['ISBN', 'Название', 'Продавцы', 'шт', 'руб']].concat(L.log.foreign.map(g => [g.id, g.name, Array.from(g.sellers).join(', '), g.qty, g.rub]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(fs), 'Чужие');
    const sk = [['ISBN', 'Название', 'Продавцы', 'шт', 'руб']].concat(L.log.skip.map(g => [g.id, g.name, Array.from(g.sellers).join(', '), g.qty, g.rub]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sk), 'Пропущено');
    XLSX.writeFile(wb, `Протокол загрузки ${per}.xlsx`);
  });

  // ---------- Настройки ----------
  const dlg = $('#dlgSettings');
  $('#btnSettings').addEventListener('click', () => { renderSettings(); dlg.showModal(); });
  function renderSettings() {
    const body = $('#settingsBody'); body.replaceChildren();
    for (const p of profiles) {
      const grid = h('div', { class: 'map-grid' });
      grid.append(h('label', {}, h('span', {}, 'Компания (в Исходник)'), h('input', { type: 'text', value: p.company, 'data-k': p.key, 'data-f': '_company' })));
      for (const k of Object.keys(FIELD_LABELS)) grid.append(h('label', {}, h('span', {}, FIELD_LABELS[k]), h('input', { type: 'text', value: p.fields[k] || '', 'data-k': p.key, 'data-f': k })));
      body.append(h('fieldset', {}, h('legend', {}, p.company), grid));
    }
  }
  $('#btnSaveSettings').addEventListener('click', () => {
    for (const inp of $('#settingsBody').querySelectorAll('input')) {
      const p = profiles.find(x => x.key === inp.dataset.k);
      if (inp.dataset.f === '_company') p.company = inp.value.trim() || p.company; else p.fields[inp.dataset.f] = inp.value.trim();
    }
    saveProfiles(); for (const p of profiles) if (S.sellerFiles[p.key]?.length) reparseSeller(p); renderSellers(); resetMatch();
  });
  $('#btnExport').addEventListener('click', () => download(new Blob([JSON.stringify(profiles.map(p => ({ key: p.key, company: p.company, fields: p.fields, formats: p.formats || [] })), null, 2)], { type: 'application/json' }), 'Настройки загрузчика.json'));
  $('#fileImport').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { memStore.setItem(LS, await f.text()); profiles = loadProfiles(); renderSettings(); renderSellers(); } catch (err) { alert('Не удалось прочитать файл настроек'); }
  });
  $('#btnReset').addEventListener('click', () => { if (confirm('Сбросить настройки столбцов всех продавцов?')) { memStore.removeItem(LS); profiles = loadProfiles(); renderSettings(); renderSellers(); } });

  renderSellers();
})();
