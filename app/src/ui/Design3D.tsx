import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/** Fondo de estudio: degradado suave de arriba hacia abajo. */
function backdrop(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, '#f2f0eb'); grad.addColorStop(0.5, '#e4e1d9'); grad.addColorStop(1, '#bdb7ab')
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Piso que se desvanece hacia la orilla, para que el mueble no parezca flotar en un plato. */
function fadeMap(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(128, 128, 20, 128, 128, 128)
  grad.addColorStop(0, '#fff'); grad.addColorStop(0.55, '#fff'); grad.addColorStop(1, '#000')
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256)
  return new THREE.CanvasTexture(c)
}

/**
 * Veta de madera o textura fina de melamina pintada sobre el color: da vida a las caras sin cargar fotos.
 * Los colores con poca saturación (blanco, gris, negro) llevan solo un grano muy leve.
 */
const grains = new Map<string, THREE.Texture>()
function grain(color: THREE.Color): THREE.Texture {
  const key = color.getHexString()
  const had = grains.get(key)
  if (had) return had
  const c = document.createElement('canvas'); c.width = c.height = 512
  const g = c.getContext('2d')!
  const hsl = { h: 0, s: 0, l: 0 }; color.getHSL(hsl)
  g.fillStyle = `#${color.getHexString()}`; g.fillRect(0, 0, 512, 512)
  // Semilla fija: el dibujo no cambia entre una vista y otra.
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const woody = hsl.s > 0.18
  const lines = woody ? 150 : 60
  for (let i = 0; i < lines; i++) {
    const x = rnd() * 512, w = woody ? 0.6 + rnd() * 2.4 : 0.5 + rnd(), dark = rnd() > 0.45
    g.strokeStyle = dark ? `rgba(0,0,0,${woody ? 0.03 + rnd() * 0.09 : 0.012 + rnd() * 0.02})` : `rgba(255,255,255,${woody ? 0.03 + rnd() * 0.07 : 0.02 + rnd() * 0.03})`
    g.lineWidth = w
    g.beginPath()
    const amp = woody ? 2 + rnd() * 7 : 1, ph = rnd() * 6.28, f = 0.004 + rnd() * 0.012
    for (let y = 0; y <= 512; y += 16) { const xx = x + Math.sin(y * f + ph) * amp; if (y === 0) g.moveTo(xx, y); else g.lineTo(xx, y) }
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4
  grains.set(key, t)
  return t
}
import { altoCaja, esRueda, hinges, mismaRef, type Box, type BoxRef, type Tono } from '../data/design'
/** Las fotos del muestrario ya cargadas: se usan en varios armados. */
const cargadas = new Map<string, Promise<THREE.Texture>>()
const fotoDe = (url: string): Promise<THREE.Texture> => {
  let p = cargadas.get(url)
  if (!p) cargadas.set(url, (p = new THREE.TextureLoader().loadAsync(url).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t })))
  return p
}
import { abreAcc, afueraAcc, dibujaAcc, dibujaJala, giroDe, sitioJala, type Mats, bisagraDe } from './accesorios3D'
import { trasCorrediza, trasOtro } from './piezas'

/** Piso de duela clara: da contraste al mueble (sobre todo si es blanco) sin cargar fotos. */
function planks(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 512
  const g = c.getContext('2d')!
  let seed = 11
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let i = 0; i < 8; i++) {
    const l = 56 + rnd() * 8
    g.fillStyle = `hsl(31 24% ${l}%)`; g.fillRect(i * 64, 0, 64, 512)
    for (let k = 0; k < 14; k++) { g.strokeStyle = `rgba(60,35,10,${0.03 + rnd() * 0.05})`; g.lineWidth = 0.6 + rnd(); const x = i * 64 + rnd() * 64; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rnd() - 0.5) * 6, 512); g.stroke() }
    g.fillStyle = 'rgba(40,25,10,.28)'; g.fillRect(i * 64, 0, 1.5, 512)
    const cut = rnd() * 512; g.fillRect(i * 64, cut, 64, 1.5)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 9); t.anisotropy = 4
  return t
}

/** Silueta de una persona de 1.70 m, para dar idea del tamaño. */
function personMap(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 180; c.height = 510
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(88,84,76,.62)'
  const u = 3 // px por cm
  g.beginPath(); g.arc(90, 11.5 * u, 11 * u, 0, 6.3); g.fill()
  g.beginPath()
  g.moveTo(90, 25 * u); g.bezierCurveTo(112, 25 * u, 118, 33 * u, 118, 45 * u); g.lineTo(114, 96 * u); g.lineTo(107, 96 * u)
  g.lineTo(106, 169 * u); g.lineTo(93, 169 * u); g.lineTo(90, 104 * u); g.lineTo(87, 169 * u); g.lineTo(74, 169 * u); g.lineTo(73, 96 * u); g.lineTo(66, 96 * u)
  g.lineTo(62, 45 * u); g.bezierCurveTo(62, 33 * u, 68, 25 * u, 90, 25 * u); g.fill()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Letrero que siempre ve a la cámara (medidas). */
function label(text: string, size: number): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.roundRect(8, 14, 240, 68, 34); g.fill()
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; g.stroke()
  g.fillStyle = '#2b2925'; g.font = '700 44px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 50)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }))
  sp.scale.set(size * 2.667, size, 1); sp.renderOrder = 10; sp.raycast = () => {}
  sp.userData.extra = true
  return sp
}

/**
 * Vacía el grupo liberando la memoria de la tarjeta gráfica: geometrías, materiales y las texturas que se hacen en cada
 * armado (letreros de medidas y la silueta). Las texturas de veta son compartidas entre armados y no se tocan.
 */
function empty(group: THREE.Group) {
  group.traverse((o) => {
    const x = o as THREE.Mesh
    x.geometry?.dispose()
    for (const mt of x.material ? (Array.isArray(x.material) ? x.material : [x.material]) : []) {
      if ((o as THREE.Sprite).isSprite) (mt as THREE.SpriteMaterial).map?.dispose()
      mt.dispose()
    }
  })
  group.clear()
}

/** Las mismas piezas en otro lugar o de otro tamaño: se pueden mover sin rearmar. */
const sigueIgual = (a: Box[], b: Box[]) => a.length === b.length && b.every((x, i) => x.role === a[i].role && x.face === a[i].face && x.name === a[i].name && x.acc?.k === a[i].acc?.k && x.acc?.n === a[i].acc?.n && JSON.stringify([x.jala, x.tono, x.caja?.tono]) === JSON.stringify([a[i].jala, a[i].tono, a[i].caja?.tono]))

