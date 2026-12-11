import type { Api3D, Shot } from './Design3D'

const shot = (c: HTMLCanvasElement) => new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
const load = (src: string) => new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src })

/**
 * Una sola imagen con 3 vistas (de tres cuartos, de lado y de frente abierto), el nombre del negocio y su logo:
 * lista para mandarla por WhatsApp. `setOpen` abre y cierra puertas; al terminar todo queda como estaba.
 */
export async function threeViews(o: { canvas: HTMLCanvasElement; api: Api3D; setOpen: (open: boolean) => void; wasOpen: boolean; title: string; business: string; logo?: string }): Promise<Blob | null> {
  const take = async (v: Shot, open: boolean) => {
    o.setOpen(open)
    await wait(180) // deja que React mueva puertas y cajones
    o.api.look(v)
    const b = await shot(o.canvas)
    return b ? createImageBitmap(b) : null
  }
  let imgs: (ImageBitmap | null)[]
  try {
    imgs = [await take('tres', false), await take('lado', false), await take('frente', true)]
  } finally {
    o.setOpen(o.wasOpen)
    await wait(60)
    o.api.look('tres')
  }
  const [a, b, c] = imgs
  if (!a || !b || !c) return null
  const W = 1600, pad = 28, head = 132, gap = 20
  const hA = Math.round(((W - pad * 2) * a.height) / a.width)
  const wS = (W - pad * 2 - gap) / 2, hS = Math.round((wS * b.height) / b.width)
  const cv = document.createElement('canvas'); cv.width = W; cv.height = head + hA + gap + hS + pad
  const g = cv.getContext('2d')
  if (!g) return null
  g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, W, cv.height)
  let tx = pad
  const logo = o.logo ? await load(o.logo) : null
  if (logo) { const lh = 84, lw = Math.min(260, (logo.width / logo.height) * lh); g.drawImage(logo, pad, (head - lh) / 2, lw, lh); tx = pad + lw + 22 }
  g.fillStyle = '#23211d'; g.textBaseline = 'alphabetic'
  g.font = '700 46px system-ui, sans-serif'; g.fillText(o.title, tx, 62, W - tx - pad)
  g.fillStyle = '#6b665c'; g.font = '500 30px system-ui, sans-serif'; g.fillText(o.business, tx, 104, W - tx - pad)
  const tile = (im: ImageBitmap, x: number, y: number, w: number, h: number, tag: string) => {
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, 22); g.clip(); g.drawImage(im, x, y, w, h); g.restore()
    g.font = '600 26px system-ui, sans-serif'
    const tw = g.measureText(tag).width + 32
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.roundRect(x + 16, y + 16, tw, 44, 22); g.fill()
    g.fillStyle = '#23211d'; g.fillText(tag, x + 32, y + 47)
  }
  tile(a, pad, head, W - pad * 2, hA, 'Así queda')
  tile(b, pad, head + hA + gap, wS, hS, 'De lado')
  tile(c, pad + wS + gap, head + hA + gap, wS, hS, 'Por dentro')
  return new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.9))
}
