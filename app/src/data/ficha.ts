// La ficha: lo que el asistente entendió de una frase («clóset de 2.40 con 6 cajones»). El modelo solo dice qué mueble es y
// qué se dijo; aquí se convierten las unidades, se reparten cajones y puertas, se revisan los rangos y sale el precio.
import { nuevo, sellar } from './carpentry'
import { altosDe, calcBase, clampCounts, CON_PATAS, conApoyo, conPatas, CUERPO_MIN, cuerpoMin, defaultOpts, defaultValues, faltaPatas, fieldIssues, closetDe, conTablero, fieldMm, initialBase, MAX_COUNT, MAX_IGUALES, PATA_NORMAL, patasDe, precioRef, TEMPLATES, templateOf, type BaseState } from './bases'
import { CLOSET_CASA, closetLayout, puertasCasa, DEFAULT_SPECS, drawerModules, minModules, modules, type CutSpec, type FurnitureKind } from './cutlist'
import { cambiaTonos, type Design, type Tono } from './design'
import { camposDeFoto, contestaFoto, disenoDeFoto, esCaja, leerDiseno, type DeFoto, type DisenoFoto } from './designGuess'
import { DEFAULT_KITCHEN, MAX_WALL, MIN_WALL, walls, type Forma, type KitchenState } from './kitchen'
import { DEFAULT_BASE } from './nido'
import { DEFAULT_PICNIC } from './picnic'
import { DEFAULT_TAPIZ, tapizOf, TAPIZ_KINDS, type TapizKind } from './tapiz'
import { DEFAULT_TARIMA, tarimaOf, TARIMA_KINDS, type TarimaKind } from './tarima'
import {
  ANUNCIO_KEY, BOARD_KEY, BUILTIN_MEASURED, DEFAULT_BOARD, DEFAULT_DESK, DEFAULT_FORM, DEFAULT_RECEPTION, DEFAULT_SIMPLE, DEFAULT_TABLAS, closetDeMedidas, DESK_KEY, displayName, displayQty, DOOR_KEY,
  lineOf, MEASURED_KIND, NIDO_KEY, PICNIC_KEY, quoterSettings, RECEPTION_KEY, SIMPLE_KEY, TABLAS_KEY, TAPIZ_KEY, TARIMA_KEY, type QuoterForm, type ReceptionSpec,
} from './quoter'
import { formatMoney } from './money'
import { learnKey } from './priceLearning'
import type { EntradaItem } from './quoteInbox'
import { closetCompleto } from './precioMetro'
import { listQuotes } from './quotes'
import { listSwatches } from './swatches'
import type { QLine } from './quoter'
import { calcService, isOn, serviceDefaults, SERVICES } from './services'
import type { Business, Product } from './types'

export type Origen = 'dicho' | 'visto' | 'calculado' | 'normal'   // 'normal' solo lo pone el código
export type Unidad = 'mm' | 'cm' | 'm' | 'pulgada' | 'pieza' | 'sin_unidad'
export type FichaDato = { campo: string; valor: number; unidad: Unidad; dicho: string; origen: Origen }
export type FichaMueble = { clave: string; cantidad: number; datos: FichaDato[]; color: string; material: string; detalles: string[]; /** Cómo está repartido, si se mandó una foto o descripción: con esto se arma en 3D. */ diseno?: DisenoFoto; /** Se pidió el reparto (aunque no se haya podido leer). */ en3D?: true }
/** `cuando` es texto. Solo llena la entrega si `fecha` (AAAA-MM-DD) se pudo sacar; si no, va a la descripción. */
export type FichaCliente = { nombre?: string; telefono?: string; cuando?: string; fecha?: string; direccion?: string; resumen?: string; km?: number }
export type FichaCambio = { mueble: number; campo: string; op: 'poner' | 'sumar' | 'quitar'; valor?: number; unidad?: Unidad; texto?: string }
export type Ficha = { accion: 'nuevo' | 'agregar' | 'cambiar' | 'preguntar_precio' | 'no_es_cotizacion'; muebles: FichaMueble[]; cambios: FichaCambio[]; falta: string[]; cliente: FichaCliente }
export type FichaAviso = { mueble: number; campo?: string; nivel: 'error' | 'revisar' | 'info'; texto: string }
export type Pregunta = { texto: string; botones: { texto: string; cambios: FichaCambio[] }[] }
export type FichaResuelta = {
  items: EntradaItem[]; precioCents: number; entendi: string; avisos: FichaAviso[]; preguntas: Pregunta[]; cliente: FichaCliente
  /** Color, material y detalles que no mueven el precio: van a la descripción. */
  desc?: string
}

// ---------------------------------------------------------------------------------------------------------------------
// Leer lo que mandó el modelo (nunca truena)

