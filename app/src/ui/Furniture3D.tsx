import type { FrontPart } from '../data/bases'
import { useMemo, useRef, useState } from 'react'
import { Box } from 'lucide-react'
import { canShareFiles, downloadBlob, shareFile } from './share'

/** Colores de melamina comunes: cara, costado, tapa y qué tanto se nota la veta. */
const COLORS: Record<string, [string, string, string, number]> = {
  Blanco: ['#f4f4f1', '#d9d9d4', '#ffffff', 0.03],
  Arena: ['#d9cdb8', '#bfb39e', '#e6dccb', 0.05],
  Encino: ['#c9a777', '#ad8c5f', '#dabb8e', 0.13],
  Roble: ['#c49a6c', '#a87f54', '#d6b085', 0.12],
  Tzalam: ['#a9825d', '#8d6a49', '#bf9873', 0.13],
  Nogal: ['#8a5a36', '#6d4527', '#a06c45', 0.14],
  Chocolate: ['#4e3527', '#3a261b', '#634636', 0.14],
  Gris: ['#9a9c9e', '#7e8082', '#b2b4b6', 0.03],
  Grafito: ['#4a4d50', '#383a3d', '#5d6063', 0.04],
  Negro: ['#2b2b2b', '#1a1a1a', '#3a3a3a', 0.03],
}
const PERSON = 1700

type Props = { width: number; height: number; depth: number; doors: number; drawers: number; title: string; business: string; /** Frente real del mueble (mm); sin esto, frente genérico. */ front?: FrontPart[]; /** Alto del zoclo (mm), si lleva. */ toe?: number; /** Alto de las patas de madera (mm): `height` y `front` son solo el cuerpo, que va arriba de ellas. */ patas?: number }
type Part = { x: number; y: number; w: number; h: number; kind: 'door' | 'drawer' | 'open'; liso?: boolean; shelves?: number; marco?: boolean }

/** Geometría del dibujo. Todo se calcula viendo el costado derecho; `flip` lo voltea como espejo. */
function geometry(width: number, height: number, depth: number, doors: number, drawers: number, real: FrontPart[] | undefined, toe: number, person: boolean, patas: number) {
  const W = Math.max(100, width), H = Math.max(100, height), T = H + patas, D = Math.max(15, depth)
  const k = Math.min(250 / (W + D * 0.55 + (person ? 620 : 0)), 300 / (Math.max(T, person ? PERSON + 60 : 0) + D * 0.32))
  const w = W * k, h = H * k, lh = patas * k, dx = D * k * 0.55, dy = D * k * 0.32
  const tall = Math.max(h + lh, person ? (PERSON + 60) * k : 0)
  const x0 = patas ? 64 : 46, y0 = 22 + dy + (tall - h - lh)
  const parts: Part[] = []
  if (real) for (const p of real) parts.push(p.kind === 'open' ? { x: x0 + p.x * k, y: y0 + p.y * k, w: p.w * k, h: p.h * k, kind: 'open', shelves: p.shelves } : { x: x0 + p.x * k + 1, y: y0 + p.y * k + 1, w: p.w * k - 2, h: p.h * k - 2, kind: p.kind, liso: p.liso, marco: p.marco })
  else {
    const pad = 3, hh = h - toe * k
    const drawerW = drawers && doors ? w / 3 : drawers ? w : 0
    for (let i = 0; i < drawers; i++) parts.push({ x: x0 + pad, y: y0 + pad + (i * (hh - pad)) / drawers, w: drawerW - pad * 2, h: (hh - pad) / drawers - pad, kind: 'drawer' })
    const rest = w - drawerW
    for (let i = 0; i < doors; i++) parts.push({ x: x0 + drawerW + pad + (i * (rest - pad)) / doors, y: y0 + pad, w: (rest - pad) / doors - pad, h: hh - pad * 2, kind: 'door' })
  }
  // Las 4 patas, un poco metidas de la orilla: primero las de atrás.
  const lg = Math.min(45, W / 4, D / 4), mx = Math.min(40, W / 8), mz = Math.min(40, D / 8)
  const legs = patas ? [D - mz - lg, mz].flatMap((z) => [mx, W - mx - lg].map((x) => ({ x: x0 + x * k + z * k * 0.55, y: y0 + h - z * k * 0.32 }))) : []
  const px = x0 + w + dx + 26
  return { k, w, h, lh, legs, leg: { w: lg * k, dx: lg * k * 0.55, dy: lg * k * 0.32 }, dx, dy, x0, y0, parts, toe: toe * k, px, ph: PERSON * k, vw: (person ? px + 420 * k : x0 + w + dx) + 22, vh: y0 + h + lh + 62, in: { dx: Math.min(dx * 0.5, 16), dy: Math.min(dy * 0.5, 9) } }
}

