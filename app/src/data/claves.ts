// La nube solo acepta claves UUID. Los despieces nuevos («1ob8y9va») y los cortes de caja («corte:…:2026-12-24») llegaron a
// guardarse con otra: la nube los rechazaba y la app decía «Error al sincronizar». Aquí se les pone su clave buena sin perder ni duplicar nada.
import type { AppDB } from './db'
import { hashId } from './derivedId'
import type { Business } from './types'

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export const esClave = (id: string) => UUID.test(id)
/** La clave con que va a la nube. De una clave corta sale siempre la misma, para que el borrador, la fila y sus retazos sigan siendo del mismo. */
export const claveNube = (id: string) => (esClave(id) ? id : hashId(`clave|${id}`))

/** Cambia la clave de los guardados que la nube no acepta, con todo lo que apunta a ellos. Regresa cuántos cambió. */
export async function arreglaClaves(db: AppDB): Promise<number> {
  const cortas = async () => (await db.doc.toCollection().primaryKeys()).filter((id) => !esClave(id))
  // El otro teléfono puede regresar un retazo que todavía dice la clave corta: se revisa aunque ya no quede ningún guardado así.
  if (!(await cortas()).length && !(await db.business.toArray()).some(apuntaMal)) return 0
  return db.transaction('rw', db.doc, db.business, db.outbox, async () => {
    const malas = await cortas(), son = new Set(malas)
    for (const x of malas.length ? await db.doc.toArray() : []) {
      const data = x.data as { id?: string; copiaDe?: string } | undefined
      const toca = [x.id, x.restoredFrom, data?.copiaDe].some((id) => id && son.has(id))
      if (!toca) continue
      const id = claveNube(x.id), ya = id === x.id ? undefined : await db.doc.get(id)
      // Si ya estaba también con la buena, se queda el cambio más nuevo.
      if (!ya || ya.updatedAt < x.updatedAt) await db.doc.put({ ...x, id, ...(x.restoredFrom && { restoredFrom: claveNube(x.restoredFrom) }), data: { ...data, id, ...(data?.copiaDe && { copiaDe: claveNube(data.copiaDe) }) } })
    }
    await db.doc.bulkDelete(malas)
    // Sus entradas de la cola ya no llevan a ninguna fila; las de la clave buena se anotaron al guardarla.
    await db.outbox.filter((e) => e.tbl === 'doc' && son.has(e.rowId)).delete()
    for (const b of await db.business.toArray()) if (apuntaMal(b)) await retazosDe(db, b)
    return malas.length
  })
}

/** Lo que se anota de un retazo usado también dice de cuál era: `usado|<despiece u obra>|…` (ver offcuts.ts). */
const marca = (m: string) => { const [k, de, ...r] = m.split('|'); return k === 'usado' && de ? [k, claveNube(de), ...r].join('|') : m }
const apuntaMal = (b: Business) => !!b.offcuts?.some((o) => o.job && !esClave(o.job)) || !!b.offcutsGone?.some((m) => marca(m) !== m)

/** Los retazos que dejó un despiece dicen de cuál son. */
async function retazosDe(db: AppDB, b: Business) {
  // Como al guardar un retazo: si lo único sin subir del negocio son retazos, no se pisa un precio que cambió otro teléfono.
  const sinSubir = await db.outbox.where({ tbl: 'business', rowId: b.id }).count(), at = new Date().toISOString()
  const solo = !sinSubir || (!!b.retazosAt && b.retazosAt === b.updatedAt)
  await db.business.update(b.id, {
    ...(b.offcuts && { offcuts: b.offcuts.map((o) => (o.job ? { ...o, job: claveNube(o.job) } : o)) }),
    ...(b.offcutsGone && { offcutsGone: b.offcutsGone.map(marca) }),
    updatedAt: at, retazosAt: solo ? at : undefined,
  })
}
