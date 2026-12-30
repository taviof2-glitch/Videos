// Los dibujos en 3D de los accesorios y de las jaladeras. Formas simples y propias, sin marcas: cada uno son dos o tres mallas
// (una por material) para que un mueble con muchos no se haga lento. Todo en mm adentro de este archivo; las mallas salen en metros.
import type * as THREE from 'three'
import { jalaDe, type Jala } from '../data/accesorios'
import type { Box } from '../data/design'

type T3 = typeof THREE
type V3 = [number, number, number]
export type Mats = Record<'mat' | 'front' | 'back' | 'metal' | 'counter' | 'steel' | 'cook' | 'glass' | 'white' | 'fabric' | 'wood' | 'dark', THREE.Material>
type Mat = keyof Mats | 'espejo' | 'brillo' | 'luz' | 'halo' | 'piel' | 'color' | 'copa'
/** Lo que se mueve al abrir: sale jalando (mm) o gira sobre x o y. */
type Movil = { sale?: number; rx?: number; ry?: number; /** Dónde está su eje, desde el centro de la caja (mm). */ eje?: V3 }
type Lote = [Mat, THREE.BufferGeometry][]
type Hecho = { fijo: Lote; movil: Lote; m?: Movil }

// Lo que ya se armó con esos materiales: diez cajones con la misma jaladera usan la misma malla. Se va junto con ellos.
const hechos = new WeakMap<Mats, { formas: Map<string, Hecho>; mats: Partial<Record<Mat, THREE.Material>> }>()
const guardado = (m: Mats) => { let g = hechos.get(m); if (!g) hechos.set(m, (g = { formas: new Map(), mats: {} })); return g }

/** Materiales que solo usan los accesorios; se hacen la primera vez que hacen falta. */
function material(T: T3, m: Mats, k: Mat): THREE.Material {
  if (k in m) return m[k as keyof Mats]
  const g = guardado(m).mats
  return (g[k] ??= k === 'espejo' ? new T.MeshStandardMaterial({ color: 0xd3e2ea, metalness: 0.55, roughness: 0.16 })
    : k === 'brillo' ? new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false })
    : k === 'luz' ? new T.MeshBasicMaterial({ color: 0xfff0c8, toneMapped: false })
    : k === 'halo' ? new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false })
    : k === 'piel' ? new T.MeshStandardMaterial({ color: 0x9b5a2e, roughness: 0.75 })
    : k === 'copa' ? new T.MeshStandardMaterial({ color: 0xcfe3ec, transparent: true, opacity: 0.5, roughness: 0.08, depthWrite: false })
    : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 }))
}

/** Junta piezas sueltas en una sola malla por material. */
function mesa(T: T3) {
  const lotes = new Map<Mat, { g: THREE.BufferGeometry; c?: number }[]>()
  const pon = (mt: Mat, g: THREE.BufferGeometry, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], c?: number) => {
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(1, 1, 1)))
    const l = lotes.get(mt)
    if (l) l.push({ g, c }); else lotes.set(mt, [{ g, c }])
  }
  const caja = (mt: Mat, [w, h, d]: V3, p?: V3, r?: V3, c?: number) => pon(mt, new T.BoxGeometry(w, h, d), p, r, c)
  /** Un tubo o alambre de un punto a otro; con pocos lados, que de lejos no se notan. */
  const vara = (mt: Mat, a: V3, b: V3, radio: number, lados = 6, c?: number) => {
    const A = new T.Vector3(...a), B = new T.Vector3(...b), v = B.clone().sub(A), g = new T.CylinderGeometry(radio, radio, v.length(), lados, 1, lados < 8)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()))
    pon(mt, g, A.add(B).multiplyScalar(0.5).toArray() as V3, undefined, c)
  }
  const disco = (mt: Mat, radio: number, alto: number, p: V3, r?: V3, c?: number, lados = 20, arriba = radio) => pon(mt, new T.CylinderGeometry(arriba, radio, alto, lados), p, r, c)
  const cierra = (): Lote => [...lotes].map(([mt, l]): [Mat, THREE.BufferGeometry] => {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = []
    for (const { g, c } of l) {
      const n0 = pos.length / 3, P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv'), C = g.getAttribute('color'), k = new T.Color(c ?? 0xffffff)
      for (let i = 0; i < P.count; i++) {
        pos.push(P.getX(i) / 1000, P.getY(i) / 1000, P.getZ(i) / 1000); nor.push(N.getX(i), N.getY(i), N.getZ(i)); uv.push(U?.getX(i) ?? 0, U?.getY(i) ?? 0)
        if (C) col.push(C.getX(i), C.getY(i), C.getZ(i)); else col.push(k.r, k.g, k.b)
      }
      const I = g.getIndex()
      for (let i = 0; i < (I ? I.count : P.count); i++) idx.push(n0 + (I ? I.getX(i) : i))
      g.dispose()
    }
    const G = new T.BufferGeometry(), at = (n: string, a: number[], q: number) => G.setAttribute(n, new T.Float32BufferAttribute(a, q))
    at('position', pos, 3); at('normal', nor, 3); at('uv', uv, 2)
    if (mt === 'color' || mt === 'halo') at('color', col, 3)
    G.setIndex(idx)
    return [mt, G]
  })
  return { pon, caja, vara, disco, cierra }
}
type Mesa = ReturnType<typeof mesa>

/** Arma (o repite) una forma y la entrega en un grupo. El dedo no le pega: para eso está su caja. */
function saca(T: T3, m: Mats, clave: string, dibuja: (f: Mesa, v: Mesa) => Movil | void): THREE.Group {
  const { formas } = guardado(m)
  let h = formas.get(clave)
  if (!h) { const f = mesa(T), v = mesa(T), mv = dibuja(f, v) ?? undefined; formas.set(clave, (h = { fijo: f.cierra(), movil: v.cierra(), m: mv })) }
  const g = new T.Group(), en = (to: THREE.Object3D, l: Lote) => {
    for (const [mt, geo] of l) {
      const o = new T.Mesh(geo, material(T, m, mt)), sombra = !['glass', 'copa', 'brillo', 'luz', 'halo'].includes(mt)
      o.castShadow = sombra; o.receiveShadow = sombra; o.raycast = () => {}
      if (mt === 'halo') o.renderOrder = 2
      to.add(o)
    }
  }
  en(g, h.fijo)
  if (h.m) {
    const o = new T.Group(), e = h.m.eje ?? [0, 0, 0]
    en(o, h.movil); o.position.set(e[0] / 1000, e[1] / 1000, e[2] / 1000); g.add(o)
    g.userData.movil = { o, z: o.position.z, ...h.m }
  } else en(g, h.movil)
  return g
}

/** Abre (1) o cierra (0) un accesorio. Regresa cuánto salió (m), para correr también la caja donde se toca. */
export function abreAcc(g: THREE.Group, k: number): number {
  const v = g.userData.movil as (Movil & { o: THREE.Object3D; z: number }) | undefined
  if (!v) return 0
  const s = ((v.sale ?? 0) / 1000) * k
  v.o.position.z = v.z + s; v.o.rotation.set((v.rx ?? 0) * k, (v.ry ?? 0) * k, 0)
  return s
}

