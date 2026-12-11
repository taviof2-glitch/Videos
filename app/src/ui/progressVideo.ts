// Video corto del avance: las fotos de la obra una tras otra, con el nombre del negocio abajo.
// Se graba en el teléfono mismo (lienzo + MediaRecorder); el formato lo decide el navegador (MP4 en iPhone, WebM en Android).

const W = 720
const H = 960
const SECONDS = 1.8

const load = (src: string) => new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('No se pudo leer una foto')); i.src = src })

export function canRecordVideo(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
}

export async function progressVideo(photos: string[], title: string, business: string, labels: string[] = []): Promise<File> {
  if (!canRecordVideo()) throw new Error('Este teléfono no puede armar el video. Manda las fotos sueltas.')
  const imgs = await Promise.all(photos.map(load))
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const mime = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
  const rec = new MediaRecorder(canvas.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 2_500_000 } : undefined)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  const done = new Promise<void>((ok) => { rec.onstop = () => ok() })

  const draw = (img: HTMLImageElement, i: number, zoom: number) => {
    ctx.fillStyle = '#111'
    ctx.fillRect(0, 0, W, H)
    const k = Math.max(W / img.naturalWidth, H / img.naturalHeight) * zoom
    const w = img.naturalWidth * k
    const h = img.naturalHeight * k
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h)
    const g = ctx.createLinearGradient(0, H - 220, 0, H)
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.78)')
    ctx.fillStyle = g
    ctx.fillRect(0, H - 220, W, 220)
    ctx.fillStyle = '#fff'
    ctx.font = '700 34px system-ui, sans-serif'
    ctx.fillText(title.slice(0, 34), 32, H - 92)
    ctx.font = '500 24px system-ui, sans-serif'
    ctx.fillStyle = '#e4b467'
    ctx.fillText([labels[i], `${i + 1} de ${imgs.length}`, business].filter(Boolean).join(' · ').slice(0, 52), 32, H - 50)
  }

  rec.start()
  const t0 = performance.now()
  await new Promise<void>((ok) => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000
      const i = Math.floor(t / SECONDS)
      if (i >= imgs.length) return ok()
      draw(imgs[i], i, 1 + 0.05 * ((t % SECONDS) / SECONDS))
      requestAnimationFrame(tick)
    }
    tick()
  })
  rec.stop()
  await done
  const type = (rec.mimeType || mime || 'video/webm').split(';')[0]
  return new File(chunks, `avance.${type === 'video/mp4' ? 'mp4' : 'webm'}`, { type })
}
