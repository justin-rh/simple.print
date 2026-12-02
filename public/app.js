const { templates } = window.LabelTemplates;

// ── Elements ──────────────────────────────────────────────────
const form = document.getElementById('print-form');
const labelNameEl = document.getElementById('labelName');
const deviceIpEl = document.getElementById('deviceIp');
const previewLabelName = document.getElementById('preview-label-name');
const previewBarcodeText = document.getElementById('preview-barcode-text');
const previewDeviceIp = document.getElementById('preview-device-ip');
const zplOutput = document.getElementById('zpl-output');
const barcodeCanvas = document.getElementById('barcode-canvas');

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC_MAP[c]);

// ── Label type (dropdown, one option per template) ─────────────
let activeTab = 'device';
const tpl = () => templates[activeTab];
const typeSelect = document.getElementById('labelType');

typeSelect.innerHTML = Object.values(templates)
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('');

function setTab(id) {
  if (!templates[id]) return;
  activeTab = id;
  typeSelect.value = id;
  document.querySelectorAll('[data-template]').forEach(el => {
    const on = el.dataset.template === id;
    el.hidden = !on;
    if (el.tagName === 'FIELDSET') el.disabled = !on;
  });
  resetCsv();
  document.getElementById('csv-card').hidden = !tpl().csv; // fixed-text labels have no batch
  renderCsvDesc();
  updatePreview();
}

typeSelect.addEventListener('change', () => setTab(typeSelect.value));

// ── Device label: mode toggle ──────────────────────────────────
let labelMode = 'full';

document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    labelMode = btn.dataset.mode;
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b === btn));
    document.getElementById('labelName-hint').textContent =
      labelMode === 'barcode' ? '(barcode data)' : '(header text + barcode)';
    const isBarcodeMode = labelMode === 'barcode';
    document.getElementById('deviceIp-group').style.display = isBarcodeMode ? 'none' : '';
    deviceIpEl.required = !isBarcodeMode;
    updatePreview();
  });
});

// ── Options (saved on the Options page) ────────────────────────
// ?ip= in the URL overrides the saved printer for this visit only.
const options = window.PrintOptions.load();

function renderOptionsSummary() {
  document.getElementById('opt-printer').textContent = `${options.printerIp}:${options.printerPort}`;
  document.getElementById('opt-size').textContent = `${options.printWidth} × ${options.labelLength}`;
}

// ── Form values for the active tab ─────────────────────────────
// Reads every enabled named input (inactive tabs sit in disabled fieldsets).
function collect() {
  const v = { ...options, template: activeTab, mode: labelMode };
  form.querySelectorAll('input[name], textarea[name]').forEach(el => {
    if (el.matches(':disabled')) return;
    v[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  });
  return v;
}

// ── Minimal Code 128B barcode renderer ────────────────────────
const PATTERNS = [
  '11011001100','11001101100','11001100110','10010011000','10010001100',
  '10001001100','10011001000','10011000100','10001100100','11001001000',
  '11001000100','11000100100','10110011100','10011011100','10011001110',
  '10111001100','10011101100','10011100110','11001110010','11001011100',
  '11001001110','11011100100','11001110100','11101101110','11101001100',
  '11100101100','11100100110','11101100100','11100110100','11100110010',
  '11011011000','11011000110','11000110110','10100011000','10001011000',
  '10001000110','10110001000','10001101000','10001100010','11010001000',
  '11000101000','11000100010','10110111000','10110001110','10001101110',
  '10111011000','10111000110','10001110110','11101110110','11010001110',
  '11000101110','11011101000','11011100010','11011101110','11101011000',
  '11101000110','11100010110','11101101000','11101100010','11100011010',
  '11101111010','11001000010','11110001010','10100110000','10100001100',
  '10010110000','10010000110','10000101100','10000100110','10110010000',
  '10110000100','10011010000','10011000010','10000110100','10000110010',
  '11000010010','11001010000','11110111010','11000010100','10001111010',
  '10100111100','10010111100','10010011110','10111100100','10011110100',
  '10011110010','11110100100','11110010100','11110010010','11011011110',
  '11011110110','11110110110','10101111000','10100011110','10001011110',
  '10111101000','10111100010','11110101000','11110100010','10111011110',
  '10111101110','11101011110','11110101110','11010000100','11010010000',
  '11010011100','1100011101011',
];

function drawBarcode(canvas, text, barModule = 3, quiet = 10) {
  const BAR_MODULE = Math.max(1, Math.round(barModule));
  const HEIGHT = 80;
  const START = 104;
  const STOP = 106;

  const symbols = [START];
  let checksum = START;
  for (let i = 0; i < text.length; i++) {
    const v = text.charCodeAt(i) - 32;
    checksum += v * (i + 1);
    symbols.push(v);
  }
  symbols.push(checksum % 103, STOP);

  let totalModules = 0;
  for (const s of symbols) totalModules += (PATTERNS[s] || '11011001100').length;

  canvas.width = totalModules * BAR_MODULE + quiet * 2;
  canvas.height = HEIGHT;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, HEIGHT);

  let x = quiet;
  for (const s of symbols) {
    for (const bit of (PATTERNS[s] || '11011001100')) {
      if (bit === '1') ctx.fillRect(x, 0, BAR_MODULE, HEIGHT);
      x += BAR_MODULE;
    }
  }
}