// ── Partes que se repiten ──
const TARROS = [0xb65f4d, 0xd6a648, 0x7f9a6a, 0x8c6f5a, 0xe3dccd, 0x4f7186]
/** Canasta de alambre: orillas, costillas y fondo. (x, y, z) = centro de su fondo. */
function canasta(q: Mesa, x: number, y: number, z: number, w: number, h: number, d: number, paso = 46) {
  const X = w / 2 - 3, Z = d / 2 - 3, r = 2, y1 = y + 3, y2 = y + h - 3
  for (const [yy, rr] of [[y1, 2.2], [y2, 3]] as const) {
    q.vara('metal', [x - X, yy, z - Z], [x + X, yy, z - Z], rr); q.vara('metal', [x - X, yy, z + Z], [x + X, yy, z + Z], rr)
    q.vara('metal', [x - X, yy, z - Z], [x - X, yy, z + Z], rr); q.vara('metal', [x + X, yy, z - Z], [x + X, yy, z + Z], rr)
  }
  const nx = Math.max(2, Math.round((2 * X) / paso)), nz = Math.max(2, Math.round((2 * Z) / paso))
  for (let i = 0; i <= nx; i++) { const a = x - X + (2 * X * i) / nx; q.vara('metal', [a, y1, z - Z], [a, y1, z + Z], r, 4); q.vara('metal', [a, y1, z - Z], [a, y2, z - Z], r, 4); q.vara('metal', [a, y1, z + Z], [a, y2, z + Z], r, 4) }
  for (let i = 1; i < nz; i++) { const a = z - Z + (2 * Z * i) / nz; q.vara('metal', [x - X, y1, a], [x - X, y2, a], r, 4); q.vara('metal', [x + X, y1, a], [x + X, y2, a], r, 4) }
}
/** Frascos en fila a lo hondo o a lo ancho, para que se entienda para qué es. */
function frascos(q: Mesa, x: number, y: number, z: number, w: number, d: number, alto: number, radio: number, desde = 0) {
  const nx = Math.max(1, Math.floor(w / (radio * 2.35))), nz = Math.max(1, Math.floor(d / (radio * 2.35)))
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = x + (i - (nx - 1) / 2) * (w / nx), b = z + (j - (nz - 1) / 2) * (d / nz), k = i * 2 + j + desde, h = alto * (0.72 + 0.28 * ((k * 7) % 3) / 2)
    q.disco('color', radio, h * 0.84, [a, y + h * 0.42, b], undefined, TARROS[k % TARROS.length], 10)
    q.disco('dark', radio * 0.72, h * 0.16, [a, y + h * 0.92, b], undefined, undefined, 10)
  }
}
/** Rieles a los lados (o abajo) de lo que sale. */
const rieles = (q: Mesa, w: number, y: number, d: number) => { for (const s of [-1, 1]) q.caja('steel', [10, 14, d], [s * (w / 2 - 5), y, 0]) }
const sale = (d: number): Movil => ({ sale: Math.min(400, d * 0.75) })

