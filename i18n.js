'use strict';
// 多言語対応の共通処理（index.html / howto.html で共有）
(() => {
  const ORDER = ['ja', 'en', 'es', 'pt', 'de', 'fr', 'it', 'ko', 'zh-TW', 'id', 'ru', 'vi', 'tr', 'th', 'ar'];
  const KEY = 'unki-wo-ageru-lang';
  const L = window.UNKI_LANGS || {};
  const available = ORDER.filter((c) => L[c]);

  function match(code) {
    if (!code) return null;
    const c = code.toLowerCase();
    if (c.startsWith('zh')) return available.includes('zh-TW') ? 'zh-TW' : null;
    const base = c.split('-')[0];
    return available.find((a) => a.toLowerCase() === base) || null;
  }
  function detect() {
    const q = new URLSearchParams(location.search).get('lang');
    if (q && L[q]) return q;
    const saved = localStorage.getItem(KEY);
    if (saved && L[saved]) return saved;
    for (const n of navigator.languages || [navigator.language]) {
      const m = match(n);
      if (m) return m;
    }
    return 'en';
  }

  const I18N = {
    lang: detect(),
    available,
    get pack() { return L[this.lang] || L.en; },
    t(key, vars) {
      let s = (this.pack.ui && this.pack.ui[key]) ?? (L.en.ui[key] ?? key);
      if (vars) Object.keys(vars).forEach((k) => { s = s.split(`{${k}}`).join(vars[k]); });
      return s;
    },
    setLang(code) {
      if (!L[code]) return;
      this.lang = code;
      localStorage.setItem(KEY, code);
      this.apply();
      document.dispatchEvent(new CustomEvent('langchange'));
    },
    apply(root = document) {
      const p = this.pack;
      document.documentElement.lang = this.lang;
      document.documentElement.dir = p.dir || 'ltr';
      root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = this.t(el.dataset.i18n); });
      document.title = this.t('appTitle');
    },
    // 言語セレクトを用意する
    bindSelect(select) {
      select.innerHTML = '';
      available.forEach((c) => {
        const o = document.createElement('option');
        o.value = c; o.textContent = L[c].name;
        select.appendChild(o);
      });
      select.value = this.lang;
      select.addEventListener('change', () => this.setLang(select.value));
    },
  };
  window.I18N = I18N;
})();
