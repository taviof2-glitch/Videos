import ZoneChips from '../ui/ZoneChips'
import StepBar from '../ui/StepBar'
import { haptic } from '../ui/celebrate'
import QuoterAddOns from '../ui/QuoterAddOns'
import ToCutsButton from '../ui/ToCuts'
import Library from '../ui/Library'
import MyPrice from '../ui/MyPrice'
import Plan2D from '../ui/Plan2D'
import FurniturePicker, { type PickItem } from '../ui/FurniturePicker'
import CutTeach from '../ui/CutTeach'
import QuoteCoach from '../ui/QuoteCoach'
import { realExtraCents, realLearning, winLearning } from '../data/quoteCoach'
import { cutHabits, forgetPrompt, learnKey, learnedFor, learnPrices, parseSuggestions, type Suggestion } from '../data/priceLearning'
import { listJobs } from '../data/jobs'
import { deliveryWindow } from '../data/capacity'
import { askAssistant } from '../sync/assistant'
import { formPieces } from '../data/workshop'
import { Box, CookingPot, Home as HomeIcon, Scissors } from 'lucide-react'
import PhotoQuote from '../ui/PhotoQuote'
import PicnicFields from '../ui/PicnicPanel'
import NidoFields from '../ui/NidoFields'
import TapizFields from '../ui/TapizFields'
import TarimaFields from '../ui/TarimaFields'
import AnuncioFields from '../ui/AnuncioFields'
import { ANUNCIO_PRICES, DEFAULT_ANUNCIO, type AnuncioSpec } from '../data/anuncio'
import { DEFAULT_TARIMA, TARIMA_PRICES, type TarimaSpec } from '../data/tarima'
import { DEFAULT_TAPIZ, TAPIZ_PRICES, type TapizSpec } from '../data/tapiz'
import { DEFAULT_BASE, NIDO_MATERIAL, type NidoMaterial, type NidoSpec } from '../data/nido'
import { listTemplates, removeTemplate, saveTemplate } from '../data/quoteTemplates'
import Hint from '../ui/Hint'
import { DEFAULT_PICNIC, type PicnicSpec } from '../data/picnic'
import type { PhotoIntent } from '../data/photoCatalog'
import { listProducts } from '../data/products'
import { useLiveQuery } from 'dexie-react-hooks'
import { saveOptions } from '../data/quoteOptions'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { getContact, listContacts } from '../data/contacts'
import { DEFAULT_SPECS, type CutSpec } from '../data/cutlist'
import { dayKey } from '../data/dates'
import { formatMoney } from '../data/money'
import { costsFor, DOOR_KEY, DOOR_STD, doorFijo, SIMPLE_KEY, RECEPTION_KEY, PICNIC_KEY, NIDO_KEY, TAPIZ_KEY, TARIMA_KEY, ANUNCIO_KEY, DEFAULT_RECEPTION, LED_LABEL, receptionState, type ReceptionSpec, BOARD_KEY, TABLAS_KEY, DEFAULT_TABLAS, tablasCalc, type TablasSpec, BOARD_WOOD_LABEL, DEFAULT_BOARD, boardUnitCents, type BoardSpec, type BoardWood, DEFAULT_SIMPLE, simpleSummary, BUILTIN_MEASURED, MEASURED_KIND, medSummary, DEFAULT_DESK, DEFAULT_FORM, DESK_KEY, deskSummary, jobOf, calcQuote, quoteMessage, quoterSettings, projectExtras, saveQuoteCut, saveQuoterQuote, unitName, lineOf, type QLine, type QuoterForm } from '../data/quoter'
import { pricesAgeDays, suggestAdvance, withMyPrice } from '../data/quoter'
import { getQuote, listQuotes } from '../data/quotes'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'
import { useCan } from '../ui/actor'
import CutListPanel from '../ui/CutListPanel'
import Sketch from '../ui/Sketch'
import { simpleClosetSketch } from '../data/sketch'
import { isVanity, vanitySketch } from '../data/vanity-sketch'
import { loadQuoterDraft, pick, saveQuoterDraft } from '../ui/quoterDraft'
import MedFields, { medForm, medSpec as toMedSpec, type MedForm } from '../ui/MedFields'
import QuoteBadge from '../ui/QuoteBadge'
import BasesPanel from '../ui/BasesPanel'
import { fieldMm, fieldShown, edgeText, baseTitle, calcBase, defaultOpts, defaultValues, GROUPS, initialBase, templateOf, TEMPLATES, type BaseState } from '../data/bases'
import { DESIGN_KEY } from '../data/design'
import { DEFAULT_KITCHEN } from '../data/kitchen'
import ServicesPanel from '../ui/ServicesPanel'
import { isOn, serviceDefaults, serviceOf, serviceTitle, SERVICES, type Part, type ServState } from '../data/services'
import Costs from './QuoterCosts'

const IVA_RATE = 16
/** Cantos para las tablas sueltas (largo 1, largo 2, ancho 1, ancho 2). */
const TABLA_EDGES: [string, string][] = [['----', 'Sin canto'], ['D---', '1 largo'], ['DD--', '2 largos'], ['D-D-', '1 largo y 1 ancho'], ['DDD-', '2 largos y 1 ancho'], ['DDDD', '4 lados'], ['G---', '1 largo grueso'], ['GG--', '2 largos grueso'], ['GGGG', '4 lados grueso']]
const num = (s: string) => Math.max(0, parseFloat(s) || 0)
type Tab = 'cotizar' | 'biblioteca' | 'bases' | 'servicios' | 'despiece' | 'costos' | 'guardadas' | 'aprendido'

