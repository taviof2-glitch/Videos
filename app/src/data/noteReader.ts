// Lee medidas escritas o dictadas de corrido («puerta 80 por 2.10, muro 3 metros 20») y dice a qué campo va cada una.
// Todo se hace en el teléfono, sin internet. Nunca se tira nada: lo que no se reconoce queda como medida aparte y la frase
// original se guarda en la nota. Cuando algo pudo ser otra cosa, lo dice (`avisos`, `otra`).
import { cmTexto, leerCm } from './medida'
import { visitTemplate, type VisitField } from './visitSheet'

export type MedidaLeida = {
  /** El campo de la plantilla; sin él es una medida aparte con su nombre. */
  k?: string
  nombre: string
  mm: number
  /** Tal como se escribió. */
  dicho: string
  aviso?: string
  /** La otra medida que pudo querer decir (mm). */
  otra?: number
}
export type PiezaLeida = {
  /** Vacío: no dijo qué es, va en la pieza que ya está abierta. */
  kind: string
  /** De dónde es («Recámara», «Entrada»). */
  nombre?: string
  /** El número que le puso la persona («puerta 2»). */
  numero?: number
  /** Cuántas iguales («dos puertas de…»). */
  veces: number
  medidas: MedidaLeida[]
  textos: Record<string, string>
  avisos: string[]
}

const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

type Tok = { t: string; a: number; b: number; /** Cuánto vale, si no se lee tal cual («1,200», «78 3/4», «80½»). */ n?: number }
const VULGAR: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 }
const PARTES_DE = '1\\/2|[12]\\/3|[13]\\/4|[1357]\\/8|(?:1[135]|[13579])\\/16'
const TOKENS = new RegExp([
  `(\\d+)[\\s-]*([${Object.keys(VULGAR).join('')}])|([${Object.keys(VULGAR).join('')}])`, // 80½
  `(\\d+)[ -]+(${PARTES_DE})(?![\\d/])|(${PARTES_DE})(?![\\d/])`, // 78 3/4
  '([1-9],\\d{3})(?!\\d)(?!\\s*m(?:ts?|etros?)?(?![a-z]))|([1-9]\\.\\d{3})(?=\\s*(?:mm|mili))', // 1,200
  '\\d{2,3}(?=,\\d{3}(?!\\d))', // «80,210» son dos
  '\\d+(?:[.,]\\d+)?|[a-zñ]+|\\S'].join('|'), 'g')
/** Palabras, números y signos, con su lugar en el texto. */
function partir(texto: string): Tok[] {
  const out: Tok[] = []
  // Se quita el acento letra por letra para que los lugares no se muevan.
  const s = [...texto].map((c) => llano(c).slice(0, c.length) || ' ').join('')
  const quebrado = (q: string) => { const [a, b] = q.split('/').map(Number); return a / b }
  for (const m of s.matchAll(TOKENS)) {
    const [, e, v, v0, e2, q, q0, coma, punto] = m
    const n = v ? Number(e) + VULGAR[v] : v0 ? VULGAR[v0] : q ? Number(e2) + quebrado(q) : q0 ? quebrado(q0) : coma ? Number(coma.replace(',', '')) : punto ? Number(punto.replace('.', '')) : undefined
    out.push({ t: n === undefined ? m[0] : String(n), a: m.index, b: m.index + m[0].length, ...(n !== undefined && { n }) })
  }
  return out
}

const UNIDADES: Record<string, number> = { uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 }
const HASTA29: Record<string, number> = { diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiun: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29 }
const DECENAS: Record<string, number> = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 }
const CENTENAS: Record<string, number> = { cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 }

