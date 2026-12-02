# simple.print

A web UI for printing ZPL labels directly to Zebra printers over the network.

## Features

Pick a format from the **Label Type** dropdown. Printer target, print width, and label length live on the **Options** page (gear icon, top right), are saved in your browser, and apply to every label type:

- **Device Label** — header text, Code 128 barcode, and device IP (Full Label / Barcode Only modes)
- **RMA Label** — two large lines: `RMA#` + the RMA number zero-padded to 6 digits (e.g. `770` → `RMA#000770`), and an item ID
- **Mexico Broker Label** — the standard five-line AFS customs broker text, centered; editable, with a reset button (no CSV batch: use Copies)
- **OMD Customs Label** — the standard five-line OMD customs clearance text, centered; editable, with a reset button (no CSV batch: use Copies)
- **Hazmat Label** — large, wide top line (e.g. `UN 1219`) and a bottom line (e.g. `Isopropanol`), both editable
- **ITN Label** — "Order #" and "ITN #" captions, each over a centered Code 128 barcode with the value printed below
- **Login Label** — username barcode with the username printed below it, and a password barcode (the password is never printed as text, and is masked on screen)

Device Label options:

- **Full Label mode** — prints a header text, centered Code 128 barcode, and device IP at the bottom
- **Barcode Only mode** — prints a wide barcode scaled to ~75% of label width, vertically centered
- **Show/hide text under barcode** — toggles the human-readable interpretation line
- **Copies** — uses the ZPL `^PQ` command to print multiple copies in one job
- **Live preview** — label preview and ZPL output update as you type
- **Header font size / barcode height** — set in the Device Label content (the Options page holds print width and label length)
- **CSV batch printing** — upload a CSV to print multiple labels in one go, with per-label status reporting
- **Download template** — generates a pre-filled CSV template to get started

## Requirements

- [Node.js](https://nodejs.org) v18+
- A Zebra printer accessible on the network via raw TCP (port 9100)

## Setup

```bash
git clone https://github.com/justin-rh/simple.print.git
cd simple.print
npm install
npm start
```

Then open [http://localhost:3000](http://localhost:3000).

## CSV Format

Upload a CSV file to print multiple labels at once. Required columns are `labelName` and `deviceIp`. All other columns are optional and fall back to the values on the Options page.

```csv
labelName,deviceIp,printerIp,printerPort,quantity
PHLABELS330,10.180.2.113,10.164.0.100,9100,1
PHLABELS331,10.180.2.114,,,2
```

| Column | Required | Description |
|---|---|---|
| `labelName` | Yes | Text printed as the header and encoded in the barcode |
| `deviceIp` | Yes | Text printed at the bottom of the label |
| `printerIp` | No | Target printer IP (falls back to form value) |
| `printerPort` | No | Target printer port (falls back to form value, default 9100) |
| `quantity` | No | Number of copies (defaults to 1) |

> `deviceIp` is not used in Barcode Only mode.

### RMA Label CSV

Select RMA Label in the Label Type dropdown before uploading. Blank cells fall back to the values on the Options page.

```csv
rmaNumber,itemId,printerIp,printerPort,quantity
770,A2TMYJ-02,10.164.0.100,9100,1
771,A2TMYJ-03,,,2
```

### Login Label CSV

Select Login Label in the Label Type dropdown before uploading. Passwords are masked in the preview table.

```csv
username,password,printerIp,printerPort,quantity
jdoe,ExamplePass1,10.164.0.100,9100,1
```

### Hazmat Label CSV

```csv
hazmatTop,hazmatBottom,printerIp,printerPort,quantity
UN 1219,Isopropanol,10.164.0.100,9100,1
```

### ITN Label CSV

```csv
orderNumber,itnNumber,printerIp,printerPort,quantity
A0RO0I-09,PH07382356,10.164.0.100,9100,1
```

## Adding a label format

Each format is one entry in `public/templates.js` (used by both the browser and the server); it shows up in the Label Type dropdown automatically. Add an entry with `build`, `missing`, `describe`, and `csv`, then add a `<fieldset data-template="...">` for its inputs, and a preview block in `public/index.html`.

## How It Works

The backend builds a ZPL string and sends it as raw TCP to the printer on port 9100 — the same as piping through `nc`. No printer drivers required.
