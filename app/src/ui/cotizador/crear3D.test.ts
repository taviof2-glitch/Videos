import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase } from '../../data/bases'
import { DESIGN_KEY } from '../../data/design'
import { calcQuote, DEFAULT_DESK, DEFAULT_FORM, DEFAULT_SIMPLE, DESK_KEY, NIDO_KEY, quoterSettings, SIMPLE_KEY, type QuoterForm } from '../../data/quoter'
import { DEFAULT_SPECS } from '../../data/cutlist'
import { DEFAULT_NIDO } from '../../data/nido'
import type { Business } from '../../data/types'
import { crear3D, sinPiezas } from './crear3D'

const b = { id: 'b', name: 'Taller' } as Business, { cfg, types, mats, over } = quoterSettings(b)
const f = (x: Partial<QuoterForm>): QuoterForm => ({ ...DEFAULT_FORM, tv: 3, ...x })
const precio = (x: QuoterForm) => calcQuote(cfg, types, x, mats, over).priceCents

describe('crear el 3D de lo que se cotizó sin piezas', () => {
  const casos: [string, QuoterForm][] = [
    ['clóset por metro', f({ type: 'closet', q: 2 })],
    ['clóset sencillo', f({ type: SIMPLE_KEY, simple: DEFAULT_SIMPLE })],
    ['escritorio', f({ type: DESK_KEY, desk: DEFAULT_DESK })],
    ['base de cama', f({ type: NIDO_KEY, nido: { ...DEFAULT_NIDO, individual: false, cajones: 0 } })],
  ]
  it.each(casos)('%s: queda en piezas que caben, avisa y dice el precio que de verdad da', (_n, form) => {
    expect(sinPiezas(form)).toBe(true)
    const antes = structuredClone(form), x = crear3D(form, undefined, b)!
    if ('no' in x) throw new Error(x.no)
    expect(form).toEqual(antes)
    const base = x.form.base!, L = acomodoDe(base, cfg)
    expect(base.key).toBe(DESIGN_KEY); expect(L.ok).toBe(true); expect(L.faltas).toEqual([]); expect(buildBase(base, cfg).pieces.length).toBeGreaterThan(2)
    expect([x.antesCents, x.ahoraCents]).toEqual([precio(form), precio(x.form)])
  })
  it('el clóset completo por metro sigue valiendo por metro', () => {
    const x = crear3D(casos[0][1], undefined, b)!; if ('no' in x) throw new Error(x.no); expect(x.ahoraCents).toBe(x.antesCents)
  })
  it('la cama que saca otra con ruedas dice por qué no', () => { const x = crear3D(f({ type: NIDO_KEY, nido: { ...DEFAULT_NIDO, individual: true } }), undefined, b)!; expect('no' in x && x.no).toMatch(/ruedas/) })
  it('el clóset por medidas conserva su ancho y su precio por metro', () => {
    const med = { ...DEFAULT_SPECS.closet, puertas: 4, tv: 3 as const }, x = crear3D(f({ type: 'closet', q: 1, med }), med, b)!; if ('no' in x) throw new Error(x.no)
    expect(x.form.base!.values.ancho).toBe(med.largo * 10); expect(acomodoDe(x.form.base!, cfg).faltas).toEqual([]); expect(x.ahoraCents).toBe(x.antesCents)
  })
  it('conserva sus extras y las piezas iguales', () => {
    const x = crear3D({ ...casos[2][1], q: 2, xmat: 500, km: 30 }, undefined, b)!; if ('no' in x) throw new Error(x.no)
    expect(x.form.base!.opts.iguales).toBe(2); expect(x.form.km).toBe(30); expect(x.form.xmat).toBeGreaterThanOrEqual(500)
  })
  it('lo que ya tiene piezas no lo ofrece y la cocina por metro dice que todavía no', () => {
    const x = crear3D(casos[2][1], undefined, b)!; if ('no' in x) throw new Error(x.no)
    expect(crear3D(x.form, undefined, b)).toBeUndefined()
    const coc = f({ type: 'cocina_inf', q: 2 }), y = crear3D(coc, undefined, b); expect(y === undefined || 'no' in y).toBe(true)
  })
})