type Hoja = { mesh?: THREE.Mesh; pivot?: THREE.Group; gira?: number; eje?: 'x' | 'y'; corre?: number; cajon?: true; abre?: (k: number) => void; pon?: (k: number) => void }
const mm = (v: number) => v / 1000
/** La caja del cajón pegada a su tapa y sus correderas. Regresa el tramo de en medio de las correderas, que sale la mitad. */
function dibujaCajon(k: NonNullable<Box['caja']>, o: { fw: number; h: number; th: number; mesh: THREE.Mesh; holder: THREE.Group; caja: THREE.Material; fondo: THREE.Material; metal: THREE.Material; edge: THREE.Material }): THREE.Group {
  const t = Math.min(o.th, 18), izq = k.x - o.fw / 2, bajo = k.y - o.h / 2, z0 = -o.th / 2
  const tabla = (w: number, h: number, d: number, x: number, y: number, z: number, mt: THREE.Material) => {
    const g = new THREE.BoxGeometry(mm(w), mm(h), mm(d)), p = new THREE.Mesh(g, mt)
    p.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), o.edge)); p.position.set(mm(x), mm(y), mm(z)); p.castShadow = p.receiveShadow = true; o.mesh.add(p)
  }
  const cy = bajo + k.h / 2, w = k.w - 2 * t
  for (const x of [izq + t / 2, izq + k.w - t / 2]) tabla(t, k.h, k.l, x, cy, z0 - k.l / 2, o.caja)
  for (const z of [z0 - t / 2, z0 - k.l + t / 2]) tabla(w, k.h, t, izq + k.w / 2, cy, z, o.caja)
  tabla(w, 4, k.l - 2 * t, izq + k.w / 2, bajo + 14, z0 - k.l / 2, o.fondo)
  // Correderas de extensión: el riel del mueble, el de en medio y el del cajón.
  const medio = new THREE.Group(), largo = k.corr || k.l, cz = z0 - largo / 2, fuera = Math.max(4, Math.min(12.5, k.x > 0 ? 12.5 : 6)), alto = Math.min(45, k.h * 0.6)
  for (const s of [-1, 1]) {
    const lado = izq + k.w / 2 + (s * k.w) / 2
    for (const [padre, dx, h] of [[o.holder, fuera - 1.5, alto], [medio, fuera / 2, alto * 0.62], [o.mesh, 1.5, alto * 0.8]] as const) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(mm(fuera / 3), mm(h), mm(largo)), o.metal)
      r.position.set(mm(lado + s * dx), mm(cy), mm(cz)); r.castShadow = true; padre.add(r)
    }
  }
  o.holder.add(medio)
  return medio
}
/** Las bisagras de cazoleta: la taza y su brazo en la puerta, y la base en la tabla donde se atornilla. */
function dibujaBisagras(bis: NonNullable<Box['bis']>, o: { fw: number; h: number; th: number; hinge?: 'l' | 'r'; sube?: boolean; mesh: THREE.Mesh; holder: THREE.Group; metal: THREE.Material }) {
  // De la orilla de la puerta hacia adentro (`a`) y a lo largo de ella (`b`): en la que sube van en su orilla de arriba.
  const lado = o.hinge === 'r' ? 1 : -1, largo = o.sube ? o.fw : o.h, z = -o.th / 2, margen = Math.min(100, largo / 4)
  const pon = (g: THREE.BufferGeometry, a: number, b: number, dz: number, padre: THREE.Object3D) => { const x = new THREE.Mesh(g, o.metal); if (o.sube) x.position.set(mm(b), mm(o.h / 2 - a), mm(z + dz)); else x.position.set(lado * mm(o.fw / 2 - a), mm(b), mm(z + dz)); x.castShadow = true; padre.add(x) }
  const caja = (a: number, b: number, d: number) => (o.sube ? new THREE.BoxGeometry(mm(b), mm(a), mm(d)) : new THREE.BoxGeometry(mm(a), mm(b), mm(d)))
  for (let i = 0; i < bis.n; i++) {
    const b = -largo / 2 + margen + (bis.n > 1 ? (i * (largo - 2 * margen)) / (bis.n - 1) : 0)
    pon(new THREE.CylinderGeometry(mm(17.5), mm(17.5), mm(2.5), 24).rotateX(Math.PI / 2), 22.5, b, -1, o.mesh)
    pon(caja(8, 52, 2), 28, b, -1.5, o.mesh)
    pon(caja(24, 14, 9), 12, b, -6, o.mesh)
    if (bis.v == null) continue
    pon(caja(3, 50, 34), bis.v + 1.5, b, -52, o.holder)
    pon(caja(11, 15, 62), bis.v + 8, b, -36, o.holder)
  }
}
/** Del lado de sus bisagras hay otra puerta o cajón: esa puerta abre derecha, para no encimarse con lo de junto. */
const conVecino = (boxes: Box[], b: Box) => {
  // A lo largo de su pared (u) y hacia dónde ve (v); la derecha, viéndola de frente, va para atrás en -z y en +x.
  const f = b.face ?? '+z', deX = f === '+z' || f === '-z', u = (c: Box) => (deX ? [c.x, c.w] : [c.z, c.d]), v = (c: Box) => (deX ? c.z : c.x), der = (b.hinge === 'r') === (f === '+z' || f === '-x'), [a, w] = u(b)
  return boxes.some((c) => { if (c === b || c.role !== 'frente' || (c.face ?? '+z') !== f || Math.abs(v(c) - v(b)) >= 40 || c.y >= b.y + b.h - 2 || c.y + c.h <= b.y + 2) return false; const [ca, cw] = u(c); return Math.abs(der ? ca - a - w : a - ca - cw) < 60 })
}
/** Modo cliente: abrir y cerrar cada cosa al tocarla, sin que nada se atraviese. */
function modoCliente(boxes: Box[], objs: THREE.Object3D[], abiertos: Map<string, number>, pinta: () => void, avisa: (n: number) => void) {
  type Uno = { b: Box; key: string; k: number; meta: number; desde: number; t0: number; tarda: number; pon: (k: number) => void }
  const todos = boxes.flatMap((b, i): Uno[] => { const h = objs[i]?.userData.hoja as Hoja | undefined, pon = h?.pon ?? h?.abre, key = b.ref ? JSON.stringify([b.ref.part, b.ref.node, b.ref.i ?? 0, b.ref.cuerpo]) : `${i}`; return pon ? [{ b, key, k: abiertos.get(key) ?? 0, meta: abiertos.get(key) ?? 0, desde: 0, t0: 0, tarda: 0, pon }] : [] })
  const deObj = new Map(todos.map((u) => [objs[boxes.indexOf(u.b)], u])), quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
  let raf = 0
  const cuenta = () => avisa(todos.filter((u) => u.meta > 0).length)
  const cuadro = (t: number) => {
    raf = 0
    let sigue = false
    for (const u of todos) {
      if (u.k === u.meta) continue
      const p = Math.max(0, Math.min(1, (t - u.t0) / u.tarda))
      u.k = p >= 1 ? u.meta : u.desde + (u.meta - u.desde) * (1 - (1 - p) ** 3)
      u.pon(u.k); if (p < 1) sigue = true
    }
    pinta()
    if (sigue) raf = requestAnimationFrame(cuadro)
  }
  const va = (u: Uno, meta: number, espera = 0) => {
    if (u.meta === meta) return
    abiertos.set(u.key, meta)
    Object.assign(u, { meta, desde: u.k, t0: performance.now() + espera, tarda: quieto ? 1 : u.b.drawer || u.b.acc ? 420 : 520 })
    if (!raf) raf = requestAnimationFrame(cuadro)
  }
  const frontal = (b: Box) => !b.face || b.face === '+z', sale = (b: Box) => b.drawer || !!b.acc
  /** Dónde está una hoja corrediza abierta (`k` = 1) o cerrada, y si cubre a otra cosa que va atrás. */
  const cubre = (c: Box, b: Box, k: number) => { const x = c.x + (c.corre ?? 0) * k; return frontal(c) && frontal(b) && !sale(c) && c !== b && c.z > b.z + 1 && x < b.x + b.w - 2 && x + c.w > b.x + 2 && c.y < b.y + b.h - 2 && c.y + c.h > b.y + 2 }
  const estorba = (u: Uno, k = (c: Uno) => c.meta) => todos.some((c) => cubre(c.b, u.b, k(c)) && (c.b.corre != null || k(c) < 1))
  const cambia = (u: Uno, meta: 0 | 1) => {
    if (meta && sale(u.b) && estorba(u)) return
    if (u.b.corre != null && meta) for (const c of todos) if (c !== u && c.b.corre != null && c.b.ref?.node === u.b.ref?.node && c.b.ref?.cuerpo === u.b.ref?.cuerpo) va(c, 0)
    // Antes de que una puerta tape lo que está salido, eso se mete.
    const mete = todos.filter((c) => sale(c.b) && c.meta > 0 && cubre(u.b, c.b, meta) && (u.b.corre != null || !meta))
    mete.forEach((c) => va(c, 0)); va(u, meta, mete.length && !quieto ? 260 : 0); cuenta()
  }
  for (const u of todos) if (u.k) u.pon(u.k)
  cuenta()
  return {
    toca: (o: THREE.Object3D | null) => { for (let c = o; c; c = c.parent) { const u = deObj.get(c); if (u) { cambia(u, u.meta ? 0 : 1); return } } },
    todo: (k: 0 | 1) => {
      if (!k) { const hay = todos.some((u) => sale(u.b) && u.meta); for (const u of todos) va(u, 0, !sale(u.b) && hay && !quieto ? 260 : 0); cuenta(); return }
      const vistas = new Set<string>()
      for (const u of todos) if (!sale(u.b)) { const g = u.b.corre != null ? `${u.b.ref?.cuerpo} ${u.b.ref?.node}` : u.key; if (!vistas.has(g)) { vistas.add(g); va(u, 1) } }
      // En una cajonera, los de abajo salen más: así se ve adentro de cada uno.
      for (const u of todos) if (sale(u.b) && !estorba(u)) { const s = todos.filter((c) => c.b.drawer && c.b.ref?.node === u.b.ref?.node && c.b.ref?.cuerpo === u.b.ref?.cuerpo && !!u.b.ref), arriba = s.filter((c) => c.b.y > u.b.y).length; va(u, u.b.drawer && s.length > 1 ? 0.45 + 0.55 * (arriba / (s.length - 1)) : 1, quieto ? 0 : 160) }
      cuenta()
    },
    fin: () => cancelAnimationFrame(raf),
  }
}

/** Desde dónde se toma cada vista para mandar. */
export type Shot = 'tres' | 'frente' | 'lado'
export type Api3D = { look: (v: Shot) => void; /** Lo que hay bajo ese punto de la pantalla; nada si cae afuera del dibujo. */ apunta: (clientX: number, clientY: number) => Apunta | undefined; /** Modo cliente: abre (1) o cierra (0) todo, con su movimiento. */ todo: (k: 0 | 1) => void }

type Caja = { x: number; y: number; z: number; w: number; h: number; d: number }
/** Lo que se tocó: la pieza (o nada, si es puro aire) y dónde, en mm. */
export type Toque = { p: { x: number; y: number; z: number }; ref?: BoxRef }
/** A dónde apunta el dedo: el punto (mm) sobre un plano de frente a esa profundidad y cuántos mm mide ahí un píxel. */
export type Apunta = { en: (z: number) => { x: number; y: number } | undefined; mmPx: number }
/** Dónde se puede soltar lo que se trae: las orillas en verde y, relleno, el lugar que está bajo el dedo. */
export type Soltar = { zonas: Caja[]; on?: Caja; /** Hay lugares atrás de las puertas: se abren y se ven a través. */ puertas?: boolean }
type Props = { /** Frentes shaker: se les pone su marco. */ shaker?: boolean; boxes: Box[]; W: number; H: number; D: number; color: string; texture?: string; open: boolean; onCanvas?: (c: HTMLCanvasElement) => void; /** Color de la cubierta (cocinas). */ counterColor?: string; /** Desde dónde se ve: 'frente' (mueble) o 'arriba' (cocina en planta). */ view?: 'frente' | 'cocina'; /** Plano del cuarto: color de paredes y piso. */ wallColor?: string; floorColor?: string; /** Caminar adentro: dónde está parado (mm, mismas medidas que las cajas) y hacia dónde ve. */ /** Arrastrar una pieza marcada con `grab`: mm recorridos sobre su eje desde donde se agarró. */ onGrab?: (id: string, deltaMm: number, phase: 'start' | 'move' | 'end') => void; /** Toque sin arrastrar: punto tocado en mm (mismas coordenadas que las cajas). */ onTap?: (p: { x: number; y: number; z: number }, /** La pieza que se tocó, si las cajas traen su `ref`. */ ref?: BoxRef, a?: Apunta) => void; /** Se dejó presionado: regresa las cajas que se levantan o nada si eso no se toma. */ onHold?: (toques: Toque[], a: Apunta) => (Caja & { ref?: BoxRef })[] | undefined; /** Lo levantado va con el dedo. Al soltar («end») regresa la caja donde quedó o nada si regresa a su lugar. */ onCarry?: (a: Apunta | undefined, fase: 'move' | 'end' | 'cancel') => Caja | undefined; soltar?: Soltar; /** Editor: la cámara no se mueve al cambiar medidas; solo se vuelve a encuadrar cuando esto cambia. */ encuadre?: number; /** Se está arrastrando: las piezas se mueven sin volver a armar todo. */ moviendo?: boolean; /** Repisa o cajón elegido: también se puede agarrar y subir o bajar (llega a `onGrab` como «pieza»). */ agarra?: BoxRef; /** Hacia dónde se mueve lo que se agarra: de abajo a arriba si no se dice. */ agarraEje?: 'x' | 'y'; /** Recuadro dorado sobre lo elegido (mm). */ highlight?: Caja; /** Lo que falta confirmar: va en rojo, sin estorbar al toque. */ dudas?: Caja[]; /** Un toque en un hueco sin fondo también avisa, con el punto del fondo que se ve ahí. */ huecos?: boolean; /** Letrero sobre la vista (medidas mientras se arrastra). */ hud?: string; /** Jaladeras: barra (lo normal), botón o ninguna (push). */ handle?: 'barra' | 'boton' | 'ninguna'; /** Bolitas doradas para agarrar y estirar (no salen en la imagen que se manda). */ knobs?: { id: string; axis: 'x' | 'y' | 'z'; sign: 1 | -1; x: number; y: number; z: number }[]; /** Medidas del mueble y una persona al lado, para dar escala. */ dims?: boolean; /** Ropa colgada y dobleces en las repisas, para que se entienda el tamaño. */ dress?: boolean; /** Para tomar las vistas que se mandan (de tres cuartos, de frente y de lado). */ onApi?: (api: Api3D) => void; /** Modo cliente: cada puerta y cada cajón se abre y se cierra al tocarlo. */ vivo?: boolean; /** Modo cliente: cuántos quedaron abiertos. */ onAbre?: (n: number) => void; /** Las fotos del muestrario, por su id, para las piezas que van de esos colores. */ fotos?: Record<string, string>; walk?: { x: number; z: number; dx: number; dz: number } }

/**
 * El mueble en 3D de verdad: se gira con un dedo, zoom con dos, y se abren puertas y cajones. Se carga solo cuando se
 * abre el diseñador (three.js pesa), así que el resto de la app no se hace más lenta.
 */
