// Dibuja el mueble en el servidor, donde no hay pantalla ni WebGL: las mismas cajas del 3D, con luz, profundidad y orillas.
import type { Box } from '../data/design'
import type { Dibujo } from '../ui/cliente3D'

type V3 = [number, number, number]
export type Lienzo = { ancho: number; alto: number; /** Rojo, verde y azul por punto. */ rgb: Uint8Array }

const COLOR: Partial<Record<Box['role'], string>> = { fondo: '#cfc9bd', tubo: '#a9adb1', cubierta: '#d8d4cc', aparato: '#c9cdd1', tarja: '#b4b9bd', parrilla: '#26272a', pared: '#ece9e2', piso: '#dedbd2', vidrio: '#b9d2de', ref: '#bdb8ae', colchon: '#f7f6f2', tela: '#7d8a96', madera: '#9a7451' }
const FONDO: V3 = [243, 242, 238]
const rgbDe = (hex: string): V3 => { const n = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0xc49a6c; return [n >> 16, (n >> 8) & 255, n & 255] }
const resta = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const punto = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const uno = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/** Las seis caras de una caja: hacia dónde ve y sus cuatro esquinas (0/1 en ancho, alto y fondo), en orden. */
const CARAS: { n: V3; e: V3[] }[] = [
  { n: [0, 0, 1], e: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] }, { n: [0, 0, -1], e: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] },
  { n: [1, 0, 0], e: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] }, { n: [-1, 0, 0], e: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], e: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] }, { n: [0, -1, 0], e: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
]
const LUZ = uno([0.42, 0.75, 0.85])

/** La jaladera de una puerta o cajón, como caja pegada a su frente. */
function jaladera(b: Box): Box | undefined {
  const f = b.face ?? '+z', lado = f === '+z' || f === '-z', fw = lado ? b.w : b.d
  if (fw < 120 || b.h < 60 || b.jala?.k === 'gola' || b.jala?.k === 'ninguna') return undefined
  const acostada = b.drawer || fw > b.h, largo = Math.min(160, (acostada ? fw : b.h) * 0.5), g = 12, orilla = Math.min(45, fw * 0.15)
  // Visto de frente: la jaladera va del lado contrario a las bisagras. Viendo hacia atrás o a la derecha, el ancho corre al revés.
  const alReves = f === '-z' || f === '+x', derecha = (b.hinge !== 'r') !== alReves
  const a0 = acostada ? (fw - largo) / 2 : derecha ? fw - orilla - g : orilla
  const arribaDeTodo = b.y > 1200, y0 = acostada ? b.y + b.h - Math.min(50, b.h / 2) : b.h > 1300 ? Math.max(b.y + 60, Math.min(b.y + b.h - largo - 60, 1000)) : arribaDeTodo ? b.y + 50 : b.y + b.h - largo - 50
  const w = acostada ? largo : g, h = acostada ? g : largo, sale = 24
  const caja = lado ? { x: b.x + a0, w, z: f === '+z' ? b.z + b.d : b.z - sale, d: sale } : { z: b.z + a0, d: w, x: f === '+x' ? b.x + b.w : b.x - sale, w: sale }
  return { name: 'Jaladera', role: 'tubo', y: y0, h, ...caja }
}

