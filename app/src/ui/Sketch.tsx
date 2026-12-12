import { useId, useRef, useState, type ReactNode } from 'react'
import { specTitle, type CutSpec } from '../data/cutlist'
import { sketch, type Shape, type Sketch as SketchData } from '../data/sketch'
import { canShareFiles, downloadBlob, shareFile } from './share'

// Colores fijos (no variables CSS): el mismo dibujo se convierte en imagen para compartir.
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
const INK = '#1c1c1e'
const GARMENTS = ['#aebfd0', '#d9b7a6', '#b9c9b4', '#d8cfa8']

/** Boceto 2D de frente del mueble, con sus medidas. Se puede compartir como imagen. */
export default function Sketch({ spec, drawing, share = true }: { spec?: CutSpec; /** Un boceto ya armado (muebles que no salen del despiece normal). */ drawing?: { title: string; sketch: SketchData }; share?: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  const [msg, setMsg] = useState('')
  const gid = useId().replace(/[^a-zA-Z0-9]/g, '')
  if (!drawing && !(spec && spec.largo > 0 && spec.alto > 0)) return null
  const sk = drawing ? drawing.sketch : sketch(spec!)
  const { w: W, h: H } = sk
  const tapiz = !!sk.tapiz
  // Letra y márgenes proporcionales al mueble, para que se lea igual en un escritorio que en una cocina de 4 m.
  const fs = Math.max(W, H * 1.4) / 27
  const sw = fs / 13
  const person = !tapiz && !sk.front && H >= 180
  const fw = sk.front?.w ?? W
  const hasTop = sk.shapes.some((h) => h.t === 'text' && h.role === 'note' && h.y < 0)
  const pad = { l: fs * 4.4, r: person ? fs * 1.6 + 46 : fs * 1.6, t: fs * (hasTop ? 3 : 1.6), b: fs * 6 }
  // Las notas van en pastillas, en los renglones que hagan falta.
  const fullW = W + pad.l + pad.r
  const chips = sk.notes.map((n) => ({ n, w: n.length * fs * 0.41 + fs * 1.3 }))
  const rows: (typeof chips)[] = [[]]
  let acc = 0
  for (const c of chips) {
    if (acc + c.w > fullW - fs * 1.2 && rows[rows.length - 1].length) { rows.push([]); acc = 0 }
    rows[rows.length - 1].push(c)
    acc += c.w + fs * 0.4
  }
  const vb = { x: -pad.l, y: -pad.t, w: fullW, h: H + pad.t + pad.b + fs * 1.9 * (rows.length - 1) }
  const u = (k: string) => `url(#${gid}${k})`
  const dims = sk.shapes.filter((h): h is Extract<Shape, { t: 'text' }> => h.t === 'text' && h.role === 'dim')
  const dim = (key: string, x1: number, y1: number, x2: number, y2: number, label: string) => {
    const vert = x1 === x2, a = fs * 0.42, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, w = label.length * fs * 0.56 + fs * 0.9, hh = fs * 1.5
    return (
      <g key={key}>
        <path d={vert ? `M${x1 - fs * 0.5} ${y1}h${fs}M${x1 - fs * 0.5} ${y2}h${fs}M${x1} ${y1}V${y2}` : `M${x1} ${y1 - fs * 0.5}v${fs}M${x2} ${y1 - fs * 0.5}v${fs}M${x1} ${y1}H${x2}`} stroke={INK} strokeWidth={sw * 0.8} fill="none" />
        <path d={vert ? `M${x1} ${y1}l${-a * 0.55} ${a}h${a * 1.1}zM${x1} ${y2}l${-a * 0.55} ${-a}h${a * 1.1}z` : `M${x1} ${y1}l${a} ${-a * 0.55}v${a * 1.1}zM${x2} ${y1}l${-a} ${-a * 0.55}v${a * 1.1}z`} fill={INK} />
        <g transform={vert ? `rotate(-90 ${cx} ${cy})` : undefined}>
          <rect x={cx - w / 2} y={cy - hh / 2} width={w} height={hh} rx={hh / 2} fill={INK} />
          <text x={cx} y={cy} fontFamily={FONT} fontSize={fs * 0.92} fontWeight={700} fill="#fff" textAnchor="middle" dominantBaseline="central">{label}</text>
        </g>
      </g>
    )
  }
  const tubes = sk.shapes.filter((h) => h.t === 'line' && h.role === 'tube')
  const drawn: ReactNode[] = sk.shapes.map((h, i) => {
    if (h.t === 'poly') {
      const d = `M${h.pts.map((p) => p.join(' ')).join('L')}Z`
      const xs = h.pts.map((p) => p[0]), ys = h.pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
      return (
        <g key={i}>
          <path d={d} fill={h.role === 'side' ? '#c9b189' : h.role === 'cap' ? '#f5ecd9' : h.role === 'frame' ? u('wood') : h.role === 'mirror' ? u('glass') : '#ffffff'} stroke={h.role === 'mirror' ? '#9fb0ba' : h.role === 'sink' ? '#aeb4bb' : '#8b7654'} strokeWidth={sw * 0.8} strokeLinejoin="round" />
          {h.role === 'mirror' && [0.56, 0.66].map((k) => <line key={k} x1={x0 + (x1 - x0) * k} y1={y0 + (y1 - y0) * 0.5} x2={x0 + (x1 - x0) * (k + 0.18)} y2={y0 + (y1 - y0) * 0.12} stroke="#ffffff" strokeWidth={sw * 2.2} strokeLinecap="round" opacity={0.6} />)}
        </g>
      )
    }
    if (h.t === 'rect') {
      if (h.role === 'ghost') return <rect key={i} x={h.x} y={h.y} width={h.w} height={h.h} rx={0.6} fill="none" stroke="#a1a1aa" strokeWidth={sw * 0.8} strokeDasharray={`${sw * 5} ${sw * 4}`} />
      const front = h.role === 'door' || h.role === 'drawer'
      const fabric = tapiz && h.role === 'drawer'
      const fill = h.role === 'body' ? u('in') : h.role === 'zoclo' ? '#2c2c2e' : h.role === 'top' ? u('walnut') : fabric ? u('fab') : u('wood')
      return (
        <g key={i}>
          <rect x={h.x} y={h.y} width={h.w} height={h.h} rx={fabric ? Math.min(4.5, h.h / 3) : tapiz ? 1.2 : front ? 0.9 : 0.3} fill={fill} stroke={fabric ? '#8d9a96' : h.role === 'zoclo' ? '#2c2c2e' : h.role === 'body' ? '#b4ab9b' : '#8b7654'} strokeWidth={h.role === 'body' ? sw * 1.3 : sw * 0.8} filter={front || tapiz ? u('ds') : undefined} />
          {front && !tapiz && h.w > 12 && h.h > 8 && [1, 2].map((k) => <path key={k} d={`M${h.x + 2} ${h.y + (h.h * k) / 3}q${h.w / 4} -1.2 ${h.w / 2 - 2} 0t${h.w / 2 - 2} 0`} fill="none" stroke="#b99f73" strokeWidth={sw * 0.5} opacity={0.45} />)}
        </g>
      )
    }
    if (h.t === 'line') {
      if (h.role === 'handle') return tapiz ? <circle key={i} cx={(h.x1 + h.x2) / 2} cy={h.y1} r={0.95} fill="#97a5a1" stroke="#73807c" strokeWidth={sw * 0.4} /> : <line key={i} x1={h.x1} y1={h.y1} x2={h.x2} y2={h.y2} stroke={INK} strokeWidth={sw * 2.4} strokeLinecap="round" />
      if (h.role === 'tube') {
        // Tubo cromado con ropa colgada, para que el cliente entienda el espacio.
        const t = tubes.indexOf(h), len = h.x2 - h.x1, n = Math.max(1, Math.floor(len / 11))
        return (
          <g key={i}>
            <line x1={h.x1} y1={h.y1} x2={h.x2} y2={h.y2} stroke="#8f969d" strokeWidth={2.4} strokeLinecap="round" />
            <line x1={h.x1} y1={h.y1 - 0.5} x2={h.x2} y2={h.y1 - 0.5} stroke="#eef0f2" strokeWidth={0.7} strokeLinecap="round" />
            {Array.from({ length: n }, (_, k) => {
              const cx = h.x1 + (len * (k + 0.5)) / n, gw = Math.min(9, len / n - 1.5), gh = Math.min(t % 2 ? 44 : 62 + ((k * 7) % 3) * 8, Math.max(10, H - h.y1 - 14))
              return (
                <g key={k}>
                  <path d={`M${cx} ${h.y1}v3.5l${-gw / 2} 4h${gw}l${-gw / 2} -4`} fill="none" stroke="#6b7280" strokeWidth={sw * 0.6} />
                  <rect x={cx - gw / 2} y={h.y1 + 7.5} width={gw} height={gh} rx={1.6} fill={GARMENTS[(k + t) % 4]} opacity={0.92} />
                </g>
              )
            })}
          </g>
        )
      }
      return <line key={i} x1={h.x1} y1={h.y1} x2={h.x2} y2={h.y2} stroke={h.role === 'shelf' ? '#cdbd9d' : '#b4ab9b'} strokeWidth={h.role === 'shelf' ? 1.7 : sw} />
    }
    if (h.role === 'dim') return null
    const top = h.y < 0, half = top ? parseFloat(h.text) / 2 : 0
    return (
      <g key={i}>
        <text x={h.x} y={top ? -fs * 1.05 : h.y} fontFamily={FONT} fontSize={fs * 0.74} fontWeight={600} fill="#6e6e73" textAnchor="middle">{top && /^[\d.]+$/.test(h.text) ? `${h.text} cm` : h.text}</text>
        {half > 0 && <path d={`M${h.x - half + 1} ${-fs * 0.55}v${fs * 0.3}M${h.x + half - 1} ${-fs * 0.55}v${fs * 0.3}M${h.x - half + 1} ${-fs * 0.4}H${h.x + half - 1}`} stroke="#a1a1aa" strokeWidth={sw * 0.6} fill="none" />}
      </g>
    )
  })
  const px = W + fs * 1.2 + 22
  const title = drawing ? drawing.title : specTitle(spec!)

  async function toPng(): Promise<Blob> {
    const W = 1200
    const Hpx = Math.round((W * vb.h) / vb.w)
    // La copia lleva tamaño en pixeles: sin él algunos navegadores no la dibujan.
    const svg = ref.current!.cloneNode(true) as SVGSVGElement
    svg.setAttribute('width', String(W))
    svg.setAttribute('height', String(Hpx))
    const xml = new XMLSerializer().serializeToString(svg)
    const img = new Image()
    await new Promise<void>((ok, bad) => {
      img.onload = () => ok()
      img.onerror = () => bad(new Error('No se pudo generar la imagen'))
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`
    })
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = Hpx
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return new Promise((ok, bad) => canvas.toBlob((b) => (b ? ok(b) : bad(new Error('No se pudo generar la imagen'))), 'image/png'))
  }

  async function send() {
    setMsg('')
    try {
      const blob = await toPng()
      const name = spec ? `boceto-${spec.kind}-${spec.largo}x${spec.alto}.png` : `boceto-${Math.round(sk.w)}x${Math.round(sk.h)}.png`
      if (canShareFiles()) await shareFile(new File([blob], name, { type: 'image/png' }), 'Boceto', title)
      else if (await downloadBlob(blob, name)) setMsg('Imagen descargada.')
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return
      setMsg(e instanceof Error ? e.message : 'No se pudo generar la imagen')
    }
  }

  return (
    <figure className="sketch">
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="img" aria-label={`Boceto de frente: ${title}. ${sk.notes.join(', ')}`}>
        <defs>
          <linearGradient id={`${gid}wall`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fafafc" /><stop offset="1" stopColor="#f1f1f5" /></linearGradient>
          <linearGradient id={`${gid}wood`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#eedfc4" /><stop offset="1" stopColor="#dfc9a3" /></linearGradient>
          <linearGradient id={`${gid}walnut`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a9784f" /><stop offset="1" stopColor="#85593a" /></linearGradient>
          <linearGradient id={`${gid}in`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#e9e4da" /><stop offset="1" stopColor="#f8f6f1" /></linearGradient>
          <linearGradient id={`${gid}glass`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#eef4f7" /><stop offset="1" stopColor="#c6d5dd" /></linearGradient>
          <linearGradient id={`${gid}fab`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dfe5e3" /><stop offset="1" stopColor="#c3ceca" /></linearGradient>
          <filter id={`${gid}sh`} x="-20%" y="-300%" width="140%" height="700%"><feGaussianBlur stdDeviation={fs * 0.35} /></filter>
          <filter id={`${gid}ds`} x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy={fs * 0.08} stdDeviation={fs * 0.08} floodColor="#3a2f1e" floodOpacity="0.28" /></filter>
        </defs>
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="#ffffff" />
        <rect x={vb.x + fs * 0.4} y={vb.y + fs * 0.4} width={vb.w - fs * 0.8} height={H + pad.t + fs * 0.5} rx={fs * 0.9} fill={u('wall')} />
        <ellipse cx={fw / 2} cy={H + fs * 0.15} rx={fw * 0.53} ry={fs * 0.45} fill="#000" opacity={0.16} filter={u('sh')} />
        <line x1={vb.x + fs * 1.2} y1={H} x2={vb.x + vb.w - fs * 1.2} y2={H} stroke="#c9c9d1" strokeWidth={sw} />
        {drawn}
        {dims[0] && dim('dw', 0, H + fs * 1.7, fw, H + fs * 1.7, dims[0].text)}
        {dims[1] && dim('dh', -fs * 1.9, sk.front?.y1 ?? 0, -fs * 1.9, sk.front?.y2 ?? H, dims[1].text)}
        {person && (
          <g fill="#c9c9d1">
            <circle cx={px} cy={H - 153} r={11} /><rect x={px - 17} y={H - 138} width={34} height={64} rx={9} />
            <rect x={px - 16} y={H - 80} width={14} height={80} rx={6} /><rect x={px + 2} y={H - 80} width={14} height={80} rx={6} />
            <rect x={px - 26} y={H - 136} width={9} height={58} rx={4.5} /><rect x={px + 17} y={H - 136} width={9} height={58} rx={4.5} />
            <text x={px} y={H - 170} fontFamily={FONT} fontSize={fs * 0.66} fontWeight={600} fill="#8e8e93" textAnchor="middle">1.65 m</text>
          </g>
        )}
        {rows.map((r, ri) => {
          let x = vb.x + vb.w / 2 - (r.reduce((t, c) => t + c.w + fs * 0.4, -fs * 0.4)) / 2
          const y = H + fs * 3.3 + ri * fs * 1.9
          return r.map((c) => {
            const x0 = x
            x += c.w + fs * 0.4
            return (
              <g key={c.n}>
                <rect x={x0} y={y} width={c.w} height={fs * 1.5} rx={fs * 0.75} fill="#f2f2f7" />
                <text x={x0 + c.w / 2} y={y + fs * 0.77} fontFamily={FONT} fontSize={fs * 0.72} fontWeight={600} fill="#48484a" textAnchor="middle" dominantBaseline="central">{c.n}</text>
              </g>
            )
          })
        })}
      </svg>
      <figcaption>
        <small className="muted">Boceto de muestra, visto de frente.</small>
        {share && <button type="button" className="btn small ghost" onClick={() => void send()}>Compartir boceto</button>}
      </figcaption>
      {msg && <p className="success" role="status">{msg}</p>}
    </figure>
  )
}
