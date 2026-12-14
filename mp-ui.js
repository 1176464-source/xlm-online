// Вкладка «Поставки на МП»: дашборды расчёта поставок во встроенных окнах
(function () {
  const $ = (s) => document.querySelector(s);
  function fit(fr) {
    try {
      const d = fr.contentDocument; if (!d) return;
      const h = Math.max(d.documentElement.scrollHeight, d.body ? d.body.scrollHeight : 0);
      if (h) fr.style.height = (h + 4) + 'px';
    } catch (e) { /* другой источник — оставляем высоту по умолчанию */ }
  }
  function load(fr) {
    if (!fr || fr.src) return;
    fr.addEventListener('load', () => {
      fit(fr);
      try {
        const d = fr.contentDocument;
        new ResizeObserver(() => fit(fr)).observe(d.body);
        new MutationObserver(() => fit(fr)).observe(d.body, { childList: true, subtree: true, attributes: true });
      } catch (e) {}
    });
    fr.src = fr.dataset.src;
  }
  function sub(k) {
    document.querySelectorAll('.mp-sw button').forEach(b => b.classList.toggle('on', b.dataset.mp === k));
    const ow = $('#mpFrameOzonWb'), ym = $('#mpYm'), ymf = $('#mpFrameYm');
    ow.classList.toggle('hidden', k !== 'ozon-wb');
    if (ym) ym.classList.toggle('hidden', k !== 'ym');
    if (ymf) ymf.classList.toggle('hidden', k !== 'ym');
    if (k === 'ozon-wb') load(ow);
    if (k === 'ym' && ymf) load(ymf);
    const cur = k === 'ozon-wb' ? ow : ymf; if (cur && cur.src) fit(cur);
  }
  let cur = 'ozon-wb';
  document.querySelectorAll('.mp-sw button').forEach(b => b.addEventListener('click', () => { cur = b.dataset.mp; sub(cur); }));
  window.MPUI = { show: () => sub(cur) };
  if (location.hash === '#mp') {
    const go = () => { const b = document.querySelector('.tabs button[data-tab="mp"]'); if (b) b.click(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }
})();