function Draw({ id, flip, g, color, title, business, dims, person, svgRef, hidden }: { id: string; flip: boolean; g: ReturnType<typeof geometry>; color: string; title: string; business: string; dims: [number, number, number, number]; person: boolean; svgRef?: React.Ref<SVGSVGElement>; hidden?: boolean }) {
  const [face, side, top, veta] = COLORS[color]
  const dark = color === 'Negro' || color === 'Grafito' || color === 'Chocolate'
  const line = dark ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.38)'
  const { x0, y0, w, h, dx, dy, vw, vh } = g
  // Espejo: todo punto pasa por aquí.
  const X = (x: number) => (flip ? vw - x : x)
  const pts = (a: [number, number][]) => a.map(([x, y]) => `${X(x)},${y}`).join(' ')
  const R = (x: number, wd: number) => (flip ? vw - x - wd : x)
  const abajo = y0 + h, base = abajo + g.lh // abajo del cuerpo y piso: lo mismo si no lleva patas
  const cota = '#7a756b'
  const cm = (mm: number) => `${Math.round(mm / 10)} cm`
  // Mueble y patas muy bajitos en el dibujo: sus dos medidas se apartan lo que les falte para no encimarse.
  const aparta = g.lh > 0 ? Math.max(0, 32 - (h + g.lh) / 2) / 2 : 0
  return (
    <svg ref={svgRef} viewBox={`0 0 ${vw} ${vh}`} xmlns="http://www.w3.org/2000/svg" role="img" aria-label={`Vista 3D de ${title}`} style={hidden ? { display: 'none' } : { background: '#f1eee8', borderRadius: 12 }}>
      <defs>
        <linearGradient id={`${id}wall`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f6f4ef" /><stop offset="1" stopColor="#e8e4dc" /></linearGradient>
        <linearGradient id={`${id}floor`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b9a58c" /><stop offset="1" stopColor="#cdbba3" /></linearGradient>
        <linearGradient id={`${id}face`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".2" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".1" /></linearGradient>
        <linearGradient id={`${id}side`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".04" /><stop offset="1" stopColor="#000" stopOpacity=".24" /></linearGradient>
        <linearGradient id={`${id}hole`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".34" /><stop offset=".5" stopColor="#000" stopOpacity=".14" /><stop offset="1" stopColor="#000" stopOpacity=".06" /></linearGradient>
        <filter id={`${id}blur`} x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="5" /></filter>
        <pattern id={`${id}grain`} width="9" height="70" patternUnits="userSpaceOnUse"><path d="M1.5 0q1.4 17 0 35t0 35M5 0q-1.2 22 0 46t0 24M7.6 0q.8 12 0 30t0 40" fill="none" stroke={dark ? `rgba(255,255,255,${veta})` : `rgba(60,30,0,${veta})`} strokeWidth=".7" /></pattern>
        <pattern id={`${id}plank`} width="46" height="400" patternUnits="userSpaceOnUse" patternTransform="skewX(-52)"><path d="M0 0V400" stroke="rgba(0,0,0,.07)" strokeWidth="1" /></pattern>
      </defs>
      {/* Pared y piso: el mueble resalta aunque sea blanco. */}
      <rect width={vw} height={base - dy * 0.9} fill={`url(#${id}wall)`} />
      <rect y={base - dy * 0.9} width={vw} height={vh - base + dy * 0.9} fill={`url(#${id}floor)`} />
      <rect y={base - dy * 0.9} width={vw} height={vh - base + dy * 0.9} fill={`url(#${id}plank)`} />
      <rect y={base - dy * 0.9 - 5} width={vw} height="5" fill="#fff" opacity=".7" />
      <polygon points={pts([[x0 - 4, base], [x0 + w + 4, base], [x0 + w + dx * 1.6, base + dy * 0.8], [x0 + dx * 1.6, base + dy * 0.8]])} fill="#000" opacity=".28" filter={`url(#${id}blur)`} />
      {/* Persona de 1.70 m para dar idea del tamaño. */}
      {person && (
        <g opacity=".5" fill="#6f6a60">
          <ellipse cx={X(g.px + g.ph * 0.13)} cy={base + 2} rx={g.ph * 0.16} ry={g.ph * 0.02} fill="#000" opacity=".35" />
          <circle cx={X(g.px + g.ph * 0.13)} cy={base - g.ph * 0.93} r={g.ph * 0.066} />
          <path transform={flip ? `translate(${vw} 0) scale(-1 1)` : undefined} d={`M${g.px + g.ph * 0.13} ${base - g.ph * 0.855} c${g.ph * 0.12} 0 ${g.ph * 0.15} ${g.ph * 0.05} ${g.ph * 0.15} ${g.ph * 0.12} l${-g.ph * 0.02} ${g.ph * 0.3} h${-g.ph * 0.04} l${-g.ph * 0.005} ${g.ph * 0.43} h${-g.ph * 0.07} l${-g.ph * 0.012} ${-g.ph * 0.38} l${-g.ph * 0.012} ${g.ph * 0.38} h${-g.ph * 0.07} l${-g.ph * 0.005} ${-g.ph * 0.43} h${-g.ph * 0.04} l${-g.ph * 0.02} ${-g.ph * 0.3} c0 ${-g.ph * 0.07} ${g.ph * 0.03} ${-g.ph * 0.12} ${g.ph * 0.15} ${-g.ph * 0.12} z`} />
          <text x={X(g.px + g.ph * 0.13)} y={base + 15} textAnchor="middle" fontSize="9" fill="#5d584f" opacity="1" fontFamily="system-ui, sans-serif">1.70 m</text>
        </g>
      )}
      {/* Patas de madera: van antes que el cuerpo, que les tapa la punta. */}
      {g.legs.map((l, i) => (
        <g key={i} className="pata" stroke="rgba(0,0,0,.38)" strokeWidth=".8">
          <polygon points={pts([[l.x + g.leg.w, l.y], [l.x + g.leg.w + g.leg.dx, l.y - g.leg.dy], [l.x + g.leg.w + g.leg.dx, l.y + g.lh - g.leg.dy], [l.x + g.leg.w, l.y + g.lh]])} fill="#8f6a42" />
          <rect x={R(l.x, g.leg.w)} y={l.y} width={g.leg.w} height={g.lh} fill="#b98d5c" />
        </g>
      ))}
      <polygon points={pts([[x0, y0], [x0 + dx, y0 - dy], [x0 + w + dx, y0 - dy], [x0 + w, y0]])} fill={top} stroke={line} strokeWidth="1" />
      <polygon points={pts([[x0 + w, y0], [x0 + w + dx, y0 - dy], [x0 + w + dx, abajo - dy], [x0 + w, abajo]])} fill={side} stroke={line} strokeWidth="1" />
      <polygon points={pts([[x0 + w, y0], [x0 + w + dx, y0 - dy], [x0 + w + dx, abajo - dy], [x0 + w, abajo]])} fill={`url(#${id}side)`} />
      <rect x={R(x0, w)} y={y0} width={w} height={h} fill={face} stroke={line} strokeWidth="1.2" />
      <rect x={R(x0, w)} y={y0} width={w} height={h} fill={`url(#${id}grain)`} />
      {g.toe > 2 && <><rect x={R(x0 + 2, w - 4)} y={abajo - g.toe} width={w - 4} height={g.toe} fill="#000" opacity=".42" /><rect x={R(x0 + 2, w - 4)} y={abajo - g.toe} width={w - 4} height="2.5" fill="#000" opacity=".3" /></>}
      {g.parts.map((p, i) => p.kind === 'open' ? (
        <g key={i}>
          <rect x={R(p.x, p.w)} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill={side} stroke={line} strokeWidth="1" />
          <rect x={R(p.x, p.w)} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill={`url(#${id}hole)`} />
          {(() => { const ix = Math.min(g.in.dx, p.w / 3), iy = Math.min(g.in.dy, p.h / 2); return <>
            <polygon points={pts([[p.x, p.y], [p.x + ix, p.y], [p.x + ix, p.y + p.h - iy], [p.x, p.y + p.h]])} fill={side} stroke={line} strokeWidth=".6" />
            <polygon points={pts([[p.x, p.y], [p.x + ix, p.y], [p.x + ix, p.y + p.h - iy], [p.x, p.y + p.h]])} fill="#000" opacity=".2" />
            <polygon points={pts([[p.x, p.y + p.h], [p.x + ix, p.y + p.h - iy], [p.x + p.w, p.y + p.h - iy], [p.x + p.w, p.y + p.h]])} fill={top} stroke={line} strokeWidth=".6" />
            {Array.from({ length: Math.min(9, p.shelves ?? 0) }, (_, j) => { const sy = p.y + ((j + 1) * p.h) / ((p.shelves ?? 0) + 1); return <g key={j}>
              <polygon points={pts([[p.x, sy], [p.x + ix, sy - iy], [p.x + p.w, sy - iy], [p.x + p.w, sy]])} fill={top} stroke={line} strokeWidth=".5" />
              <rect x={R(p.x, p.w)} y={sy} width={p.w} height="2.6" fill={face} stroke={line} strokeWidth=".5" />
              <rect x={R(p.x, p.w)} y={sy + 2.6} width={p.w} height="5" fill="#000" opacity=".1" />
            </g> })}
          </> })()}
        </g>
      ) : (
        <g key={i}>
          <rect x={R(p.x, p.w) + 1} y={p.y + 1.4} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill="#000" opacity=".22" rx="1.5" />
          <rect x={R(p.x, p.w)} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill={face} stroke={line} strokeWidth="1" rx="1.5" />
          <rect x={R(p.x, p.w)} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill={`url(#${id}grain)`} rx="1.5" />
          <rect x={R(p.x, p.w)} y={p.y} width={Math.max(1, p.w)} height={Math.max(1, p.h)} fill={`url(#${id}face)`} rx="1.5" />
          {p.marco && p.w > 14 && p.h > 14 && <rect x={R(p.x + 70 * g.k, p.w - 140 * g.k)} y={p.y + 70 * g.k} width={Math.max(1, p.w - 140 * g.k)} height={Math.max(1, p.h - 140 * g.k)} fill="#000" fillOpacity=".05" stroke={line} strokeWidth=".8" />}
          {p.liso ? null : p.kind === 'drawer'
            ? (() => { const hw = Math.min(40, p.w / 2), hx = R(p.x + p.w / 2 - hw / 2, hw), hy = p.y + Math.min(9, p.h / 3); return <><rect x={hx + 1} y={hy + 1.6} width={hw} height="3.6" rx="1.8" fill="#000" opacity=".3" /><rect x={hx} y={hy} width={hw} height="3.6" rx="1.8" fill={dark ? '#d7dadd' : '#8d9399'} stroke={dark ? '#fff' : '#5f656b'} strokeWidth=".5" /></> })()
            : (() => { const hh = Math.min(36, p.h / 3), hx = R(i % 2 ? p.x + 5 : p.x + p.w - 8.6, 3.6), hy = p.y + (p.h > 320 * g.k * 3 ? p.h * 0.45 : p.h / 2) - hh / 2; return <><rect x={hx + 1.2} y={hy + 1.2} width="3.6" height={hh} rx="1.8" fill="#000" opacity=".3" /><rect x={hx} y={hy} width="3.6" height={hh} rx="1.8" fill={dark ? '#d7dadd' : '#8d9399'} stroke={dark ? '#fff' : '#5f656b'} strokeWidth=".5" /></> })()}
        </g>
      ))}
      {/* Canto del frente: una línea de luz arriba para que se note el grosor del tablero. */}
      <rect x={R(x0, w)} y={y0} width={w} height="1.4" fill="#fff" opacity=".5" />
      {/* Medidas. */}
      <g stroke={cota} strokeWidth=".8" fill="none">
        <path d={`M${X(x0)} ${base + 12}H${X(x0 + w)}M${X(x0)} ${base + 8}v8M${X(x0 + w)} ${base + 8}v8`} />
        <path d={`M${X(x0 - 12)} ${y0}V${base}M${X(x0 - 16)} ${y0}H${X(x0 - 8)}M${X(x0 - 16)} ${base}H${X(x0 - 8)}`} />
        {g.lh > 0 && <path d={`M${X(x0 - 16)} ${abajo}H${X(x0 - 8)}M${X(x0 - 34)} ${y0}V${base}M${X(x0 - 38)} ${y0}H${X(x0 - 30)}M${X(x0 - 38)} ${base}H${X(x0 - 30)}`} />}
        <path d={`M${X(x0 + w + 7)} ${base + 5}L${X(x0 + w + dx + 7)} ${base - dy + 5}`} />
      </g>
      <g fontSize="10" fill="#4e4a43" fontFamily="system-ui, sans-serif" fontWeight="600">
        <text x={X(x0 + w / 2)} y={base + 25} textAnchor="middle">{cm(dims[0])}</text>
        <text x={X(x0 - 17)} y={y0 + h / 2 - aparta} textAnchor="middle" transform={`rotate(${flip ? 90 : -90} ${X(x0 - 17)} ${y0 + h / 2 - aparta})`}>{cm(dims[1])}</text>
        {g.lh > 0 && ([[17, abajo + g.lh / 2 + aparta, dims[3]], [39, (y0 + base) / 2, dims[1] + dims[3]]] as const).map(([dx, y, mm]) => <text key={dx} x={X(x0 - dx)} y={y} textAnchor="middle" transform={`rotate(${flip ? 90 : -90} ${X(x0 - dx)} ${y})`}>{cm(mm)}</text>)}
        {dims[2] > 60 && <text x={X(x0 + w + dx / 2 + 12)} y={base - dy / 2 + 16} textAnchor={flip ? 'end' : 'start'}>{cm(dims[2])}</text>}
      </g>
      <text x={vw / 2} y={vh - 20} textAnchor="middle" fontSize="10.5" fill="#4e4a43" fontFamily="system-ui, sans-serif">{title.length > 44 ? `${title.slice(0, 43)}…` : title} · {color}</text>
      <text x={vw / 2} y={vh - 7} textAnchor="middle" fontSize="9" fill="#857f74" fontFamily="system-ui, sans-serif">{business}</text>
    </svg>
  )
}

/**
 * Vista 3D sencilla del mueble (isométrica) con su color, puertas, cajones, huecos y medidas, para mandarla al cliente
 * junto con la cotización. Medidas en mm.
 */
export default function Furniture3D({ width, height, depth, doors, drawers, title, business, front, toe = 0, patas = 0 }: Props) {
  const [color, setColor] = useState('Blanco')
  const [flip, setFlip] = useState(false)
  const [person, setPerson] = useState(true)
  const [msg, setMsg] = useState('')
  const svg = useRef<SVGSVGElement>(null)
  const other = useRef<SVGSVGElement>(null)
  const g = useMemo(() => geometry(width, height, depth, doors, drawers, front, toe, person, patas), [width, height, depth, doors, drawers, front, toe, person, patas])
  const dims: [number, number, number, number] = [width, height, depth, patas]

  async function raster(el: SVGSVGElement): Promise<HTMLImageElement> {
    const copy = el.cloneNode(true) as SVGSVGElement
    copy.removeAttribute('style')
    const img = new Image()
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad })
    return img
  }
  async function save(both: boolean) {
    const els = [svg.current, both ? other.current : null].filter((e): e is SVGSVGElement => !!e)
    if (!els.length) return
    try {
      const imgs = await Promise.all(els.map(raster))
      const S = 3, canvas = document.createElement('canvas')
      canvas.width = g.vw * S * imgs.length
      canvas.height = g.vh * S
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      imgs.forEach((img, i) => ctx.drawImage(img, i * g.vw * S, 0, g.vw * S, g.vh * S))
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
      if (!blob) return
      const name = `${title.replace(/[^\w\sáéíóúñ-]/gi, '').trim().replace(/\s+/g, '-') || 'mueble'}-3d.png`
      if (canShareFiles()) await shareFile(new File([blob], name, { type: 'image/png' }), title, `${title} · ${business}`).catch(() => downloadBlob(blob, name))
      else await downloadBlob(blob, name)
      setMsg(both ? 'Imagen con las 2 vistas lista.' : 'Imagen lista.')
    } catch { setMsg('No se pudo armar la imagen. Vuelve a intentar.') }
  }

  return (
    <section className="card form furniture-3d">
      <h2><Box className="i-inline" size={20} aria-hidden /> Vista 3D</h2>
      <Draw id="f3a" flip={flip} g={g} color={color} title={title} business={business} dims={dims} person={person} svgRef={svg} />
      <Draw id="f3b" flip={!flip} g={g} color={color} title={title} business={business} dims={dims} person={person} svgRef={other} hidden />
      <div className="chips wrap" role="group" aria-label="Color">
        {Object.keys(COLORS).map((c) => <button key={c} type="button" className={`chip ${color === c ? 'on' : ''}`} aria-pressed={color === c} onClick={() => setColor(c)}><span className="swatch" style={{ background: COLORS[c][0] }} />{c}</button>)}
      </div>
      <label className="check"><input type="checkbox" checked={person} onChange={(e) => setPerson(e.target.checked)} /> Poner una persona al lado (para ver el tamaño)</label>
      <div className="quick">
        <button type="button" className="btn ghost" onClick={() => setFlip(!flip)}>Girar</button>
        <button type="button" className="btn primary" onClick={() => void save(false)}>Mandar imagen</button>
      </div>
      <button type="button" className="btn ghost" onClick={() => void save(true)}>Mandar las 2 vistas juntas</button>
      <small className="muted">Vista aproximada para que el cliente se imagine el mueble; las medidas y piezas exactas están en el despiece.</small>
      {msg && <p className="success" role="status">{msg}</p>}
    </section>
  )
}