// ── Preview ────────────────────────────────────────────────────
function updateDevicePreview(cfg) {
  const labelName = cfg.labelName || '';
  const { moduleWidth } = templates.device.layout(cfg);
  previewLabelName.style.display = labelMode === 'full' ? '' : 'none';
  previewLabelName.textContent = labelName || ' ';
  previewBarcodeText.style.display = cfg.showInterpLine ? '' : 'none';
  previewBarcodeText.textContent = labelName || ' ';
  previewDeviceIp.style.display = labelMode === 'full' ? '' : 'none';
  previewDeviceIp.textContent = cfg.deviceIp || ' ';
  if (labelName) { try { drawBarcode(barcodeCanvas, labelName, moduleWidth); } catch (_) {} }
}

// Draws one centered text line, scaled so its on-screen width matches the estimated printed
// width (l.width dots), so the preview never looks narrower than the label will print.
function renderTextLine(el, l, pw, ll) {
  const span = document.createElement('span');
  span.textContent = l.text || ' ';
  el.replaceChildren(span);
  el.style.top = `${(l.y / ll) * 100}%`;
  el.style.fontSize = `${(l.h / pw) * 100}cqw`;
  el.style.transform = 'none';
  const natural = span.getBoundingClientRect().width;
  const target = (l.width / pw) * el.clientWidth;
  el.style.transform = natural && target ? `scaleX(${target / natural})` : `scaleX(${l.w / l.h})`;
}

function updateRmaPreview(cfg) {
  const { pw, ll, lines } = templates.rma.layout(cfg);
  document.getElementById('rma-preview').style.aspectRatio = `${pw} / ${ll}`;
  lines.forEach((l, i) => {
    renderTextLine(document.getElementById(`rma-line-${i}`), l, pw, ll);
  });
  document.getElementById('rmaNumber-hint').textContent =
    `(prints as ${templates.rma.formatRma(cfg.rmaNumber) || 'RMA#000000'})`;
}

function updateLoginPreview(cfg) {
  const { pw, ll, user, pass, text } = templates.login.layout(cfg);
  document.getElementById('login-preview').style.aspectRatio = `${pw} / ${ll}`;
  const place = (el, x, y) => { el.style.left = `${(x / pw) * 100}%`; el.style.top = `${(y / ll) * 100}%`; };

  for (const [id, b] of [['login-user-bar', user], ['login-pass-bar', pass]]) {
    const canvas = document.getElementById(id);
    canvas.hidden = !b.text;
    if (!b.text) continue;
    try { drawBarcode(canvas, b.text, 1, 0); } catch (_) {}
    place(canvas, b.x, b.y);
    canvas.style.width = `${((b.modules * b.m) / pw) * 100}%`;
    canvas.style.height = `${(b.h / ll) * 100}%`;
  }

  const textEl = document.getElementById('login-user-text');
  textEl.textContent = user.text;
  place(textEl, text.x, text.y);
  textEl.style.fontSize = `${(text.h / pw) * 100}cqw`;
}

function updateItnPreview(cfg) {
  const { pw, ll, rows } = templates.itn.layout(cfg);
  document.getElementById('itn-preview').style.aspectRatio = `${pw} / ${ll}`;
  const pct = (v, of) => `${(v / of) * 100}%`;
  const centeredText = (el, text, t) => {
    el.textContent = text || ' ';
    el.style.top = pct(t.y, ll);
    el.style.fontSize = `${(t.h / pw) * 100}cqw`;
  };

  rows.forEach((r, i) => {
    centeredText(document.getElementById(`itn-cap-${i}`), r.caption.text, r.caption);
    centeredText(document.getElementById(`itn-val-${i}`), r.value, r.text);
    const canvas = document.getElementById(`itn-bar-${i}`);
    canvas.hidden = !r.value;
    if (!r.value) return;
    // Preview draws subset B; the printer packs digit runs (subset C) into the same width.
    try { drawBarcode(canvas, r.value, 1, 0); } catch (_) {}
    canvas.style.left = pct(r.bar.x, pw);
    canvas.style.top = pct(r.bar.y, ll);
    canvas.style.width = pct(r.bar.width, pw);
    canvas.style.height = pct(r.bar.h, ll);
  });
}

