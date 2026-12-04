import { useEffect, useRef } from 'react'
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
import type { Box } from '../data/design'

type Props = { boxes: Box[]; W: number; H: number; D: number; color: string; texture?: string; open: boolean; onCanvas?: (c: HTMLCanvasElement) => void; /** Color de la cubierta (cocinas). */ counterColor?: string; /** Desde dónde se ve: 'frente' (mueble) o 'arriba' (cocina en planta). */ view?: 'frente' | 'cocina'; /** Plano del cuarto: color de paredes y piso. */ wallColor?: string; floorColor?: string; /** Caminar adentro: dónde está parado (mm, mismas medidas que las cajas) y hacia dónde ve. */ /** Arrastrar una pieza marcada con `grab`: mm recorridos sobre su eje desde donde se agarró. */ onGrab?: (id: string, deltaMm: number, phase: 'start' | 'move' | 'end') => void; /** Toque sin arrastrar: punto tocado en mm (mismas coordenadas que las cajas). */ onTap?: (p: { x: number; y: number; z: number }) => void; /** Recuadro dorado sobre lo elegido (mm). */ highlight?: { x: number; y: number; z: number; w: number; h: number; d: number }; /** Letrero sobre la vista (medidas mientras se arrastra). */ hud?: string; /** Jaladeras: barra (lo normal), botón o ninguna (push). */ handle?: 'barra' | 'boton' | 'ninguna'; /** Bolitas doradas para agarrar y estirar (no salen en la imagen que se manda). */ knobs?: { id: string; axis: 'x' | 'y' | 'z'; sign: 1 | -1; x: number; y: number; z: number }[]; walk?: { x: number; z: number; dx: number; dz: number } }

/**
 * El mueble en 3D de verdad: se gira con un dedo, zoom con dos, y se abren puertas y cajones. Se carga solo cuando se
 * abre el diseñador (three.js pesa), así que el resto de la app no se hace más lenta.
 */
