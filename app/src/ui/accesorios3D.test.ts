// Los dibujos de los accesorios y las jaladeras: que no falte ninguno, que no se salgan de su caja y que no pesen de más.
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CATALOGO, JALADERAS, type AccItem, type Medida } from '../data/accesorios'
import type { Box } from '../data/design'
import { abreAcc, afueraAcc, bisagraDe, CON_DIBUJO, dibujaAcc, dibujaJala, sitioJala, type Mats } from './accesorios3D'
import { AccIcono } from './IconoAccesorio'

const mats = () => Object.fromEntries(['mat', 'front', 'back', 'metal', 'counter', 'steel', 'cook', 'glass', 'white', 'fabric', 'wood', 'dark'].map((k) => [k, new THREE.MeshStandardMaterial()])) as unknown as Mats
const accs = CATALOGO.filter((c): c is AccItem => c.tipo === 'acc')
const de = (m: Medida, k: 'min' | 'max') => (typeof m === 'number' ? m : m[k])
const caja = (it: AccItem, k: 'min' | 'max', n?: number): Box => ({ name: it.nombre, role: it.rol, x: 0, y: 0, z: 0, w: Math.max(de(it.w, k), (it.paso ?? 0) * (n ?? 1)), h: de(it.h, k), d: de(it.d, k), acc: { k: it.id, n } })
const mallas = (g: THREE.Object3D) => { const l: THREE.Mesh[] = []; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) l.push(o as THREE.Mesh) }); return l }
const mide = (g: THREE.Object3D) => { const b = new THREE.Box3().setFromObject(g, true); return { min: b.min.multiplyScalar(1000), max: b.max.multiplyScalar(1000) } }

describe('dibujos de accesorios', () => {
  it('cada cosa del catálogo y cada jaladera tiene su dibujo', () => {
    expect(accs.map((i) => i.id).filter((i) => !CON_DIBUJO.includes(i))).toEqual([])
    const icono = (id: string) => (AccIcono({ id }).props as { children: unknown }).children, sin = icono('no existe')
    expect([...CATALOGO, ...JALADERAS].map((i) => i.id).filter((i) => icono(i) === sin)).toEqual([])
  })
  for (const it_ of accs) for (const k of ['min', 'max'] as const) it(`${it_.nombre} (${k}) no se sale de su caja ni pesa de más`, () => {
    const b = caja(it_, k, it_.n && (k === 'min' ? it_.n.min : it_.n.max)), g = dibujaAcc(THREE, b, mats()), m = mide(g)
    for (const [eje, t] of [['x', b.w], ['y', b.h], ['z', b.d]] as const) { expect(m.min[eje]).toBeGreaterThanOrEqual(-t / 2 - 0.6); expect(m.max[eje]).toBeLessThanOrEqual(t / 2 + 0.6) }
    const l = mallas(g)
    expect(l.length).toBeLessThanOrEqual(9)
    expect(l.reduce((s, x) => s + x.geometry.getIndex()!.count / 3, 0)).toBeLessThan(9000)
    expect(l.every((x) => [...(x.geometry.getAttribute('position').array as Float32Array)].every(Number.isFinite))).toBe(true)
  })
  it('lo que sale jalando sale al frente y regresa; uno desconocido se ve como su caja', () => {
    const g = dibujaAcc(THREE, caja(accs.find((i) => i.id === 'canasta')!, 'max'), mats()), z0 = mide(g).max.z
    expect(abreAcc(g, 1)).toBeGreaterThan(0.2)
    expect(mide(g).max.z).toBeGreaterThan(z0 + 200)
    abreAcc(g, 0)
    expect(mide(g).max.z).toBeCloseTo(z0, 1)
    const otro = dibujaAcc(THREE, { ...caja(accs[0], 'max'), acc: { k: 'del_futuro' } }, mats())
    expect(mallas(otro)).toHaveLength(1)
  })
  it('dos iguales usan la misma malla', () => {
    const m = mats(), b = caja(accs.find((i) => i.id === 'bote')!, 'max')
    expect(mallas(dibujaAcc(THREE, b, m))[0].geometry).toBe(mallas(dibujaAcc(THREE, b, m))[0].geometry)
  })
  it('la luz baña el fondo y la tarja se ve arriba de su cubierta', () => {
    const luz: Box = { name: 'Luz LED', role: 'vidrio', x: 15, y: 900, z: 400, w: 570, h: 12, d: 20, acc: { k: 'luz' } }, fondo: Box = { name: 'Fondo', role: 'fondo', x: 0, y: 0, z: 0, w: 600, h: 930, d: 3 }, rep: Box = { name: 'Repisa', role: 'repisa', x: 15, y: 500, z: 3, w: 570, h: 15, d: 400 }
    const g = afueraAcc(THREE, luz, [fondo, rep, luz], mats())!, m = mide(g)
    expect(m.min.y + 906).toBeCloseTo(515, 0)
    expect(m.min.z + 410).toBeCloseTo(4.5, 0)
    const tarja: Box = { name: 'Tarja', role: 'tarja', x: 100, y: 690, z: 80, w: 510, h: 180, d: 400, acc: { k: 'tarja' } }, cub: Box = { name: 'Cubierta', role: 'cubierta', x: 0, y: 870, z: 0, w: 800, h: 30, d: 600 }
    expect(mide(afueraAcc(THREE, tarja, [cub, tarja], mats())!).min.y + 780).toBeCloseTo(900, 0)
    expect(afueraAcc(THREE, tarja, [tarja], mats())).toBeUndefined()
    // La cubierta del mismo tablero se dibuja como la caja, y doble va en dos capas: la tarja sale arriba de la última.
    const capa = (i: number): Box => ({ ...cub, role: 'casco', y: 870 + 15 * i, h: 15, ref: { part: 'cubierta', i } })
    expect(mide(afueraAcc(THREE, tarja, [capa(0), capa(1), tarja], mats())!).min.y + 780).toBeCloseTo(900, 0)
  })
})

