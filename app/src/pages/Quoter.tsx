import ZoneChips from '../ui/ZoneChips'
import StepBar from '../ui/StepBar'
import PriceCard from '../ui/PriceCard'
import { haptic } from '../ui/celebrate'
import QuoterAddOns from '../ui/QuoterAddOns'
import ToCutsButton from '../ui/ToCuts'
import Library from '../ui/Library'
import MyPrice from '../ui/MyPrice'
import Plan2D from '../ui/Plan2D'
import FurniturePicker from '../ui/FurniturePicker'
import type { PickItem } from '../ui/pickSearch'
import { useWide } from '../ui/useWide'
import CutTeach from '../ui/CutTeach'
import QuoteCoach from '../ui/QuoteCoach'
import { realExtraCents, realLearning, winLearning } from '../data/quoteCoach'
import { cutHabits, forgetPrompt, learnKey, learnedFor, learnPrices, parseSuggestions, type Suggestion } from '../data/priceLearning'
import { listJobs } from '../data/jobs'
import { deliveryWindow, windowWhy } from '../data/capacity'
import { askAssistant } from '../sync/assistant'
import { formPieces, hasMarks } from '../data/workshop'
import { Box, CookingPot, Home as HomeIcon, Scissors } from 'lucide-react'
import PhotoQuote from '../ui/PhotoQuote'
import PicnicFields from '../ui/PicnicPanel'
import NidoFields from '../ui/NidoFields'
import TapizFields from '../ui/TapizFields'
import TarimaFields from '../ui/TarimaFields'
import AnuncioFields from '../ui/AnuncioFields'
import { DEFAULT_ANUNCIO, type AnuncioSpec } from '../data/anuncio'
import { DEFAULT_TARIMA, type TarimaSpec } from '../data/tarima'
import { DEFAULT_TAPIZ, type TapizSpec } from '../data/tapiz'
import { DEFAULT_BASE, NIDO_MATERIAL, type NidoMaterial, type NidoSpec } from '../data/nido'
import { listTemplates, removeTemplate, saveTemplate } from '../data/quoteTemplates'
import Hint from '../ui/Hint'
import { DEFAULT_PICNIC, type PicnicSpec } from '../data/picnic'
import { listProducts } from '../data/products'
import { useLiveQuery } from 'dexie-react-hooks'
import { saveOptions } from '../data/quoteOptions'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { getContact, listContacts } from '../data/contacts'
import { DEFAULT_SPECS, type CutSpec } from '../data/cutlist'
import { dayKey } from '../data/dates'
import { formatMoney } from '../data/money'
import { readNumber } from '../data/number'
import { costsFor, DOOR_KEY, DOOR_STD, doorFijo, SIMPLE_KEY, RECEPTION_KEY, PICNIC_KEY, NIDO_KEY, TAPIZ_KEY, TARIMA_KEY, ANUNCIO_KEY, DEFAULT_RECEPTION, LED_LABEL, receptionState, type ReceptionSpec, BOARD_KEY, TABLAS_KEY, DEFAULT_TABLAS, tablasCalc, type TablasSpec, BOARD_WOOD_LABEL, DEFAULT_BOARD, boardUnitCents, type BoardSpec, type BoardWood, DEFAULT_SIMPLE, simpleSummary, BUILTIN_MEASURED, MEASURED_KIND, medSummary, DEFAULT_FORM, DESK_KEY, deskSummary, jobOf, calcQuote, quoteMessage, quoterSettings, projectExtras, saveQuoteCut, saveQuoterQuote, qtyText, unitName, lineOf, displayName, displayQty, type QLine, type QuoterForm } from '../data/quoter'
import { stableKey } from '../data/stableKey'
import { fixNotes, sellar, sellarBase, sellarSpec, sinTvBase } from '../data/carpentry'
import { abrirGuardada, kmSiguiente, regresarCobrado, sinCobrado, conId, noCaben, opcionesQueCuentan, SIN_NOMBRE, sinNombrePropio, sumaCostos, fillSpecs, heldKeyOf, itemKey, linesWithKm, localToUpload, mergeLocalExtras, pricesAgeDays, pricesTouched, projectLines, saveQuoterExtras, savedPrice, todayBase, todayParts, suggestAdvance, withMyPrice, type QuoterExtras } from '../data/quoter'
import { getQuote, getQuoteItems, listQuotes } from '../data/quotes'
import { whatsappLink } from '../data/reminder'
import type { Business, Product } from '../data/types'
import { useCan } from '../ui/actor'
import CutListPanel from '../ui/CutListPanel'
import Sketch from '../ui/Sketch'
import { simpleClosetSketch } from '../data/sketch'
import { isVanity, vanitySketch } from '../data/vanity-sketch'
import { aMedias, DE_UN_TOQUE, apartadasDe, conApartadas, soloApartadas, clearLocalPrices, conExtras, DESK_0, DOOR_0, draftDeForm, draftDePlantilla, entrar, ponerPlantilla, extrasDe, F0, formDeBorrador, juntarConAnterior, contestar, mudarPantalla, pasoAtras, preguntasVivas, tiraDeAhora, tocada, loadApartado, loadQuoterDraft, localPrices, MED_0, nextF, pick, propioDe, type Propio, saveApartado, saveQuoterDraft, SIMPLE_0, type Hoy, type QuoterDraft, type QuoterF, startSpec, type Tira } from '../ui/quoterDraft'
import { formDeBase, type FichaCambio } from '../data/ficha'
import { formDeIntent } from '../data/photoCatalog'
import { clearQuoteInbox, peekQuoteInbox, type QuoteInbox } from '../data/quoteInbox'
import LiveNum from '../ui/LiveNum'
import MedFields, { medForm, medSpec as toMedSpec, type MedForm } from '../ui/MedFields'
import QuoteBadge from '../ui/QuoteBadge'
import BasesPanel from '../ui/BasesPanel'
import { fieldCount, fieldIssues, MAX_COUNT, MAX_IGUALES, fieldMm, fieldShown, fieldWide, edgeText, baseTitle, calcBase, defaultOpts, defaultValues, GROUPS, initialBase, templateOf, TEMPLATES, type BaseState } from '../data/bases'
import { DESIGN_KEY } from '../data/design'
import { DEFAULT_KITCHEN } from '../data/kitchen'
import ServicesPanel from '../ui/ServicesPanel'
import { isOn, serviceDefaults, serviceOf, serviceTitle, SERVICES, type Part, type ServState } from '../data/services'
import Costs from './QuoterCosts'

const IVA_RATE = 16
/** Cantos para las tablas sueltas (largo 1, largo 2, ancho 1, ancho 2). */
const TABLA_EDGES: [string, string][] = [['----', 'Sin canto'], ['D---', '1 largo'], ['DD--', '2 largos'], ['D-D-', '1 largo y 1 ancho'], ['DDD-', '2 largos y 1 ancho'], ['DDDD', '4 lados'], ['G---', '1 largo grueso'], ['GG--', '2 largos grueso'], ['GGGG', '4 lados grueso']]
const num = (s: string) => Math.max(0, readNumber(s) ?? (parseFloat(s) || 0))
type Tab = 'cotizar' | 'biblioteca' | 'bases' | 'servicios' | 'despiece' | 'costos' | 'guardadas' | 'aprendido'

/** Cotizador rápido: del costo real del trabajo al precio que conviene cobrar; cada cotización se guarda en Cotizaciones. */
/** ¿Lo que trae el borrador usa las piezas corregidas? Lo de antes no lo dice y se queda como estaba; recién abierto, sí. */
const tvDe = (d: QuoterDraft): 2 | 3 | undefined => (!d.f ? 3 : d.tv === 2 || d.tv === 3 ? d.tv : undefined)
/** El material del puro mueble que ya va en el borrador (los de antes no lo guardaban: se saca de sus piezas). */
const propioDeBorrador = (d: QuoterDraft, cfg: Parameters<typeof propioDe>[1], conf?: Parameters<typeof propioDe>[2]): Propio | undefined => {
  const p = pick<Propio | undefined>(d, 'propio', undefined), f = d.f as QuoterF | undefined
  return p ?? (f && propioDe({ type: f.type, xmat: num(f.xmat), xhrs: num(f.xhrs), base: d.baseSnap as BaseState | undefined, serv: d.servSnap as ServState | undefined, parts: d.partsSnap as Part[] | undefined }, cfg, conf))
}
/** El mueble que se arma en Bases: el del borrador, o uno nuevo con las piezas corregidas. */
const baseDe = (d: QuoterDraft, cfg: Parameters<typeof initialBase>[0]): BaseState => { const b = pick<BaseState | undefined>(d, 'base', undefined) ?? initialBase(cfg); return tvDe(d) || !d.baseSnap ? sellarBase(b, tvDe(d) ?? 3) : b }
/** Muebles de Bases que NO se cotizan directo en Cotizar: llevan su propia pantalla (asistente de cocina, diseño libre). */
const NOT_INLINE = ['cocina', DESIGN_KEY]
/** Otras palabras con las que la gente busca cada mueble. */
const PICK_ALIAS: Record<string, string> = {
  closet: 'ropero armario vestidor guardarropa', ropero: 'armario closet guardarropa', buro: 'mesita de noche cajonera chica', comoda: 'cajonera gavetero', tocador: 'peinador vanity maquillaje', zapatera: 'zapatos',
  librero: 'estante repisero', multiusos8: 'organizador cubos estante', repisa: 'flotante entrepaño', cubo: 'nicho', tv: 'tele television centro de entretenimiento', centro_tv: 'tele television', panel_tv: 'tele television lambrin',
  tv_modular: 'tele television centro de entretenimiento', barra: 'desayunador isla', mostrador: 'tienda negocio caja', cocina: 'integral gabinetes', coc_bajo: 'gabinete', alacena: 'gabinete alto', coc_caj: 'gavetas', sobre_refri: 'refrigerador alacena arriba encima',
  torre: 'despensa alacena alta', portamicro: 'microondas', columna_horno: 'horno empotrado', lavabo: 'baño ovalin vanity', cama: 'recamara', cama_baja: 'recamara niño', cama_sofa: 'daybed sofa cama', litera: 'camas dobles niños',
  cama_alta: 'litera niños', torre_castillo: 'juego niños casita', mesa_centro: 'sala', consola: 'recibidor entrada', carrito: 'auxiliar ruedas', planchador: 'burro planchar', puerta_mueble: 'frentes', caja_libre: 'cualquier mueble personalizado',
  escritorio: 'oficina estudio', cocinero: 'cocineta', ropero_infantil: 'closet niños', cabecera_buros: 'recamara respaldo', esquinero_repisas: 'esquina', esquinero_alto: 'esquina alacena',
  cocina_inf: 'gabinete integral', cocina_sup: 'gabinete alto', otro: 'cualquier cosa especial',
  vanity: 'baño lavabo ovalin gabinete mueble de baño', vanity_flotado: 'baño lavabo ovalin colgado suspendido volado', vanity_doble: 'baño lavabo dos ovalines matrimonial', cubierta_lavabo: 'baño vanity repisa barra ovalin sobreponer', vanity_maquillaje: 'tocador peinador camerino luces focos',
  botiquin: 'baño espejo gabinete', columna_bano: 'baño torre toallas', sobre_wc: 'baño taza lavadora repisa', escritorio_L: 'oficina esquinero ejecutivo', archivero: 'oficina cajonera carpetas', credenza: 'oficina librero bajo',
  mesa_juntas: 'oficina sala de juntas reuniones', estacion: 'oficina escritorios call center modulos', locker: 'casilleros gimnasio escuela', mesa_comedor: 'comedor cocina', trinchador: 'bufetera comedor aparador buffet', vitrina: 'cristalero comedor vidrio',
  cantina: 'bar barra vinos licores', banca_baul: 'baul banco pie de cama recibidor', lavanderia: 'lavadora secadora cuarto de lavado', recibidor: 'entrada perchero banca zapatos', cabecera: 'recamara respaldo cama', cajonera_alta: 'chiffonier gavetero comoda alta',
  closet_corredizo: 'ropero armario puertas corredizas', isla: 'cocina barra desayunador', exhibidor: 'tienda negocio gondola estante mostrador', caja_cobro: 'tienda negocio punto de venta mostrador', juguetero: 'niños juguetes organizador cubos',
  escritorio_librero: 'estudio tareas niños oficina', puertas_closet: 'frentes corredizas closet de obra', casa_mascota: 'perro gato cama', pared: 'cualquier mueble librero closet a medida especial', por_hojas: 'cualquier trabajo rapido especial otro a ojo',
  mesa_libre: 'cualquier mesa banco base trabajo',
}
/** Ya salen arriba en el selector con su cotizador propio. */
const BASE_DUPES = ['recepcion', 'closet_sencillo', DESIGN_KEY]

