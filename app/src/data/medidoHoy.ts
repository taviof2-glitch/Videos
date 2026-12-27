// Las piezas de lo que se cotiza por medidas con las reglas de hoy (`tv: 5`): salen del mismo mueble que se arma en 3D, para que el despiece y el
// dibujo digan lo mismo. Se conecta a `cutList` al cargarse; si con esas medidas no se puede armar, `cutList` usa sus cuentas de siempre.
import { acomodoDe, buildBase, defaultOpts, templateOf, type BaseState } from './bases'
import { DEFAULT_SPECS, KIND_LABEL, type CutSpec, type Piece } from './cutlist'
import { DESIGN_KEY } from './design'
import { piezasDeHoy } from './piezasDeHoy'
import { DEFAULT_CONFIG } from './quoter'
import { armaDiseno, porDentro } from './toDesign'
import { closetPorMedidas } from './toDesign/closetsCotizados'
import { armando } from './toDesign/comun'
import { muebleMedido } from './toDesign/medidos'

/** Los nombres con que el taller conoce esas piezas en lo cotizado por medidas. */
const NOMBRE: Record<string, string> = { 'Tapa de cajón': 'Frente de cajón', 'Frente y contrafrente de cajón': 'Frente y trasera de caja', 'Hoja corrediza': 'Puerta corrediza' }

function mueble(s: CutSpec): BaseState | undefined {
  const c = s.corr, cfg = { ...DEFAULT_CONFIG, ...(c && { corrAlto: c.alto, corrAncho: c.ancho, corrRiel: c.riel }) }
  if (s.kind === 'closet') { const d = closetPorMedidas(s, cfg, { suave: true, tv: 5 }); return 'no' in d ? undefined : d.base }
  if (s.kind === 'escritorio' || !(s.kind in DEFAULT_SPECS)) return undefined
  const esp = s.grosor || 15, opts: BaseState['opts'] = { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), esp, tv: 5, ...(s.sinFondo && { fondo: 'ninguno' as const }) }, a = armando(porDentro(opts), () => muebleMedido(s, esp))
  return armaDiseno(a, { key: `cot_${s.kind}`, nombre: KIND_LABEL[s.kind], values: { ancho: a.mide!.ancho }, opts, mide: a.mide! })
}

const hechas = new Map<string, Piece[] | undefined>()
function piezas(s: CutSpec): Piece[] | undefined {
  const { cobrado: _c, ...que } = s, k = JSON.stringify(que)
  if (hechas.has(k)) return hechas.get(k)?.map((p) => ({ ...p }))
  const b = s.largo > 0 && s.alto > 0 && s.fondo > 0 ? mueble(s) : undefined, L = b && acomodoDe(b)
  let out: Piece[] | undefined
  if (b && L?.ok && !L.faltas.length) {
    const cm = (x: number) => Math.round(x) / 10
    out = buildBase(b, DEFAULT_CONFIG).pieces.map((p) => ({ name: NOMBRE[p.n] ?? p.n, qty: p.q, largo: cm(Math.max(p.l, p.a)), ancho: cm(Math.min(p.l, p.a)), material: p.mdf ? 'fondo' : 'melamina', e: p.e, ...(p.dentro && { dentro: true as const }) }))
    for (const t of L.boxes.filter((x) => x.role === 'tubo')) out.push({ name: 'Tubo para colgar', qty: 1, largo: cm(t.w - 5), ancho: 0, material: 'tubo' })
    // Los tubos iguales van en un solo renglón.
    out = out.reduce<Piece[]>((a, p) => { const ya = a.find((x) => x.material === 'tubo' && p.material === 'tubo' && x.largo === p.largo); if (ya) ya.qty += p.qty; else a.push(p); return a }, [])
  }
  if (hechas.size > 80) hechas.clear()
  hechas.set(k, out)
  return out?.map((p) => ({ ...p }))
}
piezasDeHoy.arma = piezas
