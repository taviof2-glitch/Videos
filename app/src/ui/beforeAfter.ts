// Junta la foto de antes y la de después en una sola imagen vertical, lista para compartir.
const load = (src: string) => new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('No se pudo leer la foto')); i.src = src })

/** Dibuja la imagen llenando el recuadro (recorta lo que sobra, centrada). */
function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height)
  const sw = w / s, sh = h / s
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

export async function beforeAfterImage(before: string, after: string, business: string): Promise<File> {
  const [a, b] = await Promise.all([load(before), load(after)])
  const W = 1080, H = 1350, half = (H - 90) / 2
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('No se pudo armar la imagen')
  ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H)
  cover(ctx, a, 0, 0, W, half)
  cover(ctx, b, 0, half + 6, W, half)
  const tag = (text: string, y: number) => {
    ctx.font = '700 40px system-ui, sans-serif'
    const w = ctx.measureText(text).width + 48
    ctx.fillStyle = 'rgba(0,0,0,.62)'; ctx.beginPath(); ctx.roundRect(28, y, w, 68, 34); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(text, 52, y + 36)
  }
  tag('Antes', 28); tag('Después', half + 34)
  ctx.fillStyle = '#fff'; ctx.font = '700 38px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(business, W / 2, H - 40)
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9))
  if (!blob) throw new Error('No se pudo armar la imagen')
  return new File([blob], 'antes-y-despues.jpg', { type: 'image/jpeg' })
}
