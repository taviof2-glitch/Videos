import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Box } from '../data/design'

type Props = { boxes: Box[]; W: number; H: number; D: number; color: string; texture?: string; open: boolean; onCanvas?: (c: HTMLCanvasElement) => void }

/**
 * El mueble en 3D de verdad: se gira con un dedo, zoom con dos, y se abren puertas y cajones. Se carga solo cuando se
 * abre el diseñador (three.js pesa), así que el resto de la app no se hace más lenta.
 */
export default function Design3D({ boxes, W, H, D, color, texture, open, onCanvas }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const st = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; group: THREE.Group; raf: number } | null>(null)

  // Escena, cámara y luces: una sola vez.
  useEffect(() => {
    const el = host.current
    if (!el) return
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.setSize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight), false)
    renderer.setClearColor(0xf3f2ee)
    el.appendChild(renderer.domElement)
    onCanvas?.(renderer.domElement)
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8478, 1.6))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
    sun.position.set(1.5, 2.5, 3)
    scene.add(sun)
    const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshLambertMaterial({ color: 0xdedbd2 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.001
    scene.add(floor)
    const camera = new THREE.PerspectiveCamera(38, Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight), 0.05, 50)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.maxPolarAngle = Math.PI * 0.52
    const group = new THREE.Group()
    scene.add(group)
    const tick = () => { controls.update(); renderer.render(scene, camera); s.raf = requestAnimationFrame(tick) }
    const s = { renderer, scene, camera, controls, group, raf: 0 }
    st.current = s
    tick()
    // El lienzo sigue el tamaño de su caja (que tiene proporción fija en el CSS).
    const ro = new ResizeObserver(() => { const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() })
    ro.observe(el)
    return () => { cancelAnimationFrame(s.raf); ro.disconnect(); controls.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); st.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Encuadre cuando cambian las medidas.
  useEffect(() => {
    const s = st.current
    if (!s) return
    // Distancia para que quepa todo el mueble con margen (alto o ancho, lo que pida más).
    const fov = (s.camera.fov * Math.PI) / 180
    const need = Math.max(H / 1000, (W / 1000 + D / 2000) / Math.max(0.5, s.camera.aspect)) * 1.25
    const dist = need / (2 * Math.tan(fov / 2)) + D / 1000
    const dir = new THREE.Vector3(0.45, 0.28, 1).normalize()
    s.controls.target.set(0, H / 2000, 0)
    s.camera.position.set(dir.x * dist, H / 2000 + dir.y * dist, dir.z * dist)
    s.controls.minDistance = dist * 0.3
    s.controls.maxDistance = dist * 3
    s.controls.update()
  }, [W, H, D])

  // Piezas del mueble.
  useEffect(() => {
    const s = st.current
    if (!s) return
    s.group.clear()
    const base = new THREE.Color(color)
    const mat = new THREE.MeshStandardMaterial({ color: base, roughness: 0.75 })
    const front = new THREE.MeshStandardMaterial({ color: base.clone().offsetHSL(0, 0, 0.03), roughness: 0.6 })
    if (texture) {
      new THREE.TextureLoader().load(texture, (t) => {
        t.colorSpace = THREE.SRGBColorSpace
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        mat.map = t; front.map = t; mat.color.set(0xffffff); front.color.set(0xffffff)
        mat.needsUpdate = true; front.needsUpdate = true
      })
    }
    const back = new THREE.MeshStandardMaterial({ color: 0xcfc9bd, roughness: 0.9 })
    const metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.8, roughness: 0.3 })
    const edge = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 })
    const m = (v: number) => v / 1000
    // Centro del mueble en x y z.
    const cx = (x: number, w: number) => m(x + w / 2 - W / 2)
    const cz = (z: number, d: number) => m(z + d / 2 - D / 2)
    for (const b of boxes) {
      if (b.role === 'tubo') {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(m(12), m(12), m(b.w), 16), metal)
        rod.rotation.z = Math.PI / 2
        rod.position.set(cx(b.x, b.w), m(b.y + 12), cz(b.z, b.d))
        s.group.add(rod)
        continue
      }
      const geo = new THREE.BoxGeometry(m(b.w), m(b.h), m(b.d))
      const mesh = new THREE.Mesh(geo, b.role === 'fondo' ? back : b.role === 'frente' ? front : mat)
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge))
      if (b.role === 'frente') {
        // Jaladera.
        const pull = new THREE.Mesh(new THREE.BoxGeometry(b.drawer ? m(Math.min(160, b.w * 0.4)) : m(12), b.drawer ? m(12) : m(Math.min(160, b.h * 0.3)), m(14)), metal)
        pull.position.set(b.drawer ? 0 : (b.hinge === 'r' ? -1 : 1) * (m(b.w) / 2 - m(30)), b.drawer ? m(b.h) / 2 - m(Math.min(40, b.h / 3)) : 0, m(b.d) / 2 + m(7))
        mesh.add(pull)
        if (!b.drawer) {
          // La puerta gira sobre su bisagra.
          const pivot = new THREE.Group()
          const hx = b.hinge === 'r' ? b.x + b.w : b.x
          pivot.position.set(m(hx - W / 2), m(b.y + b.h / 2), cz(b.z, b.d) - m(b.d) / 2)
          mesh.position.set((b.hinge === 'r' ? -1 : 1) * m(b.w) / 2, 0, m(b.d) / 2)
          pivot.rotation.y = open ? (b.hinge === 'r' ? 1 : -1) * Math.PI * 0.55 : 0
          pivot.add(mesh)
          s.group.add(pivot)
          continue
        }
        mesh.position.set(cx(b.x, b.w), m(b.y + b.h / 2), cz(b.z, b.d) + (open ? m(D * 0.45) : 0))
        s.group.add(mesh)
        continue
      }
      mesh.position.set(cx(b.x, b.w), m(b.y + b.h / 2), cz(b.z, b.d))
      s.group.add(mesh)
    }
  }, [boxes, W, D, color, texture, open])

  return <div ref={host} className="design-3d" />
}