export default function Quoter({ business }: { business: Business }) {
  const can = useCan()
  const canSeeCosts = can('balance')
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { cfg, types, mats, serv: servConf, over } = useMemo(() => quoterSettings(business), [business])
  const money = (c: number) => formatMoney(c, business.currency)
  // Lo que llevabas la última vez (se guarda solo en este teléfono): así no se borra al cambiar de pestaña o cerrar la app.
  // Una cotización ya guardada y sin cambios no se vuelve a abrir sola: así no le encimas otra sin querer.
  // Si viene algo en camino (asistente), sí se abre tal cual: lo que llega puede ser para cambiarla o sumarle.
  const [d0] = useState<QuoterDraft>(() => { if (peekQuoteInbox(business.id)) return loadQuoterDraft(business.id); const d = params.get('q') ? {} : loadQuoterDraft(business.id); return d.quoteId && d.clean ? {} : d })
  const savedSig = useRef<string>(undefined)
  // Sube cada vez que se guarda o se abre una cotización: en ese momento lo que hay en pantalla es «lo guardado».
  const [cleanTick, setCleanTick] = useState(0)
  const seenTick = useRef(0)
  const clean = useRef(false)
  const [tab, setTab] = useState<Tab>(() => (params.get('costos') ? 'costos' : (['cotizar', 'biblioteca', 'servicios', 'despiece', 'guardadas'] as Tab[]).find((t) => t === d0.tab) ?? 'cotizar'))

  const [f, setF] = useState<QuoterF>(() => pick(d0, 'f', { ...F0, type: DEFAULT_FORM.type, km: String(DEFAULT_FORM.km) }))
  const [simple, setSimple] = useState(() => pick(d0, 'simple', SIMPLE_0))
  const [desk, setDesk] = useState(() => pick(d0, 'desk', DESK_0))
  const [door, setDoor] = useState(() => pick(d0, 'door', DOOR_0))
  // Cocina, closet y mueble de TV se cotizan por medidas (o por metro lineal, como antes).
  const [byMed, setByMed] = useState(() => pick(d0, 'byMed', true))
  const [med, setMed] = useState<MedForm>(() => pick(d0, 'med', MED_0()))
  // Grosor y veta del despiece guardado con la cotización.
  const [cutPrefs, setCutPrefs] = useState<{ grosor: number; girar: boolean; more?: CutSpec[] } | undefined>(() => pick(d0, 'cutPrefs', undefined))
  const [withSketch, setWithSketch] = useState(() => pick(d0, 'withSketch', false))
  // Material elegido ('' = el de siempre) y si los demás muebles del proyecto se suman al precio.
  const [mat, setMat] = useState(() => pick(d0, 'mat', ''))
  const [sumMore, setSumMore] = useState(() => pick(d0, 'sumMore', true))
  // Otros productos ya armados en esta misma cotización (el que se está armando es uno más).
  const [lines, setLines] = useState<QLine[]>(() => pick(d0, 'lines', []))
  // La cotización lleva solo lo ya agregado mientras el formulario siga igual que cuando se agregó (su huella); '*' = tomar la huella al pintar.
  const [soloKey, setSoloKeyRaw] = useState<string | null>(() => { const k = pick<string | null>(d0, 'soloKey', null); try { return k?.startsWith('{') ? itemKey(JSON.parse(k) as QuoterForm) : k } catch { return null } })
  // Mover un precio después de «Agregar otro producto» es armar otro mueble; si se regresa como estaba, vuelve a ser el mismo.
  const [soloMoved, setSoloMoved] = useState<{ k: keyof QuoterExtras; from: object } | undefined>(() => pick(d0, 'soloMoved', undefined))
  const setSoloKey = (k: string | null) => { setSoloKeyRaw(k); setSoloMoved(undefined) }
  // Precio con que está guardada la cotización abierta: se respeta mientras no cambie nada de lo cotizado (su huella).
  const [held, setHeld] = useState<{ key: string; cents: number } | undefined>(() => pick(d0, 'held', undefined))
  const [customer, setCustomer] = useState(() => pick(d0, 'customer', ''))
  const [phone, setPhone] = useState(() => pick(d0, 'phone', ''))
  const [desc, setDesc] = useState(() => pick(d0, 'desc', ''))
  const [delivery, setDelivery] = useState(() => pick(d0, 'delivery', '2 a 3 semanas'))
  // La entrega se pone sola según el trabajo del taller hasta que el dueño la escribe a mano.
  const [autoDel, setAutoDel] = useState(() => pick(d0, 'autoDel', true))
  const [iva, setIva] = useState(() => pick(d0, 'iva', false))
  const [quoteId, setQuoteId] = useState<string | undefined>(() => pick(d0, 'quoteId', undefined))
  // Pestaña Bases: el mueble que se está armando y el que se pasó al cotizador (se guarda con la cotización).
  const [board, setBoard] = useState<BoardSpec>(() => pick(d0, 'board', DEFAULT_BOARD))
  const [tablasS, setTablas] = useState<TablasSpec>(() => pick(d0, 'tablas', DEFAULT_TABLAS))
  const [recep, setRecep] = useState<ReceptionSpec>(() => pick(d0, 'recep', DEFAULT_RECEPTION))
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
  // Solo se guarda el precio que se tocó: abrir una cotización vieja y moverle una medida no regresa los precios de entonces.
  // Se espera a que termine de escribir: a medio número («4» de «45») no es un precio.
  const typing = useRef<Partial<Record<keyof QuoterExtras, { prev: object; timer: ReturnType<typeof setTimeout> }>>>({})
  const keepPrices = (k: keyof QuoterExtras, prev: object, next: object) => {
    if (soloKey && Object.keys(pricesTouched(k, prev, next)).length) {
      const from = soloMoved?.k === k ? soloMoved.from : prev
      setSoloMoved(Object.keys(pricesTouched(k, from, next)).length ? { k, from } : undefined)
    }
    const was = typing.current[k]
    clearTimeout(was?.timer)
    const from = was?.prev ?? prev
    typing.current[k] = { prev: from, timer: setTimeout(() => { delete typing.current[k]; void saveQuoterExtras(business.id, pricesTouched(k, from, next)) }, 900) }
  }
  const wide = useWide()
  // Medidas y opciones van en el borrador (sobreviven a recargar); los precios son los del negocio, menos en una cotización ya guardada.
  const [pic, setPicRaw] = useState<PicnicSpec>(() => startSpec(d0, 'picnic', DEFAULT_PICNIC, px0.picnic))
  const setPic = (p: PicnicSpec) => { setPicRaw(p); keepPrices('picnic', pic, p) }
  const [nidoS, setNido] = useState<NidoSpec>(() => pick(d0, 'nido', DEFAULT_BASE))
  const [tapizS, setTapizRaw] = useState<TapizSpec>(() => startSpec(d0, 'tapiz', DEFAULT_TAPIZ, px0.tapiz))
  const setTapiz = (t: TapizSpec) => { setTapizRaw(t); keepPrices('tapiz', tapizS, t) }
  const [tarimaS, setTarimaRaw] = useState<TarimaSpec>(() => startSpec(d0, 'tarima', DEFAULT_TARIMA, px0.tarima))
  const setTarima = (t: TarimaSpec) => { setTarimaRaw(t); keepPrices('tarima', tarimaS, t) }
  const [anuncioS, setAnuncioRaw] = useState<AnuncioSpec>(() => startSpec(d0, 'anuncio', DEFAULT_ANUNCIO, px0.anuncio))
  const setAnuncio = (t: AnuncioSpec) => { setAnuncioRaw(t); keepPrices('anuncio', anuncioS, t) }
  // Cambia cuando la foto llena Bases, para que el panel tome las medidas nuevas.
  const [basesKey, setBasesKey] = useState(0)
  const [base, setBase] = useState<BaseState>(() => baseDe(d0, cfg))
  // Piezas corregidas (2) o como siempre; y el material y horas que ya son del mueble, para enseñar aparte lo extra.
  const [tv, setTv] = useState<2 | 3 | undefined>(() => tvDe(d0))
  const [propio, setPropio] = useState<Propio | undefined>(() => propioDeBorrador(d0, cfg, servConf))
  const [baseSnap, setBaseSnap] = useState<BaseState | undefined>(() => pick(d0, 'baseSnap', undefined))
  // Pestaña Servicios: el servicio que se está calculando, el que se pasó al cotizador y las partidas juntas.
  const [serv, setServ] = useState<ServState>(() => { const sv = pick<ServState | undefined>(d0, 'serv', undefined); if (sv && SERVICES.some((x) => x.key === sv.key)) return sv; const s = SERVICES.find((x) => isOn(x.key, servConf)) ?? SERVICES[0]; return { key: s.key, values: serviceDefaults(s) } })
  const [servSnap, setServSnap] = useState<ServState | undefined>(() => pick(d0, 'servSnap', undefined))
  const [parts, setParts] = useState<Part[]>(() => pick(d0, 'parts', []))
  const [partsSnap, setPartsSnap] = useState<Part[] | undefined>(() => pick(d0, 'partsSnap', undefined))
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  const guardando = useRef(false)
  const nombreRef = useRef<HTMLInputElement>(null)
  // «Mis costos» se queda abierta (escondida) después de la primera vez, para no perder lo que ibas cambiando.
  const [costsOpen, setCostsOpen] = useState(false)
  if (tab === 'costos' && !costsOpen) setCostsOpen(true)
  // «Mi precio»: lo que el dueño cobraría por el mueble que arma (vale mientras no cambie de mueble).
  // Guarda también el sugerido de ese momento: si después cambia lo que se cotiza, se avisa junto al precio.
  const [mine, setMine] = useState<{ key: string; cents: number; extras: Suggestion[]; sugCents?: number } | undefined>(() => pick(d0, 'mine', undefined))
  // «Mis muebles de siempre»: plantillas guardadas en el negocio.
  const templates = listTemplates(business)
  const [tplName, setTplName] = useState<string>()
  const [tplEdit, setTplEdit] = useState(false)

  const customers = useLiveQuery(() => listContacts(business.id, 'customer'), [business.id]) ?? []
  const products = useLiveQuery(() => listProducts(business.id), [business.id]) ?? []
  const saved = useLiveQuery(async () => (await listQuotes(business.id)).filter((q) => q.quoter), [business.id]) ?? []
  const names = useLiveQuery(async () => new Map((await listContacts(business.id, 'customer')).map((c) => [c.id, c.name])), [business.id])
  const [today] = useState(() => dayKey(Date.now(), business.timezone))

  // El escritorio a la medida siempre está en la lista (salvo que el negocio ya tenga un trabajo propio con esa clave).
  const hasDesk = !(DESK_KEY in types)
  const isDesk = hasDesk && f.type === DESK_KEY
  const hasRecep = !(RECEPTION_KEY in types)
  const isRecep = hasRecep && f.type === RECEPTION_KEY
  const isPicnic = !(PICNIC_KEY in types) && f.type === PICNIC_KEY
  const isNido = !(NIDO_KEY in types) && f.type === NIDO_KEY
  const isAnuncio = !(ANUNCIO_KEY in types) && f.type === ANUNCIO_KEY
  const isTapiz0 = !(TAPIZ_KEY in types) && f.type === TAPIZ_KEY
  const isTarima = !(TARIMA_KEY in types) && f.type === TARIMA_KEY
  const hasBoard = !(BOARD_KEY in types)
  const isBoard = hasBoard && f.type === BOARD_KEY
  const isTablas = !(TABLAS_KEY in types) && f.type === TABLAS_KEY
  const hasSimple = !(SIMPLE_KEY in types)
  const isSimple = hasSimple && f.type === SIMPLE_KEY
  const simpleSpec = { ancho: num(simple.ancho), alto: num(simple.alto), fondo: num(simple.fondo), tubos: Math.round(num(simple.tubos)), repisas: Math.round(num(simple.repisas)) }
  const deskSpec = { largo: num(desk.largo), fondo: num(desk.fondo), alto: num(desk.alto), cajones: Math.round(num(desk.cajones)), ...(desk.enL && num(desk.retorno) > 0 && { retorno: num(desk.retorno) }) }
  const doorSpec = f.type === DOOR_KEY && (num(door.ancho) > 0 || num(door.alto) > 0) ? { ancho: num(door.ancho), alto: num(door.alto) } : undefined
  const fijo = doorSpec ? doorFijo(doorSpec) : undefined
  // Librero y mueble de baño siempre están (por medidas); los demás, si el negocio tiene ese trabajo.
  const builtin = f.type in BUILTIN_MEASURED && !(f.type in types)
  const medKind = f.type in types || builtin ? MEASURED_KIND[f.type] : undefined
  const isMed = !!medKind && (byMed || builtin)
  const [sinFondo, setSinFondo] = useState(() => pick(d0, 'sinFondo', false))
  const medSpec: CutSpec | undefined = medKind && { ...toMedSpec(medKind, med), ...(sinFondo && { sinFondo: true }) }
  const form: QuoterForm = formDeBorrador({ f, sinFondo, mat, byMed, med, simple, desk, door, board, tablas: tablasS, recep, picnic: pic, nido: nidoS, tapiz: tapizS, tarima: tarimaS, anuncio: anuncioS, baseSnap, servSnap, partsSnap, tv }, types, mats)
  const cutSpecNow: CutSpec | undefined = isDesk ? { kind: 'escritorio', largo: deskSpec.largo, alto: deskSpec.alto, fondo: deskSpec.fondo, cajones: deskSpec.cajones, puertas: 0, entrepanos: 0, divisiones: 0, grosor: 15, ...(deskSpec.retorno && { retorno: deskSpec.retorno }), ...(sinFondo && { sinFondo: true }), ...(tv && { tv }) } : isMed && medSpec ? { ...medSpec, ...(tv && { tv }) } : undefined
  const type = jobOf(types, form, cfg) ?? Object.values(types)[0]
  // Se recalcula con cualquier cambio del trabajo (todo lo que va en `form`), así ninguna opción nueva se queda sin mover el precio.
  const formKey = stableKey(form)
  // Lo que se arma sigue al día con «Mis costos»: el material del mueble es el de hoy y los extras no se mueven.
  const propioHoy = useMemo(() => (f.type === 'otro' && baseSnap ? propioDe({ type: 'otro', base: baseSnap, xmat: 0, xhrs: 0 }, cfg) : undefined), [f.type, baseSnap, cfg])
  if (!quoteId && propioHoy && propio && (Math.abs(propioHoy.mat - propio.mat) > 0.001 || Math.abs(propioHoy.hrs - propio.hrs) > 0.001)) { setPropio(propioHoy); setF({ ...f, ...conExtras(propioHoy, extrasDe(f, propio)) }) }
  const extra = extrasDe(f, propio)
  // Las opciones que no mueven nada en este mueble no se enseñan.
  const cuentan = useMemo(() => opcionesQueCuentan(cfg, types, form), [cfg, types, formKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const rToday = useMemo(() => calcQuote(cfg, types, form, mats, over), [cfg, types, mats, over, formKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // Los demás muebles del proyecto (se agregan en la pestaña Despiece) se cobran aparte, salvo que se pida no sumarlos.
  const moreSpecs = cutSpecNow ? (cutPrefs?.more ?? []) : []
  const project = useMemo(() => (sumMore ? projectExtras(cfg, types, form, moreSpecs, mats, over) : []), [cfg, types, mats, over, formKey, sumMore, JSON.stringify(moreSpecs)]) // eslint-disable-line react-hooks/exhaustive-deps
  // Una cotización guardada conserva su precio aunque hayan cambiado los costos, hasta que se cambie el mueble o se pida el de hoy.
  const heldKey = heldKeyOf(form, sumMore, moreSpecs)
  if (held?.key === '*') setHeld({ ...held, key: heldKey })
  const heldCents = quoteId && held && (held.key === '*' || held.key === heldKey) ? held.cents - project.reduce((a, e) => a + e.result.priceCents, 0) : undefined
  const r0 = withMyPrice(rToday, form.q, heldCents)
  const myKey = learnKey(form)
  const my = mine?.key === myKey ? mine : undefined
  const r = withMyPrice(r0, form.q, my?.cents)
  const soloNow = itemKey(form)
  const solo = lines.length > 0 && !soloMoved && (soloKey === '*' || soloKey === soloNow)
  // Falta un dato de lo que se está armando: el precio no vale, y no se guarda ni se manda hasta ponerlo.
  // En los muebles con despiece, una medida vacía o mucho más chica de lo normal tampoco se cotiza.
  const inlineIssues = f.type === 'otro' && baseSnap && !NOT_INLINE.includes(baseSnap.key) ? fieldIssues(baseSnap) : {}
  const miss = solo ? undefined : Object.values(inlineIssues).find((x) => x.level === 'error')?.text ?? r0.error
  // El formulario sigue como recién abierto: nadie pidió ese mueble (un paquete agregado así va solo).
  const pristine = !quoteId && !my && f.type === DEFAULT_FORM.type && byMed && !sinFondo && !mat && !cutPrefs?.more?.length && (Object.keys(F0) as (keyof typeof F0)[]).every((k) => f[k] === F0[k]) && stableKey(med) === stableKey(medForm(DEFAULT_SPECS[MEASURED_KIND[DEFAULT_FORM.type] ?? 'bajo']))
  if (soloKey === '*') setSoloKey(soloNow)
  const shownName = displayName(types, form, cfg)
  const linesPrice = lines.reduce((a, l) => a + l.priceCents, 0)
  const habit = useMemo(() => learnedFor(learnPrices(saved.filter((q) => q.id !== quoteId)), myKey), [saved, quoteId, myKey])
  const jobsAll = useLiveQuery(() => listJobs(business.id), [business.id])
  const realRow = useMemo(() => realLearning(business, jobsAll ?? []).find((x) => x.key === myKey), [business, jobsAll, myKey])
  const realExtra = realExtraCents(realRow, r0, cfg.margen)
  const winRow = useMemo(() => winLearning(saved).find((x) => x.key === myKey), [saved, myKey])
  const cutHabit = useMemo(() => cutHabits(business, jobsAll ?? []).find((c) => c.key === myKey), [business, jobsAll, myKey])
  // Lo respetado contra lo de hoy, con los demás muebles del proyecto: ellos también conservan lo que ya se cobró.
  const suma = (l: typeof project) => l.reduce((a, e) => a + e.result.priceCents, 0)
  const precioDado = r0.priceCents + suma(project)
  const precioHoy = rToday.priceCents + (moreSpecs.some((s) => s.cobrado) && sumMore ? suma(projectExtras(cfg, types, form, sinCobrado(moreSpecs), mats, over)) : suma(project))
  const price = (solo ? 0 : r.priceCents + project.reduce((a, e) => a + e.result.priceCents, 0)) + linesPrice
  // El despiece de lo que se está cotizando (todo lo que tenga piezas de tablero), para verlo y mandarlo a Cortes.
  const shop = useMemo(() => formPieces(business, solo ? { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false } : form, lines, solo ? undefined : cutPrefs, solo ? lines[0].name : type.n), [business, formKey, solo, lines, cutPrefs, type.n]) // eslint-disable-line react-hooks/exhaustive-deps
  // Entrega según la carga del taller: las horas de esta cotización van después de lo que ya hay en Obras.
  const quoteHours = (solo ? 0 : r.hours + project.reduce((a, e) => a + e.result.hours, 0)) + lines.reduce((a, l) => a + l.hours, 0)
  const allQuotes = useLiveQuery(() => listQuotes(business.id), [business.id])
  const win = useMemo(() => (jobsAll && allQuotes ? deliveryWindow(business, jobsAll, today, quoteHours, allQuotes, quoteId) : undefined), [business, jobsAll, allQuotes, quoteId, today, quoteHours])
  useEffect(() => { if (autoDel && win && delivery !== win.text) setDelivery(win.text) }, [autoDel, win, delivery])
  const extras = { customer, description: desc, delivery, iva, ivaRate: IVA_RATE, project, lines, soloLineas: solo }
  const text = quoteMessage(business, costsFor(cfg, over, form.type), types, form, r, extras)
  const total = iva ? Math.round(price * (1 + IVA_RATE / 100)) : price
  // «Mi precio» se puso para otra cantidad o medidas: se avisa junto al precio (ajustado en proporción, a $50 cerrados).
  const drift = !solo && !!my?.sugCents && my.sugCents !== r0.priceCents
  const driftCents = my?.sugCents ? Math.max(5000, Math.round((my.cents * r0.priceCents) / my.sugCents / 5000) * 5000) : 0
  // Tu propio precio quedó por debajo de lo que te cuesta: se ve sin abrir nada.
  const under = canSeeCosts && !solo && !!my && r.priceCents < r.costCents
  const costos = sumaCostos(r, { project, lines, soloLineas: solo })
  const varios = solo || lines.length > 0 || project.length > 0
  const adv = suggestAdvance(total, cfg.anticipo, costos.materialCents)
  const advance = adv.cents

  // Todo lo que hay en pantalla, tal como se guarda.
  // La distancia de la obra antes de un mueble de precio fijo (sin flete): va en el borrador para no perderla al recargar.
  const [kmAntes, setKmAntes] = useState<string | undefined>(() => pick(d0, 'kmAntes', undefined))
  const borrador: QuoterDraft = { f, simple, desk, door, byMed, med, cutPrefs, withSketch, mat, sumMore, lines, customer, phone, desc, delivery, autoDel, iva, quoteId, board, tablas: tablasS, recep, picnic: pic, nido: nidoS, tapiz: tapizS, tarima: tarimaS, anuncio: anuncioS, base, baseSnap, serv, servSnap, parts, partsSnap, mine, sinFondo, soloKey, soloMoved, held, tv, propio, kmAntes }
  // Lo que llegó del asistente, la foto o la Biblioteca: qué se entendió y lo que había antes, por si se quiere regresar.
  // Si la guardada que estaba en pantalla ya no se abrió sola, lo que decía de ella tampoco: solo queda lo que siga a medias.
  const [ap0] = useState(() => {
    const a = loadApartado(business.id)
    if (params.get('q') && !peekQuoteInbox(business.id)) {
      // Se entró directo a una guardada: lo que había quedado a medias se aparta, no se encima.
      const p = loadQuoterDraft(business.id), t = soloApartadas([...(p.f && p.form && aMedias(p) ? [p] : []), ...apartadasDe(a?.tira)], a?.tira.origen)
      return t && { tira: t, sig: undefined }
    }
    if (!a || d0.f || peekQuoteInbox(business.id)) return a; const t = soloApartadas(apartadasDe(a.tira), a.tira.origen); return t && { tira: t, sig: '-' }
  })
  const [tira, setTira] = useState<Tira | undefined>(ap0?.tira)
  const tiraSig = useRef(ap0?.sig)
  const [movida, setMovida] = useState(false)
  const [buzon, setBuzon] = useState<string>()
  // Guarda el borrador cada vez que cambia algo.
  useEffect(() => {
    const draft = borrador
    // La entrega que se pone sola se mueve con la carga del taller: eso no cuenta como un cambio del dueño.
    const sig = stableKey(autoDel ? { ...draft, delivery: '' } : draft)
    if (cleanTick !== seenTick.current) { seenTick.current = cleanTick; savedSig.current = sig }
    clean.current = !!quoteId && sig === savedSig.current
    // `form`: el trabajo tal como se cotiza, para que el asistente sepa qué hay en pantalla. Recién abierto no hay nada.
    const guardado = saveQuoterDraft(business.id, { ...draft, tab: tab === 'costos' ? 'cotizar' : tab, clean: clean.current, form: pristine && !lines.length ? undefined : form })
    // El buzón se vacía hasta que lo que traía ya quedó en el borrador: recargar no lo pierde ni lo repite.
    if (buzon && guardado) { clearQuoteInbox(business.id, buzon); setBuzon(undefined) }
    if (tira && tiraSig.current === undefined) { tiraSig.current = sig; saveApartado(business.id, { tira, sig }) }
    setMovida(!!tira && sig !== tiraSig.current)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business.id, tab, f, simple, desk, door, byMed, med, cutPrefs, withSketch, mat, sumMore, lines, customer, phone, desc, delivery, autoDel, iva, quoteId, board, tablasS, recep, pic, nidoS, tapizS, tarimaS, anuncioS, base, baseSnap, serv, servSnap, parts, partsSnap, mine, sinFondo, soloKey, soloMoved, held, tv, propio, kmAntes, cleanTick, buzon, tira, pristine])

  // Abrir una cotización guardada (?q=id) para verla o cambiarla.
  // El cotizador se queda abierto aunque estés en otra pestaña: solo lee la dirección cuando de verdad estás aquí.
  const here = useLocation().pathname === '/cotizador'
  const openId = here ? params.get('q') : null
  const wantCosts = here && !!params.get('costos')
  const lugar = useLocation().key
  const wasHere = useRef(here)
  const lastOpen = useRef<string | null>(null)
  const cargado = useRef<string>(undefined)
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
    if (clean.current) newQuote()
    // Lo que se está armando toma los precios de hoy (pudieron cambiar en el otro teléfono); lo guardado se respeta.
    else if (!quoteId && business.quoter?.extras) {
      const px = business.quoter.extras
      setPicRaw((s) => ({ ...s, ...px.picnic })); setTapizRaw((s) => ({ ...s, ...px.tapiz })); setTarimaRaw((s) => ({ ...s, ...px.tarima })); setAnuncioRaw((s) => ({ ...s, ...px.anuncio }))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, openId, lugar])
  useEffect(() => { if (wantCosts && canSeeCosts) setTab('costos') }, [wantCosts, canSeeCosts])
  // Si el borrador apuntaba a una cotización que ya se borró, se vuelve una nueva (no se pierde lo escrito).
  useEffect(() => {
    if (!quoteId) return
    let alive = true
    void getQuote(quoteId).then((q) => { if (alive && !q) setQuoteId(undefined) })
    return () => { alive = false }
  }, [quoteId])
  /** Pone en pantalla una cotización guardada. */
  async function abrir(id: string) {
      // Lo que estaba a medias se aparta, junto con lo que ya estuviera apartado.
      const ahora = antesDe()
      const q = await getQuote(id)
      if (!q?.quoter) return
      dejar([...(aMedias(ahora) ? [ahora] : []), ...apartadasDe(tira)])
      const s = q.quoter
      // Lo que se le cambió a mano (artículos, precios, descuentos) también llega.
      const g = abrirGuardada(business, q, await getQuoteItems(q.id))
      const c = await getContact(q.contactId)
      // Material y horas del mueble como salen hoy (más sus extras); el precio guardado se respeta aparte (`held`).
      const now = s.base ? { ...todayBase(cfg, { ...s, base: s.base }, over), parts: undefined } : s.parts?.length ? todayParts(cfg, { ...s, parts: s.parts }, over) : { xmat: s.xmat, xhrs: s.xhrs, parts: undefined }
      const was = g.sinPantalla ? undefined : savedPrice(business, q, g.lines, g.more)
      // La de puras líneas trae el flete en sus productos: se enseña la distancia con que se hicieron.
      const km = g.sinPantalla ? Math.max(s.km, ...g.lines.map((l) => l.form.km || 0)) : s.km
      setF({ type: s.type, q: String(s.q), km: String(km), suave: s.suave, pint: s.pint, cub: s.cub, xmat: String(now.xmat), xhrs: String(now.xhrs) })
      setSinFondo(!!s.sinFondo)
      setKmAntes(s.kmAntes === undefined ? undefined : String(s.kmAntes))
      setTv(s.tv)
      setPropio(s.serv && s.std ? s.std : propioDe({ type: s.type, base: s.base, serv: s.serv, parts: now.parts, xmat: now.xmat, xhrs: now.xhrs }, costsFor(cfg, over, 'otro'), servConf))
      setMine(s.mine ? { key: learnKey(s), cents: was?.mainCents ?? s.mine.cents, extras: s.mine.extras ?? [], sugCents: s.mine.sugCents } : undefined)
      setWithSketch(!!s.sketch)
      setMat(s.mat ?? '')
      setSumMore(s.sumMore !== false)
      setLines(g.lines)
      setCutPrefs(s.cut ? { grosor: s.cut.spec.grosor, girar: s.cut.girar, more: g.more } : undefined)
      restoreSpecs(s)
      setByMed(!!s.med || !(s.type in MEASURED_KIND))
      setCustomer(c && !sinNombrePropio(c.name) ? c.name : '')
      setPhone(c?.phone ?? '')
      setDesc(s.desc)
      setDelivery(s.delivery)
      // Si la entrega se puso sola, sigue al día con la carga del taller; si la escribió el dueño, se respeta.
      setAutoDel(!!s.deliveryAuto)
      setIva(q.taxRate > 0)
      setQuoteId(q.id)
      setCleanTick((n) => n + 1)
      setMsg(g.descuentoCents > 0 ? { ok: true, text: `Trae ${money(g.descuentoCents)} de descuento, ya restado del precio. Si cambias el mueble, sale con su precio completo.` } : undefined)
      setBaseSnap(s.base)
      if (s.base) setBase(s.base)
      setServSnap(s.serv)
      if (s.serv) setServ(s.serv)
      setPartsSnap(now.parts)
      setParts(now.parts ?? [])
      setSoloKey(g.sinPantalla ? '*' : null)
      // Con «Mi precio» el total ya es el del dueño: lo que se respeta es el sugerido de entonces.
      setHeld(!was ? undefined : !s.mine ? { key: '*', cents: was.cents } : s.mine.sugCents ? { key: '*', cents: s.mine.sugCents + was.projectCents } : undefined)
      setTab('cotizar')
  }

  /** Pone un borrador completo en pantalla; lo que no trae queda como recién abierto. */
  function ponerBorrador(d: QuoterDraft) {
    const px = business.quoter?.extras ?? px0
    setF(pick(d, 'f', { ...F0, type: DEFAULT_FORM.type, km: String(DEFAULT_FORM.km) }))
    setSimple(pick(d, 'simple', SIMPLE_0)); setDesk(pick(d, 'desk', DESK_0)); setDoor(pick(d, 'door', DOOR_0))
    setByMed(pick(d, 'byMed', true)); setMed(d.med ? (d.med as MedForm) : MED_0())
    setCutPrefs(pick(d, 'cutPrefs', undefined)); setWithSketch(pick(d, 'withSketch', false)); setMat(pick(d, 'mat', '')); setSumMore(pick(d, 'sumMore', true)); setLines(pick<QLine[]>(d, 'lines', []))
    setSoloKeyRaw(pick<string | null>(d, 'soloKey', null)); setSoloMoved(pick(d, 'soloMoved', undefined)); setHeld(pick(d, 'held', undefined)); setMine(pick(d, 'mine', undefined))
    setCustomer(pick(d, 'customer', '')); setPhone(pick(d, 'phone', '')); setDesc(pick(d, 'desc', '')); setDelivery(pick(d, 'delivery', '2 a 3 semanas')); setAutoDel(pick(d, 'autoDel', true)); setIva(pick(d, 'iva', false)); setQuoteId(pick(d, 'quoteId', undefined))
    setBoard(pick(d, 'board', DEFAULT_BOARD)); setTablas(pick(d, 'tablas', DEFAULT_TABLAS)); setRecep(pick(d, 'recep', DEFAULT_RECEPTION)); setNido(pick(d, 'nido', DEFAULT_BASE))
    setPicRaw(startSpec(d, 'picnic', DEFAULT_PICNIC, px.picnic)); setTapizRaw(startSpec(d, 'tapiz', DEFAULT_TAPIZ, px.tapiz)); setTarimaRaw(startSpec(d, 'tarima', DEFAULT_TARIMA, px.tarima)); setAnuncioRaw(startSpec(d, 'anuncio', DEFAULT_ANUNCIO, px.anuncio))
    setTv(tvDe(d)); setPropio(propioDeBorrador(d, cfg, servConf))
    setBase(baseDe(d, cfg)); setBaseSnap(pick(d, 'baseSnap', undefined))
    if (d.serv) setServ(d.serv as ServState)
    setServSnap(pick(d, 'servSnap', undefined)); setParts(pick<Part[]>(d, 'parts', [])); setPartsSnap(pick(d, 'partsSnap', undefined)); setSinFondo(pick(d, 'sinFondo', false))
    setKmAntes(pick(d, 'kmAntes', undefined))
    setBasesKey((n) => n + 1)
    setMsg(undefined)
  }

  /** Los productos que suma el precio de ahora, con el que está en pantalla al final. */
  const todoAhora = (): QLine[] => (solo || (pristine && !lines.length) ? lines : [...lines, ...enPantalla()])
  /** Lo de pantalla como productos: el mueble con su precio y, en su mismo grupo, los demás de su proyecto. */
  function enPantalla(): QLine[] {
    const main = conId({ ...lineOf(cfg, types, form, mats, over), priceCents: r.priceCents })
    return [main, ...projectLines(cfg, types, form, project, mats, over).map((l) => conId(l, main.id))]
  }
  /** Lo de ahora, para poder regresar a ello tal cual. */
  const antesDe = (): QuoterDraft => ({ ...borrador, tab: tab === 'costos' || tab === 'biblioteca' ? 'cotizar' : tab, clean: clean.current, vacio: pristine && !lines.length && ![customer, phone, desc].some((t) => t.trim()), intacta: !!tira && !movida && !tocada(tira) && tira.modo !== 'agregado' && DE_UN_TOQUE.includes(tira.origen), resumen: `${solo ? lines.map((l) => l.name).join(', ') : [...lines.map((l) => l.name), shownName].join(', ')} · ${money(total)}` })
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
  function cargar(x: QuoteInbox, ps: Product[] = products): void {
    const hoy: Hoy = { draft: antesDe(), form, todo: todoAhora(), vacio: pristine && !lines.length, solo, recienPuesto: tira?.origen === 'biblioteca' && !movida }
    const { draft, tira: t } = entrar(x, hoy, business, ps)
    if (!draft.phone && draft.customer) { const c = customers.find((k) => k.name.localeCompare(String(draft.customer).trim(), 'es', { sensitivity: 'base' }) === 0); if (c?.phone) draft.phone = c.phone }
    ponerBorrador(draft)
    // Con una guardada sin cambios en pantalla, lo que se quitó es solo para «Deshacer»: ya está en Cotizaciones. Las que siguen a medias se quedan apartadas.
    ponerTira(conApartadas(t, tira))
    setBuzon(x.id)
    setTab('cotizar')
    if (params.get('q')) setParams({}, { replace: true })
    window.scrollTo({ top: 0 })
  }
  /** Lo que llega desde esta misma pantalla (foto o Biblioteca). */
  const cargarAqui = (x: Omit<QuoteInbox, 'v' | 'id' | 'at'>) => cargar({ ...x, v: 1, id: crypto.randomUUID(), at: new Date().toISOString() })
  /** Regresa un paso: la última respuesta, o todo como estaba antes de lo que llegó. Lo que esté a medias se aparta, no se borra. */
  function deshacer() {
    if (!tira) return
    const p = pasoAtras(tira), a = p.draft, ahora = antesDe()
    ponerBorrador(a)
    if (a.clean) setCleanTick((n) => n + 1)
    setTab(a.tab === 'servicios' || a.tab === 'despiece' ? a.tab : 'cotizar')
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
    ponerBorrador(juntarConAnterior(tira.antes, todo, business))
    ponerTira({ ...mudarPantalla(tira, solo ? '' : todo[lines.length]?.id), modo: 'agregado', nota: undefined, antes: ahora, previa: { draft: ahora, tira, movida } })
  }
  /** Un botón de las preguntas: cambia el mueble al que se refiere (el de pantalla o uno de la lista). */
  function responder(i: number, cambios: FichaCambio[]) {
    const c = tira && contestar(tira, i, cambios, antesDe(), solo ? undefined : form, movida, business)
    if (!c) return
    if (c.form) ponerBorrador({ ...borrador, ...draftDeForm(c.form), tv, propio: propio && propioDe(c.form, cfg, servConf), mine: undefined })
    else setLines(c.lines!)
    ponerTira(c.tira)
  }

  /** Pone en pantalla las medidas y opciones de un mueble guardado (cotización o «mueble de siempre»), sea del tipo que sea. */
  function restoreSpecs(saved: Pick<QuoterForm, 'med' | 'simple' | 'board' | 'tablas' | 'recep' | 'picnic' | 'nido' | 'tapiz' | 'tarima' | 'anuncio' | 'door' | 'desk'>) {
    const m = fillSpecs(saved)
    if (m.med) setMed(medForm(m.med))
    if (m.simple) setSimple(Object.fromEntries(Object.entries(m.simple).map(([k, v]) => [k, String(v)])) as Record<keyof typeof DEFAULT_SIMPLE, string>)
    if (m.board) setBoard(m.board)
    if (m.tablas) setTablas(m.tablas)
    if (m.recep) setRecep(m.recep)
    if (m.picnic) setPicRaw(m.picnic)
    if (m.nido) setNido(m.nido)
    if (m.tapiz) setTapizRaw(m.tapiz)
    if (m.tarima) setTarimaRaw(m.tarima)
    if (m.anuncio) setAnuncioRaw(m.anuncio)
    setDoor(m.door ? { ancho: m.door.ancho ? String(m.door.ancho) : '', alto: m.door.alto ? String(m.door.alto) : '' } : { ancho: '', alto: '' })
    if (m.desk) setDesk({ largo: String(m.desk.largo), fondo: String(m.desk.fondo), alto: String(m.desk.alto), cajones: String(m.desk.cajones), enL: !!m.desk.retorno, retorno: String(m.desk.retorno || 120) })
  }

  /** Todo como recién abierto. */
  function newQuote() {
    soltarTira()
    ponerBorrador({})
    setTab('cotizar')
    if (openId) setParams({}, { replace: true })
  }

  /** La distancia de la obra: si un mueble de precio fijo la quitó y nadie la movió, vuelve la que estaba. */
  const kmObra = () => { const k = kmSiguiente({ km: num(f.km), kmAntes: kmAntes === undefined ? undefined : num(kmAntes), base: solo ? undefined : baseSnap, soloLineas: solo }, lines); setKmAntes(undefined); return k === undefined ? f.km : String(k) }
  /** Cambia la distancia. Si la cotización lleva solo productos ya agregados, se mueve su flete (sin agregar otro mueble). */
  function changeKm(km: string) {
    // Un 0 escrito a mano se respeta en el siguiente mueble.
    setKmAntes(km.trim() && num(km) === 0 ? '0' : undefined)
    setF({ ...f, km })
    if (solo && num(km) > 0) setLines(linesWithKm(cfg, types, lines, num(km), mats, over))
  }

  /** Pasa a la lista lo que está en pantalla, con los demás muebles de su proyecto, y deja de cobrarlo aparte. */
  function addCurrent() {
    const todo = enPantalla(), more = todo.slice(1)
    setLines([...lines, ...todo])
    mudar(todo[0].id)
    if (more.length && cutPrefs) setCutPrefs({ ...cutPrefs, more: [] })
    setSoloKey(soloNow)
    setMsg({ ok: true, text: more.length ? `${shownName} y ${more.length === 1 ? 'el otro mueble' : `los otros ${more.length} muebles`} del proyecto quedaron en la cotización (${money(r.priceCents + more.reduce((a, l) => a + l.priceCents, 0))}). Ahora elige arriba el siguiente producto.` : `${shownName} quedó en la cotización (${money(r.priceCents)}). Ahora elige arriba el siguiente producto.` })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  /** Guarda la cotización. Con `envio`, WhatsApp ya se abrió con el mismo toque (es un enlace): aquí solo se guarda a la par. */
  async function save(o: { envio?: boolean } = {}) {
    // Dos toques seguidos no guardan dos cotizaciones.
    if (guardando.current) return
    guardando.current = true
    setBusy(true)
    setMsg(undefined)
    try {
      const q = await saveQuoterQuote(business, form, { ...extras, sinNombre: true, phone, quoteId, cutPrefs, sketch: withSketch, sumMore, propio, ...(kmAntes !== undefined && { kmAntes: num(kmAntes) }), myPriceCents: my?.cents, myExtras: my?.extras, heldCents, ...(autoDel && win && delivery === win.text && { deliveryWin: win }) })
      setQuoteId(q.id)
      // Se borró el nombre pero la cotización sigue siendo de su cliente: se enseña quién es.
      if (!customer.trim() || sinNombrePropio(customer)) { const c = await getContact(q.contactId); if (c) { if (!sinNombrePropio(c.name)) setCustomer(c.name); else if (customer.trim()) setCustomer(''); if (c.phone && !phone.trim()) setPhone(c.phone) } }
      setHeld(solo ? undefined : { key: heldKey, cents: r0.priceCents + project.reduce((n, e) => n + e.result.priceCents, 0) })
      haptic()
      setCleanTick((n) => n + 1)
      // Ya quedó guardada: la tira deja de hablar de ella y solo sigue lo que esté a medias.
      soltarTira()
      setMsg({ ok: true, text: `${quoteId ? 'Cotización actualizada.' : o.envio ? 'Guardada en Cotizaciones.' : 'Cotización guardada en Cotizaciones.'}${q.quoter?.cut ? ' Lleva su despiece.' : ''}` })
    } catch (err) {
      const why = err instanceof Error ? err.message : 'No se pudo guardar'
      setMsg({ ok: false, text: o.envio ? `El mensaje se abrió en WhatsApp, pero la cotización no se guardó: ${why}. Lo que llevas sigue aquí.` : why })
    }
    guardando.current = false
    setBusy(false)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMsg({ ok: true, text: 'Texto copiado.' })
    } catch {
      setMsg({ ok: false, text: 'No se pudo copiar. Usa el botón de WhatsApp.' })
    }
  }

  const bars: [string, number][] = [['Material', r.materialCents], ['Tu sueldo', r.laborCents], ['Taller y gasolina', r.shopCents], ['Ganancia', r.profitCents]]
  const topBar = Math.max(1, ...bars.map(([, v]) => v))

  // Un «mueble de siempre» cambia solo el mueble que se arma: los productos ya agregados, el cliente y la entrega se quedan.
  const applyTemplate = (state: unknown) => {
    const todo = todoAhora()
    const p = ponerPlantilla(antesDe(), todo, draftDePlantilla(state, cfg, kmObra(), servConf), (state as { desc?: string }).desc)
    if (p.aparta) dejar([p.aparta, ...apartadasDe(tira)])
    else mudar(p.suma && !solo ? todo[lines.length]?.id : undefined)
    ponerBorrador(p.draft)
    setMsg({ ok: true, text: p.suma ? 'Listo: es un producto más de esta cotización. Revisa las medidas.' : 'Plantilla puesta: revisa las medidas y pon el cliente.' })
  }
  // La barra / desayunador se cotiza con su mueble de Bases (cubierta de 60, base a elegir y repisero).
  const pickType = (v: string) => {
    if (v === 'barra') return openBase('barra')
    if (v.startsWith('srv:')) { const sv = serviceOf(v.slice(4)); setServ({ key: sv.key, values: serviceDefaults(sv) }); setBasesKey((k) => k + 1); setTab('servicios'); return }
    const desk = (hasDesk && v === DESK_KEY) || (hasSimple && v === SIMPLE_KEY) || v === PICNIC_KEY || v === NIDO_KEY || v === TAPIZ_KEY || v === TARIMA_KEY || v === ANUNCIO_KEY || v === TABLAS_KEY
    const kind = desk ? undefined : MEASURED_KIND[v]
    // Mueble nuevo = opciones como recién abierto: nada del anterior (cubierta, pintado, fondo, extras, cantidad) se arrastra.
    setF(nextF({ ...f, km: kmObra() }, v))
    mudar()
    setTv(3); setPropio(undefined); setMat('')
    setSinFondo(false)
    setSoloKey(null)
    if (baseSnap || servSnap || partsSnap) { setBaseSnap(undefined); setServSnap(undefined); setPartsSnap(undefined); setDesc(''); setMsg(undefined) }
    if (kind) setMed(medForm(DEFAULT_SPECS[kind]))
  }
  // Muebles de Bases que se eligen desde aquí: se cotizan aquí mismo con su despiece exacto (medidas bajo el selector).
  // El nombre y las medidas (en cm) ya salen solos en el mensaje: la descripción queda libre para lo que escriba el dueño.
  const applyBase = (st0: BaseState, more: Partial<typeof f> = {}, nuevo = false) => {
    // Uno nuevo lleva las piezas corregidas y empieza sin extras; al que ya estaba se le respetan los dos.
    const st = nuevo ? sellarBase(st0, 3) : st0
    const br = calcBase(st, cfg), suyo = { mat: br.material, hrs: br.hours }
    if (nuevo) { mudar(); setTv(3); setMat('') }
    setPropio(suyo); setBase(st); setBaseSnap(st); setServSnap(undefined); setPartsSnap(undefined)
    setDesc((d) => (baseSnap && d === baseTitle(baseSnap) ? '' : d))
    setSinFondo(false); setSoloKey(null)
    setF({ ...f, type: 'otro', q: '1', ...conExtras(suyo, nuevo ? { mat: 0, hrs: 0 } : extra), pint: false, cub: false, suave: st.opts.suave, ...more })
  }
  const sinFlete = () => { if (num(f.km) > 0) setKmAntes(f.km); return '0' }
  const openBase = (key: string) => { const t = TEMPLATES.find((x) => x.key === key); if (!t) return; if (NOT_INLINE.includes(key)) { applyBase({ ...initialBase(cfg), key, values: defaultValues(t), opts: { ...defaultOpts(cfg, t), cubierta: key === 'cocina' }, ...(key === 'cocina' && { kitchen: structuredClone(DEFAULT_KITCHEN) }) }, { km: kmObra() }, true); setDesc(''); setMsg({ ok: true, text: `Listo: «${t.name}» ya tiene precio con las medidas normales. Ábrela para acomodar sus módulos.` }); return } applyBase({ ...initialBase(cfg), key, values: defaultValues(t), opts: defaultOpts(cfg, t) }, { km: t.ref ? sinFlete() : kmObra() }, true); setDesc(''); setMsg({ ok: true, text: t.ref ? `Listo: «${t.name}» con tu precio de referencia ($${t.ref.pesos.toLocaleString('es-MX')}), sin flete. Cambia medidas o cajones y el precio se ajusta en proporción.` : `Listo: «${t.name}» ya tiene precio. Cambia las medidas si hace falta, escribe el cliente y guárdala.` }) }
  /** Lo guardado de antes se arma como siempre hasta que el dueño pide las piezas corregidas. El precio no se mueve. */
  function usarCorregidas() {
    const g = sellar(form)
    setTv(2)
    if (g.base) { setBaseSnap(g.base); setBase(g.base) }
    if (g.parts) { setPartsSnap(g.parts); setParts(g.parts) }
    setLines(lines.map((l) => ({ ...l, form: sellar(l.form) })))
    setMsg({ ok: true, text: 'Listo: ya usa las piezas corregidas. El precio es el mismo; guárdala para que se queden.' })
  }
  // Si el taller ya marcó piezas de esta obra, sus piezas no se cambian.
  const conMarcas = useMemo(() => hasMarks(quoteId ? allQuotes?.find((q) => q.id === quoteId)?.job : undefined), [quoteId, allQuotes])
  const corregir = useMemo(() => { if (conMarcas) return []; try { return [...new Set([...(solo || form.tv ? [] : fixNotes(form)), ...lines.flatMap((l) => (l.form.tv ? [] : fixNotes(l.form)))])] } catch { return [] } }, [formKey, lines, solo, conMarcas]) // eslint-disable-line react-hooks/exhaustive-deps
  const grandes = useMemo(() => (shop.source === 'propuesto' ? [] : noCaben(cfg, shop.pieces, !lines.length && (form.base ? form.base.opts.veta : cutPrefs?.girar === false))), [cfg, shop, lines.length, formKey, cutPrefs]) // eslint-disable-line react-hooks/exhaustive-deps
  // El cierre suave de un mueble con despiece va en el propio mueble.
  const suaveBase = useMemo(() => { if (!baseSnap || f.type !== 'otro' || NOT_INLINE.includes(baseSnap.key)) return false; try { return calcBase(baseSnap, cfg).material !== calcBase({ ...baseSnap, opts: { ...baseSnap.opts, suave: !baseSnap.opts.suave } }, cfg).material } catch { return false } }, [baseSnap, f.type, cfg])
  /** Trabajo a ojo: solo lleva el material y las horas que se escriben. */
  const aOjo = f.type === 'otro' && !baseSnap && !servSnap && !partsSnap
  // El mueble de Bases que se cotiza aquí mismo (sin salir de Cotizar): sus medidas salen bajo el selector.
  const inlineInfo = (() => { if (!(f.type === 'otro' && baseSnap) || NOT_INLINE.includes(baseSnap.key)) return ''; try { const br = calcBase(baseSnap, cfg); const n = br.board.sheets.length; return `${Math.round(br.m2 * 100) / 100} m² de tablero en piezas · ${n} hoja${n === 1 ? '' : 's'}${br.porMetro ? ' · a tu precio por metro, mueble completo' : br.precio != null && !templateOf(baseSnap.key).lista && !templateOf(baseSnap.key).ref ? ` · a $${cfg.m2Precio.toLocaleString('es-MX')} el m², más herrajes y trabajo que pasen del ${cfg.m2Herr} %` : br.precio != null ? ' · precio amarrado a tu precio de lista' : ''}` } catch { return '' } })()
  const inlineT = f.type === 'otro' && baseSnap && !NOT_INLINE.includes(baseSnap.key) ? TEMPLATES.find((x) => x.key === baseSnap.key) : undefined
  // Todo lo que se puede cotizar, por familias y con su dibujo (lo rápido y lo de despiece exacto juntos, para encontrarlo a la primera).
  const famOf = (k: string, n: string) => { const x = `${k} ${n}`; return /cocina|alacena/i.test(x) ? 'Cocinas' : /cl[oó]set|ropero|vestidor/i.test(x) ? 'Clósets y roperos' : /tv/i.test(x) ? 'Muebles de TV' : /barra|isla|mostrador/i.test(x) ? 'Barras e islas' : /puerta/i.test(x) ? 'Puertas' : /escritorio/i.test(x) ? 'Escritorios' : /librero|repisa/i.test(x) ? 'Repisas y libreros' : /cama|bur[oó]/i.test(x) ? 'Recámaras y burós' : /ba[ñn]o/i.test(x) ? 'Baños' : 'Otros trabajos' }
  const pickAll: PickItem[] = [
    ...Object.entries(types).map(([k, t]) => ({ v: k, n: t.n, g: famOf(k, t.n), tag: k === 'cocina_inf' ? 'Parte de una cocina, por metro' : k === 'cocina_sup' ? 'Mueble suelto, por medidas o por metro' : k in MEASURED_KIND ? 'Rápido: por medidas o por metro' : `Rápido: por ${unitName(t.u)}`, alias: PICK_ALIAS[k] })),
    ...(hasDesk ? [{ v: DESK_KEY, n: 'Escritorio a la medida', g: 'Escritorios', tag: 'Rápido: por medidas' }] : []),
    ...Object.entries(BUILTIN_MEASURED).filter(([k]) => !(k in types)).map(([k, n]) => ({ v: k, n, g: famOf(k, n), tag: 'Rápido: por medidas' })),
    ...(hasSimple ? [{ v: SIMPLE_KEY, n: 'Clóset sencillo abierto (con tubos)', g: 'Clósets y roperos', tag: 'Rápido: por medidas', alias: 'ropero armario' }] : []),
    ...(hasRecep ? [{ v: RECEPTION_KEY, n: 'Barra de recepción (recta o en L)', g: 'Mostradores', tag: 'Con LED y lambrín a elegir', alias: 'mostrador recibidor negocio' }] : []),
    ...(!(NIDO_KEY in types) ? [{ v: NIDO_KEY, n: 'Base de cama (sencilla, con cajones o cama extra)', g: 'Recámaras y burós', tag: 'Por tamaño de colchón', alias: 'nido canguro' }] : []),
    ...(!(TABLAS_KEY in types) ? [{ v: TABLAS_KEY, n: 'Tablas de melamina a la medida', g: 'Cortes y tablas', tag: 'Por m², con canto', alias: 'despiece lista cortes repisas piezas sueltas' }] : []),
    ...(hasBoard ? [{ v: BOARD_KEY, n: 'Tabla de picar', g: 'Madera y tapizados', tag: 'Madera maciza, por cm²', alias: 'quesos servir parota' }] : []),
    ...(!(PICNIC_KEY in types) ? [{ v: PICNIC_KEY, n: 'Mesa de picnic de madera', g: 'Madera y tapizados', tag: 'Por personas', alias: 'jardin banca' }] : []),
    ...(!(ANUNCIO_KEY in types) ? [{ v: ANUNCIO_KEY, n: 'Anuncios y logos con luz LED', g: 'Anuncios', tag: 'Por pieza', alias: 'letrero letras 3d rotulo neon caja de luz acrilico logo led anuncio luminoso' }] : []),
    ...(!(TARIMA_KEY in types) ? [{ v: TARIMA_KEY, n: 'Muebles de tarima (bancas, mesas, jardineras)', g: 'Madera y tapizados', tag: 'Por pieza', alias: 'pallet palet' }] : []),
    ...(!(TAPIZ_KEY in types) ? [{ v: TAPIZ_KEY, n: 'Sillas, bancas, sillones y cabeceras tapizadas', g: 'Madera y tapizados', tag: 'Madera sólida y tela', alias: 'sofa sala comedor' }] : []),
    { v: 'srv:espejo', n: 'Espejo a la medida', g: 'Otros trabajos', tag: 'Por cm²', alias: 'vidrio luna cristal baño tocador' },
    ...TEMPLATES.filter((x) => !BASE_DUPES.includes(x.key)).map((x) => ({ v: `base:${x.key}`, n: x.name, g: x.group as string, tag: x.key === 'cocina' ? 'Cocina completa, por metro' : x.group === 'Cocinas' ? 'Mueble suelto, por despiece' : 'Con despiece exacto', alias: PICK_ALIAS[x.key] })),
  ]
  const pickOrder = ['Lo que más cotizas', ...GROUPS, 'Cortes y tablas', 'Madera y tapizados', 'Anuncios', 'Otros trabajos'] as string[]
  // Arriba, lo que más ha cotizado (de sus cotizaciones guardadas).
  const usedCount = new Map<string, number>()
  for (const q of saved) if (q.quoter) { const k = learnKey(q.quoter); usedCount.set(k, (usedCount.get(k) ?? 0) + 1) }
  const mostUsed = [...usedCount].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => pickAll.find((i) => i.v === k)).filter((i): i is PickItem => !!i).map((i) => ({ ...i, g: 'Lo que más cotizas' }))
  const pickItems = [...mostUsed, ...pickAll].sort((a, b) => pickOrder.indexOf(a.g) - pickOrder.indexOf(b.g))
  // El mismo mueble en cada material, para compararlos y mandarlos como opciones.
  const compareOpts = (isNido
                    ? (Object.keys(NIDO_MATERIAL) as NidoMaterial[]).map((m) => ({ key: m, name: NIDO_MATERIAL[m], on: (nidoS.material ?? 'melamina') === m, cents: calcQuote(cfg, types, { ...form, nido: { ...nidoS, material: m } }, mats, over).priceCents, pick: () => setNido({ ...nidoS, material: m }) }))
                    : ['', ...mats.map((m) => m.n)].map((n) => ({ key: n, name: n || 'Melamina de siempre', on: (form.mat ?? '') === n, cents: calcQuote(cfg, types, { ...form, mat: n || undefined, ...(/mdf/i.test(n) && { pint: true }) }, mats, over).priceCents, pick: () => { setMat(n); if (/mdf/i.test(n) && !f.pint) setF({ ...f, pint: true }) } })))

  // Cada opción se manda como el total completo de la cotización con ese material (los demás productos, IVA y «Mi precio» incluidos); primero la que ya está cotizada.
  const onCents = compareOpts.find((o) => o.on)?.cents ?? r0.priceCents
  const optionTotals = [...compareOpts].sort((x, y) => Number(y.on) - Number(x.on) || x.cents - y.cents).slice(0, 4).map((o) => { const sub = price + (o.on ? 0 : o.cents - onCents); return { name: o.name, priceCents: iva ? Math.round(sub * (1 + IVA_RATE / 100)) : sub, desc: '' } })

  /** Se cuenta entero (piezas o juegos), no por metro. */
  const counted = ['pieza', 'juego'].includes(unitName(type.u))
  const priceCard = (
    <PriceCard foot={<StepBar />} short={<><strong className={under ? 'quoter-big under' : 'quoter-big'}>{miss ? '—' : money(total)}</strong><small className={miss ? 'quoter-miss' : under ? 'quoter-under' : 'muted'}>{miss ?? (under ? 'Debajo de tu costo' : `${Math.round(quoteHours)} h de trabajo`)}</small></>}>
      <small className="muted">{my && !solo ? (quoteId ? 'Cotización guardada · tu precio' : 'Tu precio') : quoteId ? 'Cotización guardada · precio sugerido' : 'Precio sugerido'}</small>
      <strong className={under ? 'quoter-big under' : 'quoter-big'}>{miss ? '—' : money(total)}</strong>
      {miss && <small className="quoter-miss" role="alert">{miss}</small>}
      {under && !miss && <small className="quoter-under">Debajo de tu costo ({money(r.costCents)})</small>}
      {!miss && <small className="muted">
        {iva ? `${money(price)} + IVA ${IVA_RATE} % · ` : ''}
        {solo ? (lines.length > 1 ? `${lines.length} productos · ` : '') : lines.length ? `${lines.length + 1 + project.length} productos · ` : project.length ? `${project.length + 1} muebles · ` : form.q > 0 ? `${money(Math.round(r.priceCents / form.q))} por ${unitName(type.u)} · ` : ''}{Math.round(quoteHours)} h de trabajo
      </small>}
      {!miss && !solo && form.tv === 3 && form.base?.key === 'cocina' && <small className="muted">{form.base.opts.cubierta ? 'Incluye bajos, alacenas y cubierta' : 'Incluye bajos y alacenas; no incluye cubierta'}</small>}
    </PriceCard>
  )

  return (
    <>
      <section className="row-between">
        <h1>Cotizador <Hint title="Cotizador">Elige el mueble, pon medidas y el precio sale solo arriba. «Servicios» suma instalaciones y trabajos que no son mueble; «Lista de cortes» te da las piezas; en «Mis costos» pones lo que te cuesta el material y tu hora.</Hint></h1>
        <Link to="/cotizaciones" className="btn ghost small">Cotizaciones</Link>
      </section>
      <div className="inline-links one-row"><span className="muted">También:</span><Link to="/casa" className="chip chip-ic"><HomeIcon aria-hidden />Casa completa</Link><Link to="/disenar" className="chip chip-ic"><Box aria-hidden />Mueble 3D</Link><Link to="/cocina-3d" className="chip chip-ic"><CookingPot aria-hidden />Cocina 3D</Link><Link to="/cortes" className="chip chip-ic"><Scissors aria-hidden />Lista de cortes</Link></div>
      <div className="tabs tabs-5" role="tablist" aria-label="Cotizador">
        <button type="button" role="tab" aria-selected={tab === 'cotizar'} className={`tab-btn ${tab === 'cotizar' ? 'on' : ''}`} onClick={() => setTab('cotizar')}>Cotizar</button>
        <button type="button" role="tab" aria-selected={tab === 'biblioteca'} className={`tab-btn ${tab === 'biblioteca' ? 'on' : ''}`} onClick={() => setTab('biblioteca')}>Biblioteca</button>
        <button type="button" role="tab" aria-selected={tab === 'bases'} className={`tab-btn ${tab === 'bases' ? 'on' : ''}`} onClick={() => setTab('bases')}>Bases</button>
        <button type="button" role="tab" aria-selected={tab === 'servicios'} className={`tab-btn ${tab === 'servicios' ? 'on' : ''}`} onClick={() => setTab('servicios')}>Servicios{parts.length ? ` (${parts.length})` : ''}</button>
        <button type="button" role="tab" aria-selected={tab === 'despiece'} className={`tab-btn ${tab === 'despiece' ? 'on' : ''}`} onClick={() => setTab('despiece')}>Despiece</button>
        {canSeeCosts && <button type="button" role="tab" aria-selected={tab === 'costos'} className={`tab-btn ${tab === 'costos' ? 'on' : ''}`} onClick={() => setTab('costos')}>Mis costos</button>}
        {canSeeCosts && <button type="button" role="tab" aria-selected={tab === 'aprendido'} className={`tab-btn ${tab === 'aprendido' ? 'on' : ''}`} onClick={() => setTab('aprendido')}>Aprendido</button>}
        <button type="button" role="tab" aria-selected={tab === 'guardadas'} className={`tab-btn ${tab === 'guardadas' ? 'on' : ''}`} onClick={() => setTab('guardadas')}>Guardadas ({saved.length})</button>
      </div>
      <p className="tab-help">{{ cotizar: 'Lo de todos los días: eliges el mueble, pones medidas y sale el precio.', biblioteca: 'Módulos listos: elige, ajusta la medida, arma el proyecto y sale el precio con el despiece de todo.', bases: 'El mismo mueble a detalle: plano, vista 3D, acomodo en hojas y lista de herrajes.', servicios: 'Trabajos que no son mueble (instalar, reparar, barnizar) y cotizaciones con varias partidas.', despiece: 'Las piezas a cortar del mueble que tienes puesto, con sus medidas y cantos.', costos: 'Tus precios de material, herrajes, sueldo y ganancia. De aquí sale todo lo demás.', guardadas: 'Las cotizaciones que hiciste aquí; toca una para abrirla y cambiarla.', aprendido: 'Lo que la app ha aprendido de tus cotizaciones y obras para atinarle mejor al precio.' }[tab as string] ?? ''}</p>

      {tab === 'cotizar' && tira && (
        <TiraEntrada tira={tiraDeAhora(tira, lines, solo ? undefined : r.priceCents, business.currency)} preguntas={preguntasVivas(tira, lines, solo ? undefined : shownName)} movida={movida} onCerrar={soltarTira} onDeshacer={deshacer} onRecuperar={recuperar} onBorrar={borrarApartada} onAgregar={agregarALaAnterior} onResponder={responder} />
      )}
      {(tab === 'cotizar' || tab === 'bases' || tab === 'servicios') && (
        <PhotoQuote business={business} products={products} onIntent={(i, g) => {
          const c = g.client
          cargarAqui({ accion: 'auto', origen: 'foto', items: [formDeIntent(i, business)], entendi: i.label, ...(c && { client: { ...(c.name && { nombre: c.name }), ...(c.phone && { telefono: c.phone }), ...(c.when && { cuando: c.when }), ...(c.address && { direccion: c.address }) } }) })
        }} />
      )}
      {tab === 'cotizar' && (
        <>
          <div className="quoter-cols">
          {!wide && priceCard}
          <div className="quoter-main">
          {!solo && r0.warn && <p className="notice warn" role="status">{r0.warn}</p>}
          {!solo && !my && quoteId && precioHoy !== precioDado && !miss && (
            <div className="note-box warn price-drift" role="status">
              <p>Se respeta el precio que ya le diste al cliente ({money(precioDado)}). Calculado hoy sale en <strong>{money(precioHoy)}</strong>.</p>
              <div className="price-drift-btns">
                <button type="button" className="btn ghost small" onClick={() => { setHeld(undefined); if (cutPrefs?.more?.length) setCutPrefs({ ...cutPrefs, more: sinCobrado(cutPrefs.more) }) }}>Usar el de hoy</button>
              </div>
            </div>
          )}
          {corregir.length > 0 && (
            <div className="note-box info price-drift" role="note">
              <div>
                <strong>Hay piezas corregidas para {lines.length ? 'estos muebles' : 'este mueble'}.</strong> Se armó con las medidas de antes. El precio no cambia.
                <details className="mini-fold"><summary>Ver qué cambia</summary><ul>{corregir.map((t) => <li key={t}>{t}</li>)}</ul></details>
              </div>
              <div className="price-drift-btns"><button type="button" className="btn ghost small" onClick={usarCorregidas}>Usar las piezas corregidas</button></div>
            </div>
          )}
          {drift && my && (
            <div className="note-box warn price-drift" role="status">
              <span>Tu precio ({money(my.cents)}) era para lo de antes. Ahora lo sugerido es <strong>{money(r0.priceCents)}</strong>.</span>
              <div className="price-drift-btns">
                <button type="button" className="btn ghost small" onClick={() => setMine({ ...my, cents: driftCents, sugCents: r0.priceCents })}>{driftCents >= my.cents ? 'Subirlo' : 'Bajarlo'} igual: {money(driftCents)}</button>
                <button type="button" className="btn ghost small" onClick={() => setMine(undefined)}>Usar el sugerido</button>
                <button type="button" className="btn ghost small" onClick={() => setMine({ ...my, sugCents: r0.priceCents })}>Dejar {money(my.cents)}</button>
              </div>
            </div>
          )}
          {canSeeCosts && pricesAgeDays(business) === undefined && (
            <p className="note-box warn" role="note">Estos precios salen con costos de ejemplo. Pon lo que tú pagas por hoja, herrajes y hora para que tu ganancia sea real. <button type="button" className="link" onClick={() => setTab('costos')}>Abrir «Mis costos»</button></p>
          )}

          <section className="card form">
            <h2 className="step-h" id="paso-1"><b>1</b>¿Qué vas a cotizar?</h2>
            <FurniturePicker value={form.base && pickAll.some((i) => i.v === `base:${form.base!.key}`) ? `base:${form.base.key}` : form.type} nombre={form.base?.key === DESIGN_KEY ? shownName : undefined} items={pickItems} onPick={(v) => (v.startsWith('base:') ? openBase(v.slice(5)) : pickType(v))} />
            {(templates.length > 0 || tplEdit) && (
              <div className="tpl">
                <div className="row-between"><strong>Mis muebles de siempre</strong>{templates.length > 0 && <button type="button" className="link" onClick={() => setTplEdit(!tplEdit)}>{tplEdit ? 'Listo' : 'Quitar'}</button>}</div>
                <div className="chips wrap">
                  {templates.map((t) => tplEdit
                    ? <button key={t.name} type="button" className="chip del" onClick={() => void removeTemplate(business, t.name)}>✕ {t.name}</button>
                    : <button key={t.name} type="button" className="chip" onClick={() => applyTemplate(t.state)}>{t.name}</button>)}
                </div>
              </div>
            )}
            <h2 className="step-h" id="paso-2"><b>2</b>Medidas y opciones</h2>
            {inlineT && baseSnap && (
              <>
                <div className="two fields">
                  {inlineT.fields.filter((fd) => fieldShown(fd, baseSnap.values)).map((fd) => (
                    <label key={fd.k} className={fieldWide(fd) ? 'wide' : undefined}>
                      <span>{fd.label}{fieldMm(fd) && <small className="muted"> (mm)</small>}</span>
                      {fd.choices ? (
                        <select value={baseSnap.values[fd.k] ?? fd.def} onChange={(e) => applyBase({ ...baseSnap, values: { ...baseSnap.values, [fd.k]: Number(e.target.value) } })}>
                          {fd.choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      ) : (
                        <LiveNum value={baseSnap.values[fd.k] ?? fd.def} inputMode="numeric" aria-invalid={inlineIssues[fd.k]?.level === 'error' || undefined} onChange={(n) => applyBase({ ...baseSnap, values: { ...baseSnap.values, [fd.k]: fieldCount(fd) ? Math.min(n, fd.max ?? MAX_COUNT) : n } })} />
                      )}
                      {inlineIssues[fd.k]
                        ? <small className={`hint ${inlineIssues[fd.k].level === 'error' ? 'error' : 'field-warn'}`} role={inlineIssues[fd.k].level === 'error' ? 'alert' : 'note'}>{inlineIssues[fd.k].text}</small>
                        : !fd.choices && fieldMm(fd) && (baseSnap.values[fd.k] ?? fd.def) > 0 && <small className="muted mm-eq">= {(baseSnap.values[fd.k] ?? fd.def) / 10} cm</small>}
                    </label>
                  ))}
                  <label>
                    ¿Cuántos iguales?
                    <LiveNum value={baseSnap.opts.iguales || 1} inputMode="numeric" onChange={(n) => applyBase({ ...baseSnap, opts: { ...baseSnap.opts, iguales: Math.max(1, Math.min(MAX_IGUALES, Math.round(n) || 1)) } })} />
                  </label>
                </div>
                {!!inlineT.presets?.length && (
                  <div className="chips wrap" role="group" aria-label="Medidas comunes">
                    {inlineT.presets.map((ps) => <button key={ps.name} type="button" className="chip" onClick={() => applyBase({ ...baseSnap, values: { ...baseSnap.values, ...ps.v } })}>{ps.name}</button>)}
                  </div>
                )}
                {inlineInfo && <small className="muted">{inlineInfo}</small>}
                {(() => { try { const [W, H, D] = inlineT.dims({ ...defaultValues(inlineT), ...baseSnap.values }); const bt = calcBase(baseSnap, cfg).built; return W > 0 && H > 0 ? <details className="mini-fold" open><summary>Dibujo con medidas</summary><Plan2D width={W} height={H} depth={D || 400} doors={bt.puertas} drawers={bt.cajones} front={bt.front} title={baseTitle(baseSnap)} business={business.name} customer={customer} /></details> : null } catch { return null } })()}
                {isVanity(baseSnap.key) && (() => { const sk = vanitySketch(baseSnap); return sk ? (
                  <>
                    <Sketch drawing={{ title: baseTitle(baseSnap), sketch: sk }} />
                    <label className="check"><input type="checkbox" checked={withSketch} onChange={(e) => setWithSketch(e.target.checked)} /><span>Incluir el boceto en la cotización (imagen y PDF)</span></label>
                  </>
                ) : null })()}
                <button type="button" className="btn ghost" onClick={() => { setBasesKey((n) => n + 1); setTab('bases') }}>Ver plano, 3D, despiece y más opciones</button>
              </>
            )}
            {form.base && NOT_INLINE.includes(form.base.key) && (
              <div className="desk-box">
                <strong>{shownName}</strong>
                <p className="muted">{baseTitle(form.base)}</p>
                <button type="button" className="btn ghost" onClick={() => { setBase(form.base!); setBasesKey((n) => n + 1); setTab('bases') }}>{form.base.key === 'cocina' ? 'Abrir sus módulos y medidas' : 'Abrir el diseño'}</button>
              </div>
            )}
            {form.serv && (
              <div className="desk-box">
                <strong>{serviceTitle(form.serv)}</strong>
                <button type="button" className="btn ghost" onClick={() => { setServ(form.serv!); setBasesKey((n) => n + 1); setTab('servicios') }}>Cambiar sus medidas</button>
              </div>
            )}
            {!!form.parts?.length && (
              <div className="desk-box">
                <strong>{form.parts.length} partidas</strong>
                <button type="button" className="btn ghost" onClick={() => setTab('servicios')}>Ver las partidas</button>
              </div>
            )}
            {medKind && !builtin && (
              <div className="seg" role="group" aria-label="Cómo cotizar">
                <button type="button" className={byMed ? 'on' : ''} aria-pressed={byMed} onClick={() => { setByMed(true); setF({ ...f, q: '1' }) }}>Por medidas</button>
                <button type="button" className={byMed ? '' : 'on'} aria-pressed={!byMed} onClick={() => { setByMed(false); setF({ ...f, q: String(Math.max(0.1, num(med.largo) / 100)) }) }}>Por metro lineal</button>
              </div>
            )}
            {isMed && medKind && (
              <>
                <MedFields kind={medKind} form={med} onChange={setMed} legend="Medidas del mueble" />
                <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">El material sale del despiece de estas medidas: melamina, fondo, bisagras o riel, correderas, jaladeras y tubos. Las piezas las ves en la pestaña «Despiece».</small></details>
              </>
            )}
            {isTablas && (() => {
              const tb = tablasCalc(tablasS, cfg, mats.find((m) => m.n === form.mat)?.hoja ?? cfg.hoja)
              const set = (i: number, patch: Partial<TablasSpec['tablas'][number]>) => setTablas({ tablas: tablasS.tablas.map((t, j) => (j === i ? { ...t, ...patch } : t)) })
              return (
                <fieldset className="desk-box tablas">
                  <legend>Tablas de melamina <small className="muted">(cm)</small></legend>
                  {tablasS.tablas.map((t, i) => (
                    <div key={i} className="tabla-row">
                      <label className="tabla-name">Nombre<input value={t.n} onChange={(e) => set(i, { n: e.target.value })} placeholder="Repisa" /></label>
                      <label>Largo<input value={t.largo || ''} onChange={(e) => set(i, { largo: num(e.target.value) })} inputMode="decimal" /></label>
                      <label>Ancho<input value={t.ancho || ''} onChange={(e) => set(i, { ancho: num(e.target.value) })} inputMode="decimal" /></label>
                      <label>Cuántas<input value={t.q || ''} onChange={(e) => set(i, { q: Math.round(num(e.target.value)) })} inputMode="numeric" /></label>
                      <label className="tabla-edge">Canto
                        <select value={t.e} onChange={(e) => set(i, { e: e.target.value })}>
                          {TABLA_EDGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </label>
                      {tablasS.tablas.length > 1 && <button type="button" className="icon-btn" aria-label={`Quitar ${t.n || 'tabla'}`} onClick={() => setTablas({ tablas: tablasS.tablas.filter((_, j) => j !== i) })}>✕</button>}
                    </div>
                  ))}
                  <button type="button" className="btn ghost small" onClick={() => setTablas({ tablas: [...tablasS.tablas, { n: 'Tabla', largo: 0, ancho: 0, q: 1, e: '----' }] })}>+ Otra medida</button>
                  <p className="note-box">{tb.piezas} {tb.piezas === 1 ? 'tabla' : 'tablas'} · {Math.round(tb.m2 * 100) / 100} m² de tablero{tb.cantoM ? ` · ${Math.round(tb.cantoM * 10) / 10} m de canto` : ''}. {cfg.m2Precio > 0 ? `Precio por m² (${money(cfg.m2Precio * 100)} el m², mínimo ${money(cfg.m2Min * 100)}), con corte y canto incluidos.` : 'Se cobra a costo + ganancia (no tienes precio por m² en Mis costos).'}</p>
                  <small className="muted">El despiece de la obra sale de esta lista, para cortarlo en Modo taller.</small>
                </fieldset>
              )
            })()}
            {isBoard && (
              <fieldset className="desk-box">
                <legend>Tabla de picar <small className="muted">(cm)</small></legend>
                <div className="chips wrap" role="group" aria-label="Madera">
                  {(Object.keys(BOARD_WOOD_LABEL) as BoardWood[]).map((w) => <button key={w} type="button" className={`chip ${board.madera === w ? 'on' : ''}`} aria-pressed={board.madera === w} onClick={() => setBoard({ ...board, madera: w })}>{BOARD_WOOD_LABEL[w]} <small>${w === 'parota' ? cfg.tablaParota : w === 'cedro' ? cfg.tablaCedro : cfg.tablaPino}/cm²</small></button>)}
                </div>
                <div className="two">
                  <label>Ancho<input value={board.ancho || ''} onChange={(e) => setBoard({ ...board, ancho: num(e.target.value) })} inputMode="decimal" /></label>
                  <label>Largo<input value={board.largo || ''} onChange={(e) => setBoard({ ...board, largo: num(e.target.value) })} inputMode="decimal" /></label>
                </div>
                <label className="check"><input type="checkbox" checked={board.redonda} onChange={(e) => setBoard({ ...board, redonda: e.target.checked })} /><span>Redonda (suma {cfg.tablaRedonda} %)</span></label>
                <label className="check"><input type="checkbox" checked={board.mango} onChange={(e) => setBoard({ ...board, mango: e.target.checked })} /><span>Con mango</span></label>
                {board.mango && <label>Largo del mango<input value={board.mangoLargo || ''} onChange={(e) => setBoard({ ...board, mangoLargo: num(e.target.value) })} inputMode="decimal" /></label>}
                <p className="note-box">{board.ancho} × {board.largo + (board.mango ? board.mangoLargo : 0)} cm = {Math.round(board.ancho * (board.largo + (board.mango ? board.mangoLargo : 0)))} cm² × ${board.madera === 'parota' ? cfg.tablaParota : board.madera === 'cedro' ? cfg.tablaCedro : cfg.tablaPino}{board.redonda ? ` + ${cfg.tablaRedonda} %` : ''} = <strong>{money(boardUnitCents(cfg, board))}</strong> cada una{r.wholesalePct ? <><br />Mayoreo ({form.q} piezas): −{r.wholesalePct} % → <strong>{money(r.perUnitCents)}</strong> cada una</> : null}</p>
                <small className="muted">Mayoreo: desde {cfg.may1Q} piezas −{cfg.may1Pct} %, desde {cfg.may2Q} −{cfg.may2Pct} %, desde {cfg.may3Q} −{cfg.may3Pct} %.</small>
                <small className="muted">Los precios por cm² y el % de las redondas se cambian en «Mis costos».</small>
              </fieldset>
            )}
            {isNido && <NidoFields spec={nidoS} onChange={setNido} cfg={cfg} />}
            {isAnuncio && <AnuncioFields spec={anuncioS} onChange={setAnuncio} currency={business.currency} showCosts={canSeeCosts} />}
            {isTarima && <TarimaFields spec={tarimaS} onChange={setTarima} cfg={cfg} currency={business.currency} showCosts={canSeeCosts} />}
            {isTapiz0 && <TapizFields spec={tapizS} onChange={setTapiz} cfg={cfg} currency={business.currency} showCosts={canSeeCosts} />}
            {isPicnic && <PicnicFields spec={pic} onChange={setPic} currency={business.currency} showCosts={canSeeCosts} />}
            {isRecep && (() => {
              const b = calcBase(receptionState(recep, cfg, num(f.q), f.suave), cfg)
              const n = (k: keyof ReceptionSpec) => (e: React.ChangeEvent<HTMLInputElement>) => setRecep({ ...recep, [k]: num(e.target.value) })
              return (
                <fieldset className="desk-box">
                  <legend>Barra de recepción <small className="muted">(cm)</small></legend>
                  <div className="chips wrap" role="group" aria-label="Forma">
                    <button type="button" className={`chip ${recep.retorno ? '' : 'on'}`} aria-pressed={!recep.retorno} onClick={() => setRecep({ ...recep, retorno: 0 })}>Recta</button>
                    <button type="button" className={`chip ${recep.retorno ? 'on' : ''}`} aria-pressed={!!recep.retorno} onClick={() => setRecep({ ...recep, retorno: recep.retorno || 150 })}>En L</button>
                  </div>
                  <div className="three">
                    <label>Largo del frente<input value={recep.largo || ''} onChange={n('largo')} inputMode="decimal" /></label>
                    <label>Alto<input value={recep.alto || ''} onChange={n('alto')} inputMode="decimal" /></label>
                    <label>Fondo<input value={recep.fondo || ''} onChange={n('fondo')} inputMode="decimal" /></label>
                  </div>
                  {recep.retorno > 0 && <label>Retorno de la L<input value={recep.retorno || ''} onChange={n('retorno')} inputMode="decimal" /></label>}
                  <div className="two">
                    <label>Cajoneras<select value={recep.cajoneras} onChange={(e) => setRecep({ ...recep, cajoneras: Number(e.target.value) })}><option value={0}>Sin cajonera</option><option value={1}>1 cajonera</option><option value={2}>2 cajoneras</option></select></label>
                    {recep.cajoneras > 0 && <label>Cajones por cajonera<select value={recep.cajones} onChange={(e) => setRecep({ ...recep, cajones: Number(e.target.value) })}>{[1, 2, 3, 4].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>}
                  </div>
                  <label>Luz LED<select value={recep.led} onChange={(e) => setRecep({ ...recep, led: Number(e.target.value) })}>{LED_LABEL.map((l, i) => <option key={l} value={i}>{l}</option>)}</select></label>
                  <label className="check"><input type="checkbox" checked={recep.lambrin} onChange={(e) => setRecep({ ...recep, lambrin: e.target.checked })} /><span>Frente con lambrín (tablillas)</span></label>
                  <p className="note-box">Lleva: {b.board.sheets.length} hoja{b.board.sheets.length === 1 ? '' : 's'} de melamina{b.mdf.sheets.length ? ` y ${b.mdf.sheets.length} de fondo` : ''}{(b.built.extras ?? []).map((x) => `, ${x.qty} ${x.qty === 1 && x.unit === 'piezas' ? 'pieza' : x.unit} de ${x.name.toLowerCase()}`).join('')}{b.built.cajones ? `, ${b.built.cajones} cajones con correderas` : ''}. {Math.round(b.hours * 10) / 10} h de trabajo.</p>
                  <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Las piezas las ves en la pestaña «Despiece». Los precios de LED y lambrín están en «Mis costos».</small></details>
                  <ToCutsButton pieces={b.built.pieces} title="Barra de recepción" className="btn ghost small" />
                </fieldset>
              )
            })()}
            {isSimple && (
              <fieldset className="desk-box">
                <legend>Medidas del closet <small className="muted">(cm)</small></legend>
                <div className="three">
                  <label>Ancho<input value={simple.ancho} onChange={(e) => setSimple({ ...simple, ancho: e.target.value })} inputMode="decimal" /></label>
                  <label>Alto<input value={simple.alto} onChange={(e) => setSimple({ ...simple, alto: e.target.value })} inputMode="decimal" /></label>
                  <label>Fondo<input value={simple.fondo} onChange={(e) => setSimple({ ...simple, fondo: e.target.value })} inputMode="decimal" /></label>
                </div>
                <div className="two">
                  <label>Tubos para colgar<input value={simple.tubos} onChange={(e) => setSimple({ ...simple, tubos: e.target.value })} inputMode="numeric" /></label>
                  <label>Repisas<input value={simple.repisas} onChange={(e) => setSimple({ ...simple, repisas: e.target.value })} inputMode="numeric" /></label>
                </div>
                <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Abierto, sin puertas: laterales, techo, base, zoclo, fondo de 3 mm y tubos con soportes. Las piezas las ves en la pestaña «Despiece».</small></details>
              </fieldset>
            )}
            {isSimple && simpleSpec.ancho > 0 && simpleSpec.alto > 0 && (
              <>
                <Sketch drawing={{ title: `Clóset sencillo abierto ${simpleSummary(simpleSpec)}`, sketch: simpleClosetSketch(simpleSpec) }} />
                <label className="check"><input type="checkbox" checked={withSketch} onChange={(e) => setWithSketch(e.target.checked)} /><span>Incluir el boceto en la cotización (imagen y PDF)</span></label>
              </>
            )}
            {isDesk && (
              <fieldset className="desk-box">
                <legend>Medidas del escritorio <small className="muted">(cm)</small></legend>
                <div className="three">
                  <label>Largo<input value={desk.largo} onChange={(e) => setDesk({ ...desk, largo: e.target.value })} inputMode="decimal" /></label>
                  <label>Fondo<input value={desk.fondo} onChange={(e) => setDesk({ ...desk, fondo: e.target.value })} inputMode="decimal" /></label>
                  <label>Alto<input value={desk.alto} onChange={(e) => setDesk({ ...desk, alto: e.target.value })} inputMode="decimal" /></label>
                </div>
                <label>
                  ¿Cuántos cajones?
                  <div className="stepper">
                    <button type="button" className="btn ghost" aria-label="Quitar un cajón" onClick={() => setDesk({ ...desk, cajones: String(Math.max(0, deskSpec.cajones - 1)) })}>−</button>
                    <input value={desk.cajones} onChange={(e) => setDesk({ ...desk, cajones: e.target.value })} inputMode="numeric" aria-label="Cajones" />
                    <button type="button" className="btn ghost" aria-label="Agregar un cajón" onClick={() => setDesk({ ...desk, cajones: String(deskSpec.cajones + 1) })}>+</button>
                  </div>
                </label>
                <label className="check"><input type="checkbox" checked={!!desk.enL} onChange={(e) => setDesk({ ...desk, enL: e.target.checked })} /><span>En L (con retorno)</span></label>
                {desk.enL && (
                  <label>Largo del retorno <small className="muted">(desde la esquina)</small>
                    <input value={desk.retorno ?? ''} onChange={(e) => setDesk({ ...desk, retorno: e.target.value })} inputMode="decimal" aria-label="Largo del retorno" />
                  </label>
                )}
                {desk.enL && num(desk.retorno) > 0 && num(desk.retorno) < num(desk.fondo) + 30 && <small className="muted" role="status">El retorno debe medir al menos {num(desk.fondo) + 30} cm (el fondo más 30) para que cuente.</small>}
                <small className="muted">Calcula la melamina de cubierta, costados y faldón; cada cajón suma su caja, correderas y jaladera.{desk.enL ? ' En L suma la cubierta del retorno, su costado y su faldón.' : ''}</small>
              </fieldset>
            )}
            {cutSpecNow && (
              <>
                <details className="mini-fold"><summary>Ver boceto del mueble</summary><Sketch spec={cutSpecNow} /></details>
                <label className="check"><input type="checkbox" checked={withSketch} onChange={(e) => setWithSketch(e.target.checked)} /><span>Incluir el boceto en la cotización (imagen y PDF)</span></label>
              </>
            )}
            <div className="two">
              {!inlineT && <label>
                Cantidad <small className="muted">({type.u})</small>
                <input value={f.q} onChange={(e) => setF({ ...f, q: counted ? e.target.value.replace(/[.,].*$/, '') : e.target.value })} inputMode={counted ? 'numeric' : 'decimal'} />
              </label>}
              {!isBoard && <label>
                Distancia a la obra <small className="muted">(km, ida)</small>
                <input value={f.km} onChange={(e) => changeKm(e.target.value)} onBlur={() => { if (solo && !(num(f.km) > 0) && lines.some((l) => l.form.km > 0)) setLines(linesWithKm(cfg, types, lines, 0, mats, over)) }} inputMode="decimal" />
              </label>}
            </div>
            {!isBoard && <ZoneChips business={business} km={f.km} onPick={(km) => changeKm(String(km))} />}
            {suaveBase && baseSnap && <label className="check"><input type="checkbox" checked={baseSnap.opts.suave} onChange={(e) => applyBase({ ...baseSnap, opts: { ...baseSnap.opts, suave: e.target.checked } })} /><span>Herrajes de cierre suave</span></label>}
            {cuentan.suave && <label className="check"><input type="checkbox" checked={f.suave} onChange={(e) => setF({ ...f, suave: e.target.checked })} /><span>Herrajes de cierre suave</span></label>}
            {cuentan.fondo && <label className="check"><input type="checkbox" checked={!sinFondo} onChange={(e) => setSinFondo(!e.target.checked)} /><span>Lleva fondo trasero</span></label>}
            {mats.length > 0 && cuentan.mat && (
              <label>
                <span>Material <small className="muted">(precio de la hoja)</small></span>
                <select value={form.mat ?? ''} onChange={(e) => { setMat(e.target.value); if (/mdf/i.test(e.target.value) && !f.pint && cuentan.pint) setF({ ...f, pint: true }) }}>
                  <option value="">Melamina de siempre · {money(cfg.hoja * 100)}</option>
                  {mats.map((m) => <option key={m.n} value={m.n}>{m.n} · {money(m.hoja * 100)}</option>)}
                </select>
              </label>
            )}
            {((mats.length > 0 && cuentan.mat) || isNido) && (
              <details className="mini-fold">
                <summary>Comparar materiales</summary>
                <ul className="compare-list">
                  {compareOpts.map((o, _i, all) => {
                    const min = Math.min(...all.map((x) => x.cents))
                    return <li key={o.key}><button type="button" className={o.on ? 'on' : ''} aria-pressed={o.on} onClick={o.pick}><span>{o.name}</span><strong>{money(o.cents)}</strong><small>{o.cents === min ? 'el más barato' : `+ ${money(o.cents - min)}`}</small></button></li>
                  })}
                </ul>
                <small className="muted">El mismo mueble en cada material. Toca uno para dejarlo puesto.</small>
                {solo ? null : quoteId
                  ? <button type="button" className="btn ghost small" onClick={() => void saveOptions(quoteId, optionTotals).then(() => setMsg({ ok: true, text: 'Listo: la cotización ya lleva estas opciones con su precio.' }), (e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo guardar' }))}>Mandar estas opciones en la cotización</button>
                  : <small className="muted">Guarda la cotización y aquí mismo podrás mandarle estas opciones al cliente.</small>}
              </details>
            )}
            {f.type === DOOR_KEY && (
              <fieldset className="desk-box">
                <legend>Medida del vano en cm <small className="muted">(opcional)</small></legend>
                <div className="two">
                  <label>Ancho<input value={door.ancho} onChange={(e) => setDoor({ ...door, ancho: e.target.value })} inputMode="decimal" placeholder={String(DOOR_STD.ancho)} aria-label="Ancho del vano" /></label>
                  <label>Alto<input value={door.alto} onChange={(e) => setDoor({ ...door, alto: e.target.value })} inputMode="decimal" placeholder={String(DOOR_STD.alto)} aria-label="Alto del vano" /></label>
                </div>
                {fijo && fijo.m2 > 0 ? (
                  <p className="note-box" role="status">
                    <strong>Necesita fijo.</strong>{' '}
                    {fijo.lateral && <>Se pasa {fijo.lado} cm de ancho: fijo lateral de {fijo.lateral[0]} × {fijo.lateral[1]} cm. </>}
                    {fijo.superior && <>Se pasa {fijo.arriba} cm de alto: fijo de arriba de {fijo.superior[0]} × {fijo.superior[1]} cm. </>}
                    {r.fijoCents ? <>El fijo suma <strong>{money(r.fijoCents)}</strong>{num(f.q) > 1 ? ` entre las ${num(f.q)} puertas` : ''}; ya va en el precio.</> : null}
                  </p>
                ) : fijo ? <small className="muted" role="status">Cabe en una hoja normal: no lleva fijo.</small> : null}
                <small className="muted">Solo hace falta si el vano pasa de {DOOR_STD.ancho / 100} m de ancho o {(DOOR_STD.alto / 100).toFixed(2)} m de alto: lo que sobra se tapa con un fijo y se cobra aparte.</small>
              </fieldset>
            )}
            {moreSpecs.length > 0 && (
              <div className="desk-box">
                <strong>Proyecto de {moreSpecs.length + 1} muebles</strong>
                <label className="check"><input type="checkbox" checked={sumMore} onChange={(e) => setSumMore(e.target.checked)} /><span>Sumar al precio los demás muebles del proyecto</span></label>
                {sumMore && (
                  <ul className="fixed-paid">
                    <li className="row-between"><span>{type.n}</span><strong>{money(r.priceCents)}</strong></li>
                    {project.map((e, i) => <li key={i} className="row-between"><span>{e.name} <small className="muted">{e.summary.split(',')[0]}</small></span><strong>{money(e.result.priceCents)}</strong></li>)}
                  </ul>
                )}
                <small className="muted">Los demás muebles se agregan y se quitan en la pestaña «Despiece».</small>
              </div>
            )}
            {cuentan.pint && <label className="check"><input type="checkbox" checked={f.pint} onChange={(e) => setF({ ...f, pint: e.target.checked })} /><span>Acabado pintado (laca con pistola)</span></label>}
            {type.cub ? <label className="check"><input type="checkbox" checked={f.cub} onChange={(e) => setF({ ...f, cub: e.target.checked })} /><span>Incluye cubierta</span></label> : null}
            {aOjo && <p className="note-box">«Otro a la medida» no tiene medidas: pon abajo cuánto llevas de <strong>material</strong> y cuántas <strong>horas</strong>, y sale el precio.</p>}
            {!isBoard && <details className="mini-fold" open={aOjo || extra.mat > 0 || extra.hrs > 0 || undefined}><summary>{aOjo ? 'Material y horas del trabajo' : 'Material u horas extra'}</summary><div className="two">
              <label>
                {aOjo ? 'Material $' : 'Material extra $'}
                <LiveNum value={extra.mat} onChange={(n) => setF({ ...f, ...conExtras(propio, { ...extra, mat: Math.max(0, n) }) })} />
              </label>
              <label>
                {aOjo ? 'Horas' : 'Horas extra'}
                <LiveNum value={extra.hrs} onChange={(n) => setF({ ...f, ...conExtras(propio, { ...extra, hrs: Math.max(0, n) }) })} />
              </label>
            </div></details>}
            {grandes.length > 0 && <p className="notice warn" role="status">No {grandes.length === 1 ? 'cabe' : 'caben'} en la hoja: {grandes.slice(0, 4).join(', ')}{grandes.length > 4 ? ` y ${grandes.length - 4} más` : ''}. {grandes.length === 1 ? 'Pártela en dos' : 'Pártelas en dos'} o cambia la medida de la hoja en Mis costos.</p>}
            <button type="button" className="btn ghost" disabled={!!r0.error || !(form.q > 0) || r.priceCents <= 0} onClick={addCurrent}>{solo ? '＋ Agregar otro igual a esta cotización' : '＋ Agregar otro producto a esta cotización'}</button>
          </section>

          <QuoterAddOns cfg={cfg} types={types} mats={mats} over={over} money={money} onAdd={(more, what, pack) => { setLines([...lines, ...more.map((l) => conId({ ...l, materialCents: l.materialCents ?? (l.hours ? 0 : l.costCents), form: sellar(l.form, 3) }))]); if (solo || (pack && !lines.length && pristine)) setSoloKey(soloNow); setMsg({ ok: true, text: `Agregaste ${what} a la cotización.` }) }} />

          {lines.length > 0 && (
            <section className="card">
              <h2>Productos de esta cotización</h2>
              <ol className="moves quoter-lines">
                {lines.map((l, i) => <li key={l.id ?? i}><span>{i + 1}. {l.name} · {qtyText(l.q, l.u)}{l.detail ? <><br /><small className="muted">{l.detail}</small></> : null}</span><span className="row-end"><strong className="money">{money(l.priceCents)}</strong><button type="button" className="btn ghost small" onClick={() => { setLines(lines.filter((_, j) => j !== i)); setMsg({ ok: true, text: `Quitaste ${l.name.toLowerCase()} de la cotización.` }) }} aria-label={`Quitar ${l.name}`}>Quitar</button></span></li>)}
                {!solo && <li><span><strong>{lines.length + 1}. El que estás armando:</strong> {shownName} · {qtyText(displayQty(form), type.u)}</span><span className="row-end"><strong className="money">{money(r.priceCents)}</strong><button type="button" className="btn ghost small" onClick={() => { setSoloKey(soloNow); setMsg({ ok: true, text: `Quitaste ${shownName.toLowerCase()}: la cotización lleva solo lo de la lista.` }) }} aria-label={`Quitar ${shownName}`}>Quitar</button></span></li>}
              </ol>
              {solo && <button type="button" className="btn ghost" onClick={() => { setMsg({ ok: true, text: 'Elige arriba el siguiente producto.' }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>＋ Armar otro producto</button>}
              <small className="muted">{solo ? 'La cotización lleva solo estos productos. Para sumar otro, elige el mueble arriba o cambia sus medidas.' : 'El precio de arriba ya es la suma de todos. El mensaje y la cotización guardada llevan cada producto con su precio.'}</small>
            </section>
          )}

          {shop.pieces.length > 0 && (
            <section className="card">
              <details className="quoter-cut">
                <summary><Scissors className="i-inline" aria-hidden /> Despiece: {shop.pieces.reduce((a, p) => a + p.q, 0)} piezas{shop.source === 'propuesto' ? ` (sale de «${shop.from}», revísalo)` : ''}</summary>
                <ul className="quoter-cut-list">
                  {shop.pieces.map((p, i) => <li key={i}><span>{p.q} × {p.n}</span><span className="num">{Math.round(p.l)} × {Math.round(p.a)} mm{p.e && /[^-]/.test(p.e) ? ` · ${edgeText(p.e)}` : ''}</span></li>)}
                </ul>
              </details>
              <ToCutsButton pieces={shop.pieces} title={`${solo ? lines[0].name : shownName}${customer.trim() ? ` · ${customer.trim()}` : ''}`} className="btn ghost small" />
            </section>
          )}

          </div>
          <div className="quoter-side">
          {wide && priceCard}
          <h2 className="step-h out" id="paso-3"><b>3</b>Revisa el precio</h2>
          {!solo && <MyPrice key={myKey} sugCents={r0.priceCents} cents={my?.cents} extras={my?.extras ?? []} habit={habit} cut={cutHabit} real={realRow} realExtra={realExtra} winTip={winRow?.tip} money={money}
            onChange={(c, ex) => setMine(c ? { key: myKey, cents: c, extras: ex, sugCents: r0.priceCents } : undefined)}
            ask={async () => parseSuggestions((await askAssistant([{ role: 'user', content: forgetPrompt({ name: shownName, detail: desc.trim(), pieces: shop.pieces, hw: '', materialPesos: r0.materialCents / 100, hours: r0.hours, pricePesos: r0.priceCents / 100, km: form.km, habit, cut: cutHabit }) }], '')).text)}>
            <CutTeach businessId={business.id} learnKey={myKey} calc={shop.pieces} title={`${shownName}${customer.trim() ? ` · ${customer.trim()}` : ''}`} />
          </MyPrice>}

          <section className="card">
            <div className="kv"><span>Anticipo para iniciar ({adv.coversMaterial ? 'cubre el material' : `${cfg.anticipo} %`})</span><strong>{money(advance)}</strong></div>
            {canSeeCosts && varios && costos.costCents > 0 && (price >= costos.costCents
              ? <div className="kv"><span>No bajes de <small className="muted">(toda la cotización)</small></span><strong>{money(costos.costCents)}</strong></div>
              : <p className="note-box">Todo junto te cuesta <strong>{money(costos.costCents)}</strong> y la cotización va en {money(price)}: quedas {money(costos.costCents - price)} abajo.</p>)}
            {canSeeCosts && !isBoard && !solo && (
              <>
                <details className="mini-fold"><summary>Cómo se arma el precio{varios ? ` de ${shownName}` : ''}</summary>
                <ul className="ranking quoter-bars" aria-label="De qué se compone el precio">
                  {bars.map(([n, v]) => (
                    <li key={n}>
                      <div className="row-between"><span>{n}</span><strong>{money(v)}</strong></div>
                      <div className="meter" aria-hidden><span style={{ width: `${Math.max(2, (v / topBar) * 100)}%` }} /></div>
                    </li>
                  ))}
                </ul>
                </details>
                {varios || (r.profitCents < 0 && form.base && templateOf(form.base.key).ref) ? null : r.profitCents >= 0
                  ? <div className="kv"><span>No bajes de</span><strong>{money(r.costCents)}</strong></div>
                  : (
                    r.priceCents >= r.materialCents + r.shopCents ? (
                      <p className="note-box">
                        A este precio cubres material y taller ({money(r.materialCents + r.shopCents)}) y te quedan <strong>{money(r.priceCents - r.materialCents - r.shopCents)}</strong> por tu trabajo
                        {r.hours > 0 && ` (${money(Math.round((r.priceCents - r.materialCents - r.shopCents) / r.hours))} por hora en ${Math.round(r.hours * 10) / 10} h; tu meta es ${money(Math.round(r.laborCents / r.hours))})`}.
                      </p>
                    ) : (
                      <p className="note-box bad">
                        Según Mis costos, el puro material y taller ({money(r.materialCents + r.shopCents)}) ya pasa de este precio. Si a ti te cuesta menos (la hoja, las correderas…), cámbialo en Mis costos y esto se acomoda solo.
                      </p>
                    )
                  )}
                {r.list && (
                  <p className={`note-box ${r.list.diffCents < 0 ? 'bad' : ''}`}>
                    {r.list.diffCents < 0
                      ? `Con tu precio de lista (${money(type.lista * 100)} por ${unitName(type.u)}) cobrarías ${money(r.list.totalCents)}: perderías ${money(-r.list.diffCents)} contando tu sueldo.`
                      : `Con tu precio de lista cobrarías ${money(r.list.totalCents)}; te quedaría ${money(r.list.diffCents)} además de tu sueldo.`}
                  </p>
                )}
              </>
            )}
          </section>

          <section className="card form">
            <h2 className="step-h" id="paso-4"><b>4</b>Cliente y entrega</h2>
            <div className="two">
              <label>
                Cliente
                <input ref={nombreRef} list="quoter-customers" value={customer} onChange={(e) => { setCustomer(e.target.value); const c = customers.find((x) => x.name.localeCompare(e.target.value.trim(), 'es', { sensitivity: 'base' }) === 0); if (c) setPhone(c.phone) }} placeholder="Nombre" autoComplete="off" />
                <datalist id="quoter-customers">{customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
              </label>
              <label>
                WhatsApp <small className="muted">(opcional)</small>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="378 123 4567" />
              </label>
            </div>
            <label>
              Entrega aprox.
              <input value={delivery} onChange={(e) => { setDelivery(e.target.value); setAutoDel(false) }} />
              {win && autoDel && <small className="hint">Se puso sola: {windowWhy(win)}. Si la cambias, se queda la tuya.</small>}
            </label>
            {win && !autoDel && <button type="button" className="btn ghost small" style={{ whiteSpace: 'normal', maxWidth: '100%' }} onClick={() => setAutoDel(true)}>Poner la del taller: {win.text}</button>}
            <label>
              Descripción para el cliente
              <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ej. color nogal, 6 puertas" />
            </label>
            <label className="check"><input type="checkbox" checked={iva} onChange={(e) => setIva(e.target.checked)} /><span>Sumar IVA ({IVA_RATE} %) al precio</span></label>
          </section>

          {miss && <p className="notice bad" role="status">Para guardarla o mandarla falta un dato: {miss}</p>}
          <div className="quoter-actions">
            <button type="button" className="btn primary" disabled={busy || !!miss} onClick={() => void save()}>{quoteId ? 'Actualizar cotización' : 'Guardar cotización'}</button>
            {(form.type !== 'otro' || form.base) && (tplName === undefined
              ? <button type="button" className="link tpl-save" onClick={() => setTplName('')}>★ Guardar como «mueble de siempre»</button>
              : (
                <div className="tpl-new">
                  <input autoFocus value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Nombre, ej. Closet 2.40 con puertas" maxLength={60} />
                  <button type="button" className="btn small primary" disabled={!tplName.trim()} onClick={() => void saveTemplate(business, tplName, { form, desc, byMed, ...(propio && { propio }) }).then(() => { setTplName(undefined); setMsg({ ok: true, text: 'Guardado en «Mis muebles de siempre»: lo encuentras arriba.' }) }, (e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo guardar' }))}>Guardar</button>
                  <button type="button" className="btn small ghost" onClick={() => setTplName(undefined)}>Cancelar</button>
                </div>
              ))}
            {miss
              ? <button type="button" className="btn sale" disabled>Enviar por WhatsApp</button>
              : <a className="btn sale" href={whatsappLink(text, phone, business.country)} target="_blank" rel="noopener noreferrer" onClick={() => void save({ envio: true })}>Enviar por WhatsApp</a>}
            <button type="button" className="btn ghost" disabled={!!miss} onClick={() => void copy()}>Copiar texto</button>
          </div>
          {msg && <p className={msg.ok ? 'success' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
          {!customer.trim() && !miss && (quoteId
            ? <p className="notice warn">Quedó como «{phone.trim() || SIN_NOMBRE}»: falta el nombre del cliente. <button type="button" className="link" onClick={() => nombreRef.current?.focus()}>Ponle nombre</button> antes de pasarla a obra y vuelve a guardarla.</p>
            : <small className="muted">Sin el nombre del cliente también se guarda: queda como «{phone.trim() || SIN_NOMBRE}» y se lo pones después.</small>)}
          {quoteId && (
            <div className="quick">
              <button type="button" className="btn ghost" onClick={() => navigate(`/cotizaciones/${quoteId}`)}>Ver la cotización</button>
              <button type="button" className="btn ghost" onClick={newQuote}>Nueva cotización</button>
            </div>
          )}
          </div>
          </div>
        </>
      )}

      {tab === 'biblioteca' && (
        <Library business={business} cfg={cfg} types={types} mats={mats} over={over} km={num(f.km)} money={money}
          onOpenBase={(st) => { setBase(sellarBase(st, 3)); setBasesKey((n) => n + 1); setTab('bases') }}
          onQuote={(states, more) => {
            if (!states.length) return
            // El primer módulo queda como el mueble principal, con los km del formulario: el flete se cobra una vez.
            const [first, ...rest] = states
            cargarAqui({ accion: 'auto', origen: 'biblioteca', items: [{ kind: 'form', form: formDeBase(sellarBase(first, 3), business, num(f.km)), label: baseTitle(first) }], ...(rest.length && { lines: more.slice(1) }), entendi: rest.length ? `Tu proyecto de ${states.length} módulos` : templateOf(first.key).name })
          }} />
      )}

      {tab === 'bases' && (
        <BasesPanel
          key={`${quoteId ?? 'nueva'}-${basesKey}`}
          business={business} cfg={cfg} km={num(f.km)} state={base} onChange={(b) => setBase(b.key !== baseSnap?.key ? sellarBase(b, 3) : b)} showCosts={canSeeCosts}
          onAdd={(s, br) => setParts([...parts, { id: crypto.randomUUID(), name: baseTitle(s), material: br.material, hours: br.hours, base: sellarBase(s, 3) }])}
          onPass={(s0, br) => {
            // El mismo mueble que ya estaba conserva sus extras y sus piezas; otro empieza de cero, con las corregidas.
            const mismo = f.type === 'otro' && baseSnap?.key === s0.key, suyo = { mat: br.material, hrs: br.hours }
            const s = !mismo ? sellarBase(s0, 3) : tv ? sellarBase(s0, tv) : sinTvBase(s0)
            if (!mismo) { mudar(); setTv(3); setMat('') }
            setPropio(suyo)
            setF({ ...f, type: 'otro', q: '1', ...conExtras(suyo, mismo ? extra : { mat: 0, hrs: 0 }), pint: false, cub: false, suave: s.opts.suave })
            setSinFondo(false)
            setSoloKey(null)
            // La cocina del asistente y el diseño libre no tienen medidas fijas: ahí la descripción lleva su resumen.
            setDesc(NOT_INLINE.includes(s.key) ? baseTitle(s) : '')
            setBaseSnap(s)
            setServSnap(undefined)
            setPartsSnap(undefined)
            setMsg({ ok: true, text: `Listo: ${baseTitle(s)} en el cotizador. Escribe el cliente y guárdala.` })
            setTab('cotizar')
          }}
        />
      )}

      {tab === 'servicios' && (
        <ServicesPanel
          key={basesKey}
          business={business} cfg={cfg} conf={servConf} km={num(f.km)} state={serv} onChange={setServ} showCosts={canSeeCosts}
          parts={parts} onAdd={(p) => setParts([...parts, p])} onRemove={(id) => setParts(parts.filter((p) => p.id !== id))} onClear={() => setParts([])}
          onGoCosts={canSeeCosts ? () => setTab('costos') : undefined}
          onPass={(s, sr) => {
            const suyo = { mat: sr.material, hrs: sr.hours }
            mudar()
            setTv(3); setPropio(suyo); setMat('')
            setF({ ...f, type: 'otro', q: '1', ...conExtras(suyo, f.type === 'otro' && servSnap?.key === s.key ? extra : { mat: 0, hrs: 0 }), pint: false, cub: false })
            setSinFondo(false)
            setSoloKey(null)
            setDesc('')
            setServSnap(s)
            setBaseSnap(undefined)
            setPartsSnap(undefined)
            setMsg({ ok: true, text: `Listo: ${serviceTitle(s)} en el cotizador. Escribe el cliente y guárdala.` })
            setTab('cotizar')
          }}
          onPassParts={() => {
            const mat = parts.reduce((a, p) => a + p.material, 0)
            const hrs = parts.reduce((a, p) => a + p.hours, 0)
            const suyo = { mat, hrs }
            if (!partsSnap) { mudar(); setTv(3); setMat('') }
            setPropio(suyo)
            setF({ ...f, type: 'otro', q: '1', ...conExtras(suyo, f.type === 'otro' && partsSnap ? extra : { mat: 0, hrs: 0 }), pint: false, cub: false })
            setSinFondo(false)
            setSoloKey(null)
            setDesc(parts.map((p) => p.name).join('; '))
            setPartsSnap(parts)
            setBaseSnap(undefined)
            setServSnap(undefined)
            setMsg({ ok: true, text: `Listo: ${parts.length} partidas en el cotizador con un solo total.` })
            setTab('cotizar')
          }}
        />
      )}

      {tab === 'despiece' && (
        <>
          {quoteId && cutSpecNow && <p className="muted">Este despiece se guarda con la cotización de {customer || 'este cliente'}. Si cambias el grosor, la veta o alguna medida aquí, toca «Guardar despiece en la cotización».</p>}
          {!cutSpecNow && shop.pieces.length > 0 ? (
            <section className="card">
              <h2><Scissors className="i-inline" aria-hidden /> Despiece de {solo ? lines[0].name : shownName}</h2>
              <p className="muted">{shop.pieces.reduce((a, x) => a + x.q, 0)} piezas, en milímetros. Es el mueble que tienes puesto en «Cotizar».</p>
              <table className="cut-table edge-last fit"><thead><tr><th>Cant.</th><th>Pieza</th><th>Largo</th><th>Ancho</th><th>Canto</th></tr></thead><tbody>
                {shop.pieces.map((x, i) => <tr key={i}><td>{x.q}</td><td>{x.n}{x.mdf ? ' · MDF 3 mm' : ''}</td><td>{Math.round(x.l)}</td><td>{Math.round(x.a)}</td><td>{x.e && /[^-]/.test(x.e) ? edgeText(x.e) : '—'}</td></tr>)}
              </tbody></table>
              <div className="quoter-actions">
                <ToCutsButton pieces={shop.pieces} title={`${solo ? lines[0].name : shownName}${customer.trim() ? ` · ${customer.trim()}` : ''}`} className="btn primary" />
                {form.base && <button type="button" className="btn ghost" onClick={() => { setBasesKey((n) => n + 1); setTab('bases') }}>Ver acomodo en hojas, plano y 3D</button>}
              </div>
              <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">«Pasar al despiece» abre la Lista de cortes con estas piezas: ahí acomodas las hojas, cambias cantos y sacas el archivo para SketchCut o tu proveedor.</small></details>
            </section>
          ) : <CutListPanel
            business={business}
            initial={cutSpecNow ? { ...cutSpecNow, ...(cutPrefs && { grosor: cutPrefs.grosor }) } : undefined}
            initialMore={cutPrefs?.more}
            initialGirar={cutPrefs?.girar}
            onSpecs={(specs, girar) => { const next = { grosor: specs[0].grosor, girar, more: regresarCobrado(specs.slice(1), cutPrefs?.more, form) }; if (stableKey(next) !== stableKey(cutPrefs ?? { grosor: 15, girar: true, more: [] })) setCutPrefs(next) }}
            onSave={quoteId ? async (specs0, girar) => { const specs = [specs0[0], ...regresarCobrado(specs0.slice(1), cutPrefs?.more, form)]; await saveQuoteCut(quoteId, tv ? specs.map((s) => sellarSpec(s, tv)) : specs, girar); setCutPrefs({ grosor: specs[0].grosor, girar, more: specs.slice(1) }) } : undefined}
          />}
        </>
      )}

      {canSeeCosts && (tab === 'costos' || costsOpen) && <div className="keep" hidden={tab !== 'costos'}><Costs business={business} /></div>}

      {tab === 'aprendido' && canSeeCosts && <QuoteCoach business={business} quotes={saved} jobs={jobsAll ?? []} />}
      {tab === 'guardadas' && (
        <section className="card">
          <h2>Cotizaciones del cotizador</h2>
          {saved.length === 0 ? (
            <p className="empty-line">Todavía no guardas ninguna. Cuando cotices, toca «Guardar cotización»: también aparece en Cotizaciones.</p>
          ) : (
            <ul className="quoter-saved">
              {saved.map((q) => (
                <li key={q.id}>
                  <div className="row-between">
                    <strong>{names?.get(q.contactId) ?? 'Cliente'}</strong>
                    <strong>{money(q.totalCents)}</strong>
                  </div>
                  <small className="muted">{q.title} · {q.quoter!.soloLineas ? `${q.quoter!.lines?.length ?? 0} productos` : q.quoter!.desk ? deskSummary(q.quoter!.desk) : q.quoter!.med ? medSummary(q.quoter!.med) : qtyText(displayQty(q.quoter!), jobOf(types, q.quoter!, cfg)?.u ?? 'piezas')}</small>
                  <div className="row-between">
                    <QuoteBadge quote={q} today={today} />
                    <span className="quick">
                      <button type="button" className="btn small ghost" onClick={() => { setParams({ q: q.id }, { replace: true }) }}>Abrir</button>
                      <Link to={`/cotizaciones/${q.id}`} className="btn small ghost">Ver</Link>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  )
}

const TIRA_TITULO: Record<Tira['modo'], string> = { puesto: 'Entendí', nueva: 'Entendí', agregado: 'Lo agregué a tu cotización', cambiado: 'Cambié' }

/** Arriba de Cotizar: qué se entendió, lo que falta por decir (con botones) y cómo regresar a lo de antes. */
function TiraEntrada({ tira, preguntas, movida, onCerrar, onDeshacer, onRecuperar, onBorrar, onAgregar, onResponder }: { tira: Tira; preguntas: ReturnType<typeof preguntasVivas>; movida: boolean; onCerrar: () => void; onDeshacer: () => void; onRecuperar: (i: number) => void; onBorrar: (i: number) => void; onAgregar: () => void; onResponder: (i: number, cambios: FichaCambio[]) => void }) {
  const que = tira.modo === 'cambiado' ? tira.cambio?.join(' · ') || tira.entendi : tira.entendi
  const revisar = tira.avisos?.filter((a) => a.nivel !== 'info') ?? [], info = tira.avisos?.filter((a) => a.nivel === 'info') ?? []
  const quien = (d: QuoterDraft) => (typeof d.customer === 'string' && d.customer.trim() ? ` de ${d.customer.trim()}` : '')
  const de = quien(tira.antes), apartadas = apartadasDe(tira)
  // La que se acaba de quitar ya tiene «Deshacer» y «Agregar a la anterior»; las demás se ofrecen siempre.
  const reciente = tira.modo === 'nueva' && !movida && !tira.nota && !tira.previa && aMedias(tira.antes)
  const hayAlgo = !!que || !!tira.nota || !!preguntas.length || !!tira.avisos?.length
  const otras = apartadas.map((a, i) => ({ a, i })).filter(({ i }) => !(reciente && i === 0))
  const fila = ({ a, i }: { a: QuoterDraft; i: number }) => (
    <div key={i} className="price-drift-btns">
      <span>Tu cotización anterior{quien(a)} sigue apartada.{typeof a.resumen === 'string' && <><br /><small className="muted">{a.resumen}</small></>}</span>
      <button type="button" className="btn ghost small" onClick={() => onRecuperar(i)}>{tira.nota && !i ? 'Volver a la otra' : 'Recuperarla'}</button>
      <button type="button" className="btn ghost small" aria-label={`Borrar la cotización apartada${quien(a)}`} onClick={() => onBorrar(i)}>Borrar</button>
    </div>
  )
  if (movida && !que && !apartadas.length) return null
  return (
    <section className="note-box price-drift" role="status" aria-label="Lo que llegó al Cotizador">
      {que && <div><strong>{TIRA_TITULO[tira.modo]}:</strong> {que}.{tira.modo !== 'cambiado' && tira.cambio?.length ? ` ${tira.cambio.join(' · ')}.` : ''}</div>}
      {tira.nota && <div>{tira.nota}</div>}
      {revisar.map((a, i) => <div key={i} className="field-warn">{a.texto}</div>)}
      {info.map((a, i) => <small key={i} className="muted">{a.texto}</small>)}
      {preguntas.map(({ p, i, de: cual }) => (
        <div key={i}>
          <div>{cual && <><small className="muted">{cual}</small><br /></>}<strong>{p.texto}</strong></div>
          {p.botones.length > 0 && <div className="chips wrap" role="group" aria-label={cual ? `${cual}: ${p.texto}` : p.texto}>{p.botones.map((b) => <button key={b.texto} type="button" className="chip" onClick={() => onResponder(i, b.cambios)}>{b.texto}</button>)}</div>}
        </div>
      ))}
      {tira.modo === 'nueva' && !movida && !tira.nota && !tira.previa && <div>Empecé una cotización nueva. {tira.antes.intacta ? 'Con «Deshacer» vuelves al mueble que estaba.' : tira.antes.clean ? `La${de} sigue guardada sin cambios.` : `La anterior${de} quedó apartada.`}</div>}
      {otras.length === 1 ? fila(otras[0]) : otras.length > 1 && (
        <details className="mini-fold"><summary>Tienes {otras.length} cotizaciones apartadas</summary>{otras.map(fila)}</details>
      )}
      <div className="price-drift-btns">
        {!movida && !tira.nota && tira.modo === 'nueva' && !tira.antes.vacio && <button type="button" className="btn ghost small" onClick={onAgregar}>Agregar a la anterior</button>}
        {!movida && (!tira.nota || tira.modo !== 'nueva') && <button type="button" className="btn ghost small" onClick={onDeshacer}>{tira.previa && tira.previa.tira.modo === tira.modo ? 'Deshacer este cambio' : 'Deshacer'}</button>}
        {hayAlgo && <button type="button" className="btn ghost small" onClick={onCerrar}>Cerrar</button>}
      </div>
    </section>
  )
}
