// Printer/label options shared by every label type. Saved per browser in localStorage.
(function (root) {
  const KEY = 'simple.print.options';
  const DEFAULTS = Object.freeze({
    printerIp: '10.164.0.100',
    printerPort: '9100',
    printWidth: '1200',
    labelLength: '600',
  });

  function load() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) {}
    const out = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS)) {
      if (saved[k] != null && String(saved[k]).trim() !== '') out[k] = String(saved[k]).trim();
    }
    return out;
  }

  // Returns true if the browser accepted the write.
  function save(values) {
    const out = {};
    for (const k of Object.keys(DEFAULTS)) out[k] = String(values[k] ?? '').trim();
    try { localStorage.setItem(KEY, JSON.stringify(out)); return true; } catch (_) { return false; }
  }

  function reset() {
    try { localStorage.removeItem(KEY); } catch (_) {}
    return { ...DEFAULTS };
  }

  root.PrintOptions = { DEFAULTS, load, save, reset };
})(this);
