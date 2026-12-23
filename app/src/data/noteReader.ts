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
    if (ts[j]?.t === 'y' && ts[j + 1] && ts[j + 1].t in UNIDADES) { n += UNIDADES[ts[j + 1].t]; j += 2 }
  } else if (d && d in UNIDADES) { n += UNIDADES[d]; j++; hay = true }
  return hay ? { n, fin: j, cifras: false, decimales: false } : undefined
}

type Medida = { i: number; fin: number; /** Con unidad dicha o armada («dos diez»): ya se sabe cuánto es. */ mm?: number; /** Sin unidad: se lee según el campo. */ n: number; pulgadas?: number; otra?: number; /** «de 80 a 85». */ hasta?: Medida; dicho: string }

/** Lo que va después de los metros: «3 metros 20», «dos metros con cinco», «3 metros y medio». */
function resto(ts: Tok[], j: number, campoAntes: boolean): { mm: number; fin: number } {
  let k = j
  const liga = ts[k]?.t === 'y' || ts[k]?.t === 'con'
  if (liga) k++
  if (MEDIO.has(ts[k]?.t ?? '')) return { mm: 500, fin: k + 1 }
  const cero = ts[k]?.t === 'cero' || ts[k]?.t === '0'
  const x = numero(ts, cero ? k + 1 : k)
  if (!x || x.decimales || x.n < 1 || x.n > 99 || (cero && x.n > 9)) return { mm: 0, fin: j }
  const u = ts[x.fin]?.t
  // «muro 3 metros 60 de fondo»: el 60 ya es de otro campo. «3 metros 20 x 2.40» sí es 3.20.
  if (esM(u) || esMm(u) || esPulg(u) || (campoAntes && u === 'de' && CAMPO[ts[x.fin + 1]?.t ?? ''])) return { mm: 0, fin: j }
  k = esCm(u) ? x.fin + 1 : x.fin
  // «dos metros cuarenta y tres y medio», «4 metros 5 centímetros y medio»: el medio es de centímetro.
  return yMedio(ts, k) ? { mm: x.n * 10 + 5, fin: k + 2 } : { mm: x.n * 10, fin: k }
}
const yMedio = (ts: Tok[], k: number) => ts[k]?.t === 'y' && MEDIO.has(ts[k + 1]?.t ?? '') && !esM(ts[k + 2]?.t)

function medida(ts: Tok[], i: number, texto: string, campoAntes: boolean): Medida | undefined {
  const t = ts[i]?.t, dame = (fin: number, x: Partial<Medida> & { n: number }): Medida => ({ i, fin, dicho: texto.slice(ts[i].a, ts[fin - 1].b), ...x })
  if (!t || ts[i - 1]?.t === '$') return undefined
  if (MEDIO.has(t) && ts[i + 1]?.t === 'metro') return dame(i + 2, { n: 0.5, mm: 500 })
  if (t === 'metro') { // «metro ochenta», «metro y medio», «ancho metro veinte»
    const r = resto(ts, i + 1, campoAntes)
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
  if (esM(u)) { const r = Number.isInteger(n) ? resto(ts, fin + 1, campoAntes) : { mm: 0, fin: fin + 1 }; return dame(r.fin, { n, mm: Math.round(n * 1000) + r.mm }) }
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
    if (b && !b.decimales && (cero ? b.n >= 1 && b.n <= 9 : b.n >= 10 && b.n <= 99) && !esCm(w) && !esMm(w) && !esPulg(w) && !CUENTA.test(w ?? '')) {
      const h = !esM(w) && yMedio(ts, b.fin)
      return dame(esM(w) ? b.fin + 1 : h ? b.fin + 2 : b.fin, { n: n + b.n / 100, mm: n * 1000 + b.n * 10 + (h ? 5 : 0), ...(!esM(w) && !cero && a.cifras && { otra: b.n * 10 }) })
    }
  }
  return dame(fin, { n })
}