const ACCIONES: Ficha['accion'][] = ['nuevo', 'agregar', 'cambiar', 'preguntar_precio', 'no_es_cotizacion']
const UNIDADES: Unidad[] = ['mm', 'cm', 'm', 'pulgada', 'pieza', 'sin_unidad']
const OPS: FichaCambio['op'][] = ['poner', 'sumar', 'quitar']
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {})
const txt = (x: unknown, max = 300) => (typeof x === 'string' ? x.trim().slice(0, max) : '')
const lista = (x: unknown): unknown[] => {
  if (Array.isArray(x)) return x
  if (typeof x === 'string') { try { const v: unknown = JSON.parse(x); return Array.isArray(v) ? v : [] } catch { return [] } }
  return []
}
/** «2,40» y «2.40» son lo mismo; lo que no es número se deja fuera. */
const numero = (x: unknown): number | undefined => {
  const n = typeof x === 'number' ? x : typeof x === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(x) ? Number(x.replace(',', '.')) : NaN
  return Number.isFinite(n) ? n : undefined
}
const unidadDe = (x: unknown): Unidad => {
  const u = txt(x, 20).toLowerCase()
  if ((UNIDADES as string[]).includes(u)) return u as Unidad
  return /^(metros?|mts?)\.?$/.test(u) ? 'm' : /^cent/.test(u) ? 'cm' : /^mil/.test(u) ? 'mm' : /^(pulg|in|")/.test(u) ? 'pulgada' : /^(pieza|pza)/.test(u) ? 'pieza' : 'sin_unidad'
}
const enteroDe = (x: unknown, def: number, max: number) => Math.max(1, Math.min(max, Math.round(numero(x) ?? def) || def))
/** AAAA-MM-DD que de verdad existe. */
const fechaOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s

export function leerFicha(raw: unknown): { ficha: Ficha; avisos: FichaAviso[] } {
  const avisos: FichaAviso[] = []
  const r = obj(typeof raw === 'string' ? (() => { try { return JSON.parse(raw) as unknown } catch { return {} } })() : raw)
  const muebles = lista(r.muebles).slice(0, 12).flatMap((x, i): FichaMueble[] => {
    const m = obj(x)
    const clave = txt(m.clave, 60)
    if (!clave) { avisos.push({ mueble: i, nivel: 'error', texto: 'No entendí qué mueble es.' }); return [] }
    const datos = lista(m.datos).slice(0, 40).flatMap((y): FichaDato[] => {
      const d = obj(y)
      const campo = txt(d.campo, 40), valor = numero(d.valor)
      if (!campo) return []
      if (valor === undefined || valor < 0) { avisos.push({ mueble: i, campo, nivel: 'revisar', texto: `No entendí la medida de «${campo}».` }); return [] }
      const o = txt(d.origen, 20)
      // «Normal» es lo que pone la app: si el modelo lo manda, es que lo supuso y no se toma como dicho.
      if (o === 'normal') return []
      return [{ campo, valor, unidad: unidadDe(d.unidad), dicho: txt(d.dicho, 120), origen: o === 'visto' || o === 'calculado' ? o : 'dicho' }]
    })
    const diseno = m.diseno ? leerDiseno(m.diseno) : undefined
    return [{ clave, cantidad: enteroDe(m.cantidad, 1, 99999), datos, color: txt(m.color, 60), material: txt(m.material, 60), detalles: lista(m.detalles).map((d) => txt(d, 160)).filter(Boolean).slice(0, 8), ...(diseno && { diseno }), ...(!!m.diseno && typeof m.diseno === 'object' && { en3D: true as const }) }]
  })
  const cambios = lista(r.cambios).slice(0, 20).flatMap((x): FichaCambio[] => {
    const c = obj(x)
    const campo = txt(c.campo, 40)
    if (!campo) return []
    const valor = numero(c.valor), texto = txt(c.texto, 160)
    if (valor === undefined && !texto) { avisos.push({ mueble: 0, campo, nivel: 'revisar', texto: `No entendí qué cambiar en «${campo}».` }); return [] }
    const op = txt(c.op, 12)
    return [{ mueble: Math.max(0, Math.round(numero(c.mueble) ?? 0)), campo, op: (OPS as string[]).includes(op) ? (op as FichaCambio['op']) : 'poner', ...(valor !== undefined && { valor, unidad: unidadDe(c.unidad) }), ...(texto && { texto }) }]
  })
  const c = obj(r.cliente)
  const km = numero(c.km), fecha = txt(c.fecha, 10)
  const cliente: FichaCliente = {}
  for (const k of ['nombre', 'telefono', 'cuando', 'direccion', 'resumen'] as const) { const v = txt(c[k], k === 'resumen' ? 600 : 160); if (v) cliente[k] = v }
  if (fechaOk(fecha)) cliente.fecha = fecha
  if (km !== undefined && km >= 0 && km <= 3000) cliente.km = km
  const a = txt(r.accion, 30)
  const accion = (ACCIONES as string[]).includes(a) ? (a as Ficha['accion']) : muebles.length ? 'nuevo' : cambios.length ? 'cambiar' : 'no_es_cotizacion'
  return { ficha: { accion, muebles, cambios, falta: lista(r.falta).map((f) => txt(f, 160)).filter(Boolean).slice(0, 6), cliente }, avisos }
}

// ---------------------------------------------------------------------------------------------------------------------
// Unidades

const FACTOR: Record<Exclude<Unidad, 'pieza' | 'sin_unidad'>, number> = { mm: 1, cm: 10, m: 1000, pulgada: 25.4 }
const quita0 = (n: number) => String(Math.round(n * 100) / 100)
/** 2400 → «2.40 m»; 450 → «45 cm». */
export const medidaTexto = (mm: number) => (mm >= 1000 ? `${(mm / 1000).toFixed(mm % 10 ? 3 : 2)} m` : `${quita0(mm / 10)} cm`)

/**
 * Una medida dicha, en mm. Sin unidad: hasta 9.99 son metros, de 10 a 399 centímetros y de 400 en adelante milímetros.
 * Si así sale lejísimos de lo que mide ese mueble (`rango` en mm) y con otra unidad sí queda, se usa esa y se avisa.
 */
export function aMm(valor: number, unidad: Unidad, rango?: [number, number]): { mm: number; duda?: string } {
  const suelta = unidad === 'sin_unidad' || unidad === 'pieza'
  const u = suelta ? (valor < 10 ? 'm' : valor < 400 ? 'cm' : 'mm') : (unidad as keyof typeof FACTOR)
  const mm = Math.round(valor * FACTOR[u])
  if (rango && valor > 0 && (mm > rango[1] * 1.5 || mm < rango[0] * 0.5)) {
    for (const otra of ['cm', 'm', 'mm'] as const) {
      const x = Math.round(valor * FACTOR[otra])
      if (otra !== u && x >= rango[0] && x <= rango[1]) return { mm: x, duda: `Tomé ${quita0(valor)} como ${medidaTexto(x)}.` }
    }
  }
  return { mm, ...(suelta && valor > 0 && valor < 10 && { duda: `Tomé ${quita0(valor)} como ${medidaTexto(mm)}.` }) }
}

// ---------------------------------------------------------------------------------------------------------------------
// Los campos de cada mueble

type Campo = { k: string; label: string; u: 'mm' | 'cm' | 'm' | 'n'; min?: number; max?: number; choices?: [number, string][] }
const SINO: [number, string][] = [[0, 'no'], [1, 'sí']]
const mide = (k: string, label: string, min: number, max: number, u: Campo['u'] = 'cm'): Campo => ({ k, label, u, min, max })
const cuenta = (k: string, label: string, max = MAX_COUNT): Campo => ({ k, label, u: 'n', min: 0, max })
const siNo = (k: string, label: string): Campo => ({ k, label, u: 'n', choices: SINO })
const CANTIDAD: Campo = { k: 'cantidad', label: 'Cantidad', u: 'n', min: 1, max: MAX_IGUALES }

/** Lo que puede medir (cm) cada mueble que se cotiza por medidas: largo, alto y fondo. */
const RANGO: Record<FurnitureKind, [number, number][]> = {
  bajo: [[20, 1000], [50, 110], [30, 75]], alacena: [[20, 1000], [25, 120], [20, 50]], closet: [[50, 1000], [120, 320], [40, 80]], tv: [[50, 500], [20, 250], [20, 70]],
  librero: [[30, 500], [40, 320], [15, 60]], bano: [[30, 300], [30, 120], [25, 70]], barra: [[60, 600], [70, 130], [25, 120]], escritorio: [[60, 360], [60, 95], [35, 100]],
}
const camposMed = (kind: FurnitureKind): Campo[] => {
  const [l, a, f] = RANGO[kind]
  return [
    mide('largo', 'Ancho', ...l), mide('alto', 'Alto', ...a), mide('fondo', 'Fondo', ...f), cuenta('puertas', 'Puertas'), cuenta('cajones', 'Cajones'), cuenta('entrepanos', 'Entrepaños'),
    ...(kind === 'closet' ? [siNo('corredizas', 'Puertas corredizas'), cuenta('torres', 'Torres', 12), cuenta('tubos', 'Tubos'), siNo('maletero', 'Maletero')] : kind === 'bajo' || kind === 'alacena' ? [] : [cuenta('divisiones', 'Divisiones')]),
  ]
}
/** «2.4» en un mueble de Bases se guarda en mm; los conteos y opciones, tal cual. */
const camposBase = (key: string): Campo[] => templateOf(key).fields.map((f) => ({ k: f.k, label: f.label.replace(/ \(.*$/, ''), u: fieldMm(f) ? 'mm' : 'n', min: f.min, max: f.max, ...(f.choices && { choices: f.choices }) }))
const TOTALES: Record<string, Campo[]> = {
  comoda: [cuenta('cajones', 'Cajones')], tocador: [cuenta('cajones', 'Cajones')], cajonera_alta: [cuenta('cajones', 'Cajones')], locker: [cuenta('puertas', 'Puertas')], cocinero: [cuenta('puertas', 'Puertas')],
}
const FORMAS: Forma[] = ['lineal', 'L', 'U', 'paralela']
const COCINA: Campo[] = [
  { k: 'forma', label: 'Forma', u: 'n', choices: [[1, 'recta'], [2, 'en L'], [3, 'en U'], [4, 'dos filas']] },
  mide('paredA', 'Primera pared', MIN_WALL, MAX_WALL, 'mm'), mide('paredB', 'Segunda pared', MIN_WALL, MAX_WALL, 'mm'), mide('paredC', 'Tercera pared', MIN_WALL, MAX_WALL, 'mm'),
  siNo('alacenas', 'Alacenas'), siNo('torre', 'Torre o despensa'), siNo('sobreRefri', 'Mueble arriba del refri'),
]
/** Las patas de madera no son un campo de la plantilla: van en las opciones y el alto que se dice es el total, del piso hasta arriba. */
const camposPatas = (key: string): Campo[] => (CON_PATAS.includes(key) ? [mide('patas', 'Patas', 30, 1000, 'mm'), mide('altoSinPatas', 'Alto sin las patas', CUERPO_MIN, templateOf(key).fields.find((f) => f.k === 'alto')?.max ?? 2400, 'mm')] : [])
const kinds = (r: Record<string, { n: string }>): [number, string][] => Object.values(r).map((x, i) => [i + 1, x.n])

/** Otras palabras para el mismo campo: se usan solo si el mueble no tiene el que se dijo. */
const ALIAS: Record<string, string[]> = {
  ancho: ['largo', 'paredA', 'lado', 'cama'], largo: ['ancho', 'paredA', 'lado'], frente: ['ancho', 'largo'], altura: ['alto'], profundidad: ['fondo'], profundo: ['fondo'],
  repisas: ['entrepanos'], entrepanos: ['repisas'], entrepaños: ['entrepanos', 'repisas'], gavetas: ['cajones'], corrediza: ['corredizas'], corredizas: ['corrediza'], tubo: ['tubos'], tubos: ['tubo'],
  pata: ['patas'], cuerpo: ['altoSinPatas'], altoTotal: ['alto'], total: ['alto'], hojas: ['puertas'], puertas: ['hojas'], torres: ['columnas'], piezas: ['cantidad'], pared: ['paredA'], a: ['paredA'], b: ['paredB'], c: ['paredC'], distancia: ['km'],
}
const NOMBRE: Record<string, string> = { largo: 'largo', ancho: 'ancho', alto: 'alto', fondo: 'fondo', entrepanos: 'entrepaños' }
const buscaCampo = (campos: Campo[], k: string) => campos.find((c) => c.k === k) ?? ALIAS[k.toLowerCase()]?.map((a) => campos.find((c) => c.k === a)).find(Boolean) ?? campos.find((c) => c.k.toLowerCase() === k.toLowerCase())

// ---------------------------------------------------------------------------------------------------------------------
// Cajones y puertas: lo que se dice es el total; algunos muebles los llevan por torre, columna, lado o módulo

/** Campo donde se guarda, y entre qué se reparte (otro campo o un número fijo). `busca`: se puede mover ese otro campo. */
type Parte = { a: string; por?: string; n?: number; busca?: boolean; cada: string }
const PARTES: Record<string, { cajones?: Parte; puertas?: Parte }> = {
  closet: { cajones: { a: 'cajones', por: 'torres', cada: 'torre' }, puertas: { a: 'puertas', por: 'torres', cada: 'torre' } },
  comoda: { cajones: { a: 'porColumna', por: 'columnas', busca: true, cada: 'columna' } }, tocador: { cajones: { a: 'porColumna', por: 'columnas', busca: true, cada: 'columna' } }, cajonera_alta: { cajones: { a: 'porColumna', por: 'columnas', busca: true, cada: 'columna' } },
  cabecera_buros: { cajones: { a: 'cajones', n: 2, cada: 'buró' } }, recepcion: { cajones: { a: 'cajones', por: 'cajoneras', cada: 'cajonera' } },
  vanity_doble: { puertas: { a: 'puertas', n: 2, cada: 'lado' } }, locker: { puertas: { a: 'porColumna', por: 'columnas', busca: true, cada: 'columna' } },
}
const kindDe = (clave: string): FurnitureKind | undefined => (clave.startsWith('cot_') ? MEASURED_KIND[clave.slice(4)] : undefined)
const plural = (n: number, s: string) => `${n} ${n === 1 ? s : /[aeiouáéíóú]$/.test(s) ? `${s}s` : `${s}es`}`
/** Primero lo de siempre, luego lo más parecido. */
const cerca = (def: number, min: number, max: number) => Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i).sort((x, y) => Math.abs(x - def) - Math.abs(y - def) || y - x)

/** De «6 cajones» en total a lo que lleva cada torre, columna o módulo. Si no salen parejos, se avisa cuántos quedan. */
export function repartir(clave: string, values: Record<string, number>, totales: { cajones?: number; puertas?: number }): { values: Record<string, number>; aviso?: string } {
  const out = { ...values }
  const avisos: string[] = []
  const total = (n: number | undefined) => (n === undefined ? undefined : Math.max(0, Math.min(MAX_COUNT, Math.round(n))))
  const caj = total(totales.cajones), pue = total(totales.puertas)
  const kind = kindDe(clave)
  if (kind === 'closet') {
    if (pue !== undefined) out.puertas = pue
    if (caj !== undefined) {
      const largo = values.largo ?? CLOSET_CASA.largo
      const def = closetLayout({ largo, divisiones: Math.max(1, values.torres ?? CLOSET_CASA.divisiones + 1) - 1, tv: 5 }).n
      const caben = Math.max(1, Math.floor(largo / 60 + 1e-9))
      const n = caj === 0 ? def : (cerca(def, largo > 120 ? 2 : 1, Math.min(caben, Math.max(def, 4))).find((x) => caj % x === 0) ?? def)
      out.cajones = Math.ceil(caj / n)
      out.torres = n
      if (out.cajones * n !== caj) avisos.push(`Pediste ${plural(caj, 'cajón').replace('cajónes', 'cajones')}: van parejos en ${n} torres, así que quedan ${out.cajones * n}.`)
      else if (n !== def) avisos.push(`Para que sean ${caj} cajones parejos puse ${n} torres.`)
    }
    return { values: out, ...(avisos.length && { aviso: avisos.join(' ') }) }
  }
  if (kind === 'bajo' || kind === 'alacena') {
    const largo = values.largo ?? DEFAULT_SPECS[kind].largo
    let mc = values.cajones > 0 ? (values.modCajones ?? 1) : 0
    if (caj !== undefined) {
      mc = caj === 0 ? 0 : ([1, 2, 3, 4].find((m) => caj % m === 0 && caj / m <= 4) ?? Math.ceil(caj / 4))
      out.cajones = mc ? Math.ceil(caj / mc) : 0
      out.modCajones = mc
      if (mc && out.cajones * mc !== caj) avisos.push(`Pediste ${caj} cajones: van parejos en ${mc} cajoneras, así que quedan ${out.cajones * mc}.`)
    }
    if (pue !== undefined) {
      const auto = modules({ kind, largo, ...(values.nMod > 0 && { nMod: values.nMod }) }).length
      const libres = Math.max(1, auto - mc)
      if (pue === 0) out.puertas = 0
      else {
        // Los módulos de puertas que hagan falta para que salgan justas (una o dos por módulo, de 25 cm o más).
        const d = cerca(libres, Math.max(1, minModules(largo) - mc), Math.max(libres, Math.floor(largo / 25) - mc)).find((x) => pue % x === 0 && pue / x <= 2)
        out.puertas = d ? pue / d : Math.min(2, Math.ceil(pue / libres))
        if (d && d + mc !== auto) out.nMod = d + mc
        if (!d) avisos.push(`Pediste ${pue} puertas: en ${plural(libres, 'módulo')} quedan ${out.puertas * libres}.`)
      }
    }
    return { values: out, ...(avisos.length && { aviso: avisos.join(' ') }) }
  }
  if (clave === 'cocinero' && pue !== undefined) {
    out.puertasBajo = Math.min(4, Math.ceil(pue / 2)); out.puertasArriba = Math.min(4, Math.floor(pue / 2))
    if (out.puertasBajo + out.puertasArriba !== pue) avisos.push(`Pediste ${pue} puertas: caben ${out.puertasBajo + out.puertasArriba}.`)
    if (caj !== undefined) out.cajones = caj
    return { values: out, ...(avisos.length && { aviso: avisos.join(' ') }) }
  }
  for (const [que, pide] of [['cajones', caj], ['puertas', pue]] as const) {
    if (pide === undefined) continue
    const p = PARTES[clave]?.[que]
    if (!p) { out[que] = pide; continue }
    const fields = templateOf(clave).fields
    const fa = fields.find((f) => f.k === p.a), fp = p.por ? fields.find((f) => f.k === p.por) : undefined
    const max = fa?.max ?? MAX_COUNT, min = fa?.min ?? 0
    const pone = p.por && values[p.por] > 0 ? values[p.por] : undefined
    const def = p.n ?? pone ?? fp?.def ?? 1
    const cabe = (x: number) => pide % x === 0 && pide / x >= min && pide / x <= max
    const n = p.busca && fp && pone === undefined ? (cerca(def, fp.min ?? 1, fp.max ?? 4).find(cabe) ?? def) : Math.max(1, def)
    const cada = Math.max(min, Math.min(max, Math.ceil(pide / n)))
    out[p.a] = cada
    if (p.por) out[p.por] = n
    if (cada * n !== pide) avisos.push(`Pediste ${pide} ${que}: van parejos, ${cada} por ${p.cada}, así que quedan ${cada * n}.`)
  }
  return { values: out, ...(avisos.length && { aviso: avisos.join(' ') }) }
}

// ---------------------------------------------------------------------------------------------------------------------
// Un trabajo del Cotizador visto como campos (sirve igual para uno nuevo que para «el mismo pero…»)

type Abierto = {
  clave: string; campos: Campo[]
  /** Lo que lleva ahora, en la unidad de cada campo. Cajones y puertas van en total. */
  valores: Record<string, number>
  /** El trabajo con esos valores. `tocados`: los que se dijeron (los demás no se reparten otra vez). */
  /** `sigue`: es un cambio a algo que ya estaba; los totales de cajones y puertas que no se tocaron se quedan. */
  con: (v: Record<string, number>, tocados: Set<string>, sigue?: boolean) => { form: QuoterForm; aviso?: string; /** Altos totales (mm) entre los que hay que escoger, con sus patas. */ altos?: Altos }
}
/** `patas`: lo que miden; `dicho`: el alto del que no se sabe si ya las incluye; `cuerpo`: lo que mediría el mueble si no las incluye. */
type Altos = { patas: number; dicho: number; cuerpo: number }

/** Un mueble de despiece exacto como trabajo del Cotizador, con su material y horas al costo de hoy (el mismo cálculo que al elegirlo en pantalla). */
export function formDeBase(state: BaseState, business: Pick<Business, 'quoter'>, km = DEFAULT_FORM.km): QuoterForm {
  const { cfg } = quoterSettings(business)
  const br = calcBase(state, cfg)
  return { type: 'otro', q: 1, km: precioRef(state) ? 0 : km, suave: state.opts.suave, pint: false, cub: false, xmat: br.material, xhrs: br.hours, base: state, ...(state.opts.tv && { tv: state.opts.tv }) }
}

/** Un servicio como trabajo del Cotizador. */
export function formDeServicio(serv: { key: string; values: Record<string, number> }, business: Pick<Business, 'quoter'>, km = DEFAULT_FORM.km): QuoterForm {
  const { cfg, serv: conf } = quoterSettings(business)
  const r = calcService(serv, cfg, conf)
  return { type: 'otro', q: 1, km, suave: true, pint: false, cub: false, xmat: r.material, xhrs: r.hours, serv }
}

const totalesDe = (key: string, v: Record<string, number>): Record<string, number> => {
  if (key === 'cocinero') return { puertas: (v.puertasBajo || 0) + (v.puertasArriba || 0) }
  const out: Record<string, number> = {}
  for (const que of ['cajones', 'puertas'] as const) { const p = PARTES[key]?.[que]; if (p) out[que] = (v[p.a] || 0) * (p.n ?? v[p.por!] ?? 1) }
  return out
}
const solo = (v: Record<string, number>, t: Set<string>) => ({ ...(t.has('cajones') && { cajones: v.cajones }), ...(t.has('puertas') && { puertas: v.puertas }) })
const plantilla = (key: string, valores: Record<string, number>) => ({ campos: [CANTIDAD, ...(TOTALES[key] ?? []), ...camposBase(key).filter((c) => c.k !== 'cantidad').map((c) => (c.k in totalesDe(key, valores) ? { ...c, label: c.label.split(' ')[0], min: 0, max: MAX_COUNT } : c))], valores: { ...valores, ...totalesDe(key, valores) } })
/** Los valores de la plantilla con lo que se dijo, ya repartido y con los conteos dentro de lo que se puede. */
function valoresBase(key: string, antes: Record<string, number>, v: Record<string, number>, tocados: Set<string>, sigue = false) {
  const r = repartido(key, antes, v, tocados)
  if (!sigue) return r
  // Cambió el número de torres o columnas: los cajones y puertas que no se tocaron se quedan en total como estaban.
  const tot = totalesDe(key, antes)
  for (const que of ['cajones', 'puertas'] as const) {
    const p = PARTES[key]?.[que]
    if (!p?.por || tocados.has(que) || tocados.has(p.a) || r.values[p.por] === antes[p.por] || !(r.values[p.por] > 0)) continue
    const f = templateOf(key).fields.find((x) => x.k === p.a)
    r.values = clampCounts(templateOf(key), { ...r.values, [p.a]: Math.max(f?.min ?? 0, Math.min(f?.max ?? MAX_COUNT, Math.ceil(tot[que] / r.values[p.por]))) })
  }
  return r
}
function repartido(key: string, antes: Record<string, number>, v: Record<string, number>, tocados: Set<string>): { values: Record<string, number>; aviso?: string } {
  const t = templateOf(key)
  const next = { ...antes }
  for (const f of t.fields) if (tocados.has(f.k) && !(PARTES[key]?.cajones?.a === f.k && tocados.has('cajones')) && !(PARTES[key]?.puertas?.a === f.k && tocados.has('puertas'))) next[f.k] = v[f.k]
  const tot = solo(v, tocados)
  if (tot.cajones === undefined && tot.puertas === undefined) return { values: clampCounts(t, next) }
  // Lo que no se dijo (columnas, torres) queda libre para que el total salga justo.
  const dado = Object.fromEntries(Object.entries(next).filter(([k]) => tocados.has(k)))
  const p = PARTES[key]
  for (const que of ['cajones', 'puertas'] as const) { const x = p?.[que]; if (x?.por && !x.busca) dado[x.por] = next[x.por] }
  const r = repartir(key, dado, tot)
  const total = { ...next, ...r.values }
  if (key === 'cocinero' || p?.puertas?.a !== 'puertas') { if (!t.fields.some((f) => f.k === 'puertas')) delete total.puertas }
  if (!t.fields.some((f) => f.k === 'cajones')) delete total.cajones
  return { values: clampCounts(t, total), aviso: r.aviso }
}

/**
 * Pone lo que se dijo del alto y de las patas de madera (mm). `alto` va del piso hasta arriba; `cuerpo`, sin las patas. `hoy`: los
 * altos que tenía; `sigue`: es un cambio a algo que ya estaba. Si no se dijo nada de patas y no las lleva, el mueble regresa igual.
 */
export function ponerPatas(base: BaseState, d: { alto?: number; patas?: number; cuerpo?: number }, hoy = altosDe(base), sigue = false): { base: BaseState; aviso?: string; altos?: Altos } {
  const lleva = patasDe(base), { alto, cuerpo } = d
  if (!CON_PATAS.includes(base.key) || (d.patas === undefined && cuerpo === undefined && !lleva)) return { base }
  const m = medidaTexto, pon = (total: number, patas: number) => conPatas(base, total, patas), cabe = (x: BaseState) => altosDe(x).cuerpo >= cuerpoMin(x)
  // «Sin patas»: se queda el alto que se dijo o, si no, el total que ya tenía.
  if (d.patas === 0) { const x = { ...base, values: { ...base.values, alto: alto ?? cuerpo ?? hoy.total } }; return { base: base.opts.apoyo === 'madera' ? conApoyo({ ...x, opts: { ...x.opts, patas: undefined } }, 'normal') : x } }
  const patas = d.patas ?? (lleva || (alto !== undefined && cuerpo !== undefined && alto > cuerpo ? alto - cuerpo : 0))
  if (!patas) return { base: cuerpo === undefined ? base : { ...base, values: { ...base.values, alto: cuerpo } } }
  if (cuerpo !== undefined) return { base: pon(cuerpo + patas, patas), ...(alto !== undefined && Math.abs(alto - cuerpo - patas) > 10 && { aviso: `${m(cuerpo)} de mueble y ${m(patas)} de patas no dan ${m(alto)}: puse ${m(cuerpo + patas)} en total. Revisa.` }) }
  // Si no se dijo el alto, en un mueble nuevo las patas van aparte del alto normal.
  if (alto === undefined && !sigue && faltaPatas({ ...base, opts: { ...base.opts, apoyo: 'madera' } })) return { base: pon(hoy.cuerpo + patas, patas), aviso: `Va con el alto normal, ${m(hoy.cuerpo)}, más las patas de ${m(patas)}: ${m(hoy.cuerpo + patas)} en total. Revisa.` }
  const dicho = alto ?? hoy.total, suyo = alto ?? hoy.cuerpo, con = pon(dicho, patas)
  // Lo que se dijo solo puede ser sin las patas: con ellas no quedaría mueble.
  if (d.patas !== undefined && !cabe(con) && cabe(pon(suyo + patas, patas))) return { base: pon(suyo + patas, patas), aviso: `Las patas de ${m(patas)} no caben en ${m(dicho)}: puse ${m(suyo)} de mueble más las patas, ${m(suyo + patas)} en total. Revisa.` }
  return { base: con, ...(d.patas !== undefined && !lleva && cabe(con) && faltaPatas({ ...base, opts: { ...base.opts, apoyo: 'madera' } }) && { altos: { patas, dicho, cuerpo: dicho } }) }
}
/** «¿Los 70 cm ya incluyen las patas?», con lo que queda de cada forma. */
const preguntaPatas = (mueble: number, a: Altos): Pregunta => {
  const pone = (texto: string, campo: string, mm: number) => ({ texto: `${texto}: ${medidaTexto(campo === 'alto' ? mm : mm + a.patas)} en total`, cambios: [[campo, mm], ['patas', a.patas]].map(([c, valor]) => ({ mueble, campo: String(c), op: 'poner' as const, valor: Number(valor), unidad: 'mm' as const })) })
  return { texto: `¿Los ${medidaTexto(a.dicho)} de alto ya incluyen las patas?`, botones: [pone('Sí', 'alto', a.dicho), pone('No', 'altoSinPatas', a.cuerpo)] }
}

function abrir(form: QuoterForm, business: Business): Abierto | undefined {
  const { types } = quoterSettings(business)
  const q = Math.max(1, Math.round(form.q || 1))
  const conQ = (v: Record<string, number>) => Math.max(1, Math.round(v.cantidad ?? q))
  /** Los de medidas propias (cm): se cambia su objeto campo por campo. */
  const propio = (clave: string, campos: Campo[], spec: object, pone: (s: Record<string, unknown>) => Partial<QuoterForm>, extra: Record<string, number> = {}): Abierto => {
    const s = spec as Record<string, unknown>
    const valores: Record<string, number> = { cantidad: q, ...extra }
    for (const c of campos) if (!(c.k in extra)) valores[c.k] = typeof s[c.k] === 'boolean' ? Number(s[c.k]) : typeof s[c.k] === 'number' ? (s[c.k] as number) : 0
    return {
      clave, campos: [CANTIDAD, ...campos], valores,
      con: (v, tocados) => {
        const next = { ...s }
        for (const c of campos) if (tocados.has(c.k)) next[c.k] = c.choices === SINO ? v[c.k] === 1 : v[c.k]
        return { form: { ...form, q: conQ(v), ...pone(next) } }
      },
    }
  }
  const mio = (k: string) => form.type === k && !(k in types)
  if (form.type === 'otro' && form.base) {
    const b = form.base
    const iguales = Math.max(1, Math.round(b.opts.iguales || 1))
    const conBase = (st: BaseState): QuoterForm => {
      const f = formDeBase(st, business, form.km)
      // Lo que se le hubiera agregado encima (material u horas extra) se conserva.
      const antes = formDeBase(b, business, form.km)
      return { ...form, ...f, km: form.km, xmat: f.xmat + Math.max(0, form.xmat - antes.xmat), xhrs: f.xhrs + Math.max(0, form.xhrs - antes.xhrs) }
    }
    const opts = (v: Record<string, number>) => ({ ...b.opts, iguales: Math.min(MAX_IGUALES, Math.max(1, Math.round(v.cantidad ?? iguales))) })
    if (b.key === 'cocina') {
      const k = b.kitchen ?? DEFAULT_KITCHEN
      const valores = { cantidad: iguales, forma: FORMAS.indexOf(k.forma) + 1, paredA: k.paredes.A, paredB: k.paredes.B, paredC: k.paredes.C, alacenas: Number(k.alacenas), torre: Number(k.torre), sobreRefri: Number(!!k.sobreRefri) }
      return {
        clave: 'cocina', campos: [CANTIDAD, ...COCINA], valores,
        con: (v, tocados) => {
          const soloCantidad = [...tocados].every((t) => t === 'cantidad')
          return { form: conBase({ ...b, opts: opts(v), kitchen: soloCantidad ? k : cocinaCon(k, v) }), ...(!soloCantidad && k.modules && { aviso: 'La cocina tenía módulos movidos a mano: se volvieron a repartir con las medidas nuevas.' }) }
        },
      }
    }
    const now = { ...defaultValues(templateOf(b.key)), ...b.values }
    const { campos, valores } = plantilla(b.key, now), hoy = altosDe({ ...b, values: now })
    // Lo que se le contesta a un mueble armado de una foto; los demás no traen estos campos.
    const { cfg } = quoterSettings(business), foto = camposDeFoto(b, cfg)
    // Repisas, cubos y puertas sueltas traen su propia cantidad.
    const propia = templateOf(b.key).fields.some((f) => f.k === 'cantidad')
    return {
      clave: b.key, campos: [...campos, ...camposPatas(b.key), ...('repisasAdentro' in foto ? [cuenta('repisasAdentro', 'Repisas adentro', 10)] : []), ...('puertas' in foto ? [cuenta('puertas', 'Puertas')] : [])],
      valores: { ...valores, ...foto, cantidad: propia ? now.cantidad * iguales : iguales, ...(CON_PATAS.includes(b.key) && { alto: hoy.total, patas: hoy.patas, altoSinPatas: hoy.cuerpo }) },
      con: (v, tocados, sigue) => {
        const r = valoresBase(b.key, now, v, tocados, sigue)
        if (propia && tocados.has('cantidad')) r.values.cantidad = Math.max(1, Math.round(v.cantidad))
        const p = ponerPatas({ ...b, values: r.values, opts: propia ? { ...b.opts, ...(tocados.has('cantidad') && { iguales: 1 }) } : opts(v) }, { ...(tocados.has('alto') && { alto: v.alto }), ...(tocados.has('patas') && { patas: v.patas }), ...(tocados.has('altoSinPatas') && { cuerpo: v.altoSinPatas }) }, hoy, sigue)
        const aviso = [r.aviso, p.aviso].filter(Boolean).join(' ')
        return { form: conBase(contestaFoto(b, p.base, v, tocados, cfg)), ...(aviso && { aviso }), ...(p.altos && { altos: p.altos }) }
      },
    }
  }
  if (form.type === 'otro' && form.serv) {
    const s = SERVICES.find((x) => x.key === form.serv!.key)
    if (!s) return undefined
    const antes = { ...serviceDefaults(s), ...form.serv.values }
    const base = formDeServicio(form.serv, business, form.km)
    return {
      clave: `srv_${s.key}`, valores: antes,
      campos: s.fields.map((f) => ({ k: f.k, label: f.label, u: f.unit === 'mm' || f.unit === 'cm' || f.unit === 'm' ? f.unit : 'n', ...(f.choices && { choices: f.choices }) })),
      con: (v) => { const f = formDeServicio({ key: s.key, values: { ...antes, ...v } }, business, form.km); return { form: { ...form, ...f, km: form.km, xmat: f.xmat + Math.max(0, form.xmat - base.xmat), xhrs: f.xhrs + Math.max(0, form.xhrs - base.xhrs) } } },
    }
  }
  if (form.type === 'otro') return { clave: 'cot_otro', campos: [CANTIDAD], valores: { cantidad: q }, con: (v) => ({ form: { ...form, q: conQ(v) } }) }
  if (mio(RECEPTION_KEY)) {
    const r = form.recep ?? DEFAULT_RECEPTION
    const now = { ancho: r.largo * 10, alto: r.alto * 10, fondo: r.fondo * 10, retorno: r.retorno * 10, cajoneras: r.cajoneras, cajones: r.cajones, led: r.led, lambrin: Number(r.lambrin) }
    const { campos, valores } = plantilla('recepcion', now)
    return {
      clave: 'recepcion', campos, valores: { ...valores, cantidad: q },
      con: (v, tocados, sigue) => {
        const x = valoresBase('recepcion', now, v, tocados, sigue)
        const w = x.values
        const recep: ReceptionSpec = { largo: w.ancho / 10, alto: w.alto / 10, fondo: w.fondo / 10, retorno: (w.retorno || 0) / 10, cajoneras: w.cajoneras, cajones: w.cajones, led: w.led, lambrin: w.lambrin !== 0 }
        return { form: { ...form, q: conQ(v), recep }, ...(x.aviso && { aviso: x.aviso }) }
      },
    }
  }
  if (mio(DESK_KEY)) return propio(`cot_${DESK_KEY}`, [mide('largo', 'Largo', 60, 360), mide('fondo', 'Fondo', 35, 100), mide('alto', 'Alto', 60, 95), cuenta('cajones', 'Cajones', 6), mide('retorno', 'Retorno', 0, 300)], form.desk ?? DEFAULT_DESK, (s) => ({ desk: s as unknown as QuoterForm['desk'] }))
  if (mio(SIMPLE_KEY)) return propio(`cot_${SIMPLE_KEY}`, [mide('ancho', 'Ancho', 40, 200), mide('alto', 'Alto', 120, 260), mide('fondo', 'Fondo', 30, 70), cuenta('tubos', 'Tubos', 6), cuenta('repisas', 'Repisas', 12)], form.simple ?? DEFAULT_SIMPLE, (s) => ({ simple: s as unknown as QuoterForm['simple'] }))
  if (mio(BOARD_KEY)) {
    const b = form.board ?? DEFAULT_BOARD
    const maderas = ['pino', 'parota', 'cedro'] as const
    return propio(BOARD_KEY, [mide('ancho', 'Ancho', 8, 120), mide('largo', 'Largo', 10, 200), siNo('redonda', 'Redonda'), siNo('mango', 'Con mango'), mide('mangoLargo', 'Largo del mango', 4, 40), { k: 'madera', label: 'Madera', u: 'n', choices: [[1, 'pino'], [2, 'parota'], [3, 'cedro']] }],
      b, (s) => ({ board: { ...(s as unknown as typeof b), madera: typeof s.madera === 'number' ? (maderas[s.madera - 1] ?? 'pino') : b.madera } }), { madera: maderas.indexOf(b.madera) + 1 })
  }
  if (mio(TABLAS_KEY)) return { clave: TABLAS_KEY, campos: [CANTIDAD], valores: { cantidad: q }, con: (v) => ({ form: { ...form, q: conQ(v) } }) }
  if (mio(PICNIC_KEY)) return propio(`cot_${PICNIC_KEY}`, [cuenta('personas', 'Personas', 16)], form.picnic ?? DEFAULT_PICNIC, (s) => ({ picnic: s as unknown as QuoterForm['picnic'] }))
  if (mio(NIDO_KEY)) return propio(`cot_${NIDO_KEY}`, [mide('colchonA', 'Ancho del colchón', 70, 220), mide('colchonL', 'Largo del colchón', 150, 220), mide('alto', 'Alto', 15, 80), cuenta('cajones', 'Cajones', 8), siNo('cabecera', 'Cabecera'), mide('altoCabecera', 'Alto de la cabecera', 20, 160), siNo('individual', 'Cama que se saca')], form.nido ?? DEFAULT_BASE, (s) => ({ nido: s as unknown as QuoterForm['nido'] }))
  if (mio(TAPIZ_KEY)) {
    const t = form.tapiz ?? DEFAULT_TAPIZ, ks = Object.keys(TAPIZ_KINDS) as TapizKind[]
    return propio(`cot_${TAPIZ_KEY}`, [{ k: 'tipo', label: 'Tipo', u: 'n', choices: kinds(TAPIZ_KINDS) }, mide('ancho', 'Ancho', 30, 260), mide('fondo', 'Fondo', 30, 120), mide('alto', 'Alto', 40, 180), mide('asiento', 'Alto del asiento', 25, 90), siNo('capitonado', 'Capitonado')], t,
      (s) => { const { tipo, ...r } = s; const kind = ks[Number(tipo) - 1] ?? t.kind; return { tapiz: (kind === t.kind ? { ...t, ...r } : { ...tapizOf(kind, t), ...Object.fromEntries(Object.entries(r).filter(([k, x]) => x !== (t as unknown as Record<string, unknown>)[k])) }) as typeof t } }, { tipo: ks.indexOf(t.kind) + 1 })
  }
  if (mio(TARIMA_KEY)) {
    const t = form.tarima ?? DEFAULT_TARIMA, ks = Object.keys(TARIMA_KINDS) as TarimaKind[]
    return propio(`cot_${TARIMA_KEY}`, [{ k: 'tipo', label: 'Tipo', u: 'n', choices: kinds(TARIMA_KINDS) }, mide('ancho', 'Ancho', 30, 300), mide('fondo', 'Fondo', 20, 150), mide('alto', 'Alto', 20, 160)], t,
      (s) => { const { tipo, ...r } = s; const kind = ks[Number(tipo) - 1] ?? t.kind; return { tarima: (kind === t.kind ? { ...t, ...r } : { ...tarimaOf(kind, t), ...Object.fromEntries(Object.entries(r).filter(([k, x]) => x !== (t as unknown as Record<string, unknown>)[k])) }) as typeof t } }, { tipo: ks.indexOf(t.kind) + 1 })
  }
  if (mio(ANUNCIO_KEY)) return propio(`cot_${ANUNCIO_KEY}`, [mide('ancho', 'Ancho', 20, 600), mide('alto', 'Alto', 10, 300), mide('letraAlto', 'Alto de la letra', 3, 150), mide('letra2Alto', 'Alto del segundo renglón', 2, 100)], form.anuncio ?? {}, (s) => (form.anuncio ? { anuncio: s as unknown as QuoterForm['anuncio'] } : {}))
  const kind = form.med && (form.type in types || form.type in BUILTIN_MEASURED) ? MEASURED_KIND[form.type] : undefined
  if (kind && form.med) {
    const m = form.med, clave = `cot_${form.type}`
    const nT = kind === 'closet' ? closetLayout(m).n : 1
    const mods = modules(m).length, mc = drawerModules(m)
    const cocina = kind === 'bajo' || kind === 'alacena'
    const valores: Record<string, number> = {
      cantidad: q, largo: m.largo, alto: m.alto, fondo: m.fondo, puertas: cocina ? m.puertas * Math.max(0, mods - mc) : m.puertas, cajones: cocina ? m.cajones * mc : m.cajones * nT, entrepanos: m.entrepanos,
      ...(kind === 'closet' ? { corredizas: Number(m.puertaTipo === 'corrediza'), torres: nT, tubos: m.tubos ?? 0, maletero: Number(m.maletero !== false) } : { divisiones: m.divisiones }),
    }
    return {
      clave, campos: [CANTIDAD, ...camposMed(kind)], valores,
      con: (v, tocados, sigue) => {
        const med: CutSpec = { ...m }
        for (const k of ['largo', 'alto', 'fondo', 'entrepanos', 'divisiones', 'tubos'] as const) if (tocados.has(k)) med[k] = v[k]
        if (tocados.has('largo')) { delete med.fijos; if (med.nMod && med.nMod < minModules(med.largo)) delete med.nMod }
        const avisos: string[] = []
        if (kind === 'closet') {
          if (tocados.has('torres')) med.divisiones = Math.max(0, Math.round(v.torres) - 1)
          if (tocados.has('maletero')) med.maletero = v.maletero === 1
          if (tocados.has('corredizas')) { med.puertaTipo = v.corredizas === 1 ? 'corrediza' : 'abatible'; if (v.corredizas === 1 && !tocados.has('puertas') && med.puertas < 2) med.puertas = 2 }
          if (med.fondo !== 60) { avisos.push('El clóset por medidas siempre va de 60 cm de fondo.'); med.fondo = 60 }
        }
        const r = repartir(clave, { largo: med.largo, ...(kind === 'closet' && { torres: closetLayout(med).n }), ...(cocina && { cajones: med.cajones, modCajones: med.modCajones ?? 1, nMod: med.nMod ?? 0 }) }, solo(v, tocados))
        if (tocados.has('cajones') && r.values.cajones !== undefined) med.cajones = r.values.cajones
        if (tocados.has('puertas') && r.values.puertas !== undefined) med.puertas = r.values.puertas
        if (cocina && tocados.has('cajones')) med.modCajones = r.values.modCajones
        if (cocina && r.values.nMod > 0) med.nMod = r.values.nMod
        if (kind === 'closet' && tocados.has('cajones') && r.values.torres) med.divisiones = r.values.torres - 1
        // «El mismo pero…»: lo que no se tocó se queda en total como estaba.
        if (sigue && kind === 'closet' && tocados.has('torres') && !tocados.has('cajones')) med.cajones = Math.ceil(valores.cajones / closetLayout(med).n)
        if (sigue && cocina && tocados.has('cajones') && !tocados.has('puertas') && drawerModules(med) !== mc) {
          const p = repartir(clave, { largo: med.largo, cajones: med.cajones, modCajones: med.modCajones ?? 1, nMod: med.nMod ?? 0 }, { puertas: valores.puertas })
          med.puertas = p.values.puertas
          if (p.values.nMod > 0) med.nMod = p.values.nMod
        }
        if (kind === 'closet' && med.puertaTipo === 'corrediza' && med.puertas === 1) { med.puertas = 2; avisos.push('Las corredizas van mínimo de dos.') }
        if (r.aviso) avisos.push(r.aviso)
        return { form: { ...form, q: conQ(v), med }, ...(avisos.length && { aviso: avisos.join(' ') }) }
      },
    }
  }
  if (form.type === DOOR_KEY) {
    const d = form.door ?? { ancho: 0, alto: 0 }
    return propio(`cot_${DOOR_KEY}`, [mide('ancho', 'Ancho del vano', 40, 400), mide('alto', 'Alto del vano', 150, 400)], d, (s) => ({ ...((Number(s.ancho) > 0 || Number(s.alto) > 0) && { door: { ancho: Number(s.ancho) || 0, alto: Number(s.alto) || 0 } }) }))
  }
  // Por metro o por pieza, sin medidas: solo la cantidad (los metros aceptan decimales).
  const metros = /metro|m²|m2/i.test(types[form.type]?.u ?? '')
  return { clave: `cot_${form.type}`, campos: [{ ...CANTIDAD, min: 0.1, max: 999, label: metros ? 'Metros' : 'Cantidad' }], valores: { cantidad: form.q }, con: (v) => ({ form: { ...form, q: metros ? Math.max(0.1, v.cantidad) : Math.max(1, Math.round(v.cantidad)) } }) }
}

/** La cocina con sus paredes nuevas: los aparatos se quedan donde estaban, si caben. */
function cocinaCon(k: KitchenState, v: Record<string, number>): KitchenState {
  const { modules: _m, ...resto } = k
  const forma = FORMAS[Math.round(v.forma) - 1] ?? k.forma
  const paredes = { A: v.paredA, B: v.paredB, C: v.paredC }
  const next: KitchenState = { ...resto, forma, paredes, alacenas: v.alacenas === 1, torre: v.torre === 1, sobreRefri: v.sobreRefri === 1 }
  const hay = walls(next)
  // Un aparato de una pared que ya no está pasa a la primera, a la derecha de lo que haya.
  let libre = Math.max(0, ...(['fregadero', 'estufa', 'refri'] as const).filter((x) => hay.includes(next[x].pared) && next[x].pared === 'A').map((x) => next[x].pos + next[x].ancho))
  for (const x of ['fregadero', 'estufa', 'refri'] as const) {
    if (hay.includes(next[x].pared)) continue
    next[x] = { ...next[x], pared: 'A', pos: Math.max(0, Math.min(libre, paredes.A - next[x].ancho)) }
    libre += next[x].ancho
  }
  return next
}

// ---------------------------------------------------------------------------------------------------------------------
// Poner lo dicho

type Dicho = { campo: string; valor: number; unidad: Unidad; dicho?: string; origen?: Origen }
type Puesto = { /** El alto del que se puede dudar si ya incluye las patas. */ altos?: Altos; form: QuoterForm; antes: Record<string, number>; valores: Record<string, number>; campos: Campo[]; clave: string; puestos: string[]; avisos: FichaAviso[]; preguntas: Pregunta[] }

/** Pone cada dato en su campo: convierte la unidad, revisa el rango y avisa de lo que no cuadra. */
function ponerDatos(form: QuoterForm, datos: Dicho[], mueble: number, business: Business, sigue = false): Puesto | undefined {
  const a = abrir(form, business)
  if (!a) return undefined
  const v = { ...a.valores }
  const tocados = new Set<string>()
  const avisos: FichaAviso[] = [], preguntas: Pregunta[] = [], dudas: string[] = []
  const nombre = displayName(quoterSettings(business).types, form, quoterSettings(business).cfg)
  for (const d of datos) {
    const c = buscaCampo(a.campos, d.campo)
    // Un mueble que no se arma con patas de madera aparte: «sin patas» ya está cumplido; con patas, se dice.
    if (!c && /^patas?$/i.test(d.campo)) { if (d.valor > 0) avisos.push({ mueble, campo: d.campo, nivel: 'revisar', texto: `A ${nombre} no le puedo poner patas de madera con medida: va como siempre.` }); continue }
    if (!c) { avisos.push({ mueble, campo: d.campo, nivel: 'revisar', texto: `${nombre} no lleva «${NOMBRE[d.campo] ?? d.campo.replace(/_/g, ' ')}»: no lo puse.` }); continue }
    if (c.choices) {
      const x = Math.round(d.valor)
      if (c.choices.some(([n]) => n === x)) { v[c.k] = x; tocados.add(c.k) } else avisos.push({ mueble, campo: c.k, nivel: 'revisar', texto: `«${c.label}» no tiene esa opción: dejé la de siempre.` })
      continue
    }
    if (c.u === 'n') {
      const max = c.max ?? 9999, x = Math.max(c.min ?? 0, Math.min(max, c.k === 'cantidad' && (c.min ?? 1) < 1 ? d.valor : Math.round(d.valor)))
      if (d.valor > max) avisos.push({ mueble, campo: c.k, nivel: 'revisar', texto: c.k === 'cantidad' ? `Pediste ${quita0(d.valor)}, el máximo es ${max}.` : `${c.label}: pediste ${quita0(d.valor)} y caben ${max}.` })
      v[c.k] = x; tocados.add(c.k)
      continue
    }
    const f = FACTOR[c.u]
    const rango: [number, number] | undefined = c.max !== undefined ? [(c.min ?? 0) * f, c.max * f] : undefined
    const { mm, duda } = aMm(d.valor, d.unidad, rango)
    // Una medida imposible para ese mueble no se usa: se pregunta (si se dijo en milímetros exactos, se respeta).
    if (rango && d.valor > 0 && d.unidad !== 'mm' && (mm > rango[1] * 2 || mm < rango[0] * 0.4)) {
      const otra = [10, 100, 0.1, 0.01].map((x) => Math.round(mm * x)).find((x) => x >= rango[0] && x <= rango[1])
      const pone = (x: number) => ({ texto: medidaTexto(x), cambios: [{ mueble, campo: c.k, op: 'poner' as const, valor: x, unidad: 'mm' as const }] })
      avisos.push({ mueble, campo: c.k, nivel: 'revisar', texto: `${medidaTexto(mm)} de ${c.label.toLowerCase()} no puede ser para ${nombre.toLowerCase()}: dejé la medida normal.` })
      preguntas.push({ texto: `¿${c.label} de ${otra ? `${medidaTexto(otra)} o de ` : ''}${medidaTexto(mm)}?`, botones: [...(otra ? [pone(otra)] : []), pone(mm)] })
      continue
    }
    if (duda) dudas.push(duda)
    v[c.k] = mm / f; tocados.add(c.k)
    if (rango && c.u === 'cm' && (mm > rango[1] || mm < rango[0])) avisos.push({ mueble, campo: c.k, nivel: 'revisar', texto: `Revisa: ${medidaTexto(mm)} de ${c.label.toLowerCase()} se sale de lo normal.` })
  }
  if (dudas.length) avisos.push({ mueble, nivel: 'info', texto: dudas.length === 1 ? dudas[0] : `Tomé las medidas así: ${dudas.map((x) => x.replace(/^Tomé (.*)\.$/, '$1')).join('; ')}.` })
  const r: ReturnType<Abierto['con']> = tocados.size ? a.con(v, tocados, sigue) : { form }
  if (r.aviso) avisos.push({ mueble, nivel: 'revisar', texto: r.aviso })
  const valores: Record<string, number> = { ...(abrir(r.form, business)?.valores ?? v), ...(v.repisasAdentro !== undefined && { repisasAdentro: v.repisasAdentro }) }, conSus = a.campos.some((c) => c.k === 'patas') && (tocados.has('patas') || tocados.has('altoSinPatas'))
  if (conSus) {
    const de = (k: string) => [...datos].reverse().find((d) => buscaCampo(a.campos, d.campo)?.k === k)?.origen
    // Patas que se ven pero nadie midió: van, y se pide revisarlas.
    if (valores.patas > 0 && (de('patas') === 'calculado' || de('patas') === 'visto')) avisos.push({ mueble, campo: 'patas', nivel: 'revisar', texto: `Lleva patas y no se dijo cuánto miden: puse ${medidaTexto(valores.patas)}. Revisa.` })
    // Se pregunta cuando se dijo el alto y no las patas, o al ponerle patas a uno que ya estaba.
    if (r.altos && (sigue ? !tocados.has('alto') : de('alto') === 'dicho' && de('patas') !== 'dicho')) preguntas.push(preguntaPatas(mueble, r.altos))
    // Se dice como queda: el alto total y sus patas.
    if (tocados.delete('altoSinPatas') || valores.patas > 0) tocados.add('alto')
    tocados.delete('patas')
    if (valores.patas > 0 || a.valores.patas > 0) tocados.add('patas')
  }
  if (r.form.base && r.form.base.key !== 'cocina') {
    for (const [campo, i] of Object.entries(fieldIssues(r.form.base, {}, business && quoterSettings(business).cfg))) if (tocados.has(campo)) avisos.push({ mueble, campo, nivel: i.level === 'error' ? 'error' : 'revisar', texto: `${a.campos.find((c) => c.k === campo)?.label ?? campo}: ${i.text}` })
  }
  return { form: r.form, antes: a.valores, valores, campos: a.campos, clave: a.clave, puestos: [...tocados], avisos, preguntas, ...(r.altos && { altos: r.altos }) }
}

/** Color y material: si el negocio tiene ese material con precio, se usa; si no, queda escrito en la descripción. */
function ponerAcabado(form: QuoterForm, color: string, material: string, business: Business): { form: QuoterForm; nota: string[] } {
  const { mats } = quoterSettings(business)
  const llano = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const nota: string[] = []
  let f = form
  const c = llano(color), m = llano(material)
  if (m) {
    const tablero = /mdf|laca|pintad/.test(m) ? 'mdf' : /madera|solid|triplay/.test(m) ? 'madera' : /melamin/.test(m) ? 'melamina' : undefined
    const lista = tablero && tablero !== 'melamina' ? mats.find((x) => llano(x.n).includes(tablero)) : mats.find((x) => llano(x.n).includes(m))
    if (f.base && tablero && f.base.key !== 'disenador') f = { ...f, ...formDeBase({ ...f.base, opts: conTablero(f.base.opts, tablero) }, business, f.km), km: f.km }
    else if (f.med && lista) f = { ...f, mat: lista.n, ...(tablero === 'mdf' && { pint: true }) }
    else if (tablero !== 'melamina') nota.push(`Material: ${material}`)
  }
  if (c) {
    const mat = mats.find((x) => llano(x.n).includes(c))
    if (mat && f.med && !f.mat) f = { ...f, mat: mat.n }
    else nota.push(`Color: ${color}`)
  }
  return { form: f, nota }
}

// ---------------------------------------------------------------------------------------------------------------------
// De la clave al trabajo

/** El mismo mueble con dos cálculos: despiece exacto y por medidas. */
const PARES: [string, string][] = [['librero', 'cot_librero'], ['tv', 'cot_tv'], ['escritorio', 'cot_escritorio'], ['barra', 'cot_barra']]

/** El trabajo recién abierto de una clave del catálogo; `undefined` si no existe. */
export function formInicial(clave: string, business: Business): QuoterForm | undefined {
  const { cfg, types, serv } = quoterSettings(business)
  const nueva = (type: string, x: Partial<QuoterForm> = {}): QuoterForm => ({ type, q: 1, km: DEFAULT_FORM.km, suave: true, pint: false, cub: true, xmat: 0, xhrs: 0, ...x })
  if (clave === 'recepcion' && !(RECEPTION_KEY in types)) return nueva(RECEPTION_KEY, { recep: DEFAULT_RECEPTION })
  const t = TEMPLATES.find((x) => x.key === clave)
  if (t) {
    if (clave === 'disenador') return undefined
    return formDeBase({ ...initialBase(cfg), key: t.key, values: defaultValues(t), opts: { ...defaultOpts(cfg, t), ...(clave === 'cocina' && { cubierta: true }) }, ...(clave === 'cocina' && { kitchen: structuredClone(DEFAULT_KITCHEN) }) }, business)
  }
  if (clave === BOARD_KEY && !(BOARD_KEY in types)) return nueva(BOARD_KEY, { board: DEFAULT_BOARD })
  if (clave === TABLAS_KEY && !(TABLAS_KEY in types)) return nueva(TABLAS_KEY, { tablas: DEFAULT_TABLAS })
  if (clave.startsWith('srv_')) {
    const s = SERVICES.find((x) => x.key === clave.slice(4) && isOn(x.key, serv))
    return s && formDeServicio({ key: s.key, values: serviceDefaults(s) }, business)
  }
  if (!clave.startsWith('cot_')) return undefined
  const type = clave.slice(4)
  if (!(type in types)) {
    if (type === DESK_KEY) return nueva(type, { desk: DEFAULT_DESK })
    if (type === SIMPLE_KEY) return nueva(type, { simple: DEFAULT_SIMPLE })
    if (type === PICNIC_KEY) return nueva(type, { picnic: { ...DEFAULT_PICNIC, ...business.quoter?.extras?.picnic } })
    if (type === NIDO_KEY) return nueva(type, { nido: DEFAULT_BASE })
    if (type === TAPIZ_KEY) return nueva(type, { tapiz: { ...DEFAULT_TAPIZ, ...business.quoter?.extras?.tapiz } })
    if (type === TARIMA_KEY) return nueva(type, { tarima: { ...DEFAULT_TARIMA, ...business.quoter?.extras?.tarima } })
    if (!(type in BUILTIN_MEASURED)) return undefined
  }
  if (type === 'otro') return undefined
  const kind = MEASURED_KIND[type]
  return nueva(type, kind ? { med: structuredClone(kind === 'closet' ? CLOSET_CASA : DEFAULT_SPECS[kind]) } : {})
}

/** El modelo a veces cambia una letra de la clave: se busca la que toca antes de rendirse. */
export function claveDe(raw: string, business: Business): string | undefined {
  const k = raw.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_')
  const exact = (x: string) => TEMPLATES.find((t) => t.key.toLowerCase() === x)?.key
  for (const x of [k, `cot_${k}`, k.replace(/^(cot|base)_/, '')]) { const c = exact(x) ?? x; if (formInicial(c, business)) return c }
  return undefined
}

function elegirClave(clave: string, datos: FichaDato[], business: Business, usados: Record<string, number>): string {
  // El clóset por torres no tiene ancho: con medida del frente se cotiza por medidas.
  if (clave === 'closet' && datos.some((d) => ['ancho', 'largo', 'frente'].includes(d.campo)) && formInicial('cot_closet', business)) return 'cot_closet'
  const par = PARES.find((p) => p.includes(clave))
  // Con patas de madera va el de despiece exacto, que sabe cortarlo; la tele con patas ya no es la flotante.
  if (datos.some((d) => (/^patas?$/i.test(d.campo) && d.valor > 0) || /^(altoSinPatas|cuerpo)$/i.test(d.campo))) {
    if (clave === 'tv' || clave === 'cot_tv') return 'tv_piso'
    if (par && CON_PATAS.includes(par[0])) return par[0]
  }
  if (!par) return clave
  const [exacta, rapida] = par
  const quiere = (usados[rapida.slice(4)] ?? 0) > (usados[`base:${exacta}`] ?? 0) ? rapida : exacta
  if (quiere === clave) return clave
  // Solo si el otro cálculo aguanta todo lo que se dijo; si no, se queda el que sí puede.
  const f = formInicial(quiere, business)
  const campos = f && abrir(f, business)?.campos
  const cabe = campos && datos.every((d) => { const c = buscaCampo(campos, d.campo); if (!c) return false; if (c.u === 'n' || c.max === undefined) return true; const mm = aMm(d.valor, d.unidad).mm / FACTOR[c.u]; return mm <= c.max && mm >= (c.min ?? 0) })
  return cabe ? quiere : clave
}

const productoDe = (clave: string, products: Product[]) => {
  const id = clave.replace(/^prod_/, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
  const vivos = products.filter((p) => !p.deletedAt)
  return clave.startsWith('prod_') ? (id.length >= 6 ? vivos.find((p) => p.id.replace(/[^a-z0-9]/gi, '').toLowerCase().startsWith(id)) : undefined) : vivos.find((p) => p.name.trim().toLowerCase() === clave.trim().toLowerCase())
}

/** Una parte del mueble: «nicho abierto en medio» o «un módulo sin puertas» no dejan abierto el mueble completo. */
const PARTE = /(?<![a-z])(?:nichos?|modulos?|espacios?|huecos?|repisas?|entrepanos?|partes?|seccion(?:es)?|torres?|cubos?|areas?|lados?|extremos?|esquinas?|centro|compartimentos?|zapateras?|maleteros?|costados?|divisiones|division|cajon(?:es)?|cajoneras?|puertas?|mitad|en\s*medio)(?![a-z])/
/** Antes de la palabra: «abajo abierto», «lo de arriba sin puertas». */
const ANTES = /^\s*(?:(?:closets?|roperos?|muebles?|solo|nada|mas|nomas|todo|lo|la|el|de|por|parte)\s+)*(?:abajo|arriba)\s*$/
/** Después de la palabra: «abierto de un lado», «abierto abajo», «sin puertas en la zapatera». «Abierto con nicho» sigue siendo el clóset abierto. */
const LUGAR = String.raw`(?:(?:de|del|en|por|a|al|hacia)\s+)`, ART = String.raw`(?:(?:el|la|lo|los|las|un|una|cada|otro|otra|solo)\s+)*`
const DESPUES = new RegExp(String.raw`^\s*(?:(?:solo|nada\s+mas|nomas)\s+)?(?!de\s+arriba\s+(?:a|hasta|para)\s+abajo|de\s+(?:lado\s+a\s+lado|extremo\s+a\s+extremo))(?:${LUGAR}*${ART}(?:abajo|arriba|enmedio|medio|mitad|(?:un|otro)\s+(?:lado|extremo))|${LUGAR}+${ART}(?:nichos?|modulos?|espacios?|huecos?|repisas?|partes?|seccion(?:es)?|torres?|cubos?|areas?|lados?|extremos?|esquinas?|centro|compartimentos?|zapateras?|maleteros?|costados?|division(?:es)?|cajon(?:es)?|cajoneras?|derecha|izquierda))(?![a-z])`)
const NUMEROS: Record<string, number> = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 }
/**
 * Lo que dice un texto escrito a mano de las puertas y los cajones: «abierto», «sin puertas», «con 2 puertas», «sin cajones».
 * `resto`: el texto sin esas palabras. `abierto`: las puertas se quitaron por esa palabra; `con`: dijo que sí lleva puertas.
 */
export function leerPuertas(texto: string): { puertas?: number; cajones?: number; abierto?: boolean; con?: boolean; resto: string } {
  const out: { puertas?: number; cajones?: number; abierto?: boolean; con?: boolean } = {}
  const partes = llanito(texto).split(/([,;:\n]|\.(?!\d)|(?<![a-z])(?:y|pero)(?![a-z]))/)
  const resto = partes.map((t0) => {
    let t = t0.replace(/(?<![a-z0-9.])(\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s*(puerta|cajon)(?:e?s)?(?![a-z0-9])/g, (_, n: string, q: string) => { out[q === 'puerta' ? 'puertas' : 'cajones'] ??= NUMEROS[n] ?? Number(n); return ' ' })
    const parte = (antes: string, despues = '') => PARTE.test(antes) || ANTES.test(antes) || DESPUES.test(despues)
    t = t.replace(/(?<![a-z])(?:sin|no\s+(?:quiero|lleva|lleve)(?:\s+con)?)\s+(?:las\s+|los\s+)?(puertas?|cajon(?:es)?)(?![a-z])/g, (x, q: string, i: number, s: string) => { if (!parte(s.slice(0, i), s.slice(i + x.length))) out[q.startsWith('p') ? 'puertas' : 'cajones'] ??= 0; return ' ' })
    t = t.replace(/(?<![a-z])con\s+(?:las\s+|sus\s+|los\s+)?(puertas?|cajon(?:es)?)(?![a-z])/g, (_, q: string, i: number, s: string) => { if (q.startsWith('p') && !parte(s.slice(0, i))) out.con = true; return ' ' })
    return t.replace(/(?<![a-z])abiert[oa]s?(?![a-z])/g, (x, i: number, s: string) => { if (!parte(s.slice(0, i), s.slice(i + x.length))) out.abierto = true; return ' ' })
  }).join('')
  // Decir que lleva puertas pesa más que un «abierto» suelto.
  const abierto = !!out.abierto && !out.con && out.puertas === undefined
  return { ...(out.puertas !== undefined ? { puertas: out.puertas } : abierto && { puertas: 0 }), ...(out.cajones !== undefined && { cajones: out.cajones }), ...(abierto && { abierto }), ...(out.con && { con: true }), resto }
}
const llanito = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

const MAS_PATAS = /(?<![a-z])mas\s+(?:las\s+|unas\s+|sus\s+)?patas?(?![a-z])/
/**
 * Las patas de madera de un texto escrito a mano: «70 con patas de 35», «35 más patas de 35», «sin patas». `alto` y `cuerpo` traen el
 * número que va pegado antes: con «con» ya incluye las patas; con «más», no. `resto`: el texto sin esas palabras. Las niveladoras no cuentan.
 */
export function leerPatas(texto: string): { datos: FichaDato[]; resto: string } {
  const datos: FichaDato[] = [], N = String.raw`(\d+(?:[.,]\d+)?)\s*(mts?|metros?|cms?|centimetros|mm|m)?(?![a-z0-9])`, OTRA = String.raw`(?!\s*(?:de\s+)?(?:nivelador|regulable|metal|fierro|panel|tubo))`
  const de = (campo: string, n: string, u: string | undefined, dicho: string): FichaDato => ({ campo, valor: Number(n.replace(',', '.')), unidad: !u ? 'sin_unidad' : u === 'mm' ? 'mm' : u.startsWith('c') ? 'cm' : 'm', dicho, origen: 'dicho' })
  let t = llanito(texto).replace(new RegExp(String.raw`(?<![a-z])sin\s+(?:las\s+)?patas?(?![a-z])${OTRA}`), (x) => { datos.push({ campo: 'patas', valor: 0, unidad: 'pieza', dicho: x, origen: 'dicho' }); return ' ' })
  if (datos.length) return { datos, resto: t }
  const patas = String.raw`(?:(?:las|unas|sus|4|cuatro)\s+)?patas?(?![a-z])(?:\s+de\s+madera)?`
  t = t.replace(new RegExp(String.raw`(?:(?<![\d.,x])${N}\s*(de\s+(?:alto|altura)\s*)?)?(?<![a-z])(con|mas|y|\+)\s*(?:${patas}${OTRA}(?:\s*(?:de\s+)?${N})?|${N}\s*de\s+${patas}${OTRA})`), (x, a, ua, esAlto, une: string, p1, u1, p2, u2) => {
    const p = p1 ?? p2
    // De más de un metro y sin decir «de alto» es el ancho: ese número se queda en el texto.
    const antes = a && de(une === 'mas' || une === '+' ? 'altoSinPatas' : 'alto', a, ua, x.trim()), suyo = antes && (esAlto || aMm(antes.valor, antes.unidad).mm <= 1000)
    if (suyo) datos.push(antes)
    datos.push(p ? de('patas', p, u1 ?? u2, x.trim()) : { campo: 'patas', valor: PATA_NORMAL, unidad: 'mm', dicho: x.trim(), origen: 'calculado' })
    return a && !suyo ? ` ${a} ${ua ?? ''} ` : ' '
  })
  return { datos, resto: t }
}

/** Lo que escribió el cliente («lo quiero abierto», «con 2 puertas», «con patas de 20»), como datos del mueble. */
export function datosDeNota(nota: string): FichaDato[] {
  const { puertas, cajones, abierto } = leerPuertas(nota)
  const pz = (campo: string, valor: number | undefined, dicho: string): FichaDato[] => (valor === undefined ? [] : [{ campo, valor, unidad: 'pieza', dicho, origen: 'dicho' }])
  return [...pz('puertas', puertas, abierto ? 'abierto' : puertas === 0 ? 'sin puertas' : `${puertas} puertas`), ...pz('cajones', cajones, cajones === 0 ? 'sin cajones' : `${cajones} cajones`), ...leerPatas(nota).datos]
}

/**
 * Un clóset del que no se dijo si lleva puertas va completo, como lo cobra el dueño: puertas en todo el frente y sus cajones
 * por metro. «Abierto», «sin puertas» o un número se respetan. `ofrece`: las puertas que se pusieron solas (se ofrece quitarlas)
 * o que se quitaron por decir «abierto» (se ofrece ponerlas).
 */
function closetPorDecir(m: FichaMueble, clave: string, datos: Dicho[], mueble: number, base: QuoterForm, business: Business): { datos: Dicho[]; ofrece?: 'sin' | 'con'; completas: number } | undefined {
  if (!['cot_closet', 'closet', 'ropero', 'closet_corredizo'].includes(clave)) return undefined
  const p = ponerDatos(base, datos, mueble, business), v = p?.form.med ? closetDeMedidas(p.form.med) : p?.form.base && closetDe(p.form.base)
  if (!p || !v) return undefined
  const dicho = leerPuertas([...m.detalles, ...m.datos.map((d) => d.dicho)].join(', ')), abierto = dicho.puertas === 0
  const cuantas = p.puestos.includes('puertas'), tipo = clave === 'closet_corredizo' || p.puestos.some((k) => k.startsWith('corrediza'))
  const todo = closetCompleto({ ...v, puertas: 1 }, quoterSettings(business).cfg), med = p.form.med
  // Por medidas, las que lo dejan como el clóset de la casa: valen lo mismo por metro.
  if (med && med.cajones > 0 && todo.cajones) todo.puertas = puertasCasa({ ...med, tv: 5 }) ?? todo.puertas
  // Los cajones van parejos por torre: los del metro o, si no salen, los más cercanos hacia abajo.
  const largo = v.ancho / 10
  let cajones = todo.cajones
  while (cajones > 0 && clave === 'cot_closet' && repartir(clave, { largo, torres: p.valores.torres }, { cajones }).aviso?.includes('quedan')) cajones--
  if (clave === 'closet') cajones -= cajones % Math.max(1, p.valores.torres)
  const pz = (campo: string, valor: number): Dicho => ({ campo, valor, unidad: 'pieza' })
  // Las puertas con que queda: las que se pidieron, las del corredizo o, si se dijo «abierto», ninguna (aunque el ropero traiga de fábrica).
  const quedan = cuantas || (tipo && clave !== 'cot_closet') ? p.valores.puertas ?? todo.puertas : abierto ? 0 : todo.puertas
  const ofrece = dicho.abierto && !quedan ? 'con' as const : !cuantas && !tipo && !abierto && !dicho.con ? 'sin' as const : undefined
  return { completas: todo.puertas, ...(ofrece && { ofrece }), datos: [...(cuantas || (tipo && clave !== 'cot_closet') ? [] : [pz('puertas', abierto ? 0 : todo.puertas)]), ...(p.puestos.includes('cajones') ? [] : [pz('cajones', cajones)])] }
}

/** Lo que se puso, en palabras: «ancho 2.40 m, 6 cajones, corredizas». */
function enPalabras(p: Puesto): string {
  const out: string[] = []
  for (const k of p.puestos) {
    const c = p.campos.find((x) => x.k === k)
    if (!c || k === 'cantidad') continue
    const n = p.valores[k], cosa = c.label.toLowerCase().replace(/^puertas abatibles$/, 'puertas')
    if (n === undefined) continue
    if (k === 'patas' && !n) out.push('sin patas de madera')
    else if (c.choices === SINO || (c.choices?.length === 2 && c.choices.every(([x]) => x === 0 || x === 1))) out.push(n ? c.label.toLowerCase() : `sin ${c.label.toLowerCase()}`)
    else if (c.choices) out.push(`${c.label.toLowerCase()}: ${(c.choices.find(([x]) => x === n)?.[1] ?? n).toString().replace(/^\p{Lu}(?=\p{Ll})/u, (x) => x.toLowerCase())}`)
    else if (c.u === 'n') out.push(n === 0 ? `sin ${cosa}` : n === 1 ? `1 ${cosa.replace(/ones$/, 'ón').replace(/s$/, '')}` : `${quita0(n)} ${cosa}`)
    else out.push(`${c.label.toLowerCase()} ${medidaTexto(Math.round(n * FACTOR[c.u]))}`)
  }
  return out.join(', ')
}

/** Lo que falta, como pregunta con botones para el campo que se pueda; si no, solo el texto. */
function preguntaDe(falta: string, p: Puesto[]): Pregunta | undefined {
  const m = /^(?:(\d+)\.)?([a-z_A-Z]+)$/.exec(falta.trim())
  if (!m) return { texto: /[¿?]/.test(falta) ? falta : `Falta: ${falta}.`, botones: [] }
  const i = Number(m[1] ?? 0), x = p[i] ?? p[0]
  if (x && /^patas?$/i.test(m[2]) && x.campos.some((y) => y.k === 'patas')) {
    if (x.altos) return preguntaPatas(i, x.altos)
    if (x.valores.patas > 0) return undefined
    const { alto } = x.valores
    return { texto: '¿De cuánto van las patas? El alto es con todo y patas.', botones: [100, 150, 200].map((mm) => ({ texto: medidaTexto(mm), cambios: [['alto', alto], ['patas', mm]].map(([campo, valor]) => ({ mueble: i, campo: String(campo), op: 'poner' as const, valor: Number(valor), unidad: 'mm' as const })) })) }
  }
  const c = x && buscaCampo(x.campos, m[2])
  if (!x || !c || x.puestos.includes(c.k)) return undefined
  const pone = (texto: string, ...cs: [string, number][]) => ({ texto, cambios: cs.map(([campo, valor]) => ({ mueble: i, campo, op: 'poner' as const, valor, unidad: 'sin_unidad' as const })) })
  if (c.k === 'puertas' && x.campos.some((y) => y.k === 'corredizas')) return { texto: '¿Con puertas o abierto?', botones: [pone('Abierto', ['puertas', 0]), pone('Corredizas', ['corredizas', 1], ['puertas', 2]), pone('Con bisagras', ['corredizas', 0], ['puertas', 4])] }
  if (c.k === 'puertas') return { texto: '¿Con puertas o abierto?', botones: [pone('Abierto', ['puertas', 0]), pone('Con puertas', ['puertas', 2])] }
  if (c.choices) return { texto: c.k === 'forma' ? '¿La cocina es recta, en L o en U?' : `¿${c.label}?`, botones: c.choices.slice(0, 4).map(([n, l]) => pone(l.charAt(0).toUpperCase() + l.slice(1), [c.k, n])) }
  return { texto: `¿Cuánto mide de ${c.label.toLowerCase()}? Puse la medida normal.`, botones: [] }
}

/** Un color que se llama igual que uno del muestrario es ese, con su foto. */
const conMuestrario = (d: Design, business: Business): Design => {
  const sw = listSwatches(business).filter((s) => !s.kind && s.photo), es = (t: Tono): Tono => { const s = sw.find((x) => x.name.toLowerCase() === t.n.toLowerCase()); return s ? { ...t, n: s.name, m: s.id } : t }
  return sw.length ? cambiaTonos(d, es) : d
}
const vePuertas = (d: DisenoFoto) => d.frente.puertas > 0 || d.maletero.puertas > 0 || d.partes.some((p) => p.espacios.some((e) => e.lleva === 'puertas' || !!e.partido?.espacios.some((x) => x.lleva === 'puertas')))
/**
 * Arma en 3D el mueble de la foto con sus medidas de verdad y deja en `p` el trabajo, los conteos y lo que hay que revisar. Regresa lo que
 * falta preguntar; `undefined` si no se pudo: se queda el del catálogo (que se abre en 3D desde su botón).
 */
function enFoto(m: FichaMueble, p: Puesto, datos: FichaDato[], mueble: number, closet: ReturnType<typeof closetPorDecir>, business: Business): Pregunta[] | undefined {
  const { cfg } = quoterSettings(business), dicho: Record<string, number> = {}, f = p.form
  let b = f.base, mide: { ancho: number; alto: number; fondo: number } | undefined, normal = f.base && closet && closetDe(f.base)
  if (p.clave === 'cot_closet' && f.med) {
    // Un clóset por medidas se sigue cobrando por metro; con un tablero de otro precio se queda como está, para no cambiárselo.
    if (!(cfg.closetMl > 0) || f.mat) return undefined
    const c = closetDeMedidas(f.med), t = templateOf('closet')
    mide = { ancho: c.ancho, alto: c.alto, fondo: c.fondo }; normal = c
    b = { ...initialBase(cfg), key: p.clave, values: mide, opts: { ...defaultOpts(cfg, t), suave: f.suave, iguales: Math.min(MAX_IGUALES, Math.max(1, Math.round(f.q))), tv: 5, ...(c.sinFondo && { fondo: 'ninguno' as const }) } }
  }
  if (!b || !esCaja(b)) return undefined
  // Los conteos van como se dijeron, no como cupieron en la plantilla.
  for (const d of datos) if (d.origen === 'dicho') { const c = buscaCampo(p.campos, d.campo), k = c?.k ?? d.campo; if (!c || c.u === 'n') dicho[k === 'hojas' ? 'puertas' : k] = Math.round(d.valor); else dicho[k] = p.valores[k] }
  const visto = (...ks: string[]) => datos.some((d) => d.origen !== 'calculado' && ks.includes(buscaCampo(p.campos, d.campo)?.k ?? '')), sinAncho = !visto('ancho', 'largo') && !(p.clave === 'closet' && visto('torres'))
  const lo = { dicho, normal, sinMedida: { ancho: sinAncho, alto: !visto('alto', 'altoSinPatas') }, ...(mide && { mide, nombre: 'Clóset' }) }
  // Si lo que se vio del clóset no se puede armar, va con lo normal adentro.
  const r: DeFoto | undefined = disenoDeFoto(m.diseno, b, lo, cfg) ?? (closet && m.diseno ? disenoDeFoto(undefined, b, lo, cfg) : undefined)
  if (!r) return undefined
  p.form = nuevo(formDeBase({ ...r.base, design: conMuestrario(r.base.design!, business) }, business, f.km))
  // Lo que la plantilla no aguantaba (8 cajones, repisas que no lleva) aquí sí salió.
  p.avisos = p.avisos.filter((a) => (a.campo ? !/caj|puert|hoja|repis|entrep|tub|column|divis|torre|secc/i.test(a.campo) : !/cajones|puertas/i.test(a.texto) || /no dan/.test(a.texto)))
  const contado = (k: 'cajones' | 'puertas') => { const d = datos.find((x) => x.origen === 'visto' && buscaCampo(p.campos, x.campo)?.k === k); if (d && Math.round(d.valor) !== r[k]) p.avisos.push({ mueble, campo: k, nivel: 'revisar', texto: `En la foto conté ${quita0(d.valor)} ${k} y en el 3D quedaron ${r[k]}. Revisa.` }) }
  contado('cajones'); contado('puertas')
  for (const texto of r.dudas) p.avisos.push({ mueble, nivel: 'revisar', texto })
  if (r.base.design?.origen?.lista) p.avisos.push({ mueble, nivel: 'info', texto: 'Parte de tu precio de lista y sube o baja según el material que lleva.' })
  p.valores = { ...p.valores, cajones: r.cajones, puertas: r.puertas }
  p.puestos = p.puestos.filter((k) => !/^(torres|columnas|secciones|divisiones|repisas|entrepanos|porColumna|puertasBajo|puertasArriba)$/.test(k) || dicho[k] !== undefined)
  // Lo que falta: el ancho, que mueve el precio, y lo que no se ve adentro.
  const pone = (texto: string, campo: string, valor: number, unidad: Unidad) => ({ texto, cambios: [{ mueble, campo, op: 'poner' as const, valor, unidad }] }), out: Pregunta[] = []
  const W = r.base.values.ancho, paso = W < 700 ? 50 : 100, a = (x: number) => Math.round(x / paso) * paso
  if (sinAncho) out.push({ texto: `¿Cuánto mide de ancho? Puse ${medidaTexto(W)}.`, botones: [...new Set([a(W * 0.8), W, a(W * 1.2)])].map((x) => pone(medidaTexto(x), 'ancho', x, 'mm')) })
  if (r.sinVer) out.push({ texto: r.sinVer > 1 && !closet ? 'No se ve adentro: ¿cuántas repisas lleva cada espacio?' : 'No se ve adentro: ¿cuántas repisas?', botones: (closet ? [0, 2, 4, 6] : [0, 1, 2, 3]).map((n) => pone(n ? String(n) : 'Ninguna', 'repisasAdentro', n, 'pieza')) })
  return out
}

/** De la ficha a muebles listos para el Cotizador, con su precio. `usados`: cuántas guardadas hay por clave (7.4). */
export function resolverFicha(f: Ficha, business: Business, products: Product[], usados: Record<string, number> = {}): FichaResuelta {
  const { cfg, types, mats, over } = quoterSettings(business)
  const items: EntradaItem[] = [], avisos: FichaAviso[] = [], preguntas: Pregunta[] = [], entendi: string[] = [], desc: string[] = [], puestos: Puesto[] = [], donde: number[] = [], en3D = new Set<number>()
  let precioCents = 0
  f.muebles.forEach((m, i) => {
    // Si la clave es de un mueble del catálogo, va el mueble con sus medidas aunque haya un producto que se llame igual.
    const c0 = m.clave.startsWith('prod_') ? undefined : claveDe(m.clave, business)
    const prod = productoDe(m.clave, products)
    if (prod && c0) avisos.push({ mueble: i, nivel: 'info', texto: `Puse el mueble a la medida. En tu inventario también tienes «${prod.name}» de ${formatMoney(prod.priceCents)}.` })
    if (prod && !c0) {
      const pz = m.datos.find((d) => d.campo === 'piezas' || d.campo === 'cantidad')
      const q = Math.max(1, Math.round(pz && m.cantidad === 1 ? pz.valor : m.cantidad))
      donde.push(i)
      items.push({ kind: 'product', productId: prod.id, q, label: prod.name })
      precioCents += prod.priceCents * q
      entendi.push(`${q > 1 ? `${q} × ` : ''}${prod.name}`)
      return
    }
    if (!c0) { avisos.push({ mueble: i, nivel: 'error', texto: `No reconocí «${m.clave.replace(/^(cot|srv|prod)_/, '').replace(/_/g, ' ')}».` }); return }
    // «Nicho abierto» no es un clóset sin puertas, aunque quien leyó el mensaje lo haya puesto como 0 puertas.
    let datos = m.datos.filter((d) => !(d.campo === 'puertas' && d.valor === 0 && /abiert|sin\s+(las\s+)?puerta/i.test(d.dicho) && leerPuertas(d.dicho).puertas === undefined))
    // La cocina se dice con sus paredes: con dos es en L y con tres en U, salvo que se diga otra cosa.
    if (c0 === 'cocina' && !datos.some((d) => d.campo === 'forma')) {
      const n = datos.some((d) => /^(paredC|c)$/i.test(d.campo)) ? 3 : datos.some((d) => /^(paredB|b)$/i.test(d.campo)) ? 2 : 1
      if (datos.length) datos = [...datos, { campo: 'forma', valor: n, unidad: 'sin_unidad', dicho: '', origen: 'calculado' }]
      if (n === 1) preguntas.push({ texto: '¿La cocina es recta, en L o en U?', botones: [[1, 'Recta'], [2, 'En L'], [3, 'En U']].map(([v, t]) => ({ texto: String(t), cambios: [{ mueble: i, campo: 'forma', op: 'poner' as const, valor: Number(v), unidad: 'sin_unidad' as const }] })) })
    }
    // «35 más patas de 35»: ese alto es el del mueble sin las patas, aunque quien leyó el mensaje lo haya puesto como total.
    if (datos.some((d) => /^patas?$/i.test(d.campo)) && !datos.some((d) => /^(altoSinPatas|cuerpo)$/i.test(d.campo)) && datos.some((d) => MAS_PATAS.test(llanito(d.dicho)))) datos = datos.map((d) => (/^(alto|altura)$/i.test(d.campo) ? { ...d, campo: 'altoSinPatas' } : d))
    // Con el reparto de la foto va el de despiece exacto, que es el que se edita en 3D.
    const clave = elegirClave(c0, datos, business, m.diseno ? {} : usados)
    const base = formInicial(clave, business)!
    const conQ: Dicho[] = m.cantidad > 1 && !datos.some((d) => d.campo === 'cantidad') ? [...datos, { campo: 'cantidad', valor: m.cantidad, unidad: 'pieza' }] : datos
    const closet = closetPorDecir(m, clave, conQ, i, base, business)
    const p = ponerDatos(base, [...conQ, ...(closet?.datos ?? [])], i, business)
    if (!p) return
    if (closet) {
      // De los cajones que nadie pidió no se avisa cómo se repartieron.
      if (closet.datos.some((d) => d.campo === 'cajones')) p.avisos = p.avisos.filter((a) => a.campo || !/cajones/i.test(a.texto))
    }
    const ac = ponerAcabado(p.form, m.color, m.material, business)
    // Es un mueble nuevo: piezas corregidas y precios de hoy (el que se dice es el que saldrá en el Cotizador).
    p.form = nuevo(ac.form)
    const foto = m.en3D ? enFoto(m, p, datos, i, closet, business) : undefined
    if (foto) { p.preguntas.push(...foto); en3D.add(i) }
    if (closet && !(foto && p.valores.puertas && closet.ofrece === 'sin' && m.diseno && vePuertas(m.diseno))) {
      if (closet.ofrece === 'con') p.preguntas.push({ texto: 'Va abierto, sin puertas. ¿Lo quieres con puertas?', botones: [{ texto: 'Con puertas', cambios: [{ mueble: i, campo: 'puertas', op: 'poner', valor: closet.completas, unidad: 'pieza' }] }] })
      if (closet.ofrece === 'sin') p.preguntas.push({ texto: `Va completo: ${enPalabras({ ...p, puestos: ['puertas', 'cajones'] }).replace(', ', ' y ')}. ¿Lo quieres abierto?`, botones: [{ texto: 'Sin puertas', cambios: [{ mueble: i, campo: 'puertas', op: 'poner', valor: 0, unidad: 'pieza' }] }] })
    }
    puestos[i] = p
    avisos.push(...p.avisos); preguntas.push(...p.preguntas)
    if (f.cliente.km !== undefined) p.form = { ...p.form, km: f.cliente.km }
    // El flete va una vez: solo en el primero.
    if (items.some((x) => x.kind === 'form')) p.form = { ...p.form, km: 0 }
    const nombre = displayName(types, p.form, cfg)
    const nota = [...ac.nota, ...m.detalles]
    if (nota.length) desc.push(f.muebles.length > 1 ? `${nombre}: ${nota.join(', ')}` : nota.join(' · '))
    const origen: Record<string, Origen> = {}
    for (const d of datos) { const c2 = buscaCampo(p.campos, d.campo); const k = c2?.k === 'altoSinPatas' ? 'alto' : c2?.k; if (k && p.puestos.includes(k)) origen[k] = d.origen }
    for (const d of closet?.datos ?? []) origen[d.campo] = 'calculado'
    const line = lineOf(cfg, types, p.form, mats, over)
    precioCents += line.priceCents
    const q = displayQty(p.form), dicho = enPalabras(p)
    entendi.push(`${q > 1 ? `${quita0(q)} × ` : ''}${nombre}${dicho ? `, ${dicho}` : line.detail ? ` con medidas normales` : ''}${m.color ? `, color ${m.color}` : ''}`)
    donde.push(i)
    items.push({ kind: 'form', form: p.form, label: nombre, origen })
  })
  for (const x of f.falta) {
    // En uno armado de la foto los conteos ya se saben, y del ancho ya se preguntó.
    const [, i, campo] = /^(?:(\d+)\.)?([a-z_A-Z]+)$/.exec(x.trim()) ?? []
    if (campo && en3D.has(Number(i ?? 0)) && !/^(alto|altura|fondo|patas?)$/i.test(campo)) continue
    const p = preguntaDe(x, puestos)
    if (p && !preguntas.some((y) => y.texto === p.texto)) preguntas.push(p)
  }
  // Los avisos y preguntas apuntan a lo que sí se pudo armar, en su orden.
  const lugar = (i: number) => Math.max(0, donde.indexOf(i))
  const alItem = (p: Pregunta): Pregunta => ({ ...p, botones: p.botones.map((b) => ({ ...b, cambios: b.cambios.map((c) => ({ ...c, mueble: lugar(c.mueble) })) })) })
  return { items, precioCents, entendi: entendi.join(' · '), avisos: avisos.map((a) => ({ ...a, mueble: lugar(a.mueble) })), preguntas: preguntas.slice(0, 2).map(alItem), cliente: f.cliente, ...(desc.length && { desc: desc.join('\n') }) }
}

/** Lo que se pide cambiar, aunque el modelo lo haya mandado como mueble en vez de como cambios. */
export function cambiosDe(f: Ficha): FichaCambio[] {
  if (f.cambios.length) return f.cambios
  const m = f.muebles[0]
  if (!m) return []
  return [
    ...m.datos.map((d) => ({ mueble: 0, campo: d.campo, op: 'poner' as const, valor: d.valor, unidad: d.unidad })), ...(m.cantidad > 1 ? [{ mueble: 0, campo: 'cantidad', op: 'poner' as const, valor: m.cantidad, unidad: 'pieza' as const }] : []),
    ...(m.color ? [{ mueble: 0, campo: 'color', op: 'poner' as const, texto: m.color }] : []), ...(m.material ? [{ mueble: 0, campo: 'material', op: 'poner' as const, texto: m.material }] : []),
  ]
}

/** «El mismo pero de 2.60»: cambia lo que hay en pantalla, sea el trabajo que sea, y dice qué era y qué quedó. */
export function aplicarCambios(actual: QuoterForm, cambios: FichaCambio[], business: Business): { form: QuoterForm; antesDespues: string[]; avisos: FichaAviso[]; /** Color o material que no tiene precio propio: va a la descripción. */ desc?: string; preguntas?: Pregunta[] } {
  const a = abrir(actual, business)
  if (!a) return { form: actual, antesDespues: [], avisos: [{ mueble: 0, nivel: 'error', texto: 'Este trabajo no se puede cambiar desde aquí: cámbialo en la pantalla.' }] }
  const datos: Dicho[] = [], avisos: FichaAviso[] = [], antesDespues: string[] = []
  let color = '', material = ''
  const va: Record<string, number> = {}
  for (const c of cambios) {
    if (/^color$/i.test(c.campo)) { color = c.texto ?? ''; continue }
    if (/^(material|tablero)$/i.test(c.campo)) { material = c.texto ?? ''; continue }
    if (/^(mango)$/i.test(c.campo) && c.valor === undefined) { datos.push({ campo: c.campo, valor: c.op === 'quitar' ? 0 : 1, unidad: 'sin_unidad' }); continue }
    // «Con patas», sin decir cuánto miden: las normales.
    if (/^patas?$/i.test(c.campo) && c.valor === undefined && c.op !== 'quitar') { datos.push({ campo: 'patas', valor: PATA_NORMAL, unidad: 'mm', origen: 'calculado' }); continue }
    const f = buscaCampo(a.campos, c.campo)
    if (c.valor === undefined || !f) { datos.push({ campo: c.campo, valor: c.valor ?? 0, unidad: c.unidad ?? 'sin_unidad' }); continue }
    if (c.op === 'poner' || f.choices) { datos.push({ campo: c.campo, valor: f.choices === SINO && c.op === 'quitar' ? 0 : c.valor, unidad: c.unidad ?? 'sin_unidad' }); continue }
    // «10 cm más bajo», «quítale un cajón»: se parte de lo que hay (o del cambio anterior sobre el mismo campo).
    const s = c.op === 'sumar' ? 1 : -1, hoy = va[f.k] ?? a.valores[f.k] ?? 0
    // Aquí un número suelto es lo que se mueve, no lo que mide: de 5 en adelante son centímetros.
    const u = c.unidad ?? 'sin_unidad'
    const paso = f.u === 'n' ? Math.round(c.valor) : aMm(c.valor, u === 'sin_unidad' || u === 'pieza' ? (c.valor < 3 ? 'm' : 'cm') : u).mm / FACTOR[f.u]
    const fin = Math.max(f.u === 'n' ? (f.min ?? 0) : 0, hoy + s * paso)
    va[f.k] = fin
    datos.push({ campo: f.k, valor: f.u === 'n' ? fin : fin * FACTOR[f.u], unidad: f.u === 'n' ? 'pieza' : 'mm' })
  }
  const p = ponerDatos(actual, datos, 0, business, true)!
  avisos.push(...p.avisos)
  const ac = ponerAcabado(p.form, color, material, business)
  // También se dice lo que se movió sin pedirlo (al quitar una torre, los cajones ya no salen parejos).
  const deLado = p.campos.map((c) => c.k).filter((k) => /^(cajones|puertas|torres|columnas|cajoneras)$/.test(k) && !p.puestos.includes(k))
  for (const k of [...p.puestos, ...deLado]) {
    const c = p.campos.find((x) => x.k === k)
    const x = p.antes[k], y = p.valores[k]
    if (!c || x === undefined || y === undefined || Math.abs(x - y) < 1e-9) continue
    const di = (n: number) => (c.choices ? (c.choices.find(([v]) => v === n)?.[1] ?? String(n)) : c.u === 'n' ? quita0(n) : c.u === 'm' ? quita0(n) : quita0((n * FACTOR[c.u]) / 10))
    antesDespues.push(`${c.label}: ${di(x)} → ${di(y)}${c.choices || c.u === 'n' ? '' : c.u === 'm' ? ' m' : ' cm'}`)
  }
  // Llevaba patas de madera sin su alto dicho: al quitarlas no hay número que comparar.
  if (actual.base?.opts.apoyo === 'madera' && p.form.base?.opts.apoyo !== 'madera' && !p.antes.patas) antesDespues.push('Sin patas de madera')
  if (color) antesDespues.push(`Color: ${color}`)
  if (material) antesDespues.push(`Material: ${material}`)
  return { form: actual.tv ? sellar(ac.form, actual.tv) : ac.form, antesDespues, avisos, ...(ac.nota.length && { desc: ac.nota.join(' · ') }), ...(p.preguntas.length && { preguntas: p.preguntas }) }
}

// ---------------------------------------------------------------------------------------------------------------------
// Para el modelo

/** Los valores de un trabajo, campo por campo (cajones y puertas en total). */
export const valoresDe = (form: QuoterForm, business: Business): { clave: string; valores: Record<string, number> } | undefined => { const a = abrir(form, business); return a && { clave: a.clave, valores: a.valores } }

/** Lo que hay en pantalla, en una línea, para que «el mismo pero de 2.60» sepa a qué se refiere. */
export function fichaDeForm(form: QuoterForm, business: Business): string {
  const a = abrir(form, business)
  if (!a) return ''
  const { cfg, types } = quoterSettings(business)
  return `${a.clave} (${displayName(types, form, cfg)}): ${a.campos.filter((c) => a.valores[c.k] !== undefined && (a.valores.patas > 0 || !/^(patas|altoSinPatas)$/.test(c.k))).map((c) => `${c.k}=${quita0(a.valores[c.k])}${c.u === 'n' ? '' : c.u}`).join(', ')}`
}

/** Los campos de una clave con su valor de siempre, para la lista que lee quien ve la foto. */
export function camposDe(clave: string, business: Business): { k: string; label: string; def: number; choices?: [number, string][] }[] {
  const f = formInicial(clave, business), a = f && abrir(f, business)
  return (a?.campos ?? []).filter((c) => c !== CANTIDAD).map((c) => ({ k: c.k, label: `${c.label}${c.u === 'n' ? '' : ` (${c.u})`}`, def: Math.round((a!.valores[c.k] ?? 0) * 100) / 100, ...(c.choices && { choices: c.choices }) }))
}

/** Un trabajo que ya tiene su precio a la vista (los muebles de un plano). `form`: con qué se calculó; sin él, el precio se puso a mano. */
export type Renglon = { nombre: string; cents: number; q: number; form?: QuoterForm }
/**
 * Los renglones de un plano para el Cotizador, cada uno con el precio que se veía: en pantalla queda el primero cuyo precio
 * sale igual del cálculo y los demás van en la lista tal cual. `undefined` si ninguno tiene precio.
 */
export function renglonesAEntrada(rs: Renglon[], business: Business): { items: EntradaItem[]; lines?: QLine[]; avisos: FichaAviso[]; precioVistoCents: number } | undefined {
  const { cfg, types, mats, over } = quoterSettings(business)
  const con = rs.filter((r) => r.cents > 0)
  if (!con.length) return undefined
  const aMano = (q: number): QuoterForm => ({ type: 'otro', q, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0 })
  const todos = con.map((r) => { const form = nuevo({ ...(r.form ?? aMano(r.q)), km: 0 }); return { r, form, line: lineOf(cfg, types, form, mats, over) } })
  const en = todos.findIndex((x) => x.r.form && x.line.priceCents === x.r.cents)
  const lines = todos.filter((_, i) => i !== en).map(({ r, line }): QLine => ({ ...line, name: r.nombre, priceCents: r.cents, ...(!r.form && { detail: '', costCents: 0, materialCents: 0, hours: 0 }) }))
  return {
    // Si todos traen precio puesto a mano, no hay mueble que poner en pantalla: van todos en la lista.
    items: en >= 0 ? [{ kind: 'form', form: todos[en].form, label: todos[en].r.nombre }] : [{ kind: 'product', productId: 'plano', q: 1, label: con[0].nombre }],
    ...(lines.length && { lines }), precioVistoCents: con.reduce((s, r) => s + r.cents, 0),
    avisos: [{ mueble: 0, nivel: 'info', texto: 'Va sin flete: si la obra está lejos, pon los kilómetros.' }, ...rs.filter((r) => !(r.cents > 0)).map((r) => ({ mueble: 0, nivel: 'revisar' as const, texto: `«${r.nombre}» no tiene precio: no lo pasé.` }))],
  }
}

/** Los muebles que se pueden cotizar por su nombre, para el buscador. */
export function mueblesConNombre(business: Business): { clave: string; nombre: string }[] {
  const { types } = quoterSettings(business)
  const claves = [...TEMPLATES.filter((t) => t.key !== 'disenador').map((t) => t.key), BOARD_KEY, ...Object.keys(types).filter((k) => k !== 'otro').map((k) => `cot_${k}`), ...[...Object.keys(BUILTIN_MEASURED), DESK_KEY, SIMPLE_KEY, PICNIC_KEY, NIDO_KEY, TAPIZ_KEY, TARIMA_KEY].filter((k) => !(k in types)).map((k) => `cot_${k}`)]
  return claves.flatMap((clave) => {
    const t = TEMPLATES.find((x) => x.key === clave), f = t ? undefined : formInicial(clave, business)
    return t ? [{ clave, nombre: t.name }] : f ? [{ clave, nombre: displayName(types, f, quoterSettings(business).cfg) }] : []
  })
}

/** Cuántas cotizaciones guardadas hay de cada mueble: con eso se escoge entre despiece exacto y por medidas (7.4). */
export async function usadosDe(businessId: string): Promise<Record<string, number>> {
  const usados: Record<string, number> = {}
  for (const q of await listQuotes(businessId)) if (q.quoter) { const k = learnKey(q.quoter); usados[k] = (usados[k] ?? 0) + 1 }
  return usados
}

/** Las claves del catálogo con sus campos, cortitas, para el resumen que lee el asistente. */
export function clavesCortas(business: Business): string {
  const { types, serv } = quoterSettings(business)
  const claves = [
    ...TEMPLATES.filter((t) => t.key !== 'disenador').map((t) => t.key), BOARD_KEY, ...Object.keys(types).filter((k) => k !== 'otro').map((k) => `cot_${k}`),
    ...[...Object.keys(BUILTIN_MEASURED), DESK_KEY, SIMPLE_KEY, PICNIC_KEY, NIDO_KEY, TAPIZ_KEY, TARIMA_KEY].filter((k) => !(k in types)).map((k) => `cot_${k}`), ...SERVICES.filter((s) => isOn(s.key, serv)).map((s) => `srv_${s.key}`),
  ]
  const corta = (c: Campo) => (c.choices ? (c.choices === SINO || (c.choices.length === 2 && c.choices.every(([n]) => n === 0 || n === 1)) ? `${c.k}[0/1]` : `${c.k}[${c.choices.map(([n, l]) => `${n} ${l.slice(0, 22)}`).join('|')}]`) : c.k)
  return claves.flatMap((clave) => {
    const f = formInicial(clave, business), a = f && abrir(f, business)
    if (!f || !a) return []
    const n = clave.startsWith('srv_') ? SERVICES.find((s) => `srv_${s.key}` === clave)!.name : displayName(types, f, quoterSettings(business).cfg)
    return [`${clave}=${n}${clave.startsWith('cot_') && f.med ? ' (por medidas)' : ''}: ${a.campos.filter((c) => c !== CANTIDAD).map(corta).join(',')}`]
  }).join('\n')
}
