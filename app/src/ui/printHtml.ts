// Abre una hoja para imprimir (etiquetas con QR) en otra pestaña; si el navegador la bloquea, la descarga.
import { downloadBlob } from './share'

const STYLE = `*{box-sizing:border-box}body{margin:10mm;font:12px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#000}
h1{font-size:15px;margin:0 0 6mm}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:3mm}
.lab{border:1px dashed #777;border-radius:2mm;padding:2.5mm;display:flex;gap:2.5mm;align-items:center;break-inside:avoid}
.lab svg{flex:none}.lab b{font-size:13px}.lab small{color:#333}.big{display:grid;place-items:center;text-align:center;gap:3mm;border:1px dashed #777;border-radius:3mm;padding:6mm;width:70mm;break-inside:avoid}
.row{display:flex;flex-wrap:wrap;gap:6mm}h2{font-size:13px;margin:5mm 0 2mm}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:1.2mm 1.8mm;text-align:left;vertical-align:top}th{background:#eee}ul,ol{margin:0;padding-left:5mm}li{margin:0 0 1mm}.no-print{margin:0 0 6mm}@media print{.no-print{display:none}}`

export function printDoc(title: string, body: string): string {
  const esc = title.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc}</title><style>${STYLE}</style></head><body><button class="no-print" onclick="print()">Imprimir</button><h1>${esc}</h1>${body}</body></html>`
}

export async function openPrint(title: string, body: string): Promise<void> {
  const blob = new Blob([printDoc(title, body)], { type: 'text/html' })
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank')
  if (!w) await downloadBlob(blob, `${title.replace(/[^\w\sáéíóúñ-]/gi, '').trim().replace(/\s+/g, '-') || 'etiquetas'}.html`)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
