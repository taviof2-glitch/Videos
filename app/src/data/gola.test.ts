// El perfil gola como jaladera: en todo el mueble o en un solo cajón o puerta. El frente se acorta, el canal se dibuja y se cobra por metro.
import { describe, expect, it } from 'vitest'
import { calcBaseOnce, acomodoDe, buildBase, GOLA_C, GOLA_LUZ, golaRows, type BaseState } from './bases'
import { canalesGola, DESIGN_KEY, ladoGola, leaf, split, type Design, type DNode } from './design'
import { setJala } from './designEdit'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { toDesign } from './toDesign'
import { de } from './toDesign/revisa.testutil'
import { drillPlans } from './workshop'

const mueble = (root: DNode, alto = 900, mas: Partial<Design> = {}): BaseState => { const s = de(DESIGN_KEY, { ancho: 800, alto, fondo: 500 }, { tv: 5 }); return { ...s, design: { v: 2, zoclo: 0, fondo: true, frentes: 'dentro', root, ...mas } as Design } }
const con = (s: BaseState, ...a: [Parameters<typeof setJala>[1], Parameters<typeof setJala>[2]?]) => { const r = setJala(s, a[0], a[1], cfg); expect(r.avisos.join(' '), 'se pudo').not.toMatch(/no se puede|no cabe/); expect(r.ok).toBe(true); return r.base }
const lay = (s: BaseState) => acomodoDe(s, cfg), frentes = (s: BaseState) => lay(s).boxes.filter((b) => b.role === 'frente'), perfiles = (s: BaseState) => lay(s).boxes.filter((b) => b.name === 'Perfil gola'), metros = (s: BaseState) => buildBase(s, cfg).extras?.find((x) => x.name === 'Perfil gola')
/** Nada se encima: ni los frentes entre sí ni con su perfil, y todo queda dentro del mueble. */
const limpio = (s: BaseState) => {
  const L = lay(s), bs = L.boxes.filter((b) => b.role === 'frente' || b.name === 'Perfil gola' || b.role === 'casco' || b.role === 'repisa')
  expect(L.ok).toBe(true)
  bs.forEach((a, i) => { for (const b of bs.slice(i + 1)) { const m = (['x', 'y', 'z'] as const).map((k) => { const l = ({ x: 'w', y: 'h', z: 'd' } as const)[k]; return Math.min(a[k] + a[l], b[k] + b[l]) - Math.max(a[k], b[k]) }); if (a.role !== 'casco' || b.role !== 'casco') expect(Math.min(...m), `${a.name} con ${b.name}`).toBeLessThan(0.5) } })
  for (const b of L.boxes.filter((x) => x.role === 'frente')) expect(b.y).toBeGreaterThanOrEqual(0)
  // Cada frente dibujado es una pieza del despiece.
  for (const b of L.boxes.filter((x) => x.role === 'frente')) expect(L.pieces.some((p) => /^(Tapa de cajón|Puerta)/.test(p.n) && [p.l, p.a].sort().join() === [Math.round(b.w), Math.round(b.h)].sort().join()), `${b.name} ${b.w}×${b.h}`).toBe(true)
}

