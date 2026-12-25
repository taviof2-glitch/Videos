import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import type { BaseState } from '../../data/bases'
import { deliveryWindow } from '../../data/capacity'
import { getContact, listContacts } from '../../data/contacts'
import { dayKey } from '../../data/dates'
import type { FichaCambio } from '../../data/ficha'
import { listJobs } from '../../data/jobs'
import { restyle, type Style } from '../../data/library'
import { formatMoney } from '../../data/money'
import { listProducts } from '../../data/products'
import { clearQuoteInbox, peekQuoteInbox, type QuoteInbox } from '../../data/quoteInbox'
import { calcQuote, costsFor, guardarAcomodo, linesWithKm, localToUpload, mergeLocalExtras, noCaben, pricesTouched, quoteMessage, quoterSettings, saveQuoterExtras, saveQuoterQuote, sinNombrePropio, type QLine, type QuoterExtras, type QuoterForm } from '../../data/quoter'
import { stableKey } from '../../data/stableKey'
import { getQuote, getQuoteItems, listQuotes } from '../../data/quotes'
import { calcService, serviceDefaults, serviceOf, type ServState } from '../../data/services'
import type { Business, Product } from '../../data/types'
import { haptic } from '../celebrate'
import { avisoPrecio, vuelveDe3D } from '../muebles3D'
import { takeCutReturn, volverACotizar } from '../ToCuts'
import { conEstilo, conMedida, conSuCalculo, noCabe, otroCalculo, puestasPorApp, usadosEn } from './catalogo'
import { conCuerpos, cuadrado, enDosCuerpos, precioEnDos } from './cuerpos'
import {
  acomodoDe, aMedias, apartadasDe, apartadoInicial, borradorDe, borradorInicial, calcular, clearLocalPrices, conApartadas, conCorregidas, conElegido, conExtras, conLineaEnPantalla, conMueble, conServicio, conSinPasar, contestar, copiaDe, DE_UN_TOQUE, deVuelta, draftDeForm, draftDeGuardada, descDe, quitarDe, draftDePlantilla, entrar, enPantalla, extrasDe, hojasDe, huellaDe, IVA_RATE, juntarConAnterior, kmObra, leerBorrador, lineasDe, llevarA3D, localPrices, mejorAcomodo, movidoDe, mudarPantalla, num, pasoAtras, planDe, planEnOtroOrden, ponerPlantilla, propioDe, saveApartado, saveQuoterDraft, soloApartadas, tocada, todoDe, tiraDeNueva,
  type Cambio, type Estado, type Hoy, type QuoterDraft, type Tira, type Trabajo, enProporcion, id3D,
} from '../quoterDraft'

export type Tab = 'cotizar' | 'costos' | 'aprendido' | 'guardadas'
/** La vista que se recuerda. Las que ya no existen (Bases, Biblioteca, Servicios y Despiece) abren Cotizar: todo está ahí. */
export const tabDe = (t: unknown): Tab => (t === 'guardadas' ? t : 'cotizar')
type Msg = { ok: boolean; text: string; /** Dice que quedó guardada: se quita al cambiar algo. */ guardada?: true }

