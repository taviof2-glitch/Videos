import { beforeEach, describe, expect, it, vi } from 'vitest'
import { confirmables, confirmar, nuevoLote, type Lote } from '../data/assistantBatch'
import { createBusiness } from '../data/business'
import { createContact } from '../data/contacts'
import { db } from '../data/db'
import { createEmployee, lock, login, setOwnerPin, SOLO_OWNER } from '../data/team'
import type { Business } from '../data/types'
import { mensajeDe } from './assistantLoop'
import { creaUsa, hechoDe, progreso, renglonesVivos, siembra, vozDe } from './assistantUsa'

let biz: Business, lote: Lote, pasos: string[]
const pregunta = vi.fn(), cotiza = vi.fn(async () => 'Clóset armado, sale en $9,000.')
const usa = (n: string, i: unknown = {}) => creaUsa({ business: biz, lote: () => (renglonesVivos(lote).length ? lote : nuevoLote(biz.id, lote)), enPantalla: () => lote, pon: (l) => { lote = l }, paso: (t) => pasos.push(t), cotiza, preguntaDeshacer: pregunta })(n, i)
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' }); lote = nuevoLote(biz.id); pasos = []
  pregunta.mockClear(); cotiza.mockClear()
})

describe('lo que hace el teléfono con cada herramienta', () => {
  it('propone varias, corrige una y quita otra, sin guardar nada', async () => {
    expect((await usa('proponer_gasto', { concepto: 'Gasolina', monto: 500 })).content).toMatch(/^Lista como a1: .*\$500.*Falta que la persona la confirme/)
    await usa('proponer_cita', { tipo: 'algo_nuevo', fecha: '2099-01-05', hora: '10:00', titulo: 'Ver la cocina' })
    expect(renglonesVivos(lote)).toHaveLength(2)
    expect((await usa('cambiar_pendiente', { accion: 'a1', cambios: [{ campo: 'monto', valor: 600 }] })).content).toMatch(/a1 corregida.*\$600/)
    expect((await usa('quitar_pendiente', { acciones: ['a2'] })).content).toContain('Se quitó: a2')
    expect(renglonesVivos(lote)).toEqual([expect.stringMatching(/^a1: Gasto por confirmar: .*\$600/)])
    expect(await db.txn.count()).toBe(0)
    expect(await db.appointment.count()).toBe(0)
  })
  it('un error se le cuenta al asistente y deja las tarjetas como estaban', async () => {
    await usa('proponer_gasto', { concepto: 'Lija', monto: 50 })
    for (const [n, i] of [['cambiar_pendiente', { accion: 'a1', cambios: [{ campo: 'fecha', valor: '2099-01-01' }] }], ['cambiar_pendiente', { accion: 'a1' }], ['quitar_pendiente', { acciones: ['a7'] }], ['proponer_borrar_todo', {}], ['deshacer_ultimo', {}]] as const) expect(await usa(n, i)).toMatchObject({ is_error: true })
    expect(renglonesVivos(lote)).toEqual([expect.stringContaining('$50')])
    expect(pregunta).not.toHaveBeenCalled()
  })
  it('consulta los datos y dice qué está haciendo', async () => {
    await createContact(biz.id, 'customer', { name: 'Lupita Hernández' })
    expect((await usa('buscar', { texto: 'lupita', tipos: [], limite: 5 })).content).toContain('Lupita Hernández')
    await usa('listar', { que: 'ventas' })
    expect(pasos).toEqual(['Buscando en la app…', 'Buscando en tus ventas…'])
    expect(progreso('sumar', { de: 'constructor' })).toBe('Sacando cuentas…')
  })
  it('una nota con dudas: el asistente se entera de qué preguntar', async () => {
    const r = await usa('proponer_nota', { texto: 'puerta 80 por dos ocho', cliente: '', cliente_id: '', direccion: '', cita_id: '', libre: false })
    expect(r.content).toMatch(/^Lista como a1: Nota por confirmar.*Revisa: Alto: ¿208 cm o 280 cm\?.*Falta que la persona la confirme/)
    await usa('listar', { que: 'por_comprar' })
    expect(pasos.at(-1)).toBe('Revisando tu lista por comprar…')
    expect(await db.doc.count()).toBe(0)
  })
  it('deshacer solo pregunta; el mueble va por su camino', async () => {
    await usa('proponer_gasto', { concepto: 'Lija', monto: 50 })
    lote = await confirmar(lote, confirmables(lote), biz, SOLO_OWNER, () => undefined)
    expect(hechoDe(lote.pasos[0])).toMatch(/^a1 guardado: Gasto: .* \(gasto [0-9a-f]{8}\)$/)
    expect((await usa('deshacer_ultimo')).content).toContain('Todavía no se deshace nada')
    expect(pregunta).toHaveBeenCalledOnce()
    expect((await db.txn.toArray()).filter((t) => !t.deletedAt)).toHaveLength(1)
    expect((await usa('cotizar_mueble', { muebles: [] })).content).toContain('$9,000')
    expect(lote.pasos).toHaveLength(1)
  })
  it('vale el permiso de quien está en el teléfono en ese momento', async () => {
    await setOwnerPin(biz.id, '1234')
    const beto = await createEmployee(biz.id, { name: 'Beto', role: 'employee', pin: '5678', permissions: ['balance'] } as never)
    await lock(biz.id)
    expect(await usa('proponer_gasto', { concepto: 'Lija', monto: 50 })).toMatchObject({ is_error: true })
    await login(biz.id, beto.id, '5678')
    expect(await usa('proponer_gasto', { concepto: 'Lija', monto: 50 })).toMatchObject({ is_error: true, content: expect.stringContaining('permiso') })
    expect(await usa('listar', { que: 'gastos' })).toMatchObject({ is_error: true })
    expect(lote.pasos).toHaveLength(0)
  })
})