/** Cosas que se cuentan, no se miden: «4 cajones», «3 repisas». */
const CUENTA = /^(cajon|cajones|cajonera|cajoneras|puertas|closets|ventanas|muebles|repisas?|hojas?|entrepanos?|contactos?|apagador(es)?|personas?|piezas?|pesos|divisiones|division|tubos?|torres?|lavabos?|ganchos?|bisagras?|jaladeras?|luces|focos?|dias?|semanas?|meses|anos?|horas?|hrs|am|pm|pagos?|abonos?|mensualidades|parcialidades|viajes?|visitas?|manos|escalones|alacenas?|gavetas?|jotas?|kilos?|kg|litros?|clientes?|albaniles|cotizaciones)$/

/** Un plural después de un número («2 burós», «3 vidrios»): se están contando. */
const esPlural = (t?: string): boolean => !!t && (CUENTA.test(t) || (/^[a-zñ]{4,}s$/.test(t) && !esUnidad(t) && !(t in UNIDADES) && !(t in CENTENAS) && !Object.hasOwn(CAMPO, t) && !/^(menos|antes|despues|tercios|octavos|libres|justos|entonces)$/.test(t)))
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
    if (w === 'son' && !Object.hasOwn(CAMPO, ts[i - 1]?.t ?? '') && out.some((_, j) => numero(out, j))) { const n = numero(ts, i + 1); if (n && !n.decimales && n.n <= 20 && (!ts[n.fin] || CORTA.has(ts[n.fin].t))) { i = corta(i, n.fin); continue } }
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
      if (!n.decimales && es(n.fin, /^en$/) && es(n.fin + 1, /^total$/)) { i = corta(i, n.fin + 2); continue }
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
/** Qué mueble nombra un texto corto («Clóset de recámara» → closet), o nada. */
export const queEs = (texto: string): string | undefined => llano(texto).split(/[^a-z]+/).map((w) => (Object.hasOwn(QUE, w) ? QUE[w] : '')).find(Boolean)
/** También son un lugar de la casa: «puerta baño», «clóset recámara». */
const LUGAR = new Set(['cocina', 'bano', 'cuarto', 'recamara', 'sala', 'vestidor'])
/** Estas llevan su nombre puesto: «escritorio» es un mueble que se llama Escritorio. */
const CON_NOMBRE = new Set(['escritorio', 'mesa', 'barra', 'repisa', 'cuarto', 'recamara', 'sala', 'librero'])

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
const leeSola = (m: Medida, f?: VisitField): Leida => (m.mm !== undefined ? { mm: m.mm, ...(m.otra && { otra: m.otra }) } : (leerCm(String(m.n), f?.rango ?? [50, 20000], f?.normal) ?? { mm: Math.round(m.n * 10) }))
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
type Abierta = { p: PiezaLeida; sueltas: Suelta[]; cuarto: boolean; abre: Set<string>; dicha: boolean; nombre: string[]; lugarEn?: number; /** «Puertas: baño 70x210, recámara 80x210». */ lista?: boolean }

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
    p.medidas.push({ ...(f && { k: f.k }), nombre: f?.label ?? nombre, mm: l.mm, dicho: m.dicho, ...(l.aviso && { aviso: l.aviso }), ...(l.otra && { otra: l.otra }) })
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
    const huecos = fila.length > 1 && fila.length < lugares.length && /^(bano|general|tv|closet)$/.test(kind) ? [lugares, ...ordenes(lugares)] : ordenes(lugares.slice(0, fila.length))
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

/**
 * Lee una frase. `base` es la pieza que está abierta («puerta»): lo que no diga qué es va ahí. Regresa solo las piezas de las que
 * se entendió algo; vacío si no hay ninguna medida.
 */
