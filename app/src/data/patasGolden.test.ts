import { describe, expect, it } from 'vitest'
import { TEMPLATES, baseTitle, buildBase, calcBase, defaultOpts, defaultValues, hardwareList, templateOf, type Apoyo, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { DESIGN_KEY, DESIGN_PRESETS, layoutDesign } from './design'
import { DEFAULT_CONFIG as cfg } from './quoter'

// Foto fija de antes de las patas con altura: sin `patas`, piezas, herrajes, precio y dibujos de todo lo que ya existe salen idénticos.
// Si esto cambia, cambia lo ya cotizado: no se actualiza el archivo sin revisarlo.
const huella = (x: unknown) => { let h = 5381; for (const c of JSON.stringify(x) ?? '') h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36) }
const linea = (s: BaseState) => {
  const r = calcBase(s, cfg), b = r.built
  // Los ids del diseño son al azar: se quitan (`ref`, `grab`, la caja del cajón y las bisagras no cambian lo que mide cada pieza).
  const cajas = s.design && layoutDesign(s.design, s.values.ancho, s.values.alto, s.values.fondo, s.opts.esp).boxes.map(({ grab: _g, ref: _r, caja: _c, bis: _b, ...x }) => x)
  return `${baseTitle(s)} | $${r.precio?.toFixed(2)} material ${r.material.toFixed(2)} | ${b.pieces.reduce((a, p) => a + p.q, 0)} piezas ${huella([buildBase(s, cfg).pieces, b.pieces])} | herrajes ${huella([b.hw, hardwareList(b.hw, r.tornillos, true, { ...r, built: undefined }), r.parts, b.extras, b.notes])} | dibujo ${huella([b.front, b.puertas, b.cajones, cajas])}`
}
const APOYOS: Apoyo[] = ['normal', 'madera', 'ruedas']
const casos = (s: BaseState) => Object.fromEntries(APOYOS.flatMap((apoyo) => { const x = { ...s, opts: { ...s.opts, apoyo } }; return [[apoyo, linea(x)], [`${apoyo} nuevo`, linea(sellarBase(x, 3))]] }))

describe('sin patas con altura todo sale igual que antes', () => {
  it('todas las plantillas', () => {
    expect(Object.fromEntries(TEMPLATES.map((t) => [t.key, casos({ key: t.key, values: defaultValues(t), opts: defaultOpts(cfg, t) })]))).toMatchSnapshot()
  })
  it('todos los diseños para empezar', () => {
    const t = templateOf(DESIGN_KEY)
    expect(Object.fromEntries(DESIGN_PRESETS.map((p) => [p.name, casos({ key: DESIGN_KEY, values: p.v, opts: defaultOpts(cfg, t), design: p.make() })]))).toMatchSnapshot()
  })
})
