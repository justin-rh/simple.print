// Label templates, shared by the browser (window.LabelTemplates) and the server (require).
// To add a new label type: add an entry to `templates` with build/missing/describe/csv,
// then add a tab button + fieldset + preview block with matching data-template in index.html.
(function (root) {
  const int = (v, d) => parseInt(v, 10) || d;
  const qtyOf = v => Math.max(1, parseInt(v, 10) || 1);
  const str = v => (v == null ? '' : String(v)).trim();

  // Field data with ^FH_ so ^ ~ _ in user text can't break the ZPL.
  function fd(text) {
    return '^FH_^FD' + String(text).replace(/[_^~]/g, c => '_' + c.charCodeAt(0).toString(16)) + '^FS';
  }

  // ── Device label (header text + Code 128 + device IP) ─────────
  function deviceLayout(cfg) {
    const pw = int(cfg.printWidth, 1200);
    const labelName = cfg.labelName || '';
    // Code 128B module count: 11 start + 11*len data + 11 check + 13 stop
    const numModules = 35 + 11 * labelName.length;
    const moduleWidth = cfg.mode === 'barcode'
      ? Math.min(10, Math.round((pw * 0.75) / numModules * 10) / 10)
      : 5;
    return { pw, numModules, moduleWidth };
  }

  const device = {
    id: 'device',
    name: 'Device Label',
    layout: deviceLayout,
    missing(cfg) {
      const req = cfg.mode === 'barcode' ? ['labelName'] : ['labelName', 'deviceIp'];
      return req.filter(f => !str(cfg[f]));
    },
    describe: cfg => cfg.labelName || '(unknown)',
    build(cfg) {
      const { pw, numModules, moduleWidth } = deviceLayout(cfg);
      const ll = int(cfg.labelLength, 600);
      const fs = int(cfg.fontSize, 60);
      const bh = int(cfg.barcodeHeight, 150);
      const qty = qtyOf(cfg.quantity);
      const labelName = cfg.labelName || '';
      const deviceIp = cfg.deviceIp || '';
      const barcodeWidth = Math.round(numModules * moduleWidth);
      const barcodeX = Math.max(0, Math.round((pw - barcodeWidth) / 2));
      const barcodeY = cfg.mode === 'barcode' ? Math.round((ll - bh) / 2) : 240;
      const interp = cfg.showInterpLine === false || cfg.showInterpLine === 'false' ? 'N' : 'Y';

      let zpl = `^XA^PW${pw}^LL${ll}^CI28`;
      if (cfg.mode !== 'barcode') {
        zpl += `^CF0,${fs}^FO0,80^FB${pw},1,0,C,0^FD${labelName}^FS`;
      }
      zpl += `^BY${moduleWidth},3,${bh}^FO${barcodeX},${barcodeY}^BCN,${bh},${interp},N,N^FD${labelName}^FS`;
      if (cfg.mode !== 'barcode') {
        zpl += `^CF0,55^FO0,${ll - 50}^FB${pw},1,0,C,0^FD${deviceIp}^FS`;
      }
      zpl += `^PQ${qty}^XZ`;
      return zpl;
    },
    csv: {
      required: ['labelName', 'deviceIp'],
      columns: ['labelName', 'deviceIp', 'printerIp', 'printerPort', 'quantity'],
      sample: 'labelName,deviceIp,printerIp,printerPort,quantity\nPHLABELS330,10.180.2.113,10.164.0.100,9100,1\nPHLABELS331,10.180.2.114,,, \n',
      filename: 'labels-template.csv',
    },
  };

  // ── RMA label (two large lines: RMA#nnnnnn / item ID) ────────
  // "770", "000770", "RMA#770" → "RMA#000770". Non-numeric input is printed as typed.
  function formatRma(v) {
    let s = str(v).replace(/^RMA\s*#?\s*/i, '');
    if (/^\d+$/.test(s)) s = s.padStart(6, '0');
    return s ? 'RMA#' + s : '';
  }

  // Approximate average glyph advance of ZPL font 0 as a fraction of its width param.
  // Used to shrink long text so it stays on the label.
  const FONT0_ADVANCE = 0.55;
  function fitWidth(text, h, pw) {
    const max = Math.floor((pw * 0.92) / (Math.max(1, text.length) * FONT0_ADVANCE));
    return Math.max(10, Math.min(h, max));
  }

  // Line positions/heights as fractions of label length (matches the sample at 1200x600).
  const RMA_LINES = [{ y: 0.10, h: 0.33 }, { y: 0.53, h: 0.35 }];

  function rmaLayout(cfg) {
    const pw = int(cfg.printWidth, 1200);
    const ll = int(cfg.labelLength, 600);
    const texts = [formatRma(cfg.rmaNumber), str(cfg.itemId)];
    const lines = texts.map((text, i) => {
      const h = Math.round(ll * RMA_LINES[i].h);
      return { text, y: Math.round(ll * RMA_LINES[i].y), h, w: fitWidth(text, h, pw) };
    });
    return { pw, ll, lines };
  }

  const rma = {
    id: 'rma',
    name: 'RMA Label',
    layout: rmaLayout,
    formatRma,
    missing: cfg => ['rmaNumber', 'itemId'].filter(f => !str(cfg[f])),
    describe: cfg => [formatRma(cfg.rmaNumber), str(cfg.itemId)].filter(Boolean).join(' / ') || '(unknown)',
    build(cfg) {
      const { pw, ll, lines } = rmaLayout(cfg);
      let zpl = `^XA^PW${pw}^LL${ll}^CI28`;
      for (const l of lines) {
        zpl += `^FO0,${l.y}^A0N,${l.h},${l.w}^FB${pw},1,0,C,0${fd(l.text)}`;
      }
      zpl += `^PQ${qtyOf(cfg.quantity)}^XZ`;
      return zpl;
    },
    csv: {
      required: ['rmaNumber', 'itemId'],
      columns: ['rmaNumber', 'itemId', 'printerIp', 'printerPort', 'quantity'],
      sample: 'rmaNumber,itemId,printerIp,printerPort,quantity\n770,A2TMYJ-02,10.164.0.100,9100,1\n771,A2TMYJ-03,,,2\n',
      filename: 'rma-labels-template.csv',
    },
  };

  const api = { templates: { device, rma }, formatRma };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LabelTemplates = api;
})(this);