// ── Cada accesorio, en su caja de w × h × d con el centro en 0 y viendo hacia +z ──
type Dibujo = (f: Mesa, v: Mesa, w: number, h: number, d: number, n: number, T: T3) => Movil | void
const DIBUJOS: Record<string, Dibujo> = {
  luz: (f, _, w, h, d) => { f.caja('steel', [w, h * 0.5, d], [0, h / 4, 0]); f.caja('luz', [w - 6, h * 0.5, d * 0.7], [0, -h / 4, 0]) },
  espejo: (f, _, w, h, d, _n, T) => {
    f.caja('steel', [w, h, d * 0.5], [0, 0, -d / 4]); f.caja('espejo', [w - 8, h - 8, d * 0.4], [0, 0, d * 0.2])
    // Dos rayas de luz en diagonal: se lee como espejo sin tener que reflejar el cuarto.
    const a = (w - 8) / 2, b = (h - 8) / 2, k = Math.min(a, b)
    for (const [x0, g] of [[-0.35, 0.3], [0.15, 0.12]] as const) {
      const s = new T.Shape(), x = x0 * k, y = b * 0.35
      s.moveTo(x - k * 0.45, y - k * 0.7); s.lineTo(x - k * 0.45 + g * k, y - k * 0.7); s.lineTo(x + k * 0.45 + g * k, y + k * 0.7); s.lineTo(x + k * 0.45, y + k * 0.7)
      f.pon('brillo', new T.ShapeGeometry(s), [0, 0, d * 0.45])
    }
  },
  zapatera: (f, _, w, h, d, n) => { for (let i = 0; i < n; i++) f.caja('wood', [w - 2, 15, d], [0, -h / 2 + (h * (i + 1)) / (n + 1), 0]) },
  casillero: (f, _, w, h, d, n) => {
    const e = 15, q = Math.max(1, Math.floor((h + e) / (110 + e)))
    for (let i = 1; i < q; i++) f.caja('wood', [w - 2, e, d], [0, -h / 2 + (h * i) / q, 0])
    for (let j = 1; j < n; j++) f.caja('wood', [e, h, d - 2], [-w / 2 + (w * j) / n, 0, 0])
  },
  zapatera_sale: (f, v, w, h, d, _n, T) => {
    rieles(f, w, -h / 2 + 10, d)
    const X = w / 2 - 16, Z = d / 2 - 6, y = -h / 2 + 12
    for (const s of [-1, 1]) { v.vara('metal', [s * X, y, -Z], [s * X, y, Z], 5, 8); v.vara('metal', [s * X, y + 46, -Z], [s * X, y + 6, Z], 4, 8); v.vara('metal', [s * X, y, -Z], [s * X, y + 46, -Z], 4, 8) }
    // Varas a lo ancho, más altas atrás: el zapato queda inclinado y se detiene en la de enfrente.
    for (let i = 0; i <= 6; i++) { const z = -Z + (2 * Z * i) / 6; v.vara('metal', [-X, y + 46 - (40 * i) / 6, z], [X, y + 46 - (40 * i) / 6, z], 3) }
    v.vara('metal', [-X, y + 30, Z], [X, y + 30, Z], 5, 8)
    const pares = Math.max(1, Math.floor((2 * X) / 210)), largo = Math.min(270, d * 0.6)
    for (let i = 0; i < pares; i++) for (const s of [-1, 1]) {
      const x = (i - (pares - 1) / 2) * ((2 * X) / pares) + s * 44, c = [0x2f3a45, 0x8c5a3c, 0xd9d2c4][i % 3], suela = new T.CapsuleGeometry(34, largo - 68, 3, 10).rotateX(Math.PI / 2).scale(1, 0.55, 1)
      v.pon('color', suela, [x, y + 44, 14], [0.09, 0, 0], c)
      v.pon('color', new T.CapsuleGeometry(29, largo * 0.2, 3, 10).rotateX(Math.PI / 2).scale(1, 0.95, 1), [x, y + 72, 14 - largo * 0.26], [0.09, 0, 0], c)
    }
    return sale(d)
  },
  pantalonero: (f, v, w, h, d) => {
    rieles(f, w, h / 2 - 7, d)
    const X = w / 2 - 14, Z = d / 2 - 8, y = -h / 2 + 34
    for (const s of [-1, 1]) for (const z of [-Z, Z]) v.vara('metal', [s * X, h / 2 - 8, z], [s * X, y, z], 5, 8)
    for (const s of [-1, 1]) v.vara('metal', [s * X, y, -Z], [s * X, y, Z], 5, 8)
    v.caja('dark', [w - 28, 26, 8], [0, h / 2 - 22, Z + 3])
    const n = Math.max(4, Math.round((2 * Z) / 58))
    for (let i = 0; i <= n; i++) {
      const z = -Z + (2 * Z * i) / n
      v.vara('metal', [-X, y, z], [X, y, z], 4.5, 8)
      // Un pantalón doblado en cada dos varas: solo la vuelta, lo demás cuelga abajo de su caja.
      if (i > 0 && i < n && i % 2) v.caja('color', [Math.min(230, w * 0.5), 32, 16], [(i % 4 === 1 ? -1 : 1) * w * 0.14, y - 14, z], undefined, [0x3b4a5c, 0x6b5b4b, 0x2b2d31][i % 3])
    }
    return sale(d)
  },
  corbatero: (f, v, w, h, d) => {
    f.caja('steel', [w, 12, d], [0, h / 2 - 6, 0])
    v.caja('dark', [w * 0.36, 16, d - 6], [0, h / 2 - 20, 0])
    const n = 7
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const z = -d / 2 + 34 + ((d - 68) * i) / (n - 1), a: V3 = [s * w * 0.12, h / 2 - 26, z], b: V3 = [s * (w / 2 - 5), h / 2 - 34, z]
      v.vara('metal', a, b, 2.6); v.vara('metal', b, [b[0], b[1] + 12, z], 2.6)
      if ((i + (s > 0 ? 1 : 0)) % 3 !== 2) v.caja('color', [22, h - 40, 7], [s * w * 0.3, -14, z], undefined, TARROS[(i * 2 + (s > 0 ? 1 : 0)) % TARROS.length])
    }
    v.disco('metal', 9, 10, [0, h / 2 - 20, d / 2 - 5], [Math.PI / 2, 0, 0])
    return sale(d)
  },
  percheros: (f, _, w, h, d, n, T) => {
    f.caja('wood', [w, h * 0.42, 14], [0, h * 0.12, -d / 2 + 7])
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / n, z = -d / 2 + 14
      f.disco('metal', 10, 4, [x, h * 0.12, z + 2], [Math.PI / 2, 0, 0], undefined, 14)
      f.vara('metal', [x, h * 0.16, z], [x, h * 0.42, d / 2 - 8], 3.4, 8); f.pon('metal', new T.SphereGeometry(6, 10, 8), [x, h * 0.42, d / 2 - 8])
      f.vara('metal', [x, h * 0.06, z], [x, -h * 0.26, d / 2 - 20], 3.4, 8); f.vara('metal', [x, -h * 0.26, d / 2 - 20], [x, -h * 0.12, d / 2 - 7], 3.4, 8); f.pon('metal', new T.SphereGeometry(5.5, 10, 8), [x, -h * 0.12, d / 2 - 7])
    }
  },
  perchero_fondo: (f, v, w, h, d) => {
    f.caja('steel', [w, 14, d], [0, h / 2 - 7, 0])
    const y = -h / 2 + 22, Z = d / 2 - 8
    v.vara('metal', [0, y, -Z], [0, y, Z], 7, 10); v.vara('metal', [0, y, -Z], [0, h / 2 - 10, -Z], 5, 8); v.vara('metal', [0, y, Z], [0, h / 2 - 10, Z], 5, 8)
    for (let i = 1; i < 6; i++) v.disco('dark', 10, 4, [0, y, -Z + (2 * Z * i) / 6], [Math.PI / 2, 0, 0], undefined, 12)
    v.disco('dark', 13, 7, [0, y, d / 2 - 4], [Math.PI / 2, 0, 0], undefined, 14)
    return sale(d)
  },
  tubo_baja: (f, v, w, h, d) => {
    // Dos brazos con el tubo arriba; al abrir bajan hacia el frente.
    const X = w / 2 - 12, eje: V3 = [0, -h / 2 + 90, -d / 2 + 60], L = h - 90 - 26
    for (const s of [-1, 1]) {
      f.caja('dark', [22, 170, 78], [s * (w / 2 - 11), -h / 2 + 90, -d / 2 + 60])
      v.vara('metal', [s * (X - 16), 0, 0], [s * (X - 16), L, 40], 9, 10)
      v.disco('dark', 17, 12, [s * (X - 16), 0, 0], [0, 0, Math.PI / 2])
    }
    v.vara('metal', [-X + 10, L, 40], [X - 10, L, 40], 12, 14)
    v.vara('metal', [0, L, 40], [0, L - Math.min(420, h * 0.42), 62], 6, 10); v.disco('dark', 11, 90, [0, L - Math.min(420, h * 0.42) + 20, 60], undefined, undefined, 12)
    return { rx: 1.35, eje }
  },
  cesto: (f, v, w, h, d) => {
    rieles(f, w, -h / 2 + 12, d)
    const W = w - 26, D = d - 14, H = h - 34, y = -h / 2 + 8, e = 7
    v.caja('fabric', [W, e, D], [0, y + e / 2, 0])
    for (const s of [-1, 1]) { v.caja('fabric', [e, H, D], [s * (W / 2 - e / 2), y + H / 2, 0]); v.caja('fabric', [W, H, e], [0, y + H / 2, s * (D / 2 - e / 2)]) }
    // Orilla doblada de tela clara, aro de metal y una prenda que se asoma.
    for (const s of [-1, 1]) { v.caja('white', [e + 5, 70, D + 4], [s * (W / 2 - e / 2), y + H - 34, 0]); v.caja('white', [W + 4, 70, e + 5], [0, y + H - 34, s * (D / 2 - e / 2)]) }
    for (const s of [-1, 1]) { v.vara('metal', [s * W / 2, y + H + 4, -D / 2], [s * W / 2, y + H + 4, D / 2], 5, 8); v.vara('metal', [-W / 2, y + H + 4, s * D / 2], [W / 2, y + H + 4, s * D / 2], 5, 8) }
    v.caja('color', [W * 0.7, 40, D * 0.6], [-W * 0.06, y + H - 24, D * 0.05], [0.1, 0.3, 0.06], 0x9aa7a0)
    return sale(d)
  },
  canasta: (f, v, w, h, d) => {
    rieles(f, w, h / 2 - 22, d)
    canasta(v, 0, -h / 2 + 4, 0, w - 24, h - 14, d - 8)
    v.vara('metal', [-w / 2 + 12, h / 2 - 13, d / 2 - 7], [w / 2 - 12, h / 2 - 13, d / 2 - 7], 5, 8)
    return sale(d)
  },
  joyero: (f, _, w, h, d) => {
    f.caja('fabric', [w, 8, d], [0, -h / 2 + 4, 0])
    for (const s of [-1, 1]) { f.caja('fabric', [8, h, d], [s * (w / 2 - 4), 0, 0]); f.caja('fabric', [w, h, 8], [0, 0, s * (d / 2 - 4)]) }
    // A la izquierda rollos para anillos; a la derecha, cuadros.
    const c = w * 0.42, x0 = -w / 2 + 8, zz = d - 16
    f.caja('fabric', [6, h * 0.8, zz], [x0 + c, -h * 0.1, 0])
    const r = Math.max(3, Math.round(zz / 30))
    for (let i = 0; i < r; i++) f.disco('white', Math.min(12, zz / r / 2 - 1), c - 10, [x0 + c / 2, -h / 2 + 20, -zz / 2 + (zz * (i + 0.5)) / r], [0, 0, Math.PI / 2], undefined, 10)
    const x1 = x0 + c + 6, w1 = w / 2 - 8 - x1, nx = Math.max(2, Math.round(w1 / 80))
    for (let i = 1; i < nx; i++) f.caja('fabric', [5, h * 0.8, zz], [x1 + (w1 * i) / nx, -h * 0.1, 0])
    for (const z of [-1 / 6, 1 / 6]) f.caja('fabric', [w1, h * 0.8, 5], [x1 + w1 / 2, -h * 0.1, zz * z])
    f.disco('color', 9, 5, [x1 + w1 / nx / 2, -h / 2 + 11, -zz / 3], undefined, 0xd9b04a, 14); f.disco('color', 7, 5, [x1 + w1 / nx / 2 + 6, -h / 2 + 11, zz / 3], undefined, 0xc9ccd1, 14)
  },
  bote: (f, v, w, h, d, _n, T) => {
    f.caja('steel', [w, 16, d], [0, -h / 2 + 8, 0])
    // Dos botes, uno tras otro; su marco de arriba los detiene.
    const D = (d - 24) / 2, H = h - 34, y = -h / 2 + 18
    for (const [i, c] of [[0, 0x4a4f55], [1, 0x9aa39c]] as const) {
      const z = (i ? -1 : 1) * (D / 2 + 3), b = new T.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * 0.82, H, 4, 1).rotateY(Math.PI / 4).scale(w - 34, 1, D - 10).toNonIndexed()
      b.computeVertexNormals()
      v.pon('color', b, [0, y + H / 2, z], undefined, c)
      v.caja('dark', [w - 52, 3, D - 28], [0, y + H + 0.5, z])
      for (const s of [-1, 1]) { v.caja('color', [9, 14, D - 2], [s * (w / 2 - 18), y + H - 4, z], undefined, c); v.caja('color', [w - 28, 14, 9], [0, y + H - 4, z + s * (D / 2 - 6)], undefined, c) }
    }
    for (const s of [-1, 1]) v.vara('metal', [s * (w / 2 - 6), h / 2 - 16, -d / 2 + 6], [s * (w / 2 - 6), h / 2 - 16, d / 2 - 6], 5, 8)
    v.vara('metal', [-w / 2 + 6, h / 2 - 16, d / 2 - 6], [w / 2 - 6, h / 2 - 16, d / 2 - 6], 5, 8)
    for (const s of [-1, 1]) v.vara('metal', [s * (w / 2 - 6), h / 2 - 16, d / 2 - 6], [s * (w / 2 - 6), -h / 2 + 16, d / 2 - 6], 5, 8)
    return sale(d)
  },
  especiero: (f, v, w, h, d) => {
    f.caja('steel', [w, 14, d], [0, -h / 2 + 7, 0])
    for (const s of [-1, 1]) v.caja('steel', [w * 0.5, h - 22, 8], [0, 8, s * (d / 2 - 6)])
    // Dos niveles con su barandal y sus frascos.
    for (const [i, y] of [-h / 2 + 24, 6].entries()) {
      v.caja('steel', [w - 8, 5, d - 16], [0, y, 0])
      for (const s of [-1, 1]) v.vara('metal', [s * (w / 2 - 6), y + 56, -d / 2 + 10], [s * (w / 2 - 6), y + 56, d / 2 - 10], 3.4, 8)
      const r = Math.min(34, (w - 22) / 2)
      frascos(v, 0, y + 3, 0, w - 20, d - 36, Math.min(190, h * 0.4), r, i * 2)
    }
    return sale(d)
  },
  especiero_puerta: (f, _, w, h, d) => {
    for (const s of [-1, 1]) f.caja('steel', [12, h, 5], [s * (w / 2 - 20), 0, d / 2 - 2.5])
    for (const [i, y] of [-h / 2 + 4, 6].entries()) { canasta(f, 0, y, -2, w, 52, d - 6, 40); frascos(f, 0, y + 6, -2, w - 24, d - 26, h * 0.4, 21, i * 3) }
  },
  despensero: (f, v, w, h, d) => {
    f.caja('steel', [w * 0.6, 20, d], [0, -h / 2 + 10, 0]); f.caja('steel', [w * 0.3, 14, d], [0, h / 2 - 7, 0])
    for (const s of [-1, 1]) v.caja('steel', [36, h - 40, 14], [0, 0, s * (d / 2 - 9)])
    const n = 5, H = h - 70
    for (let i = 0; i < n; i++) { const y = -h / 2 + 30 + (H * i) / n; canasta(v, 0, y, 0, w - 4, 90, d - 40, 62); frascos(v, 0, y + 6, 0, w - 36, d - 80, Math.min(210, H / n - 90), 40, i) }
    return sale(d)
  },
  giratorio: (f, v, w, h, d) => {
    const R = Math.min(w, d) / 2
    f.disco('steel', 36, 12, [0, -h / 2 + 6, 0]); f.disco('steel', 26, 10, [0, h / 2 - 5, 0]); f.vara('metal', [0, -h / 2, 0], [0, h / 2, 0], 13, 14)
    for (const [i, y] of [-h / 2 + 40, h * 0.06].entries()) {
      v.disco('white', R, 12, [0, y, 0], undefined, undefined, 32); v.disco('metal', R, 5, [0, y + 40, 0], undefined, undefined, 32); v.disco('white', R - 8, 6, [0, y + 40.5, 0], undefined, undefined, 32)
      for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2 + i * 0.4, r = 36 + (k % 2) * 6, H = Math.min(190, h * 0.27) * (0.65 + ((k * 5) % 3) * 0.17); v.disco('color', r, H, [Math.cos(a) * (R - 66), y + 44 + H / 2, Math.sin(a) * (R - 66)], undefined, TARROS[(k + i * 2) % TARROS.length], 12); v.disco('dark', r * 0.8, 14, [Math.cos(a) * (R - 66), y + 51 + H, Math.sin(a) * (R - 66)], undefined, undefined, 12) }
    }
    return { ry: 0.9 }
  },
  cubiertero: (f, _, w, h, d, _n, T) => {
    const y = -h / 2, e = 6
    f.caja('white', [w, e, d], [0, y + e / 2, 0])
    for (const s of [-1, 1]) { f.caja('white', [e, h, d], [s * (w / 2 - e / 2), 0, 0]); f.caja('white', [w, h, e], [0, 0, s * (d / 2 - e / 2)]) }
    const n = Math.max(3, Math.round(w / 95)), z0 = -d / 2 + d * 0.26, L = d / 2 - z0
    f.caja('white', [w, h * 0.85, e], [0, -h * 0.07, z0])
    for (let i = 1; i < n; i++) f.caja('white', [e, h * 0.85, L], [-w / 2 + (w * i) / n, -h * 0.07, z0 + L / 2])
    // Un cubierto en cada lugar: cuchara, tenedor y cuchillo.
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / n, z = z0 + L / 2, l = Math.min(200, L * 0.75)
      f.caja('metal', [9, 3, l * 0.62], [x, y + 13, z + l * 0.19])
      if (i % 3 === 0) f.pon('metal', new T.SphereGeometry(1, 14, 8).scale(17, 4, 27), [x, y + 13, z - l * 0.25])
      else if (i % 3 === 1) { f.caja('metal', [26, 3, 20], [x, y + 13, z - l * 0.14]); for (const k of [-1, 0, 1]) f.caja('metal', [5, 3, l * 0.24], [x + k * 10, y + 13, z - l * 0.28]) }
      else f.caja('metal', [17, 3, l * 0.42], [x + 3, y + 13, z - l * 0.27])
    }
  },
  divisor: (f, _, w, h, d) => {
    const n = Math.max(2, Math.round(w / 220)), m = Math.max(1, Math.round(d / 260))
    for (let i = 1; i < n; i++) f.caja('wood', [9, h, d], [-w / 2 + (w * i) / n, 0, 0])
    for (let i = 1; i <= m; i++) f.caja('wood', [w, h * 0.94, 9], [0, -h * 0.03, -d / 2 + (d * i) / (m + 1)])
  },
  escurridor: (f, _, w, h, d) => {
    const X = w / 2 - 7, Z = d / 2 - 8, y = -h / 2
    f.caja('steel', [w, 12, d], [0, y + 6, 0])
    for (const s of [-1, 1]) { for (const z of [-Z, Z]) f.vara('metal', [s * X, y + 10, z], [s * X, y + h * 0.42, z], 5, 8); f.caja('steel', [6, 14, d], [s * (w / 2 - 3), y + h * 0.42, 0]) }
    for (const z of [-Z, 0, Z]) f.vara('metal', [-X, y + h * 0.42, z], [X, y + h * 0.42, z], 4, 8)
    // Los platos van parados entre las varas; abajo, unos vasos boca abajo.
    const n = Math.floor((w - 60) / 46), R = Math.min(d / 2 - 14, h * 0.27)
    for (let i = 0; i < n; i++) { const x = -((n - 1) * 46) / 2 + i * 46; f.vara('metal', [x, y + h * 0.42, -Z * 0.6], [x, y + h * 0.62, -Z * 0.6], 2.4); f.vara('metal', [x, y + h * 0.42, Z * 0.6], [x, y + h * 0.62, Z * 0.6], 2.4); if (i % 4 !== 3) f.disco('white', R, 8, [x + 16, y + h * 0.42 + R + 4, 0], [0, 0, Math.PI / 2 - 0.08], undefined, 24, R * 0.8) }
    for (let i = 0; i < 4; i++) f.disco('copa', 30, 85, [-w * 0.33 + i * 80, y + 56, 0], undefined, undefined, 14, 25)
  },
  portacopas: (f, _, w, h, d, n, T) => {
    const p = w / n, y = h / 2
    f.caja('steel', [w, 5, 18], [0, y - 2.5, d / 2 - 14]); f.caja('steel', [w, 5, 18], [0, y - 2.5, -d / 2 + 14])
    const perfil = [[1, 0], [31, 0], [30, 4], [4, 9], [3.5, 74], [14, 84], [34, 108], [38, 138], [31, 178]].map(([a, b]) => new T.Vector2(a, -b))
    const hondo = Math.max(1, Math.floor(d / 100)), alto = (h - 28) / 178
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + p * (i + 0.5)
      for (const s of [-1, 1]) { f.caja('steel', [3, 22, d], [x + s * 26, y - 13, 0]); f.caja('steel', [13, 3, d], [x + s * 19.5, y - 25, 0]) }
      for (let j = 0; j < hondo; j++) { const g = new T.LatheGeometry(perfil, 14).scale(Math.min(1, (p - 14) / 76), Math.min(1.15, alto), Math.min(1, (p - 14) / 76)); f.pon('copa', g, [x, y - 19, ((j - (hondo - 1) / 2) * d) / hondo]) }
    }
  },
  tarja: (f, _, w, h, d) => {
    const e = 8, y = h / 2
    f.caja('steel', [w, e, d], [0, -h / 2 + e / 2 + 14, 0])
    for (const s of [-1, 1]) { f.caja('steel', [e, h - 14, d], [s * (w / 2 - e / 2), 7, 0]); f.caja('steel', [w, h - 14, e], [0, 7, s * (d / 2 - e / 2)]) }
    f.disco('dark', 42, 16, [0, -h / 2 + 8, 0]); f.disco('metal', 36, 3, [0, y - h + e + 16, 0])
  },
  parrilla: (f, _, w, h, d, _n, T) => {
    const y = -h / 2 + 12
    f.caja('cook', [w, 12, d], [0, y - 6, 0]); f.caja('steel', [w - 4, 3, 6], [0, y + 1, d / 2 - 5])
    for (const [i, x] of [-0.25, 0.25].entries()) {
      for (const [j, z] of [-0.26, 0.14].entries()) {
        const r = (i + j) % 2 ? 38 : 48, a = x * w, b = z * d
        f.disco('steel', r, 7, [a, y + 3, b], undefined, undefined, 24); f.disco('dark', r * 0.62, 6, [a, y + 9, b], undefined, undefined, 20)
        for (const s of [0, 1]) f.caja('dark', s ? [6, 8, 150] : [150, 8, 6], [a, y + 22, b])
      }
      // Rejilla de fierro de cada lado.
      const g = w * 0.44, k = d * 0.74, z = -d * 0.06
      for (const s of [-1, 1]) { f.caja('dark', [6, 8, k], [x * w + s * g / 2, y + 22, z]); f.caja('dark', [g, 8, 6], [x * w, y + 22, z + s * k / 2]); for (const t of [-1, 1]) f.caja('dark', [6, 22, 6], [x * w + s * g / 2, y + 11, z + t * k / 2]) }
    }
    for (let i = 0; i < 4; i++) { f.disco('steel', 16, 18, [(i - 1.5) * 62, y + 9, d / 2 - 34], undefined, undefined, 16, 14); f.pon('dark', new T.BoxGeometry(3, 2, 14), [(i - 1.5) * 62, y + 19, d / 2 - 38]) }
  },
  horno: (f, _, w, h, d) => {
    const z = d / 2, panel = h * 0.17
    f.caja('steel', [w, h, d - 28], [0, 0, -14]); f.caja('steel', [w, panel, 14], [0, h / 2 - panel / 2, z - 21])
    f.caja('cook', [w, h - panel - 8, 14], [0, -panel / 2 - 4, z - 21]); f.caja('glass', [w * 0.74, (h - panel) * 0.56, 2], [0, -panel / 2 - h * 0.05, z - 13])
    f.vara('metal', [-w * 0.4, h / 2 - panel - 40, z - 7], [w * 0.4, h / 2 - panel - 40, z - 7], 6.5, 12)
    for (const s of [-1, 1]) { f.caja('metal', [12, 12, 10], [s * w * 0.36, h / 2 - panel - 40, z - 12]); f.disco('dark', 19, 13, [s * w * 0.36, h / 2 - panel / 2, z - 7], [Math.PI / 2, 0, 0]) }
    f.caja('cook', [w * 0.26, panel * 0.42, 2], [0, h / 2 - panel / 2, z - 13]); f.caja('luz', [w * 0.12, panel * 0.13, 1], [0, h / 2 - panel / 2, z - 11.4])
  },
  micro: (f, _, w, h, d) => {
    const z = d / 2, p = w * 0.23
    f.caja('steel', [w, h, d - 24], [0, 0, -12]); f.caja('cook', [w - p - 14, h - 24, 12], [-p / 2 - 1, 0, z - 18]); f.caja('glass', [w - p - 90, h - 110, 2], [-p / 2 - 8, 0, z - 11])
    f.vara('metal', [w / 2 - p - 24, -h * 0.34, z - 6], [w / 2 - p - 24, h * 0.34, z - 6], 6, 12); for (const s of [-1, 1]) f.caja('metal', [10, 10, 8], [w / 2 - p - 24, s * h * 0.3, z - 9])
    f.caja('dark', [p - 8, h - 24, 12], [w / 2 - p / 2 - 6, 0, z - 18]); f.caja('luz', [p * 0.5, 13, 1], [w / 2 - p / 2 - 6, h * 0.33, z - 11])
    for (let i = 0; i < 12; i++) f.caja('steel', [p * 0.18, 14, 3], [w / 2 - p / 2 - 6 + ((i % 3) - 1) * p * 0.26, h * 0.17 - Math.floor(i / 3) * h * 0.13, z - 11])
  },
  cerradura: (f, _, w, _h, d) => { f.disco('steel', w / 2, d * 0.55, [0, 0, -d * 0.22], [Math.PI / 2, 0, 0], undefined, 24); f.disco('metal', w * 0.36, d * 0.4, [0, 0, d * 0.25], [Math.PI / 2, 0, 0], undefined, 20); f.caja('dark', [w * 0.1, w * 0.4, d * 0.05], [0, 0, d * 0.47]) },
  reten: (f, _, w, h, d) => { f.caja('white', [w, h, d * 0.7], [0, 0, d * 0.15]); for (const s of [-1, 1]) f.caja('steel', [w * 0.32, h * 0.7, d * 0.3], [s * w * 0.2, 0, -d * 0.35]) },
  pasacables: (f, _, w, _h, d, _n, T) => { f.pon('dark', new T.TorusGeometry(w / 2 - 5, 5, 8, 28), [0, 0, 0]); f.disco('dark', w / 2 - 6, 4, [0, 0, -d / 2 + 2], [Math.PI / 2, 0, 0], undefined, 28); f.disco('steel', w / 2 - 9, 3, [0, 0, 0], [Math.PI / 2, 0, 0], undefined, 28); f.caja('dark', [w * 0.24, w * 0.4, 3], [0, -w * 0.2, 1.4]); f.disco('dark', w * 0.12, 3, [0, 0, 1.4], [Math.PI / 2, 0, 0], undefined, 16) },
  contacto: (f, _, w, h, d) => {
    f.caja('white', [w, h, d * 0.55], [0, 0, -d * 0.225]); f.caja('color', [w * 0.86, h * 0.72, d * 0.25], [0, 0, d * 0.15], undefined, 0xe4e4e0)
    for (const s of [-1, 1]) { const x = s * w * 0.27; for (const k of [-1, 1]) f.caja('dark', [2.6, 11, 1], [x + k * 5.5, 5, d * 0.29]); f.disco('dark', 3, 1, [x, -10, d * 0.29], [Math.PI / 2, 0, 0], undefined, 12) }
    for (const s of [-1, 1]) f.caja('dark', [12, 5, 1], [0, s * 8, d * 0.29])
  },
  rejilla: (f, _, w, h, d) => {
    f.caja('dark', [w - 8, h - 8, 2], [0, 0, -d / 2 + 1])
    for (const s of [-1, 1]) { f.caja('steel', [w, 6, d], [0, s * (h / 2 - 3), 0]); f.caja('steel', [6, h, d], [s * (w / 2 - 3), 0, 0]) }
    const n = 5
    for (let i = 0; i < n; i++) f.caja('steel', [w - 12, 5, 2], [0, -h / 2 + 6 + ((h - 12) * (i + 0.5)) / n, 0.5], [-0.5, 0, 0])
  },
  soporte_tv: (f, _, w, h, d) => {
    f.caja('dark', [w, h * 0.34, 5], [0, 0, -d / 2 + 2.5])
    for (const s of [-1, 1]) { f.caja('cook', [w, 9, 10], [0, s * h * 0.17, -d / 2 + 9]); f.caja('steel', [30, h, 6], [s * w * 0.3, 0, d / 2 - 12]); f.caja('steel', [6, h, 18], [s * (w * 0.3 - 12), 0, 2]); for (let i = 0; i < 5; i++) f.disco('dark', 5, 2, [s * w * 0.3, (i - 2) * h * 0.19, d / 2 - 8.6], [Math.PI / 2, 0, 0], undefined, 10) }
    for (const x of [-0.12, 0.12]) f.disco('metal', 7, 5, [x * w, 0, -d / 2 + 7], [Math.PI / 2, 0, 0], undefined, 10)
  },
}
/** Los que tienen dibujo propio (para la prueba que revisa que no falte ninguno). */
export const CON_DIBUJO = Object.keys(DIBUJOS)