const esM = (t?: string) => !!t && /^(m|mts?|metros?)$/.test(t)
const esCm = (t?: string) => !!t && /^(cms?|centimetros?|centimos?|centi)$/.test(t)
const esMm = (t?: string) => !!t && /^(mm|milimetros?)$/.test(t)
const esPulg = (t?: string) => !!t && /^(pulgadas?|pulg|")$/.test(t)
const esUnidad = (t?: string) => esM(t) || esCm(t) || esMm(t) || esPulg(t)
const POR = new Set(['por', 'x', '*', '×'])
const MEDIO = new Set(['medio', 'media'])

type Num = { n: number; fin: number; cifras: boolean; decimales: boolean }
/** Un número escrito con cifras o con letras («ciento veinte», «ochenta y cinco», «dos mil cien»). */
function numero(ts: Tok[], i: number): Num | undefined {
  const a = ts[i]?.t === 'mil' ? { n: 1, fin: i, cifras: false, decimales: false } : hastaMil(ts, i)
  if (!a || ts[a.fin]?.t !== 'mil' || a.decimales || a.n < 1 || a.n > 999) return a
  const b = hastaMil(ts, a.fin + 1)
  return b && !b.decimales && b.n < 1000 && b.cifras === a.cifras ? { ...a, n: a.n * 1000 + b.n, fin: b.fin } : { ...a, n: a.n * 1000, fin: a.fin + 1 }
}
function hastaMil(ts: Tok[], i: number): Num | undefined {
  const t = ts[i]?.t
  if (!t) return undefined
  if (/^\d/.test(t)) return { n: ts[i].n ?? parseFloat(t.replace(',', '.')), fin: i + 1, cifras: true, decimales: /[.,]/.test(t) }
  let n = 0, j = i, hay = false
  if (t in CENTENAS) { n += CENTENAS[t]; j++; hay = true }
  const d = ts[j]?.t
  if (d && d in HASTA29) { n += HASTA29[d]; j++; hay = true }
  else if (d && d in DECENAS) {
    n += DECENAS[d]; j++; hay = true
    if (ts[j]?.t === 'y' && ts[j + 1] && ts[j + 1].t in UNIDADES && !otroNumero(ts, j) && !esM(ts[j + 2]?.t) && (soloCampo(ts[j + 2]?.t) || !cuentaCosas(ts, j + 1, UNIDADES[ts[j + 1].t], j + 2))) { n += UNIDADES[ts[j + 1].t]; j += 2 }
  } else if (d && d in UNIDADES) { n += UNIDADES[d]; j++; hay = true }
  return hay ? { n, fin: j, cifras: false, decimales: false } : undefined
}

/** «setenta y dos ochenta»: puede ser 70 y 2.80, o 72 y 80. Se toma lo primero y se pregunta. */
const otroNumero = (ts: Tok[], y: number) => ts[y]?.t === 'y' && (ts[y + 1]?.t ?? '') in UNIDADES && ((ts[y + 2]?.t ?? '') in DECENAS || (HASTA29[ts[y + 2]?.t ?? ''] ?? 0) >= 10) && !esUnidad(ts[y + 3]?.t)

/** «cuarenta y cinco contactos»: es la altura, no 40 y luego 5. */
const soloCampo = (t = '') => Object.hasOwn(CAMPO, t) && !Object.hasOwn(QUE, t)
/** «dos metros y una ventana», «dos cuarenta y dos puertas», «… y una de 70»: ese número dice cuántas siguen, no es parte de la medida. */
function cuentaCosas(ts: Tok[], i: number, n: number, fin: number): boolean {
  const w = ts[fin]?.t
  if (/^una?$/.test(ts[i].t)) return !esUnidad(w)
  if (!w || esUnidad(w) || n > 12) return false
  if (w === 'de') return ts[i - 1]?.t === 'y' && !!numero(ts, fin + 1)
  return seCuentan(n, w) || (n === 1 && Object.hasOwn(QUE, w))
}

type Medida = { i: number; fin: number; /** Con unidad dicha o armada («dos diez»): ya se sabe cuánto es. */ mm?: number; /** Sin unidad: se lee según el campo. */ n: number; pulgadas?: number; otra?: number; /** «de 80 a 85». */ hasta?: Medida; dicho: string }

/**
 * Hasta dónde llega una medida en metros. «3 metros 60 de fondo» puede ser 3.60 de fondo, o 3 metros y luego 60 de fondo.
 * `true`: antes se dijo un nombre, así que con «de» se parte. `corta`: se parte siempre que después venga un nombre. `junta`: «dos
 * metros cinco 20 de muro» es 2.05 y 20, no 2 y 5.20.
 */
type Corte = boolean | 'corta' | 'junta'
/** Lo que va después de los metros: «3 metros 20», «dos metros con cinco», «3 metros y medio». */
function resto(ts: Tok[], j: number, corte: Corte): { mm: number; fin: number } {
  let k = j
  const liga = ts[k]?.t === 'y' || ts[k]?.t === 'con'
  if (liga) k++
  if (MEDIO.has(ts[k]?.t ?? '')) return { mm: 500, fin: k + 1 }
  const cero = ts[k]?.t === 'cero' || ts[k]?.t === '0'
  const x = numero(ts, cero ? k + 1 : k)
  if (!x || x.decimales || x.n < 1 || x.n > 99 || (cero && x.n > 9)) return { mm: 0, fin: j }
  const u = ts[x.fin]?.t
  if (cuentaCosas(ts, cero ? k + 1 : k, x.n, x.fin)) return { mm: 0, fin: j }
  if (corte === 'corta') { let h = esCm(u) ? x.fin + 1 : x.fin; if (/^del?$/.test(ts[h]?.t ?? '')) h++; if (Object.hasOwn(CAMPO, ts[h]?.t ?? '')) return { mm: 0, fin: j } }
  // «muro 3 metros 60 de fondo»: el 60 ya es de otro campo. «3 metros 20 x 2.40» sí es 3.20.
  // «ventana un metro, uno veinte de agua»: ese «uno» ya es de la otra medida.
  if (corte !== 'junta' && !cero && !x.cifras && x.n < 10 && !esUnidad(u) && numero(ts, x.fin)) return { mm: 0, fin: j }
  if (esM(u) || esMm(u) || esPulg(u) || (corte === true && u === 'de' && CAMPO[ts[x.fin + 1]?.t ?? ''])) return { mm: 0, fin: j }
  k = esCm(u) ? x.fin + 1 : x.fin
  // «dos metros cuarenta y tres y medio», «4 metros 5 centímetros y medio»: el medio es de centímetro.
  return yMedio(ts, k) ? { mm: x.n * 10 + 5, fin: k + 2 } : { mm: x.n * 10, fin: k }
}
const yMedio = (ts: Tok[], k: number) => ts[k]?.t === 'y' && MEDIO.has(ts[k + 1]?.t ?? '') && !esM(ts[k + 2]?.t)

function medida(ts: Tok[], i: number, texto: string, corte: Corte): Medida | undefined {
  const t = ts[i]?.t, dame = (fin: number, x: Partial<Medida> & { n: number }): Medida => ({ i, fin, dicho: texto.slice(ts[i].a, ts[fin - 1].b), ...x })
  if (!t || ts[i - 1]?.t === '$') return undefined
  if (MEDIO.has(t) && ts[i + 1]?.t === 'metro') return dame(i + 2, { n: 0.5, mm: 500 })
  if (t === 'metro') { // «metro ochenta», «metro y medio», «ancho metro veinte»
    const r = resto(ts, i + 1, corte)
    return r.mm ? dame(r.fin, { n: 1 + r.mm / 1000, mm: 1000 + r.mm }) : undefined
  }
  const a = numero(ts, i)
  if (!a) return undefined
  // «un/una» casi siempre es artículo; solo cuenta con su unidad («un metro»).
  if ((t === 'un' || t === 'una') && !esUnidad(ts[a.fin]?.t)) return undefined
  let { n, fin } = a
  // «dos punto diez», «ochenta punto cinco», «2 punto 05».
  if (!a.decimales && (ts[fin]?.t === 'punto' || ts[fin]?.t === 'coma')) {
    const cero = ts[fin + 1]?.t === 'cero', b = numero(ts, fin + (cero ? 2 : 1))
    if (b && !b.decimales) { n = parseFloat(`${n}.${cero ? '0' : ''}${ts[fin + 1].t.match(/^0\d/) ? ts[fin + 1].t : b.n}`); fin = b.fin }
  }
  const u = ts[fin]?.t
  if (esM(u)) { // «2.00 m» ya está completa: lo que sigue es otra medida.
    const r = Number.isInteger(n) && !a.decimales ? resto(ts, fin + 1, corte) : { mm: 0, fin: fin + 1 }; return dame(r.fin, { n, mm: Math.round(n * 1000) + r.mm }) }
  const medio = ts[fin]?.t === 'y' && MEDIO.has(ts[fin + 1]?.t ?? '')
  if (medio) { n += a.decimales && n < 10 ? 0.005 : 0.5; fin += 2 } // «2.38 y medio» = 2.385
  const v = ts[fin]?.t
  if (esCm(v)) { const m2 = ts[fin + 1]?.t === 'y' && MEDIO.has(ts[fin + 2]?.t ?? ''); return dame(fin + (m2 ? 3 : 1), { n, mm: Math.round((n + (m2 ? 0.5 : 0)) * 10) }) }
  if (esMm(v)) return dame(fin + 1, { n, mm: Math.round(n) })
  if (esPulg(v)) return dame(fin + 1, { n, mm: Math.round(n * 25.4), pulgadas: n })
  if (medio && n < 10) return dame(fin, { n, mm: Math.round(n * 1000) }) // «dos y medio»
  // «dos diez» = 2.10, «uno ochenta» = 1.80, «dos cero cinco» = 2.05. El dictado a veces lo pone con cifras: «2 10».
  if (!medio && !a.decimales && fin === a.fin && n >= 1 && n <= 9) {
    const con0 = /^0[1-9]$/.test(ts[fin]?.t ?? ''), cero = con0 || ts[fin]?.t === 'cero', b = numero(ts, cero && !con0 ? fin + 1 : fin)
    const w = b && ts[b.fin]?.t
    // «dos ocho» = 2.08. Sin el cero también pudo ser 2.80: se pregunta.
    // «3 2» con cifras puede ser «3 por 2»: ahí no se junta.
    const corta = !!b && !cero && b.n >= (b.cifras ? 7 : 1) && b.n <= 9 && !esUnidad(w) && !numero(ts, b.fin) && !esPlural(w)
    if (corta && !b.decimales) return dame(b.fin, { n: n + b.n / 100, mm: n * 1000 + b.n * 10, otra: n * 1000 + b.n * 100 })
    if (b && !b.decimales && (cero ? b.n >= 1 && b.n <= 9 : b.n >= 10 && b.n <= 99) && !esCm(w) && !esMm(w) && !esPulg(w) && !seCuentan(b.n, w)) {
      const h = !esM(w) && yMedio(ts, b.fin)
      return dame(esM(w) ? b.fin + 1 : h ? b.fin + 2 : b.fin, { n: n + b.n / 100, mm: n * 1000 + b.n * 10 + (h ? 5 : 0), ...(!esM(w) && !cero && a.cifras && { otra: b.n * 10 }), ...(otroNumero(ts, b.fin) && { otra: n * 1000 + (b.n + UNIDADES[ts[b.fin + 1].t]) * 10 }) })
    }
  }
  return dame(fin, { n, ...(!a.cifras && otroNumero(ts, fin) && { otra: (n + UNIDADES[ts[fin + 1].t]) * 10 }) })
}

/** Cosas que se cuentan, no se miden: «4 cajones», «3 repisas». */
const CUENTA = /^(cajon|cajones|cajonera|cajoneras|puertas|closets|ventanas|muebles|repisas?|hojas?|entrepanos?|contactos?|apagador(es)?|personas?|piezas?|pesos|divisiones|division|tubos?|torres?|lavabos?|ganchos?|bisagras?|jaladeras?|luces|focos?|dias?|semanas?|meses|anos?|horas?|hrs|am|pm|pagos?|abonos?|mensualidades|parcialidades|viajes?|visitas?|manos|escalones|alacenas?|gavetas?|jotas?|kilos?|kg|litros?|clientes?|albaniles|cotizaciones)$/

/** Un plural después de un número («2 burós», «3 vidrios»): se están contando. */
const esPlural = (t?: string): boolean => !!t && (CUENTA.test(t) || (/^[a-zñ]{4,}s$/.test(t) && !esUnidad(t) && !(t in UNIDADES) && !(t in CENTENAS) && !Object.hasOwn(CAMPO, t) && !/^(menos|antes|despues|tercios|octavos|libres|justos|entonces)$/.test(t)))
/**
 * ¿El número dice cuántas son? «2 contactos», «4 cajones» sí. «35 contactos a 45», «120 cajonera 40», «210 ventanas de 1.50» no: ese
 * número es la medida de antes y la palabra empieza otra cosa.
 */
const seCuentan = (n: number, w?: string): boolean => {
  if (!w || !(CUENTA.test(w) || esPlural(w))) return false
  if (!Object.hasOwn(QUE, w) && !Object.hasOwn(CAMPO, w) && !PARTE.test(w)) return true
  return /s$/.test(w) ? n <= (soloCampo(w) ? 6 : 20) : n === 1
}
const singular = (t: string) => t.slice(0, /[rnldzj]es$/i.test(t) ? -2 : -1)
/** Tamaños de tele: «tele de 65» son pulgadas. */
const TELE = new Set([24, 32, 40, 42, 43, 48, 49, 50, 55, 58, 60, 65, 70, 75, 77, 82, 83, 85, 86, 98, 100])

/** Partes de un mueble con su propia medida: «alacenas de 70 de alto» no es el alto de la cocina. */
const PARTE = /^(cajon|cajones|cajonera|cajoneras|gavetas?|alacenas?|repisas?|entrepanos?|puertas|divisiones|division|torres?|isla|marco|marcos|chambranas?|molduras?|cubierta|espejo|cornisa|maletero|zapatera|panel|paneles)$/

const MES = /^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)$/
const DIA = /^(dia|lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/
const DINERO = /^(anticipo|cuesta|cuestan|costo|costaria|cobre|cobro|cobrar|cobrarle|cobraron|precio|pago|pagar|debe|abono|abonar|presupuesto|total|vale|valen)$/
const CALLE = /^(calle|avenida|av|depto|departamento|lote|manzana|edificio)$/
const CORRIGE = /^(digo|perdon|corrijo|mejor|mas)$/

/**
 * Quita lo que trae números y no es una medida (fechas, horas, dinero, la dirección, «menos 2 cm») y lo que la persona corrigió al
 * hablar («80, digo 85»). La frase completa se guarda igual en la nota.
 */
function limpia(ts: Tok[], texto: string): { ts: Tok[]; avisos: string[] } {
  const out: Tok[] = [], avisos: string[] = [], es = (i: number, re: RegExp) => re.test(ts[i]?.t ?? '')
  /** Hasta `j` no cuenta: queda como una coma. */
  const corta = (i: number, j: number) => { if (out.length) out.push({ t: ',', a: ts[i].a, b: ts[i].a }); return j }
  const salta = (j: number, re: RegExp, max = 4) => { while (max-- > 0 && es(j, re)) j++; return j }
  for (let i = 0; i < ts.length;) {
    const w = ts[i].t
    if (CALLE.test(w)) { let j = i + 1; while (ts[j] && !CORTA.has(ts[j].t) && !Object.hasOwn(QUE, ts[j].t)) j++; i = corta(i, j); continue }
    // «clóset de pared a pared», «entre muros»: dice cómo va, no es otra cosa que medir.
    if (/^(pared|muro)$/.test(w) && es(i + 1, /^a$/) && ts[i + 2]?.t === w) { i += 3; continue }
    if (w === 'entre') { const j = salta(i + 1, /^(los|las|dos|2)$/); if (es(j, /^(muros|paredes)$/)) { i = j + 1; continue } }
    if (w === 'centro' && es(i + 1, /^de$/) && es(i + 2, /^(entretenimiento|tv|tele|television)$/)) { out.push({ t: 'centrotv', a: ts[i].a, b: ts[i + 2].b }); i += 3; continue }
    // «número 24», «# 24», «casa 24». En «puerta número 2» sí es su nombre.
    if (/^(numero|num|nro|#|casa|interior|int|km)$/.test(w)) {
      const j = salta(i + 1, /^[.°]$/), n = numero(ts, j), sig = n && ts[n.fin]?.t
      if (n && !n.decimales && !esUnidad(sig) && !POR.has(sig ?? '') && !esPlural(sig)) { if (Object.hasOwn(QUE, ts[i - 1]?.t ?? '') && n.n <= 20) i = j; else i = corta(i, n.fin); continue }
    }
    // «el 24», «son 12 en total», «son 12»: el día o cuántas son.
    if ((w === 'el' && !es(i - 1, /^es$/)) || (w === 'del' && !Object.hasOwn(CAMPO, ts[i - 1]?.t ?? ''))) { const n = numero(ts, i + 1); if (n && !n.decimales && n.n <= 31 && (!ts[n.fin] || (CORTA.has(ts[n.fin].t) && ts[n.fin].t !== '/') || (es(n.fin, /^a$/) && es(n.fin + 1, /^las?$/)))) { i = corta(i, n.fin); continue } }
    if (w === 'son' && !Object.hasOwn(CAMPO, ts[i - 1]?.t ?? '') && out.some((_, j) => numero(out, j))) { const n = numero(ts, i + 1); if (n && !n.decimales && n.n <= 20 && (!ts[n.fin] || CORTA.has(ts[n.fin].t))) { avisos.push(`Dijiste «son ${n.n}». ¿Son ${n.n} iguales? Aquí quedó sin contarlas.`); i = corta(i, n.fin); continue } }
    if (DINERO.test(w)) { const j = salta(i + 1, /^(de|es|son|fue|fueron|en|le|:|\$)$/), n = numero(ts, j); if (n && !esUnidad(ts[n.fin]?.t) && !POR.has(ts[n.fin]?.t ?? '')) { i = corta(i, n.fin); continue } }
    if (DIA.test(w)) { const n = numero(ts, i + 1); if (n && n.n <= 31 && !n.decimales) { i = corta(i, n.fin); continue } }
    // «a las 5 de la tarde», «a la una y media»
    if (w === 'a' && es(i + 1, /^las?$/)) {
      const n = numero(ts, i + 2)
      if (n && n.n <= 24 && !n.decimales && !esUnidad(ts[n.fin]?.t) && !POR.has(ts[n.fin]?.t ?? '')) {
        let j = n.fin
        if (es(j, /^:$/)) j += 2
        else if (es(j, /^y$/) && es(j + 1, /^(media|cuarto)$/)) j += 2
        else if (es(j, /^y$/)) { const x = numero(ts, j + 1); if (x && x.n < 60) j = x.fin }
        if (es(j, /^de$/) && es(j + 1, /^la$/)) j += 3
        else if (es(j, /^(am|pm|hrs|horas)$/)) j++
        i = corta(i, j); continue
      }
    }
    // «para el 15»
    if (w === 'para' && es(i + 1, /^el$/)) { const n = numero(ts, i + 2); if (n && n.n <= 31 && !n.decimales && !esUnidad(ts[n.fin]?.t) && !POR.has(ts[n.fin]?.t ?? '')) { i = corta(i, es(n.fin, /^de$/) && es(n.fin + 1, MES) ? n.fin + 2 : n.fin); continue } }
    // «menos 2 cm», «con holgura de 5 mm»: es un ajuste, no otra medida.
    if (/^(menos|mas|holgura|tolerancia|descontando|descontar)$/.test(w) && !es(i - 1, /^(o|al|lo|una|otra)$/)) {
      const j = w === 'mas' || w === 'menos' ? i + 1 : salta(i + 1, /^de$/), m = medida(ts, j, texto, false)
      if (m && (!POR.has(ts[m.fin]?.t ?? '') || (i > 0 && /\d$/.test(texto.slice(0, ts[i - 1].b)) && m.mm !== undefined)) && !Object.hasOwn(CAMPO, ts[m.fin]?.t ?? '') && !(ts[m.fin]?.t === 'de' && Object.hasOwn(CAMPO, ts[m.fin + 1]?.t ?? '')) && (w !== 'mas' || m.mm !== undefined)) { avisos.push(`No resté ni sumé «${texto.slice(ts[i].a, ts[m.fin - 1].b)}»: revísalo.`); i = m.fin; continue }
    }
    // «no es de 80, es de 90»
    if (w === 'no' && es(i + 1, /^(es|son|mide|miden|era|eran)$/)) {
      const m = medida(ts, salta(i + 2, /^de$/), texto, false), j = m && salta(m.fin, /^(,|sino|es|son|mide|miden|de)$/, 5)
      if (m && j! > m.fin && medida(ts, j!, texto, false)) { i = j!; continue }
    }
    const n = numero(ts, i)
    if (n) {
      if (!n.decimales && n.n <= 31 && es(n.fin, /^de$/) && es(n.fin + 1, MES)) { i = corta(i, es(n.fin + 2, /^del?$/) && es(n.fin + 3, /^\d{4}$/) ? n.fin + 4 : n.fin + 2); continue }
      if (!n.decimales && es(n.fin, /^en$/) && es(n.fin + 1, /^total$/)) { avisos.push(`Dijiste «${n.n} en total». ¿Son ${n.n} iguales? Aquí quedó sin contarlas.`); i = corta(i, n.fin + 2); continue }
      if (es(n.fin, /^%$/)) { i = corta(i, n.fin + 1); continue }
      // 10:30, 15/12, 15/12/26. «puerta 1:80x210» no es una hora.
      const sep = ts[n.fin], x = ts[n.fin + 1]
      if (n.cifras && sep && x && ts[i].b === sep.a && sep.b === x.a && /^\d{1,2}$/.test(x.t)) {
        if (sep.t === ':' && n.n < 25 && x.t.length === 2 && Number(x.t) < 60 && !es(i - 1, /^(puerta|ventana|muro|closet|cocina)$/) && !POR.has(ts[n.fin + 2]?.t ?? '')) { i = corta(i, n.fin + 2); continue }
        if (sep.t === '/' && n.n <= 31 && Number(x.t) <= 12) { i = corta(i, es(n.fin + 2, /^\/$/) ? n.fin + 4 : n.fin + 2); continue }
      }
      // «80, digo 85», «80, perdón, 85», «80, mejor dicho 85», «80 no, 85»
      const m = medida(ts, i, texto, false)
      if (m) {
        const j = salta(m.fin, /^,$/), dijo = es(j, CORRIGE) ? j + 1 : es(j, /^no$/) && es(j + 1, /^,$/) ? j + 2 : 0
        const k = dijo && !(es(j, /^mas$/) && !es(j + 1, /^bien$/)) ? salta(dijo, /^(dicho|bien|no|son|es|eran|era|de|,)$/) : 0
        if (k && medida(ts, k, texto, false)) { i = k; continue }
      }
    }
    out.push(ts[i++])
  }
  return { ts: out, avisos }
}

// Qué es cada pieza.
const QUE: Record<string, string> = { puerta: 'puerta', puertas: 'puerta', closet: 'closet', closets: 'closet', vestidor: 'closet', ropero: 'closet', cocina: 'cocina', cocineta: 'cocina', bano: 'bano', lavabo: 'bano', vanity: 'bano', tv: 'tv', centrotv: 'tv', librero: 'tv', tele: 'tv', television: 'tv', muro: 'muro', muros: 'muro', pared: 'muro', cuarto: 'muro', recamara: 'muro', sala: 'muro', ventana: 'ventana', ventanas: 'ventana', recepcion: 'recepcion', mostrador: 'recepcion', mueble: 'general', escritorio: 'general', mesa: 'general', barra: 'general', repisa: 'general' }
/** Otros muebles que también se hacen y no tienen plantilla: van como «Otro» con su nombre. */
const MUEBLES = new Set(['buro', 'cabecera', 'cama', 'litera', 'credenza', 'comoda', 'tocador', 'banca', 'banco', 'vitrina', 'gabinete', 'estante', 'trinchador', 'cantina', 'locker', 'perchero', 'zapatero', 'alhacena', 'mesita', 'consola', 'despachador', 'exhibidor', 'silla', 'sillon', 'sofa'])
for (const w of MUEBLES) QUE[w] = 'general'
/** Qué mueble nombra un texto corto («Clóset de recámara» → closet), o nada. */
export const queEs = (texto: string): string | undefined => llano(texto).split(/[^a-z]+/).map((w) => (Object.hasOwn(QUE, w) && !MUEBLES.has(w) ? QUE[w] : '')).find(Boolean)
/** También son un lugar de la casa: «puerta baño», «clóset recámara». */
const LUGAR = new Set(['cocina', 'bano', 'cuarto', 'recamara', 'sala', 'vestidor'])
/** Estas llevan su nombre puesto: «escritorio» es un mueble que se llama Escritorio. */
const CON_NOMBRE = new Set(['escritorio', 'mesa', 'barra', 'repisa', 'cuarto', 'recamara', 'sala', 'librero', ...MUEBLES])

// Cómo se le dice a cada medida. El valor es el sentido; qué campo es depende de la pieza (ver `campos`).
const CAMPO: Record<string, string> = {
  ancho: 'ancho', ancha: 'ancho', anchura: 'ancho', frente: 'ancho', largo: 'largo', larga: 'largo', longitud: 'largo', alto: 'alto', alta: 'alto', altura: 'alto', techo: 'alto',
  fondo: 'fondo', profundo: 'fondo', profundidad: 'fondo', hondo: 'fondo', grueso: 'grueso', grosor: 'grueso', espesor: 'grueso', gruesa: 'grueso', muro: 'muro', pared: 'muro', muros: 'muro',
  zoclo: 'zoclo', arriba: 'arriba', medio: 'medio', enmedio: 'medio', centro: 'medio', abajo: 'abajo', izquierda: 'izquierda', izquierdo: 'izquierda', izq: 'izquierda', der: 'derecha', derecha: 'derecha', derecho: 'derecha',
  ventana: 'ventana', agua: 'agua', drenaje: 'drenaje', desague: 'drenaje', gas: 'gas', estufa: 'estufa', refri: 'refri', refrigerador: 'refri', tarja: 'tarja', contacto: 'contacto', contactos: 'contacto',
  tele: 'tele', tv: 'tele', television: 'tele', pantalla: 'tele', lavabo: 'lavabo', ovalin: 'lavabo', retorno: 'retorno', desplome: 'desplome', desnivel: 'piso', hueco: 'hueco', vano: 'hueco', antepecho: 'antepecho', piso: 'delpiso',
}
/** Los campos de cada pieza para cada sentido, en el orden en que se llenan. */
const CAMPOS: Record<string, Record<string, string[]>> = {
  puerta: { ancho: ['ancho'], largo: ['alto'], alto: ['alto'], grueso: ['grueso'], fondo: ['grueso'], muro: ['grueso', 'muro'], anchoMuro: ['muro'], altoMuro: ['altoMuro'], hueco: ['hueco'] },
  closet: { ancho: ['anchoArr', 'anchoMed', 'anchoAba'], largo: ['anchoArr', 'anchoMed', 'anchoAba'], muro: ['anchoArr', 'anchoMed', 'anchoAba'], alto: ['altoIzq', 'altoDer'], fondo: ['fondo'], zoclo: ['zoclo'], arriba: ['anchoArr'], medio: ['anchoMed'], abajo: ['anchoAba'], izquierda: ['altoIzq'], derecha: ['altoDer'] },
  cocina: { largo: ['largo1', 'largo2', 'largo3'], ancho: ['largo1', 'largo2', 'largo3'], muro: ['largo1', 'largo2', 'largo3'], muro1: ['largo1'], muro2: ['largo2'], muro3: ['largo3'], alto: ['alto'], ventana: ['ventana'], delpiso: ['ventana'], agua: ['agua'], drenaje: ['drenaje'], gas: ['gas'], estufa: ['estufa'], refri: ['refri'], tarja: ['tarja'] },
  bano: { ancho: ['ancho'], largo: ['ancho'], fondo: ['fondo'], alto: ['alto'], agua: ['agua'], drenaje: ['drenaje'], lavabo: ['lavabo'] },
  tv: { ancho: ['ancho'], largo: ['ancho'], muro: ['ancho'], alto: ['alto'], fondo: ['fondo'], tele: ['tele'], contacto: ['contacto'], zoclo: ['zoclo'] },
  muro: { largo: ['largo', 'largo2'], ancho: ['largo', 'largo2'], muro: ['largo', 'largo2'], alto: ['alto'], grueso: ['grueso'], fondo: ['largo2'], zoclo: ['zoclo'] },
  ventana: { ancho: ['ancho'], largo: ['ancho'], alto: ['alto'], grueso: ['grueso'], muro: ['grueso'], antepecho: ['antepecho'], delpiso: ['antepecho'] },
  recepcion: { largo: ['largo'], ancho: ['largo'], retorno: ['retorno'], fondo: ['fondo'], alto: ['alto'], contacto: ['contacto'] },
  general: { ancho: ['ancho'], largo: ['ancho'], alto: ['alto'], fondo: ['fondo'] },
}
for (const c of Object.values(CAMPOS)) { c.desplome = ['desplome']; c.piso = ['piso'] }
/** «A por B por C» sin decir qué es cada una: en este orden. */
const EN_ORDEN: Record<string, string[]> = { puerta: ['ancho', 'alto', 'grueso'], closet: ['anchoMed', 'altoIzq', 'fondo'], cocina: ['largo1', 'largo2', 'largo3'], bano: ['ancho', 'fondo', 'alto'], tv: ['ancho', 'alto', 'fondo'], muro: ['largo', 'alto', 'grueso'], cuarto: ['largo', 'largo2', 'alto'], ventana: ['ancho', 'alto', 'antepecho'], recepcion: ['largo', 'fondo', 'retorno'], general: ['ancho', 'alto', 'fondo'] }

/** Palabras que no dicen nada del nombre de la pieza ni de la medida. */
const RELLENO = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'a', 'al', 'en', 'y', 'con', 'mide', 'miden', 'es', 'son', 'tiene', 'para', 'un', 'una', 'uno', 'lo', 'que', 'como', 'hay', 'va', 'por', 'x', 'su', 'cada', 'desde', 'hasta', 'hacia', 'medida', 'medidas', 'aprox', 'esta', 'se', 'abre', 'integral', 'numero', 'otra', 'otro', 'otros', 'otras', 'iguales', 'primera', 'segunda', 'primer', 'segundo', 'tercer', 'tercera', 'mas', 'menos', 'pero', 'mueble', 'suelo', 'principal'])
const RENGLON = '¶'
const CORTA = new Set([',', ';', RENGLON, '.', '/', '|', '('])
const LADOS = ['arriba', 'medio', 'abajo', 'izquierda', 'derecha']
const ABRE = new Set(['izquierda', 'izquierdo', 'derecha', 'derecho', 'adentro', 'dentro', 'afuera', 'fuera', 'corrediza', 'corredera', 'abatible', 'fija'])
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

