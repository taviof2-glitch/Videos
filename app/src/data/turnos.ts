// Horas del equipo con el asistente: anotar la entrada, la salida o el turno de alguien, una falta, y preparar el pago de su semana.
// Solo el dueño, con las mismas funciones de la pantalla «Horas del equipo» (attendance.ts).
import { enPantalla, METHOD, pregunta, type Armada, type Metodo } from './actionKit'
import { clockIn, clockOut, hoursLabel, listShifts, listWorkers, LONG_SHIFT_MIN, nowTime, payOf, payWorkerWeek, removeShift, saveShift, shiftMinutes, timeLabel, weekPayments, weekRows, type Shift, type Worker } from './attendance'
import { addDays, formatDay, formatDayLong, isValidDayKey, weekdayLong, weekStart } from './dates'
import { db } from './db'
import { formatMoney } from './money'
import { paidTo, weekPayroll } from './payroll'
import { conDicho, NUEVO, porId, resolverCon } from './resolve'
import type { Business } from './types'

export type TurnoAction =
  | { type: 'asistencia'; trabajador: string; trabajador_id: string; /** `turno`: el día completo, con su entrada y su salida. */ que: 'entrada' | 'salida' | 'falta' | 'turno'; /** Vacío: hoy. */ dia: string; /** 'HH:MM'; vacía en entrada y salida: la del momento en que se confirma. */ hora: string; hora_salida: string; /** Minutos de comida; -1, como estaba. */ comida_min: number; /** Cuál, si ese día tiene varios. */ turno_id: string }
  | { type: 'pago_semana'; trabajador: string; trabajador_id: string; /** Cualquier día de esa semana; vacío: esta. */ semana: string; metodo: Metodo }

export const TURNO_TYPES: TurnoAction['type'][] = ['asistencia', 'pago_semana']
export const esTurno = (a: { type: string }): a is TurnoAction => (TURNO_TYPES as string[]).includes(a.type)

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const horas = (s: Pick<Shift, 'in' | 'out'>) => (s.out ? `${timeLabel(s.in)} a ${timeLabel(s.out)}` : `${timeLabel(s.in)}, sin salida`)
const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
/** ¿Se enciman? El que sale «antes» de entrar pasó la medianoche. De uno sin salida solo cuentan sus primeras dos horas. */
function seTocan(a: Pick<Shift, 'in' | 'out'>, b: Pick<Shift, 'in' | 'out'>): boolean {
  const [x, y] = [a, b].map((s) => { const de = minutos(s.in), a = s.out ? minutos(s.out) : de + 120; return [de, a > de ? a : a + 1440] })
  return x[0] < y[1] && y[0] < x[1]
}
/** Cómo está un turno, para notar si alguien lo tocó. */
const marca = (l: Shift[]) => JSON.stringify(l.map((s) => [s.id, s.day, s.in, s.out, s.breakMin, s.paidAt]))
const sinPago = ({ paidAt: _p, payExpenseId: _e, ...s }: Shift) => s

function hora(dicha: string, que: string): string {
  const h = dicha.trim()
  if (h && !HORA.test(h)) throw new Error(`No entendí la hora de ${que}.`)
  return h
}

async function quienEs(business: Business, id: string, dicho: string): Promise<Worker | Armada> {
  const todos = await listWorkers(business.id), activos = todos.filter((w) => w.active)
  if (!todos.length) throw new Error('Todavía no hay nadie en Horas del equipo: agrégalo ahí primero.')
  const dichoId = id === NUEVO ? '' : id
  if (!dicho.trim() && !dichoId.trim()) return pregunta('el trabajador', 'trabajador_id', activos.map((w) => ({ id: w.id, label: w.name })))
  const h = porId(dichoId, todos).ok === 'uno' ? resolverCon(dichoId, dicho, todos) : resolverCon('', dicho, activos)
  if (h.ok === 'uno') return h.item
  if (h.ok === 'varios') return pregunta(dicho || 'el trabajador', 'trabajador_id', h.items.map((w) => ({ id: w.id, label: w.name })))
  throw new Error(`No encontré a «${dicho.trim()}» en Horas del equipo. Si le pagas por el cronómetro de las obras, es en Más → Empleados.`)
}

