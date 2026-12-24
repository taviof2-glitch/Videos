// «Mis despieces»: los despieces sueltos (con o sin obra) se guardan solos, uno por fila, y sus sobrantes entran solos a Mis
// retazos. Todo va en la misma transacción: ni se guardan dos veces ni se quedan a medias.
import { avisaSobrantes, type SobraAviso } from './avisoSobrantes'
import { claveNube } from './claves'
import type { CutProject } from './cutProject'
import { dayKey } from './dates'
import { db } from './db'
import { saveDoc } from './docs'
import { huellaDe, nombreCopia, versDe } from './versiones'
import { cuadraLista, filaDe, tablaSuelta, type HojaSuelta, type Suelto } from './sobrantes'

/** Cuánto lleva: se anota al guardar para que la lista de despieces no tenga que acomodar nada. */
export type Avance = { piezas: number; hojas: number; cortadas: number; /** Hojas a medias. */ parte?: number }
export type Despiece = CutProject & Suelto & { /** El nombre que puso la app (la primera pieza y el día). Si ya no es el que tiene, alguien lo cambió. */ auto?: string; /** Sus versiones (ver versiones.ts). */ vers?: string[]; /** Los dos teléfonos cambiaron ese y este es el que quedó aparte. */ copiaDe?: string; creado?: string; avance?: Avance }

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** El nombre que se le pone solo: su primera pieza (o su material) y el día en que se empezó. */
export function tituloDe(p: Pick<Despiece, 'name' | 'pieces' | 'materials' | 'creado'>, timezone = 'America/Mexico_City'): string {
  if (p.name.trim()) return p.name.trim()
  const pieza = p.pieces.find((x) => x.name.trim())?.name.trim(), material = p.materials.find((m) => m.id === p.pieces[0]?.materialId)?.name.trim()
  const [, mes, dia] = dayKey(p.creado ? Date.parse(p.creado) : Date.now(), timezone).split('-').map(Number)
  return `${pieza || material || 'Despiece'} · ${dia} ${MESES[mes - 1]}`
}
/** Como se abre en pantalla: si el nombre lo puso la app, la caja sale vacía y él cambia solo con las piezas. */
export const alAbrir = <T extends Despiece>(d: T): T => { const { auto, avance: _a, businessId: _b, vers: _v, copiaDe: _c, yaRetazos: _y, ...x } = structuredClone(d) as T & { businessId?: string }; return { ...x, ...(auto && auto === d.name && { name: '' }) } as unknown as T }

const conPiezas = (p: Despiece) => p.pieces.some((x) => x.l > 0 && x.a > 0 && x.qty > 0)
export type Guardado = { id: string; /** La versión que quedó guardada; vacía si no había nada que guardar. */ ver: string; /** Se guardó aparte porque otro teléfono lo cambió primero. */ copia?: string; /** Los más viejos que se quitaron por el tope. */ gone: string[]; aviso?: SobraAviso; /** Retazos que regresaron a la retacera con otro id. */ ids?: Record<string, string> }
/**
 * Guarda el despiece y cuadra sus sobrantes. `base`: la versión que se estaba viendo; si en la base de datos ya hay otra (la
 * cambió otro teléfono), esta se guarda aparte y no la encima. `mias`: las que esta pantalla mandó guardar y no supo si quedaron. «antes»: no se sabe cuál se veía, así que se comparan. `ver`: la versión que queda. `hojas`: las que ya se empezaron.
 */
