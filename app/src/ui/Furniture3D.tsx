import type { FrontPart } from '../data/bases'
import { useMemo, useRef, useState } from 'react'
import { Box } from 'lucide-react'
import { canShareFiles, downloadBlob, shareFile } from './share'

/** Colores de melamina comunes: cara, costado y tapa (más claro u oscuro para que se vea el volumen). */
const COLORS: Record<string, [string, string, string]> = {
  Blanco: ['#f4f4f1', '#d9d9d4', '#ffffff'],
  Nogal: ['#8a5a36', '#6d4527', '#a06c45'],
  Roble: ['#c49a6c', '#a87f54', '#d6b085'],
  Negro: ['#2b2b2b', '#1a1a1a', '#3a3a3a'],
  Gris: ['#9a9c9e', '#7e8082', '#b2b4b6'],
  Tzalam: ['#a9825d', '#8d6a49', '#bf9873'],
}

/** Interior de un hueco abierto: la pared de adentro que se alcanza a ver y el piso (la repisa o el suelo). */
function hole(p: { x: number; y: number; w: number; h: number }, d: { dx: number; dy: number }, flip: boolean, what: 'wall' | 'floor'): string {
  const ix = Math.min(d.dx, p.w / 3), iy = Math.min(d.dy, p.h / 2)
  const a = flip ? p.x + p.w : p.x, b = flip ? p.x : p.x + p.w, s = flip ? -1 : 1
  return what === 'wall'
    ? `${a},${p.y} ${a + s * ix},${p.y} ${a + s * ix},${p.y + p.h - iy} ${a},${p.y + p.h}`
    : `${a},${p.y + p.h} ${a + s * ix},${p.y + p.h - iy} ${b},${p.y + p.h - iy} ${b},${p.y + p.h}`
}

type Props = { width: number; height: number; depth: number; doors: number; drawers: number; title: string; business: string; /** Frente real del mueble (mm); sin esto, frente genérico. */ front?: FrontPart[] }

/**
 * Vista 3D sencilla del mueble (isométrica) con su color, puertas y cajones, para mandarla al cliente junto con la
 * cotización. Medidas en mm.
 */