type Leida = { mm: number; aviso?: string; otra?: number }
const leeSola = (m: Medida, f?: VisitField): Leida => {
  if (m.mm !== undefined) return { mm: m.mm, ...(m.otra && { otra: m.otra }) }
  return { ...(leerCm(String(m.n), f?.rango ?? [50, 20000], f?.normal) ?? { mm: Math.round(m.n * 10) }), ...(m.otra && { otra: m.otra }) }
}
/** Con lo que conviene revisar: si se sale de lo normal de ese campo o si dijo «de 80 a 85». */
const lee = (m: Medida, f?: VisitField): Leida => {
  const l = leeSola(m, f), [min, max] = f?.rango ?? [0, Infinity]
  if (m.hasta) { const h = leeSola(m.hasta, f); return { mm: l.mm, otra: h.mm, aviso: `Dijiste de ${cmTexto(l.mm)} a ${cmTexto(h.mm)} cm: puse ${cmTexto(l.mm)}` } }
  if (l.aviso || (l.mm >= min && l.mm <= max)) return l
  return { ...l, aviso: `${cmTexto(l.mm)} cm es ${l.mm < min ? 'menos' : 'más'} de lo normal en «${f!.label}»` }
}
/** ¿Cabe en lo normal de ese campo? 2: tal como se dijo; 1: leyéndolo en otra unidad; 0: no. */
const cabe = (m: Medida, f: VisitField): number => {
  if (!f.rango) return 1
  const { mm, aviso } = leeSola(m, f)
  return mm >= f.rango[0] && mm <= f.rango[1] ? (aviso ? 1 : 2) : 0
}
const ordenes = <T,>(xs: T[]): T[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => ordenes([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])))

type Suelta = { m: Medida; sentido?: string; /** Es de una parte del mueble («alacenas»), no del mueble. */ parte?: string; /** Las palabras de antes, para nombrar lo que no se reconoce. */ palabras: string[]; pegada?: boolean; /** Va ligada a la anterior con «por». */ por?: boolean; /** Dijo qué es después del número («2.40 de ancho»). */ tras?: 'campo' | 'lado' }
type Abierta = { p: PiezaLeida; sueltas: Suelta[]; cuarto: boolean; abre: Set<string>; dicha: boolean; nombre: string[]; lugarEn?: number; /** «Puertas: baño 70x210, recámara 80x210». */ lista?: boolean; /** «dos puertas: una de… y una de…»: cuántas dijo que son por todas. */ total?: number }

/** Dónde quedó cada medida la última vez que se acomodó su pieza: dos pueden decirse igual («90 por 90»). */
const puesta = new WeakMap<Medida, MedidaLeida>()