/** De dónde gira una puerta y cuánto se abre, desde el centro de su hoja: de un lado o, la que sube, de su orilla de arriba hacia el frente. */
export const bisagraDe = (f: { w: number; h: number; d: number; hinge?: 'l' | 'r'; sube?: boolean }): { eje: 'x' | 'y'; gira: number; x: number; y: number; z: number } => {
  const lado = f.hinge === 'r' ? 1 : -1, gira = Math.PI * 0.55
  return f.sube ? { eje: 'x', gira: -gira, x: 0, y: f.h / 2, z: -f.d / 2 } : { eje: 'y', gira: lado * gira, x: (lado * f.w) / 2, y: 0, z: -f.d / 2 }
}
/** Hacia dónde ve una pieza: se arma viendo a +z y se gira. */
export const giroDe = (f: Box['face']): number => (f === '+x' ? Math.PI / 2 : f === '-x' ? -Math.PI / 2 : f === '-z' ? Math.PI : 0)
const medidas = (b: Box): V3 => (b.face === '+x' || b.face === '-x' ? [b.d, b.h, b.w] : [b.w, b.h, b.d])

/** El dibujo de un accesorio dentro de su caja, centrado en 0. La caja (invisible, para tocarla) la hace `Design3D`. */
export function dibujaAcc(T: T3, b: Box, m: Mats): THREE.Group {
  const k = b.acc?.k ?? '', [w, h, d] = medidas(b), n = Math.max(1, Math.round(b.acc?.n ?? 3))
  // Uno que esta versión no conoce: su pura caja.
  const g = saca(T, m, `${k}|${w}|${h}|${d}|${n}`, (f, v) => (DIBUJOS[k] ? DIBUJOS[k](f, v, w, h, d, n, T) : f.caja('steel', [w, h, d])))
  g.rotation.y = giroDe(b.face)
  return g
}

