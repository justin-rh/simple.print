require('dotenv').config();
const express = require('express');
const net = require('net');
const path = require('path');
const { templates } = require('./public/templates');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function sendZpl(printerIp, printerPort, zpl) {
  return new Promise((resolve, reject) => {
    const client = new net.Socket();
    let settled = false;

    const finish = (err) => {
      if (settled) return;
      settled = true;
      client.destroy();
      if (err) reject(err); else resolve();
    };

    client.setTimeout(5000);
    client.on('timeout', () => finish(new Error('Connection timed out.')));
    client.on('error', finish);
    client.connect(parseInt(printerPort, 10), printerIp, () => {
      client.write(zpl, 'utf8', () => finish(null));
    });
  });
}

// Missing required fields for a template + printer target.
function missingFields(tpl, config) {
  const missing = tpl.missing(config);
  if (!config.printerIp) missing.push('printerIp');
  if (!config.printerPort) missing.push('printerPort');
  return missing;
}

app.post('/print', async (req, res) => {
  const config = req.body || {};
  const tpl = templates[config.template || 'device'];
  if (!tpl) return res.status(400).json({ error: `Unknown template: ${config.template}` });

  const missing = missingFields(tpl, config);
  if (missing.length) {
    return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
  }

  const zpl = tpl.build(config);

  try {
    await sendZpl(config.printerIp, config.printerPort, zpl);
    res.json({ ok: true, zpl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/print-batch', async (req, res) => {
  const { labels, defaults, template } = req.body || {};
  const tpl = templates[template || 'device'];
  if (!tpl) return res.status(400).json({ error: `Unknown template: ${template}` });

  if (!Array.isArray(labels) || labels.length === 0) {
    return res.status(400).json({ error: 'labels array is required.' });
  }

  const results = [];

  for (const row of labels) {
    // Blank CSV cells fall back to the defaults.
    const config = { ...defaults };
    for (const [k, v] of Object.entries(row)) if (v !== '' && v != null) config[k] = v;
    const label = tpl.describe(config);

    const missing = missingFields(tpl, config);
    if (missing.length) {
      results.push({ ok: false, label, error: `Missing: ${missing.join(', ')}` });
      continue;
    }

    try {
      await sendZpl(config.printerIp, config.printerPort, tpl.build(config));
      results.push({ ok: true, label });
    } catch (err) {
      results.push({ ok: false, label, error: err.message });
    }
  }

  res.json({ results });
});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => console.log(`simple.print running at http://localhost:${PORT}`));