/** Todo lo que sabe hacer el Cotizador. Las pantallas solo pintan lo que sale de aquí. */
export function useCotizador(business: Business) {
  const k = useMemo(() => quoterSettings(business), [business])
  const { cfg, types, mats, over, serv: servConf } = k
  const money = (c: number) => formatMoney(c, business.currency)
  const [params, setParams] = useSearchParams()
  // Lo que llevabas la última vez (se guarda solo en este teléfono): así no se borra al cambiar de pestaña o cerrar la app.
  const [llega] = useState(() => !!peekQuoteInbox(business.id)), [abre] = useState(() => !!params.get('q'))
  const [d0] = useState(() => borradorInicial(business.id, llega, abre))
  // Precios de picnic, tapizados, tarima y anuncios: viven en el negocio, así los dos teléfonos cotizan igual y entran al
  // respaldo. Lo que antes quedó guardado solo en este teléfono se sube una vez, precio por precio, y hasta entonces se borra de aquí.
  const [px0] = useState<QuoterExtras>(() => {
    const has = business.quoter?.extras, up = localToUpload(has, localPrices() ?? {})
    return { picnic: { ...has?.picnic, ...up.picnic }, tapiz: { ...has?.tapiz, ...up.tapiz }, tarima: { ...has?.tarima, ...up.tarima }, anuncio: { ...has?.anuncio, ...up.anuncio } }
  })
  useEffect(() => {
    const local = localPrices()
    if (local) void mergeLocalExtras(business.id, local).then(clearLocalPrices, () => undefined)
  }, [business.id])
  const [e, setE] = useState<Estado>(() => leerBorrador(d0, k, px0))
  const set = (p: Partial<Estado>) => setE((x) => ({ ...x, ...p }))
  const [tab, setTab] = useState<Tab>(() => (params.get('costos') ? 'costos' : tabDe(d0.tab)))
  const [msg, setMsg] = useState<Msg>(), [busy, setBusy] = useState(false), [sucio, setSucio] = useState(false)
  // Cambia cuando algo de fuera llena la pantalla, para que los paneles tomen las medidas nuevas.
  const [vuelta, setVuelta] = useState(0), [quitado, setQuitado] = useState<{ lines: QLine[]; vuelve: Partial<Estado>; n?: string; /** Con qué en pantalla se quitó: si ya es otro mueble, no se ofrece «Deshacer». */ pantalla?: string }>()
  // Las medidas que ya puso o revisó el dueño: las demás son las normales y se avisan antes de cortar.
  const [vistos, setVistos] = useState<string[]>(() => (Array.isArray(d0.vistos) ? (d0.vistos as string[]) : d0.quoteId ? ['*'] : []))
  /** Ya se escogió qué cotizar, aunque sea el clóset normal con todo como viene. */
  const [elegido, setElegido] = useState(() => d0.elegido === true)
  const guardando = useRef(false), savedSig = useRef<string>(undefined), seenTick = useRef(0), clean = useRef(false), suyo = useRef<Record<string, object>>({})
  // Sube cada vez que se guarda o se abre una cotización: en ese momento lo que hay en pantalla es «lo guardado».
  const [cleanTick, setCleanTick] = useState(0)
  /** Sube con «Agregar otro»: el buscador se abre solo. */
  const [pide, setPide] = useState(0)

  const customers = useLiveQuery(() => listContacts(business.id, 'customer'), [business.id]) ?? []
  const products = useLiveQuery(() => listProducts(business.id), [business.id]) ?? []
  const allQuotes = useLiveQuery(() => listQuotes(business.id), [business.id])
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const [today] = useState(() => dayKey(Date.now(), business.timezone))

  // Lo que se arma sigue al día con «Mis costos»: el material del mueble es el de hoy y los extras no se mueven.
  const propioHoy = useMemo(() => (e.f.type === 'otro' && e.baseSnap ? propioDe({ type: 'otro', base: e.baseSnap, xmat: 0, xhrs: 0 }, cfg) : undefined), [e.f.type, e.baseSnap, cfg])
  if (!e.quoteId && propioHoy && e.propio && (Math.abs(propioHoy.mat - e.propio.mat) > 0.001 || Math.abs(propioHoy.hrs - e.propio.hrs) > 0.001)) set({ propio: propioHoy, f: { ...e.f, ...conExtras(propioHoy, extrasDe(e.f, e.propio)) } })
  // El cliente, la entrega y el acomodo en hojas no mueven el precio: no se vuelve a calcular por ellos.
  const c0 = useMemo(() => calcular(e, k), [k, e.f, e.paredes, e.simple, e.desk, e.door, e.byMed, e.med, e.cutPrefs, e.mat, e.sumMore, e.lines, e.soloKey, e.soloMoved, e.held, e.iva, e.quoteId, e.board, e.tablas, e.recep, e.picnic, e.nido, e.tapiz, e.tarima, e.anuncio, e.baseSnap, e.servSnap, e.partsSnap, e.mine, e.sinFondo, e.tv, e.propio, e.partido]) // eslint-disable-line react-hooks/exhaustive-deps
  const c = useMemo(() => (c0.pristine && elegido ? { ...c0, pristine: false } : c0), [c0, elegido])
  const { form, solo, pristine, project } = c, { f, lines } = e
  if (e.held?.key === '*') set({ held: { ...e.held, key: c.heldKey } })
  if (e.soloKey === '*') set({ soloKey: c.soloNow, soloMoved: undefined })
  // Los dos cuerpos de un mueble partido siempre suman lo del mueble entero; si uno se quedó solo, se cobra normal y se avisa.
  const juego = useMemo(() => conCuerpos(e, c, k, business), [e.lines, c, k, business]) // eslint-disable-line react-hooks/exhaustive-deps
  if (juego) { set(juego.pon); if (juego.aviso) setMsg({ ok: true, text: juego.aviso }) }

  // Entrega según la carga del taller: las horas de esta cotización van después de lo que ya hay en Obras.
  const win = useMemo(() => (jobs && allQuotes ? deliveryWindow(business, jobs, today, c.hours, allQuotes, e.quoteId) : undefined), [business, jobs, allQuotes, e.quoteId, today, c.hours])
  useEffect(() => { if (win) setE((x) => (x.autoDel && x.delivery !== win.text ? { ...x, delivery: win.text } : x)) }, [e.autoDel, win, e.delivery])
  const extras = { customer: e.customer, description: e.desc, delivery: e.delivery, iva: e.iva, ivaRate: IVA_RATE, project, lines, soloLineas: solo }
  const text = quoteMessage(business, costsFor(cfg, over, form.type), types, form, c.r, extras)

  // Las hojas de toda la cotización. Se enseña el acomodo al instante y uno mejor se busca en segundo plano.
  const acomodo = useMemo(() => acomodoDe(business, { lines: e.lines, cutPrefs: e.cutPrefs, juntas: !!e.quoteId && e.juntas }, form, solo, c.type.n), [business, form, solo, e.lines, e.cutPrefs, e.juntas, e.quoteId, c.type.n])
  const hojas = useMemo(() => hojasDe(acomodo, e.plan), [acomodo, e.plan])
  const [buscando, setBuscando] = useState(false), [otraVez, setOtraVez] = useState(0), planRef = useRef(e.plan)
  useEffect(() => { planRef.current = e.plan }, [e.plan])
  useEffect(() => {
    if (hojasDe(acomodo, planRef.current).listo) return
    const ctl = new AbortController()
    const t = setTimeout(() => {
      setBuscando(true)
      void mejorAcomodo(acomodo, planRef.current, ctl.signal).then((plan) => {
        if (plan) setE((x) => ({ ...x, plan }))
      }, () => undefined).finally(() => { if (!ctl.signal.aborted) setBuscando(false) })
    }, 700)
    return () => { clearTimeout(t); ctl.abort(); setBuscando(false) }
  }, [acomodo, otraVez])

  /** Lo que se movió en las hojas. En una guardada cuenta como cambio: sin esto, al salir se perdía sin avisar. */
  function ponerPlan(plan: NonNullable<Estado['plan']>) {
    const lo = (p?: Estado['plan']) => stableKey({ ...p, at: undefined })
    if (lo(plan) !== lo(e.plan)) savedSig.current = undefined
    set({ plan })
  }

  // Solo se guarda el precio que se tocó: abrir una cotización vieja y moverle una medida no regresa los precios de entonces.
  // Se espera a que termine de escribir: a medio número («4» de «45») no es un precio.
  const typing = useRef<Partial<Record<keyof QuoterExtras, { prev: object; timer: ReturnType<typeof setTimeout> }>>>({})
  /** Cambia las medidas o los precios de picnic, tapizado, tarima o anuncio. */
  function conPrecios<K extends keyof QuoterExtras & keyof Estado>(que: K, next: Estado[K]) {
    const prev = e[que] as object, n = next as object
    set({ [que]: next, soloMoved: movidoDe(e, que, prev, n) } as Partial<Estado>)
    const was = typing.current[que]
    clearTimeout(was?.timer)
    const from = was?.prev ?? prev
    typing.current[que] = { prev: from, timer: setTimeout(() => { delete typing.current[que]; void saveQuoterExtras(business.id, pricesTouched(que, from, n)) }, 900) }
  }

  // Lo que llegó del asistente, la foto o la Biblioteca: qué se entendió y lo que había antes, por si se quiere regresar.
  const [ap0] = useState(() => apartadoInicial(business.id, llega, abre, d0))
  const [tira, setTira] = useState<Tira | undefined>(ap0?.tira)
  const tiraSig = useRef(ap0?.sig)
  const [movida, setMovida] = useState(false), [buzon, setBuzon] = useState<string>()
  // Guarda el borrador cada vez que cambia algo.
  useEffect(() => {
    const sig = huellaDe(e)
    if (cleanTick !== seenTick.current) { seenTick.current = cleanTick; savedSig.current = sig }
    clean.current = !!e.quoteId && sig === savedSig.current
    setSucio(!clean.current && !(pristine && !lines.length))
    // `form`: el trabajo tal como se cotiza, para que el asistente sepa qué hay en pantalla. Recién abierto no hay nada.
    const guardado = saveQuoterDraft(business.id, { ...borradorDe(e), vistos, elegido, tab: tab === 'costos' ? 'cotizar' : tab, clean: clean.current, form: pristine && !lines.length ? undefined : form })
    // El buzón se vacía hasta que lo que traía ya quedó en el borrador: recargar no lo pierde ni lo repite.
    if (buzon && guardado) { clearQuoteInbox(business.id, buzon); setBuzon(undefined) }
    if (tira && tiraSig.current === undefined) { tiraSig.current = sig; saveApartado(business.id, { tira, sig }) }
    setMovida(!!tira && sig !== tiraSig.current)
  }, [business.id, tab, e, vistos, elegido, form, lines.length, cleanTick, buzon, tira, pristine])

  // El cotizador se queda abierto aunque estés en otra pestaña: solo lee la dirección cuando de verdad estás aquí.
  const donde = useLocation(), here = donde.pathname === '/cotizador', lugar = donde.key
  const openId = here ? params.get('q') : null, wantCosts = here && !!params.get('costos')
  const wasHere = useRef(here), lastOpen = useRef<string | null>(null), cargado = useRef<string>(undefined)
  // Un solo camino de entrada, en este orden: 1) lo que llegó al buzón, 2) una guardada (?q=id), 3) limpiar la guardada que no se tocó.
  useEffect(() => {
    const volvio = here && !wasHere.current
    wasHere.current = here
    if (!here) { lastOpen.current = null; return }
    const x = peekQuoteInbox(business.id)
    if (x) {
      if (cargado.current === x.id) return
      cargado.current = x.id
      if (x.items.some((i) => i.kind === 'product')) void listProducts(business.id).then((ps) => cargar(x, ps))
      else cargar(x)
      return
    }
    if (openId) {
      if (lastOpen.current !== openId) { lastOpen.current = openId; void abrir(openId) }
      return
    }
    lastOpen.current = null
    if (!volvio) return
    // Al regresar: si lo último fue una cotización guardada que no tocaste, empieza una nueva.
    if (clean.current) nueva()
    // Lo que se está armando toma los precios de hoy (pudieron cambiar en el otro teléfono); lo guardado se respeta.
    else if (!e.quoteId && business.quoter?.extras) {
      const px = business.quoter.extras
      setE((s) => ({ ...s, picnic: { ...s.picnic, ...px.picnic }, tapiz: { ...s.tapiz, ...px.tapiz }, tarima: { ...s.tarima, ...px.tarima }, anuncio: { ...s.anuncio, ...px.anuncio } }))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, openId, lugar])
  // Si el borrador apuntaba a una cotización que ya se borró, se vuelve una nueva (no se pierde lo escrito).
  useEffect(() => {
    if (!e.quoteId) return
    let alive = true
    void getQuote(e.quoteId).then((q) => { if (alive && !q) set({ quoteId: undefined }) })
    return () => { alive = false }
  }, [e.quoteId])

  /** Pone un borrador completo en pantalla; lo que no trae queda como recién abierto. Lo que se quedó sin pasar se sigue ofreciendo. */
  function ponerBorrador(d: QuoterDraft) {
    setE((x) => { const y = leerBorrador(d, k, business.quoter?.extras ?? px0, x.serv); return { ...y, sinPasar: y.sinPasar ?? x.sinPasar } })
    setVistos(Array.isArray(d.vistos) ? (d.vistos as string[]) : d.quoteId ? ['*'] : [])
    setElegido(typeof d.elegido === 'boolean' ? d.elegido : Object.keys(d).length > 0)
    setVuelta((n) => n + 1)
    setMsg(undefined)
  }
  /** Pone en pantalla una cotización guardada. */
  async function abrir(id: string) {
    // Lo que estaba a medias se aparta, junto con lo que ya estuviera apartado.
    const ahora = antesDe(), q = await getQuote(id)
    if (!q?.quoter) return
    const g = draftDeGuardada(business, q, await getQuoteItems(q.id), await getContact(q.contactId))
    if (!g) return
    dejar([...(aMedias(ahora) ? [ahora] : []), ...apartadasDe(tira)])
    // Si viene de la Lista de cortes, con el acomodo que se dejó allá.
    const plan = takeCutReturn(volverACotizar(id))
    ponerBorrador({ ...g.draft, ...(plan && { plan }) })
    setCleanTick((n) => n + 1)
    if (g.descuentoCents > 0) setMsg({ ok: true, text: `Trae ${money(g.descuentoCents)} de descuento, ya restado del precio. Si cambias el mueble, sale con su precio completo.` })
    setTab('cotizar')
  }

  /** Los productos que suma el precio de ahora, con el que está en pantalla al final. */
  const todoAhora = (): QLine[] => todoDe(e, c, k)
  /** Lo de ahora, para poder regresar a ello tal cual. */
  const antesDe = (): QuoterDraft => ({ ...borradorDe(e), vistos, elegido, tab: tab === 'costos' ? 'cotizar' : tab, clean: clean.current, vacio: pristine && !lines.length && ![e.customer, e.phone, e.desc].some((t) => t.trim()), intacta: !!tira && !movida && !tocada(tira) && tira.modo !== 'agregado' && DE_UN_TOQUE.includes(tira.origen), resumen: `${solo ? lines.map((l) => l.name).join(', ') : [...lines.map((l) => l.name), c.shownName].join(', ')} · ${money(c.total)}` })
  /** `ya`: la pantalla ya se había movido, así que no se vuelve a ofrecer «Deshacer» de lo de antes. */
  const ponerTira = (t: Tira | undefined, ya = false) => { tiraSig.current = t && ya ? '-' : undefined; setMovida(!!t && ya); setTira(t); if (!t) saveApartado(business.id, undefined); else if (ya) saveApartado(business.id, { tira: t, sig: '-' }) }
  /** El mueble de pantalla se fue a la lista o se cambió por otro: la tira lo sigue, sin tocar lo demás. */
  const mudar = (id?: string) => { if (!tira?.lugares.includes('*')) return; const t = mudarPantalla(tira, id); setTira(t); saveApartado(business.id, { tira: t, sig: tiraSig.current }) }
  /** Ya se pasó a otra cosa: solo se queda la forma de recuperar las cotizaciones a medias. */
  function dejar(list: QuoterDraft[]) {
    const t = soloApartadas(list, tira?.origen)
    if (!t) { ponerTira(undefined); return }
    tiraSig.current = '-'; setMovida(true); setTira(t); saveApartado(business.id, { tira: t, sig: '-' })
  }
  const soltarTira = () => dejar(apartadasDe(tira))

  /** Única entrada de un mueble ya armado (asistente, foto, Biblioteca): se pone sin encimarle nada a lo que había. */
  function cargar(x0: QuoteInbox, ps: Product[] = products): void {
    // Uno del catálogo regresa hecho piezas libres: sigue siendo el mismo mueble, con lo que cambió al pasarlo.
    const de3D = e.en3D && !solo ? vuelveDe3D(x0, form, cfg) : undefined, suyo3D = de3D?.form ?? form, x1 = deVuelta(x0, e, suyo3D)
    const i1 = x1.items[0], precio = de3D && x1 !== x0 && i1?.kind === 'form' ? avisoPrecio(c.r0.priceCents, calcQuote(k.cfg, k.types, i1.form, k.mats, k.over).priceCents, money) : []
    const x = de3D && x1 !== x0 && de3D.avisos.length + precio.length ? { ...x1, avisos: [...precio, ...de3D.avisos] } : x1
    const hoy: Hoy = { draft: antesDe(), form: suyo3D, todo: todoAhora(), vacio: pristine && !lines.length, solo, recienPuesto: tira?.origen === 'biblioteca' && !movida }
    const { draft, tira: t } = entrar(x, hoy, business, ps)
    if (!draft.phone && draft.customer) { const p = customers.find((y) => y.name.localeCompare(String(draft.customer).trim(), 'es', { sensitivity: 'base' }) === 0); if (p?.phone) draft.phone = p.phone }
    const uno = x.items.find((i) => i.kind === 'form')
    ponerBorrador({ ...draft, elegido: true, en3D: undefined, vistos: x.accion === 'cambiar' ? ['*'] : Object.entries(uno?.origen ?? {}).filter(([, o]) => o === 'dicho' || o === 'visto').map(([k]) => k) })
    // Con una guardada sin cambios en pantalla, lo que se quitó es solo para «Deshacer»: ya está en Cotizaciones. Las que siguen a medias se quedan apartadas.
    ponerTira(conApartadas(t, tira))
    setBuzon(x.id)
    setTab('cotizar')
    if (params.get('q')) setParams({}, { replace: true })
    window.scrollTo({ top: 0 })
  }
  /** Abre el mueble de pantalla en el diseñador 3D. Aquí nada cambia hasta que regrese con «Pasar al Cotizador». */
  function abrirEn3D(st: BaseState): boolean {
    const id = id3D(e) ?? crypto.randomUUID()
    if (!llevarA3D(business.id, st, id, () => window.confirm('En el diseñador 3D tienes otro mueble sin guardar. ¿Lo cambias por este?'))) return false
    set({ en3D: id })
    return true
  }
  /** Lo que llega desde esta misma pantalla (foto o Biblioteca). */
  const cargarAqui = (x: Omit<QuoteInbox, 'v' | 'id' | 'at'>) => cargar({ ...x, v: 1, id: crypto.randomUUID(), at: new Date().toISOString() })
  /** Regresa un paso: la última respuesta, o todo como estaba antes de lo que llegó. Lo que esté a medias se aparta, no se borra. */
  function deshacer() {
    if (!tira) return
    const p = pasoAtras(tira), a = p.draft, ahora = antesDe()
    ponerBorrador(a)
    if (a.clean) setCleanTick((n) => n + 1)
    setTab('cotizar')
    if (movida && aMedias(ahora)) dejar([ahora, ...apartadasDe(p.tira)])
    else ponerTira(p.tira, p.movida)
  }
  /** Trae la apartada y aparta la de ahora: ninguna se pierde. */
  function recuperar(i: number) {
    const list = apartadasDe(tira), a = list[i], ahora = antesDe()
    if (!a) return
    ponerBorrador(a)
    // La dirección ya no es la de la guardada que se quitó.
    if (params.get('q')) setParams({}, { replace: true })
    const t = soloApartadas([...(aMedias(ahora) ? [ahora] : []), ...list.filter((_, j) => j !== i)], tira?.origen)
    ponerTira(t && { ...t, nota: 'Esta es la que tenías antes.' })
  }
  /** Borra una apartada, si de verdad ya no la quiere. */
  function borrarApartada(i: number) {
    const list = apartadasDe(tira), quien = String(list[i]?.customer ?? '').trim()
    if (window.confirm(`¿Borrar la cotización${quien ? ` de ${quien}` : ''} que estaba a medias? No se guardó en Cotizaciones.`)) dejar(list.filter((_, j) => j !== i))
  }
  function agregarALaAnterior() {
    if (!tira) return
    const ahora = antesDe(), todo = todoAhora()
    const notas = [...((tira.antes.notas as string[] | undefined) ?? []), ...(e.notas ?? [])]
    ponerBorrador({ ...juntarConAnterior(tira.antes, todo, business), elegido: true, ...(notas.length && { notas }) })
    ponerTira({ ...mudarPantalla(tira, solo ? '' : todo[lines.length]?.id), modo: 'agregado', nota: undefined, antes: ahora, previa: { draft: ahora, tira, movida } })
  }
  /** Un botón de las preguntas: cambia el mueble al que se refiere (el de pantalla o uno de la lista). */
  function responder(i: number, cambios: FichaCambio[]) {
    const x = tira && contestar(tira, i, cambios, antesDe(), solo ? undefined : form, movida, business)
    if (!x) return
    if (x.form) ponerBorrador({ ...borradorDe(e), elegido: true, ...draftDeForm(x.form), tv: e.tv, propio: e.propio && propioDe(x.form, cfg, servConf), mine: undefined, desc: x.form.base ? descDe(e.baseSnap, x.form.base, e.desc) : e.desc })
    else set({ lines: x.lines! })
    ponerTira(x.tira)
  }
  /** Todo como recién abierto. */
  function nueva() {
    const ahora = antesDe(), t = tiraDeNueva(ahora, tira)
    if (t?.antes === ahora) ponerTira(t); else soltarTira()
    ponerBorrador({}); setTab('cotizar')
    if (openId) setParams({}, { replace: true })
  }

  /** Cambia la distancia. Si la cotización lleva solo productos ya agregados, se mueve su flete (sin agregar otro mueble). Un 0 escrito a mano se respeta en el siguiente mueble. */
  const ponerKm = (km: string) => set({ kmAntes: km.trim() && num(km) === 0 ? '0' : undefined, f: { ...f, km }, ...(solo && num(km) > 0 && { lines: linesWithKm(cfg, types, lines, num(km), mats, over) }) })

  /** Pasa a la lista lo que está en pantalla, con los demás muebles de su proyecto, y deja de cobrarlo aparte. */
  function agregarOtro() {
    const todo = enPantalla(c, k), more = todo.slice(1)
    // El cuerpo de un mueble partido ya va en la lista: lo que se queda en pantalla deja de serlo.
    set({ lines: [...lines, ...todo], partido: undefined, soloKey: calcular({ ...e, partido: undefined }, k).soloNow, soloMoved: undefined, ...(more.length && e.cutPrefs && { cutPrefs: { ...e.cutPrefs, more: [] } }) })
    mudar(todo[0].id)
    setMsg({ ok: true, text: more.length ? `${c.shownName} y ${more.length === 1 ? 'el otro mueble' : `los otros ${more.length} muebles`} del proyecto quedaron en la cotización (${money(c.r.priceCents + more.reduce((a, l) => a + l.priceCents, 0))}). Ahora elige arriba el siguiente producto.` : `${c.shownName} quedó en la cotización (${money(c.r.priceCents)}). Ahora elige arriba el siguiente producto.` })
    window.scrollTo({ top: 0, behavior: 'smooth' })
    setPide((n) => n + 1)
  }
  /** Suma productos a la lista sin tocar el que se arma. `vaSolo`: si lo de pantalla está como recién abierto, no se cobra. */
  const sumar = (more: QLine[], que: string, vaSolo = true) => { set({ lines: [...lines, ...more], ...((solo || (vaSolo && !lines.length && pristine)) && { soloKey: c.soloNow, soloMoved: undefined }) }); setMsg({ ok: true, text: `Agregaste ${que} a la cotización.` }) }
  /** Lo que se calculó aparte: el cambio y, si lo hay, su aviso. */
  const aplicar = (x: Cambio, mueve = false) => { if (mueve) mudar(); set(x.pon); if (x.msg) setMsg({ ok: true, text: x.msg }) }
  const cual = (id: string) => lines.findIndex((x, i) => (x.id ?? String(i)) === id)
  const sumarTrabajos = (forms: Trabajo[], que: string) => sumar(lineasDe(e, c, k, forms), que)
  /** Quita un producto; con «Deshacer» vuelve tal como estaba, flete incluido. */
  const quitarLinea = (id: string) => {
    const i = cual(id)
    if (!lines[i]) return
    const x = quitarDe(e, c, k, i), { pon, aviso } = cuadrado(e, x.pon, k, business)
    setQuitado({ lines: pon.lines!, vuelve: { soloKey: e.soloKey, soloMoved: e.soloMoved, kmAntes: e.kmAntes, ...comoEstaba(pon) }, n: lines[i].name })
    aplicar({ pon, msg: [x.msg, aviso].filter(Boolean).join(' ') })
  }
  /** Lo que un cambio va a mover, tal como está ahora. */
  const comoEstaba = (pon: Partial<Estado>): Partial<Estado> => Object.fromEntries(Object.keys(pon).map((x) => [x, e[x as keyof Estado]]))
  /** Quita el de pantalla: la cotización lleva solo lo de la lista. Si era un cuerpo de un mueble partido, su flete pasa al otro. */
  function soloLoAgregado() {
    const flete = form.partido?.par && form.km > 0 && !lines.some((l) => l.form.km > 0), sin = { ...e, partido: undefined }
    const { pon, aviso } = cuadrado(e, { lines: flete ? linesWithKm(cfg, types, lines, form.km, mats, over) : lines, partido: undefined, soloKey: calcular(sin, k).soloNow, soloMoved: undefined }, k, business)
    setQuitado({ lines: pon.lines!, vuelve: comoEstaba(pon), n: c.shownName, pantalla: pon.soloKey! })
    aplicar({ pon, msg: `Quitaste ${c.shownName.toLowerCase()}: la cotización lleva solo lo de la lista.${aviso ? ` ${aviso}` : ''}` })
  }
  const regresarLinea = () => { if (quitado) { set(quitado.vuelve); setQuitado(undefined); setMsg({ ok: true, text: quitado.n ? `Regresó ${quitado.n.toLowerCase()}.` : 'Regresó el estilo que tenían.' }) } }
  /** Cambia el estilo de todos los muebles con despiece. Los precios que puso el dueño se respetan y se dice cuáles son. */
  function estiloDeTodos(st: Style) {
    const va = (b?: BaseState) => !!b && !b.design && !b.kitchen, hoy = lines.map((l) => (va(l.form.base) ? conEstilo(l, st, business) : { linea: l, suyo: false })), suyos = hoy.filter((x) => x.suyo).map((x) => x.linea.name)
    const pon = !solo && form.base && va(form.base) ? conMueble(e, c, k, restyle(form.base, st)) : {}, nuevas = hoy.map((x) => x.linea)
    const { pon: todo } = cuadrado(e, { ...pon, lines: nuevas }, k, business)
    setQuitado({ lines: todo.lines!, vuelve: comoEstaba(todo) })
    set(todo)
    setMsg({ ok: true, text: `Cambié el estilo de todos los muebles.${suyos.length ? ` ${suyos.join(', ')}: ${suyos.length === 1 ? 'llevaba' : 'llevaban'} precio puesto por ti y se ajustó en proporción.` : ''}${c.my && !solo ? ` ${c.shownName}: se quedó con tu precio.` : ''}` })
  }
  const duplicarLinea = (id: string) => {
    const l = lines[cual(id)]
    if (!l) return
    sumar([copiaDe(l, k)], `otro ${l.name.toLowerCase()}`)
    if (l.form.partido?.par) setMsg({ ok: true, text: `Agregaste otro ${l.name.toLowerCase()}. Va sin su otro cuerpo: se cobra como mueble normal.` })
  }
  /** Regresa un producto de la lista a la pantalla para cambiarlo; el que estaba en pantalla toma su lugar. */
  function editarLinea(id: string) {
    const i = cual(id)
    if (!lines[i]) return
    const d = conLineaEnPantalla(e, c, k, i), x = leerBorrador(d, k, px0, e.serv), y = calcular(x, k)
    const plan = planEnOtroOrden(acomodo, acomodoDe(business, { lines: x.lines, cutPrefs: x.cutPrefs, juntas: !!x.quoteId && x.juntas }, y.form, y.solo, y.type.n), e.plan)
    ponerBorrador({ ...d, ...(plan && { plan }) })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  /** Guarda la cotización. Con `envio`, WhatsApp ya se abrió con el mismo toque (es un enlace): aquí solo se guarda a la par. */
  async function guardar(o: { sinNombre?: boolean; envio?: boolean } = {}): Promise<{ id: string } | { error: string }> {
    // Dos toques seguidos no guardan dos cotizaciones.
    if (guardando.current) return { error: 'Ya se está guardando' }
    guardando.current = true; setBusy(true); setMsg(undefined)
    try {
      // Se guarda ya con el mejor acomodo. Si tarda mucho, se guarda el que se ve y el bueno se le pone al terminar.
      const busca = hojas.listo ? undefined : mejorAcomodo(acomodo, e.plan).catch(() => undefined)
      const bueno = busca && (await Promise.race([busca, new Promise<undefined>((ok) => setTimeout(() => ok(undefined), 1500))]))
      const plan = bueno ?? planDe(acomodo, e.plan), { customer, phone } = e
      const q = await saveQuoterQuote(business, form, { ...extras, sinNombre: o.sinNombre ?? true, phone, quoteId: e.quoteId, cutPrefs: e.cutPrefs, sketch: e.withSketch, sumMore: e.sumMore, propio: e.propio, ...(e.kmAntes !== undefined && { kmAntes: num(e.kmAntes) }), myPriceCents: c.my?.cents, myExtras: c.my?.extras, heldCents: c.heldCents, ...(plan && { sheetPlan: plan }), ...(e.autoDel && win && e.delivery === win.text && { deliveryWin: win }) })
      const p: Partial<Estado> = { quoteId: q.id, ...(bueno && { plan: bueno }), held: solo ? undefined : { key: c.heldKey, cents: c.precioDado } }
      // Se borró el nombre pero la cotización sigue siendo de su cliente: se enseña quién es.
      if (!customer.trim() || sinNombrePropio(customer)) { const x = await getContact(q.contactId); if (x) { if (!sinNombrePropio(x.name)) p.customer = x.name; else if (customer.trim()) p.customer = ''; if (x.phone && !phone.trim()) p.phone = x.phone } }
      // Lo que salió de una nota queda ligado a ella solo. Si no se pudo, la cotización ya está guardada y se vuelve a intentar al guardar otra vez.
      let sinLiga = false
      if (e.notas?.length) try { const { linkNotes } = await import('../../data/notes'); await linkNotes(business.id, e.notas, q.id, customer); p.notas = undefined } catch { sinLiga = true }
      set(p)
      suyo.current[q.id] = acomodo; if (busca && !bueno) void busca.then((x) => { if (x && suyo.current[q.id] === acomodo) void guardarAcomodo(q.id, x) })
      haptic()
      setCleanTick((n) => n + 1)
      // Ya quedó guardada: la tira deja de hablar de ella y solo sigue lo que esté a medias.
      soltarTira()
      setMsg({ ok: true, guardada: true, text: `${e.quoteId ? 'Cotización actualizada.' : o.envio ? 'Guardada en Cotizaciones.' : 'Cotización guardada en Cotizaciones.'}${q.quoter?.cut ? ' Lleva su despiece.' : ''}${sinLiga ? ' La nota de medidas no se pudo ligar.' : ''}` })
      return { id: q.id }
    } catch (err) {
      const why = err instanceof Error ? err.message : 'No se pudo guardar'
      setMsg({ ok: false, text: o.envio ? `El mensaje se abrió en WhatsApp, pero la cotización no se guardó: ${why}. Lo que llevas sigue aquí.` : why })
      return { error: why }
    } finally { guardando.current = false; setBusy(false) }
  }

  /** Un «mueble de siempre» cambia solo el mueble que se arma: los productos ya agregados, el cliente y la entrega se quedan. */
  function ponerDeSiempre(state: unknown) {
    const todo = todoAhora()
    const p = ponerPlantilla(antesDe(), todo, draftDePlantilla(state, cfg, kmObra(e, c), servConf), (state as { desc?: string }).desc)
    if (p.aparta) dejar([p.aparta, ...apartadasDe(tira)])
    else mudar(p.suma && !solo ? todo[lines.length]?.id : undefined)
    ponerBorrador({ ...p.draft, elegido: true })
    setMsg({ ok: true, text: p.suma ? 'Listo: es un producto más de esta cotización. Revisa las medidas.' : 'Plantilla puesta: revisa las medidas y pon el cliente.' })
  }
  const ponerMueble = (st: BaseState, nuevo = false) => aplicar({ pon: conMueble(e, c, k, st, nuevo) }, nuevo)
  /** Pone un servicio como el trabajo que se cotiza. */
  function ponerServicio(s: ServState, nuevo = false) { const x = calcService(s, cfg, servConf), y = conServicio(e, c, s, x.material, x.hours); aplicar({ pon: { ...y.pon, ...(!nuevo && { desc: e.desc }) } }, nuevo); if (nuevo) setMsg(undefined) }
  /** Una medida del mueble con despiece: la escribió el dueño, así que ya no se avisa. */
  const ponerValor = (st: BaseState, campo: string, n: number) => { visto(campo); aplicar({ pon: conMueble(e, c, k, { ...st, values: { ...st.values, [campo]: n } }) }) }
  const visto = (...ks: string[]) => setVistos((x) => (ks.every((y) => x.includes(y)) ? x : [...new Set([...x, ...ks])]))
  /** Elige qué se cotiza, con la clave del buscador. */
  function elegir(v: string) {
    setVistos([]); setElegido(true)
    if (v.startsWith('srv:')) { const s = serviceOf(v.slice(4)); ponerServicio({ key: s.key, values: serviceDefaults(s) }, true); return }
    const y = conSuCalculo(v, business, usados)
    if (y.form) { ponerForm({ ...y.form, km: num(kmObra(e, c)) }); return }
    const x = conElegido(e, c, k, y.v)
    // Se ve en pantalla que ya está puesto y su precio: no hace falta un aviso que la tape.
    if (x) { aplicar({ pon: x.pon }, true); setMsg(undefined) }
  }
  /** Abre «Mis costos» en los servicios, para encender uno. */
  function verServicios() {
    setTab('costos')
    setTimeout(() => { const x = document.getElementById('costos-servicios'); x?.setAttribute('open', ''); x?.scrollIntoView({ block: 'start' }) }, 120)
  }
  /** Pone un trabajo ya armado, de cualquier tipo, como el que se cotiza; lo demás de la cotización se queda. */
  const ponerForm = (g: QuoterForm, x: QuoterDraft = {}) => ponerBorrador({ ...borradorDe(e), ...draftDeForm(g), mine: undefined, vistos, ...x })
  // El mismo mueble con el otro cálculo: siempre a la vista, y se cambia con un toque.
  const usados = useMemo(() => usadosEn(allQuotes ?? []), [allQuotes])
  const otro = useMemo(() => { if (solo || c.miss || e.quoteId || form.partido) return undefined; try { return otroCalculo(form, business, e.cutPrefs) } catch { return undefined } }, [form, business, solo, c.miss, e.quoteId, e.cutPrefs])
  const usarOtro = () => { if (otro) { ponerForm(otro.form, { ...(otro.prefs && { cutPrefs: otro.prefs }) }); if (otro.falta.length) setMsg({ ok: true, text: `Listo. Este cálculo no lleva: ${otro.falta.join(', ')}. Revísalo.` }) } }
  // Un mueble más grande que la hoja: qué medida es y cómo se arregla.
  const grande = useMemo(() => (solo || !(form.med || (form.base && !form.base.kitchen && !form.base.design)) ? undefined : noCabe(form, business)), [form, business, solo])
  // Las demás piezas que no caben (tablas a la medida, otros productos de la lista), cada una con la hoja y la veta de su tablero.
  const sinHoja = useMemo(() => {
    const { rows, veta, tableros } = acomodo, de = (que: (i: number) => boolean, v: boolean) => noCaben(cfg, rows.filter((_, i) => que(i)), v)
    const ya = new Set(grande?.piezas), t = tableros.length ? tableros.flatMap((x) => de((i) => x.idx.includes(i), x.veta)) : de((i) => !rows[i].mdf, veta)
    return [...new Set([...t, ...de((i) => !!rows[i].mdf, false)])].filter((x) => !ya.has(x))
  }, [acomodo, cfg, grande])
  const enDos = useMemo(() => grande && enDosCuerpos(form, grande, business), [grande, form, business])
  const bajarMedida = () => { if (grande?.k) ponerForm(conMedida(form, grande.k, grande.hasta)) }
  /** Lo parte en dos cuerpos que caben en la hoja. Es el mismo mueble: el precio se queda igual, repartido entre los dos. */
  function partirEnDos() {
    if (!enDos) return
    const g = precioEnDos(enDos, c.shownName, business), suyo = g?.linea?.priceCents ?? 0
    if (!g) { setMsg({ ok: false, text: 'Este mueble no se puede partir en dos. Baja la medida.' }); return }
    // Lo que ya se había dado (guardado o puesto a mano) se respeta: entre los dos cuerpos suman eso mismo. «Mi precio» se reparte en proporción.
    const dado = c.my ? enProporcion(suyo, c.r0.priceCents, c.my.cents) : suyo
    ponerForm(g.form, { ...(c.my && { mine: { ...c.my, cents: c.my.cents - dado, ...(c.my.sugCents && { sugCents: c.my.sugCents - suyo }) } }), ...(c.heldCents !== undefined && { held: { key: '*', cents: c.heldCents - suyo } }), ...(g.linea && { lines: [...lines, { ...g.linea, priceCents: dado }] }) })
    setMsg({ ok: true, text: `${enDos.dice} El precio es el mismo.` })
  }
  // Las medidas normales que puso la app y nadie ha tocado.
  const puestas = useMemo(() => (solo || !form.base ? [] : puestasPorApp(form.base, vistos)), [form.base, solo, vistos])
  const usarCorregidas = () => aplicar(conCorregidas(e, c))
  const usarSinPasar = (si: boolean) => aplicar(si ? conSinPasar(e, c, k, business) : { pon: { sinPasar: undefined } })
  return {
    ...c, business, k, cfg, types, mats, over, servConf, money, e, set, tab, setTab, msg, setMsg, busy, vuelta, setVuelta, customers, products, allQuotes, jobs, today, win, text, acomodo, hojas, setParams, wantCosts,
    mueble: solo ? null : { form, label: c.shownName }, lines, quoteId: e.quoteId, sucio, apartado: apartadasDe(tira).length > 0, precio: { cents: c.total, pisoCents: c.costos.costCents, materialCents: c.costos.materialCents, sostenido: c.heldCents !== undefined }, plan: e.plan, buscando,
    buscarOtro: () => setOtraVez((n) => n + 1), tira, movida, soltarTira, recuperar, borrarApartada, agregarALaAnterior, responder, conPrecios, ponerPlan, ponerKm, sumar, sumarTrabajos, ponerDeSiempre, ponerMueble, ponerServicio, ponerValor, visto, puestas, otro, usarOtro, grande, enDos, sinHoja, bajarMedida, partirEnDos, quitado: quitado?.lines === lines && (!quitado.pantalla || quitado.pantalla === c.soloNow) ? quitado.n ?? '' : undefined, regresarLinea, estiloDeTodos, usarCorregidas, usarSinPasar, nueva, cargarAqui, abrirEn3D,
    soloLoAgregado,
    cargar, elegir, ponerForm, agregarOtro, editarLinea, duplicarLinea, quitarLinea, deshacer, guardar, pide, verServicios,
  }
}
export type Cot = ReturnType<typeof useCotizador>