/** Pone cada medida en su campo. */
function acomodar(x: Abierta, base: string): void {
  const { p } = x, kind = p.kind || base || 'general', t = visitTemplate(kind), mapa = CAMPOS[kind] ?? CAMPOS.general
  const campo = (k: string) => t.fields.find((f) => f.k === k)
  const usados = new Set<string>()
  const pon = (m: Medida, k: string | undefined, nombre: string) => {
    const f = k ? campo(k) : undefined
    if (f && f.unit !== 'cm') { // campos de texto: «refri 70 por 1.70», «tele 55»
      const v = f.unit === 'pulgadas' ? String(m.pulgadas ?? m.n) : f.unit ? String(m.n) : m.mm !== undefined ? `${Math.round(m.mm) / 10} cm` : m.dicho
      p.textos[f.k] = p.textos[f.k] ? `${p.textos[f.k]} × ${v}` : v
      usados.add(f.k)
      return
    }
    const l = lee(m, f)
    if (f) usados.add(f.k)
    const y: MedidaLeida = { ...(f && { k: f.k }), nombre: f?.label ?? nombre, mm: l.mm, dicho: m.dicho, ...(l.aviso && { aviso: l.aviso }), ...(l.otra && { otra: l.otra }) }
    p.medidas.push(y); puesta.set(m, y)
  }
  const sinCampo: Suelta[] = []
  // Las que siguen pegadas a una con campo son del mismo: «ancho 240 239 238», «refri 70 por 1.70».
  // En el clóset «ancho 2.40 por 2.50» no son dos anchos: con «por» sigue otra medida, y los de un mismo hueco casi no cambian.
  let antes: string | undefined, parejas = true
  const seParecen = (i: number, sentido: string): boolean => {
    const f = campo(mapa[sentido]?.[0] ?? ''), uno = leeSola(x.sueltas[i].m, f).mm, fila: number[] = []
    for (let j = i + 1; x.sueltas[j]?.pegada && !x.sueltas[j].sentido && !x.sueltas[j].parte && !x.sueltas[j].por; j++) fila.push(leeSola(x.sueltas[j].m, f).mm)
    const si = fila.every((mm) => Math.abs(mm - uno) <= uno * 0.1) && !(x.sueltas[i].tras && fila.length < 2)
    if (si && fila.length === 1 && !x.sueltas.some((y) => /^(alto|izquierda|derecha)$/.test(y.sentido ?? '')) && /^(ancho|largo|muro)$/.test(sentido)) p.avisos.push(`Tomé ${cmTexto(fila[0])} cm como otro ancho. Si es el alto, cámbialo.`)
    return si
  }
  const con = x.sueltas.map((s, i) => {
    const texto = antes && ['refri', 'tarja', 'lavabo'].includes(antes)
    if (s.parte) return s
    const sentido = s.sentido ?? (kind === 'tv' && (s.m.pulgadas ?? 0) >= 19 ? 'tele' : undefined) ?? (antes === 'hueco' && s.por ? 'alto' : undefined) ?? (antes && s.pegada && (texto || (!s.por && parejas && (mapa[antes]?.length ?? 0) > 1)) ? antes : undefined)
    if (s.sentido && kind === 'closet') parejas = seParecen(i, s.sentido)
    antes = sentido
    return { ...s, sentido }
  })
  // Varias del mismo sentido en el clóset: tres son arriba, en medio y abajo; dos, arriba y abajo; una, en medio.
  const cuantas = (s: string) => con.filter((y) => y.sentido === s).length
  for (const s of con) {
    const ks = s.sentido ? mapa[s.sentido] : undefined
    if (s.parte) { pon(s.m, undefined, mayus([s.parte, ...(s.sentido ? [s.sentido] : [])].join(' '))); continue }
    if (!s.sentido) { sinCampo.push(s); continue }
    const libres = (ks ?? []).filter((k) => !usados.has(k) || campo(k)?.unit !== 'cm')
    let k = libres[0]
    if (kind === 'closet' && ks?.length === 3) { const n = cuantas(s.sentido); k = (n === 1 ? ['anchoMed'] : n === 2 ? ['anchoArr', 'anchoAba'] : ks).find((y) => !usados.has(y)) ?? libres[0] }
    // «muro 15» es el grueso y «muro 3.20» el ancho del muro: gana donde cabe tal como se dijo.
    else if (libres.length > 1 && s.sentido === 'muro' && kind === 'puerta') k = [...libres].sort((a, b) => cabe(s.m, campo(b)!) - cabe(s.m, campo(a)!))[0]
    pon(s.m, k, mayus([s.sentido === 'delpiso' ? 'piso' : s.sentido, ...s.palabras.filter((w) => !CAMPO[w])].join(' ')))
  }
  // Las que no dicen qué son, en el orden de siempre. Si así no caben y volteadas sí, se voltean y se dice.
  // Una medida con palabras propias que no son de un campo («nicho 45») se queda con su nombre.
  const propias = sinCampo.filter((s) => s.palabras.length > 0 && x.dicha), enFila = sinCampo.filter((s) => !propias.includes(s))
  const lugares = (EN_ORDEN[kind === 'muro' && x.cuarto ? 'cuarto' : kind] ?? EN_ORDEN.general).filter((k) => !usados.has(k) && !(k === 'anchoMed' && (usados.has('anchoArr') || usados.has('anchoAba'))) && !(k === 'altoIzq' && usados.has('altoDer')))
  const fila = enFila.slice(0, lugares.length)
  if (fila.length) {
    const huecos = fila.length < lugares.length && /^(bano|general|tv|closet)$/.test(kind) ? [lugares, ...ordenes(lugares)] : ordenes(lugares.slice(0, fila.length))
    const puntos = (ks: string[]) => fila.reduce((a, s, i) => a + Math.min(1, cabe(s.m, campo(ks[i])!)) * 10 + cabe(s.m, campo(ks[i])!), 0)
    const mejor = huecos.reduce((a, b) => (puntos(b) > puntos(a) ? b : a))
    if (fila.some((_, i) => mejor[i] !== lugares[i])) p.avisos.push('Acomodé las medidas por su tamaño. Revisa cuál es cuál.')
    fila.forEach((s, i) => pon(s.m, mejor[i], ''))
  }
  enFila.slice(lugares.length).forEach((s, i) => pon(s.m, undefined, `Medida ${p.medidas.length + i + 1}`))
  for (const s of propias) pon(s.m, undefined, mayus(s.palabras.join(' ')))
  if (kind === 'closet') {
    const n = (ks: string[]) => ks.filter((k) => usados.has(k))
    if (n(['anchoArr', 'anchoMed', 'anchoAba']).length === 1 && usados.has('anchoMed')) p.avisos.push('Puse el ancho en medio: mide también arriba y abajo.')
    if (n(['altoIzq', 'altoDer']).length === 1) p.avisos.push(`Puse el alto a la ${usados.has('altoIzq') ? 'izquierda: mide también a la derecha' : 'derecha: mide también a la izquierda'}.`)
  }
  if (x.abre.size && campo('abre')) {
    const a = [...x.abre], uno = (r: RegExp) => a.find((w) => r.test(w))
    const solo = uno(/^corre/) ? 'Corrediza' : uno(/^abat/) ? 'Abatible' : uno(/^fija/) ? 'Fija' : ''
    const lado = uno(/^izq/) ? 'izquierda' : uno(/^der/) ? 'derecha' : '', dir = uno(/dentro$/) ? 'Adentro' : uno(/fuera$/) ? 'Afuera' : ''
    const v = solo || [dir, lado].filter(Boolean).join(', ')
    if (v) p.textos.abre = mayus(v)
  }
  const nombre = x.nombre.join(' ').trim()
  if (nombre) p.nombre = mayus(nombre)
}

/** Un pedazo de un tramo: una medida (`m`), el nombre de una (`e`) o algo que ya se sabe de quién es (`fija`). */
type Parte = { a: number; b: number; dicho: string; m?: Medida; e?: string; fija?: Suelta }
const LIGAS = /^(de|del|a|en|la|el|lo)$/
const nadaEntre = (ts: Tok[], a: number, b: number) => ts.slice(a, b).every((t) => LIGAS.test(t.t))
const DE_ANCHO = /^(ancho|largo|muro)$/, ARRIBA = /^(arriba|medio|abajo)$/, LADO = /^(izquierda|derecha)$/
/** El lado es de ese sentido: arriba y abajo son anchos; izquierda y derecha, altos. */
const deSuGrupo = (e: string, lado: string) => (e === 'alto' ? LADO.test(lado) : DE_ANCHO.test(e) && ARRIBA.test(lado))
/**
 * Dos nombres seguidos que son una sola medida, o nada si son dos. `del`: van ligados («ancho del muro»). `tras`: antes hay una
 * medida; en «210 alto muro 15» son dos.
 */
function junta(e: string, z: string, kind: string, mapa: Record<string, string[]>, del: boolean, tras: boolean): string | undefined {
  if (e === z) return e
  if (kind === 'closet') return deSuGrupo(e, z) ? z : deSuGrupo(z, e) ? e : undefined
  if (e === 'alto' && z === 'delpiso' && mapa.delpiso && del) return z
  if (tras && !del) return undefined
  const muro = e === 'muro' || z === 'muro', otro = e === 'muro' ? z : e
  if (!muro) return undefined
  if (otro === 'grueso') return 'grueso'
  if (kind === 'puerta') return DE_ANCHO.test(otro) ? 'anchoMuro' : otro === 'alto' ? 'altoMuro' : undefined
  return /^(ancho|largo|alto)$/.test(otro) && mapa[otro] && mapa.muro && kind !== 'ventana' ? otro : undefined
}
/** Un tramo partido de una manera. `cortes`: las medidas en metros que se partieron en dos («3 metros | 60 de fondo»). */
type Tramo = { ps: Parte[]; cortes: number[] }
type Lectura = { cortes: number[]; sueltas: Suelta[]; pasos: Map<number, { fin: number; s?: Suelta }>; faltan: string[]; /** Cosas que no cuadran. */ mal: number; /** Qué tan raro se ve lo que sí cuadra. */ raro: number; p: PiezaLeida }

/**
 * En «150 ancho 120 alto 90» cada nombre puede ser de la medida de antes o de la de después. Se arman todas las lecturas del tramo
 * completo, cada una se acomoda en la pieza como si fuera la buena, y gana la que deja menos cosas sin cuadrar: un nombre sin
 * medida, una medida sin lugar o fuera de lo normal. Si otra lectura cuadra igual y da otra cosa, hay `duda` y se pregunta.
 * Las palabras también se pueden partir de más de una manera (`tramos`; la primera es la de siempre): todas compiten.
 */
function mejorLectura(tramos: Tramo[], ts: Tok[], x: Abierta | undefined, base: string): { pasos: Lectura['pasos']; faltan: string[]; duda?: string } {
  const orden = EN_ORDEN[x?.p.kind || base || 'general'] ?? EN_ORDEN.general, partes = tramos.map((t) => lecturas(t, ts, x, base)), mejor = (ls: Lectura[]) => ls.sort((a, b) => a.mal - b.mal || a.raro - b.raro)
  const sinDecir = (l: Lectura) => l.sueltas.filter((s) => !s.sentido && !s.parte).length
  const entera = mejor([...partes[0].leidas])[0], tiene = (p: PiezaLeida, k: string) => p.medidas.some((m) => m.k && (m.k === k || (!/^largo/.test(k) && grupo(m.k) === grupo(k))))
  // «un metro veinte de ancho» casi siempre es una sola. Se parte solo si los metros llenan justo lo que tocaba y así quedaba vacío:
  // «escritorio 1 metro 45 de fondo» (el ancho), «ventana 1.50 por un metro cuarenta del piso» (el alto).
  for (const l of partes.slice(1).flatMap((y) => y.leidas)) for (const c of l.cortes) {
    const i = l.sueltas.findIndex((s) => s.m.i === c), s = l.sueltas[i], k = s && !s.sentido && l.sueltas.slice(0, i).every((y) => !y.sentido) ? puestaEn(l.p, s.m) : undefined
    // Partirla no debe dejar sin nombre a otra: en «ancho 2 metros 20 alto 2.50» el 20 suelto no es otra medida. Salvo que así
    // aparezca la principal: «recepción 1.80 retorno un metro y 50 de fondo».
    if (sinDecir(l) > sinDecir(entera) + (s?.sentido ? 0 : 1) + (!tiene(entera.p, orden[0]) && tiene(l.p, orden[0]) ? 1 : 0)) { l.mal++; continue }
    if (s?.sentido && l.sueltas[i + 1]?.sentido) continue
    if (k && l.sueltas[i + 1]?.sentido && grupo(k) === grupo(orden[(x?.sueltas.length ?? 0) + i] ?? '') && !tiene(entera.p, k) && l.raro < entera.raro + 0.8) l.raro -= 0.4
    else l.mal++
  }
  const [una, ...otras] = mejor(partes.flatMap((y) => y.leidas))
  const queda = (p: PiezaLeida) => JSON.stringify([p.medidas.map((m) => `${m.k ?? m.nombre}=${m.mm}`).sort(), Object.entries(p.textos).sort()])
  const otra = otras.find((o) => o.mal <= una.mal && queda(o.p) !== queda(una.p))
  // Si ganó partida en dos, también se pregunta: al dictar, «3 metros 60 de fondo» suena igual que 3.60.
  const c = otra ? [...una.cortes, ...otra.cortes].find((d) => una.cortes.includes(d) !== otra.cortes.includes(d)) : una.cortes[0], junta = c !== undefined && tramos[0].ps.find((q) => q.m?.i === c)?.dicho
  return { pasos: una.pasos, faltan: una.faltan, ...(junta ? { duda: `¿«${junta}» es una sola medida o son dos?` } : otra ? { duda: pregunta(una, otra.p) } : partes.some((y) => y.deMas) && { duda: 'Son muchas medidas seguidas. Revisa que cada una quedó en su lugar.' }) }
}
/** En qué campo quedó esa medida en esa lectura. */
const puestaEn = (p: PiezaLeida, m: Medida) => { const y = puesta.get(m); return y && p.medidas.includes(y) ? y.k : p.medidas.find((z) => z.dicho === m.dicho)?.k }