export async function armarTurno(business: Business, a: TurnoAction, today: string): Promise<Armada> {
  const money = (c: number) => formatMoney(c, business.currency)
  const w = await quienEs(business, a.trabajador_id, a.trabajador)
  if ('huella' in w) return w
  const nombre = conDicho(w.name, a.trabajador), turnos = await listShifts(business.id), suyos = turnos.filter((s) => s.workerId === w.id)

  if (a.type === 'pago_semana') {
    const dicho = a.semana.trim() || today
    if (!isValidDayKey(dicho)) throw new Error('No entendí de qué semana.')
    const monday = weekStart(dicho)
    if (monday > today) throw new Error('Esa semana todavía no empieza.')
    const row = weekRows([w], turnos, monday)[0], semana = `semana del ${formatDay(monday)} al ${formatDay(addDays(monday, 6))}`
    if (row && row.dueMinutes > 0 && row.dueCents <= 0) throw new Error(`A ${w.name} le falta cuánto gana por hora: pon su tarifa en Horas del equipo y vuelve a pedirlo.`)
    if (!row || row.dueCents <= 0) throw new Error(row?.minutes ? `A ${w.name} ya se le pagó la ${semana}.` : row?.open ? `${w.name} tiene un turno sin salida en la ${semana}: anota primero a qué hora salió.` : `${w.name} no tiene horas anotadas en la ${semana}.`)
    const porPagar = row.shifts.filter((s) => !s.paidAt && s.out)
    const otro = paidTo(await weekPayroll(business, monday), w.name, weekPayments(row.shifts))
    return {
      title: 'Pago de la semana por confirmar',
      lines: [
        `${nombre}: ${money(row.dueCents)} (${a.metodo})`, `De la ${semana}`, ...porPagar.map((s) => `${weekdayLong(s.day)}: ${horas(s)}${s.breakMin ? `, menos ${s.breakMin} min de comida` : ''} = ${hoursLabel(shiftMinutes(s))}`),
        `Son ${hoursLabel(row.dueMinutes)} × ${money(w.rateCents)} la hora`, row.dueMinutes < row.minutes ? 'Lo demás de esa semana ya está pagado.' : '',
        otro > 0 ? `Ojo: ya se le pagaron ${money(otro)} de esta semana por otro lado. Revisa que no sea lo mismo.` : '', row.open ? 'Ojo: tiene un turno sin salida, y no entra en este pago.' : '', 'Se anota como gasto en «Nómina» y esos turnos quedan pagados.',
      ].filter(Boolean),
      huella: `${w.id}|${monday}|${row.dueCents}`, visto: `${marca(row.shifts)}|${w.rateCents}|${otro}`, soloDedo: true, boton: `Sí, pagar ${money(row.dueCents)}`,
      run: async () => {
        const e = await payWorkerWeek(business.id, row, monday, row.dueCents, METHOD[a.metodo])
        return { message: `Pago anotado: ${money(row.dueCents)} a ${w.name}.`, link: '/horas', creado: { tipo: 'gasto', id: e.id }, deshacer: { como: 'raya', expenseId: e.id } }
      },
    }
  }

  const day = a.dia.trim() || today
  if (!isValidDayKey(day)) throw new Error('No entendí el día.')
  if (day > today) throw new Error('Ese día todavía no llega: no se pueden anotar horas. Si quieres, te pongo un recordatorio.')
  const ahora = nowTime(business.timezone), deHoy = suyos.filter((s) => s.day === day), abierto = suyos.find((s) => !s.out)
  const pagado = (s: Shift) => enPantalla(`Horas de ${w.name}`, [`${formatDayLong(s.day)}: ${horas(s)}`, 'Ese turno ya está pagado: para corregirlo, primero deshaz su pago ahí.'], '/horas', 'Ir a Horas del equipo')
  const yaPaso = (h: string, d: string) => { if (d === today && h > ahora) throw new Error(`Todavía no son las ${timeLabel(h)}.`) }
  /** Lo que queda anotado, con sus horas y lo que se le paga; y si algo no cuadra. */
  const cuenta = (s: Pick<Shift, 'in' | 'out' | 'breakMin'>) => {
    const m = shiftMinutes(s)
    return [`Son ${hoursLabel(m)} = ${money(payOf(m, w.rateCents))}`, s.out! < s.in ? 'Ojo: así salió después de la medianoche.' : '', m > LONG_SHIFT_MIN ? `Ojo: ${hoursLabel(m)} es mucho para un día. Revisa las horas.` : ''].filter(Boolean)
  }

  if (a.que === 'falta') {
    const f = [`${w.name}: ${formatDayLong(day)}`], titulo = 'Falta'
    if (!deHoy.length) return enPantalla(titulo, [...f, 'No tiene entrada ese día, así que no se le paga: no hay nada más que anotar.'], '/horas', 'Ir a Horas del equipo')
    const pago = deHoy.find((s) => s.paidAt)
    if (pago) return pagado(pago)
    return {
      title: `Falta: borrar las horas de ese día`, lines: [...f, ...deHoy.map((s) => `Se borra: ${horas(s)}`), 'Ese día queda sin horas y no se le paga.'], huella: marca(deHoy), visto: marca(deHoy), soloDedo: true, peligro: { recuperable: false, arrastra: [] },
      run: async () => { for (const s of deHoy) await removeShift(business.id, s.id); return { message: `${w.name} quedó sin horas el ${formatDayLong(day)}.`, link: '/horas' } },
    }
  }

  if (a.que === 'entrada') {
    const h = hora(a.hora, 'la entrada')
    if (a.comida_min > 0) throw new Error('La comida se descuenta al anotar la salida o el turno completo, no en la entrada.')
    if (a.hora_salida.trim()) throw new Error('Con la entrada y la salida es el turno completo: propónlo como turno.')
    if (abierto) throw new Error(abierto.day === today ? `${w.name} ya tiene su entrada de hoy, a las ${timeLabel(abierto.in)}.` : `${w.name} tiene una entrada sin salida del ${formatDayLong(abierto.day)}: dime primero a qué hora salió ese día.`)
    if (day !== today) throw new Error('De otro día hacen falta las dos horas: a qué hora entró y a qué hora salió.')
    if (h) yaPaso(h, day)
    const llega = minutos(h || ahora), dentro = deHoy.find((s) => { const de = minutos(s.in), al = minutos(s.out!); return llega >= de && llega < (al > de ? al : al + 1440) })
    if (dentro) throw new Error(`A esa hora ya tiene anotado ${horas(dentro)}: esas horas se pagarían dos veces. Si está mal, corrige primero ese turno.`)
    return {
      title: 'Entrada por confirmar', lines: [`${nombre}: ${formatDayLong(day)}`, h ? `Entrada: ${timeLabel(h)}` : 'Entrada: a la hora en que confirmes', ...deHoy.map((s) => `Hoy ya tiene: ${horas(s)}`)],
      huella: `${w.id}|${day}`, visto: marca(deHoy), ...(h && { soloDedo: true }),
      run: async () => {
        const s = h ? await saveShift(business.id, { workerId: w.id, day, in: h }) : await clockIn(business.id, w.id, day, ahora)
        return { message: `Entrada de ${w.name}: ${timeLabel(s.in)}.`, link: '/horas', deshacer: { como: 'turno', id: s.id } }
      },
    }
  }

  if (a.que === 'salida') {
    const h = hora(a.hora_salida || a.hora, 'la salida'), s = abierto
    if (!s) {
      const ultimo = deHoy.at(-1)
      throw new Error(ultimo?.out ? `${w.name} ya tiene su salida, a las ${timeLabel(ultimo.out)}. Si está mal, dime sus horas completas de ese día.` : `${w.name} no tiene una entrada abierta. Dime a qué hora entró y a qué hora salió.`)
    }
    if (a.dia.trim() && s.day !== day) throw new Error(`Su entrada sin salida es del ${formatDayLong(s.day)}, no del ${formatDayLong(day)}.`)
    if (!h && s.day !== today) throw new Error(`Su entrada del ${formatDayLong(s.day)} se quedó abierta: dime a qué hora salió.`)
    if (h) yaPaso(h, s.day)
    const breakMin = a.comida_min >= 0 ? Math.round(a.comida_min) : s.breakMin, come = (breakMin ?? 0) !== (s.breakMin ?? 0), sale = h || ahora
    const cabe = (out: string) => { if (come && breakMin && shiftMinutes({ in: s.in, out, breakMin }) <= 0) throw new Error('La comida dura más que el turno.') }
    cabe(sale)
    const encima = suyos.filter((x) => x.day === s.day && x.id !== s.id && seTocan(x, { in: s.in, out: sale }))
    return {
      title: 'Salida por confirmar', lines: [`${nombre}: ${formatDayLong(s.day)}`, `Entrada: ${timeLabel(s.in)}`, h ? `Salida: ${timeLabel(h)}` : 'Salida: a la hora en que confirmes', ...(come || breakMin ? [breakMin ? `Se descuentan ${breakMin} min de comida` : 'Sin descontar comida'] : []), ...(h ? cuenta({ ...s, out: h, breakMin }) : []),
        ...encima.map((x) => `Ojo: se encima con ${horas(x)}, y esas horas se pagarían dos veces.`)],
      huella: `${s.id}|${today}`, visto: marca([s, ...encima]), ...((h || come || encima.length) && { soloDedo: true }),
      run: async () => {
        const r = h ? await saveShift(business.id, { ...sinPago(s), out: h, breakMin }) : await db.transaction('rw', db.tables, async () => {
          const x = await clockOut(business.id, s.id, ahora, today)
          if (!come) return x
          cabe(x.out!)
          return saveShift(business.id, { ...sinPago(x), breakMin })
        })
        return { message: `Salida de ${w.name}: ${timeLabel(r.out!)}. Trabajó ${hoursLabel(shiftMinutes(r))}.`, link: '/horas', deshacer: { como: 'turno', id: r.id, antes: sinPago(s) } }
      },
    }
  }

  // El día completo: nuevo, o corregir el que ya está.
  const elegido = porId(a.turno_id, deHoy), otro = a.turno_id.trim() === NUEVO
  // Con las dos horas y sin tocarse con lo que ya tiene, puede ser que ese día trabajó dos veces: no se cambia uno por otro sin preguntar.
  const dichas = [hora(a.hora, 'la entrada'), hora(a.hora_salida, 'la salida')] as const, aparte = !!dichas[0] && !!dichas[1] && !deHoy.some((s) => seTocan(s, { in: dichas[0], out: dichas[1] }))
  if (otro && !aparte) throw new Error(dichas[0] && dichas[1] ? 'Esas horas se enciman con un turno que ya tiene ese día.' : 'Dime a qué hora entró y a qué hora salió en ese otro turno.')
  if (!otro && elegido.ok !== 'uno' && (deHoy.length > 1 || (deHoy.length && aparte)))
    return pregunta('ese turno', 'turno_id', [...deHoy.map((s) => ({ id: s.id, label: `${aparte ? 'Corregir el de' : `${formatDayLong(s.day)}:`} ${horas(s)}` })), ...(aparte ? [{ id: NUEVO, label: 'Es otro turno del mismo día' }] : [])])
  const s = otro ? undefined : elegido.ok === 'uno' ? elegido.item : deHoy[0]
  if (s?.paidAt) return pagado(s)
  const entra = hora(a.hora, 'la entrada') || s?.in, sale = hora(a.hora_salida, 'la salida') || s?.out
  if (!entra || !sale) throw new Error(!entra ? 'Dime a qué hora entró.' : 'Dime a qué hora salió.')
  if (entra === sale) throw new Error('La salida no puede ser a la misma hora que la entrada.')
  yaPaso(sale, day)
  const choca = deHoy.find((x) => x.id !== s?.id && seTocan(x, { in: entra, out: sale }))
  if (choca) throw new Error(`Esas horas se enciman con su otro turno de ese día, ${horas(choca)}, y se pagarían dos veces. Si ese está mal, corrígelo primero.`)
  const breakMin = a.comida_min >= 0 ? Math.round(a.comida_min) : s?.breakMin, next = { workerId: w.id, day, in: entra, out: sale, breakMin }
  if (breakMin && shiftMinutes(next) <= 0) throw new Error('La comida dura más que el turno.')
  if (s && s.in === entra && s.out === sale && (s.breakMin ?? 0) === (breakMin ?? 0)) throw new Error('Ya está anotado así.')
  const comida = (n?: number) => (n ? `, ${n} min de comida` : '')
  return {
    title: s ? 'Corregir horas' : 'Horas por confirmar',
    lines: [`${nombre}: ${formatDayLong(day)}`, ...(s ? [`Antes: ${horas(s)}${comida(s.breakMin)}`, `Queda: ${horas(next)}${comida(breakMin)}`] : [...deHoy.map((x) => `Ese día ya tiene: ${horas(x)}`), `Entrada y salida: ${horas(next)}${comida(breakMin)}`]), ...(s?.out ? [`Antes eran ${hoursLabel(shiftMinutes(s))} = ${money(payOf(shiftMinutes(s), w.rateCents))}`] : []), ...cuenta(next)],
    huella: `${w.id}|${s?.id}`, visto: marca(deHoy), soloDedo: true,
    run: async () => {
      const r = await saveShift(business.id, { ...next, ...(s && { id: s.id, note: s.note }) })
      return { message: `Horas de ${w.name} anotadas: ${formatDayLong(day)}, ${horas(r)}.`, link: '/horas', deshacer: { como: 'turno', id: r.id, ...(s && { antes: sinPago(s) }) } }
    },
  }
}
