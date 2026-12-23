import { describe, expect, it } from 'vitest'
import { MENU, MENU_TABS } from './menu'
import { groupOf, nameOf } from './where'

describe('dónde estoy', () => {
  it('ubica cada pantalla en su grupo del menú', () => {
    expect(groupOf('/obras')).toBe('Obras y taller')
    expect(groupOf('/material-necesario')).toBe('Material y compras')
    expect(groupOf('/material')).toBe('Material y compras')
    expect(groupOf('/clientes/abc')).toBe('Clientes y ventas')
    expect(groupOf('/plano-casa')).toBe('Cotizar y diseñar')
    expect(groupOf('/ventas')).toBe('Clientes y ventas')
    expect(groupOf('/horas')).toBe('Ajustes')
    expect(groupOf('/papelera')).toBe('Ajustes')
  })
  it('no marca las pestañas de abajo', () => {
    for (const p of ['/', '/balance', '/deudas', '/cotizador', '/mas', '/asistente']) expect(groupOf(p)).toBeUndefined()
  })
  it('toda pantalla del menú Más tiene su grupo, menos las que son pestaña', () => {
    for (const g of MENU) for (const it of g.items) expect(groupOf(it.to), it.to).toBe(MENU_TABS.includes(it.to) ? undefined : g.title)
    expect(groupOf('/negocios')).toBe('Ajustes')
  })
  it('las pantallas sin botón propio también regresan a su grupo', () => {
    expect(groupOf('/compartir')).toBe('Clientes y ventas')
    expect(groupOf('/taller/abc')).toBe('Obras y taller')
  })
  it('sabe el nombre de cada pantalla del menú y nada más', () => {
    expect(nameOf('/horas')).toBe('Horas del equipo')
    expect(nameOf('/venta/nueva')).toBeUndefined()
  })
  it('lo que es solo del dueño no se ofrece a un empleado', () => {
    const need = new Map(MENU.flatMap((g) => g.items.map((it) => [it.to, it.need] as const)))
    for (const to of ['/papelera', '/negocios', '/empleados', '/horas', '/negocio']) expect(need.get(to), to).toBe('owner')
    expect(need.get('/material')).toBe('inventory')
    // La lista escrita a mano es de todos; el cálculo y sus precios los cuida la pantalla (MaterialNeeds).
    for (const to of ['/notas', '/material-necesario']) expect(need.get(to), to).toBeUndefined()
  })
})
