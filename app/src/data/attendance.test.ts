import { beforeEach, describe, expect, it } from 'vitest'
import { clockIn, clockOut, DEFAULT_RATE_CENTS, hoursLabel, listShifts, listWorkers, nowTime, payOf, payWorkerWeek, removeShift, removeWorker, saveShift, saveWorker, shiftMinutes, timeLabel, weekRows, weekText } from './attendance'
import { createBusiness } from './business'
import { db } from './db'
import { paidTo, payWeek, samePerson, weekPayroll } from './payroll'
import { createExpense, listTransactions } from './transactions'

describe('horas del equipo', () => {
  beforeEach(async () => { await db.delete(); await db.open() })

  it('cuenta minutos, comida y turnos que cruzan la medianoche', () => {
    expect(shiftMinutes({ in: '08:00', out: '17:30' })).toBe(570)
    expect(shiftMinutes({ in: '08:00', out: '17:30', breakMin: 60 })).toBe(510)
    expect(shiftMinutes({ in: '22:00', out: '02:00' })).toBe(240)
    expect(shiftMinutes({ in: '08:00' })).toBe(0)
    expect(payOf(510, 5000)).toBe(42500)
    expect(hoursLabel(510)).toBe('8 h 30 min')
    expect(timeLabel('14:05')).toBe('2:05 pm')
    expect(nowTime('America/Mexico_City', new Date('2026-12-16T20:07:00Z'))).toBe('14:07')
  })

  it('una persona nueva gana $50 la hora y se puede cambiar', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const w = await saveWorker(b.id, { name: '  Juan   Pérez ' })
    expect(w).toMatchObject({ name: 'Juan Pérez', rateCents: DEFAULT_RATE_CENTS, active: true })
    await saveWorker(b.id, { id: w.id, name: 'Juan P.', rateCents: 6500 })
    expect(await listWorkers(b.id)).toMatchObject([{ name: 'Juan P.', rateCents: 6500 }])
    await expect(saveWorker(b.id, { name: 'juan p.' })).rejects.toThrow('Ya hay alguien')
    await expect(saveWorker(b.id, { name: ' ' })).rejects.toThrow('nombre')
  })

  it('una semana ya pagada por la raya o a mano se reconoce para no pagarla dos veces', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const monday = '2026-12-14'
    const w = await saveWorker(b.id, { name: 'Beto Ruiz' })
    await saveShift(b.id, { workerId: w.id, day: '2026-12-15', in: '08:00', out: '16:00' })
    expect(paidTo(await weekPayroll(b, monday), 'Beto Ruiz')).toBe(0)
    await payWeek(b.id, { who: 'beto', hours: 8 }, monday, 40000)
    const other = await payWeek(b.id, { who: 'Ana', hours: 8 }, monday, 30000)
    await payWeek(b.id, { who: 'Beto', hours: 8 }, '2026-12-07', 99900) // otra semana no cuenta
    expect(paidTo(await weekPayroll(b, monday), 'Beto Ruiz')).toBe(40000)
    // Lo pagado en Horas del equipo se ve desde la raya, y esa pantalla puede descontar lo suyo.
    const [row] = weekRows([w], await listShifts(b.id), monday)
    const pay = await payWorkerWeek(b.id, row, monday, row.dueCents)
    expect(paidTo(await weekPayroll(b, monday), 'Beto')).toBe(80000)
    expect(paidTo(await weekPayroll(b, monday), 'Beto Ruiz', [pay.id])).toBe(40000)
    // Gasto de «Nómina» escrito a mano: cuenta en la semana en que se anotó.
    await createExpense(b.id, { amountCents: 5000, categoryId: other.categoryId!, paymentMethod: 'cash', concept: 'Pago a Beto', date: '2026-12-17T18:00:00.000Z' })
    expect(paidTo(await weekPayroll(b, monday), 'Beto')).toBe(85000)
    expect(paidTo(await weekPayroll(b, '2026-12-21'), 'Beto')).toBe(0)
  })

  it('reconoce a la misma persona aunque el nombre venga corto', () => {
    expect(samePerson('Beto', 'beto ruiz')).toBe(true)
    expect(samePerson('José Peña', 'jose')).toBe(true)
    expect(samePerson('Juan P.', 'Juan Pérez')).toBe(true)
    expect(samePerson('Juan López', 'Juan Pérez')).toBe(false)
    expect(samePerson('', 'Juan')).toBe(false)
  })

  it('salida olvidada: al otro día no se sella sola, se pide la hora', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const w = await saveWorker(b.id, { name: 'Beto' })
    const s = await clockIn(b.id, w.id, '2026-12-21', '08:00')
    await expect(clockOut(b.id, s.id, '07:55', '2026-12-22')).rejects.toThrow('otro día')
    expect((await listShifts(b.id))[0].out).toBeUndefined()
    // Se corrige a mano con la hora en que de verdad salió.
    await saveShift(b.id, { id: s.id, workerId: w.id, day: s.day, in: s.in, out: '17:00' })
    expect(shiftMinutes((await listShifts(b.id))[0])).toBe(540)
  })

  it('entrada, salida, horas a mano y pago de la semana', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const w = await saveWorker(b.id, { name: 'Ana' })
    const s = await clockIn(b.id, w.id, '2026-12-14', '08:00')
    await expect(clockIn(b.id, w.id, '2026-12-14', '09:00')).rejects.toThrow('sin salida')
    await clockOut(b.id, s.id, '16:00', '2026-12-14')
    await expect(clockOut(b.id, s.id, '17:00', '2026-12-14')).rejects.toThrow('ya tiene salida')
    await saveShift(b.id, { workerId: w.id, day: '2026-12-15', in: '08:00', out: '13:30', breakMin: 30 })
    await saveShift(b.id, { workerId: w.id, day: '2026-12-22', in: '08:00', out: '10:00' })
    await expect(saveShift(b.id, { workerId: w.id, day: '2026-12-15', in: '08:00', out: '08:20', breakMin: 30 })).rejects.toThrow('comida')

    const [row] = weekRows(await listWorkers(b.id), await listShifts(b.id), '2026-12-14')
    expect(row.minutes).toBe(480 + 300)
    expect(row.payCents).toBe(65000)
    expect(row.dueCents).toBe(65000)
    expect(weekText(row, '2026-12-14', (c) => `$${c / 100}`, () => 'lun')).toContain('Total: 13 h × $50 = $650')

    await payWorkerWeek(b.id, row, '2026-12-14', row.dueCents)
    const gastos = await listTransactions(b.id, { type: 'expense' })
    expect(gastos).toHaveLength(1)
    expect(gastos[0].amountCents).toBe(65000)
    const [after] = weekRows(await listWorkers(b.id), await listShifts(b.id), '2026-12-14')
    expect(after.dueCents).toBe(0)
    expect(after.payCents).toBe(65000)
    await expect(payWorkerWeek(b.id, after, '2026-12-14', 100)).rejects.toThrow('No hay turnos')
    await expect(removeShift(b.id, after.shifts[0].id)).rejects.toThrow('pagado')

    await removeWorker(b.id, w.id)
    expect(await listWorkers(b.id)).toHaveLength(0)
    expect(await listShifts(b.id)).toHaveLength(0)
  })
})