export async function guardaDespiece(businessId: string, p0: Despiece, o: { base?: string; mias?: string[]; ver: string; hojas?: HojaSuelta[]; timezone?: string }): Promise<Guardado> {
  const p = { ...p0, id: claveNube(p0.id) }
  const r = await db.transaction('rw', [db.business, db.quote, db.txn, db.quoteItem, db.outbox, db.doc], async (): Promise<Guardado> => {
    const mia = (at?: string) => !!at && (at === o.base || !!o.mias?.includes(at))
    let fila = await filaDe(p.id), otra = !!fila && !!o.base && (o.base === 'antes' ? huellaDe(fila.data as unknown as Despiece) !== huellaDe(p) : !mia(fila.data.updatedAt))
    if (fila && !otra && o.base === 'antes') return { id: fila.id, ver: fila.data.updatedAt ?? o.ver, gone: [] }
    // Al sincronizar, lo de aquí ya se había puesto aparte: se sigue en ese.
    const aparte = otra ? (await db.doc.where({ businessId, kind: 'cutProject' }).toArray()).find((d) => { const x = d.data as Despiece; return !d.deletedAt && x.copiaDe === fila!.id && mia(x.updatedAt) }) : undefined
    if (aparte) { fila = await filaDe(aparte.id); otra = false }
    // Se borró en otro teléfono y aquí se siguió cambiando: vuelve con otro id, y se acuerda de lo que sus hojas ya dejaron.
    const borrada = fila ? undefined : ((await db.doc.get(p.id))?.data as Despiece | undefined), previo = fila?.data ?? borrada
    if (!fila && !conPiezas(p)) return { id: p.id, ver: '', gone: [] }
    const title = aparte && (!p.name.trim() || nombreCopia(p.name) === (fila!.data as unknown as Despiece).name) ? (fila!.data as unknown as Despiece).name : tituloDe(p, o.timezone)
    const copia = aparte ? title : otra ? nombreCopia(title) : undefined, id = otra || borrada ? crypto.randomUUID() : (fila?.id ?? p.id)
    let suyo: Pick<Suelto, 'sobras' | 'usados' | 'yaRetazos'> = otra
      // Lo que la otra versión ya guardó de sus hojas es de ella.
      ? { sobras: Object.fromEntries(Object.entries(fila!.data.sobras ?? {}).flatMap(([k, s]) => (s.on || s.antes ? [[k, { antes: true as const }]] : []))) }
      : { sobras: previo?.sobras ?? p.sobras ?? {}, usados: previo?.usados ?? p.usados, yaRetazos: previo?.yaRetazos ?? p.yaRetazos }
    const ids: Record<string, string> = {}
    let aviso: SobraAviso | undefined
    // Ligado a una obra, sus sobrantes los lleva la obra.
    const obra = p.obra ?? previo?.obra
    if (!obra) {
      const usados = escogidos(p, suyo.usados)
      // Unas medidas fuera de rango no deben impedir guardar.
      const c = await cuadraLista(businessId, { ...suyo, id, title, usados, retazos: p.retazos }, o.hojas ?? []).catch((e: unknown) => { if (e instanceof RangeError || e instanceof TypeError) return undefined; throw e })
      usados.forEach((x, i) => { const y = c?.usados?.[i]; if (x.id && y?.id && x.id !== y.id) ids[x.id] = y.id })
      suyo = c ? { sobras: c.sobras, usados: c.usados, yaRetazos: c.yaRetazos } : { ...suyo, usados }
      aviso = c?.aviso
    }
    const { usados: _u, sobras: _s, auto: _a, vers: _v, copiaDe: _c, yaRetazos: _y, ...limpio } = p, de = (fila?.data as Despiece | undefined)?.copiaDe
    const data: Despiece = { ...limpio, id, name: copia ?? title, updatedAt: o.ver, vers: versDe(otra ? undefined : previo, o.ver), ...(de && !otra && { copiaDe: de }), sobras: suyo.sobras, ...(suyo.yaRetazos && { yaRetazos: suyo.yaRetazos }), ...(obra && { obra }), ...(suyo.usados?.length && { usados: suyo.usados }), ...(!copia && !p.name.trim() && { auto: title }), materials: p.materials.map((m) => (m.stock?.some((s) => s.de && ids[s.de]) ? { ...m, stock: m.stock.map((s) => (s.de && ids[s.de] ? { ...s, de: ids[s.de] } : s)) } : m)) }
    const gone = await saveDoc(businessId, 'cutProject', data)
    return { id, ver: o.ver, gone, ...(copia && { copia }), ...(aviso && { aviso }), ...(Object.keys(ids).length && { ids }) }
  })
  if (r.aviso && r.aviso.guardados + r.aviso.quitados + r.aviso.usados) avisaSobrantes(r.aviso)
  else delete r.aviso
  return r
}

/** Los retazos de la retacera que lleva el despiece: los que siguen en sus materiales y los que ya se cortaron. */
function escogidos(p: Despiece, habia: NonNullable<Suelto['usados']> = []): NonNullable<Suelto['usados']> {
  const hoy = p.materials.flatMap((m) => (m.stock ?? []).flatMap((s) => (s.de && s.q > 0 ? [{ id: s.de, l: s.l, a: s.a, kind: m.esp <= 6 ? 'fondo' as const : 'tablero' as const, color: m.name, mat: tablaSuelta(m.id), ...(m.veta && { veta: true as const }) }] : [])))
  return [...habia.filter((x) => x.taken), ...hoy.filter((x) => !habia.some((y) => y.taken && y.id === x.id))]
}

export async function renombraDespiece(id: string, name: string): Promise<void> {
  await db.transaction('rw', db.doc, async () => {
    const f = await filaDe(id), n = name.trim()
    if (!f || !n) return
    const { auto: _a, ...data } = f.data, now = new Date().toISOString()
    await db.doc.update(f.id, { data: { ...data, name: n, updatedAt: now, vers: versDe(f.data, now) }, updatedAt: now })
  })
}
/** Otro igual, sin nada cortado y sin obra. */
export async function duplicaDespiece(businessId: string, d: Despiece): Promise<string> {
  const { cortadas: _c, vuelta: _v, retazos: _r, usados: _u, obra: _o, auto: _a, vers: _s, copiaDe: _d, yaRetazos: _y, ...x } = structuredClone(d) as Despiece & { cortadas?: unknown; vuelta?: unknown }
  const id = crypto.randomUUID(), now = new Date().toISOString()
  await saveDoc(businessId, 'cutProject', { ...x, id, name: `${d.name || 'Despiece'} (copia)`, creado: now, updatedAt: now, vers: versDe(undefined, now), sobras: {}, ...(d.avance && { avance: { ...d.avance, cortadas: 0, parte: 0 } }) })
  return id
}
