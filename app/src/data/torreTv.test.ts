import { describe, expect, it } from 'vitest'
import { calcBase, defaultOpts, defaultValues, templateOf } from './bases'
import { DEFAULT_CONFIG } from './quoter'

const run = (key: string, v: Record<string, number> = {}) => {
  const t = templateOf(key)!
  return calcBase({ key, values: { ...defaultValues(t), ...v }, opts: defaultOpts(DEFAULT_CONFIG, t) }, DEFAULT_CONFIG)
}
const names = (r: ReturnType<typeof run>) => r.built.pieces.map((p) => p.n)

describe('mueble de TV a elegir', () => {
  it('trae cajonera con cajones lado a lado y marco', () => {
    const r = run('tv_modular')
    expect(r.built.cajones).toBe(5)
    expect(names(r)).toContain('Panel del marco (arriba y abajo)')
    expect(r.built.pieces.find((p) => p.n === 'División de la cajonera')?.q).toBe(4)
    expect(r.built.extras ?? []).toHaveLength(0)
  })
  it('cada parte se quita y se pone', () => {
    const solo = run('tv_modular', { marco: 0 })
    expect(names(solo).some((n) => /marco/i.test(n))).toBe(false)
    const marco = run('tv_modular', { cajonera: 0 })
    expect(marco.built.cajones).toBe(0)
    expect(names(marco).some((n) => /cajonera/i.test(n))).toBe(false)
    const todo = run('tv_modular', { repisa: 1, torre: 1, lambrin: 1 })
    expect(names(todo)).toEqual(expect.arrayContaining(['Repisa puente', 'Lateral de la torre', 'Repisa de la torre']))
    expect(todo.built.extras?.[0]).toMatchObject({ price: 'lambrinM2', qty: 1.8 })
    expect(todo.precio ?? 0).toBeGreaterThan(run('tv_modular').precio ?? 0)
  })
})

describe('torre de castillo', () => {
  it('cuerpo con repisas, almenas y techo; todo se quita', () => {
    const r = run('torre_castillo')
    expect(names(r)).toEqual(expect.arrayContaining(['Lateral', 'Repisa', 'Almena frente y atrás']))
    expect(names(r).some((n) => n.startsWith('Triángulos del techo'))).toBe(true)
    const lisa = run('torre_castillo', { almenas: 0, techo: 0, repisas: 0 })
    expect(names(lisa).some((n) => /Almena|Triángulo|Repisa/.test(n))).toBe(false)
    expect(run('torre_castillo', { puertas: 1 }).built.puertas).toBe(1)
  })
})
