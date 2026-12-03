import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { TAPIZ_KINDS, type TapizKind } from '../data/tapiz'
import TapizSketch from './TapizSketch'

/** Foto cuadrada (PNG, fondo claro) con el boceto del mueble en su medida estándar, para el catálogo. */
export async function tapizPhoto(kind: TapizKind, size = 600): Promise<Blob | undefined> {
  const host = document.createElement('div')
  const root = createRoot(host)
  flushSync(() => root.render(createElement(TapizSketch, { spec: { ...TAPIZ_KINDS[kind], kind }, size: 1000 })))
  const svg = host.querySelector('svg')
  root.unmount()
  if (!svg) return undefined
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const vb = svg.viewBox.baseVal
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.outerHTML)}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#f6f3ee'
  ctx.fillRect(0, 0, size, size)
  const pad = size * 0.1, k = Math.min((size - 2 * pad) / vb.width, (size - 2 * pad) / vb.height)
  const w = vb.width * k, h = vb.height * k
  ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h)
  return new Promise((res) => canvas.toBlob((b) => res(b ?? undefined), 'image/png'))
}