export function leerNota(texto: string, base = ''): PiezaLeida[] {
  // Los renglones cuentan como coma; los teléfonos y los folios largos no son medidas. Cada letra conserva su lugar.
  const medidas = (m: string) => /^\d{2,3}( \d{2,3}){2,}$/.test(m) || (/^\d{2,4} \d{2,4}$/.test(m) && m.length <= 8)
  const limpio = limpia(partir(texto.replace(/\r?\n/g, (m) => RENGLON.padStart(m.length)).replace(/\d(?:[\s-]?\d){6,}/g, (m) => (medidas(m) ? m : ' '.repeat(m.length)))), texto)
  const ts = limpio.ts.filter((t) => t.t !== ':')
  const xs: Abierta[] = []
  const nueva = (kind: string, veces = 1): Abierta => { const x: Abierta = { p: { kind, veces, medidas: [], textos: {}, avisos: [] }, sueltas: [], cuarto: false, abre: new Set(), dicha: !!kind, nombre: [] }; xs.push(x); return x }
  let x: Abierta | undefined, palabras: string[] = [], sentido: string | undefined, sentido2: string | undefined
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
    const si = { n: n.n, fin: n.fin }, sig = ts[n.fin]?.t, otro = numero(ts, n.fin)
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
  /** «240 arriba», «2.50 a la izquierda», «239 de en medio»: el lado va después de la medida y no es de la que sigue. */
  const lado = (fin: number, seguro = false): { z: string; fin: number } | undefined => {
    let j = fin
    while (j < fin + 3 && /^(de|del|a|en|la|el|lo)$/.test(ts[j]?.t ?? '')) j++
    const z = CAMPO[ts[j]?.t ?? '']
    if (!z || !LADOS.includes(z) || (z === 'medio' && esM(ts[j + 1]?.t))) return undefined
    const m = medida(ts, j + 1, texto, true)
    return m && !seguro && !lado(m.fin) && !trae(m.fin) ? undefined : { z, fin: j + 1 }
  }
  /** ¿La medida que acaba en `fin` dice después qué es («2.50 de alto»), sin que eso sea de la que sigue («fondo 60»)? */
  const trae = (fin: number): boolean => {
    const de = /^del?$/.test(ts[fin]?.t ?? ''), j = de && /^(la|el|lo)$/.test(ts[fin + 1]?.t ?? '') ? fin + 2 : de ? fin + 1 : fin
    if (!CAMPO[ts[j]?.t ?? '']) return false
    const m = de ? undefined : medida(ts, j + 1, texto, true)
    return !m || !!lado(m.fin) || trae(m.fin)
  }
  /** «2.40 arriba 2.38 abajo 2.50»: empezó por la medida y la última, que ya no dice lado, es el alto. */
  const ladosTras = (m: Medida): boolean => {
    const mm = (y: Medida) => leeSola(y, visitTemplate('closet').fields.find((f) => f.k === 'anchoMed')).mm
    let y = m, n = 0
    for (;;) {
      const l = lado(y.fin, true), sig = l && medida(ts, l.fin, texto, true)
      if (!l || /^(izq|der)/.test(l.z) || !sig) return !l && n > 1 && !trae(y.fin) && mm(y) >= 1800 && mm(y) <= 4000 && Math.abs(mm(y) - mm(m)) > mm(m) * 0.04
      y = sig; n++
    }
  }
  /**
   * «1.50 ancho 1.20 alto 90 del piso»: ¿en este tramo cada campo va después de su número? Con tantos campos como números, sí; con
   * uno menos se prueban las dos lecturas y gana la que cae dentro de lo normal. `undefined`: no se sabe.
   */
  const camposTras = (m: Medida, kind: string): boolean => {
    const k = kind || 'general', mapa = CAMPOS[k], de = (z: string) => !kind || !!mapa[z]
    const ms = [m], entre: string[][] = [[]]
    for (let j = m.fin; j < ts.length && !CORTA.has(ts[j].t); j++) {
      const w = ts[j].t, y = medida(ts, j, texto, true), z = CAMPO[w]
      if (y) { ms.push(y); entre.push([]); j = y.fin - 1; continue }
      if (!z || !de(z)) { if (Object.hasOwn(QUE, w)) break; continue }
      const u = entre[entre.length - 1], previo = u[u.length - 1]
      // «ancho del muro», «ancho arriba»: es un solo campo.
      if (previo && z === 'muro' && /^(del|de|la)$/.test(ts[j - 1].t)) u[u.length - 1] = previo === 'grueso' ? previo : previo === 'alto' ? 'altoMuro' : 'anchoMuro'
      else if (previo && LADOS.includes(z) && CAMPO[ts[j - 1].t] === previo) u[u.length - 1] = z
      else if (!(z === 'alto' && w === 'techo' && previo === 'delpiso')) u.push(z)
      else u[u.length - 1] = 'alto'
    }
    const total = entre.reduce((a, u) => a + u.length, 0)
    if (entre[0].length !== 1 || ms.length < 2 || total < ms.length - 1) return false
    if (entre.every((u) => u.length === 1)) return true
    const campos = visitTemplate(k).fields, campo = (c: string) => campos.find((f) => f.k === c)
    const puntos = (dice: (string | undefined)[]) => {
      const usados = new Set<string>(), va = (y: Medida, ks: string[]) => { const f = ks.filter((c) => !usados.has(c)).map(campo).sort((a, b) => cabe(y, b!) - cabe(y, a!))[0]; if (f) usados.add(f.k); return f ? Math.min(1, cabe(y, f)) : 0 }
      const con = ms.reduce((a, y, i) => a + (dice[i] ? va(y, mapa[dice[i]!] ?? []) : 0), 0)
      return ms.reduce((a, y, i) => a + (dice[i] ? 0 : va(y, EN_ORDEN[k].filter((c) => !usados.has(c)).slice(0, 1))), con)
    }
    const tras = puntos(entre.map((u) => u[0])), antes = puntos([undefined, ...entre.slice(0, -1).map((u) => u[u.length - 1])])
    // Un número solo antes de «ancho» casi siempre es ese ancho: «1.50 ancho 1.20 alto 90».
    return tras > antes || (tras === antes && /^(ancho|largo)$/.test(entre[0][0]))
  }
  /** Hasta dónde llega el tramo en que cada campo va después de su número. */
  let trasHasta = -1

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
  let parte: { w: string; en: number; cuenta: boolean } | undefined
  for (let i = 0; i < ts.length;) {
    const w = ts[i].t
    if (CORTA.has(w)) {
      parte = undefined
      if (recien() && palabras.length) x!.nombre.push(...palabras)
      palabras = []; sentido = sentido2 = undefined; i++; continue
    }
    // Cuántas iguales: «dos puertas de…», «3 ventanas».
    const c = numero(ts, i)
    if (c && ts[c.fin] && CUENTA.test(ts[c.fin].t) && !c.decimales) {
      // «clóset con 2 puertas 1.80 por 2.40»: las puertas son del mueble y las medidas también.
      if (deEste(i, ts[c.fin].t)) { if (/^de$/.test(ts[c.fin + 1]?.t ?? '')) parte = { w: ts[c.fin].t, en: c.fin, cuenta: true }; i = trasPuertas(c.fin + 1); continue }
      if (ts[c.fin].t in QUE && c.n >= 1 && c.n <= 20 && !(x && x.dicha && !recien() && !sigueDos(c.fin + 1))) { veces = c.n; i = c.fin; continue }
      if (x?.dicha && PARTE.test(ts[c.fin].t)) parte = { w: ts[c.fin].t, en: c.fin, cuenta: true }
      i = c.fin + 1; continue // «4 cajones»: se queda en la frase, no es medida
    }
    // «2 burós de 45 x 50 x 40», «dos escritorios»: otros plurales. El número es cuántos, nunca una medida.
    if (c && c.n >= 2 && c.n <= 20 && !c.decimales && !sentido && !sentido2 && esPlural(ts[c.fin]?.t)) {
      const v = ts[c.fin], dicho = texto.slice(v.a, v.b).toLowerCase(), uno = singular(v.t), q = Object.hasOwn(QUE, uno) ? QUE[uno] : undefined
      const j = /^de$/.test(ts[c.fin + 1]?.t ?? '') ? c.fin + 2 : c.fin + 1, mide = !!medida(ts, j, texto, false)
      if (/^(iguales|junt[oa]s|parejas)$/.test(v.t)) { if (x) x.p.veces = c.n }
      else if (mide && x?.dicha && !q && (ts[i - 1]?.t === 'con' || (!recien() && !sigueDos(j)))) parte = { w: dicho, en: c.fin, cuenta: true }
      else if (mide) { x = nueva(q ?? 'general', c.n); x.cuarto = q === 'muro' && LUGAR.has(uno); if (!q || CON_NOMBRE.has(uno)) x.nombre.push(singular(dicho)); parte = undefined }
      palabras = []; i = c.fin + 1; continue
    }
    // «puertas: baño 70x210, recámara 80x210»: el lugar nombra otra puerta. Solo si sus medidas son de una puerta.
    if (x?.dicha && x.sueltas.length && (x.lista || (x.p.kind === 'puerta' && x.nombre.length)) && /^[a-zñ]{3,}$/.test(w) && (LUGAR.has(w) || !(w in QUE)) && !CAMPO[w] && !PARTE.test(w) && !RELLENO.has(w) && (CORTA.has(ts[/^(el|la)$/.test(ts[i - 1]?.t ?? '') ? i - 2 : i - 1]?.t ?? '') || (x.lista && x.sueltas[x.sueltas.length - 1].m.fin === i)) && dosDe(i + 1, x.p.kind)) {
      const { lista, nombre, p } = x
      if (nombre.length) p.veces = 1
      x = nueva(p.kind); x.lista = lista; parte = undefined
    }
    const kindAqui = x?.p.kind || base
    // «mueble de baño con espejo de 60», «cocina 3.40 alacenas de 70»: lo que sigue es de esa parte.
    if (x?.dicha && (x.sueltas.length || (w === 'isla' && kindAqui === 'cocina')) && PARTE.test(w) && !(w in QUE && sigueDos(i + 1))) { parte = { w: texto.slice(ts[i].a, ts[i].b).toLowerCase(), en: i, cuenta: false }; palabras = []; sentido = sentido2 = undefined; i++; continue }
    // «ancho 80 alto 210 muro 15» sin decir de qué: el muro es otro dato de lo mismo.
    if (deEste(i, w)) { if (/^de$/.test(ts[i + 1]?.t ?? '')) parte = { w, en: i, cuenta: true }; i = trasPuertas(i + 1); continue }
    // «clóset junto a la puerta»: dice dónde va. «Tele de 65, mueble 2.20»: es el mueble de esa tele.
    if (recien() && w in QUE && !LUGAR.has(w) && QUE[w] !== x!.p.kind && (ts[i - 1]?.t === 'al' || (/^(la|el)$/.test(ts[i - 1]?.t ?? '') && ts[i - 2]?.t === 'a'))) { palabras = []; i++; continue }
    if (w === 'mueble' && x?.p.kind === 'tv' && x.sueltas.length && x.sueltas.every((y) => y.sentido === 'tele' || (y.m.pulgadas ?? 0) >= 19)) { i++; continue }
    // «clóset en muro de 2.80 por 2.50»: el muro es donde va, no otra pieza.
    const enMuro = recien() && CAMPO[w] === 'muro' && /^(closet|cocina|tv)$/.test(x!.p.kind) && [1, 2].some((d) => ts[i - d]?.t === 'en')
    const suelto = !kindAqui && !!x && !x.dicha && CAMPO[w] === 'muro' && !sigueDos(i + 1)
    const esCampo = suelto || enMuro || (kindAqui && CAMPOS[kindAqui]?.[CAMPO[w] ?? ''] && !sigueDos(i + 1) && !(kindAqui !== 'cocina' && w in QUE && titulo(i))) || (CAMPO[w] && !(w in QUE))
    if (w in QUE && !(esCampo && (x || base) && !(kindAqui === 'muro' && QUE[w] === 'muro' && x))) {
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
      else if (recien() && (x!.p.kind === 'general' || x!.p.kind === q)) { x!.p.kind = q; if (CON_NOMBRE.has(w)) x!.nombre.push(w) } // «mueble de baño», «mueble para tele»
      else {
        x = nueva(q, veces); veces = 1
        x.cuarto = LUGAR.has(w) && q === 'muro'
        x.lista = w === 'puertas' || w === 'ventanas'
        if (CON_NOMBRE.has(w)) x.nombre.push(w === 'recamara' ? 'recámara' : w)
        // «puerta 1: 80…», «puerta 2 70 por 2.10»: el número es de la pieza si se repite la palabra o hay corte después.
        const n = titulo(i)
        if (n) { x.p.numero = n.n; i = n.fin; palabras = []; sentido = sentido2 = parte = undefined; if (ts[i] && /^[-)]$/.test(ts[i].t)) i++; continue }
      }
      if (LUGAR.has(w) && xs[xs.length - 1] === x && x!.nombre.length <= 1 && (QUE[w] === x!.p.kind)) x!.lugarEn = i
      palabras = []; sentido = sentido2 = parte = undefined
      // «tele de 65» son pulgadas; «mueble de tele 1.80» no.
      if (x!.p.kind === 'tv' && /^(tele|tv|television)$/.test(w)) {
        const j = /^de$/.test(ts[i + 1]?.t ?? '') ? i + 2 : i + 1, n = numero(ts, j), sig = n && ts[n.fin]?.t
        if (n && TELE.has(n.n) && !esUnidad(sig) && !POR.has(sig ?? '') && !trae(n.fin)) sentido = 'tele'
      }
      i++; continue
    }
    const m = medida(ts, i, texto, !!sentido)
    if (m) {
      x ??= nueva('')
      if (recien() && palabras.length) { x.nombre.push(...palabras); palabras = [] }
      // «80 de ancho», «2.10 alto»: el campo va después si lo dice con «de», o si así viene toda la frase.
      let fin = m.fin, s = sentido2 ? sentido2 : sentido, tras: Suelta['tras'], suParte: string | undefined
      const k = x.p.kind || base
      // «de 80 a 85 por 2.10»: no se sabe cuál; se pone la primera y se dice.
      if (/^(de|entre)$/.test(ts[i - 1]?.t ?? '') && /^(a|y)$/.test(ts[fin]?.t ?? '') && (ts[i - 1].t === 'entre') === (ts[fin].t === 'y')) {
        const h = medida(ts, fin + 1, texto, true)
        if (h && h.n > m.n && h.n < m.n * 1.5 && (!ts[h.fin] || CORTA.has(ts[h.fin].t) || POR.has(ts[h.fin].t) || /^de$/.test(ts[h.fin].t))) { m.hasta = h; fin = h.fin }
      }
      if (s && !sentido2 && ts[fin]?.t === 'de') { // «muro 3 metros de ancho y 15 de grueso»: es el ancho del muro
        const z = CAMPO[ts[fin + 1]?.t ?? ''], sig = medida(ts, fin + 2, texto, true)
        if (s === 'muro' && z && ['ancho', 'largo', 'alto', 'grueso'].includes(z) && (!sig || (ts[sig.fin]?.t === 'de' && CAMPO[ts[sig.fin + 1]?.t ?? '']))) { s = k !== 'puerta' || z === 'grueso' ? z : z === 'alto' ? 'altoMuro' : 'anchoMuro'; fin += 2 }
      }
      if (!sentido2 && k === 'closet') { // «ancho 240 arriba y 238 abajo»
        const l = lado(fin, !s && (x.sueltas.length ? x.sueltas[x.sueltas.length - 1].tras === 'lado' : ladosTras(m)))
        if (l && !(s && s !== 'muro' && (s === 'alto') !== /^(izq|der)/.test(l.z))) { if (!s) tras = 'lado'; s = l.z; fin = l.fin }
      }
      // «cocina, ventana de 1.20 de ancho a 1.10 del piso»: el ancho es de la ventana; lo del piso, donde empieza.
      if (k === 'cocina' && s === 'ventana' && ts[fin]?.t === 'de' && /^(ancho|largo|alto)$/.test(CAMPO[ts[fin + 1]?.t ?? ''] ?? '')) { suParte = 'ventana'; s = CAMPO[ts[fin + 1].t]; fin += 2 }
      // «ventana de 1.20 a 1.10 del piso»
      else if (k === 'cocina' && s === 'ventana' && ts[fin]?.t === 'a') { const h = medida(ts, fin + 1, texto, true); if (h && /^del?$/.test(ts[h.fin]?.t ?? '') && CAMPO[ts[h.fin + 1]?.t ?? ''] === 'delpiso') { suParte = 'ventana'; s = 'ancho' } }
      if (!s) {
        const conDe = ts[fin]?.t === 'de' || ts[fin]?.t === 'del'
        const j = conDe ? fin + 1 + (ts[fin + 1]?.t === 'lo' || ts[fin + 1]?.t === 'el' || ts[fin + 1]?.t === 'la' ? 1 : 0) : fin
        const z = CAMPO[ts[j]?.t ?? '']
        // «80 por 2.10 ancho del muro 3.20»: ese «ancho» es del que sigue, no del 2.10.
        let libre = !!z
        for (let h = j + 1; libre && h < ts.length && !CORTA.has(ts[h].t) && !(ts[h].t in QUE && !CAMPO[ts[h].t]); h++) if (medida(ts, h, texto, true)) libre = false
        // Si la anterior del mismo tramo no lo dijo así («2 metros por 60 retorno 1.20»), esta tampoco.
        const previo = x.sueltas[x.sueltas.length - 1], sola = !previo || !!previo.tras || ts.slice(previo.m.fin, i).some((t) => CORTA.has(t.t))
        if (i >= trasHasta && sola && camposTras(m, k)) { trasHasta = i; while (trasHasta < ts.length && !CORTA.has(ts[trasHasta].t)) trasHasta++ }
        if (ts[i - 1]?.t === 'a' && conDe && z === 'delpiso' && ts[j + 1]?.t !== 'a') libre = true // «a 1.10 del piso»
        const otraPieza = ts[j] && ts[j].t in QUE && sigueDos(j + 1)
        // «2.40 de piso a techo»
        if (conDe && ts[j]?.t === 'piso' && ts[j + 1]?.t === 'a' && ts[j + 2]?.t === 'techo') { s = 'alto'; fin = j + 3; tras = 'campo' }
        else if (z && !otraPieza && (ts[fin]?.t === 'de' || libre || i < trasHasta || todoDespues(ts, m, texto))) {
          s = z; fin = j + 1; tras = 'campo'
          const mas = CAMPO[ts[fin]?.t ?? '']
          if (s === 'grueso' && ts[fin]?.t === 'de') fin += 1
          if (mas && ['arriba', 'abajo', 'izquierda', 'derecha'].includes(mas) && (x.p.kind || base) === 'closet') { s = mas; fin++ }
        }
      }
      // «alacenas de 70 de alto»: con «de», o si no cabe en ese campo del mueble, es de la parte.
      const f = s ? visitTemplate(k).fields.find((y) => y.k === CAMPOS[k]?.[s!]?.[0]) : undefined
      const previa = x.sueltas[x.sueltas.length - 1]
      const suya = suParte ?? (POR.has(ts[m.i - 1]?.t ?? '') && previa?.parte && !s ? previa.parte : parte && (/^(de|a|miden|mide|son)$/.test(ts[parte.en + 1]?.t ?? '') && !sentido ? m.i <= parte.en + 2 || ultima === m.i - 1 : m.i === parte.en + 1 && !parte.cuenta || (!!f && f.unit === 'cm' && cabe(m, f) === 0)) ? parte.w : undefined)
      if (!suya) parte = undefined
      const pegada = ultima === m.i || (ultima > 0 && ultima === m.i - 1 && (ts[ultima].t === 'y' || POR.has(ts[ultima].t) || ts[ultima].t === ','))
      x.sueltas.push({ m, palabras: palabras.filter((y) => !(y in UNIDADES)), ...(s && { sentido: s }), ...(suya && { parte: suya }), ...(tras && { tras }), ...(pegada && { pegada }), ...(POR.has(ts[m.i - 1]?.t ?? '') && { por: true }) })
      palabras = []; sentido = sentido2 = undefined; ultima = fin; i = fin; continue
    }
    if (ABRE.has(w) && x?.p.kind !== 'closet' && base !== 'closet') { (x ??= nueva('')).abre.add(w); i++; continue }
    // «una puerta de 80 y otra de 70»: otra igual.
    if ((w === 'otra' || w === 'otro') && x?.dicha && x.sueltas.length && [1, 2].some((d) => medida(ts, i + d, texto, false))) { x = nueva(x.p.kind); palabras = []; sentido = sentido2 = undefined; i++; continue }
    const z = CAMPO[w]
    if (z) {
      if (z === 'delpiso' && ts[i + 1]?.t === 'a' && ts[i + 2]?.t === 'techo') { sentido = 'alto'; i += 3; continue }
      if (z === 'muro' && kindAqui === 'cocina') { const n = titulo(i, true); if (n) { sentido = `muro${n.n}`; i = n.fin; while (CORTA.has(ts[i]?.t ?? '')) i++; continue } }
      // «ancho arriba 240»: manda el lado. «grueso del muro 15»: manda el grueso. «alto del muro»: manda el alto.
      if (['arriba', 'medio', 'abajo', 'izquierda', 'derecha'].includes(z) && kindAqui === 'closet') sentido2 = z
      else if (!sentido) sentido = z
      // «ancho del muro», «muro alto…» en una puerta: es del muro y no de la puerta.
      else if (kindAqui === 'puerta' && (z === 'muro' || sentido === 'muro') && ['ancho', 'largo', 'alto'].includes(z === 'muro' ? sentido : z)) sentido = (z === 'muro' ? sentido : z) === 'alto' ? 'altoMuro' : 'anchoMuro'
      else if (z !== 'muro' && z !== 'delpiso' && z !== 'hueco' && !['arriba', 'medio', 'abajo', 'izquierda', 'derecha'].includes(z)) sentido = z
      i++; continue
    }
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
  // «tres puertas 80x210 70x210 90x210»: cada par es una pieza.
  for (const y of [...xs]) {
    const pares: Suelta[][] = []
    for (const z of y.sueltas) if (!z.sentido) { if (z.por && pares.length) pares[pares.length - 1].push(z); else pares.push([z]) }
    if (pares.length < 2 || !pares.every((q) => q.length > 1)) continue
    y.p.veces = 1
    y.sueltas = y.sueltas.filter((z) => z.sentido || pares[0].includes(z))
    xs.splice(xs.indexOf(y) + 1, 0, ...pares.slice(1).map((q): Abierta => ({ ...y, p: { kind: y.p.kind, veces: 1, medidas: [], textos: {}, avisos: [] }, sueltas: q })))
  }
  // Sin decir qué es, un número suelto («calle 5 de mayo 120») no se toma como medida.
  for (const y of xs) if (!y.p.kind && !base) y.sueltas = y.sueltas.filter((z) => z.sentido || z.m.mm !== undefined || y.sueltas.some((o) => o.por))
  for (const y of xs) acomodar(y, base)
  // Un cuarto que solo se nombró («recámara») no es algo que medir.
  const out = xs.filter((y) => y.p.medidas.length || Object.keys(y.p.textos).length || (y.dicha && y.lugarEn === undefined && xs.some((o) => o.sueltas.length))).map((y) => y.p)
  if (limpio.avisos.length && out.length) out[out.length - 1].avisos.push(...limpio.avisos)
  return out
}

/** ¿Toda la frase dice el campo después del número («80 ancho 210 alto»)? Se ve en la última medida del tramo. */
function todoDespues(ts: Tok[], m: Medida, texto: string): boolean {
  let j = m.i, ult: Medida | undefined
  while (j < ts.length && !CORTA.has(ts[j].t)) { const y = medida(ts, j, texto, true); if (y) { ult = y; j = y.fin } else j++ }
  return !!ult && !!CAMPO[ts[ult.fin]?.t ?? '']
}