function updateHazmatPreview(cfg) {
  const { pw, ll, lines } = templates.hazmat.layout(cfg);
  document.getElementById('hazmat-preview').style.aspectRatio = `${pw} / ${ll}`;
  lines.forEach((l, i) => {
    renderTextLine(document.getElementById(`hazmat-line-${i}`), l, pw, ll);
  });
}

// Text-block labels (OMD Customs, Mexico Broker, ...): markup ids are `${id}-preview`,
// `${id}-reset`, and the textarea `${id}Text`.
function updateTextBlockPreview(t, cfg) {
  const { pw, ll, lines } = t.layout(cfg);
  const box = document.getElementById(`${t.id}-preview`);
  box.style.aspectRatio = `${pw} / ${ll}`;
  const els = lines.map(() => Object.assign(document.createElement('div'), { className: 'rma-line' }));
  box.replaceChildren(...els);
  lines.forEach((l, i) => renderTextLine(els[i], l, pw, ll));
}

for (const t of Object.values(templates).filter(t => t.kind === 'text-block')) {
  const textEl = document.getElementById(t.field);
  textEl.value = t.defaultText;
  document.getElementById(`${t.id}-reset`).addEventListener('click', () => {
    textEl.value = t.defaultText;
    updatePreview();
  });
}

// Secret fields (e.g. passwords) are masked in anything shown on screen.
function maskSecrets(cfg) {
  const out = { ...cfg };
  for (const f of tpl().secretFields || []) if (out[f]) out[f] = '*'.repeat(String(out[f]).length);
  return out;
}

function updatePreview() {
  const cfg = collect();
  if (activeTab === 'device') updateDevicePreview(cfg);
  if (activeTab === 'rma') updateRmaPreview(cfg);
  if (activeTab === 'login') updateLoginPreview(cfg);
  if (activeTab === 'itn') updateItnPreview(cfg);
  if (activeTab === 'hazmat') updateHazmatPreview(cfg);
  if (tpl().kind === 'text-block') updateTextBlockPreview(tpl(), cfg);
  zplOutput.textContent = tpl().build(maskSecrets(cfg));
}

document.getElementById('showPassword').addEventListener('change', (e) => {
  document.getElementById('password').type = e.target.checked ? 'text' : 'password';
});

form.addEventListener('input', updatePreview);
form.addEventListener('change', updatePreview);

// ── Toast ──────────────────────────────────────────────────────
let toastTimer;
function showToast(msg, type = '') {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.className = 'toast'; }, 3500);
}