describe('perfil gola', () => {
  it('un perfil arriba y uno por cada dos cajones, como en la cocina', () => {
    for (let k = 1; k <= 8; k++) expect(canalesGola(Array(k).fill(true)).filter(Boolean).length).toBe(golaRows(k))
    expect(canalesGola([true, true, true])).toEqual([true, false, true])
    expect(canalesGola([false, true, false])).toEqual([false, true, false])
  })
  it.each([1, 2, 3, 4, 5])('%s cajones: las tapas se reparten lo que queda y no estorba nada', (k) => {
    const s = mueble(leaf('cajones', k)), g = con(s, { k: 'gola' }), a = frentes(s).reduce((q, b) => q + b.h, 0), b = frentes(g).reduce((q, x) => q + x.h, 0)
    expect(a - b).toBeCloseTo(GOLA_LUZ + GOLA_C * (golaRows(k) - 1), 1)
    expect(perfiles(g)).toHaveLength(golaRows(k)); limpio(g)
    expect(metros(g)!.qty).toBeCloseTo(Math.ceil(golaRows(k) * frentes(g)[0].w / 100 - 1e-6) / 10, 5)
    expect(buildBase(g, cfg).hw.jal).toBe(0)
  })
  it('la caja del cajón libra el perfil', () => {
    const g = con(mueble(leaf('cajones', 6)), { k: 'gola' })
    const canal = canalesGola(Array(6).fill(true))
    frentes(g).forEach((b, i) => { if (canal[i]) expect(b.caja!.y + b.caja!.h).toBeLessThanOrEqual(b.h - 34); if (i && canal[i - 1]) expect(b.caja!.y).toBeGreaterThanOrEqual(24) })
    const cajas = lay(g).pieces.filter((p) => p.n === 'Lateral de cajón'); for (const b of frentes(g)) expect(cajas.some((p) => p.a === Math.round(b.caja!.h))).toBe(true)
    expect(cajas.reduce((q, p) => q + p.q, 0)).toBe(12); limpio(g)
  })
  it('un solo cajón: los demás siguen con su jaladera', () => {
    const s = mueble(leaf('cajones', 3)), g = con(s, { k: 'gola' }, frentes(s)[1].ref)
    expect(perfiles(g)).toHaveLength(1); expect(buildBase(g, cfg).hw.jal).toBe(2); limpio(g)
    expect(frentes(con(g, null, frentes(s)[1].ref)).map((b) => b.h)).toEqual(frentes(s).map((b) => b.h))
  })
  it('puerta baja arriba, puerta alta al lado, y él lo cambia', () => {
    const baja = mueble(leaf('puertas')), alta = mueble(leaf('puertas'), 2000)
    const a = con(baja, { k: 'gola' }); expect(frentes(baja)[0].h - frentes(a)[0].h).toBe(GOLA_LUZ); expect(perfiles(a)).toHaveLength(1); limpio(a)
    const b = con(alta, { k: 'gola' }); expect(frentes(b)[0].h).toBe(frentes(alta)[0].h); expect(frentes(alta)[0].w - frentes(b)[0].w).toBeCloseTo(GOLA_C / 2, 5); expect(perfiles(b)).toHaveLength(1); expect(perfiles(b)[0].h).toBeGreaterThan(1500); limpio(b)
    const c = con(baja, { k: 'gola', o: 'h', y: 'abajo' }); expect(frentes(c)[0].y - frentes(baja)[0].y).toBe(GOLA_LUZ); limpio(c)
    limpio(con(baja, { k: 'gola', o: 'v' })); limpio(con(mueble(leaf('puerta')), { k: 'gola', o: 'v' }))
    expect(ladoGola({ k: 'gola', o: 'v' }, 500, true)).toBe('abajo')
  })
  it('una sola puerta con gola, tres puertas y frentes por fuera', () => {
    const s = mueble({ ...leaf('puertas'), n: 3 } as DNode, 2000)
    limpio(con(s, { k: 'gola' }));
    const dos = mueble(leaf('puertas')), g = con(dos, { k: 'gola' }, frentes(dos)[0].ref); limpio(g); expect(new Set(frentes(g).map((b) => b.h)).size).toBe(2); expect(lay(g).pieces.filter((p) => p.n === 'Puerta')).toHaveLength(2)
    limpio(con(mueble(split('col', [leaf('cajones', 3), leaf('puertas')]), 900, { frentes: undefined }), { k: 'gola' }))
    limpio(con(mueble(split('col', [leaf('cajones', 3), leaf('puertas')]), 900, { sinBase: true }), { k: 'gola' }))
  })
  it('las corredizas no la llevan ni la cobran', () => {
    const g = con(mueble({ ...leaf('puertas'), corrediza: true } as DNode, 2000), { k: 'gola' })
    expect(perfiles(g)).toHaveLength(0); expect(metros(g)).toBeUndefined(); expect(lay(g).notes.join(' ')).toMatch(/corredizas no llevan gola/)
  })
  it('los cajones de atrás de las puertas no gastan perfil, salvo que él se lo ponga', () => {
    const s = mueble({ ...leaf('puertas'), dentro: { ...leaf('cajones', 3), interno: true } } as DNode, 2000), g = con(s, { k: 'gola' }), cajon = lay(g).boxes.find((b) => b.drawer)!
    expect(perfiles(g)).toHaveLength(1); expect(buildBase(g, cfg).hw.jal).toBe(0); expect(lay(g).notes.join(' ')).toMatch(/atrás de las puertas van sin gola/); limpio(g)
    const u = con(g, { k: 'gola' }, cajon.ref); expect(perfiles(u)).toHaveLength(2); limpio(u)
  })
  it('sigue las medidas y el precio de «Mis costos»', () => {
    const g = con(mueble(leaf('cajones', 3)), { k: 'gola' }), alto = (c: typeof cfg) => buildBase(g, c).pieces.find((p) => p.n === 'Tapa de cajón')!.a
    expect(alto({ ...cfg, golaLuz: 54 })).toBe(alto(cfg) - 10)
    expect(calcBaseOnce(g, { ...cfg, golaML: 900 }).precio!).toBeGreaterThan(calcBaseOnce(g, cfg).precio!)
  })
  it('no se perfora y dice cuánto perfil cortar', () => {
    const b = buildBase(con(mueble(leaf('cajones', 3)), { k: 'gola' }), cfg)
    for (const p of drillPlans(b.pieces, false, b.jalas).filter((x) => x.name === 'Tapa de cajón')) { expect(p.holes).toEqual([]); expect(p.notes.join(' ')).toMatch(/gola/) }
    expect(b.notes.join(' ')).toMatch(/Perfil gola, corta: .*1 de [\d.]+ cm en L.*/)
  })
  it('el bajo de cocina con gola ya pasa al 3D con las mismas medidas', () => {
    for (const k of ['coc_bajo', 'coc_caj', 'coc_fregadero']) {
      const s = de(k, {}, { gola: true, tv: 5 }), r = toDesign(s, cfg); if ('no' in r) throw new Error(r.no)
      expect(r.base.opts.gola).toBeUndefined(); expect(metros(r.base)!.qty).toBeGreaterThan(0); expect(buildBase(r.base, cfg).extras!.filter((x) => x.name === 'Perfil gola')).toHaveLength(1); limpio(r.base)
    }
  })
})
