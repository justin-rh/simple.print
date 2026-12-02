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

  // Estimated glyph advance of ZPL font 0 (CG Triumvirate Bold Condensed), as a fraction of
  // its width param, per character class. Deliberately on the wide side: overestimating only
  // makes text a little narrower, underestimating runs it off the label.
  const FONT0_WIDE = /[MW@%]/;
  const FONT0_NARROW = /[Iijl.,:;'|!]/;
  const FONT0_SEMI = /[ \-frt()\/1]/;
  function font0Units(text) {
    let u = 0;
    for (const ch of String(text)) {
      if (FONT0_WIDE.test(ch)) u += 0.85;
      else if (FONT0_NARROW.test(ch)) u += 0.3;
      else if (FONT0_SEMI.test(ch)) u += 0.4;
      else if (/[0-9]/.test(ch)) u += 0.58;
      else if (/[a-z]/.test(ch)) u += 0.55;
      else u += 0.68; // capitals, #, &, other symbols
    }
    return Math.max(u, 0.5);
  }

  // Text is kept within this fraction of the print width, so the line stays clear of both
  // edges and of printer-side Left Position offsets.
  const SAFE_TEXT_WIDTH = 0.75;

  // Font width param for a line: the preferred h*stretch, shrunk to fit the safe width.
  // Returns w plus the estimated printed width in dots (used by the preview).
  function fitFont0(text, h, stretch, pw) {
    const units = font0Units(text);
    const max = Math.floor((pw * SAFE_TEXT_WIDTH) / units);
    const w = Math.max(10, Math.min(Math.round(h * stretch), max));
    return { w, width: Math.round(units * w) };
  }

  // Line positions/heights as fractions of label length (matches the sample at 1200x600).
  const RMA_LINES = [{ y: 0.10, h: 0.33 }, { y: 0.53, h: 0.35 }];

  function rmaLayout(cfg) {
    const pw = int(cfg.printWidth, 1200);
    const ll = int(cfg.labelLength, 600);
    const texts = [formatRma(cfg.rmaNumber), str(cfg.itemId)];
    const lines = texts.map((text, i) => {
      const h = Math.round(ll * RMA_LINES[i].h);
      return { text, y: Math.round(ll * RMA_LINES[i].y), h, ...fitFont0(text, h, 1, pw) };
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

  // ── Login label (username barcode + text, password barcode) ──
  // Positions as fractions of the label, matching the sample at 1200x600.
  const LOGIN = {
    user: { x: 0.116, y: 0.133, h: 0.213 },
    text: { y: 0.37, h: 0.08 },
    pass: { x: 0.216, y: 0.507, h: 0.22 },
    module: 3, // preferred bar width in dots; shrinks for long values
  };

  // Code 128B modules for a value: start + data + check + stop
  const code128Modules = text => 35 + 11 * String(text).length;

  function loginLayout(cfg) {
    const pw = int(cfg.printWidth, 1200);
    const ll = int(cfg.labelLength, 600);
    const bar = (spec, text) => {
      const x = Math.round(pw * spec.x);
      const modules = code128Modules(text);
      const fit = Math.floor((pw - x - Math.round(pw * 0.04)) / modules);
      const m = Math.max(1, Math.min(LOGIN.module, fit));
      return { x, y: Math.round(ll * spec.y), h: Math.round(ll * spec.h), m, modules, text };
    };
    const user = bar(LOGIN.user, str(cfg.username));
    const pass = bar(LOGIN.pass, String(cfg.password ?? ''));
    const text = { x: user.x, y: Math.round(ll * LOGIN.text.y), h: Math.round(ll * LOGIN.text.h) };
    return { pw, ll, user, pass, text };
  }

  const login = {
    id: 'login',
    name: 'Login Label',
    layout: loginLayout,
    secretFields: ['password'], // masked in the on-screen ZPL and CSV preview
    missing: cfg => ['username', 'password'].filter(f => !str(cfg[f])),
    describe: cfg => str(cfg.username) || '(unknown)',
    build(cfg) {
      const { pw, ll, user, pass, text } = loginLayout(cfg);
      let zpl = `^XA^PW${pw}^LL${ll}^CI28`;
      zpl += `^BY${user.m},3,${user.h}^FO${user.x},${user.y}^BCN,${user.h},N,N,N${fd(user.text)}`;
      zpl += `^FO${text.x},${text.y}^A0N,${text.h},${text.h}${fd(user.text)}`;
      zpl += `^BY${pass.m},3,${pass.h}^FO${pass.x},${pass.y}^BCN,${pass.h},N,N,N${fd(pass.text)}`;
      zpl += `^PQ${qtyOf(cfg.quantity)}^XZ`;
      return zpl;
    },
    csv: {
      required: ['username', 'password'],
      columns: ['username', 'password', 'printerIp', 'printerPort', 'quantity'],
      sample: 'username,password,printerIp,printerPort,quantity\njdoe,ExamplePass1,10.164.0.100,9100,1\nasmith,ExamplePass2,,,1\n',
      filename: 'login-labels-template.csv',
    },
  };

  // ── ITN label (Order # barcode + ITN # barcode, captions, values under each) ──
  // Code 128 symbol count with automatic subset C for digit runs of 4+ (ZPL ^BC mode A).
  function code128AutoModules(text) {
    const s = String(text);
    let n = 0, set = null, i = 0;
    while (i < s.length) {
      let run = 0;
      while (i + run < s.length && s[i + run] >= '0' && s[i + run] <= '9') run++;
      if (run >= 4) {
        const pairs = Math.floor(run / 2);
        n += (set && set !== 'C' ? 1 : 0) + pairs;
        set = 'C';
        i += pairs * 2;
      } else {
        n += (set && set !== 'B' ? 1 : 0) + 1;
        set = 'B';
        i++;
      }
    }
    return 11 + 11 * n + 11 + 13; // start + data + check + stop
  }

  // Positions as fractions of the label, based on the sample at 1200x600 but kept inside
  // the same safe area as the other labels (>= 60 dots from the top, >= ~140 from each side).
  // Content closer to the edges collides with printer-side Label Top / Left Position offsets
  // and caused an extra blank label to feed.
  // bar.w = max barcode width (fraction of print width); bar.max = widest bar module in dots.
  const ITN_ROWS = [
    { field: 'orderNumber', caption: 'Order #', cap: { y: 0.10, h: 0.063 }, bar: { y: 0.183, h: 0.175, w: 0.67, max: 6 }, text: { y: 0.37, h: 0.08 } },
    { field: 'itnNumber', caption: 'ITN #', cap: { y: 0.48, h: 0.063 }, bar: { y: 0.563, h: 0.267, w: 0.76, max: 9 }, text: { y: 0.85, h: 0.09 } },
  ];

  function itnLayout(cfg) {
    const pw = int(cfg.printWidth, 1200);
    const ll = int(cfg.labelLength, 600);
    const rows = ITN_ROWS.map(r => {
      const value = str(cfg[r.field]);
      const modules = code128AutoModules(value);
      const m = Math.max(1, Math.min(r.bar.max, Math.floor((pw * r.bar.w) / modules)));
      const width = modules * m;
      return {
        value,
        caption: { text: r.caption, y: Math.round(ll * r.cap.y), h: Math.round(ll * r.cap.h) },
        bar: { x: Math.max(0, Math.round((pw - width) / 2)), y: Math.round(ll * r.bar.y), h: Math.round(ll * r.bar.h), m, modules, width },
        text: { y: Math.round(ll * r.text.y), h: Math.round(ll * r.text.h) },
      };
    });
    return { pw, ll, rows };
  }

  const itn = {
    id: 'itn',
    name: 'ITN Label',
    layout: itnLayout,
    missing: cfg => ['orderNumber', 'itnNumber'].filter(f => !str(cfg[f])),
    describe: cfg => [str(cfg.orderNumber), str(cfg.itnNumber)].filter(Boolean).join(' / ') || '(unknown)',
    build(cfg) {
      const { pw, ll, rows } = itnLayout(cfg);
      let zpl = `^XA^PW${pw}^LL${ll}^CI28`;
      for (const r of rows) {
        zpl += `^FO0,${r.caption.y}^A0N,${r.caption.h},${r.caption.h}^FB${pw},1,0,C,0${fd(r.caption.text)}`;
        if (r.value) zpl += `^BY${r.bar.m},3,${r.bar.h}^FO${r.bar.x},${r.bar.y}^BCN,${r.bar.h},N,N,N,A${fd(r.value)}`;
        zpl += `^FO0,${r.text.y}^A0N,${r.text.h},${r.text.h}^FB${pw},1,0,C,0${fd(r.value)}`;
      }
      zpl += `^PQ${qtyOf(cfg.quantity)}^XZ`;
      return zpl;
    },
    csv: {
      required: ['orderNumber', 'itnNumber'],
      columns: ['orderNumber', 'itnNumber', 'printerIp', 'printerPort', 'quantity'],
      sample: 'orderNumber,itnNumber,printerIp,printerPort,quantity\nA0RO0I-09,PH07382356,10.164.0.100,9100,1\nA0RO0I-10,PH07382357,,,1\n',
      filename: 'itn-labels-template.csv',
    },
  };

  // ── Hazmat label (wide top line, blank middle, condensed bottom line) ──
  // Positions as fractions of the label, matching the sample at 1200x600.
  // stretch = width/height ratio of the font (top is extended, bottom condensed).
  const HAZMAT_LINES = [
    { field: 'hazmatTop', y: 0.12, h: 0.20, stretch: 1.4 },
    { field: 'hazmatBottom', y: 0.68, h: 0.18, stretch: 0.8 },
  ];

  function hazmatLayout(cfg) {
    const pw = int(cfg.printWidth, 1200);
    const ll = int(cfg.labelLength, 600);
    const lines = HAZMAT_LINES.map(spec => {
      const text = str(cfg[spec.field]);
      const h = Math.round(ll * spec.h);
      return { text, y: Math.round(ll * spec.y), h, ...fitFont0(text, h, spec.stretch, pw) };
    });
    return { pw, ll, lines };
  }

  const hazmat = {
    id: 'hazmat',
    name: 'Hazmat Label',
    layout: hazmatLayout,
    missing: cfg => ['hazmatTop', 'hazmatBottom'].filter(f => !str(cfg[f])),
    describe: cfg => [str(cfg.hazmatTop), str(cfg.hazmatBottom)].filter(Boolean).join(' / ') || '(unknown)',
    build(cfg) {
      const { pw, ll, lines } = hazmatLayout(cfg);
      let zpl = `^XA^PW${pw}^LL${ll}^CI28`;
      for (const l of lines) {
        zpl += `^FO0,${l.y}^A0N,${l.h},${l.w}^FB${pw},1,0,C,0${fd(l.text)}`;
      }
      zpl += `^PQ${qtyOf(cfg.quantity)}^XZ`;
      return zpl;
    },
    csv: {
      required: ['hazmatTop', 'hazmatBottom'],
      columns: ['hazmatTop', 'hazmatBottom', 'printerIp', 'printerPort', 'quantity'],
      sample: 'hazmatTop,hazmatBottom,printerIp,printerPort,quantity\nUN 1219,Isopropanol,10.164.0.100,9100,1\nUN 1090,Acetone,,,1\n',
      filename: 'hazmat-labels-template.csv',
    },
  };

  // ── Text-block labels (fixed multi-line text, editable, centered near the top) ──
  // Layout matches the samples at 1200x600: ~46-dot condensed text, ~51-dot line pitch,
  // starting 60 dots down (inside the safe area). More lines tighten the pitch to stay on the label.
  function textBlockLayout(cfg, field) {
    const pw = int(cfg.printWidth, 1200);
    const ll = int(cfg.labelLength, 600);
    const texts = String(cfg[field] ?? '').split(/\r?\n/).map(t => t.trim());
    while (texts.length && !texts[texts.length - 1]) texts.pop(); // drop trailing blank lines
    const top = Math.round(ll * 0.10);
    const pitch = Math.min(Math.round(ll * 0.085), Math.floor((ll * 0.90 - top) / Math.max(1, texts.length)));
    const h = Math.max(10, Math.round(pitch * 0.9));
    const lines = texts.map((text, i) => {
      return { text, y: top + i * pitch, h, ...fitFont0(text, h, 0.65, pw) };
    });
    return { pw, ll, lines };
  }

  // Each text-block label uses the input/textarea named `${id}Text`.
  function textBlockTemplate({ id, name, label, lines }) {
    const field = `${id}Text`;
    return {
      id,
      name,
      kind: 'text-block',
      field,
      defaultText: lines.join('\n'),
      layout: cfg => textBlockLayout(cfg, field),
      missing: cfg => (str(cfg[field]) ? [] : [field]),
      describe: () => label,
      build(cfg) {
        const { pw, ll, lines: ls } = textBlockLayout(cfg, field);
        let zpl = `^XA^PW${pw}^LL${ll}^CI28`;
        for (const l of ls) {
          if (l.text) zpl += `^FO0,${l.y}^A0N,${l.h},${l.w}^FB${pw},1,0,C,0${fd(l.text)}`;
        }
        zpl += `^PQ${qtyOf(cfg.quantity)}^XZ`;
        return zpl;
      },
      csv: null, // fixed text: no batch printing, use Copies instead
    };
  }

  const omd = textBlockTemplate({
    id: 'omd',
    name: 'OMD Customs Label',
    label: 'OMD Customs',
    lines: [
      'ELECTROSONIC IS IMPORTER OF RECORDS',
      'CUSTOMS CLEARANCE BY OMD',
      'ACCT# OMDE02050',
      'TEL:800-203-8132',
      'EMAIL:OMDCUSTOMER@UPS.COM',
    ],
  });

  const mexico = textBlockTemplate({
    id: 'mexico',
    name: 'Mexico Broker Label',
    label: 'Mexico Broker',
    lines: [
      'AFS: 15307 FATIMA DR, MILLA 13, NORTH INDUSTRIAL',
      'PARK, LAREDO TX, US, 78045',
      'Agencia aduanal: AFS FORWARDING LOGISTICS',
      'Patente: 3112',
      'Ejecutivo: Omar Martinez Contacto: 444 328 4857',
    ],
  });

  const api = { templates: { device, rma, login, itn, hazmat, omd, mexico }, formatRma };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LabelTemplates = api;
})(this);
