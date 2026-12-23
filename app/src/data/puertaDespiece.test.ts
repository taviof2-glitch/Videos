import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { newNote, newPiece, noteForQuoter } from './notes'
import type { QuoterForm } from './quoter'
import type { Business, Quote, QuoterSnapshot } from './types'
import { avisoPuertas, formPieces, proposePieces, shopData } from './workshop'
import { quoterSettings } from './quoter'

let b: Business
beforeEach(async () => { b = await createBusiness({ name: 'Taller' }) })

/** Lo que la nota de medidas manda al Cotizador. */
async function deNota(...kinds: ('puerta' | 'closet')[]): Promise<QuoterForm[]> {
  const mm = { puerta: { ancho: 900, alto: 2100 }, closet: { anchoMed: 1800, altoIzq: 2400, fondo: 600 } }
  const x = await noteForQuoter({ ...newNote('medidas'), pieces: kinds.map((k) => ({ ...newPiece(k), mm: mm[k] })) }, b)
  return x!.items.map((i) => (i as unknown as { form: QuoterForm }).form)
}
const linea = (form: QuoterForm, name: string) => ({ id: name, name, form }) as unknown as NonNullable<QuoterSnapshot['lines']>[number]

describe('una puerta de cuarto no saca piezas de mueble', () => {
  it('sola, 90 × 210: no se vuelven dos puertas de mueble de 70 × 45', async () => {
    const [p] = await deNota('puerta')
    expect(formPieces(b, p, undefined, undefined, 'Puerta')).toMatchObject({ source: 'vacio', pieces: [] })
    expect(avisoPuertas(p)).toBe('La puerta no trae piezas; agrégalas a mano.')
    // La obra de esa cotización tampoco, aunque se llame como un mueble.
    expect(shopData({ title: 'Puerta del clóset', quoter: p } as unknown as Quote, b, undefined, 'Puerta del clóset').source).toBe('vacio')
  })
  it('con un clóset: salen las del clóset y se dice que falta la puerta', async () => {
    const [p, c] = await deNota('puerta', 'closet'), solo = formPieces(b, c, undefined, undefined, 'Clóset')
    const juntos = formPieces(b, c, [linea(p, 'Puerta')], undefined, 'Puerta y 1 más')
    expect(juntos.pieces.length).toBeGreaterThan(5)
    expect(juntos.pieces.map((x) => [x.n, x.l, x.a, x.q])).toEqual(solo.pieces.map((x) => [x.n, x.l, x.a, x.q]))
    expect(avisoPuertas({ ...c, lines: [linea(p, 'Puerta')] })).toMatch(/^La puerta no trae piezas/)
    expect(avisoPuertas({ ...c, lines: [linea({ ...p, q: 3 }, 'Puerta')] })).toMatch(/^Las puertas no traen piezas/)
    expect(avisoPuertas(c)).toBe('')
  })
  it('una obra que ya tiene marcas y lo que solo se llama puerta siguen igual', async () => {
    const [p] = await deNota('puerta'), { cfg } = quoterSettings(b), q = { title: 'Puerta', quoter: p } as unknown as Quote
    expect(proposePieces(q, 'Puerta', cfg, false)?.pieces.length).toBeGreaterThan(0)
    expect(proposePieces(undefined, 'Puertas de alacena', cfg)?.pieces.length).toBeGreaterThan(0)
  })
})