export default function Design3D({ boxes, W, H, D, color, texture, open, onCanvas, counterColor, view = 'frente', wallColor, floorColor, walk, onGrab, onTap, highlight, hud, handle = 'barra', shaker = false, knobs, dims, dress, onApi, encuadre, moviendo = false, agarra, agarraEje = 'y', dudas, huecos = false, onHold, onCarry, soltar, vivo = false, onAbre, fotos }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const st = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; group: THREE.Group; /** Lo elegido y las bolitas: aparte de las piezas, para no rearmarlas al elegir. */ marcas: THREE.Group; /** Qué objeto es cada caja del último armado; `extras`: ropa y medidas. */ hecho?: { boxes: Box[]; objs: THREE.Object3D[]; extras: THREE.Object3D[] }; raf: number; /** Pide que se vuelva a dibujar (solo se dibuja cuando algo cambió). */ invalidate: () => void; /** La foto de color que se cargó para este armado. */ photo?: THREE.Texture; floor: THREE.Mesh; sun: THREE.DirectionalLight; walls: { mat: THREE.MeshStandardMaterial; x: number; z: number; nx: number; nz: number }[] } | null>(null)

  const cb = useRef({ onGrab, onTap, onHold, onCarry, W, D, agarra, agarraEje, huecos, vivo, onAbre })
  const bajo = useRef<Api3D['apunta']>(() => undefined)
  cb.current = { onGrab, onTap, onHold, onCarry, W, D, agarra, agarraEje, huecos, vivo, onAbre }
  // Modo cliente: lo que está abierto, para que al cambiar un color siga abierto.
  const abiertos = useRef(new Map<string, number>()), mueve = useRef<{ toca: (o: THREE.Object3D | null) => void; todo: (k: 0 | 1) => void }>(undefined)
  // Desde dónde se centró el mueble. En el editor no cambia al estirarlo: la orilla izquierda y la de atrás se quedan quietas y la otra sigue al dedo.
  const centro = useRef({ W, D })
  // Con qué se encuadró la última vez (solo en el editor).
  const visto = useRef<string>(undefined)

  // Escena, cámara y luces: una sola vez.
  useEffect(() => {
    const el = host.current
    if (!el) return
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.setSize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight), false)
    renderer.setClearColor(0xf3f2ee)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.82
    el.appendChild(renderer.domElement)
    // Las imágenes que se mandan salen a 1600 px de ancho aunque la pantalla sea chica: se vuelve a dibujar en grande
    // justo antes de tomar la foto y luego se regresa al tamaño de pantalla.
    const dom = renderer.domElement
    const rawBlob = dom.toBlob.bind(dom)
    dom.toBlob = (cb, type, quality) => {
      const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight), pr = renderer.getPixelRatio()
      renderer.setPixelRatio(Math.max(pr, Math.min(4, 1600 / w)))
      renderer.setSize(w, h, false)
      const hidden: THREE.Object3D[] = []
      scene.traverse((o) => { if (o.userData.knob && o.visible) { o.visible = false; hidden.push(o) } })
      renderer.render(scene, camera)
      rawBlob(cb, type, quality)
      for (const o of hidden) o.visible = true
      renderer.setPixelRatio(pr)
      renderer.setSize(w, h, false)
      invalidate()
    }
    onCanvas?.(dom)
    const scene = new THREE.Scene()
    scene.background = backdrop()
    // Luz de estudio: el entorno da reflejos suaves (metal, cubiertas) y el sol hace la sombra.
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = 0.4
    pmrem.dispose()
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8478, 0.3))
    const sun = new THREE.DirectionalLight(0xfff1dd, 2.6)
    sun.position.set(2.2, 4, 3.2)
    sun.castShadow = true
    // En el teléfono la sombra va a la mitad de tamaño: se ve igual en pantalla chica y pesa la cuarta parte.
    const phone = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 700
    sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048)
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.02
    sun.shadow.radius = 5
    scene.add(sun)
    scene.add(sun.target)
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshStandardMaterial({ map: planks(), roughness: 0.78, transparent: true, alphaMap: fadeMap() }))
    floor.receiveShadow = true
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.001
    scene.add(floor)
    const camera = new THREE.PerspectiveCamera(38, Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight), 0.05, 50)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.maxPolarAngle = Math.PI * 0.52
    const group = new THREE.Group(), marcas = new THREE.Group(), vuelo = new THREE.Group()
    vuelo.userData.knob = true
    scene.add(group, marcas, vuelo)
    // Agarrar y arrastrar piezas: si el dedo cae en una pieza movible, la cámara se queda quieta y la pieza sigue al dedo
    // sobre su eje. Un toque sin arrastrar avisa qué punto se tocó (para elegir un espacio o un módulo).
    const ray = new THREE.Raycaster()
    const ndc = (e: PointerEvent) => { const r = dom.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1) }
    const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }
    let drag: { id: string; axis: THREE.Vector3; sign: number; plane: THREE.Plane; start: THREE.Vector3; pid: number; moved: boolean; x: number; y: number; /** Píxeles de pantalla por metro sobre el eje, medidos al agarrar. */ sx: number; sy: number } | undefined
    let tap: { x: number; y: number } | undefined
    const grabOf = (o: THREE.Object3D | null): { id: string; axis: 'x' | 'y' | 'z'; sign: number } | undefined => { for (let c = o; c; c = c.parent) { if (c.userData.grab) return c.userData.grab; if (cb.current.agarra && mismaRef(c.userData.ref, cb.current.agarra)) return { id: 'pieza', axis: cb.current.agarraEje, sign: 1 } } return undefined }
    const refDe = (o: THREE.Object3D | null): BoxRef | undefined => { for (let c = o; c; c = c.parent) if (c.userData.ref) return c.userData.ref; return undefined }
    const toca = () => ray.intersectObjects([...group.children, ...marcas.children], true).find((x) => (x.object as THREE.Mesh).isMesh)
    // Cuántos píxeles se mueve en pantalla un metro sobre el eje, visto desde la cámara de ahora. El arrastre se mide
    // con esto (y no contra la escena) para que no se dispare cuando el mueble cambia de tamaño y se vuelve a centrar.
    const screenAxis = (at: THREE.Vector3, axis: THREE.Vector3) => {
      const r = dom.getBoundingClientRect()
      const a = at.clone().project(camera), b = at.clone().add(axis).project(camera)
      return { sx: ((b.x - a.x) * r.width) / 2, sy: (-(b.y - a.y) * r.height) / 2 }
    }
    // ── Dejar presionada una pieza: se levanta y va con el dedo hasta soltarla. Mover rápido sigue siendo girar o arrastrar.
    let espera: { t: number; pid: number; x: number; y: number; dedo: boolean } | undefined
    let lleva: { pid: number; x: number; y: number; x0: number; y0: number; dedo: boolean; movio: boolean; /** Se canceló: solo falta que levante el dedo. */ fuera?: boolean; w: number; h: number; de: THREE.Vector3; raf: number; toca: () => void } | undefined
    let vuela = 0, regresa: (() => void) | undefined
    const sinEspera = () => { if (espera) { clearTimeout(espera.t); espera = undefined } }
    const rayo = (x: number, y: number) => { const q = dom.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((x - q.left) / q.width) * 2 - 1, -((y - q.top) / q.height) * 2 + 1), camera); return ray.ray }
    const pxM = (at: THREE.Vector3) => (2 * Math.max(0.1, at.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()))) * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, dom.clientHeight)
    const aMm = (q: THREE.Vector3) => ({ x: (q.x - group.position.x) * 1000 + cb.current.W / 2, y: (q.y - group.position.y) * 1000, z: (q.z - group.position.z) * 1000 + cb.current.D / 2 })
    const apunta = (x: number, y: number): Apunta => {
      const en = (z: number) => { const q = rayo(x, y).intersectPlane(new THREE.Plane(AX.z, -((z - cb.current.D / 2) / 1000 + group.position.z)), new THREE.Vector3()); return q ? aMm(q) : undefined }
      return { en, mmPx: pxM(new THREE.Vector3(0, 0, cb.current.D / 2000).add(group.position)) * 1000 }
    }
    bajo.current = (x, y) => { const q = dom.getBoundingClientRect(); return x >= q.left && x <= q.right && y >= q.top && y <= q.bottom ? apunta(x, y) : undefined }
    const sinVuelo = () => { cancelAnimationFrame(vuela); vuela = 0; empty(vuelo); regresa?.(); regresa = undefined; invalidate() }
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    /** Se acomoda suave en ese lugar y desaparece. */
    const posa = (c: THREE.Vector3) => {
      cancelAnimationFrame(vuela)
      if (quieto) { sinVuelo(); return }
      const p0 = vuelo.position.clone(), k0 = vuelo.scale.x, t0 = performance.now()
      const paso = () => {
        const t = Math.min(1, (performance.now() - t0) / 180), q = 1 - (1 - t) ** 3
        vuelo.position.lerpVectors(p0, c, q); vuelo.scale.setScalar(k0 + (1 - k0) * q)
        invalidate()
        if (t < 1) vuela = requestAnimationFrame(paso); else sinVuelo()
      }
      paso()
    }
    /** La copia sigue al dedo, un poco arriba para que no la tape. */
    const sigue = () => {
      const l = lleva
      if (!l || l.fuera) return
      const u = pxM(l.de), k = Math.min(1, (96 * u) / Math.max(l.w, l.h)), alto = (l.h * k) / u / 2, q = dom.getBoundingClientRect()
      const y = l.movio && l.dedo ? Math.max(q.top + alto + 4, l.y - Math.min(alto, 48) - 28) : l.y, n = camera.getWorldDirection(new THREE.Vector3())
      const va = l.movio ? rayo(l.x, y).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, l.de), new THREE.Vector3()) : l.de.clone().add(new THREE.Vector3(0, 8 * u, 0)), f = quieto ? 1 : 0.35
      if (va) vuelo.position.lerp(va, f)
      vuelo.scale.setScalar(vuelo.scale.x + ((l.movio ? k : 1) - vuelo.scale.x) * f)
      invalidate()
      // Quieto no gasta: vuelve a seguir cuando el dedo se mueve.
      vuela = va && (vuelo.position.distanceTo(va) > u || Math.abs(vuelo.scale.x - (l.movio ? k : 1)) > 0.01) ? requestAnimationFrame(sigue) : 0
    }
    const levanta = () => {
      const w = espera
      espera = undefined
      if (!w || !cb.current.onHold) return
      const px = (dx: number, dy: number) => { rayo(w.x + dx, w.y + dy); return toca() }, h0 = px(0, 0)
      if (h0?.object.userData.knob) return
      const a = apunta(w.x, w.y), ref = h0 && refDe(h0.object), en = (h: typeof h0) => (h ? aMm(h.point) : { ...a.en(cb.current.D) ?? { x: -1e6, y: 0 }, z: 0 }), p = en(h0), toques: Toque[] = [{ p, ref }]
      // Un tubo o una tabla de canto miden pocos píxeles: con el dedo se busca alrededor, sin contar costados ni divisiones; una tabla fija, solo si está muy cerca.
      if (w.dedo && (!ref || ref.part === 'fondo')) for (const [dx, dy] of [[-7, 0], [7, 0], [0, -7], [0, 7], [-14, 0], [14, 0], [0, -14], [0, 14]]) { const o = px(dx, dy), q = o && refDe(o.object); if (q && (['cajon', 'repisa', 'tubo', 'puerta', 'libre', 'accesorio'].includes(q.part) || (q.part === 'repisa_fija' && Math.abs(dx + dy) < 8))) { toques.unshift({ p: en(o), ref: q }); break } }
      const cajas = cb.current.onHold(toques, a)
      if (!cajas?.length) return
      if (drag) { const d = drag; drag = undefined; cb.current.onGrab?.(d.id, 0, 'end') }
      tap = undefined
      controls.enabled = false
      dom.style.cursor = 'grabbing'
      dom.setPointerCapture(w.pid)
      sinVuelo()
      // Lo que se levantó deja su hueco; la copia se arma con las mismas cajas, a través de las que se ve.
      const x = Math.min(...cajas.map((c) => c.x)), y = Math.min(...cajas.map((c) => c.y)), z = Math.min(...cajas.map((c) => c.z)), W1 = Math.max(...cajas.map((c) => c.x + c.w)) - x, H1 = Math.max(...cajas.map((c) => c.y + c.h)) - y, D1 = Math.max(...cajas.map((c) => c.z + c.d)) - z
      const centro = (c: Caja) => new THREE.Vector3((c.x + c.w / 2 - cb.current.W / 2) / 1000, (c.y + c.h / 2) / 1000, (c.z + c.d / 2 - cb.current.D / 2) / 1000)
      const c0 = centro({ x, y, z, w: W1, h: H1, d: D1 }), mt = new THREE.MeshBasicMaterial({ color: 0xc9a24a, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false }), li = new THREE.LineBasicMaterial({ color: 0x5a4410, depthTest: false, transparent: true })
      for (const c of cajas) {
        const g = new THREE.BoxGeometry(c.w / 1000, c.h / 1000, c.d / 1000), o = new THREE.Mesh(g, mt), l = new THREE.LineSegments(new THREE.EdgesGeometry(g), li)
        o.position.copy(centro(c)).sub(c0); o.renderOrder = 20; l.renderOrder = 21; o.add(l); vuelo.add(o)
      }
      const o = st.current?.hecho, ocultas = o ? o.objs.filter((obj, i) => obj.visible && o.boxes[i].ref && cajas.some((c) => mismaRef(c.ref, o.boxes[i].ref))) : []
      ocultas.forEach((q) => { q.visible = false })
      regresa = () => ocultas.forEach((q) => { q.visible = true })
      const de = c0.add(group.position)
      vuelo.position.copy(de); vuelo.scale.setScalar(1)
      lleva = { pid: w.pid, x: w.x, y: w.y, x0: w.x, y0: w.y, dedo: w.dedo, movio: false, w: W1 / 1000, h: H1 / 1000, de, raf: 0, toca: () => { if (h0) cb.current.onTap?.(p, ref) } }
      window.addEventListener('keydown', escape, true)
      sigue()
    }
    // En un teléfono lento los movimientos llegan tarde: antes de levantar se dejan pasar los que estén en fila.
    const yaPaso = () => { const w = espera; if (w) requestAnimationFrame(() => { if (espera === w) w.t = window.setTimeout(levanta, 0) }) }
    /** Lo deja donde está el dedo (`si`) o lo regresa a su lugar. */
    const suelta = (si: boolean) => {
      const l = lleva
      if (!l || l.fuera) return
      cancelAnimationFrame(l.raf)
      l.fuera = true
      window.removeEventListener('keydown', escape, true)
      const c = cb.current.onCarry?.(si && l.movio ? apunta(l.x, l.y) : undefined, si && l.movio ? 'end' : 'cancel')
      posa(c ? new THREE.Vector3((c.x + c.w / 2 - cb.current.W / 2) / 1000, (c.y + c.h / 2) / 1000, (c.z + c.d / 2 - cb.current.D / 2) / 1000).add(group.position) : l.de)
      // Lo dejó presionado sin moverlo: cuenta como un toque.
      if (si && !l.movio) l.toca()
    }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); suelta(false) } }
    const sinMenu = (e: Event) => { if (cb.current.onHold) e.preventDefault() }
    const down = (e: PointerEvent) => {
      // Un segundo dedo cancela lo que se traía (o es para acercar: ya no se levanta nada).
      if (!e.isPrimary) sinEspera()
      if (lleva) { e.stopImmediatePropagation(); suelta(false); return }
      tap = { x: e.clientX, y: e.clientY }
      if (cb.current.onHold && e.isPrimary && !e.button) { sinEspera(); espera = { t: window.setTimeout(yaPaso, 300), pid: e.pointerId, x: e.clientX, y: e.clientY, dedo: e.pointerType !== 'mouse' } }
      if (!cb.current.onGrab || !e.isPrimary) return
      const cast = (dx: number, dy: number) => {
        const v = ndc(e); const r = dom.getBoundingClientRect()
        ray.setFromCamera(new THREE.Vector2(v.x + (dx / r.width) * 2, v.y - (dy / r.height) * 2), camera)
        const h = toca()
        return h && grabOf(h.object) ? h : undefined
      }
      // Con el dedo es difícil atinarle a una división de 15 mm: si no cayó justo, se busca alrededor (unos 14 px).
      let hit = cast(0, 0)
      if (!hit && e.pointerType !== 'mouse') for (const [dx, dy] of [[-8, 0], [8, 0], [0, -8], [0, 8], [-14, 0], [14, 0], [0, -14], [0, 14], [-10, -10], [10, -10], [-10, 10], [10, 10]]) { hit = cast(dx, dy); if (hit) break }
      const g = hit && grabOf(hit.object)
      if (!hit || !g) return
      e.stopImmediatePropagation()
      e.preventDefault()
      const axis = AX[g.axis]
      // Plano que contiene el eje de arrastre y da lo más de frente posible a la cámara.
      const view = camera.getWorldDirection(new THREE.Vector3())
      const n = view.clone().sub(axis.clone().multiplyScalar(view.dot(axis))).normalize()
      drag = { id: g.id, axis, sign: g.sign, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, hit.point), start: hit.point.clone(), pid: e.pointerId, moved: false, x: e.clientX, y: e.clientY, ...screenAxis(hit.point, axis) }
      dom.setPointerCapture(e.pointerId)
      controls.enabled = false
      dom.style.cursor = 'grabbing'
      cb.current.onGrab(g.id, 0, 'start')
    }
    const deltaOf = (e: PointerEvent) => {
      if (!drag) return 0
      const len2 = drag.sx * drag.sx + drag.sy * drag.sy
      if (len2 < 1) return 0
      return (((e.clientX - drag.x) * drag.sx + (e.clientY - drag.y) * drag.sy) / len2) * 1000 * drag.sign
    }
    const move = (e: PointerEvent) => {
      if (lleva) {
        e.stopImmediatePropagation()
        const l = lleva
        if (l.fuera || e.pointerId !== l.pid) return
        l.x = e.clientX; l.y = e.clientY
        if (!l.movio && Math.hypot(l.x - l.x0, l.y - l.y0) < 10) return
        l.movio = true
        host.current?.classList.toggle('hud-abajo', l.y - dom.getBoundingClientRect().top < dom.clientHeight * 0.45)
        if (!vuela) vuela = requestAnimationFrame(sigue)
        l.raf ||= requestAnimationFrame(() => { l.raf = 0; if (!l.fuera) cb.current.onCarry?.(apunta(l.x, l.y), 'move') })
        return
      }
      // El dedo nunca está quieto del todo: hasta 10 px sigue contando como presionado.
      if (espera && e.pointerId === espera.pid && Math.hypot(e.clientX - espera.x, e.clientY - espera.y) >= (espera.dedo ? 10 : 5)) sinEspera()
      if (drag && e.pointerId === drag.pid) {
        e.stopImmediatePropagation()
        // Hasta que el dedo se mueve unos píxeles no cuenta como arrastre (un toque no debe mover nada).
        if (!drag.moved && (espera || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5)) return
        drag.moved = true
        cb.current.onGrab?.(drag.id, deltaOf(e), 'move')
        return
      }
      if (cb.current.onGrab && e.pointerType === 'mouse' && !e.buttons) {
        ray.setFromCamera(ndc(e), camera)
        const hit = toca()
        dom.style.cursor = hit && grabOf(hit.object) ? 'grab' : ''
      }
    }
    const up = (e: PointerEvent) => {
      if (espera?.pid === e.pointerId) sinEspera()
      if (lleva) {
        if (e.pointerId !== lleva.pid) return
        suelta(e.type === 'pointerup')
        lleva = undefined; tap = undefined
        controls.enabled = true
        dom.style.cursor = ''
        host.current?.classList.remove('hud-abajo')
        return
      }
      if (drag && e.pointerId === drag.pid) {
        e.stopImmediatePropagation()
        const d = drag
        const delta = e.type === 'pointercancel' || !drag.moved ? 0 : deltaOf(e)
        drag = undefined
        controls.enabled = true
        dom.style.cursor = ''
        cb.current.onGrab?.(d.id, delta, 'end')
      }
      if (tap && cb.current.vivo && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8 && e.type === 'pointerup') {
        ray.setFromCamera(ndc(e), camera)
        mueve.current?.toca(toca()?.object ?? null)
      } else if (tap && cb.current.onTap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 6 && e.type === 'pointerup') {
        ray.setFromCamera(ndc(e), camera)
        const hit = toca()
        if (hit) {
          let ref = refDe(hit.object)
          // Una tabla de canto mide unos 3 píxeles: si con el dedo se cayó en el fondo, se busca una pieza pegada al toque.
          if (ref?.part === 'fondo' && e.pointerType !== 'mouse') {
            const v = ndc(e), r = dom.getBoundingClientRect()
            for (const [dx, dy] of [[-6, 0], [6, 0], [0, -6], [0, 6]]) { ray.setFromCamera(new THREE.Vector2(v.x + (dx / r.width) * 2, v.y - (dy / r.height) * 2), camera); const otra = refDe(toca()?.object ?? null); if (otra && otra.part !== 'fondo') { ref = otra; break } }
          }
          const p = hit.point.clone().sub(group.position)
          cb.current.onTap({ x: p.x * 1000 + cb.current.W / 2, y: p.y * 1000, z: p.z * 1000 + cb.current.D / 2 }, ref, apunta(e.clientX, e.clientY))
        } else if (cb.current.huecos) {
          const p = ray.ray.intersectPlane(new THREE.Plane(AX.z, cb.current.D / 2000 - group.position.z), new THREE.Vector3())?.sub(group.position)
          if (p) cb.current.onTap({ x: p.x * 1000 + cb.current.W / 2, y: p.y * 1000, z: 0 }, undefined, apunta(e.clientX, e.clientY))
        }
      }
      tap = undefined
    }
    dom.addEventListener('pointerdown', down, true)
    dom.addEventListener('pointermove', move, true)
    dom.addEventListener('pointerup', up, true)
    dom.addEventListener('pointercancel', up, true)
    dom.addEventListener('contextmenu', sinMenu)
    // Se dibuja solo cuando hace falta: al cambiar algo, mientras la cámara sigue moviéndose (el giro se frena suave) o
    // mientras una pared se está haciendo transparente. Quieto no gasta batería, y fuera de la pantalla tampoco.
    let needs = true, onScreen = true, inTick = false
    const awake = () => onScreen && !document.hidden
    const invalidate = () => { needs = true; if (!s.raf && !inTick && awake()) s.raf = requestAnimationFrame(tick) }
    const tick = () => {
      s.raf = 0
      if (!awake()) return
      inTick = true
      const moved = controls.update()
      inTick = false
      // Plano del cuarto: la pared que queda entre la cámara y el cuarto se hace transparente para ver adentro.
      let fading = false
      for (const w of s.walls) {
        const front = (camera.position.x - w.x) * w.nx + (camera.position.z - w.z) * w.nz < 0
        const want = front ? 0.12 : 1
        if (Math.abs(w.mat.opacity - want) > 0.01) { w.mat.opacity += (want - w.mat.opacity) * 0.25; w.mat.depthWrite = w.mat.opacity > 0.9; fading = true }
      }
      if (needs || moved || fading) renderer.render(scene, camera)
      needs = false
      if (moved || fading) s.raf = requestAnimationFrame(tick)
    }
    const s = { renderer, scene, camera, controls, group, marcas, hecho: undefined, raf: 0, invalidate, photo: undefined as THREE.Texture | undefined, floor, sun, walls: [] as { mat: THREE.MeshStandardMaterial; x: number; z: number; nx: number; nz: number }[] }
    st.current = s
    controls.addEventListener('change', invalidate)
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) invalidate() })
    io.observe(el)
    const onShow = () => { if (!document.hidden) invalidate() }
    document.addEventListener('visibilitychange', onShow)
    invalidate()
    // El lienzo sigue el tamaño de su caja (que tiene proporción fija en el CSS).
    const ro = new ResizeObserver(() => { const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); invalidate() })
    ro.observe(el)
    return () => { sinEspera(); window.removeEventListener('keydown', escape, true); cancelAnimationFrame(vuela); empty(vuelo); dom.removeEventListener('contextmenu', sinMenu); dom.removeEventListener('pointerdown', down, true); dom.removeEventListener('pointermove', move, true); dom.removeEventListener('pointerup', up, true); dom.removeEventListener('pointercancel', up, true); cancelAnimationFrame(s.raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onShow); controls.removeEventListener('change', invalidate); controls.dispose(); empty(group); empty(marcas); visto.current = undefined; s.photo?.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); st.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Cocina: la cámara se pone del lado abierto (frente a las paredes con muebles), a la altura de quien entra.
  const kdir = useMemo(() => {
    if (view !== 'cocina') return ''
    const ws = boxes.filter((b) => b.role === 'pared' && b.face)
    if (!ws.length || ws.length > 3) return ''
    let x = 0, z = 0
    for (const b of ws) { x += b.face === '+x' ? 1 : b.face === '-x' ? -1 : 0; z += b.face === '+z' ? 1 : b.face === '-z' ? -1 : 0 }
    return Math.hypot(x, z) < 0.5 ? '' : `${x},${z}`
  }, [boxes, view])
  // Con patas de madera se acotan también ellas y el cuerpo.
  const patas = useMemo(() => (view === 'cocina' ? 0 : boxes.find((b) => b.name === 'Pata de madera')?.h ?? 0), [boxes, view])
  /** Acomoda la cámara para que quepa todo: de tres cuartos (lo normal), de frente o de lado. */
  const frame = useRef<(v: Shot) => void>(() => {})
  frame.current = (v) => {
    const s = st.current
    if (!s || walk) return
    const fov = (s.camera.fov * Math.PI) / 180, asp = Math.max(0.5, s.camera.aspect)
    const w = W / 1000 + (dims && view !== 'cocina' ? (patas ? 1.25 : 0.75) : 0), h = H / 1000, d = D / 1000
    let dir: THREE.Vector3, need: number, ty = h / 2, tx = dims && view !== 'cocina' ? (patas ? 0.05 : 0.3) : 0
    if (view === 'cocina' && kdir) {
      const [nx, nz] = kdir.split(',').map(Number), len = Math.hypot(nx, nz)
      const ux = nx / len, uz = nz / len, k = v === 'lado' ? -0.75 : v === 'frente' ? 0 : 0.32
      dir = new THREE.Vector3(ux + uz * k, v === 'frente' ? 0.3 : 0.42, uz - ux * k).normalize()
      // En una pantalla parada se ve de esquina a esquina: cuentan las dos paredes.
      need = Math.max(2.5, Math.max(Math.max(w, d) * 0.95, asp < 0.8 ? (w + d) * 0.75 : 0) / asp) * 1.08; ty = 1; tx = 0
    } else if (view === 'cocina') {
      dir = (v === 'lado' ? new THREE.Vector3(1, 0.7, 0.4) : v === 'frente' ? new THREE.Vector3(0, 0.9, 1) : new THREE.Vector3(0.35, 0.75, 1)).normalize()
      need = Math.max(d + 1, w / asp) * 1.25
    } else {
      dir = (v === 'lado' ? new THREE.Vector3(1, 0.22, 0.5) : v === 'frente' ? new THREE.Vector3(0.06, 0.12, 1) : new THREE.Vector3(0.45, 0.28, 1)).normalize()
      need = Math.max(h, (v === 'lado' ? d + w * 0.55 : w + d / 2) / asp) * 1.25
    }
    const dist = need / (2 * Math.tan(fov / 2)) + (view === 'cocina' && kdir ? Math.max(w, d) * 0.5 : d)
    const pp = s.group.userData.who as { who: THREE.Sprite; tag: THREE.Sprite; hw: number; hd: number; up: number } | undefined
    if (pp) {
      // De lado, la persona se pasa al frente para no tapar el mueble.
      const [px, pz] = v === 'lado' ? [0, pp.hd + 0.6] : [pp.hw + 0.62, pp.hd * 0.2]
      pp.who.position.set(px, 0, pz); pp.tag.position.set(px, pp.up, pz)
    }
    centro.current = { W, D }
    s.group.position.set(0, 0, 0); s.marcas.position.set(0, 0, 0)
    s.controls.target.set(tx, ty, 0)
    s.camera.position.set(tx + dir.x * dist, ty + dir.y * dist, dir.z * dist)
    s.controls.minDistance = dist * 0.3
    s.controls.maxDistance = dist * 3
    s.controls.update()
  }
  useEffect(() => { onApi?.({ todo: (k) => mueve.current?.todo(k), apunta: (x, y) => bajo.current(x, y), look: (v) => { frame.current(v); const s = st.current; if (s) { s.renderer.render(s.scene, s.camera); s.invalidate() } } }) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Encuadre cuando cambian las medidas; en el editor (`encuadre`) solo la primera vez y cuando se pide.
  useEffect(() => {
    const s = st.current
    if (!s) return
    // La sombra cubre justo el mueble o el cuarto: así sale nítida sin importar el tamaño.
    const r = Math.max(W, D, H) / 1000 * 0.9 + 0.6
    const cam = s.sun.shadow.camera
    cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 0.1; cam.far = r * 8
    cam.updateProjectionMatrix()
    s.sun.position.set(r * 1.1, r * 2.2 + H / 1000, r * 1.7)
    s.sun.target.position.set(0, H / 2000, 0)
    if (walk) {
      // Parado adentro a la altura de los ojos: el dedo voltea a ver alrededor.
      const ex = (walk.x - W / 2) / 1000, ez = (walk.z - D / 2) / 1000, len = Math.hypot(walk.dx, walk.dz) || 1
      s.camera.fov = 68; s.camera.updateProjectionMatrix()
      s.camera.position.set(ex, 1.6, ez)
      s.controls.target.set(ex + (walk.dx / len) * 0.25, 1.55, ez + (walk.dz / len) * 0.25)
      s.controls.minDistance = s.controls.maxDistance = 0.25
      s.controls.enableZoom = false; s.controls.enablePan = false
      s.controls.maxPolarAngle = Math.PI * 0.85
      s.controls.update()
      s.invalidate()
      return
    }
    s.camera.fov = 38; s.camera.updateProjectionMatrix()
    s.controls.enableZoom = true; s.controls.enablePan = true
    s.controls.maxPolarAngle = Math.PI * 0.52
    const este = encuadre === undefined ? undefined : `${encuadre} ${dims}`
    if (este === undefined || visto.current !== este) frame.current('tres')
    else { s.group.position.set((W - centro.current.W) / 2000, 0, (D - centro.current.D) / 2000); s.marcas.position.copy(s.group.position) }
    visto.current = este
    s.invalidate()
  }, [W, H, D, encuadre, view, dims, kdir, walk?.x, walk?.z, walk?.dx, walk?.dz]) // eslint-disable-line react-hooks/exhaustive-deps

  // Piezas del mueble.
  useEffect(() => {
    const s = st.current
    if (!s) return
    // Al arrastrar solo se estiran y se corren las piezas que ya están; al soltar se arma bien.
    if (moviendo && s.hecho && sigueIgual(s.hecho.boxes, boxes)) {
      const { boxes: de, objs, extras } = s.hecho
      extras.forEach((o) => { o.visible = false })
      boxes.forEach((b, i) => {
        const a = de[i], o = objs[i], k = (x: number, y: number) => (y > 0 ? x / y : 1)
        const j = o.userData.pega as number | undefined
        if (j != null) {
          // Va colgado de su puerta o su cajón, que ya se estiró: se le descuenta.
          const f = boxes[j], g = de[j], e = [k(f.w, g.w), k(f.h, g.h), k(f.d, g.d)]
          o.scale.set(k(b.w, a.w) / e[0], k(b.h, a.h) / e[1], k(b.d, a.d) / e[2])
          o.position.set((b.x + b.w / 2 - f.x - f.w / 2) / 1000 / e[0], (b.y + b.h / 2 - f.y - f.h / 2) / 1000 / e[1], (b.z + b.d / 2 - f.z - f.d / 2) / 1000 / e[2])
          return
        }
        const tubo = b.role === 'tubo' && !b.acc
        if (tubo) o.scale.set(1, b.w >= b.d ? k(b.w, a.w) : k(b.d, a.d), 1)
        else o.scale.set(k(b.w, a.w), k(b.h, a.h), k(b.d, a.d))
        o.position.set((b.x + b.w / 2 - W / 2) / 1000, (tubo ? b.y + 12 : b.y + b.h / 2) / 1000, (b.z + b.d / 2 - D / 2) / 1000)
      })
      s.invalidate()
      return
    }
    empty(s.group)
    const objs: THREE.Object3D[] = []
    s.hecho = undefined
    // La foto del color se conserva entre armados: si no, cada cambio parpadea sin ella.
    if (s.photo && s.photo.name !== texture) { s.photo.dispose(); s.photo = undefined }
    s.walls = []
    // Si la foto del color termina de cargar cuando ya se armó otra cosa, no se usa.
    let stale = false
    const base = new THREE.Color(color)
    const mat = new THREE.MeshStandardMaterial({ color: base, roughness: 0.72 })
    const front = new THREE.MeshStandardMaterial({ color: base.clone().offsetHSL(0, 0, 0.03), roughness: 0.55 })
    if (!texture) {
      mat.map = grain(base); mat.color.set(0xffffff)
      front.map = grain(base.clone().offsetHSL(0, 0, 0.03)); front.color.set(0xffffff)
    }
    if (texture) {
      const pon = (t: THREE.Texture) => { mat.map = t; front.map = t; mat.color.set(0xffffff); front.color.set(0xffffff); mat.needsUpdate = true; front.needsUpdate = true }
      if (s.photo) pon(s.photo)
      else new THREE.TextureLoader().load(texture, (t) => {
        if (stale || st.current !== s) { t.dispose(); return }
        s.photo = t; t.name = texture
        t.colorSpace = THREE.SRGBColorSpace
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        pon(t)
        s.invalidate()
      })
    }
    // Lo que va de otro color: un material por color, y uno más claro para los frentes.
    const pintados = new Map<string, THREE.MeshStandardMaterial>()
    const pinta = (t: Tono, frente = false): THREE.MeshStandardMaterial => {
      const url = t.m ? fotos?.[t.m] : undefined, key = `${url ?? t.hex} ${frente}`, ya = pintados.get(key)
      if (ya) return ya
      const c = new THREE.Color(t.hex).offsetHSL(0, 0, frente ? 0.03 : 0), x = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: frente ? 0.55 : 0.72, map: grain(c) })
      if (url) void fotoDe(url).then((f) => { if (stale || st.current !== s) return; x.map = f; x.needsUpdate = true; s.invalidate() }, () => {})
      pintados.set(key, x)
      return x
    }
    const back = new THREE.MeshStandardMaterial({ color: 0xcfc9bd, roughness: 0.9 })
    const metal = new THREE.MeshStandardMaterial({ color: base.getHSL({ h: 0, s: 0, l: 0 }).l > 0.45 ? 0x8f949a : 0xd9dcdf, metalness: 1, roughness: 0.3 })
    const edge = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2 })
    const counter = new THREE.MeshStandardMaterial({ color: new THREE.Color(counterColor ?? '#d8d4cc'), roughness: 0.22 })
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9cdd1, metalness: 0.9, roughness: 0.32 })
    const cook = new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.2 })
    const wall = new THREE.MeshStandardMaterial({ color: new THREE.Color(wallColor ?? '#ece9e2'), roughness: 1 })
    const piso = new THREE.MeshStandardMaterial({ color: new THREE.Color(floorColor ?? '#c9c2b4'), roughness: 0.8 })
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fc4dc, transparent: true, opacity: 0.35, roughness: 0.1 })
    // Las corredizas siempre tapan una parte: abiertas se ven a través, para enseñar y tocar lo de atrás.
    const fantasma = new THREE.MeshStandardMaterial({ color: base, transparent: true, opacity: 0.16, roughness: 0.55, depthWrite: false })
    const ref = new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.9 })
    const white = new THREE.MeshStandardMaterial({ color: 0xf7f6f2, roughness: 0.7 })
    const fabric = new THREE.MeshStandardMaterial({ color: 0x7d8a96, roughness: 1 })
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a7451, roughness: 0.7 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.45, metalness: 0.3 })
    const cloth = [0x4a5a6c, 0x8c6f5a, 0xd9d2c4, 0x2f3a45, 0x9aa7a0, 0xb65f4d, 0xe6e1d6, 0x6d7f5c].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }))
    s.floor.visible = !boxes.some((b) => b.role === 'piso')
    const m = (v: number) => v / 1000
    // Centro del mueble en x y z.
    const cx = (x: number, w: number) => m(x + w / 2 - W / 2)
    const cz = (z: number, d: number) => m(z + d / 2 - D / 2)
    const mats: Mats = { mat, front, back, metal, counter, steel, cook, glass, white, fabric, wood, dark }
    /** Donde hay un accesorio no se pone ropa de adorno. */
    const estorba = (x: number, y: number, w: number, h: number) => boxes.some((c) => c.acc && c.x < x + w && c.x + c.w > x && c.y < y + h && c.y + c.h > y)
    // La caja de un accesorio no se ve, pero ahí se toca.
    const nada = new THREE.MeshBasicMaterial({ visible: false })
    for (const b of boxes) {
      if (b.acc && !b.acc.tabla) {
        const o = new THREE.Group(), toca = new THREE.Mesh(new THREE.BoxGeometry(m(b.w), m(b.h), m(b.d)), nada), g = dibujaAcc(THREE, b, mats), fuera = afueraAcc(THREE, b, boxes, mats)
        // Lo que sale jalando se corre con todo y su caja, hacia donde ve.
        const abre = (k: number) => { const z = abreAcc(g, k); toca.position.set(Math.sin(giroDe(b.face)) * z, 0, Math.cos(giroDe(b.face)) * z) }
        o.add(toca, g)
        if (fuera) o.add(fuera)
        if (vivo && !b.acc.pega && g.userData.movil) o.userData.hoja = { abre }
        else if (open && !b.acc.pega && !trasCorrediza(boxes, { ...b, drawer: true })) { abre(1); o.userData.hoja = { abre } }
        o.userData.grab = b.grab; o.userData.ref = b.ref
        o.position.set(cx(b.x, b.w), m(b.y + b.h / 2), cz(b.z, b.d))
        s.group.add(o); objs.push(o)
        continue
      }
      if (b.role === 'tubo') {
        const alongX = b.w >= b.d
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(m(12), m(12), m(alongX ? b.w : b.d), 16), metal)
        if (alongX) rod.rotation.z = Math.PI / 2
        else rod.rotation.x = Math.PI / 2
        rod.position.set(cx(b.x, b.w), m(b.y + 12), cz(b.z, b.d))
        rod.castShadow = true
        rod.userData.grab = b.grab; rod.userData.ref = b.ref
        s.group.add(rod); objs.push(rod)
        continue
      }
      // Las puertas de vidrio del editor abren igual que las de tablero.
      const cristal = b.role === 'vidrio' && b.ref?.part === 'puerta'
      if (b.role === 'frente' || cristal) {
        // El frente se arma como si viera hacia +z y luego se gira hacia donde ve de verdad.
        const side = !b.face || b.face === '+z' || b.face === '-z'
        const fw = side ? b.w : b.d, th = side ? b.d : b.w
        const holder = new THREE.Group()
        holder.userData.grab = b.grab; holder.userData.ref = b.ref
        holder.position.set(cx(b.x, b.w), m(b.y + b.h / 2), cz(b.z, b.d))
        holder.rotation.y = b.face === '+x' ? Math.PI / 2 : b.face === '-x' ? -Math.PI / 2 : b.face === '-z' ? Math.PI : 0
        const geo = new THREE.BoxGeometry(m(fw), m(b.h), m(th)), liso = b.tono ? pinta(b.tono, true) : front, seVe = open || vivo
        const alAire = open && b.corre != null, mesh = new THREE.Mesh(geo, alAire ? fantasma : cristal ? glass : liso)
        if (alAire) mesh.raycast = () => {}
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge))
        mesh.castShadow = mesh.receiveShadow = !cristal && !alAire
        if (shaker && !cristal && !alAire && Math.min(fw, b.h) >= 180) {
          // Marco shaker: cuatro tiras de 7 cm apenas salidas del frente.
          const t = m(70), out = m(5)
          for (const [w, h, x, y] of [[m(fw), t, 0, m(b.h) / 2 - t / 2], [m(fw), t, 0, -m(b.h) / 2 + t / 2], [t, m(b.h) - 2 * t, -m(fw) / 2 + t / 2, 0], [t, m(b.h) - 2 * t, m(fw) / 2 - t / 2, 0]] as const) {
            const strip = new THREE.Mesh(new THREE.BoxGeometry(w, h, out), liso)
            strip.position.set(x, y, m(th) / 2 + out / 2)
            strip.castShadow = true; strip.receiveShadow = true
            mesh.add(strip)
          }
        }
        // Jaladera de barra: tubo separado del frente con sus dos postes.
        const hinge = cristal ? ((b.ref?.i ?? 0) % 2 ? 'r' : 'l') : b.hinge
        // En la que abre hacia arriba va acostada, abajo y al centro.
        const acostada = b.drawer || b.sube
        const len = acostada ? m(Math.min(192, fw * 0.45)) : m(Math.min(192, b.h * 0.32))
        const pull = new THREE.Group()
        // Con jaladera especial o propia manda la del frente; las demás se dibujan como siempre.
        const jala = b.jala
        if (jala) {
          const donde = sitioJala(jala, { w: fw, h: b.h, drawer: b.drawer, hinge, sube: b.sube }), dib = dibujaJala(THREE, { ...jala, o: donde.o }, donde.o === 'v' ? b.h : fw, mats)
          if (dib) { if (donde.voltea) dib.rotation.z += Math.PI; pull.add(dib) }
          // Sobre el marco shaker, encima de su tira.
          const marco = mesh.children.length > 1 && (Math.abs(donde.x) > fw / 2 - 75 || Math.abs(donde.y) > b.h / 2 - 75)
          pull.position.set(m(donde.x), m(donde.y), m(th) / 2 + (marco ? m(5) : 0))
        } else if (handle === 'boton') {
          const knob = new THREE.Mesh(new THREE.SphereGeometry(m(14), 16, 12), metal)
          knob.position.z = m(24); knob.castShadow = true
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(m(5), m(7), m(20), 10), metal)
          stem.rotation.x = Math.PI / 2; stem.position.z = m(10)
          pull.add(knob, stem)
        }
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(m(6.5), m(6.5), len, 14), metal)
        if (acostada) bar.rotation.z = Math.PI / 2
        bar.position.z = m(26)
        bar.castShadow = true
        if (!jala && handle === 'barra') pull.add(bar)
        if (!jala && handle === 'barra') for (const k of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(m(4), m(4), m(26), 10), metal)
          post.rotation.x = Math.PI / 2
          post.position.set(acostada ? k * len * 0.36 : 0, acostada ? 0 : k * len * 0.36, m(13))
          pull.add(post)
        }
        if (!jala && b.sube) pull.position.set(0, m(Math.min(60, b.h / 3)) - m(b.h) / 2, m(th) / 2)
        else if (!jala) pull.position.set(b.drawer ? 0 : (hinge === 'r' ? -1 : 1) * (m(fw) / 2 - m(38)), b.drawer ? m(b.h) / 2 - m(Math.min(45, b.h / 3)) : 0, m(th) / 2)
        // Una hoja corrediza pasa por atrás de la otra: ahí no cabe jaladera salida. La del cajón de atrás de una puerta cerrada la atravesaría.
        if ((b.corre == null || (jala && ['embutida', 'concha', 'perfil'].includes(jala.k) && !alAire)) && !(b.drawer && !open && !vivo && trasOtro(boxes, b))) mesh.add(pull)
        if (b.corre != null) {
          mesh.position.x = open ? m(b.corre) : 0
          holder.userData.hoja = { mesh, corre: m(b.corre), pon: (q: number) => { mesh.position.x = m(b.corre!) * q } }
          holder.add(mesh)
        } else if (b.drawer) {
          // El cajón completo: dos costados, frente, contrafrente, fondo y sus correderas. Se jala con todo y su caja.
          const h0 = Math.min(altoCaja(b.h), b.h - 20), k = b.caja ?? { x: 20, y: (b.h - h0) / 2, w: fw - 40, h: h0, l: Math.max(200, Math.min(450, (side ? D : W) - 50)), corr: 0 }
          // En una cajonera, los de abajo salen más: así se ve lo de adentro de cada uno.
          const lugar = open ? boxes.filter((c) => c.drawer && c.ref && c.ref.node === b.ref?.node && c.ref.cuerpo === b.ref?.cuerpo && c.y > b.y).length : 0, suyos = boxes.filter((c) => c.drawer && c.ref && c.ref.node === b.ref?.node && c.ref.cuerpo === b.ref?.cuerpo).length
          const sale = m(k.l * 0.82) * (open && suyos > 1 ? 0.45 + 0.55 * (lugar / (suyos - 1)) : 1)
          const medio = seVe ? dibujaCajon(k, { fw, h: b.h, th, mesh, holder, caja: k.tono ? pinta(k.tono) : mat, fondo: back, metal: steel, edge }) : undefined
          const pon = (q: number) => { mesh.position.z = sale * q; if (medio) medio.position.z = (sale * q) / 2 }
          pon(open && !trasCorrediza(boxes, b) ? 1 : 0)
          holder.userData.hoja = { mesh, cajon: true, pon }
          holder.add(mesh)
        } else {
          // La puerta gira sobre su bisagra; la que sube, sobre su orilla de arriba.
          const pivot = new THREE.Group(), g = bisagraDe({ w: fw, h: b.h, d: th, hinge, sube: b.sube }), gira = !b.sube && conVecino(boxes, b) ? Math.sign(g.gira) * Math.min(Math.abs(g.gira), Math.PI / 2) : g.gira
          pivot.position.set(m(g.x), m(g.y), m(g.z)); mesh.position.set(-m(g.x), -m(g.y), -m(g.z))
          pivot.rotation[g.eje] = open ? gira : 0
          pivot.add(mesh)
          holder.add(pivot)
          holder.userData.hoja = { mesh, pivot, gira, eje: g.eje, pon: (q: number) => { pivot.rotation[g.eje] = gira * q } }
          if (seVe && !cristal) dibujaBisagras(b.bis ?? { n: b.sube ? 2 : hinges(b.h) }, { fw, h: b.h, th, hinge, sube: b.sube, mesh, holder, metal: steel })
        }
        s.group.add(holder); objs.push(holder)
        continue
      }
      const rueda = esRueda(b), geo = rueda ? new THREE.CylinderGeometry(m(b.h / 2), m(b.h / 2), m(b.w), 20).rotateZ(Math.PI / 2) : new THREE.BoxGeometry(m(b.w), m(b.h), m(b.d))
      const look = rueda ? cook : b.role === 'fondo' ? back : b.role === 'cubierta' ? counter : b.role === 'aparato' ? steel : b.role === 'tarja' ? steel : b.role === 'parrilla' ? cook : b.role === 'pared' ? wall : b.role === 'piso' ? piso : b.role === 'vidrio' ? glass : b.role === 'ref' ? ref : b.role === 'colchon' ? white : b.role === 'tela' ? fabric : b.role === 'madera' ? wood : mat, propio = b.tono && (look === mat || look === back) ? pinta(b.tono) : undefined
      let use: THREE.Material = propio ?? look
      if (b.role === 'pared' && b.face) {
        const wm = wall.clone()
        wm.transparent = true
        use = wm
        s.walls.push({ mat: wm, x: cx(b.x, b.w), z: cz(b.z, b.d), nx: b.face === '+x' ? 1 : b.face === '-x' ? -1 : 0, nz: b.face === '+z' ? 1 : b.face === '-z' ? -1 : 0 })
      }
      const mesh = new THREE.Mesh(geo, use)
      // Paredes, piso y vidrio reciben sombra pero no la hacen (si no, el cuarto queda a oscuras).
      mesh.receiveShadow = b.role !== 'vidrio'
      mesh.castShadow = b.role !== 'pared' && b.role !== 'piso' && b.role !== 'vidrio'
      if (b.role !== 'pared' && b.role !== 'piso' && b.role !== 'vidrio') mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge))
      // Los muros de un clóset empotrado solo se ven: el dedo pasa a lo de adentro.
      if (b.role === 'pared' && view !== 'cocina') mesh.raycast = () => {}
      mesh.userData.grab = b.grab; mesh.userData.ref = b.ref
      mesh.position.set(cx(b.x, b.w), m(b.y + b.h / 2), cz(b.z, b.d))
      s.group.add(mesh); objs.push(mesh)
      // Detalles que hacen que se reconozca qué es: se arman viendo hacia +z y se giran hacia donde ve la pieza.
      if (b.face && (b.role === 'aparato' || b.role === 'tarja' || b.role === 'parrilla')) {
        const sideways = b.face === '+z' || b.face === '-z'
        const fw = m(sideways ? b.w : b.d), th = m(sideways ? b.d : b.w), hh = m(b.h)
        const det = new THREE.Group()
        det.position.copy(mesh.position)
        det.rotation.y = b.face === '+x' ? Math.PI / 2 : b.face === '-x' ? -Math.PI / 2 : b.face === '-z' ? Math.PI : 0
        det.userData.grab = b.grab
        const put = (geo: THREE.BufferGeometry, mt: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0) => { const o = new THREE.Mesh(geo, mt); o.position.set(x, y, z); o.rotation.x = rx; o.rotation.z = rz; o.castShadow = true; det.add(o); return o }
        if (b.role === 'aparato' && b.h > 1200) {
          // Refrigerador: congelador arriba, puerta abajo, sus jaladeras y la rejilla de abajo.
          const cut = hh * 0.2
          put(new THREE.BoxGeometry(fw * 0.985, m(8), m(6)), dark, 0, cut, th / 2 + m(1))
          put(new THREE.BoxGeometry(fw, m(70), m(8)), dark, 0, -hh / 2 + m(35), th / 2 - m(2))
          put(new THREE.CylinderGeometry(m(9), m(9), hh * 0.16, 12), metal, -fw / 2 + m(55), cut + hh * 0.13, th / 2 + m(32))
          put(new THREE.CylinderGeometry(m(9), m(9), hh * 0.34, 12), metal, -fw / 2 + m(55), cut - hh * 0.24, th / 2 + m(32))
        } else if (b.role === 'aparato') {
          // Campana: filtros oscuros por debajo.
          put(new THREE.BoxGeometry(fw * 0.86, m(6), th * 0.8), dark, 0, -hh / 2 - m(2), 0)
        } else if (b.role === 'tarja') {
          // Tarja: tina hundida y llave de cuello alto pegada a la pared.
          put(new THREE.BoxGeometry(fw * 0.86, m(5), th * 0.72), dark, 0, m(3), m(18))
          put(new THREE.CylinderGeometry(m(24), m(28), m(40), 16), metal, 0, m(22), -th / 2 + m(34))
          put(new THREE.CylinderGeometry(m(11), m(11), m(300), 14), metal, 0, m(190), -th / 2 + m(34))
          put(new THREE.TorusGeometry(m(70), m(11), 10, 20, Math.PI), metal, 0, m(340), -th / 2 + m(104)).rotation.y = Math.PI / 2
          put(new THREE.CylinderGeometry(m(11), m(11), m(60), 14), metal, 0, m(310), -th / 2 + m(174))
          put(new THREE.CylinderGeometry(m(8), m(8), m(70), 10), metal, m(60), m(60), -th / 2 + m(34), 0, Math.PI / 2.6)
        } else {
          // Parrilla: 4 quemadores y perillas al frente.
          const n = fw > m(520) ? 2 : 1
          for (let i = 0; i < n * 2; i++) {
            const bx = n === 2 ? (i % 2 ? 1 : -1) * fw * 0.24 : 0, bz = (i < n ? -1 : 1) * th * 0.2 - m(20)
            put(new THREE.CylinderGeometry(m(62), m(62), m(10), 24), steel, bx, m(8), bz)
            put(new THREE.TorusGeometry(m(88), m(7), 8, 24), dark, bx, m(18), bz, Math.PI / 2)
            put(new THREE.CylinderGeometry(m(26), m(26), m(14), 16), dark, bx, m(14), bz)
          }
          for (let i = 0; i < n * 2; i++) put(new THREE.CylinderGeometry(m(17), m(17), m(18), 14), steel, (i - (n * 2 - 1) / 2) * m(70), m(12), th / 2 - m(34))
        }
        s.group.add(det)
      }
      // Ropa colgada del tubo y dobleces en las repisas: se entiende de un vistazo cuánto cabe.
      if (dress && b.role === 'repisa' && !b.acc && b.w > 380 && b.d > 250) {
        let seed = Math.round(b.x * 7 + b.y * 13) % 997 + 3
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
        const stacks = b.w > 800 ? 2 : 1
        for (let k = 0; k < stacks; k++) {
          const sx = b.x + (stacks === 1 ? b.w * (0.3 + rnd() * 0.25) : b.w * (k ? 0.68 : 0.26)), n = 2 + Math.floor(rnd() * 3)
          for (let i = 0; i < n; i++) {
            const it = new THREE.Mesh(new THREE.BoxGeometry(m(250 - rnd() * 30), m(34), m(Math.min(300, b.d - 60))), cloth[Math.floor(rnd() * cloth.length)])
            it.position.set(cx(sx - 125, 250), m(b.y + b.h + 17 + i * 35), cz(b.z + 20, b.d - 40))
            it.castShadow = true; it.receiveShadow = true; it.raycast = () => {}
            if (estorba(sx - 125, b.y + b.h, 250, 17 + i * 35 + 17)) { it.geometry.dispose(); continue }
            s.group.add(it)
          }
        }
      }
    }
    // Lo que va pegado a una puerta o a un cajón cuelga de él: se abre y se cierra junto.
    boxes.forEach((b, i) => {
      if (!b.acc?.pega || b.acc.tabla) return
      const lejos = (c: Box) => Math.hypot(c.x + c.w / 2 - b.x - b.w / 2, c.y + c.h / 2 - b.y - b.h / 2, c.z - b.z)
      const f = boxes.filter((c) => c !== b && !c.acc && (c.role === 'frente' || c.role === 'vidrio') && mismaRef(c.ref, b.acc!.pega)).sort((x, y) => lejos(x) - lejos(y))[0], j = f ? boxes.indexOf(f) : -1
      const hoja = j >= 0 ? (objs[j].userData.hoja as { mesh: THREE.Mesh } | undefined) : undefined
      if (!hoja) return
      const o = objs[i], giro = objs[j].rotation.y
      o.position.set(m(b.x + b.w / 2 - f.x - f.w / 2), m(b.y + b.h / 2 - f.y - f.h / 2), m(b.z + b.d / 2 - f.z - f.d / 2)).applyAxisAngle(new THREE.Vector3(0, 1, 0), -giro)
      o.rotation.y = -giro; o.userData.pega = j
      hoja.mesh.add(o)
    })
    if (dress) for (const b of boxes) {
      if (b.role !== 'tubo' || b.acc || b.w < b.d || b.w < 260) continue
      let seed = Math.round(b.x * 3 + b.y * 5) % 997 + 5
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
      const span = b.w * 0.72, n = Math.floor(span / 62), drop = Math.min(980, Math.max(300, b.y - 120))
      for (let i = 0; i < n; i++) {
        const long = rnd() > 0.7, hgt = Math.min(drop, (long ? 900 : 620) + rnd() * 120), wd = 26 + rnd() * 18, deep = Math.min(430, Math.max(200, D - 110))
        const gx = b.x + 40 + (i * span) / n
        const tela = cloth[Math.floor(rnd() * cloth.length)]
        if (estorba(gx, b.y - 45 - hgt, wd, hgt)) continue
        const body = new THREE.Mesh(new THREE.BoxGeometry(m(wd), m(hgt), m(deep)), tela)
        body.position.set(cx(gx, wd), m(b.y - 45 - hgt / 2), cz(b.z + 12 - deep / 2, deep))
        body.castShadow = true; body.receiveShadow = true; body.raycast = () => {}
        const hook = new THREE.Mesh(new THREE.CylinderGeometry(m(2.5), m(2.5), m(50), 6), metal)
        hook.position.set(cx(gx, wd), m(b.y - 20), cz(b.z, b.d)); hook.raycast = () => {}
        s.group.add(body, hook)
      }
    }
    if (dims && view !== 'cocina') {
      const lm = new THREE.LineBasicMaterial({ color: 0x3b3833, depthTest: false, transparent: true })
      const seg = (pts: number[][]) => { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), lm); l.renderOrder = 9; l.raycast = () => {}; s.group.add(l) }
      const hw = m(W) / 2, hd = m(D) / 2, hh = m(H), o = Math.max(0.09, hh * 0.05), t = o * 0.35
      const big = Math.max(0.085, Math.min(0.2, Math.max(hh, hw * 2) * 0.075))
      const cmTxt = (mm: number) => `${Math.round(mm / 10)} cm`
      // Ancho (al frente, en el piso), alto (a la izquierda) y fondo (a la derecha, en el piso).
      seg([[-hw, 0.004, hd + o], [hw, 0.004, hd + o], [-hw, 0.004, hd + o - t], [-hw, 0.004, hd + o + t], [hw, 0.004, hd + o - t], [hw, 0.004, hd + o + t]])
      seg([[-hw - o, 0, hd], [-hw - o, hh, hd], [-hw - o - t, 0, hd], [-hw - o + t, 0, hd], [-hw - o - t, hh, hd], [-hw - o + t, hh, hd]])
      seg([[hw + o, 0.004, -hd], [hw + o, 0.004, hd], [hw + o - t, 0.004, -hd], [hw + o + t, 0.004, -hd], [hw + o - t, 0.004, hd], [hw + o + t, 0.004, hd]])
      const put = (sp: THREE.Sprite, x: number, y: number, z: number) => { sp.position.set(x, y, z); s.group.add(sp) }
      put(label(cmTxt(W), big), 0, big * 0.6, hd + o + big * 0.4)
      if (patas) {
        // Cerca del mueble, el cuerpo y las patas; el total, más afuera.
        const y = m(patas), x = -hw - o - big * 2.3
        seg([[-hw - o - t, y, hd], [-hw - o + t, y, hd], [x, 0, hd], [x, hh, hd], [x - t, 0, hd], [x + t, 0, hd], [x - t, hh, hd], [x + t, hh, hd]])
        put(label(cmTxt(H - patas), big), -hw - o - big * 0.9, (y + hh) / 2, hd)
        put(label(cmTxt(patas), big), -hw - o - big * 0.9, y / 2, hd)
        put(label(cmTxt(H), big), x - big * 0.9, hh / 2, hd)
      } else put(label(cmTxt(H), big), -hw - o - big * 0.9, hh / 2, hd)
      if (D > 60) put(label(cmTxt(D), big), hw + o + big * 0.6, big * 0.6, 0)
      const who = new THREE.Sprite(new THREE.SpriteMaterial({ map: personMap(), transparent: true, depthWrite: false }))
      who.scale.set(0.6, 1.7, 1); who.center.set(0.5, 0); who.position.set(hw + 0.62, 0, hd * 0.2); who.raycast = () => {}
      s.group.add(who)
      const tag = label('1.70 m', big * 0.72)
      put(tag, hw + 0.62, 1.7 + big * 0.5, hd * 0.2)
      s.group.userData.who = { who, tag, hw, hd, up: 1.7 + big * 0.5 }
    } else s.group.userData.who = undefined
    if (dims && view === 'cocina') {
      // Cocina: el largo de cada pared, arriba de ella.
      for (const b of boxes) {
        if (b.role !== 'pared') continue
        const sp = label(`${(Math.max(b.w, b.d) / 1000).toFixed(2)} m`, 0.2)
        sp.position.set(cx(b.x, b.w), m(b.y + b.h) + 0.16, cz(b.z, b.d)); s.group.add(sp)
      }
    }
    s.hecho = { boxes, objs, extras: s.group.children.filter((o) => !objs.includes(o)) }
    const para = vivo ? modoCliente(boxes, objs, abiertos.current, () => s.invalidate(), (n) => cb.current.onAbre?.(n)) : undefined
    mueve.current = para
    s.invalidate()
    return () => { stale = true; para?.fin() }
  }, [vivo, fotos, boxes, W, D, H, color, texture, open, counterColor, handle, shaker, dims, dress, view, wallColor, floorColor, moviendo]) // eslint-disable-line react-hooks/exhaustive-deps

  // Mientras se lleva algo, los cajones se meten y, si hay lugares atrás de las puertas, se abren y se ve a través de ellas.
  const mete = !!soltar, abre = !!soltar?.puertas
  useEffect(() => {
    const s = st.current, vuelve: (() => void)[] = []
    if (!s?.hecho || !mete) return
    const aire = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.16, depthWrite: false })
    for (const o of s.hecho.objs) {
      const h = o.userData.hoja as { mesh: THREE.Mesh; pivot?: THREE.Group; gira?: number; eje?: 'x' | 'y'; corre?: number; cajon?: true; abre?: (k: number) => void } | undefined
      if (!h) continue
      if (h.abre) { const f = h.abre; f(0); vuelve.push(() => f(1)); continue }
      if (h.cajon) { const z = h.mesh.position.z; h.mesh.position.z = 0; vuelve.push(() => { h.mesh.position.z = z }); continue }
      if (!abre) continue
      const mt = h.mesh.material, x = h.mesh.position.x, eje = h.eje ?? 'y', g = h.pivot?.rotation[eje] ?? 0, piezas = h.mesh.children.filter((c) => c.visible && !(c as THREE.LineSegments).isLineSegments)
      h.mesh.material = aire; h.mesh.castShadow = false; piezas.forEach((c) => { c.visible = false })
      if (h.pivot) h.pivot.rotation[eje] = h.gira!; else h.mesh.position.x = h.corre!
      vuelve.push(() => { h.mesh.material = mt; h.mesh.castShadow = true; h.mesh.position.x = x; if (h.pivot) h.pivot.rotation[eje] = g; piezas.forEach((c) => { c.visible = true }) })
    }
    s.invalidate()
    return () => { vuelve.forEach((f) => f()); aire.dispose(); s.invalidate() }
  }, [mete, abre, boxes, W, D, H, color, texture, open, handle, shaker, dims, dress]) // eslint-disable-line react-hooks/exhaustive-deps

  // Lo elegido y las bolitas para estirar: van aparte, así elegir una pieza no rearma el mueble.
  useEffect(() => {
    const s = st.current
    if (!s) return
    empty(s.marcas)
    const m = (v: number) => v / 1000, cx = (x: number, w: number) => m(x + w / 2 - W / 2), cz = (z: number, d: number) => m(z + d / 2 - D / 2)
    for (const kb of knobs ?? []) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(m(45), 20, 14), new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.3, emissive: 0x5a4410 }))
      ball.position.set(cx(kb.x, 0), m(kb.y), cz(kb.z, 0))
      ball.userData.grab = { id: kb.id, axis: kb.axis, sign: kb.sign }
      ball.userData.knob = true
      s.marcas.add(ball)
    }
    if (highlight) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(m(highlight.w), m(highlight.h), m(highlight.d)), new THREE.MeshBasicMaterial({ color: 0xc9a24a, transparent: true, opacity: 0.22, depthWrite: false }))
      hl.add(new THREE.LineSegments(new THREE.EdgesGeometry(hl.geometry), new THREE.LineBasicMaterial({ color: 0xc9a24a, depthTest: false, transparent: true })))
      hl.position.set(cx(highlight.x, highlight.w), m(highlight.y + highlight.h / 2), cz(highlight.z, highlight.d))
      hl.raycast = () => {}; hl.userData.knob = true
      s.marcas.add(hl)
    }
    for (const c of dudas ?? []) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(m(c.w), m(c.h), m(c.d)), new THREE.MeshBasicMaterial({ color: 0xb3402e, transparent: true, opacity: 0.16, depthWrite: false }))
      hl.add(new THREE.LineSegments(new THREE.EdgesGeometry(hl.geometry), new THREE.LineBasicMaterial({ color: 0xb3402e, depthTest: false, transparent: true })))
      hl.position.set(cx(c.x, c.w), m(c.y + c.h / 2), cz(c.z, c.d))
      hl.raycast = () => {}; hl.userData.knob = true
      s.marcas.add(hl)
    }
    // Los lugares van encima de todo: se ven aunque algo los tape.
    const verde = (c: Caja, lleno: number) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(m(c.w), m(c.h), m(c.d)), new THREE.MeshBasicMaterial({ color: 0x2fa45e, transparent: true, opacity: lleno, depthTest: false, depthWrite: false }))
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(hl.geometry), new THREE.LineBasicMaterial({ color: 0x1c7a43, depthTest: false, transparent: true }))
      hl.renderOrder = 11; l.renderOrder = 12; hl.add(l)
      hl.position.set(cx(c.x, c.w), m(c.y + c.h / 2), cz(c.z, c.d))
      hl.raycast = l.raycast = () => {}; hl.userData.knob = true
      s.marcas.add(hl)
    }
    for (const c of soltar?.zonas ?? []) verde(c, 0.1)
    if (soltar?.on) verde(soltar.on, 0.5)
    s.invalidate()
  }, [soltar, W, D, dudas?.map((c) => `${c.x},${c.y},${c.z},${c.w},${c.h},${c.d}`).join(' '), knobs?.map((k) => `${k.id}${k.x},${k.y},${k.z}`).join(), highlight?.x, highlight?.y, highlight?.z, highlight?.w, highlight?.h, highlight?.d]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Dar un paso hacia donde se está viendo (o hacia atrás). */
  const step = (k: number) => {
    const s = st.current
    if (!s) return
    const dir = new THREE.Vector3().subVectors(s.controls.target, s.camera.position).setY(0).normalize().multiplyScalar(0.5 * k)
    const lim = (v: THREE.Vector3) => { v.x = Math.max(-W / 2000 + 0.2, Math.min(W / 2000 - 0.2, v.x)); v.z = Math.max(-D / 2000 + 0.2, Math.min(D / 2000 - 0.2, v.z)) }
    const p = s.camera.position.clone().add(dir)
    lim(p)
    const d = p.clone().sub(s.camera.position)
    s.camera.position.add(d); s.controls.target.add(d); s.controls.update(); s.invalidate()
  }
  return (
    <div ref={host} className="design-3d">
      {hud && <div className={`hud-3d ${onHold ? 'hud-largo' : ''}`} role="status">{hud}</div>}
      {walk && <div className="walk-pad"><button type="button" aria-label="Avanzar" onClick={() => step(1)}>▲</button><button type="button" aria-label="Regresar" onClick={() => step(-1)}>▼</button></div>}
    </div>
  )
}