export default function Design3D({ boxes, W, H, D, color, texture, open, onCanvas, counterColor, view = 'frente', wallColor, floorColor, walk, onGrab, onTap, highlight, hud, handle = 'barra', knobs }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const st = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; group: THREE.Group; raf: number; floor: THREE.Mesh; sun: THREE.DirectionalLight; walls: { mat: THREE.MeshStandardMaterial; x: number; z: number; nx: number; nz: number }[] } | null>(null)

  const cb = useRef({ onGrab, onTap, W, D })
  cb.current = { onGrab, onTap, W, D }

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
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.02
    sun.shadow.radius = 5
    scene.add(sun)
    scene.add(sun.target)
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshStandardMaterial({ color: 0xb9b3a6, roughness: 0.95, transparent: true, alphaMap: fadeMap() }))
    floor.receiveShadow = true
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.001
    scene.add(floor)
    const camera = new THREE.PerspectiveCamera(38, Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight), 0.05, 50)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.maxPolarAngle = Math.PI * 0.52
    const group = new THREE.Group()
    scene.add(group)
    // Agarrar y arrastrar piezas: si el dedo cae en una pieza movible, la cámara se queda quieta y la pieza sigue al dedo
    // sobre su eje. Un toque sin arrastrar avisa qué punto se tocó (para elegir un espacio o un módulo).
    const ray = new THREE.Raycaster()
    const ndc = (e: PointerEvent) => { const r = dom.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1) }
    const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }
    let drag: { id: string; axis: THREE.Vector3; sign: number; plane: THREE.Plane; start: THREE.Vector3; pid: number; moved: boolean; x: number; y: number; /** Píxeles de pantalla por metro sobre el eje, medidos al agarrar. */ sx: number; sy: number } | undefined
    let tap: { x: number; y: number } | undefined
    const grabOf = (o: THREE.Object3D | null): { id: string; axis: 'x' | 'y' | 'z'; sign: number } | undefined => { for (let c = o; c; c = c.parent) if (c.userData.grab) return c.userData.grab; return undefined }
    // Cuántos píxeles se mueve en pantalla un metro sobre el eje, visto desde la cámara de ahora. El arrastre se mide
    // con esto (y no contra la escena) para que no se dispare cuando el mueble cambia de tamaño y se vuelve a centrar.
    const screenAxis = (at: THREE.Vector3, axis: THREE.Vector3) => {
      const r = dom.getBoundingClientRect()
      const a = at.clone().project(camera), b = at.clone().add(axis).project(camera)
      return { sx: ((b.x - a.x) * r.width) / 2, sy: (-(b.y - a.y) * r.height) / 2 }
    }
    const down = (e: PointerEvent) => {
      tap = { x: e.clientX, y: e.clientY }
      if (!cb.current.onGrab || !e.isPrimary) return
      const cast = (dx: number, dy: number) => {
        const v = ndc(e); const r = dom.getBoundingClientRect()
        ray.setFromCamera(new THREE.Vector2(v.x + (dx / r.width) * 2, v.y - (dy / r.height) * 2), camera)
        const h = ray.intersectObjects(group.children, true).find((x) => (x.object as THREE.Mesh).isMesh)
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
      if (drag && e.pointerId === drag.pid) {
        e.stopImmediatePropagation()
        // Hasta que el dedo se mueve unos píxeles no cuenta como arrastre (un toque no debe mover nada).
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return
        drag.moved = true
        cb.current.onGrab?.(drag.id, deltaOf(e), 'move')
        return
      }
      if (cb.current.onGrab && e.pointerType === 'mouse' && !e.buttons) {
        ray.setFromCamera(ndc(e), camera)
        const hit = ray.intersectObjects(group.children, true).find((h) => (h.object as THREE.Mesh).isMesh)
        dom.style.cursor = hit && grabOf(hit.object) ? 'grab' : ''
      }
    }
    const up = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.pid) {
        e.stopImmediatePropagation()
        const d = drag
        const delta = e.type === 'pointercancel' || !drag.moved ? 0 : deltaOf(e)
        drag = undefined
        controls.enabled = true
        dom.style.cursor = ''
        cb.current.onGrab?.(d.id, delta, 'end')
      }
      if (tap && cb.current.onTap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 6 && e.type === 'pointerup') {
        ray.setFromCamera(ndc(e), camera)
        const hit = ray.intersectObjects(group.children, true).find((h) => (h.object as THREE.Mesh).isMesh)
        if (hit) cb.current.onTap({ x: hit.point.x * 1000 + cb.current.W / 2, y: hit.point.y * 1000, z: hit.point.z * 1000 + cb.current.D / 2 })
      }
      tap = undefined
    }
    dom.addEventListener('pointerdown', down, true)
    dom.addEventListener('pointermove', move, true)
    dom.addEventListener('pointerup', up, true)
    dom.addEventListener('pointercancel', up, true)
    const tick = () => {
      controls.update()
      // Plano del cuarto: la pared que queda entre la cámara y el cuarto se hace transparente para ver adentro.
      for (const w of s.walls) {
        const front = (camera.position.x - w.x) * w.nx + (camera.position.z - w.z) * w.nz < 0
        const want = front ? 0.12 : 1
        if (Math.abs(w.mat.opacity - want) > 0.01) { w.mat.opacity += (want - w.mat.opacity) * 0.25; w.mat.depthWrite = w.mat.opacity > 0.9 }
      }
      renderer.render(scene, camera)
      s.raf = requestAnimationFrame(tick)
    }
    const s = { renderer, scene, camera, controls, group, raf: 0, floor, sun, walls: [] as { mat: THREE.MeshStandardMaterial; x: number; z: number; nx: number; nz: number }[] }
    st.current = s
    tick()
    // El lienzo sigue el tamaño de su caja (que tiene proporción fija en el CSS).
    const ro = new ResizeObserver(() => { const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() })
    ro.observe(el)
    return () => { dom.removeEventListener('pointerdown', down, true); dom.removeEventListener('pointermove', move, true); dom.removeEventListener('pointerup', up, true); dom.removeEventListener('pointercancel', up, true); cancelAnimationFrame(s.raf); ro.disconnect(); controls.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); st.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Encuadre cuando cambian las medidas.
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
      return
    }
    s.camera.fov = 38; s.camera.updateProjectionMatrix()
    s.controls.enableZoom = true; s.controls.enablePan = true
    s.controls.maxPolarAngle = Math.PI * 0.52
    // Distancia para que quepa todo el mueble con margen (alto o ancho, lo que pida más).
    const fov = (s.camera.fov * Math.PI) / 180
    const need = (view === 'cocina' ? Math.max(D / 1000 + 1, W / 1000 / Math.max(0.5, s.camera.aspect)) : Math.max(H / 1000, (W / 1000 + D / 2000) / Math.max(0.5, s.camera.aspect))) * 1.25
    const dist = need / (2 * Math.tan(fov / 2)) + D / 1000
    const dir = view === 'cocina' ? new THREE.Vector3(0.35, 0.75, 1).normalize() : new THREE.Vector3(0.45, 0.28, 1).normalize()
    s.controls.target.set(0, H / 2000, 0)
    s.camera.position.set(dir.x * dist, H / 2000 + dir.y * dist, dir.z * dist)
    s.controls.minDistance = dist * 0.3
    s.controls.maxDistance = dist * 3
    s.controls.update()
  }, [W, H, D, view, walk?.x, walk?.z, walk?.dx, walk?.dz]) // eslint-disable-line react-hooks/exhaustive-deps

  // Piezas del mueble.
  useEffect(() => {
    const s = st.current
    if (!s) return
    s.group.clear()
    s.walls = []
    const base = new THREE.Color(color)
    const mat = new THREE.MeshStandardMaterial({ color: base, roughness: 0.72 })
    const front = new THREE.MeshStandardMaterial({ color: base.clone().offsetHSL(0, 0, 0.03), roughness: 0.55 })
    if (!texture) {
      mat.map = grain(base); mat.color.set(0xffffff)
      front.map = grain(base.clone().offsetHSL(0, 0, 0.03)); front.color.set(0xffffff)
    }
    if (texture) {
      new THREE.TextureLoader().load(texture, (t) => {
        t.colorSpace = THREE.SRGBColorSpace
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        mat.map = t; front.map = t; mat.color.set(0xffffff); front.color.set(0xffffff)
        mat.needsUpdate = true; front.needsUpdate = true
      })
    }
    const back = new THREE.MeshStandardMaterial({ color: 0xcfc9bd, roughness: 0.9 })
    const metal = new THREE.MeshStandardMaterial({ color: 0xc4c7ca, metalness: 1, roughness: 0.28 })
    const edge = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2 })
    const counter = new THREE.MeshStandardMaterial({ color: new THREE.Color(counterColor ?? '#d8d4cc'), roughness: 0.22 })
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9cdd1, metalness: 0.9, roughness: 0.32 })
    const cook = new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.2 })
    const wall = new THREE.MeshStandardMaterial({ color: new THREE.Color(wallColor ?? '#ece9e2'), roughness: 1 })
    const piso = new THREE.MeshStandardMaterial({ color: new THREE.Color(floorColor ?? '#c9c2b4'), roughness: 0.8 })
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fc4dc, transparent: true, opacity: 0.35, roughness: 0.1 })
    const ref = new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.9 })
    const white = new THREE.MeshStandardMaterial({ color: 0xf7f6f2, roughness: 0.7 })
    const fabric = new THREE.MeshStandardMaterial({ color: 0x7d8a96, roughness: 1 })
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a7451, roughness: 0.7 })
    s.floor.visible = !boxes.some((b) => b.role === 'piso')
    const m = (v: number) => v / 1000
    // Centro del mueble en x y z.
    const cx = (x: number, w: number) => m(x + w / 2 - W / 2)
    const cz = (z: number, d: number) => m(z + d / 2 - D / 2)
    for (const b of boxes) {
      if (b.role === 'tubo') {
        const alongX = b.w >= b.d
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(m(12), m(12), m(alongX ? b.w : b.d), 16), metal)
        if (alongX) rod.rotation.z = Math.PI / 2
        else rod.rotation.x = Math.PI / 2
        rod.position.set(cx(b.x, b.w), m(b.y + 12), cz(b.z, b.d))
        rod.castShadow = true
        rod.userData.grab = b.grab
        s.group.add(rod)
        continue
      }
      if (b.role === 'frente') {
        // El frente se arma como si viera hacia +z y luego se gira hacia donde ve de verdad.
        const side = !b.face || b.face === '+z' || b.face === '-z'
        const fw = side ? b.w : b.d, th = side ? b.d : b.w
        const holder = new THREE.Group()
        holder.userData.grab = b.grab
        holder.position.set(cx(b.x, b.w), m(b.y + b.h / 2), cz(b.z, b.d))
        holder.rotation.y = b.face === '+x' ? Math.PI / 2 : b.face === '-x' ? -Math.PI / 2 : b.face === '-z' ? Math.PI : 0
        const geo = new THREE.BoxGeometry(m(fw), m(b.h), m(th))
        const mesh = new THREE.Mesh(geo, front)
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge))
        mesh.castShadow = true; mesh.receiveShadow = true
        // Jaladera de barra: tubo separado del frente con sus dos postes.
        const len = b.drawer ? m(Math.min(192, fw * 0.45)) : m(Math.min(192, b.h * 0.32))
        const pull = new THREE.Group()
        if (handle === 'boton') {
          const knob = new THREE.Mesh(new THREE.SphereGeometry(m(14), 16, 12), metal)
          knob.position.z = m(24); knob.castShadow = true
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(m(5), m(7), m(20), 10), metal)
          stem.rotation.x = Math.PI / 2; stem.position.z = m(10)
          pull.add(knob, stem)
        }
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(m(5), m(5), len, 14), metal)
        if (b.drawer) bar.rotation.z = Math.PI / 2
        bar.position.z = m(26)
        bar.castShadow = true
        if (handle === 'barra') pull.add(bar)
        if (handle === 'barra') for (const k of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(m(4), m(4), m(26), 10), metal)
          post.rotation.x = Math.PI / 2
          post.position.set(b.drawer ? k * len * 0.36 : 0, b.drawer ? 0 : k * len * 0.36, m(13))
          pull.add(post)
        }
        pull.position.set(b.drawer ? 0 : (b.hinge === 'r' ? -1 : 1) * (m(fw) / 2 - m(38)), b.drawer ? m(b.h) / 2 - m(Math.min(45, b.h / 3)) : 0, m(th) / 2)
        mesh.add(pull)
        if (b.drawer) {
          mesh.position.z = open ? m(Math.min(450, D * 0.45)) : 0
          holder.add(mesh)
        } else {
          // La puerta gira sobre su bisagra.
          const pivot = new THREE.Group()
          pivot.position.set((b.hinge === 'r' ? 1 : -1) * m(fw) / 2, 0, -m(th) / 2)
          mesh.position.set((b.hinge === 'r' ? -1 : 1) * m(fw) / 2, 0, m(th) / 2)
          pivot.rotation.y = open ? (b.hinge === 'r' ? 1 : -1) * Math.PI * 0.55 : 0
          pivot.add(mesh)
          holder.add(pivot)
        }
        s.group.add(holder)
        continue
      }
      const geo = new THREE.BoxGeometry(m(b.w), m(b.h), m(b.d))
      const look = b.role === 'fondo' ? back : b.role === 'cubierta' ? counter : b.role === 'aparato' ? steel : b.role === 'tarja' ? steel : b.role === 'parrilla' ? cook : b.role === 'pared' ? wall : b.role === 'piso' ? piso : b.role === 'vidrio' ? glass : b.role === 'ref' ? ref : b.role === 'colchon' ? white : b.role === 'tela' ? fabric : b.role === 'madera' ? wood : mat
      let use: THREE.Material = look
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
      mesh.userData.grab = b.grab
      mesh.position.set(cx(b.x, b.w), m(b.y + b.h / 2), cz(b.z, b.d))
      s.group.add(mesh)
    }
    for (const kb of knobs ?? []) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(m(45), 20, 14), new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.3, emissive: 0x5a4410 }))
      ball.position.set(cx(kb.x, 0), m(kb.y), cz(kb.z, 0))
      ball.userData.grab = { id: kb.id, axis: kb.axis, sign: kb.sign }
      ball.userData.knob = true
      s.group.add(ball)
    }
    if (highlight) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(m(highlight.w), m(highlight.h), m(highlight.d)), new THREE.MeshBasicMaterial({ color: 0xc9a24a, transparent: true, opacity: 0.22, depthWrite: false }))
      hl.add(new THREE.LineSegments(new THREE.EdgesGeometry(hl.geometry), new THREE.LineBasicMaterial({ color: 0xc9a24a })))
      hl.position.set(cx(highlight.x, highlight.w), m(highlight.y + highlight.h / 2), cz(highlight.z, highlight.d))
      hl.raycast = () => {}
      s.group.add(hl)
    }
  }, [boxes, W, D, color, texture, open, counterColor, handle, knobs?.map((k) => `${k.id}${k.x},${k.y},${k.z}`).join(), wallColor, floorColor, highlight?.x, highlight?.y, highlight?.z, highlight?.w, highlight?.h, highlight?.d]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Dar un paso hacia donde se está viendo (o hacia atrás). */
  const step = (k: number) => {
    const s = st.current
    if (!s) return
    const dir = new THREE.Vector3().subVectors(s.controls.target, s.camera.position).setY(0).normalize().multiplyScalar(0.5 * k)
    const lim = (v: THREE.Vector3) => { v.x = Math.max(-W / 2000 + 0.2, Math.min(W / 2000 - 0.2, v.x)); v.z = Math.max(-D / 2000 + 0.2, Math.min(D / 2000 - 0.2, v.z)) }
    const p = s.camera.position.clone().add(dir)
    lim(p)
    const d = p.clone().sub(s.camera.position)
    s.camera.position.add(d); s.controls.target.add(d); s.controls.update()
  }
  return (
    <div ref={host} className="design-3d">
      {hud && <div className="hud-3d" role="status">{hud}</div>}
      {walk && <div className="walk-pad"><button type="button" aria-label="Avanzar" onClick={() => step(1)}>▲</button><button type="button" aria-label="Regresar" onClick={() => step(-1)}>▼</button></div>}
    </div>
  )
}