type Orilla = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
const orilla = (b: Box): Orilla => ({ x0: b.x, x1: b.x + b.w, y0: b.y, y1: b.y + b.h, z0: b.z, z1: b.z + b.d })
/** Lo que se ve de un accesorio afuera de su caja: la luz que baña el fondo y la repisa de abajo, y la tarja vista desde arriba de la cubierta. */
export function afueraAcc(T: T3, b: Box, boxes: Box[], m: Mats): THREE.Group | undefined {
  const k = b.acc?.k, a = orilla(b), cy = (a.y0 + a.y1) / 2, cz = (a.z0 + a.z1) / 2
  const sobre = (o: Orilla) => o.x0 < a.x1 - 5 && o.x1 > a.x0 + 5
  if (k === 'luz' && !b.face) {
    let piso = Math.max(0, a.y0 - 900), pega = false, fondo: number | undefined
    for (const c of boxes) {
      const o = orilla(c)
      if (c === b || !sobre(o) || c.role === 'frente' || c.acc) continue
      if (c.role === 'fondo') { if (o.y0 < cy && o.y1 > cy) fondo = o.z1 } else if (['casco', 'repisa'].includes(c.role) && o.y1 <= a.y0 && o.y1 > piso && c.w > c.h) { piso = o.y1; pega = true }
    }
    const w = b.w, alto = a.y0 - piso, z0 = (fondo ?? 0) - cz + 1.5
    if (alto < 40) return undefined
    return saca(T, m, `halo|${w}|${alto}|${z0}|${fondo}|${pega}`, (f) => {
      // Más luz pegada a la tira y se va apagando: color por vértice, sin texturas ni luces de verdad.
      const lona = (W: number, H: number, fuerza: (u: number, v: number) => number, p: V3, r?: V3) => {
        const g = new T.PlaneGeometry(W, H, 10, 8), P = g.getAttribute('position'), c: number[] = []
        for (let i = 0; i < P.count; i++) { const q = fuerza(P.getX(i) / W + 0.5, 0.5 - P.getY(i) / H); c.push(q, q * 0.78, q * 0.42) }
        g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); f.pon('halo', g, p, r)
      }
      const orillas = (u: number) => 0.6 + 0.4 * Math.sin(Math.PI * u)
      if (fondo !== undefined) lona(w - 2, alto, (u, v) => 0.46 * orillas(u) * (1 - v) ** 1.8, [0, a.y0 - alto / 2 - cy, z0])
      if (pega) lona(w - 2, a.z1 - (fondo ?? 0) - 4, (u, v) => 0.2 * orillas(u) * v ** 1.4 * Math.max(0.25, 1 - alto / 900), [0, piso - cy + 1.5, ((fondo ?? 0) + a.z1) / 2 - cz], [-Math.PI / 2, 0, 0])
      lona(w - 2, 60, (_u, v) => 0.16 * (1 - v) ** 2.5, [0, a.y0 - 30 - cy, 0])
    })
  }
  if (k === 'tarja') {
    // La de tablero se dibuja como la caja y puede ir en capas: cuenta la de hasta arriba.
    const cub = boxes.filter((c) => (c.role === 'cubierta' || c.ref?.part === 'cubierta') && sobre(orilla(c)) && c.y + c.h > a.y1 - 1).sort((p, q) => q.y + q.h - p.y - p.h)[0], [w, , d] = medidas(b)
    if (!cub) return undefined
    const y = cub.y + cub.h - cy
    const g = saca(T, m, `tarja|${w}|${d}|${y}`, (f) => {
      const D = d + 36
      f.caja('steel', [w + 28, 4, D], [0, y + 2, 0]); f.caja('dark', [w - 14, 1, d - 6], [0, y + 4.4, 6]); f.caja('steel', [w - 46, 1, d - 38], [0, y + 5, 10]); f.disco('dark', 26, 1.4, [0, y + 5.6, 10], undefined, undefined, 20)
      // Llave de cuello alto, atrás.
      const z = -D / 2 - 14
      f.disco('metal', 25, 14, [0, y + 7, z]); f.vara('metal', [0, y + 10, z], [0, y + 250, z], 10, 12)
      f.pon('metal', new T.TorusGeometry(62, 10, 8, 16, Math.PI), [0, y + 250, z + 62], [0, Math.PI / 2, 0]); f.vara('metal', [0, y + 250, z + 124], [0, y + 205, z + 124], 10, 12); f.vara('metal', [8, y + 70, z], [62, y + 96, z], 6, 10)
    })
    g.rotation.y = giroDe(b.face)
    return g
  }
  return undefined
}