describe('lo que se dice y lo que se recuerda', () => {
  it('varias tarjetas se leen con cuántas son y de qué', async () => {
    await usa('proponer_gasto', { concepto: 'Gasolina', monto: 500 }); await usa('proponer_gasto', { concepto: 'Lija', monto: 50 })
    expect(vozDe(lote.pasos)).toMatchObject({ title: 'Son 2 cosas por confirmar', lines: [expect.stringContaining('Gasto: '), expect.anything()] })
    expect(vozDe(lote.pasos.slice(0, 1))).toMatchObject({ title: 'Gasto por confirmar' })
    expect(vozDe([])).toBeUndefined()
  })
  it('un hilo nuevo empieza con lo último que se ve, bien alternado', () => {
    const h = siembra([{ role: 'assistant', content: 'suelto' }, { role: 'user', content: 'uno' }, { role: 'user', content: 'dos' }, { role: 'assistant', content: 'va' }, { role: 'user', content: 'sin contestar' }])
    expect(h.map((m) => [m.role, m.content.length])).toEqual([['user', 2], ['assistant', 1]])
    expect(siembra([])).toEqual([])
  })
})

describe('lo que regresa al asistente', () => {
  it('un error con nombres guardados va sin < ni >, y lo privado no sale', async () => {
    await createContact(biz.id, 'customer', { name: 'Lupita <b>Dos' })
    const r = await usa('proponer_abono', { nombre: 'Lupita', de: 'cliente', monto: 100 })
    expect(r.is_error).toBe(true)
    expect(r.content).toContain('Lupita')
    expect(r.content).not.toMatch(/[<>]/)
    await createContact(biz.id, 'customer', { name: 'Ana', address: 'Hidalgo 12. https://houselite.app/s/AbCdEf123456' })
    const c = await usa('proponer_cita', { tipo: 'medir', fecha: '2099-01-05', hora: '10:00', cliente: 'Ana' })
    expect(c.content).toContain('Hidalgo 12')
    expect(c.content + renglonesVivos(lote).join()).not.toContain('AbCdEf123456')
  })
  it('la venta se lee con producto y total', async () => {
    await usa('proponer_venta', { cliente: 'Beto', productos: [{ nombre: 'Buró', cantidad: 1, precio: 900 }] })
    await usa('proponer_gasto', { concepto: 'Lija', monto: 50 })
    expect(vozDe(lote.pasos)!.lines[0]).toBe('Venta: Beto, 1 × Buró, $900.00')
  })
  it('lo que se le cuenta de las tarjetas y del chat tampoco lleva cuentas', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Ana CLABE 012 180 0123 4567 8901' })
    await usa('proponer_cita', { tipo: 'medir', fecha: '2099-01-05', hora: '10:00', cliente: 'Ana', cliente_id: c.id })
    lote = await confirmar(lote, confirmables(lote), biz, SOLO_OWNER, () => undefined)
    const m = mensajeDe({ texto: 'hola', ahora: '', hechos: [hechoDe(lote.pasos[0]), `Se deshizo: ${c.name}`], quitados: [c.name], porConfirmar: [c.name] })
    expect(JSON.stringify([m, siembra([{ role: 'user', content: 'x' }, { role: 'assistant', content: `Cita de ${c.name}` }]), await usa('deshacer_ultimo')])).not.toContain('4567')
  })
})
