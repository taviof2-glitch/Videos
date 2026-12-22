import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { clabeBank, clabeOk, payLines, savePayInfo } from './payinfo'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('CLABE', () => {
  it('revisa el dígito verificador', () => {
    expect(clabeOk('002010077777777771')).toBe(true)
    expect(clabeOk('002010077777777772')).toBe(false) // el último número no cuadra
    expect(clabeOk('002010077777777171')).toBe(false) // dos números cambiados de lugar
    expect(clabeOk('00201007777777777')).toBe(false) // faltan números
  })

  it('dice de qué banco es por sus 3 primeros números', () => {
    expect(clabeBank('002010077777777771')).toBe('Banamex')
    expect(clabeBank('0120 1007 7777 7777 71')).toBe('BBVA')
    expect(clabeBank('999010077777777771')).toBeUndefined()
  })

  it('no guarda una CLABE con un número mal tecleado', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const base = { bank: 'Banamex', holder: 'Ana', clabe: '' }
    await expect(savePayInfo(b.id, { ...base, clabe: '002010077777777772' })).rejects.toThrow(/no cuadra/)
    await expect(savePayInfo(b.id, { ...base, clabe: '12345' })).rejects.toThrow(/18 números/)
    await savePayInfo(b.id, { ...base, clabe: '0020 1007 7777 7777 71' })
    expect((await db.business.get(b.id))!.payInfo).toMatchObject({ clabe: '002010077777777771' })
  })
})

describe('datos para el pago en la cotización', () => {
  const payInfo = { bank: 'Banamex', clabe: '002010077777777771', holder: 'Ana' }
  it('salen con su título primero, también en inglés; sin CLABE ni enlace no sale nada', () => {
    expect(payLines({ payInfo })).toEqual(['Datos para tu pago:', 'Banco: Banamex', 'CLABE: 0020 1007 7777 7777 71', 'A nombre de: Ana'])
    expect(payLines({ payInfo }, 'en')).toEqual(['Payment details:', 'Bank: Banamex', 'CLABE: 0020 1007 7777 7777 71', 'Account holder: Ana'])
    expect(payLines({ payInfo: { ...payInfo, clabe: '' } })).toEqual([])
  })
})