export default function Furniture3D({ width, height, depth, doors, drawers, title, business, front: real }: Props) {
  const [color, setColor] = useState('Blanco')
  const [flip, setFlip] = useState(false)
  const [msg, setMsg] = useState('')
  const svg = useRef<SVGSVGElement>(null)
  const [face, side, top] = COLORS[color]
  const line = color === 'Negro' ? '#5a5a5a' : 'rgba(0,0,0,.35)'

  const g = useMemo(() => {
    // Escala para que quepa en 320 px de ancho.
    const W = Math.max(100, width), H = Math.max(100, height), D = Math.max(50, depth)
    const k = 260 / (W + D * 0.6)
    const w = W * k, h = H * k, dx = D * k * 0.55, dy = D * k * 0.32
    const x0 = flip ? 20 + dx : 20, y0 = 20 + dy
    const sx = flip ? -1 : 1
    const front = `${x0},${y0} ${x0 + w},${y0} ${x0 + w},${y0 + h} ${x0},${y0 + h}`
    const edge = flip ? x0 : x0 + w
    const sidePts = `${edge},${y0} ${edge + sx * dx},${y0 - dy} ${edge + sx * dx},${y0 + h - dy} ${edge},${y0 + h}`
    const topPts = `${x0},${y0} ${x0 + sx * dx},${y0 - dy} ${x0 + w + sx * dx},${y0 - dy} ${x0 + w},${y0}`
    // Frente: cajones a la izquierda (o todo) y puertas en el resto.
    const parts: { x: number; y: number; w: number; h: number; kind: 'door' | 'drawer' | 'open'; liso?: boolean }[] = []
    const pad = 3
    if (real) for (const p of real) parts.push(p.kind === 'open' ? { x: x0 + p.x * k, y: y0 + p.y * k, w: p.w * k, h: p.h * k, kind: 'open' } : { x: x0 + p.x * k + 1, y: y0 + p.y * k + 1, w: p.w * k - 2, h: p.h * k - 2, kind: p.kind, liso: p.liso })
    const drawerW = drawers && doors ? w / 3 : drawers ? w : 0
    if (!real) for (let i = 0; i < drawers; i++) parts.push({ x: x0 + pad, y: y0 + pad + (i * (h - pad)) / drawers, w: drawerW - pad * 2, h: (h - pad) / drawers - pad, kind: 'drawer' })
    const rest = w - drawerW
    if (!real) for (let i = 0; i < doors; i++) parts.push({ x: x0 + drawerW + pad + (i * (rest - pad)) / doors, y: y0 + pad, w: (rest - pad) / doors - pad, h: h - pad * 2, kind: 'door' })
    // Sombra en el piso (hacia donde se ve el costado) y zoclo remetido.
    const shadow = `${x0 - sx * 4},${y0 + h} ${x0 + w + sx * 4},${y0 + h} ${x0 + w + sx * dx * 1.5},${y0 + h + dy * 0.75} ${x0 + sx * dx * 1.5},${y0 + h + dy * 0.75}`
    return { front, sidePts, topPts, parts, vw: w + dx + 40, vh: h + dy + 70, x0, y0, w, h, shadow, in: { dx: dx * 0.5, dy: dy * 0.5 } }
  }, [width, height, depth, doors, drawers, flip, real])

  async function save() {
    const el = svg.current
    if (!el) return
    const data = new XMLSerializer().serializeToString(el)
    const img = new Image()
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`
    await new Promise((ok) => { img.onload = ok })
    const canvas = document.createElement('canvas')
    canvas.width = g.vw * 3
    canvas.height = g.vh * 3
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
    if (!blob) return
    const name = `${title.replace(/[^\w\sáéíóúñ-]/gi, '').trim().replace(/\s+/g, '-') || 'mueble'}-3d.png`
    if (canShareFiles()) await shareFile(new File([blob], name, { type: 'image/png' }), title, `${title} · ${business}`).catch(() => downloadBlob(blob, name))
    else await downloadBlob(blob, name)
    setMsg('Imagen lista.')
  }

  return (
    <section className="card form furniture-3d">
      <h2><Box className="i-inline" size={20} aria-hidden /> Vista 3D</h2>
      <svg ref={svg} viewBox={`0 0 ${g.vw} ${g.vh}`} xmlns="http://www.w3.org/2000/svg" role="img" aria-label={`Vista 3D de ${title}`} style={{ background: '#fbfaf7', borderRadius: 12 }}>
        <defs>
          <linearGradient id="f3d-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbfaf7" /><stop offset="1" stopColor="#e9e6de" /></linearGradient>
          <linearGradient id="f3d-face" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".22" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".1" /></linearGradient>
          <linearGradient id="f3d-side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".04" /><stop offset="1" stopColor="#000" stopOpacity=".22" /></linearGradient>
          <linearGradient id="f3d-hole" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".3" /><stop offset=".5" stopColor="#000" stopOpacity=".1" /><stop offset="1" stopColor="#000" stopOpacity=".04" /></linearGradient>
          <filter id="f3d-blur" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="5" /></filter>
          <pattern id="f3d-grain" width="7" height="60" patternUnits="userSpaceOnUse"><path d="M1.5 0q1.2 15 0 30t0 30M5 0q-1 20 0 40t0 20" fill="none" stroke={color === 'Blanco' || color === 'Gris' || color === 'Negro' ? 'rgba(0,0,0,.025)' : 'rgba(0,0,0,.09)'} strokeWidth=".6" /></pattern>
        </defs>
        <rect width={g.vw} height={g.vh} fill="url(#f3d-bg)" />
        <polygon points={g.shadow} fill="#000" opacity=".22" filter="url(#f3d-blur)" />
        <polygon points={g.topPts} fill={top} stroke={line} strokeWidth="1" />
        <polygon points={g.sidePts} fill={side} stroke={line} strokeWidth="1" />
        <polygon points={g.sidePts} fill="url(#f3d-side)" />
        <polygon points={g.front} fill={face} stroke={line} strokeWidth="1.2" />
        {g.parts.map((p, i) => p.kind === 'open' ? (
          <g key={i}>
            <rect x={p.x} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill="#d9d5cb" stroke={line} strokeWidth="1" />
            <rect x={p.x} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill="url(#f3d-hole)" />
            <polygon points={hole(p, g.in, flip, 'wall')} fill={side} stroke={line} strokeWidth=".6" />
            <polygon points={hole(p, g.in, flip, 'wall')} fill="#000" opacity=".18" />
            <polygon points={hole(p, g.in, flip, 'floor')} fill={top} stroke={line} strokeWidth=".6" />
          </g>
        ) : (
          <g key={i}>
            <rect x={p.x} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill={face} stroke={line} strokeWidth="1" rx="1.5" />
            <rect x={p.x} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill="url(#f3d-grain)" rx="1.5" />
            <rect x={p.x} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill="url(#f3d-face)" rx="1.5" />
            {p.liso ? null : p.kind === 'drawer'
              ? <><rect x={p.x + p.w / 2 - Math.min(18, p.w / 4)} y={p.y + Math.min(8, p.h / 3) + 1.2} width={Math.min(36, p.w / 2)} height="3" rx="1.5" fill="#000" opacity=".18" /><rect x={p.x + p.w / 2 - Math.min(18, p.w / 4)} y={p.y + Math.min(8, p.h / 3)} width={Math.min(36, p.w / 2)} height="3" rx="1.5" fill="#b9bdc2" stroke="#7d8287" strokeWidth=".5" /></>
              : <><rect x={(i % 2 ? p.x + 5 : p.x + p.w - 8) + 1.2} y={p.y + p.h / 2 - Math.min(16, p.h / 6) + 1} width="3" height={Math.min(32, p.h / 3)} rx="1.5" fill="#000" opacity=".18" /><rect x={i % 2 ? p.x + 5 : p.x + p.w - 8} y={p.y + p.h / 2 - Math.min(16, p.h / 6)} width="3" height={Math.min(32, p.h / 3)} rx="1.5" fill="#b9bdc2" stroke="#7d8287" strokeWidth=".5" /></>}
          </g>
        ))}
        <text x={g.x0 + g.w / 2} y={g.y0 + g.h + 18} textAnchor="middle" fontSize="11" fill="#555" fontFamily="system-ui, sans-serif">{Math.round(width / 10)} × {Math.round(height / 10)} × {Math.round(depth / 10)} cm · {color}</text>
        <text x={g.vw / 2} y={g.vh - 8} textAnchor="middle" fontSize="9" fill="#999" fontFamily="system-ui, sans-serif">{business}</text>
      </svg>
      <div className="chips wrap" role="group" aria-label="Color">
        {Object.keys(COLORS).map((c) => <button key={c} type="button" className={`chip ${color === c ? 'on' : ''}`} onClick={() => setColor(c)}><span className="swatch" style={{ background: COLORS[c][0] }} />{c}</button>)}
      </div>
      <div className="quick">
        <button type="button" className="btn ghost" onClick={() => setFlip(!flip)}>Girar</button>
        <button type="button" className="btn primary" onClick={() => void save()}>Mandar imagen</button>
      </div>
      <small className="muted">Vista aproximada para que el cliente se imagine el mueble; las medidas y piezas exactas están en el despiece.</small>
      {msg && <p className="success" role="status">{msg}</p>}
    </section>
  )
}