/** Todas las formas de juntar los nombres y las medidas de un tramo, ya calificadas. */
function lecturas({ ps, cortes }: Tramo, ts: Tok[], x: Abierta | undefined, base: string): { leidas: Lectura[]; deMas: boolean } {
  const kind = x?.p.kind || base, entre = (i: number) => ts.slice(ps[i].b, ps[i + 1].a).map((t) => t.t)
  /** La medida `i` y el nombre que sigue. 0: no pueden ir juntos; 2: lo dice claro («80 de ancho», «2.50 a la izquierda»). */
  const atras = ps.map((q, i): number => {
    const e = ps[i + 1]?.e
    if (!q.m || !e) return 0
    const g = entre(i)
    if (!g.length || (g.length === 1 && g[0] === 'en' && e === 'medio')) return 1
    if (!g.every((t) => LIGAS.test(t)) || /^(la|el|lo)$/.test(g[0]) || (g[0] === 'en' && e !== 'medio')) return 0
    // «150 por 120 del piso 90»: ese «del piso» puede ser del 90. «A 1.10 del piso» no.
    return g[0] === 'del' && ps[i + 2]?.m && !entre(i + 1).length && ts[q.a - 1]?.t !== 'a' ? 1 : 2
  })
  /** El nombre `i` y la medida que sigue, igual. */
  const adelante = ps.map((q, i): number => {
    if (!q.e || !ps[i + 1]?.m) return 0
    const g = entre(i)
    return g.some((t) => POR.has(t) || t === 'y' || t === 'con') ? 0 : g.length && g.every((t) => /^(de|a|es|son|mide|miden|tiene|desde)$/.test(t)) ? 2 : 1
  })
  const conPor = (i: number) => !!ps[i]?.m && POR.has(ts[ps[i].a - 1]?.t ?? '')
  const todas: (number | undefined)[][] = []
  const arma = (i: number, de: (number | undefined)[]): void => {
    if (todas.length > 3000) return
    if (i >= ps.length) { todas.push(de); return }
    if (ps[i].m && atras[i]) arma(i + 2, [...de, i + 1, undefined])
    if (ps[i].e && adelante[i]) arma(i + 2, [...de, undefined, i])
    arma(i + 1, [...de, undefined])
  }
  arma(0, [])
  const deMas = todas.length > 3000 // demasiadas medidas sin una coma: no se probaron todas
  /** «Alto 250 izquierda 249 derecha», «muro 3 metros de ancho»: el primer nombre dice de qué son los que siguen. */
  const encabeza = (i: number, de: (number | undefined)[]): boolean => {
    const e = ps[i].e!, sig = de[i + 1] === i + 2 ? ps[i + 2].e! : undefined
    if (!sig) return false
    return kind === 'closet' && deSuGrupo(e, sig) ? true : (e === 'muro' && kind !== 'closet' && atras[i + 1] === 2 && /^(ancho|largo|alto|grueso)$/.test(sig)) || (e === 'hueco' && DE_ANCHO.test(sig)) || (e === 'ventana' && kind === 'cocina' && sig === 'delpiso')
  }
  /** Solo se menciona: «cocina con estufa», «en muro de tablaroca». */
  const mencion = (i: number) => /^(con|sin|para|en|y|junto|al)$/.test(ts[ps[i].a - 1]?.t ?? '') && (!ps[i + 1]?.m || entre(i).some((t) => !LIGAS.test(t)) || adelante[i] === 0) && !(ps[i - 1]?.m && atras[i - 1])
  const sin = (de: (number | undefined)[]) => { const con = new Set(de); return ps.flatMap((q, i) => (q.e && !con.has(i) && !encabeza(i, de) && !mencion(i) ? [i] : [])) }
  const orden = todas.map((de) => ({ de, sin: sin(de) })).sort((a, b) => a.sin.length - b.sin.length)
  const leidas = orden.filter((o) => o.sin.length <= orden[0].sin.length + 1).slice(0, 80).map(({ de, sin }): Lectura => {
    const sueltas: Suelta[] = [], pasos: Lectura['pasos'] = new Map()
    let mal = sin.length, raro = 0, ultima = -1
    ps.forEach((q, i) => {
      if (q.e) { pasos.set(q.a, { fin: q.b }); return }
      const l = de[i], tras = l === i + 1, m = q.m
      let s: Suelta
      if (!m) s = q.fija!
      else {
        let e = l === undefined ? undefined : ps[l].e
        if (tras && i > 0 && ps[i - 1].e && !de.includes(i - 1) && encabeza(i - 1, de)) {
          if (ps[i - 1].e === 'hueco') e = 'hueco'
          else if (kind === 'puerta' && ps[i - 1].e === 'muro') e = e === 'alto' ? 'altoMuro' : e === 'grueso' ? e : 'anchoMuro'
        }
        const pegada = ultima === q.a || (ultima > 0 && ultima === q.a - 1 && (ts[ultima].t === 'y' || POR.has(ts[ultima].t)))
        const g = i > 0 && ps[i - 1].b > 0 ? entre(i - 1) : []
        s = { m, palabras: l === undefined && i > 0 ? g.filter((t) => /^[a-zñ]{2,}$/.test(t) && !RELLENO.has(t) && !POR.has(t) && !esUnidad(t)) : [], ...(e && { sentido: e }), ...(tras && { tras: LADOS.includes(e!) ? 'lado' as const : 'campo' as const }), ...(pegada && { pegada }), ...(conPor(i) && { por: true }) }
        if (!tras && atras[i] === 2) mal += 2
        if (l !== i - 1 && i > 0 && adelante[i - 1] === 2 && !(ps[i - 1].e && encabeza(i - 1, de))) mal++
        // «80 por 2.10 muro 2.80»: las dos van juntas; el nombre sin «de» es de la que sigue.
        if (tras && atras[i] === 1 && conPor(i) && de[i - 1] === undefined && ps[i - 1]?.m && adelante[i + 1]) mal++
        // «refri 80»: la medida del refri se dice después, y ninguno mide 3 metros.
        if (/^(refri|tarja|lavabo)$/.test(s.sentido ?? '')) { if (tras && atras[i] === 1) raro++; if ((m.mm ?? m.n * (m.n < 5 ? 1000 : 10)) > 2300) mal++ }
        if (l === undefined) raro += 0.3
        else if (!tras) raro += g.filter((t) => !LIGAS.test(t)).length * 0.5
      }
      const fin = tras ? ps[i + 1].b : q.b
      // El nombre de antes ya se pasó: aquí se llega a la medida.
      pasos.set(q.a, { fin, s }); sueltas.push(s); ultima = fin
    })
    const y: Abierta = { cuarto: false, dicha: false, ...x, abre: new Set(), nombre: [], p: { kind: x?.p.kind ?? '', veces: 1, medidas: [], textos: {}, avisos: [] }, sueltas: [...(x?.sueltas ?? []), ...sueltas] }
    acomodar(y, base)
    const c = cuadra(y.p, base)
    return { cortes, sueltas, pasos, faltan: sin.map((i) => ps[i].dicho), mal: mal + c.mal + (x?.sueltas.length ? 0 : saltada(y, base)) + sueltas.filter((s) => s.sentido === 'tele' && !s.m.pulgadas && !TELE.has(s.m.n)).length, raro: raro + c.raro + (y.p.avisos.some((a) => a.startsWith('Acomodé')) ? 1 : 0), p: y.p }
  })
  return { leidas, deMas }
}

/**
 * Una medida sin nombre en un lugar que no le toca. En «ventana 1.20 alto 1.50» la primera es el ancho y el alto es 1.50; al revés, el
 * ancho quedaría hasta el final y sin decirlo. Los lados del clóset no cuentan: «250 izquierda 248 derecha 240» sí se dice así.
 */
function saltada(x: Abierta, base: string): number {
  const kind = x.p.kind || base || 'general', primero = grupo((EN_ORDEN[kind] ?? EN_ORDEN.general)[0]), [a, ...r] = x.sueltas.filter((s) => !s.parte)
  if (!a || x.sueltas.some((s) => LADOS.includes(s.sentido ?? ''))) return 0
  const en = (s: Suelta) => puestaEn(x.p, s.m)
  if (!a.sentido) { const k = en(a); return k && grupo(k) !== primero ? 0.5 : 0 }
  return r.some((s) => !s.sentido && !s.por && (grupo(en(s) ?? '') === primero || !x.p.medidas.some((m) => grupo(m.k ?? '') === primero))) ? 0.5 : 0
}

/** La primera medida que cambia de lugar entre dos lecturas, preguntada en corto. */
function pregunta(una: Lectura, b: PiezaLeida): string {
  for (const s of una.sueltas) {
    const m = una.p.medidas.find((y) => y.dicho === s.m.dicho)
    if (!m) continue
    const o = b.medidas.find((y) => y.dicho === m.dicho && y.k !== m.k)
    if (o && !b.medidas.some((y) => y.dicho === m.dicho && y.k === m.k)) return `¿«${m.dicho}» es «${m.nombre}» o «${o.nombre}»?`
  }
  return 'Se puede entender de dos maneras. Revisa cuál es cuál.'
}

/** Cuántas medidas no cuadran con la pieza (sin lugar, fuera de lo normal, lados muy disparejos) y qué tan raras se ven las demás. */
function cuadra(p: PiezaLeida, base: string): { mal: number; raro: number } {
  const campos = visitTemplate(p.kind || base || 'general').fields
  let mal = 0, raro = 0
  for (const m of p.medidas) {
    const f = campos.find((y) => y.k === m.k)
    if (!f) { mal++; continue }
    if (f.rango && (m.mm < f.rango[0] || m.mm > f.rango[1])) mal++
    if (f.normal && m.mm > 0) raro += Math.abs(Math.log(m.mm / f.normal)) * 0.5
  }
  for (const d of disparejos(p)) { if (d > 0.1) mal++; raro += d * 10 }
  if (alReves(p, base)) mal++
  return { mal, raro }
}
const normalEn = (p: PiezaLeida, base: string, m: MedidaLeida) => { const r = visitTemplate(p.kind || base || 'general').fields.find((f) => f.k === m.k)?.rango; return !r || (m.mm >= r[0] && m.mm <= r[1]) }
const mmDe = (p: PiezaLeida, k: string) => p.medidas.find((m) => m.k === k)?.mm ?? 0
/** Cuánto cambian entre sí los anchos y los altos de un mismo hueco (0.1 = 10%). */
const disparejos = (p: PiezaLeida): number[] => [['anchoArr', 'anchoMed', 'anchoAba'], ['altoIzq', 'altoDer']].map((ks) => { const v = ks.map((k) => mmDe(p, k)).filter((n) => n > 0); return v.length > 1 ? 1 - Math.min(...v) / Math.max(...v) : 0 })
const alReves = (p: PiezaLeida, base: string) => (p.kind || base) === 'puerta' && mmDe(p, 'alto') > 0 && mmDe(p, 'ancho') >= mmDe(p, 'alto') && p.medidas.every((m) => !/^(ancho|alto)$/.test(m.k ?? '') || normalEn(p, base, m))

/**
 * Última revisión, sin importar cómo se leyó: lo que aquí se dice hace que la frase no se anote sola. Lo que se sale de lo normal
 * de su campo lo dice `readDoubts`.
 */
function revisa(x: Abierta, base: string): string[] {
  const { p } = x, out: string[] = []
  for (const m of p.medidas) if (!m.k) out.push(`«${m.nombre}: ${cmTexto(m.mm)} cm» lo puse aparte. ¿De qué es esa medida?`)
  // «1» junto a «45» y «50»: casi nunca es un metro.
  const solas = x.sueltas.filter((s) => s.m.mm === undefined), chica = solas.find((s) => Number.isInteger(s.m.n) && s.m.n <= 9 && !/[.,]/.test(s.m.dicho) && p.medidas.some((m) => m.dicho === s.m.dicho && m.mm === s.m.n * 1000 && normalEn(p, base, m)))
  if (chica && solas.some((s) => s.m.n >= 20)) out.push(`Tomé «${chica.m.dicho}» como ${chica.m.n} m. ¿Es una medida o cuántos son?`)
  const [ancho, alto] = disparejos(p)
  if (ancho > 0.1) out.push('Los anchos salieron muy distintos. ¿Cuál es cuál?')
  if (alto > 0.1) out.push('Los altos salieron muy distintos. ¿Cuál es cuál?')
  if ((p.kind || base) === 'cocina' && mmDe(p, 'ventana') > 1400) out.push(`¿${cmTexto(mmDe(p, 'ventana'))} cm es a qué altura empieza la ventana o cuánto mide?`)
  if (alReves(p, base)) out.push('La puerta quedó más ancha que alta. ¿Cuál es cuál?')
  out.push(...sinNombre(x, base))
  return out
}
/** Muebles en los que «A por B» suele ser ancho y fondo. */
const PLANOS = /^(mesa|mesita|repisa|cama|litera|barra|escritorio|buro|banca|banco|consola|sofa|sillon)$/
/** Los campos que son la misma medida tomada en otro lado. */
const grupo = (k: string) => k.replace(/^(ancho)(Arr|Med|Aba)$/, '$1').replace(/^(alto)(Izq|Der)$/, '$1').replace(/^largo\d$/, 'largo')
/**
 * Un número sin nombre después de otros que sí lo dicen («muro 15, 1.20» en una ventana) y que le queda bien a más de un campo libre.
 * Los del principio y los que van con «por» siguen el orden de siempre; en una cocina, «3 por 2.40» puede ser el alto.
 */
function sinNombre(x: Abierta, base: string): string[] {
  const kind = x.p.kind || base || 'general', campos = visitTemplate(kind).fields, puestos = new Set(x.p.medidas.map((m) => m.k))
  return x.sueltas.flatMap((s, i) => {
    const m = puesta.get(s.m)
    if (s.sentido || s.parte || !m?.k) return []
    // «ancho 240 239 238»: tres casi iguales son los tres anchos.
    if (/^ancho(Arr|Med|Aba)$/.test(m.k!) && ['anchoArr', 'anchoMed', 'anchoAba'].every((k) => puestos.has(k)) && disparejos(x.p)[0] < 0.03) return []
    const primero = x.sueltas.slice(0, i).every((y) => !y.sentido || y.parte || y.sentido === 'tele'), sabida = s.por || !!x.sueltas[i + 1]?.por || (primero && (kind !== 'cocina' || !i))
    // «puerta 2.40, ancho del muro 2.80»: 2.40 no es un ancho de puerta normal y sí un alto.
    const lejos = (y: VisitField, mm: number) => Math.abs(Math.log(mm / (y.normal ?? mm))), suyo = campos.find((y) => y.k === m.k)!, raro = lejos(suyo, m.mm) > 0.45 && !(i === 0 && x.sueltas[1]?.por)
    const tope = !sabida ? 0.45 : raro ? 0.3 : kind === 'cocina' && i > 0 ? 0.15 : 0
    // «mesa 1.20 por 80», «escritorio 1.20 por 60 por 75»: el segundo casi siempre es el fondo, pero también se dice el alto.
    if (m.k === 'alto' && kind === 'general' && x.nombre.some((y) => PLANOS.test(llano(y)))) {
      const f = x.sueltas.find((y) => puesta.get(y.m)?.k === 'fondo')
      if (!f || (!f.sentido && (puesta.get(f.m)!.mm > m.mm || x.nombre.some((y) => /^(cama|sofa|sillon)$/.test(llano(y)))))) return [`¿«${s.m.dicho}» es «${m.nombre}» o «Fondo»?`]
    }
    const f = campos.find((y) => y.k !== m.k && y.unit === 'cm' && !y.mas && !puestos.has(y.k) && grupo(y.k) !== grupo(m.k!) && !(kind === 'puerta' && y.k === 'muro') && y.rango && y.normal
      && cabe(s.m, y) > 0 && leeSola(s.m, y).mm === m.mm && lejos(y, m.mm) < tope && (!sabida || raro || y.k === 'alto'))
    return f ? [`¿«${s.m.dicho}» es «${m.nombre}» o «${f.label}»?`] : []
  })
}