describe('jaladeras', () => {
  for (const j of JALADERAS) it(`${j.nombre}: base en el frente, sale y mide lo que dice`, () => {
    const g = dibujaJala(THREE, { k: j.id }, 600, mats())
    if (j.id === 'ninguna' || j.id === 'gola') { expect(g).toBeUndefined(); return }
    const m = mide(g!), L = j.id === 'perfil' ? 600 : (j.centros[0] ?? 0) + j.sobra
    expect(m.min.z).toBeGreaterThanOrEqual(-1)
    expect(m.max.z).toBeLessThanOrEqual(j.sale + 1)
    expect(m.max.x - m.min.x).toBeLessThanOrEqual(L + 1)
    if (j.id !== 'argolla') expect(m.max.x - m.min.x).toBeGreaterThan(L * 0.9)
  })
  it('la puerta que sube gira de arriba: su orilla de abajo queda al frente y hasta arriba; la de lado, igual que siempre', () => {
    const abierta = (f: Parameters<typeof bisagraDe>[0], x: number, y: number) => { const g = bisagraDe(f); return new THREE.Vector3(x - g.x, y - g.y, 0 - g.z).applyAxisAngle(new THREE.Vector3(g.eje === 'x' ? 1 : 0, g.eje === 'y' ? 1 : 0, 0), g.gira).add(new THREE.Vector3(g.x, g.y, g.z)) }
    const s = { w: 900, h: 400, d: 15, sube: true }, p = abierta(s, 0, -200)
    expect(p.z).toBeGreaterThan(380); expect(p.y).toBeGreaterThan(200); expect(abierta(s, 0, 200).z).toBeLessThan(20)
    expect(abierta({ w: 400, h: 700, d: 15, hinge: 'l' }, 200, 0).z).toBeGreaterThan(380); expect(abierta({ w: 400, h: 700, d: 15, hinge: 'r' }, -200, 0).z).toBeGreaterThan(380)
  })
  it('dónde va: al centro en el cajón, del lado contrario a la bisagra en la puerta y abajo en la que sube', () => {
    expect(sitioJala({ k: 'arco' }, { w: 500, h: 180, drawer: true })).toEqual({ x: 0, y: 0, o: 'h' })
    expect(sitioJala({ k: 'arco' }, { w: 400, h: 700, hinge: 'l' })).toEqual({ x: 162, y: 0, o: 'v' })
    expect(sitioJala({ k: 'arco' }, { w: 400, h: 700, hinge: 'r' }).x).toBe(-162)
    // Arco de 96: mide 106; su punta queda a 60 de la orilla.
    expect(sitioJala({ k: 'arco', y: 'arriba' }, { w: 400, h: 700, hinge: 'l' }).y).toBe(237)
    expect(sitioJala({ k: 'arco' }, { w: 700, h: 400, sube: true })).toEqual({ x: 0, y: -140, o: 'h' })
    expect(sitioJala({ k: 'perfil' }, { w: 400, h: 700, hinge: 'r' })).toEqual({ x: -200, y: 0, o: 'v', voltea: true })
  })
})