// ── Single print ───────────────────────────────────────────────
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('print-btn');
  btn.disabled = true;
  btn.textContent = 'Sending…';

  const body = collect();

  try {
    const res = await fetch('/print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok) {
      const qty = parseInt(body.quantity) || 1;
      showToast(`${qty} label${qty !== 1 ? 's' : ''} sent to printer.`, 'success');
    } else {
      showToast(`Error: ${data.error}`, 'error');
    }
  } catch (err) {
    showToast(`Network error: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Print Label';
  }
});

// ── CSV parsing ────────────────────────────────────────────────
let csvRows = [];

function renderCsvDesc() {
  if (!tpl().csv) return;
  const { required, columns } = tpl().csv;
  const code = cols => cols.map(c => `<code>${c}</code>`).join(', ');
  document.getElementById('csv-desc').innerHTML =
    `Upload a CSV to print multiple ${esc(tpl().name)}s. Columns: ${code(required)}, ` +
    `and optionally ${code(columns.filter(c => !required.includes(c)))}. ` +
    `Optional columns fall back to your Options.`;
}

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) throw new Error('CSV must have a header row and at least one data row.');

  const headers = lines[0].split(',').map(h => h.trim());
  for (const col of tpl().csv.required) {
    if (!headers.includes(col)) throw new Error(`CSV is missing required column: "${col}"`);
  }

  return lines.slice(1).filter(l => l.trim()).map(line => {
    const vals = line.split(',').map(v => v.trim());
    const row = {};
    headers.forEach((h, idx) => { row[h] = vals[idx] ?? ''; });
    return row;
  });
}

function renderTable(rows) {
  const thead = document.getElementById('csv-thead');
  const tbody = document.getElementById('csv-tbody');
  const meta = document.getElementById('csv-meta');

  meta.innerHTML = `<strong>${rows.length}</strong> label${rows.length !== 1 ? 's' : ''} ready to print`;

  const cols = tpl().csv.columns.filter(c => rows.some(r => r[c]));
  thead.innerHTML = `<tr>${cols.map(c => `<th>${c}</th>`).join('')}<th>status</th></tr>`;
  const secret = tpl().secretFields || [];
  tbody.innerHTML = rows.map(row =>
    `<tr>${cols.map(c => `<td>${row[c] ? esc(secret.includes(c) ? '••••••' : row[c]) : '<span style="color:var(--muted)">—</span>'}</td>`).join('')}<td>—</td></tr>`
  ).join('');
}

function resetCsv() {
  csvRows = [];
  document.getElementById('csv-input').value = '';
  document.getElementById('csv-preview').hidden = true;
  document.getElementById('batch-progress').hidden = true;
  document.getElementById('batch-results').innerHTML = '';
}

document.getElementById('csv-input').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      csvRows = parseCSV(ev.target.result);
      renderTable(csvRows);
      document.getElementById('csv-preview').hidden = false;
      document.getElementById('batch-progress').hidden = true;
      document.getElementById('batch-results').innerHTML = '';
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  reader.readAsText(file);
});

document.getElementById('csv-clear').addEventListener('click', resetCsv);

// ── Batch print ────────────────────────────────────────────────
document.getElementById('batch-print-btn').addEventListener('click', async () => {
  if (!csvRows.length) return;

  const batchBtn = document.getElementById('batch-print-btn');
  batchBtn.disabled = true;
  batchBtn.textContent = 'Printing…';

  const v = collect();
  const defaults = {
    printerIp: v.printerIp,
    printerPort: v.printerPort,
    printWidth: v.printWidth,
    labelLength: v.labelLength,
    fontSize: v.fontSize,
    barcodeHeight: v.barcodeHeight,
  };

  const progressWrap = document.getElementById('batch-progress');
  const progressBar = document.getElementById('progress-bar');
  const progressLabel = document.getElementById('progress-label');
  const resultsEl = document.getElementById('batch-results');

  progressWrap.hidden = false;
  resultsEl.innerHTML = '';
  progressBar.style.width = '0%';

  try {
    const res = await fetch('/print-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template: activeTab, labels: csvRows, defaults }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const results = data.results || [];
    const total = results.length;
    const ok = results.filter(r => r.ok).length;

    results.forEach((r, i) => {
      const pct = Math.round(((i + 1) / total) * 100);
      progressBar.style.width = `${pct}%`;

      const div = document.createElement('div');
      div.className = `result-row ${r.ok ? 'result-ok' : 'result-err'}`;
      div.innerHTML = r.ok
        ? `<span class="result-icon">✓</span><span>${esc(r.label)}</span>`
        : `<span class="result-icon">✗</span><span>${esc(r.label)}</span><span class="result-msg">${esc(r.error)}</span>`;
      resultsEl.appendChild(div);
    });

    progressLabel.textContent = `Done — ${ok} of ${total} printed successfully.`;
    showToast(`Batch complete: ${ok}/${total} sent.`, ok === total ? 'success' : 'error');
  } catch (err) {
    progressLabel.textContent = `Error: ${err.message}`;
    showToast(`Batch failed: ${err.message}`, 'error');
  } finally {
    batchBtn.disabled = false;
    batchBtn.textContent = 'Print Batch';
  }
});

// ── Download template ──────────────────────────────────────────
document.getElementById('download-template').addEventListener('click', () => {
  const { sample, filename } = tpl().csv;
  const blob = new Blob([sample], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
});

// ── Init ───────────────────────────────────────────────────────
// URL params: ?labelName=...&ip=...  (device tab), ?tab=rma&rma=770&item=A2TMYJ-02
(function () {
  const p = new URLSearchParams(window.location.search);
  const ln = p.get('labelName');
  const ip = p.get('ip');
  if (ln) labelNameEl.value = ln;
  if (ip) {
    deviceIpEl.value = ip;
    options.printerIp = ip;
  }
  if (p.get('rma')) document.getElementById('rmaNumber').value = p.get('rma');
  if (p.get('item')) document.getElementById('itemId').value = p.get('item');
  if (p.get('user')) document.getElementById('username').value = p.get('user');
  if (p.get('order')) document.getElementById('orderNumber').value = p.get('order');
  if (p.get('itn')) document.getElementById('itnNumber').value = p.get('itn');
  renderOptionsSummary();
  setTab(p.get('tab') || 'device');
})();