/** Los renglones cuentan como coma; los teléfonos y los folios largos no son medidas. Cada letra conserva su lugar. */
function prepara(texto: string): ReturnType<typeof limpia> {
  const medidas = (m: string) => /^\d{2,3}( \d{2,3}){2,}$/.test(m) || (/^\d{2,4} \d{2,4}$/.test(m) && m.length <= 8)
  return limpia(partir(texto.replace(/\r?\n/g, (m) => RENGLON.padStart(m.length)).replace(/\d(?:[\s-]?\d){6,}/g, (m) => (medidas(m) ? m : ' '.repeat(m.length)))), texto)
}
/**
 * ¿El texto puede traer una medida? Con cualquier número o unidad, sí, aunque parezca domicilio, fecha, dinero o cuenta de cosas:
 * con esto se decide si algo se guarda sin verlo, así que aquí no se adivina. «Un» y «una» no cuentan.
 */
export function traeMedidas(texto: string): boolean {
  const ts = partir(texto)
  return /\p{N}/u.test(texto) || ts.some(({ t, n }, i) => n !== undefined || esUnidad(t) || (NUMERAL.test(t) && !NO_ES.test(t)) || (t === 'cuarto' && /^(a|de)$/.test(ts[i - 1]?.t ?? '') && /^(a|de|triplay|mdf|vidrio|espejo|tabla|hoja|fibracel|melamina|madera|pino|tornillos?|pijas?|broca)$/.test(ts[i - 2]?.t ?? '')) || (/^(un|una)$/.test(ts[i - 1]?.t ?? '') && /^(cuarto|cuarta|pie|dedo|palmo|jeme)$/.test(t)))
}
/** Palabras comunes que empiezan o acaban como un número. */
const NO_ES = /^(ventil\p{L}*|asientos?|sientos?|siento|ochoa|dosel\p{L}*|dosis|dosific\p{L}*|diesel|(termo|peri|dia|para|crono)metros?|xl|xxl|li|vi)$/u
/** Por cómo empieza, para que también entren los pegados («dosdiez», «cientoveinte») y los mal escritos («quinze», «nobenta»). */
const NUMERAL = /^(uno|(dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\p{L}*|die[zs]\p{L}*|dieci\p{L}*|on[cs]e|do[cs]e|tre[cs]e|cator[cs]e|quin[czs]e|[bv]e(i)?nt[ei]\p{L}*|(tr[ei]+nta|cuarenta|[cs]incuenta|[sc]e[sc]enta|setenta|ochenta|no[bv]enta)\p{L}*|[cs]ien|[cs]iento\p{L}*|\p{L}+[cs]ient[oa]s\p{L}*|quinient[oa]s\p{L}*|mil|medi[oa]s?|medi[oa]metro\p{L}*|cuart[oa]s|tercios?|octavos?|dedos|palmos|\p{L}*metros?|pulgad\p{L}*|pies|[ivxl]{2,})$/u
/** Qué pieza nombra esa palabra (sin acentos): «ropero» → closet. */
export const tipoDe = (w: string): string | undefined => (Object.hasOwn(QUE, w) ? QUE[w] : undefined)
/** «ancho», «muro», «fondo», «abre»: ahí se acaba el nombre de la pieza. Un lado («arriba») solo es medida en un clóset. */
export const acabaNombre = (w: string, kind: string): boolean => w === 'abre' || (Object.hasOwn(CAMPO, w) && (kind === 'closet' || !LADOS.includes(CAMPO[w])))
/** Lo que vale un número dicho sin su unidad («12», «doce»); nada si la trae. */
export function sinUnidad(dicho: string): number | undefined {
  const m = medida(partir(dicho), 0, dicho, false)
  return m && m.mm === undefined ? m.n : undefined
}

/**
 * Lee una frase. `base` es la pieza que está abierta («puerta»): lo que no diga qué es va ahí. Regresa solo las piezas de las que
 * se entendió algo; vacío si no hay ninguna medida.
 */
export function leerNota(texto: string, base = ''): PiezaLeida[] {
  const limpio = prepara(texto)
  const ts = limpio.ts.filter((t) => t.t !== ':')
  const xs: Abierta[] = []
  const nueva = (kind: string, veces = 1): Abierta => { const x: Abierta = { p: { kind, veces, medidas: [], textos: {}, avisos: [] }, sueltas: [], cuarto: false, abre: new Set(), dicha: !!kind, nombre: [] }; xs.push(x); return x }
  let x: Abierta | undefined, palabras: string[] = [], sentido: string | undefined
  /** Se acaba de decir la pieza y todavía no hay medidas: lo que sigue es su nombre. */
  const recien = () => !!x && x.dicha && !x.sueltas.length
  let veces = 1, ultima = -1
  /** ¿Después de aquí vienen dos medidas con «por»? Entonces es otra pieza y no un campo. */
  const sigueDos = (i: number) => { for (let j = i; j < Math.min(ts.length, i + 5); j++) { const m = medida(ts, j, texto, false); if (m) return POR.has(ts[m.fin]?.t ?? ''); if (CORTA.has(ts[j].t)) return false } return false }
  /** Los números que siguen a esa palabra son 1, 2, 3…: son el nombre de cada una. */
  const enSerie = (w: string) => {
    const ns = ts.flatMap((t, j) => { const n = t.t === w ? numero(ts, j + 1) : undefined; return n && !n.decimales && n.n <= 20 && !esUnidad(ts[n.fin]?.t) && !POR.has(ts[n.fin]?.t ?? '') ? [n.n] : [] })
    return ns.length > 1 && ns.every((n, j) => !j || n === ns[j - 1] + 1)
  }
  /** «puerta 1», «Muro 2:», «Ventana 1» sola en su renglón: ¿el número es su nombre y no su medida? Regresa hasta dónde llega. */
  const titulo = (i: number, muros = false): { n: number; fin: number } | undefined => {
    const w = ts[i].t, n = numero(ts, i + 1)
    if (!n || n.decimales || n.n < 1 || n.n > (muros ? 3 : 20) || esUnidad(ts[n.fin]?.t) || POR.has(ts[n.fin]?.t ?? '')) return undefined
    if (/^una?$/.test(ts[i + 1].t) || (/s$/.test(w) && ts[n.fin]?.t === 'de')) return undefined // «dos puertas, una de 80…»
    const si = { n: n.n, fin: n.fin }, sig = ts[n.fin]?.t, otro = numero(ts, sig === 'cero' ? n.fin + 1 : n.fin) // «muro dos cero cinco» no es el muro 2
    if (/^\s*(:|[.)-](?!\d))/.test(texto.slice(ts[n.fin - 1].b)) && ts[n.fin]) return si
    if (!sig) return undefined
    if (otro) return enSerie(w) || (muros && (otro.decimales || otro.n >= 100)) ? si : undefined
    if (!CORTA.has(sig)) return n.n > 9 || /^(y|con|e)$/.test(sig) || Object.hasOwn(CAMPO, sig) || (/^del?$/.test(sig) && Object.hasOwn(CAMPO, ts[n.fin + 1]?.t ?? '')) ? undefined : si
    // Va sola en su renglón (o antes de una coma): es nombre si lo que sigue ya trae su ancho.
    let campo: string | undefined, m: Medida | undefined
    for (let j = n.fin + 1; j < ts.length; j++) {
      const z = CAMPO[ts[j].t]
      if (ts[j].t in QUE && !(z && CAMPOS[QUE[w]]?.[z] && !sigueDos(j + 1))) break
      const y = medida(ts, j, texto, !!campo)
      if (!y) { if (z) { campo ??= z; if ((m || !CORTA.has(ts[j + 1]?.t ?? ',')) && /^(ancho|largo)$/.test(z)) return si } continue }
      if (!m && (POR.has(ts[y.fin]?.t ?? '') || muros)) return si
      m ??= y
      j = y.fin - 1
    }
    if (!m) return undefined
    return enSerie(w) || (/^(puerta|ventana)$/.test(QUE[w]) && (sig === RENGLON || !!campo || (m.mm === undefined && m.n >= 20))) ? si : undefined
  }
  /** ¿Esa palabra es una medida de la pieza («muro 15» en una puerta) y no otra pieza? */
  const esDato = (i: number, kind: string): boolean => {
    const w = ts[i].t, z = CAMPO[w]
    if (!z) return false
    if (!(w in QUE)) return true
    // «grueso del muro», «ancho del muro»: es de la pieza, venga lo que venga después.
    if (z === 'muro' && ts[i - 1]?.t === 'del' && CAMPO[ts[i - 2]?.t ?? ''] && !!CAMPOS[kind]?.muro) return true
    // «15 de muro», «15 muro, cocina 3 por 2»: el número de antes es su grueso.
    const trasMedida = (j: number) => [1, 2, 3, 4, 5].some((d) => medida(ts, j - d, texto, false)?.fin === j), sig = ts[i + 1]?.t === 'y' ? ts[i + 2]?.t : ts[i + 1]?.t
    if (z === 'muro' && !!CAMPOS[kind]?.muro && ((ts[i - 1]?.t === 'de' && trasMedida(i - 1)) || (trasMedida(i) && !!sig && Object.hasOwn(QUE, sig) && QUE[sig] !== 'muro'))) return true
    if (kind === 'muro' && QUE[w] === 'muro' && x) return false
    if (!kind) return !!x && !x.dicha && z === 'muro' && !sigueDos(i + 1)
    const n = kind === 'cocina' ? undefined : titulo(i)
    // «muro 20, 90 de ancho» en una puerta: ese 20 es el grueso.
    return !!CAMPOS[kind]?.[z] && !sigueDos(i + 1) && !(n && !(z === 'muro' && /^(puerta|ventana)$/.test(kind) && n.n >= 7))
  }
  /** Lo que se decidió para cada medida y cada nombre de un tramo, por su lugar en la frase. */
  const plan = new Map<number, { fin: number; s?: Suelta }>()
  /** Nombres de medida que se dijeron sin su número. */
  const faltan: string[] = [], dudas = new Map<Abierta | undefined, string[]>()
  const planea = (i: number): void => {
    const kind = x?.p.kind || base, r = mejorLectura(tramosDe(i, kind), ts, x, base)
    for (const [k, v] of r.pasos) plan.set(k, v)
    faltan.push(...r.faltan)
    if (r.duda) { x ??= nueva(''); dudas.set(x, [...(dudas.get(x) ?? []), r.duda]) }
  }
  /** El tramo partido de todas las maneras que se puede entender. La primera es la de siempre. */
  const tramosDe = (i: number, kind: string): Tramo[] => {
    const dudosos: number[] = [], una = { ps: partesDelTramo(i, kind, new Set(), dudosos), cortes: [] }
    const juegos = dudosos.slice(0, 4).reduce<number[][]>((a, d) => [...a, ...a.map((y) => [...y, d])], [[]])
    return [una, ...juegos.slice(1).map((y): Tramo => ({ ps: partesDelTramo(i, kind, new Set(y)), cortes: y.filter(seCorta) }))]
  }
  const seCorta = (j: number) => { const m = medida(ts, j, texto, false); return !!m && medida(ts, j, texto, 'corta')?.fin !== m.fin }
  /**
   * Las medidas y los nombres que hay de aquí a la siguiente coma o a la siguiente pieza. `dudosos` junta los lugares que se pueden
   * partir de otra manera; `otra` dice en cuáles hacerlo.
   */
  const partesDelTramo = (i: number, kind: string, otra: Set<number>, dudosos?: number[]): Parte[] => {
    const out: Parte[] = sentido ? [{ e: sentido, a: i, b: i, dicho: sentido }] : [], mapa = CAMPOS[kind || 'general'] ?? CAMPOS.general
    for (let j = i; j < ts.length && !CORTA.has(ts[j].t);) {
      const w = ts[j].t, c = numero(ts, j), previa = out[out.length - 1]
      if (c && !c.decimales && seCuentan(c.n, ts[c.fin]?.t)) break
      if (j > i && (PARTE.test(w) || cuentaUno(j) || otraIgual(j) || ((w === 'otra' || w === 'otro') && [1, 2].some((d) => medida(ts, j + d, texto, false))) || (w === 'mueble' && x?.p.kind === 'tv'))) break
      if (j > i && x?.lista && !c && !CAMPO[w] && !RELLENO.has(w) && /^[a-zñ]{3,}$/.test(w) && dosDe(j + 1, x.p.kind)) break
      const m = medida(ts, j, texto, otra.has(j) && (seCorta(j) ? 'corta' : 'junta'))
      if (m) {
        if (dudosos && (seCorta(j) || medida(ts, j, texto, 'junta')?.fin !== m.fin)) dudosos.push(j)
        let b = m.fin
        // «de 80 a 85 por 2.10»: no se sabe cuál; se pone la primera y se dice.
        if (/^(de|entre)$/.test(ts[j - 1]?.t ?? '') && /^(a|y)$/.test(ts[b]?.t ?? '') && (ts[j - 1].t === 'entre') === (ts[b].t === 'y')) {
          const h = medida(ts, b + 1, texto, true)
          if (h && h.n > m.n && h.n < m.n * 1.5 && (!ts[h.fin] || CORTA.has(ts[h.fin].t) || POR.has(ts[h.fin].t) || /^de$/.test(ts[h.fin].t))) { m.hasta = h; b = h.fin }
        }
        out.push({ m, a: j, b, dicho: m.dicho }); j = b; continue
      }
      const z = CAMPO[w]
      if (w in QUE && !esDato(j, kind) && j > i) break
      // En una puerta «izquierda» es hacia dónde abre.
      if (!z || (ABRE.has(w) && kind !== 'closet')) { j++; continue }
      const n = z === 'muro' && kind === 'cocina' ? titulo(j, true) : undefined
      if (n) { let b = n.fin; while (CORTA.has(ts[b]?.t ?? '')) b++; out.push({ e: `muro${n.n}`, a: j, b, dicho: texto.slice(ts[j].a, ts[n.fin - 1].b) }); j = b; continue }
      if (z === 'delpiso' && ts[j + 1]?.t === 'a' && ts[j + 2]?.t === 'techo') { // «de piso a techo»
        if (previa?.e === 'alto' && nadaEntre(ts, previa.b, j)) previa.b = j + 3
        else out.push({ e: 'alto', a: j, b: j + 3, dicho: 'piso a techo' })
        j += 3; continue
      }
      // «cocina, ventana de 1.20 de ancho a 1.10 del piso»: el ancho es de la ventana; lo del piso, donde empieza.
      if (z === 'ventana' && kind === 'cocina') {
        const y = medida(ts, /^de$/.test(ts[j + 1]?.t ?? '') ? j + 2 : j + 1, texto, true), h = y && ts[y.fin]?.t === 'a' ? medida(ts, y.fin + 1, texto, true) : undefined
        const suya = y && ts[y.fin]?.t === 'de' && /^(ancho|largo|alto)$/.test(CAMPO[ts[y.fin + 1]?.t ?? ''] ?? '')
        if (y && (suya || (h && /^del?$/.test(ts[h.fin]?.t ?? '') && CAMPO[ts[h.fin + 1]?.t ?? ''] === 'delpiso'))) {
          const b = suya ? y.fin + 2 : y.fin
          out.push({ fija: { m: y, palabras: [], parte: 'ventana', sentido: suya ? CAMPO[ts[y.fin + 1].t] : 'ancho' }, a: j, b, dicho: y.dicho }); j = b; continue
        }
        // «cocina 3 metros y una ventana de 90»: ese 90 puede ser su ancho y no dónde empieza.
        if (y && dudosos && (/^una?$/.test(ts[j - 1]?.t ?? '') || ts[j + 1].t === 'de') && !/^del?$/.test(ts[y.fin]?.t ?? '')) sueltos.push(`¿«${y.dicho}» es a qué altura empieza la ventana o cuánto mide?`)
      }
      // Dos palabras para una sola medida: «alto a la izquierda», «ancho del muro», «grueso del muro».
      // «1.20 de alto, altura del piso 90»: son dos nombres aunque los dos digan alto.
      const nuevo = w === 'altura' && ts[j + 1]?.t === 'del' && ts[j + 2]?.t === 'piso' && !!out[out.length - 2]?.m
      let e = !nuevo && previa?.e && previa.b > previa.a && nadaEntre(ts, previa.b, j) ? junta(previa.e, z, kind, mapa, previa.b < j, !!out[out.length - 2]?.m) : undefined
      // «1.20 alto del piso 90»: el alto es 1.20, o los 90 son el alto del piso. «Altura del piso» sí va siempre junto.
      if (e === 'delpiso' && previa.e === 'alto' && out[out.length - 2]?.m && ts[previa.a].t !== 'altura') { dudosos?.push(j); if (otra.has(j)) e = undefined }
      if (e) { previa.e = e; previa.b = j + 1; previa.dicho = texto.slice(ts[previa.a].a, ts[j].b) } else out.push({ e: z, a: j, b: j + 1, dicho: texto.slice(ts[j].a, ts[j].b) })
      j++
    }
    return out
  }
  /** «1 buró de…», «una jardinera de 1.60 por 40», «2 puerta…»: cuántas y qué es, aunque sea una sola. Regresa dónde está el nombre. */
  const cuentaUno = (i: number): { n: number; en: number } | undefined => {
    const c = numero(ts, i), w = c && ts[c.fin]?.t
    if (!c || c.decimales || c.n < 1 || c.n > 20 || !w || !/^[a-zñ]{3,}$/.test(w) || esUnidad(w) || w in UNIDADES || w in HASTA29 || w in DECENAS || w in CENTENAS || POR.has(w) || RELLENO.has(w) || PARTE.test(w) || CUENTA.test(w)) return undefined
    const articulo = /^una?$/.test(ts[i].t), aparte = i === 0 || CORTA.has(ts[i - 1].t) || ts[i - 1].t === 'y'
    if (w in QUE) return aparte && (!CAMPO[w] || sigueDos(c.fin + 1)) && !!medida(ts, /^de$/.test(ts[c.fin + 1]?.t ?? '') ? c.fin + 2 : c.fin + 1, texto, false) ? { n: c.n, en: c.fin } : undefined
    if (CAMPO[w] || esPlural(w) || !(aparte || articulo) || recien()) return undefined
    return sigueDos(c.fin + 1) ? { n: c.n, en: c.fin } : undefined
  }

  /** «dos puertas de 80 por 2.10 y una de 70 por 2.10»: otra igual, y cuántas. Regresa dónde está su «de». */
  const otraIgual = (i: number): { n: number; en: number } | undefined => {
    const c = numero(ts, i), k = x?.p.kind ?? ''
    if (!c || !x?.dicha || c.decimales || c.n < 1 || c.n > 20 || ts[c.fin]?.t !== 'de' || !(CORTA.has(ts[i - 1]?.t ?? '') || /^(y|:)$/.test(ts[i - 1]?.t ?? '') || recien())) return undefined
    if (x.sueltas.some((s) => s.parte)) return undefined
    const m = medida(ts, c.fin + 1, texto, false)
    return m && (dosDe(c.fin + 1, k) || (/^una?$/.test(ts[i].t) && /^(puerta|ventana|general)$/.test(k) && m.n * (m.mm === undefined && m.n > 9 ? 1 : 100) >= 30)) ? { n: c.n, en: c.fin } : undefined
  }

  /** Las puertas de un clóset o de un mueble («clóset con 2 puertas») no son puertas de cuarto. */
  const deEste = (i: number, w: string) => w === 'puertas' && !!x?.dicha && /^(closet|cocina|bano|tv|general|recepcion)$/.test(x.p.kind) && ts[i - 1]?.t === 'con'
  const trasPuertas = (i: number) => /^(corredi[zs]a|abatible|plegadiza|batiente)s?$/.test(ts[i]?.t ?? '') ? i + 1 : i
  /** ¿Siguen dos medidas con «por» que caben en esa pieza? */
  const dosDe = (i: number, kind: string): boolean => {
    for (let j = i; j < Math.min(ts.length, i + 4) && !CORTA.has(ts[j].t); j++) {
      const a = medida(ts, j, texto, false), b = a && POR.has(ts[a.fin]?.t ?? '') ? medida(ts, a.fin + 1, texto, false) : undefined, f = (k: string) => visitTemplate(kind).fields.find((y) => y.k === k)!
      if (a) return !!b && cabe(a, f('ancho')) > 0 && cabe(b, f('alto')) > 0 && leeSola(a, f('ancho')).mm <= (kind === 'puerta' ? 1500 : Infinity)
    }
    return false
  }
  const sueltos: string[] = [], cuentas = new Map<number, number>()
  let parte: { w: string; en: number; cuenta: boolean } | undefined
  for (let i = 0; i < ts.length;) {
    const w = ts[i].t
    if (CORTA.has(w)) {
      parte = undefined
      if (recien() && palabras.length) x!.nombre.push(...palabras)
      palabras = []; sentido = undefined; i++; continue
    }
    // Cuántas iguales: «dos puertas de…», «3 ventanas».
    const c = plan.get(i)?.s ? undefined : numero(ts, i) // lo que ya se tomó como medida no se cuenta
    if (c && ts[c.fin] && CUENTA.test(ts[c.fin].t) && !c.decimales && seCuentan(c.n, ts[c.fin].t)) {
      // «clóset con 2 puertas 1.80 por 2.40»: las puertas son del mueble y las medidas también.
      if (deEste(i, ts[c.fin].t)) { if (/^de$/.test(ts[c.fin + 1]?.t ?? '')) parte = { w: ts[c.fin].t, en: c.fin, cuenta: true }; i = trasPuertas(c.fin + 1); continue }
      if (ts[c.fin].t in QUE && c.n >= 1 && c.n <= 20 && !(x && x.dicha && !recien() && !sigueDos(c.fin + 1))) { veces = c.n; i = c.fin; continue }
      // «escritorio 1.20 y dos puertas 60»: puede ser otra pieza o parte de esta.
      if (x?.dicha && !recien() && ts[c.fin].t in QUE && [1, 2, 3, 4].some((d) => medida(ts, c.fin + d, texto, false))) sueltos.push(`Dijiste «${texto.slice(ts[i].a, ts[c.fin].b)}» junto con otro mueble. ¿De quién es la medida que sigue?`)
      if (x?.dicha && PARTE.test(ts[c.fin].t)) parte = { w: ts[c.fin].t, en: c.fin, cuenta: true }
      // «2 contactos a 45»: cuántos son se queda en la frase; los 45 son su medida.
      if (/^contactos?$/.test(ts[c.fin].t) && /^(a|de)$/.test(ts[c.fin + 1]?.t ?? '') && medida(ts, c.fin + 2, texto, false)) { i = c.fin; continue }
      i = c.fin + 1; continue // «4 cajones»: se queda en la frase, no es medida
    }
    const igual = !sentido && !parte ? otraIgual(i) : undefined
    if (igual && x) {
      // «dos puertas: una de 80 y una de 70»: las dos son el total. «Dos de 80 y una de 70»: son dos y una, o una y una; se pregunta.
      if (recien()) { if (x.p.veces > 1) { x.total = x.p.veces; x.p.veces = igual.n } }
      else {
        const { total = 0, p } = x
        if (!total && p.veces > 1 && igual.n < p.veces) sueltos.push(`Dijiste ${p.veces} y luego ${igual.n}. ¿Son ${p.veces + igual.n} o ${p.veces} en total?`)
        x = nueva(p.kind, igual.n)
        if (total) { x.total = total; const van = xs.filter((y) => y.total === total && y.p.kind === p.kind).reduce((a, y) => a + y.p.veces, 0); cuentas.set(total, van) }
      }
      palabras = []; i = igual.en + 1; continue
    }
    const uno1 = !sentido ? cuentaUno(i) : undefined
    if (uno1) {
      const v = ts[uno1.en]
      veces = uno1.n; i = uno1.en
      if (!(v.t in QUE)) { x = nueva('general', veces); veces = 1; x.nombre.push(texto.slice(v.a, v.b).toLowerCase()); parte = undefined; palabras = []; i++ }
      continue
    }
    // «2 burós de 45 x 50 x 40», «dos escritorios»: otros plurales. El número es cuántos, nunca una medida.
    if (c && c.n >= 2 && c.n <= 20 && !c.decimales && !sentido && seCuentan(c.n, ts[c.fin]?.t)) {
      const v = ts[c.fin], dicho = texto.slice(v.a, v.b).toLowerCase(), uno = singular(v.t), q = Object.hasOwn(QUE, uno) ? QUE[uno] : undefined
      const j = /^de$/.test(ts[c.fin + 1]?.t ?? '') ? c.fin + 2 : c.fin + 1, mide = !!medida(ts, j, texto, false) || (Object.hasOwn(CAMPO, ts[j]?.t ?? '') && [1, 2].some((d) => medida(ts, j + d, texto, false)))
      if (/^(iguales|junt[oa]s|parejas)$/.test(v.t)) { if (x) x.p.veces = c.n }
      else if (mide && x?.dicha && !q && (ts[i - 1]?.t === 'con' || (!recien() && !sigueDos(j)))) parte = { w: dicho, en: c.fin, cuenta: true }
      else if (mide) { x = nueva(q ?? 'general', c.n); x.cuarto = q === 'muro' && LUGAR.has(uno); if (!q || CON_NOMBRE.has(uno)) x.nombre.push(singular(dicho)); parte = undefined }
      else if (q && q !== 'muro' && !(!x && /^(con|y)$/.test(ts[i - 1]?.t ?? ''))) sueltos.push(`Dijiste «${texto.slice(ts[i].a, v.b)}» y no les vi medidas. ¿Cuánto miden?`)
      palabras = []; i = c.fin + 1; continue
    }
    // «puertas: baño 70x210, recámara 80x210»: el lugar nombra otra puerta. Solo si sus medidas son de una puerta.
    if (x?.dicha && x.sueltas.length && (x.lista || (x.p.kind === 'puerta' && x.nombre.length)) && /^[a-zñ]{3,}$/.test(w) && !numero(ts, i) && (LUGAR.has(w) ? x.nombre.length > 0 || QUE[w] === 'muro' : !(w in QUE)) && !CAMPO[w] && !PARTE.test(w) && !RELLENO.has(w) && (CORTA.has(ts[/^(el|la)$/.test(ts[i - 1]?.t ?? '') ? i - 2 : i - 1]?.t ?? '') || (x.lista && x.sueltas[x.sueltas.length - 1].m.fin === i)) && dosDe(i + 1, x.p.kind)) {
      const { lista, nombre, p } = x
      if (nombre.length) p.veces = 1
      x = nueva(p.kind); x.lista = lista; parte = undefined
    }
    const kindAqui = x?.p.kind || base
    // «mueble de baño con espejo de 60», «cocina 3.40 alacenas de 70»: lo que sigue es de esa parte.
    if (x?.dicha && (x.sueltas.length || (w === 'isla' && kindAqui === 'cocina')) && PARTE.test(w) && !(w in QUE && sigueDos(i + 1))) { parte = { w: texto.slice(ts[i].a, ts[i].b).toLowerCase(), en: i, cuenta: false }; palabras = []; sentido = undefined; i++; continue }
    // «ancho 80 alto 210 muro 15» sin decir de qué: el muro es otro dato de lo mismo.
    if (deEste(i, w)) { if (/^de$/.test(ts[i + 1]?.t ?? '')) parte = { w, en: i, cuenta: true }; i = trasPuertas(i + 1); continue }
    // «clóset junto a la puerta»: dice dónde va. «Tele de 65, mueble 2.20»: es el mueble de esa tele.
    if (recien() && w in QUE && !LUGAR.has(w) && QUE[w] !== x!.p.kind && (ts[i - 1]?.t === 'al' || (/^(la|el)$/.test(ts[i - 1]?.t ?? '') && ts[i - 2]?.t === 'a'))) { palabras = []; i++; continue }
    if (w === 'mueble' && x?.p.kind === 'tv' && x.sueltas.length && x.sueltas.every((y) => y.sentido === 'tele' || (y.m.pulgadas ?? 0) >= 19)) { i++; continue }
    // «clóset en muro de 2.80 por 2.50»: el muro es donde va, no otra pieza.
    const enMuro = recien() && CAMPO[w] === 'muro' && /^(closet|cocina|tv)$/.test(x!.p.kind) && [1, 2].some((d) => ts[i - d]?.t === 'en')
    const esCampo = plan.has(i) || enMuro || (CAMPO[w] && esDato(i, kindAqui))
    if (w in QUE && !(esCampo && (x || base))) {
      const q = QUE[w]
      // «baño: puerta 70…», y también «baño» solo en su renglón y abajo «puerta 70…».
      let atras = i - 1
      while (atras >= 0 && (CORTA.has(ts[atras].t) || ts[atras].t === '-' || /^(de|una?|la|el)$/.test(ts[atras].t))) atras--
      const lugarAntes = recien() && x!.lugarEn === atras
      const deBano = x?.p.kind === 'general' && ['bano', 'cocina', 'tv'].includes(q) && !x.nombre.length
      // «puerta del clóset»: de dónde es la puerta.
      if (recien() && /^(puerta|ventana)$/.test(x!.p.kind) && q === 'closet' && [1, 2].some((d) => /^del?$/.test(ts[i - d]?.t ?? ''))) x!.nombre.push(texto.slice(ts[i].a, ts[i].b).toLowerCase())
      else if (recien() && LUGAR.has(w) && !deBano) x!.nombre.push(w === 'bano' ? 'baño' : w === 'recamara' ? 'recámara' : w) // «puerta baño»
      else if (lugarAntes && !LUGAR.has(w)) { x!.nombre = [ts[x!.lugarEn!].t === 'bano' ? 'baño' : ts[x!.lugarEn!].t === 'recamara' ? 'recámara' : ts[x!.lugarEn!].t]; x!.p.kind = q; x!.cuarto = false } // «baño: puerta 70…»
      else if (recien() && (x!.p.kind === 'general' || x!.p.kind === q)) { x!.p.kind = q; if (CON_NOMBRE.has(w)) x!.nombre.push(texto.slice(ts[i].a, ts[i].b).toLowerCase()) } // «mueble de baño», «mueble para tele»
      else {
        x = nueva(q, veces); veces = 1
        x.cuarto = LUGAR.has(w) && q === 'muro'
        x.lista = w === 'puertas' || w === 'ventanas'
        if (CON_NOMBRE.has(w)) x.nombre.push(w === 'recamara' ? 'recámara' : texto.slice(ts[i].a, ts[i].b).toLowerCase())
        // «puerta 1: 80…», «puerta 2 70 por 2.10»: el número es de la pieza si se repite la palabra o hay corte después.
        const n = titulo(i)
        // «puerta 12, alto 200»: puede ser la puerta 12 o un muro de 12.
        if (n && n.n >= 7 && !enSerie(w)) sueltos.push(`Tomé «${w} ${n.n}» como su número. ¿O es una medida?`)
        if (n) { x.p.numero = n.n; i = n.fin; palabras = []; sentido = parte = undefined; if (ts[i] && /^[-)]$/.test(ts[i].t)) i++; continue }
      }
      if (LUGAR.has(w) && xs[xs.length - 1] === x && x!.nombre.length <= 1 && (QUE[w] === x!.p.kind)) x!.lugarEn = i
      palabras = []; sentido = parte = undefined
      // «tele de 65» son pulgadas; «mueble de tele 1.80» no.
      if (x!.p.kind === 'tv' && /^(tele|tv|television)$/.test(w)) {
        const j = /^de$/.test(ts[i + 1]?.t ?? '') ? i + 2 : i + 1, n = numero(ts, j), sig = n && ts[n.fin]?.t
        if (n && TELE.has(n.n) && !esUnidad(sig) && !POR.has(sig ?? '') && !(CAMPO[(sig === 'de' ? ts[n.fin + 1]?.t : sig) ?? ''] && (sig === 'de' || !medida(ts, n.fin + 1, texto, true)))) sentido = 'tele'
      }
      i++; continue
    }
    // Una medida o el nombre de una: todo su tramo se decide junto, comparando las lecturas completas.
    if (!plan.has(i) && (medida(ts, i, texto, !!sentido) || (CAMPO[w] && !(ABRE.has(w) && kindAqui !== 'closet')))) planea(i)
    const paso = plan.get(i)
    if (paso) {
      sentido = undefined
      if (!paso.s) { i = paso.fin; continue }
      x ??= nueva('')
      if (recien() && palabras.length) { x.nombre.push(...palabras); palabras = [] }
      const { m, sentido: s, tras } = paso.s, k = x.p.kind || base, antes = !!s && !tras
      // «alacenas de 70 de alto»: con «de», o si no cabe en ese campo del mueble, es de la parte.
      const f = s ? visitTemplate(k).fields.find((y) => y.k === CAMPOS[k]?.[s]?.[0]) : undefined
      const previa = x.sueltas[x.sueltas.length - 1]
      const suya = paso.s.parte ?? (paso.s.por && previa?.parte && !s ? previa.parte : parte && (/^(de|a|miden|mide|son)$/.test(ts[parte.en + 1]?.t ?? '') && !antes ? m.i <= parte.en + 2 || ultima === m.i - 1 : m.i === parte.en + 1 && !parte.cuenta || (!!f && f.unit === 'cm' && cabe(m, f) === 0)) ? parte.w : undefined)
      if (!suya) parte = undefined
      x.sueltas.push({ ...paso.s, palabras: palabras.filter((y) => !(y in UNIDADES)), ...(suya && { parte: suya }), pegada: paso.s.pegada || ultima === m.i || (ultima > 0 && ultima === m.i - 1 && ts[ultima].t === ',') })
      palabras = []; ultima = paso.fin; i = paso.fin; continue
    }
    if (ABRE.has(w) && x?.p.kind !== 'closet' && base !== 'closet') { (x ??= nueva('')).abre.add(w); i++; continue }
    // «una puerta de 80 y otra de 70»: otra igual.
    if ((w === 'otra' || w === 'otro') && x?.dicha && x.sueltas.length && [1, 2].some((d) => medida(ts, i + d, texto, false))) { x = nueva(x.p.kind); palabras = []; sentido = undefined; i++; continue }
    if (numero(ts, i) && !/^una?o?$/.test(w)) sueltos.push(`No supe qué es «${texto.slice(ts[i].a, ts[i].b)}». ¿Es una medida?`)
    if (/^[a-zñ]{2,}$/.test(w) && !RELLENO.has(w) && !POR.has(w) && !esUnidad(w)) palabras.push(llano(texto.slice(ts[i].a, ts[i].b)) === w ? texto.slice(ts[i].a, ts[i].b).toLowerCase() : w)
    i++
  }
  if (recien() && palabras.length) x!.nombre.push(...palabras)
  // «muro 15 y puerta 80 por 210»: ese 15 es el grueso del muro de la puerta.
  for (let j = 0; j + 1 < xs.length; j++) {
    const a = xs[j], b = xs[j + 1], s = a.sueltas[0]
    const muro = a.p.kind === 'muro' && !a.cuarto && a.p.numero === undefined && a.sueltas.length === 1 && !s.sentido && !s.por
    const abierta = !a.dicha && !!base && b.p.kind === base && a.sueltas.every((y) => y.sentido === 'muro')
    if (!(muro || abierta) || !(b.p.kind === 'puerta' || b.p.kind === 'ventana') || b.p.veces > 1 || b.sueltas.some((y) => y.sentido === 'grueso' || y.sentido === 'muro')) continue
    if (muro && !(s.m.mm === undefined ? s.m.n >= 7 && s.m.n <= 45 : s.m.mm >= 70 && s.m.mm <= 450)) continue
    b.sueltas.push(...a.sueltas.map((y): Suelta => ({ ...y, sentido: 'muro' })))
    xs.splice(j--, 1)
  }
  // «tres puertas 80x210 70x210 90x210»: cada par es una pieza. Si trae otro nombre («…y jardinera 160 x 40») es otro mueble.
  for (const y of [...xs]) {
    const pares: Suelta[][] = []
    for (const z of y.sueltas) if (!z.sentido) { if (z.por && pares.length) pares[pares.length - 1].push(z); else pares.push([z]) }
    if (pares.length < 2 || !pares.every((q) => q.length > 1)) continue
    const deOtra = (q: Suelta[]) => y.dicha && q[0].palabras.length > 0
    const iguales = pares.filter((q) => !deOtra(q)).length
    if (iguales > 1) { if (y.p.veces > 1 && y.p.veces !== iguales) sueltos.push(`Dijiste ${y.p.veces} y vi medidas de ${iguales}. ¿Cuántas son?`); y.p.veces = 1 }
    y.sueltas = y.sueltas.filter((z) => z.sentido || pares[0].includes(z))
    xs.splice(xs.indexOf(y) + 1, 0, ...pares.slice(1).map((q): Abierta => {
      if (!deOtra(q)) return { ...y, p: { kind: y.p.kind, veces: 1, medidas: [], textos: {}, avisos: [] }, sueltas: q }
      const nombre = q[0].palabras.join(' ')
      return { ...y, abre: new Set(), cuarto: false, nombre: [nombre], p: { kind: 'general', veces: 1, medidas: [], textos: {}, avisos: [`¿«${mayus(nombre)}» es otro mueble? Lo puse aparte.`] }, sueltas: [{ ...q[0], palabras: [] }, ...q.slice(1)] }
    }))
  }
  // Sin decir qué es, un número suelto («calle 5 de mayo 120») no se toma como medida.
  for (const y of xs) if (!y.p.kind && !base) y.sueltas = y.sueltas.filter((z) => { const si = !!z.sentido || z.m.mm !== undefined || y.sueltas.some((o) => o.por); if (!si) sueltos.push(`No supe qué es «${z.m.dicho}». ¿Es una medida?`); return si })
  for (const y of xs) if (y.dicha && y.lugarEn === undefined && !y.sueltas.length && xs.some((o) => o.sueltas.length)) y.p.avisos.push('De esta no vi medidas. ¿Cuánto mide?')
  for (const [total, van] of cuentas) if (total !== van) sueltos.push(`Dijiste ${total} y vi medidas de ${van}. ¿Cuántas son?`)
  if (veces > 1) sueltos.push(`Dijiste ${veces} y no vi de qué. ¿Cuántas son?`)
  for (const y of xs) { acomodar(y, base); y.p.avisos.push(...(dudas.get(y) ?? []), ...revisa(y, base)) }
  // Un cuarto que solo se nombró («recámara») no es algo que medir.
  const out = xs.filter((y) => y.p.medidas.length || Object.keys(y.p.textos).length || (y.dicha && y.lugarEn === undefined && xs.some((o) => o.sueltas.length))).map((y) => y.p)
  if (out.length) out[out.length - 1].avisos.push(...limpio.avisos, ...sueltos, ...faltan.map((d) => `Dijiste «${d}» y no le vi su medida. ¿Cuánto es?`))
  for (const p of out) p.avisos = [...new Set(p.avisos)]
  return out
}
