import { describe, expect, it } from 'vitest'
import { contractDoc, contractHtml, contractText, longDate, newContract } from './contract'
import type { Quote } from './types'

describe('contrato de la obra', () => {
  const biz = { name: 'House Lite', address: 'Calle 1, Tepatitlán, Jalisco', phone: '378 000 0000', currency: 'MXN' }
  const quote = { title: 'Cocina integral', totalCents: 8_500_000, advanceCents: 5_000_000, taxCents: 0, color: 'Nogal', payBy: '2027-01-20' } as Quote
  const items = [{ name: 'Cocina en L', quantity: 1, unit: 'pza' }]
  const c = { ...newContract(biz, quote, '2026-12-04'), deliveryDate: '2027-01-15' }
  it('arma las cláusulas con los datos de la cotización', () => {
    expect(longDate('2026-12-04')).toBe('4 de diciembre de 2026')
    expect(c.place).toBe('Tepatitlán, Jalisco')
    expect(c.warrantyMonths).toBe(12)
    const d = contractDoc(biz, quote, items, { name: 'Ana López', phone: '', address: 'Av. Sol 5' }, c, 'C-12')
    const t = contractText(d)
    expect(t).toContain('Ana López')
    expect(t).toContain('$85,000.00')
    expect(t).toContain('Anticipo de $50,000.00')
    expect(t).toContain('$35,000.00')
    expect(t).toContain('15 de enero de 2027')
    expect(t).toContain('12 meses de garantía')
    expect(t).toContain('Nogal')
    expect(d.clauses.some((x) => x.title === 'Acuerdos especiales')).toBe(false)
  })
  it('acuerdos especiales, sin anticipo y firma en la hoja', () => {
    const d = contractDoc(biz, { ...quote, advanceCents: 0 } as Quote, items, undefined, { ...c, extra: 'El cliente pone la cubierta.', warrantyMonths: 0 }, 'C-12')
    expect(contractText(d)).toContain('El total se paga al entregar')
    expect(contractText(d)).toContain('no lleva garantía')
    expect(d.clauses[d.clauses.length - 1].text).toBe('El cliente pone la cubierta.')
    const html = contractHtml(d, { ...c, signer: 'Ana <b>', signature: 'data:image/png;base64,AAA', signedAt: '2026-12-05T10:00:00Z' }, 'House Lite', 'Ana')
    expect(html).toContain('data:image/png;base64,AAA')
    expect(html).toContain('Ana &lt;b&gt;')
  })
})