export function pinta(d: Dibujo, color: string, ancho = 1000, alto = 1000): Lienzo {
  // Se pinta al doble y se reduce: así las orillas no salen en escalera.
  const A = ancho * 2, L = alto * 2, img = new Uint8Array(A * L * 3), hondo = new Float32Array(A * L).fill(Infinity)
  for (let i = 0; i < A * L; i++) img.set(FONDO, i * 3)

  const muros = d.boxes.filter((b) => b.role === 'pared' && b.face), va = (f: string) => muros.filter((b) => b.face === f).length
  const nx = va('+x') - va('-x'), nz = va('+z') - va('-z') || (nx ? 0 : 1)
  const dir = uno(d.view === 'cocina' ? [Math.sign(nx) * 0.75 + Math.sign(nz) * 0.35, 0.6, Math.sign(nz) - Math.sign(nx) * 0.35] : [0.45, 0.22, 1])
  const cosas = d.boxes.flatMap((b) => {
    if (b.role === 'pared' && b.face && punto(dir, b.face === '+z' ? [0, 0, 1] : b.face === '-z' ? [0, 0, -1] : b.face === '+x' ? [1, 0, 0] : [-1, 0, 0]) < 0) return []
    const j = b.role === 'frente' && !b.acc && d.handle !== 'ninguna' && b.corre == null ? jaladera(b) : undefined
    return j ? [b, j] : [b]
  })
  if (!cosas.length) cosas.push({ name: '', role: 'casco', x: 0, y: 0, z: 0, w: d.W, h: d.H, d: d.D })

  // La cámara: primero se mide todo desde lejos y luego se acomoda para que quepa con un margen.
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]
  for (const b of cosas) [[b.x, b.w], [b.y, b.h], [b.z, b.d]].forEach(([p, m], i) => { lo[i] = Math.min(lo[i], p); hi[i] = Math.max(hi[i], p + m) })
  const centro: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], grande = Math.hypot(...resta(hi, lo))
  const ojo: V3 = [centro[0] + dir[0] * grande * 2.4, centro[1] + dir[1] * grande * 2.4, centro[2] + dir[2] * grande * 2.4]
  const der = uno(cruz([0, 1, 0], dir)), sube = cruz(dir, der)
  const ver = (p: V3): V3 => { const q = resta(p, ojo), z = -punto(q, dir); return [punto(q, der) / z, punto(q, sube) / z, z] }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const b of cosas) for (const c of CARAS) for (const e of c.e) { const [x, y] = ver([b.x + e[0] * b.w, b.y + e[1] * b.h, b.z + e[2] * b.d]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const esc = Math.min((A * 0.88) / (x1 - x0), (L * 0.88) / (y1 - y0)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const enHoja = (p: V3): V3 => { const [x, y, z] = ver(p); return [A / 2 + (x - cx) * esc, L / 2 - (y - cy) * esc, 1 / z] }

  const triangulo = (a: V3, b: V3, c: V3, [r, g, z]: V3) => {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (Math.abs(area) < 1e-6) return
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(L - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(A - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); x++) {
      const px = x + 0.5, py = y + 0.5, u = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area, v = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area, w = 1 - u - v
      if (u < 0 || v < 0 || w < 0) continue
      const lejos = 1 / (u * a[2] + v * b[2] + w * c[2]), i = y * A + x
      if (lejos >= hondo[i]) continue
      hondo[i] = lejos; img[i * 3] = r; img[i * 3 + 1] = g; img[i * 3 + 2] = z
    }
  }
  /** Las orillas de cada tabla: con ellas se distinguen puertas y cajones del mismo color. */
  const raya = (a: V3, b: V3) => {
    const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))) || 1
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = Math.round(a[0] + (b[0] - a[0]) * t), y = Math.round(a[1] + (b[1] - a[1]) * t), lejos = 1 / (a[2] + (b[2] - a[2]) * t)
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) {
        const X = x + dx, Y = y + dy, i = Y * A + X
        if (X < 0 || Y < 0 || X >= A || Y >= L || lejos > hondo[i] + 6 || raro[i]) continue
        raro[i] = 1; for (let c = 0; c < 3; c++) img[i * 3 + c] *= 0.62
      }
    }
  }
  const raro = new Uint8Array(A * L), cuerpo = rgbDe(color), rayas: [V3, V3][] = []
  for (const b of cosas) {
    const suyo = b.tono?.hex ? rgbDe(b.tono.hex) : b.role === 'cubierta' && d.counterColor ? rgbDe(d.counterColor) : COLOR[b.role] ? rgbDe(COLOR[b.role]!) : cuerpo
    for (const c of CARAS) {
      const es = c.e.map((e): V3 => [b.x + e[0] * b.w, b.y + e[1] * b.h, b.z + e[2] * b.d])
      if (punto(c.n, resta(ojo, es[0])) <= 0) continue
      const luz = 0.62 + 0.42 * Math.max(0, punto(c.n, LUZ)), q = es.map(enHoja)
      const tinta: V3 = [Math.min(255, suyo[0] * luz), Math.min(255, suyo[1] * luz), Math.min(255, suyo[2] * luz)]
      triangulo(q[0], q[1], q[2], tinta); triangulo(q[0], q[2], q[3], tinta)
      if (b.role !== 'pared' && b.role !== 'piso') q.forEach((p, i) => rayas.push([p, q[(i + 1) % 4]]))
    }
  }
  for (const [a, b] of rayas) raya(a, b)

  const rgb = new Uint8Array(ancho * alto * 3)
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) for (let c = 0; c < 3; c++) {
    const i = (y * 2 * A + x * 2) * 3 + c
    rgb[(y * ancho + x) * 3 + c] = (img[i] + img[i + 3] + img[i + A * 3] + img[i + A * 3 + 3]) / 4
  }
  return { ancho, alto, rgb }
}
