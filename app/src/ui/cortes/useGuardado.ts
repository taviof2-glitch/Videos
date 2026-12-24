import { useCallback, useEffect, useRef, useState } from 'react'
import type { SobraAviso } from '../../data/avisoSobrantes'
import { claveNube } from '../../data/claves'
import { alAbrir, guardaDespiece, type Avance } from '../../data/despieces'
import { droppedNote } from '../../data/docs'
import type { Business } from '../../data/types'
import { huellaDe } from '../../data/versiones'
import { useDocsRaw } from '../useDocs'
import { conSobras, enLista, hojasDe, type Lista } from './materiales'

const DRAFT = (b: Business) => `houselite-cortes-${b.id}`
/** El borrador de este teléfono: el despiece como estaba, la versión de la que salió si faltaba guardar algo (`sucio` siempre va dicho: los de la versión anterior no lo traen) y las versiones que se estaban guardando (`mias`). */
type Borrador = Lista & { base?: string; sucio?: boolean; mias?: string[] }
export function leeBorrador(b: Business): { p: Lista; base?: string; sucio?: boolean; mias?: string[] } | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT(b)) ?? 'null') as Borrador | null
    if (!d?.materials?.length) return undefined
    const { base, sucio, mias, ...p } = d
    return { p: conSobras({ ...p, id: claveNube(p.id), pieces: p.pieces.filter((x) => enLista(x) || x.name) }), base, sucio, mias }
  } catch { return undefined }
}
const conPiezas = (x: Lista) => x.pieces.some(enLista)
const aparteNota = (name: string) => `Este despiece también se cambió en otro teléfono. Lo tuyo quedó aparte: «${name}».`
const GUARDA_MS = 1200

/**
 * El despiece de la pantalla se guarda solo en «Mis despieces» un momento después de cada cambio, y al salir. Si otro teléfono
 * lo cambió mientras aquí no se tocaba, se pone el de allá; si los dos lo cambiaron, el de aquí queda aparte.
 */
