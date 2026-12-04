// Medir con la cámara (realidad aumentada, WebXR): se apunta a una esquina, se marca, se apunta a la otra y sale la
// distancia. Solo Chrome en Android con ARCore («Servicios de Google Play para RA»). Es aproximado (±1–2 cm):
// sirve para la visita, no para cortar.

type XRHit = { getPose(space: unknown): { transform: { matrix: Float32Array } } | undefined }
type XRFrame = { getHitTestResults(src: unknown): XRHit[] }
type XRSession = { requestReferenceSpace(t: string): Promise<unknown>; requestHitTestSource(o: { space: unknown }): Promise<unknown>; end(): Promise<void>; addEventListener(t: string, f: () => void): void }
type XR = { isSessionSupported(m: string): Promise<boolean>; requestSession(m: string, o: unknown): Promise<XRSession> }

const xr = () => (navigator as unknown as { xr?: XR }).xr

export async function arSupported(): Promise<boolean> {
  try { return !!(await xr()?.isSessionSupported('immersive-ar')) } catch { return false }
}

/** Abre la cámara para medir; regresa la última medida en mm (o null si se salió sin medir). */
export async function measureWithCamera(): Promise<number | null> {
  const THREE = await import('three')
  const overlay = document.createElement('div')
  overlay.className = 'ar-overlay'
  overlay.innerHTML = `<div class="ar-top"><b class="ar-read">Apunta al piso o a la pared y mueve el teléfono despacio</b></div><div class="ar-bottom"><button type="button" class="ar-mark">Marcar punto</button><button type="button" class="ar-use" disabled>Usar medida</button><button type="button" class="ar-exit">Salir</button></div>`
  document.body.appendChild(overlay)
  const read = overlay.querySelector('.ar-read') as HTMLElement
  const useBtn = overlay.querySelector('.ar-use') as HTMLButtonElement

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(window.devicePixelRatio)
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.xr.enabled = true
  renderer.domElement.style.display = 'none'
  document.body.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 20)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xbbbbff, 2))
  const reticle = new THREE.Mesh(new THREE.RingGeometry(0.015, 0.025, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1f6feb }))
  reticle.matrixAutoUpdate = false
  reticle.visible = false
  scene.add(reticle)
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffc400 })
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffc400 })
  const points: InstanceType<typeof THREE.Vector3>[] = []
  let line: InstanceType<typeof THREE.Line> | null = null
  let lastMm: number | null = null

  const session = await xr()!.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: overlay } })
  renderer.xr.setReferenceSpaceType('local')
  await renderer.xr.setSession(session as never)
  const viewer = await session.requestReferenceSpace('viewer')
  const hitSource = await session.requestHitTestSource({ space: viewer })

  return new Promise((resolve) => {
    let done = false
    const finish = (v: number | null) => {
      if (done) return
      done = true
      renderer.setAnimationLoop(null)
      session.end().catch(() => undefined)
      overlay.remove(); renderer.domElement.remove(); renderer.dispose()
      resolve(v)
    }
    session.addEventListener('end', () => finish(lastMm))
    ;(overlay.querySelector('.ar-exit') as HTMLButtonElement).onclick = () => finish(null)
    useBtn.onclick = () => finish(lastMm)
    ;(overlay.querySelector('.ar-mark') as HTMLButtonElement).onclick = () => {
      if (!reticle.visible) return
      const p = new THREE.Vector3().setFromMatrixPosition(reticle.matrix)
      if (points.length >= 2) { points.length = 0; scene.children.filter((c) => c.userData.mark).forEach((c) => scene.remove(c)); line = null }
      points.push(p)
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.008), dotMat)
      dot.position.copy(p); dot.userData.mark = true
      scene.add(dot)
      if (points.length === 2) {
        line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), lineMat)
        line.userData.mark = true
        scene.add(line)
        lastMm = Math.round(points[0].distanceTo(points[1]) * 1000)
        read.textContent = `${(lastMm / 10).toFixed(1)} cm`
        useBtn.disabled = false
      } else read.textContent = 'Ahora apunta al otro extremo y marca'
    }
    renderer.setAnimationLoop((_t: number, frame?: unknown) => {
      if (frame) {
        const ref = renderer.xr.getReferenceSpace()
        const hits = (frame as XRFrame).getHitTestResults(hitSource)
        const pose = hits[0]?.getPose(ref)
        reticle.visible = !!pose
        if (pose) reticle.matrix.fromArray(pose.transform.matrix)
        if (pose && points.length === 1 && !lastMm) {
          const p = new THREE.Vector3().setFromMatrixPosition(reticle.matrix)
          read.textContent = `${(points[0].distanceTo(p) * 100).toFixed(1)} cm · marca el otro extremo`
        }
      }
      renderer.render(scene, camera)
    })
  })
}
