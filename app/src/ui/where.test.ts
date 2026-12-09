import { describe, expect, it } from 'vitest'
import { groupOf } from './where'

describe('dónde estoy', () => {
  it('ubica cada pantalla en su grupo del menú', () => {
    expect(groupOf('/obras')).toBe('Obras y taller')
    expect(groupOf('/material-necesario')).toBe('Material y compras')
    expect(groupOf('/material')).toBe('Material y compras')
    expect(groupOf('/clientes/abc')).toBe('Clientes y ventas')
    expect(groupOf('/plano-casa')).toBe('Cotizar y diseñar')
  })
  it('no marca las pestañas de abajo', () => {
    for (const p of ['/', '/balance', '/deudas', '/cotizador', '/mas', '/negocios']) expect(groupOf(p)).toBeUndefined()
  })
})