// ── Jaladeras: acostadas, con su base en z = 0 y saliendo hacia +z ──
/** Una jaladera ya acostada (`o: 'h'`, lo normal) o parada. `largo`: el del frente, para el perfil. */
export function dibujaJala(T: T3, j: Jala, largo: number, m: Mats): THREE.Group | undefined {
  const it = jalaDe(j.k), c = j.c ?? it.centros[0] ?? 0
  // La gola no va en el frente: su perfil es una pieza del mueble.
  if (it.id === 'ninguna' || it.id === 'gola') return undefined
  const L = it.id === 'perfil' ? largo : c + it.sobra, H = L / 2, s = it.sale
  const g = saca(T, m, `jala|${it.id}|${L}`, (f) => {
    const postes = (mt: Mat, radio: number, z: number) => { for (const k of [-1, 1]) f.disco(mt, radio, z, [(k * c) / 2, 0, z / 2], [Math.PI / 2, 0, 0], undefined, 10) }
    const tornillos = (z: number) => { for (const k of [-1, 1]) f.disco('metal', 4.5, 1.6, [(k * c) / 2, 0, z], [Math.PI / 2, 0, 0], undefined, 12) }
    switch (it.id) {
      case 'boton': f.disco('metal', 7, s - 9, [0, 0, (s - 9) / 2], [Math.PI / 2, 0, 0], undefined, 12, 5); f.pon('metal', new T.SphereGeometry(H, 18, 12).scale(1, 1, 0.5), [0, 0, s - H * 0.5]); break
      case 'arco': {
        const cv = new T.CatmullRomCurve3([[-c / 2, 2], [-c * 0.44, s * 0.55], [-c * 0.26, s * 0.85], [0, s - 5], [c * 0.26, s * 0.85], [c * 0.44, s * 0.55], [c / 2, 2]].map(([x, z]) => new T.Vector3(x, 0, z)))
        f.pon('metal', new T.TubeGeometry(cv, 24, 4.6, 8)); for (const k of [-1, 1]) f.disco('metal', 5, 4, [(k * c) / 2, 0, 2], [Math.PI / 2, 0, 0], undefined, 12); break
      }
      case 't': postes('dark', 5, s - 8); f.vara('dark', [-H, 0, s - 7], [H, 0, s - 7], 7, 14); for (const k of [-1, 1]) f.disco('metal', 7.2, 3, [k * (H - 1.5), 0, s - 7], [0, 0, Math.PI / 2], undefined, 14); break
      case 'larga': f.caja('dark', [L, 16, 14], [0, 0, s - 7]); for (const k of [-1, 1]) f.caja('dark', [12, 12, s - 10], [(k * c) / 2, 0, (s - 10) / 2]); break
      case 'concha': {
        // Media concha abierta por abajo: por dentro se dibuja al revés para que se vea su hueco.
        const media = (k: number) => new T.SphereGeometry(1, 20, 10, 0, Math.PI, 0, Math.PI / 2).scale(H * k, 38 * k, s * k), dentro = media(0.93), I = dentro.getIndex()!, N = dentro.getAttribute('normal')
        for (let i = 0; i < I.count; i += 3) { const x = I.getX(i); I.setX(i, I.getX(i + 1)); I.setX(i + 1, x) }
        for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i))
        f.pon('metal', media(1), [0, -19, 0]); f.pon('dark', dentro, [0, -19, 0]); break
      }
      case 'embutida': {
        const r = 15, forma = (k: number) => { const q = new T.Shape(), x = H - r; q.absarc(x, 0, r - k, -Math.PI / 2, Math.PI / 2); q.absarc(-x, 0, r - k, Math.PI / 2, Math.PI * 1.5); return new T.ShapeGeometry(q, 10) }
        f.pon('metal', forma(0), [0, 0, 0.4]); f.pon('dark', forma(4.5), [0, 0, 0.7]); f.caja('metal', [L - 34, 3, 0.3], [0, -7, 0.85]); break
      }
      case 'perfil': f.caja('steel', [L, 24, 2.5], [0, -12, 1.25]); f.caja('steel', [L, 2.5, s], [0, -1.25, s / 2]); f.caja('steel', [L, 9, 2.5], [0, -4.5, s - 1.25]); break
      case 'piel': {
        // Una correa que se abomba al centro, con un tornillo en cada punta.
        const q = new T.Shape(), n = 16, y = (x: number) => 1 + Math.max(0, Math.cos((x / c) * Math.PI)) * (s - 4)
        for (let i = 0; i <= n; i++) { const x = -H + (L * i) / n; if (i) q.lineTo(x, y(x) + 3); else q.moveTo(x, y(x) + 3) }
        for (let i = n; i >= 0; i--) { const x = -H + (L * i) / n; q.lineTo(x, y(x) - 1) }
        f.pon('piel', new T.ExtrudeGeometry(q, { depth: 23, bevelEnabled: false, steps: 1 }).translate(0, 0, -11.5).rotateX(Math.PI / 2)); tornillos(5); break
      }
      case 'argolla': f.disco('dark', 13, 4, [0, 12, 2], [Math.PI / 2, 0, 0], undefined, 20); f.pon('dark', new T.SphereGeometry(6, 12, 8), [0, 12, 8]); f.pon('dark', new T.TorusGeometry(17, 3.2, 8, 26), [0, -4.6, 9], [0.12, 0, 0]); break
      case 'madera': f.disco('wood', 12, s * 0.6, [0, 0, s * 0.3], [Math.PI / 2, 0, 0], undefined, 20, 15); f.disco('wood', 15, s * 0.4, [0, 0, s * 0.8], [Math.PI / 2, 0, 0], undefined, 24, H); break
      default: postes('metal', 4, s - 6); f.vara('metal', [-H, 0, s - 6.5], [H, 0, s - 6.5], 6.5, 14)
    }
  })
  // La argolla cuelga siempre hacia abajo.
  if (j.o === 'v' && it.id !== 'argolla') g.rotation.z = -Math.PI / 2
  return g
}