/** Cotizador rápido: del costo real del trabajo al precio que conviene cobrar; cada cotización se guarda en Cotizaciones. */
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
  const [d0] = useState(() => { const d = params.get('q') ? {} : loadQuoterDraft(business.id); return d.quoteId && d.clean ? {} : d })
  const savedSig = useRef<string>(undefined)
  // Sube cada vez que se guarda o se abre una cotización: en ese momento lo que hay en pantalla es «lo guardado».
  const [cleanTick, setCleanTick] = useState(0)
  const seenTick = useRef(0)
  const clean = useRef(false)
  const [tab, setTab] = useState<Tab>(() => (params.get('costos') ? 'costos' : (['cotizar', 'biblioteca', 'bases', 'servicios', 'despiece', 'guardadas'] as Tab[]).find((t) => t === d0.tab) ?? 'cotizar'))

  const [f, setF] = useState(() => pick(d0, 'f', { type: DEFAULT_FORM.type, q: '1', km: String(DEFAULT_FORM.km), suave: true, pint: false, cub: true, xmat: '0', xhrs: '0' }))
  const [simple, setSimple] = useState(() => pick(d0, 'simple', Object.fromEntries(Object.entries(DEFAULT_SIMPLE).map(([k, v]) => [k, String(v)])) as Record<keyof typeof DEFAULT_SIMPLE, string>))
  const [desk, setDesk] = useState(() => pick(d0, 'desk', { largo: String(DEFAULT_DESK.largo), fondo: String(DEFAULT_DESK.fondo), alto: String(DEFAULT_DESK.alto), cajones: String(DEFAULT_DESK.cajones), enL: false, retorno: '120' }))
  const [door, setDoor] = useState(() => pick(d0, 'door', { ancho: '', alto: '' }))
  // Cocina, closet y mueble de TV se cotizan por medidas (o por metro lineal, como antes).
  const [byMed, setByMed] = useState(() => pick(d0, 'byMed', true))
  const [med, setMed] = useState<MedForm>(() => pick(d0, 'med', medForm(DEFAULT_SPECS[MEASURED_KIND[DEFAULT_FORM.type] ?? 'bajo'])))
  // Grosor y veta del despiece guardado con la cotización.
  const [cutPrefs, setCutPrefs] = useState<{ grosor: number; girar: boolean; more?: CutSpec[] } | undefined>(() => pick(d0, 'cutPrefs', undefined))
  const [withSketch, setWithSketch] = useState(() => pick(d0, 'withSketch', false))
  // Material elegido ('' = el de siempre) y si los demás muebles del proyecto se suman al precio.
  const [mat, setMat] = useState(() => pick(d0, 'mat', ''))
  const [sumMore, setSumMore] = useState(() => pick(d0, 'sumMore', true))
  // Otros productos ya armados en esta misma cotización (el que se está armando es uno más).
  const [lines, setLines] = useState<QLine[]>(() => pick(d0, 'lines', []))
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
  // Los precios de la madera de la mesa de picnic se recuerdan en este teléfono.
  const [pic, setPicRaw] = useState<PicnicSpec>(() => { try { return { ...DEFAULT_PICNIC, ...JSON.parse(localStorage.getItem('houselite-picnic') ?? '{}') } } catch { return DEFAULT_PICNIC } })
  const [nidoS, setNido] = useState<NidoSpec>(() => pick(d0, 'nido', DEFAULT_BASE))
  // Los precios de tela, espuma y madera de los tapizados se recuerdan en este teléfono (las medidas no).
  const [tapizS, setTapizRaw] = useState<TapizSpec>(() => { try { const p = JSON.parse(localStorage.getItem('houselite-tapiz2') ?? '{}') as Partial<TapizSpec>; return { ...DEFAULT_TAPIZ, ...Object.fromEntries(Object.entries(p).filter(([k]) => k in TAPIZ_PRICES)) } } catch { return DEFAULT_TAPIZ } })
  const setTapiz = (t: TapizSpec) => { setTapizRaw(t); try { localStorage.setItem('houselite-tapiz2', JSON.stringify(Object.fromEntries(Object.keys(TAPIZ_PRICES).map((k) => [k, t[k as keyof TapizSpec]])))) } catch { /* sin espacio */ } }
  // Lo que cuesta la tarima y sus horas se recuerdan en este teléfono (las medidas no).
  const [tarimaS, setTarimaRaw] = useState<TarimaSpec>(() => { try { const p = JSON.parse(localStorage.getItem('houselite-tarima') ?? '{}') as Partial<TarimaSpec>; return { ...DEFAULT_TARIMA, ...Object.fromEntries(Object.entries(p).filter(([k]) => k in TARIMA_PRICES)) } } catch { return DEFAULT_TARIMA } })
  const setTarima = (t: TarimaSpec) => { setTarimaRaw(t); try { localStorage.setItem('houselite-tarima', JSON.stringify(Object.fromEntries(Object.keys(TARIMA_PRICES).map((k) => [k, t[k as keyof TarimaSpec]])))) } catch { /* sin espacio */ } }
  const setPic = (p: PicnicSpec) => { setPicRaw(p); try { localStorage.setItem('houselite-picnic', JSON.stringify(p)) } catch { /* sin espacio */ } }
  // Cambia cuando la foto llena Bases, para que el panel tome las medidas nuevas.
  const [basesKey, setBasesKey] = useState(0)
  const [inlineRaw, setInlineRaw] = useState<Record<string, string>>(() => pick(d0, 'inlineRaw', {}))
  const [photoMsg, setPhotoMsg] = useState<string>()
  const [base, setBase] = useState<BaseState>(() => pick<BaseState | undefined>(d0, 'base', undefined) ?? initialBase(cfg))
  const [baseSnap, setBaseSnap] = useState<BaseState | undefined>(() => pick(d0, 'baseSnap', undefined))
  // Pestaña Servicios: el servicio que se está calculando, el que se pasó al cotizador y las partidas juntas.
  const [serv, setServ] = useState<ServState>(() => { const sv = pick<ServState | undefined>(d0, 'serv', undefined); if (sv && SERVICES.some((x) => x.key === sv.key)) return sv; const s = SERVICES.find((x) => isOn(x.key, servConf)) ?? SERVICES[0]; return { key: s.key, values: serviceDefaults(s) } })
  const [servSnap, setServSnap] = useState<ServState | undefined>(() => pick(d0, 'servSnap', undefined))
  const [parts, setParts] = useState<Part[]>(() => pick(d0, 'parts', []))
  const [partsSnap, setPartsSnap] = useState<Part[] | undefined>(() => pick(d0, 'partsSnap', undefined))
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  // «Mis costos» se queda abierta (escondida) después de la primera vez, para no perder lo que ibas cambiando.
  const [costsOpen, setCostsOpen] = useState(false)
  if (tab === 'costos' && !costsOpen) setCostsOpen(true)
  // «Mi precio»: lo que el dueño cobraría por el mueble que arma (vale mientras no cambie de mueble).
  const [mine, setMine] = useState<{ key: string; cents: number; extras: Suggestion[] } | undefined>(() => pick(d0, 'mine', undefined))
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
  // Precios del anuncio guardados en este teléfono (texto y medidas no).
  const [anuncioS, setAnuncioRaw] = useState<AnuncioSpec>(() => { try { const p = JSON.parse(localStorage.getItem('houselite-anuncio') ?? '{}') as Partial<AnuncioSpec>; return { ...DEFAULT_ANUNCIO, ...Object.fromEntries(Object.entries(p).filter(([k]) => k in ANUNCIO_PRICES)), ...pick<Partial<AnuncioSpec>>(d0, 'anuncio', {}) } } catch { return DEFAULT_ANUNCIO } })
  const setAnuncio = (t: AnuncioSpec) => { setAnuncioRaw(t); try { localStorage.setItem('houselite-anuncio', JSON.stringify(Object.fromEntries(Object.keys(ANUNCIO_PRICES).map((k) => [k, t[k as keyof AnuncioSpec]])))) } catch { /* sin espacio */ } }
  const isAnuncio = !(ANUNCIO_KEY in types) && f.type === ANUNCIO_KEY
  const isTapiz0 = !(TAPIZ_KEY in types) && f.type === TAPIZ_KEY
  const isTarima = !(TARIMA_KEY in types) && f.type === TARIMA_KEY
  // Los de tarima se portan igual que los tapizados: sin herrajes, fondo, material ni laca.
  const isTapiz = isTapiz0 || isTarima || isAnuncio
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
  const form: QuoterForm = { ...(sinFondo && { sinFondo: true }), ...(isBoard && { board }), ...(isTablas && { tablas: tablasS }), ...(isRecep && { recep }), ...(isPicnic && { picnic: pic }), ...(isNido && { nido: nidoS }), ...(isTapiz0 && { tapiz: tapizS }), ...(isTarima && { tarima: tarimaS }), ...(isAnuncio && { anuncio: anuncioS }), type: f.type in types || isDesk || isSimple || isBoard || isTablas || isRecep || isPicnic || isNido || isTapiz || builtin ? f.type : Object.keys(types)[0], q: num(f.q), km: num(f.km), suave: f.suave, pint: f.pint, cub: f.cub, xmat: num(f.xmat), xhrs: num(f.xhrs), ...(mat && mats.some((m) => m.n === mat) && { mat }), ...(isDesk && { desk: deskSpec }), ...(doorSpec && { door: doorSpec }), ...(isSimple && { simple: simpleSpec }), ...(isMed && { med: medSpec }), ...(f.type === 'otro' && baseSnap && { base: baseSnap }), ...(f.type === 'otro' && servSnap && { serv: servSnap }), ...(f.type === 'otro' && partsSnap && { parts: partsSnap }) }
  const cutSpecNow: CutSpec | undefined = isDesk ? { kind: 'escritorio', largo: deskSpec.largo, alto: deskSpec.alto, fondo: deskSpec.fondo, cajones: deskSpec.cajones, puertas: 0, entrepanos: 0, divisiones: 0, grosor: 15, ...(deskSpec.retorno && { retorno: deskSpec.retorno }), ...(sinFondo && { sinFondo: true }) } : isMed ? medSpec : undefined
  const type = jobOf(types, form, cfg) ?? Object.values(types)[0]
  // Se recalcula con cualquier cambio del trabajo (todo lo que va en `form`), así ninguna opción nueva se queda sin mover el precio.
  const formKey = JSON.stringify(form)
  const r0 = useMemo(() => calcQuote(cfg, types, form, mats, over), [cfg, types, mats, over, formKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const myKey = learnKey(form)
  const my = mine?.key === myKey ? mine : undefined
  const r = withMyPrice(r0, form.q, my?.cents)
  const habit = useMemo(() => learnedFor(learnPrices(saved.filter((q) => q.id !== quoteId)), myKey), [saved, quoteId, myKey])
  const jobsAll = useLiveQuery(() => listJobs(business.id), [business.id])
  const realRow = useMemo(() => realLearning(business, jobsAll ?? []).find((x) => x.key === myKey), [business, jobsAll, myKey])
  const realExtra = realExtraCents(realRow, r0, cfg.margen)
  const winRow = useMemo(() => winLearning(saved).find((x) => x.key === myKey), [saved, myKey])
  const cutHabit = useMemo(() => cutHabits(business, jobsAll ?? []).find((c) => c.key === myKey), [business, jobsAll, myKey])
  // Los demás muebles del proyecto (se agregan en la pestaña Despiece) se cobran aparte, salvo que se pida no sumarlos.
  const moreSpecs = cutSpecNow ? (cutPrefs?.more ?? []) : []
  const project = useMemo(() => (sumMore ? projectExtras(cfg, types, form, sinFondo ? moreSpecs.map((s) => ({ ...s, sinFondo: true })) : moreSpecs, mats, over) : []), [cfg, types, mats, over, formKey, sumMore, JSON.stringify(moreSpecs)]) // eslint-disable-line react-hooks/exhaustive-deps
  const price = r.priceCents + project.reduce((a, e) => a + e.result.priceCents, 0) + lines.reduce((a, l) => a + l.priceCents, 0)
  // El despiece de lo que se está cotizando (todo lo que tenga piezas de tablero), para verlo y mandarlo a Cortes.
  const shop = useMemo(() => formPieces(business, form, lines, cutPrefs, type.n), [business, JSON.stringify(form), lines, cutPrefs, type.n]) // eslint-disable-line react-hooks/exhaustive-deps
  // Entrega según la carga del taller: las horas de esta cotización van después de lo que ya hay en Obras.
  const quoteHours = r.hours + project.reduce((a, e) => a + e.result.hours, 0) + lines.reduce((a, l) => a + l.hours, 0)
  const win = useMemo(() => (jobsAll ? deliveryWindow(business, jobsAll.filter((j) => j.id !== quoteId), today, quoteHours) : undefined), [business, jobsAll, quoteId, today, quoteHours])
  useEffect(() => { if (autoDel && win && delivery !== win.text) setDelivery(win.text) }, [autoDel, win, delivery])
  const extras = { customer, description: desc, delivery, iva, ivaRate: IVA_RATE, project, lines }
  const text = quoteMessage(business, costsFor(cfg, over, form.type), types, form, r, extras)
  const total = iva ? Math.round(price * (1 + IVA_RATE / 100)) : price
  const adv = suggestAdvance(total, cfg.anticipo, r.materialCents + project.reduce((a, e) => a + e.result.materialCents, 0))
  const advance = adv.cents

  // Guarda el borrador cada vez que cambia algo.
  useEffect(() => {
    const draft = { f, simple, desk, door, byMed, med, cutPrefs, withSketch, mat, sumMore, lines, customer, phone, desc, delivery, autoDel, iva, quoteId, board, tablas: tablasS, recep, nido: nidoS, anuncio: anuncioS, inlineRaw, base, baseSnap, serv, servSnap, parts, partsSnap, mine, sinFondo }
    const sig = JSON.stringify(draft)
    if (cleanTick !== seenTick.current) { seenTick.current = cleanTick; savedSig.current = sig }
    clean.current = !!quoteId && sig === savedSig.current
    saveQuoterDraft(business.id, { ...draft, tab: tab === 'costos' ? 'cotizar' : tab, clean: clean.current })
  }, [business.id, tab, f, simple, desk, door, byMed, med, cutPrefs, withSketch, mat, sumMore, lines, customer, phone, desc, delivery, autoDel, iva, quoteId, board, tablasS, recep, nidoS, anuncioS, inlineRaw, base, baseSnap, serv, servSnap, parts, partsSnap, mine, sinFondo, cleanTick])

  // Abrir una cotización guardada (?q=id) para verla o cambiarla.
  // El cotizador se queda abierto aunque estés en otra pestaña: solo lee la dirección cuando de verdad estás aquí.
  const here = useLocation().pathname === '/cotizador'
  const openId = here ? params.get('q') : null
  const wantCosts = here && !!params.get('costos')
  // Al regresar al cotizador: si lo último fue una cotización guardada que no tocaste, empieza una nueva.
  const wasHere = useRef(here)
  useEffect(() => {
    if (here && !wasHere.current && clean.current && !params.get('q')) newQuote()
    wasHere.current = here
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here])
  useEffect(() => { if (wantCosts && canSeeCosts) setTab('costos') }, [wantCosts, canSeeCosts])
  // Si el borrador apuntaba a una cotización que ya se borró, se vuelve una nueva (no se pierde lo escrito).
  useEffect(() => {
    if (!quoteId) return
    let alive = true
    void getQuote(quoteId).then((q) => { if (alive && !q) setQuoteId(undefined) })
    return () => { alive = false }
  }, [quoteId])
  useEffect(() => {
    if (!openId) return
    void (async () => {
      const q = await getQuote(openId)
      if (!q?.quoter) return
      const s = q.quoter
      setF({ type: s.type, q: String(s.q), km: String(s.km), suave: s.suave, pint: s.pint, cub: s.cub, xmat: String(s.xmat), xhrs: String(s.xhrs) })
      setSinFondo(!!s.sinFondo)
      setMine(s.mine ? { key: learnKey(s), cents: s.mine.cents, extras: s.mine.extras ?? [] } : undefined)
      setWithSketch(!!s.sketch)
      setMat(s.mat ?? '')
      setSumMore(s.sumMore !== false)
      setLines(s.lines ?? [])
      setCutPrefs(s.cut ? { grosor: s.cut.spec.grosor, girar: s.cut.girar, more: s.cut.more } : undefined)
      if (s.med) setMed(medForm(s.med))
      setByMed(!!s.med || !(s.type in MEASURED_KIND))
      if (s.simple) setSimple(Object.fromEntries(Object.entries(s.simple).map(([k, v]) => [k, String(v)])) as Record<keyof typeof DEFAULT_SIMPLE, string>)
      if (s.board) setBoard(s.board)
      if (s.tablas) setTablas(s.tablas)
      if (s.recep) setRecep(s.recep)
      if (s.picnic) setPicRaw(s.picnic)
      if (s.nido) setNido(s.nido)
      if (s.tapiz) setTapizRaw(s.tapiz)
      if (s.tarima) setTarimaRaw(s.tarima)
      if (s.anuncio) setAnuncioRaw(s.anuncio)
      setDoor(s.door ? { ancho: s.door.ancho ? String(s.door.ancho) : '', alto: s.door.alto ? String(s.door.alto) : '' } : { ancho: '', alto: '' })
      if (s.desk) setDesk({ largo: String(s.desk.largo), fondo: String(s.desk.fondo), alto: String(s.desk.alto), cajones: String(s.desk.cajones), enL: !!s.desk.retorno, retorno: String(s.desk.retorno || 120) })
      const c = await getContact(q.contactId)
      setCustomer(c?.name ?? '')
      setPhone(c?.phone ?? '')
      setDesc(s.desc)
      setDelivery(s.delivery)
      setAutoDel(false)
      setIva(s.iva)
      setQuoteId(q.id)
      setCleanTick((n) => n + 1)
      setMsg(undefined)
      setBaseSnap(s.base)
      if (s.base) setBase(s.base)
      setServSnap(s.serv)
      if (s.serv) setServ(s.serv)
      setPartsSnap(s.parts)
      setParts(s.parts ?? [])
      setTab(s.parts?.length || s.serv ? 'servicios' : s.base ? 'bases' : 'cotizar')
    })()
  }, [openId])

  function newQuote() {
    setF({ type: DEFAULT_FORM.type, q: '1', km: String(DEFAULT_FORM.km), suave: true, pint: false, cub: true, xmat: '0', xhrs: '0' })
    setSinFondo(false)
    setAnuncioRaw((a) => ({ ...a, texto: '', texto2: '', logo: false }))
    setMine(undefined)
    setCutPrefs(undefined)
    setWithSketch(false)
    setMat('')
    setSumMore(true)
    setLines([])
    setByMed(true)
    setMed(medForm(DEFAULT_SPECS[MEASURED_KIND[DEFAULT_FORM.type] ?? 'bajo']))
    setCustomer('')
    setPhone('')
    setDesc('')
    setIva(false)
    setQuoteId(undefined)
    setMsg(undefined)
    setBaseSnap(undefined)
    setServSnap(undefined)
    setPartsSnap(undefined)
    setParts([])
    // Con el borrador guardado ya nada se limpia solo al salir: «Nueva cotización» deja todo como recién abierto.
    setSimple(Object.fromEntries(Object.entries(DEFAULT_SIMPLE).map(([k, v]) => [k, String(v)])) as Record<keyof typeof DEFAULT_SIMPLE, string>)
    setDesk({ largo: String(DEFAULT_DESK.largo), fondo: String(DEFAULT_DESK.fondo), alto: String(DEFAULT_DESK.alto), cajones: String(DEFAULT_DESK.cajones), enL: false, retorno: '120' })
    setDoor({ ancho: '', alto: '' })
    setDelivery('2 a 3 semanas')
    setAutoDel(true)
    setBoard(DEFAULT_BOARD)
    setTablas(DEFAULT_TABLAS)
    setRecep(DEFAULT_RECEPTION)
    setNido(DEFAULT_BASE)
    setInlineRaw({})
    setBase(initialBase(cfg))
    setBasesKey((n) => n + 1)
    setTab('cotizar')
    if (openId) setParams({}, { replace: true })
  }

  async function save() {
    setBusy(true)
    setMsg(undefined)
    try {
      const q = await saveQuoterQuote(business, form, { ...extras, phone, quoteId, cutPrefs, sketch: withSketch, sumMore, myPriceCents: my?.cents, myExtras: my?.extras })
      setQuoteId(q.id)
      haptic()
      setCleanTick((n) => n + 1)
      setMsg({ ok: true, text: `${quoteId ? 'Cotización actualizada.' : 'Cotización guardada en Cotizaciones.'}${q.quoter?.cut ? ' Lleva su despiece.' : ''}` })
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudo guardar' })
    }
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

  const applyTemplate = (state: unknown) => {
    const s = state as { form: QuoterForm; desc?: string; delivery?: string; byMed?: boolean }
    const m = s.form
    setF({ type: m.type, q: String(m.q), km: f.km, suave: m.suave, pint: m.pint, cub: m.cub, xmat: String(m.xmat), xhrs: String(m.xhrs) })
    setSinFondo(!!m.sinFondo)
    setMat(m.mat ?? '')
    if (m.med) setMed(medForm(m.med))
    setByMed(s.byMed ?? (!!m.med || !(m.type in MEASURED_KIND)))
    if (m.simple) setSimple(Object.fromEntries(Object.entries(m.simple).map(([k, v]) => [k, String(v)])) as Record<keyof typeof DEFAULT_SIMPLE, string>)
    if (m.board) setBoard(m.board)
    if (m.recep) setRecep(m.recep)
    if (m.picnic) setPicRaw(m.picnic)
    if (m.nido) setNido(m.nido)
    if (m.tapiz) setTapizRaw(m.tapiz)
    if (m.tarima) setTarimaRaw(m.tarima)
    if (m.anuncio) setAnuncioRaw(m.anuncio)
    setDoor(m.door ? { ancho: m.door.ancho ? String(m.door.ancho) : '', alto: m.door.alto ? String(m.door.alto) : '' } : { ancho: '', alto: '' })
    if (m.desk) setDesk({ largo: String(m.desk.largo), fondo: String(m.desk.fondo), alto: String(m.desk.alto), cajones: String(m.desk.cajones), enL: !!m.desk.retorno, retorno: String(m.desk.retorno || 120) })
    setDesc(s.desc ?? '')
    if (s.delivery) setDelivery(s.delivery)
    setQuoteId(undefined)
    setLines([])
    setMsg({ ok: true, text: 'Plantilla puesta: revisa las medidas y pon el cliente.' })
  }
  // La barra / desayunador se cotiza con su mueble de Bases (cubierta de 60, base a elegir y repisero).
  const pickType = (v: string) => { if (v === 'barra') return openBase('barra'); if (v.startsWith('srv:')) { const sv = serviceOf(v.slice(4)); setServ({ key: sv.key, values: serviceDefaults(sv) }); setBasesKey((k) => k + 1); setTab('servicios'); return } const desk = (hasDesk && v === DESK_KEY) || (hasSimple && v === SIMPLE_KEY) || v === PICNIC_KEY || v === NIDO_KEY || v === TAPIZ_KEY || v === TARIMA_KEY || v === ANUNCIO_KEY || v === TABLAS_KEY; const kind = desk ? undefined : MEASURED_KIND[v]; const t = desk || !(v in types) ? { u: 'piezas' } : types[v]; const carried = !!(baseSnap || servSnap || partsSnap); setF({ ...f, type: v, ...((desk || (kind && byMed)) && { q: '1' }), ...(carried && { xmat: '0', xhrs: '0', q: '1' }) }); if (carried) { setBaseSnap(undefined); setServSnap(undefined); setPartsSnap(undefined); setDesc(''); setInlineRaw({}); setMsg(undefined) } if (kind) setMed(medForm(DEFAULT_SPECS[kind])); setDelivery(t.u === 'm²' ? '1 semana' : t.u === 'piezas' ? '1 a 2 semanas' : '2 a 3 semanas') }
  // Muebles de Bases que se eligen desde aquí: se cotizan aquí mismo con su despiece exacto (medidas bajo el selector).
  const applyBase = (st: BaseState, more: Partial<typeof f> = {}) => { const br = calcBase(st, cfg); setBase(st); setBaseSnap(st); setServSnap(undefined); setPartsSnap(undefined); setDesc(baseTitle(st)); setF({ ...f, type: 'otro', q: '1', xmat: String(br.material), xhrs: String(br.hours), pint: false, cub: false, suave: st.opts.suave, ...more }) }
  const openBase = (key: string) => { const t = TEMPLATES.find((x) => x.key === key); if (!t) return; if (NOT_INLINE.includes(key)) { setBase({ ...initialBase(cfg), key, values: defaultValues(t), opts: { ...defaultOpts(cfg, t), cubierta: key === 'cocina' }, ...(key === 'cocina' && { kitchen: structuredClone(DEFAULT_KITCHEN) }) }); setBasesKey((n) => n + 1); setTab('bases'); return } applyBase({ ...initialBase(cfg), key, values: defaultValues(t), opts: defaultOpts(cfg, t) }, t.ref ? { km: '0' } : {}); setInlineRaw({}); setDelivery('1 a 2 semanas'); setMsg({ ok: true, text: t.ref ? `Listo: «${t.name}» con tu precio de referencia ($${t.ref.pesos.toLocaleString('es-MX')}), sin flete. Cambia medidas o cajones y el precio se ajusta en proporción.` : `Listo: «${t.name}» ya tiene precio. Cambia las medidas si hace falta, escribe el cliente y guárdala.` }) }
  // El mueble de Bases que se cotiza aquí mismo (sin salir de Cotizar): sus medidas salen bajo el selector.
  const inlineInfo = (() => { if (!(f.type === 'otro' && baseSnap) || NOT_INLINE.includes(baseSnap.key)) return ''; try { const br = calcBase(baseSnap, cfg); const n = br.board.sheets.length; return `${Math.round(br.m2 * 100) / 100} m² de tablero en piezas · ${n} hoja${n === 1 ? '' : 's'}${br.precio != null && !templateOf(baseSnap.key).lista && !templateOf(baseSnap.key).ref ? ` · a $${cfg.m2Precio.toLocaleString('es-MX')} el m², más herrajes y trabajo que pasen del ${cfg.m2Herr} %` : br.precio != null ? ' · precio amarrado a tu precio de lista' : ''}` } catch { return '' } })()
  const inlineT = f.type === 'otro' && baseSnap && !NOT_INLINE.includes(baseSnap.key) ? TEMPLATES.find((x) => x.key === baseSnap.key) : undefined
  // Todo lo que se puede cotizar, por familias y con su dibujo (lo rápido y lo de despiece exacto juntos, para encontrarlo a la primera).
  const famOf = (k: string, n: string) => { const x = `${k} ${n}`; return /cocina|alacena/i.test(x) ? 'Cocinas' : /closet|ropero|vestidor/i.test(x) ? 'Closets y roperos' : /tv/i.test(x) ? 'Muebles de TV' : /barra|isla|mostrador/i.test(x) ? 'Barras e islas' : /puerta/i.test(x) ? 'Puertas' : /escritorio/i.test(x) ? 'Escritorios' : /librero|repisa/i.test(x) ? 'Repisas y libreros' : /cama|bur[oó]/i.test(x) ? 'Recámaras y burós' : /ba[ñn]o/i.test(x) ? 'Baños' : 'Otros trabajos' }
  const pickAll: PickItem[] = [
    ...Object.entries(types).map(([k, t]) => ({ v: k, n: t.n, g: famOf(k, t.n), tag: k in MEASURED_KIND ? 'Rápido: por medidas o por metro' : `Rápido: por ${unitName(t.u)}`, alias: PICK_ALIAS[k] })),
    ...(hasDesk ? [{ v: DESK_KEY, n: 'Escritorio a la medida', g: 'Escritorios', tag: 'Rápido: por medidas' }] : []),
    ...Object.entries(BUILTIN_MEASURED).filter(([k]) => !(k in types)).map(([k, n]) => ({ v: k, n, g: famOf(k, n), tag: 'Rápido: por medidas' })),
    ...(hasSimple ? [{ v: SIMPLE_KEY, n: 'Closet sencillo abierto (con tubos)', g: 'Closets y roperos', tag: 'Rápido: por medidas', alias: 'ropero armario' }] : []),
    ...(hasRecep ? [{ v: RECEPTION_KEY, n: 'Barra de recepción (recta o en L)', g: 'Mostradores', tag: 'Con LED y lambrín a elegir', alias: 'mostrador recibidor negocio' }] : []),
    ...(!(NIDO_KEY in types) ? [{ v: NIDO_KEY, n: 'Base de cama (sencilla, con cajones o cama extra)', g: 'Recámaras y burós', tag: 'Por tamaño de colchón', alias: 'nido canguro' }] : []),
    ...(!(TABLAS_KEY in types) ? [{ v: TABLAS_KEY, n: 'Tablas de melamina a la medida', g: 'Cortes y tablas', tag: 'Por m², con canto', alias: 'despiece lista cortes repisas piezas sueltas' }] : []),
    ...(hasBoard ? [{ v: BOARD_KEY, n: 'Tabla de picar', g: 'Madera y tapizados', tag: 'Madera maciza, por cm²', alias: 'quesos servir parota' }] : []),
    ...(!(PICNIC_KEY in types) ? [{ v: PICNIC_KEY, n: 'Mesa de picnic de madera', g: 'Madera y tapizados', tag: 'Por personas', alias: 'jardin banca' }] : []),
    ...(!(ANUNCIO_KEY in types) ? [{ v: ANUNCIO_KEY, n: 'Anuncios y logos con luz LED', g: 'Anuncios', tag: 'Por pieza', alias: 'letrero letras 3d rotulo neon caja de luz acrilico logo led anuncio luminoso' }] : []),
    ...(!(TARIMA_KEY in types) ? [{ v: TARIMA_KEY, n: 'Muebles de tarima (bancas, mesas, jardineras)', g: 'Madera y tapizados', tag: 'Por pieza', alias: 'pallet palet' }] : []),
    ...(!(TAPIZ_KEY in types) ? [{ v: TAPIZ_KEY, n: 'Sillas, bancas, sillones y cabeceras tapizadas', g: 'Madera y tapizados', tag: 'Madera sólida y tela', alias: 'sofa sala comedor' }] : []),
    { v: 'srv:espejo', n: 'Espejo a la medida', g: 'Otros trabajos', tag: 'Por cm²', alias: 'vidrio luna cristal baño tocador' },
    ...TEMPLATES.filter((x) => !BASE_DUPES.includes(x.key)).map((x) => ({ v: `base:${x.key}`, n: x.name, g: x.group as string, tag: 'Con despiece exacto', alias: PICK_ALIAS[x.key] })),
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

  return (
    <>
      <section className="row-between">
        <h1>Cotizador <Hint title="Cotizador">Elige el mueble, pon medidas y el precio sale solo arriba. «Bases» y «Servicios» arman muebles a detalle; «Lista de cortes» te da las piezas; en «Mis costos» pones lo que te cuesta el material y tu hora.</Hint></h1>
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

      {(tab === 'cotizar' || tab === 'bases' || tab === 'servicios') && (
        <PhotoQuote business={business} products={products} baseOpts={base.opts} onIntent={(i: PhotoIntent) => {
          setPhotoMsg(undefined)
          if (i.kind === 'base' && i.state.key === 'recepcion' && hasRecep) {
            const v = i.state.values
            setRecep({ largo: (v.ancho || 2400) / 10, alto: (v.alto || 1100) / 10, fondo: (v.fondo || 600) / 10, retorno: (v.retorno || 0) / 10, cajoneras: v.cajoneras ?? 1, cajones: v.cajones || 3, led: v.led ?? 1, lambrin: v.lambrin !== 0 })
            setF({ ...f, type: RECEPTION_KEY, q: '1' }); setTab('cotizar')
          } else if (i.kind === 'base') { setBase(i.state); setBasesKey((k) => k + 1); setTab('bases') }
          else if (i.kind === 'tablas') { setTablas(i.tablas); setF({ ...f, type: TABLAS_KEY, q: '1' }); setTab('cotizar') }
          else if (i.kind === 'board') { setBoard(i.board); setF({ ...f, type: BOARD_KEY, q: String(i.q) }); setTab('cotizar') }
          else if (i.kind === 'cotizar') {
            setF({ ...f, type: i.type, q: String(i.q) })
            if (i.med) { setMed(medForm(i.med)); setByMed(true) }
            if (i.desk) setDesk({ largo: String(i.desk.largo), fondo: String(i.desk.fondo), alto: String(i.desk.alto), cajones: String(i.desk.cajones), enL: !!i.desk.retorno, retorno: String(i.desk.retorno || 120) })
            if (i.simple) setSimple(Object.fromEntries(Object.entries(i.simple).map(([k, v]) => [k, String(v)])) as Record<keyof typeof DEFAULT_SIMPLE, string>)
            setTab('cotizar')
          } else if (i.kind === 'serv') { setServ(i.serv); setBasesKey((k) => k + 1); setTab('servicios') }
          else setPhotoMsg(`${i.product.name}: ${money(i.product.priceCents)} cada uno${i.q > 1 ? ` × ${i.q} = ${money(i.product.priceCents * i.q)}` : ''}. Está en tu inventario; véndelo o cotízalo desde «+ Venta» o «Cotizaciones».`)
        }} />
      )}
      {photoMsg && <p className="note-box" role="status">{photoMsg}</p>}
      {tab === 'cotizar' && (
        <>
          <section className="card quoter-price" aria-live="polite">
            <small className="muted">{my ? (quoteId ? 'Cotización guardada · tu precio' : 'Tu precio') : quoteId ? 'Cotización guardada · precio sugerido' : 'Precio sugerido'}</small>
            <strong className="quoter-big">{money(total)}</strong>
            <small className="muted">
              {iva ? `${money(price)} + IVA ${IVA_RATE} % · ` : ''}
              {lines.length ? `${lines.length + 1 + project.length} productos · ` : project.length ? `${project.length + 1} muebles · ` : form.q > 0 ? `${money(Math.round(r.priceCents / form.q))} por ${unitName(type.u)} · ` : ''}{Math.round(r.hours + project.reduce((a, e) => a + e.result.hours, 0) + lines.reduce((a, l) => a + l.hours, 0))} h de trabajo
            </small>
            <StepBar />
          </section>
          {canSeeCosts && pricesAgeDays(business) === undefined && (
            <p className="note-box warn" role="note">Estos precios salen con costos de ejemplo. Pon lo que tú pagas por hoja, herrajes y hora para que tu ganancia sea real. <button type="button" className="link" onClick={() => setTab('costos')}>Abrir «Mis costos»</button></p>
          )}

          <section className="card form">
            <h2 className="step-h" id="paso-1"><b>1</b>¿Qué vas a cotizar?</h2>
            <FurniturePicker value={inlineT ? `base:${inlineT.key}` : form.type} items={pickItems} onPick={(v) => (v.startsWith('base:') ? openBase(v.slice(5)) : pickType(v))} />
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
                <div className="two">
                  {inlineT.fields.filter((fd) => fieldShown(fd, baseSnap.values)).map((fd) => (
                    <label key={fd.k}>
                      <span>{fd.label}{fieldMm(fd) && <small className="muted"> (mm)</small>}</span>
                      {fd.choices ? (
                        <select value={baseSnap.values[fd.k] ?? fd.def} onChange={(e) => applyBase({ ...baseSnap, values: { ...baseSnap.values, [fd.k]: Number(e.target.value) } })}>
                          {fd.choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      ) : (
                        <input value={inlineRaw[fd.k] ?? String(baseSnap.values[fd.k] ?? fd.def)} inputMode="numeric" onChange={(e) => { setInlineRaw({ ...inlineRaw, [fd.k]: e.target.value }); const n = parseFloat(e.target.value.replace(',', '.')); applyBase({ ...baseSnap, values: { ...baseSnap.values, [fd.k]: Number.isFinite(n) ? n : 0 } }) }} />
                      )}
                      {!fd.choices && fieldMm(fd) && (baseSnap.values[fd.k] ?? fd.def) > 0 && <small className="muted mm-eq">= {(baseSnap.values[fd.k] ?? fd.def) / 10} cm</small>}
                    </label>
                  ))}
                  <label>
                    ¿Cuántos iguales?
                    <input value={inlineRaw.__n ?? String(baseSnap.opts.iguales || 1)} inputMode="numeric" onChange={(e) => { setInlineRaw({ ...inlineRaw, __n: e.target.value }); applyBase({ ...baseSnap, opts: { ...baseSnap.opts, iguales: Math.max(1, parseInt(e.target.value) || 1) } }) }} />
                  </label>
                </div>
                {!!inlineT.presets?.length && (
                  <div className="chips wrap" role="group" aria-label="Medidas comunes">
                    {inlineT.presets.map((ps) => <button key={ps.name} type="button" className="chip" onClick={() => { setInlineRaw({}); applyBase({ ...baseSnap, values: { ...baseSnap.values, ...ps.v } }) }}>{ps.name}</button>)}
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
                  <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Es el mismo cálculo que el mueble «Barra de recepción» de Bases (ahí ves el despiece y el acomodo en hojas). Los precios de LED y lambrín están en «Mis costos».</small></details>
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
                <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Abierto, sin puertas: laterales, techo, base, zoclo, fondo de 3 mm y tubos con soportes. El despiece completo y el archivo para SketchCut están en la pestaña Bases.</small></details>
              </fieldset>
            )}
            {isSimple && simpleSpec.ancho > 0 && simpleSpec.alto > 0 && (
              <>
                <Sketch drawing={{ title: `Closet sencillo abierto ${simpleSummary(simpleSpec)}`, sketch: simpleClosetSketch(simpleSpec) }} />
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
                <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} inputMode="decimal" />
              </label>}
              {!isBoard && <label>
                Distancia a la obra <small className="muted">(km, ida)</small>
                <input value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} inputMode="decimal" />
              </label>}
            </div>
            {!isBoard && <ZoneChips business={business} km={f.km} onPick={(km) => setF({ ...f, km: String(km) })} />}
            {!isBoard && !isTablas && !isPicnic && !isTapiz && <label className="check"><input type="checkbox" checked={f.suave} onChange={(e) => setF({ ...f, suave: e.target.checked })} /><span>Herrajes de cierre suave</span></label>}
            {!isBoard && !isTablas && !isRecep && !isPicnic && !isNido && !isTapiz && f.type !== 'otro' && <label className="check"><input type="checkbox" checked={!sinFondo} onChange={(e) => setSinFondo(!e.target.checked)} /><span>Lleva fondo trasero</span></label>}
            {mats.length > 0 && !isBoard && !isRecep && !isPicnic && !isNido && !isTapiz && (
              <label>
                Material
                <select value={form.mat ?? ''} onChange={(e) => { setMat(e.target.value); if (/mdf/i.test(e.target.value) && !f.pint) setF({ ...f, pint: true }) }}>
                  <option value="">Melamina de siempre ({money(cfg.hoja * 100)} la hoja)</option>
                  {mats.map((m) => <option key={m.n} value={m.n}>{m.n} ({money(m.hoja * 100)} la hoja)</option>)}
                </select>
              </label>
            )}
            {((mats.length > 0 && !isBoard && !isRecep && !isPicnic && !isNido && !isTapiz && form.type !== 'otro') || isNido) && (
              <details className="mini-fold compare">
                <summary>Comparar materiales</summary>
                <ul className="compare-list">
                  {compareOpts.map((o, _i, all) => {
                    const min = Math.min(...all.map((x) => x.cents))
                    return <li key={o.key}><button type="button" className={o.on ? 'on' : ''} aria-pressed={o.on} onClick={o.pick}><span>{o.name}</span><strong>{money(o.cents)}</strong><small>{o.cents === min ? 'el más barato' : `+ ${money(o.cents - min)}`}</small></button></li>
                  })}
                </ul>
                <small className="muted">El mismo mueble en cada material. Toca uno para dejarlo puesto.</small>
                {quoteId
                  ? <button type="button" className="btn ghost small" onClick={() => void saveOptions(quoteId, [...compareOpts].sort((x, y) => x.cents - y.cents).slice(0, 4).map((o) => ({ name: o.name, priceCents: o.cents, desc: '' }))).then(() => setMsg({ ok: true, text: 'Listo: la cotización ya lleva estas opciones con su precio.' }), (e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo guardar' }))}>Mandar estas opciones en la cotización</button>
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
            {!type.pint && !isBoard && !isTablas && !isRecep && !isPicnic && !isTapiz && <label className="check"><input type="checkbox" checked={f.pint} onChange={(e) => setF({ ...f, pint: e.target.checked })} /><span>Acabado pintado (laca con pistola)</span></label>}
            {type.cub ? <label className="check"><input type="checkbox" checked={f.cub} onChange={(e) => setF({ ...f, cub: e.target.checked })} /><span>Incluye cubierta</span></label> : null}
            {f.type === 'otro' && !baseSnap && !servSnap && !partsSnap && <p className="note-box">«Otro a la medida» no tiene medidas: pon abajo cuánto llevas de <strong>material</strong> y cuántas <strong>horas</strong>, y sale el precio.</p>}
            {!isBoard && <details className="mini-fold" open={(f.type === 'otro' && !baseSnap && !servSnap && !partsSnap) || undefined}><summary>{f.type === 'otro' && !baseSnap ? 'Material y horas del trabajo' : 'Material u horas extra'}</summary><div className="two">
              <label>
                Material extra <small className="muted">($)</small>
                <input value={f.xmat} onChange={(e) => setF({ ...f, xmat: e.target.value })} inputMode="decimal" />
              </label>
              <label>
                Horas extra
                <input value={f.xhrs} onChange={(e) => setF({ ...f, xhrs: e.target.value })} inputMode="decimal" />
              </label>
            </div></details>}
            <button type="button" className="btn" disabled={!(form.q > 0) || r.priceCents <= 0} onClick={() => { setLines([...lines, lineOf(cfg, types, form, mats, over)]); setMsg({ ok: true, text: `${type.n} quedó en la cotización (${money(r.priceCents)}). Ahora elige arriba el siguiente producto.` }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>＋ Agregar otro producto a esta cotización</button>
          </section>

          <QuoterAddOns cfg={cfg} types={types} mats={mats} over={over} money={money} onAdd={(more, what) => { setLines([...lines, ...more]); setMsg({ ok: true, text: `Agregaste ${what} a la cotización.` }) }} />

          {lines.length > 0 && (
            <section className="card">
              <h2>Productos de esta cotización</h2>
              <ol className="moves quoter-lines">
                {lines.map((l, i) => <li key={i}><span>{i + 1}. {l.name} · {l.q} {l.q === 1 ? unitName(l.u) : l.u}{l.detail ? <><br /><small className="muted">{l.detail}</small></> : null}</span><span className="row-end"><strong>{money(l.priceCents)}</strong><button type="button" className="btn ghost small" onClick={() => { setLines(lines.filter((_, j) => j !== i)); setMsg({ ok: true, text: `Quitaste ${l.name.toLowerCase()} de la cotización.` }) }} aria-label={`Quitar ${l.name}`}>Quitar</button></span></li>)}
                <li><span><strong>{lines.length + 1}. El que estás armando abajo:</strong> {type.n} · {form.q} {form.q === 1 ? unitName(type.u) : type.u}</span><strong>{money(r.priceCents)}</strong></li>
              </ol>
              <small className="muted">El precio de arriba ya es la suma de todos. El mensaje y la cotización guardada llevan cada producto con su precio.</small>
            </section>
          )}

          {shop.pieces.length > 0 && (
            <section className="card quoter-cut-card">
              <details className="quoter-cut">
                <summary><Scissors className="i-inline" aria-hidden /> Despiece: {shop.pieces.reduce((a, p) => a + p.q, 0)} piezas{shop.source === 'propuesto' ? ` (sale de «${shop.from}», revísalo)` : ''}</summary>
                <ul className="quoter-cut-list">
                  {shop.pieces.map((p, i) => <li key={i}><span>{p.q} × {p.n}</span><span className="num">{Math.round(p.l)} × {Math.round(p.a)} mm{p.e && /[^-]/.test(p.e) ? ` · ${edgeText(p.e)}` : ''}</span></li>)}
                </ul>
              </details>
              <ToCutsButton pieces={shop.pieces} title={`${type.n}${customer.trim() ? ` · ${customer.trim()}` : ''}`} className="btn ghost small" />
            </section>
          )}

          <h2 className="step-h out" id="paso-3"><b>3</b>Revisa el precio</h2>
          <MyPrice key={myKey} sugCents={r0.priceCents} cents={my?.cents} extras={my?.extras ?? []} habit={habit} cut={cutHabit} real={realRow} realExtra={realExtra} winTip={winRow?.tip} money={money}
            onChange={(c, ex) => setMine(c ? { key: myKey, cents: c, extras: ex } : undefined)}
            ask={async () => parseSuggestions((await askAssistant([{ role: 'user', content: forgetPrompt({ name: form.base ? templateOf(form.base.key).name : type.n, detail: desc.trim(), pieces: shop.pieces, hw: '', materialPesos: r0.materialCents / 100, hours: r0.hours, pricePesos: r0.priceCents / 100, km: form.km, habit, cut: cutHabit }) }], '')).text)}>
            <CutTeach businessId={business.id} learnKey={myKey} calc={shop.pieces} title={`${type.n}${customer.trim() ? ` · ${customer.trim()}` : ''}`} />
          </MyPrice>

          <section className="card">
            <div className="kv"><span>Anticipo para iniciar ({adv.coversMaterial ? 'cubre el material' : `${cfg.anticipo} %`})</span><strong>{money(advance)}</strong></div>
            {canSeeCosts && !isBoard && (
              <>
                <details className="mini-fold"><summary>Cómo se arma el precio</summary>
                <ul className="ranking quoter-bars" aria-label="De qué se compone el precio">
                  {bars.map(([n, v]) => (
                    <li key={n}>
                      <div className="row-between"><span>{n}</span><strong>{money(v)}</strong></div>
                      <div className="meter" aria-hidden><span style={{ width: `${Math.max(2, (v / topBar) * 100)}%` }} /></div>
                    </li>
                  ))}
                </ul>
                </details>
                {r.profitCents >= 0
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
                <input list="quoter-customers" value={customer} onChange={(e) => { setCustomer(e.target.value); const c = customers.find((x) => x.name.localeCompare(e.target.value.trim(), 'es', { sensitivity: 'base' }) === 0); if (c) setPhone(c.phone) }} placeholder="Nombre" autoComplete="off" />
                <datalist id="quoter-customers">{customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
              </label>
              <label>
                WhatsApp <small className="muted">(opcional)</small>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="378 123 4567" />
              </label>
            </div>
            <div className="two">
              <label>
                Entrega aprox.
                <input value={delivery} onChange={(e) => { setDelivery(e.target.value); setAutoDel(false) }} />
                {win && (autoDel
                  ? <small className="muted">Se puso sola: tienes {win.backlogHours} h de trabajo en el taller (≈ {win.backlogDays} días) y esto lleva {win.hours} h más. Si la cambias a mano, se queda la tuya.</small>
                  : <button type="button" className="btn ghost small" onClick={() => setAutoDel(true)}>Poner la del taller: {win.text}</button>)}
              </label>
              <label>
                Descripción para el cliente
                <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ej. color nogal, 6 puertas" />
              </label>
            </div>
            <label className="check"><input type="checkbox" checked={iva} onChange={(e) => setIva(e.target.checked)} /><span>Sumar IVA ({IVA_RATE} %) al precio</span></label>
          </section>

          <div className="quoter-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>{quoteId ? 'Actualizar cotización' : 'Guardar cotización'}</button>
            {form.type !== 'otro' && (tplName === undefined
              ? <button type="button" className="link tpl-save" onClick={() => setTplName('')}>★ Guardar como «mueble de siempre»</button>
              : (
                <div className="tpl-new">
                  <input autoFocus value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Nombre, ej. Closet 2.40 con puertas" maxLength={60} />
                  <button type="button" className="btn small primary" disabled={!tplName.trim()} onClick={() => void saveTemplate(business, tplName, { form, desc, delivery, byMed }).then(() => { setTplName(undefined); setMsg({ ok: true, text: 'Guardado en «Mis muebles de siempre»: lo encuentras arriba.' }) }, (e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo guardar' }))}>Guardar</button>
                  <button type="button" className="btn small ghost" onClick={() => setTplName(undefined)}>Cancelar</button>
                </div>
              ))}
            <a className="btn sale" href={whatsappLink(text, phone, business.country)} target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a>
            <button type="button" className="btn ghost" onClick={() => void copy()}>Copiar texto</button>
          </div>
          {msg && <p className={msg.ok ? 'success' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
          {quoteId && (
            <div className="quick">
              <button type="button" className="btn ghost" onClick={() => navigate(`/cotizaciones/${quoteId}`)}>Ver la cotización</button>
              <button type="button" className="btn ghost" onClick={newQuote}>Nueva cotización</button>
            </div>
          )}
        </>
      )}

      {tab === 'biblioteca' && (
        <Library business={business} cfg={cfg} types={types} mats={mats} over={over} money={money}
          onOpenBase={(st) => { setBase(st); setBasesKey((n) => n + 1); setTab('bases') }}
          onQuote={(states, more) => {
            if (!states.length) return
            applyBase(states[0], { km: '0' })
            setInlineRaw({})
            if (states.length > 1) setLines([...lines, ...more.slice(1)])
            setTab('cotizar')
            setMsg({ ok: true, text: states.length > 1 ? `Listo: los ${states.length} módulos del proyecto ya están en la cotización. Escribe el cliente y guárdala.` : 'Listo: el módulo ya tiene precio. Escribe el cliente y guárdala.' })
          }} />
      )}

      {tab === 'bases' && (
        <BasesPanel
          key={`${quoteId ?? 'nueva'}-${basesKey}`}
          business={business} cfg={cfg} km={num(f.km)} state={base} onChange={setBase} showCosts={canSeeCosts}
          onAdd={(s, br) => setParts([...parts, { id: crypto.randomUUID(), name: baseTitle(s), material: br.material, hours: br.hours, base: s }])}
          onPass={(s, br) => {
            setF({ ...f, type: 'otro', q: '1', xmat: String(br.material), xhrs: String(br.hours), pint: false, cub: false, suave: s.opts.suave })
            setDesc(baseTitle(s))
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
            setF({ ...f, type: 'otro', q: '1', xmat: String(sr.material), xhrs: String(sr.hours), pint: false, cub: false })
            setDesc(serviceTitle(s))
            setServSnap(s)
            setBaseSnap(undefined)
            setPartsSnap(undefined)
            setMsg({ ok: true, text: `Listo: ${serviceTitle(s)} en el cotizador. Escribe el cliente y guárdala.` })
            setTab('cotizar')
          }}
          onPassParts={() => {
            const mat = parts.reduce((a, p) => a + p.material, 0)
            const hrs = parts.reduce((a, p) => a + p.hours, 0)
            setF({ ...f, type: 'otro', q: '1', xmat: String(mat), xhrs: String(hrs), pint: false, cub: false })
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
              <h2><Scissors className="i-inline" aria-hidden /> Despiece de {form.base ? templateOf(form.base.key).name : type.n}</h2>
              <p className="muted">{shop.pieces.reduce((a, x) => a + x.q, 0)} piezas, en milímetros. Es el mueble que tienes puesto en «Cotizar».</p>
              <table className="cut-table edge-last fit"><thead><tr><th>Cant.</th><th>Pieza</th><th>Largo</th><th>Ancho</th><th>Canto</th></tr></thead><tbody>
                {shop.pieces.map((x, i) => <tr key={i}><td>{x.q}</td><td>{x.n}{x.mdf ? ' · MDF 3 mm' : ''}</td><td>{Math.round(x.l)}</td><td>{Math.round(x.a)}</td><td>{x.e && /[^-]/.test(x.e) ? edgeText(x.e) : '—'}</td></tr>)}
              </tbody></table>
              <div className="quoter-actions">
                <ToCutsButton pieces={shop.pieces} title={`${form.base ? templateOf(form.base.key).name : type.n}${customer.trim() ? ` · ${customer.trim()}` : ''}`} className="btn primary" />
                {form.base && <button type="button" className="btn ghost" onClick={() => { setBasesKey((n) => n + 1); setTab('bases') }}>Ver acomodo en hojas, plano y 3D</button>}
              </div>
              <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">«Pasar al despiece» abre la Lista de cortes con estas piezas: ahí acomodas las hojas, cambias cantos y sacas el archivo para SketchCut o tu proveedor.</small></details>
            </section>
          ) : <CutListPanel
            business={business}
            initial={cutSpecNow ? { ...cutSpecNow, ...(cutPrefs && { grosor: cutPrefs.grosor }) } : undefined}
            initialMore={cutPrefs?.more}
            initialGirar={cutPrefs?.girar}
            onSpecs={(specs, girar) => { const next = { grosor: specs[0].grosor, girar, more: specs.slice(1) }; if (JSON.stringify(next) !== JSON.stringify(cutPrefs ?? { grosor: 15, girar: true, more: [] })) setCutPrefs(next) }}
            onSave={quoteId ? async (specs, girar) => { await saveQuoteCut(quoteId, specs, girar); setCutPrefs({ grosor: specs[0].grosor, girar, more: specs.slice(1) }) } : undefined}
          />}
        </>
      )}

      {canSeeCosts && (tab === 'costos' || costsOpen) && <div className="keep" hidden={tab !== 'costos'}><Costs business={business} /></div>}

      {tab === 'aprendido' && canSeeCosts && <QuoteCoach business={business} quotes={saved} jobs={jobsAll ?? []} />}
      {tab === 'guardadas' && (
        <section className="card">
          <h2>Cotizaciones del cotizador</h2>
          {saved.length === 0 ? (
            <p className="muted">Todavía no guardas ninguna. Cuando cotices, toca «Guardar cotización»: también aparece en Cotizaciones.</p>
          ) : (
            <ul className="quoter-saved">
              {saved.map((q) => (
                <li key={q.id}>
                  <div className="row-between">
                    <strong>{names?.get(q.contactId) ?? 'Cliente'}</strong>
                    <strong>{money(q.totalCents)}</strong>
                  </div>
                  <small className="muted">{q.title} · {q.quoter!.desk ? deskSummary(q.quoter!.desk) : q.quoter!.med ? medSummary(q.quoter!.med) : `${q.quoter!.q} ${types[q.quoter!.type]?.u ?? ''}`}</small>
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