export function useGuardado(business: Business, inicio: ReturnType<typeof leeBorrador>, p: Lista, setPRaw: (f: (x: Lista) => Lista) => void, say: (t: string) => void, avance: (x: Lista) => Avance) {
  const saved = useDocsRaw<Lista>(business.id, 'cutProject')
  const [error, setError] = useState(false)
  const m = useRef({
    p, inicio, saved, avance, say,
    /** De cada despiece, la versión de la que salió lo de la pantalla. */ bases: new Map<string, string>(inicio?.base ? [[inicio.p.id, inicio.base]] : []),
    /** Las versiones que hizo o ya vio este teléfono. */ vistas: new Set<string>([...(inicio?.base ? [inicio.base] : []), ...(inicio?.mias ?? [])]),
    /** Las versiones que se mandaron guardar y no se sabe si quedaron, y de qué despiece. `va`: en camino; las demás son de antes de que se cerrara la página. */ mias: new Map<string, { id: string; va: boolean }>((inicio?.mias ?? []).map((v) => [v, { id: inicio!.p.id, va: false }])),
    /** El que se guardó aparte o volvió de la papelera tiene otro id. */ ids: new Map<string, string>(),
    /** Los que se cambiaron desde que se abrió la pantalla. */ tocados: new Set<string>(),
    sucio: !!inicio?.sucio, cola: Promise.resolve() as Promise<unknown>, van: 0,
  })
  useEffect(() => { Object.assign(m.current, { p, saved, avance, say }) })
  const real = useCallback((id: string) => { let x = id; for (let n = 0; m.current.ids.has(x) && n < 50; n++) x = m.current.ids.get(x)!; return x }, [])

  /** Las versiones de ese despiece que no se sabe si quedaron guardadas. */
  const dudas = useCallback((id: string) => [...m.current.mias].filter(([, x]) => real(x.id) === real(id)), [real])
  /** Lo que está en pantalla cambió y falta guardarlo. */
  const toca = useCallback((id: string) => { m.current.sucio = true; m.current.tocados.add(id) }, [])
  const guarda = useCallback((x: Lista): Promise<SobraAviso | undefined> => {
    const y = m.current
    // Uno que se quedó sin piezas se guarda así, si ya estaba guardado.
    if (!conPiezas(x) && !y.van && !y.bases.has(real(x.id))) return Promise.resolve(undefined)
    if (x.id === y.p.id) y.sucio = false
    let t = Date.now()
    while (y.vistas.has(new Date(t).toISOString())) t++
    const ver = new Date(t).toISOString(), cuanto = y.avance(x)
    y.vistas.add(ver); y.van++; y.mias.set(ver, { id: x.id, va: true })
    const sale = y.cola.then(async () => {
      const id = real(x.id)
      try {
        const r = await guardaDespiece(business.id, { ...x, id, avance: cuanto }, { base: y.bases.get(id), mias: dudas(id).map(([v]) => v), ver, hojas: hojasDe(x), timezone: business.timezone })
        if (r.ver) { y.bases.set(r.id, r.ver); y.vistas.add(r.ver) }
        for (const [v] of dudas(id)) if (v <= ver) y.mias.delete(v)
        if (r.id !== id) y.ids.set(id, r.id)
        if (r.id !== x.id || r.ids) setPRaw((z) => (real(z.id) !== r.id ? z : { ...z, id: r.id, ...(r.copia && { name: r.copia }), ...(r.ids && { materials: z.materials.map((k) => ({ ...k, ...(k.stock && { stock: k.stock.map((s) => (s.de && r.ids![s.de] ? { ...s, de: r.ids![s.de] } : s)) }) })) }) }))
        if (r.copia) y.say(aparteNota(r.copia))
        else if (r.gone.length) y.say(droppedNote(r.gone).trim())
        setError(false)
        return r.aviso
      } catch { y.mias.delete(ver); if (real(y.p.id) === id) y.sucio = true; setError(true); return undefined } finally { y.van-- }
    })
    y.cola = sale
    return sale
  }, [business.id, business.timezone, real, dudas, setPRaw])

  // El borrador se escribe enseguida; el guardado de a de veras espera a que se descanse. Mientras va en camino sigue «sucio»: si la página se cierra, se corta a medias.
  const cierra = useRef(() => { const y = m.current, van = dudas(y.p.id); try { localStorage.setItem(DRAFT(business), JSON.stringify({ ...y.p, base: y.bases.get(real(y.p.id)), sucio: y.sucio || van.some(([, x]) => x.va), ...(van.length && { mias: van.map(([v]) => v) }) })) } catch { /* sin espacio */ } })
  // Primero se manda guardar: así el borrador ya dice con qué versión.
  const yaGuarda = useCallback(() => { const g = m.current.sucio ? guarda(m.current.p) : undefined; cierra.current(); void g?.then(() => cierra.current()) }, [guarda])
  useEffect(() => {
    const a = setTimeout(() => cierra.current(), 400), b = m.current.sucio ? setTimeout(yaGuarda, GUARDA_MS) : undefined
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [p, yaGuarda])
  useEffect(() => {
    const oculta = () => { if (document.visibilityState === 'hidden') yaGuarda() }
    window.addEventListener('pagehide', yaGuarda); document.addEventListener('visibilitychange', oculta)
    return () => { window.removeEventListener('pagehide', yaGuarda); document.removeEventListener('visibilitychange', oculta); yaGuarda() }
  }, [yaGuarda])

  // El borrador de antes de que se guardara solo: si no está guardado, o cambió desde que se guardó, no se pierde.
  const viejo = useRef(!!inicio && !inicio.base && inicio.sucio === undefined && conPiezas(inicio.p))
  useEffect(() => {
    const y = m.current
    if (!saved) return
    if (viejo.current) {
      viejo.current = false
      const s = saved.find((x) => x.id === y.inicio!.p.id)
      if (s && huellaDe(s) === huellaDe(y.inicio!.p)) { y.bases.set(s.id, s.updatedAt); y.vistas.add(s.updatedAt) }
      else if (y.p.id === y.inicio!.p.id) { y.bases.set(y.p.id, 'antes'); y.tocados.add(y.p.id); void guarda(y.p) }
      return
    }
    if (y.sucio || y.van) return
    const s = saved.find((x) => x.id === real(y.p.id))
    if (!s || !y.bases.has(s.id) || y.vistas.has(s.updatedAt)) return
    // Los dos lo cambiaron y al sincronizar lo de aquí quedó aparte: la pantalla sigue en lo suyo.
    const mia = saved.find((x) => x.copiaDe === s.id && x.updatedAt === y.bases.get(s.id))
    if (mia) {
      y.ids.set(s.id, mia.id); y.bases.set(mia.id, mia.updatedAt)
      setPRaw((z) => (real(z.id) === mia.id ? { ...z, id: mia.id, name: mia.name } : z))
      return y.say(aparteNota(mia.name))
    }
    y.bases.set(s.id, s.updatedAt); y.vistas.add(s.updatedAt)
    setPRaw(() => conSobras(alAbrir(s)))
  }, [saved, guarda, real, setPRaw])

  /** Antes de pasar a otro: lo que falte por guardar de la pantalla se guarda. Si ya se había guardado y no cambió, no se toca: quizá otro teléfono lo cambió o lo borró. Lo que solo se vino a ver desde una cotización u obra no llena la lista. */
  const suelta = useCallback(() => {
    const y = m.current
    if (viejo.current) { viejo.current = false; y.bases.set(y.p.id, 'antes'); void guarda(y.p) }
    else if (y.sucio || (!y.bases.has(real(y.p.id)) && !y.p.vuelta && !y.p.obra)) void guarda(y.p)
    y.sucio = false
    return y.cola
  }, [guarda, real])
  /** Se abrió uno guardado: desde esa versión se cuentan los cambios. */
  const abierto = useCallback((d: Lista) => { m.current.ids.delete(d.id); m.current.bases.set(d.id, d.updatedAt); m.current.vistas.add(d.updatedAt) }, [])
  const tocado = useCallback((id: string) => m.current.tocados.has(id), [])
  /** Se borró: ya no se guarda lo que quedara pendiente de él. */
  const olvida = useCallback((id: string) => { if (real(m.current.p.id) === id) m.current.sucio = false }, [real])
  return { saved, error, toca, tocado, guarda, suelta, abierto, real, olvida }
}