/** Lo que mide de largo una jaladera (mm), sin contar el perfil, que va de lado a lado. */
const largoJala = (j: Jala) => { const it = jalaDe(j.k); return (j.c ?? it.centros[0] ?? 0) + it.sobra }
/** Dónde va en su frente (mm desde el centro) y si va acostada o parada. `voltea`: va de cabeza, porque la puerta abre del otro lado. */
export function sitioJala(j: Jala, f: { w: number; h: number; drawer?: boolean; hinge?: 'l' | 'r'; sube?: boolean }): { x: number; y: number; o: 'h' | 'v'; voltea?: true } {
  const it = jalaDe(j.k), lado = f.hinge === 'r' ? -1 : 1
  if (it.id === 'perfil') return f.drawer ? { x: 0, y: f.h / 2, o: 'h' } : f.sube ? { x: 0, y: -f.h / 2, o: 'h', voltea: true } : { x: (lado * f.w) / 2, y: 0, o: 'v', ...(lado < 0 && { voltea: true }) }
  const o = j.o ?? (f.drawer || f.sube ? 'h' : 'v'), medio = largoJala(j) / 2
  if (f.drawer) return { x: 0, y: 0, o }
  // Parada va a 38 mm de la orilla y su punta a 60 de arriba o de abajo; acostada, al revés.
  const alto = o === 'v' ? medio : 0, y = Math.max(0, f.h / 2 - 60 - alto), a = j.y ?? (f.sube ? 'abajo' : 'centro')
  const x = f.sube ? 0 : lado * Math.max(0, f.w / 2 - 38 - (o === 'h' ? medio : 0))
  return { x, y: a === 'arriba' ? y : a === 'abajo' ? -y : 0, o, ...(it.id === 'concha' && o === 'v' && lado < 0 && { voltea: true as const }) }
}
