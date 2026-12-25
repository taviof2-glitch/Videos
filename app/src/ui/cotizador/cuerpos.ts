// Un mueble más grande que la hoja, partido en dos cuerpos. Regla única: mientras los dos estén en la cotización suman lo mismo
// que el mueble entero; si falta uno, el que queda se cobra como mueble normal y se avisa.
import { calcBase, defaultValues, templateOf, type BaseOpts, type BaseState } from '../../data/bases'
import { sellar } from '../../data/carpentry'
import { formDeBase } from '../../data/ficha'
import { calcQuote, clavePartido, conId, lineOf, partidoDe, precioEntero, quoterSettings, type Partido, type QLine, type QuoterForm } from '../../data/quoter'
import { stableKey } from '../../data/stableKey'
import type { Business } from '../../data/types'
import { calcular, conExtras, conPrecioDe, enProporcion, propioDe, sinPartido, type Conf, type Cuentas, type Estado } from '../quoterDraft'
import { alDia, medidasDe, noCabe, type NoCabe } from './catalogo'

/** Lo que se reparte al partir un mueble a lo ancho. */
const SE_REPARTEN = ['puertas', 'cajones', 'columnas', 'torres', 'divisiones', 'secciones', 'tubos', 'modulos']
/** Lo menos que mide el cuerpo de arriba. */
const ARRIBA = 400
/** Lo más ancho de una caja de arriba: uno más ancho lleva varias iguales. */
const CAJA = 2400
/** No son una caja: puertas sueltas, cabeceras y paneles. Más altos que la hoja no se arreglan con otra caja encima. */
const SIN_CAJA = ['puerta_mueble', 'puertas_closet', 'cabecera', 'panel_tv']
/** Llevan puertas hasta arriba sin que sus medidas lo digan (no traen el campo): la caja de encima también lleva. */
const CON_PUERTAS = ['closet_corredizo', 'locker', 'cocinero', 'columna_horno', 'esquinero_L', 'esquinero_alto', 'zapatera_abatible']
/** Lo que los dos cuerpos llevan igual: si cambia en uno, cambia en el otro. */
const IGUAL = ['esp', 'veta', 'tablero', 'suave', 'frente', 'gola', 'pushOpen', 'jaladera', 'corredera'] as const satisfies (keyof BaseOpts)[]
const de = <T extends object>(o: T, ks: readonly (keyof T)[]): Partial<T> => Object.fromEntries(ks.map((k) => [k, o[k]])) as Partial<T>
const r2 = (n: number) => Math.round(n * 100) / 100

/** Con qué va a juego el cuerpo de arriba (mm). */
type Juego = { ancho: number; fondo: number; puertas: boolean; n: number; opts?: Partial<BaseOpts> }
function juegoDe(form: QuoterForm): Juego | undefined {
  const m = medidasDe(form), st = form.base
  if (!m) return undefined
  const [ancho, , fondo] = st ? templateOf(st.key).dims(m.v) : [m.v.largo, m.v.alto, m.v.fondo]
  return { ancho, fondo, puertas: !!(st ? m.v.puertas || m.v.corrediza || CON_PUERTAS.includes(st.key) : form.med?.puertas), n: Math.max(1, Math.round((st ? st.opts.iguales : form.q) || 1)), ...(st && { opts: de(st.opts, IGUAL) }) }
}
const cajasDe = (j: Juego) => Math.max(1, Math.ceil(j.ancho / CAJA))
/** Las medidas del cuerpo de arriba tal como lo pone la app. */
function cajaNormal(j: Juego, alto: number, cajas = cajasDe(j)): Record<string, number> {
  const w = Math.round(j.ancho / cajas)
  return { ...defaultValues(templateOf('caja_libre')), ancho: w, alto, fondo: j.fondo, repisas: 0, cajones: 0, puertas: j.puertas ? Math.min(6, Math.max(2, Math.ceil(w / 600))) : 0, divisiones: Math.max(0, Math.ceil(w / 1000) - 1) }
}

export type EnDos = { abajo: QuoterForm; arriba?: QuoterForm; dice: string; partido: Pick<Partido, 'clave' | 'veces' | 'suma' | 'van'> }
/**
 * El mismo mueble en dos cuerpos que sí caben en la hoja. De alto: el de abajo y otro encima. De ancho: iguales de la mitad.
 * `arriba`: el cuerpo que va encima, como producto aparte. Nada si ni en dos cabe, o si ya es uno de dos.
 */
export function enDosCuerpos(form: QuoterForm, x: NoCabe, business: Business): EnDos | undefined {
  const m = medidasDe(form), st = form.base, cm = (n: number) => Math.round(n) / 10, clave = clavePartido(form)
  if (!m || form.partido) return undefined
  const { v } = m
  if (x.k === 'ancho' || x.k === 'largo') {
    const van = (st ? v : { ...form.med! }) as Record<string, number>, medio = Math.ceil(v[x.k] / 2), llevan = SE_REPARTEN.filter((k) => van[k] > 0)
    const mitad = (puertas?: number): QuoterForm => {
      const partes = { ...Object.fromEntries(llevan.map((k) => [k, Math.ceil(van[k] / 2)])), ...(puertas && { puertas }) }
      return st ? { ...form, base: { ...st, values: { ...v, ...partes, [x.k]: medio }, opts: { ...st.opts, iguales: (st.opts.iguales || 1) * 2 } } } : { ...form, q: form.q * 2, med: { ...form.med!, ...partes, largo: medio / 10 } }
    }
    // Con las puertas repartidas cada una puede quedar más ancha que la hoja: entonces cada mitad lleva más.
    const cada = Math.ceil((van.puertas || 0) / 2), valen = st && templateOf(st.key).fields.find((y) => y.k === 'puertas')?.choices, abajo = [undefined, ...(cada ? [1, 2, 3].map((n) => cada + n).filter((n) => !valen || valen.some(([y]) => y === n)) : [])].map(mitad).find((g) => !noCabe(g, business))
    if (!abajo) return undefined
    const queda = (st ? abajo.base!.values : { ...abajo.med! }) as Record<string, number>, mas = queda.puertas > cada
    return {
      abajo: alDia(form, abajo, business), dice: `Quedó en dos muebles iguales de ${cm(medio)} cm que van juntos${mas ? `, con ${queda.puertas} puertas cada uno` : ''}.`,
      partido: { clave, veces: 2, suma: Object.fromEntries([...llevan, x.k].map((k) => [k, van[k] - queda[k] * 2])), ...(llevan.length && { van: Object.fromEntries(llevan.map((k) => [k, van[k]])) }) },
    }
  }
  const j = juegoDe(form)
  if (x.k !== 'alto' || !j || !(j.ancho > 0 && j.fondo > 0) || (st && SIN_CAJA.includes(st.key))) return undefined
  const alto = Math.max(ARRIBA, v.alto - x.hasta), abajo = m.con({ alto: v.alto - alto })
  const arriba = formDeBase({ key: 'caja_libre', values: cajaNormal(j, alto), opts: { esp: quoterSettings(business).cfg.esp, veta: false, suave: form.suave, ...j.opts, cubierta: false, iguales: cajasDe(j) * j.n, fondo: templateOf('caja_libre').fondo, estilo: 'A' } }, business, 0)
  if (noCabe(abajo, business) || noCabe(arriba, business)) return undefined
  return { abajo: alDia(form, abajo, business), arriba, partido: { clave, veces: 1, suma: { alto: st ? alto : alto / 10 } }, dice: `Quedó en dos cuerpos: uno de ${cm(v.alto - alto)} cm y otro de ${cm(alto)} cm que va encima.` }
}

/** Los dos cuerpos listos para cobrarse: el que se queda en pantalla y, de alto, el producto que va encima. Nada si no se pudieron poner de acuerdo. */
export function precioEnDos(x: EnDos, nombre: string, business: Business): { form: QuoterForm; linea?: QLine } | undefined {
  const { cfg, types, mats, over } = quoterSettings(business)
  if (!x.arriba) return { form: { ...x.abajo, partido: { ...x.partido, menosCents: 0 } } }
  const suelto = (f: QuoterForm) => calcQuote(cfg, types, { ...f, km: 0 }, mats, over).priceCents, par = crypto.randomUUID(), caja = sellar(x.arriba, 4), a = suelto(x.abajo), b = suelto(caja)
  const g = deAcuerdo({ ...x.abajo, partido: { ...x.partido, menosCents: 0, par, cuerpo: 'abajo', parte: b / Math.max(1, a + b) } }, { ...caja, partido: { clave: clavePartido(caja), veces: 1, suma: {}, menosCents: 0, par, cuerpo: 'arriba', nombre: `${nombre}: cuerpo de arriba` } }, 'abajo', { mat: 0, hrs: 0 }, business)
  return g && { form: g.abajo, linea: conId(lineOf(cfg, types, g.arriba, mats, over)) }
}

type Acuerdo = { j: Juego; cajas: number; arriba: unknown; /** Lo que la persona le puso al de arriba: ya no se mueve solo. Falta en los de antes. */ suyos?: string[] }
/**
 * Pone de acuerdo a los dos cuerpos cuando a uno le cambiaron algo: medidas, tablero, estilo y cantidad van iguales, y entre los
 * dos suman lo del mueble entero. `manda`: el que se acaba de mover. Nada si siguen igual.
 */
function deAcuerdo(abajo0: QuoterForm, arriba0: QuoterForm, manda: 'abajo' | 'arriba' | undefined, extra: { mat: number; hrs: number }, business: Business): { abajo: QuoterForm; arriba: QuoterForm } | undefined {
  const { cfg, types, mats, over } = quoterSettings(business), p = abajo0.partido!, u = arriba0.partido!, j0 = juegoDe(abajo0), st0 = arriba0.base
  if (!j0 || !st0 || ![j0.ancho, j0.fondo, st0.values.ancho, st0.values.alto, st0.values.fondo].every((n) => n > 0)) return undefined
  const foto = (f: QuoterForm) => ({ values: f.base!.values, opts: de(f.base!.opts, [...IGUAL, 'iguales']), km: f.km, extra: { mat: r2(extra.mat), hrs: r2(extra.hrs) } })
  const antes = p.con ? (JSON.parse(p.con) as Acuerdo) : undefined
  if (antes && stableKey(antes) === stableKey({ j: j0, cajas: antes.cajas, arriba: foto(arriba0), ...(antes.suyos && { suyos: antes.suyos }) })) return undefined
  let abajo = abajo0, arriba = arriba0, cajas = antes?.cajas ?? cajasDe(j0)
  // Se apunta lo que cambió la persona; adivinarlo por el número falla mientras escribe el ancho dígito por dígito.
  const tenia = (antes?.arriba as { values: Record<string, number> } | undefined)?.values, era = antes && cajaNormal(antes.j, st0.values.alto, antes.cajas)
  const suyos = !antes ? [] : ['puertas', 'divisiones'].filter((k) => antes.suyos?.includes(k) || (tenia && (st0.values[k] ?? 0) !== (tenia[k] ?? 0)) || (!antes.suyos && st0.values[k] !== era![k]))
  /** El de arriba a juego con el de abajo. Las puertas y divisiones que ya le cambiaron se quedan; las que puso la app van con su ancho. */
  const aJuego = (j: Juego) => {
    const { alto } = st0.values, normal = cajaNormal(j, alto, cajas), suyo = (k: string) => (suyos.includes(k) ? st0.values[k] : normal[k])
    const base: BaseState = { ...st0, values: { ...st0.values, ancho: normal.ancho, fondo: j.fondo, puertas: suyo('puertas'), divisiones: suyo('divisiones') }, opts: { ...st0.opts, ...j.opts, iguales: cajas * j.n } }, g = formDeBase(base, business)
    arriba = { ...arriba, base, suave: base.opts.suave, xmat: g.xmat + extra.mat, xhrs: g.xhrs + extra.hrs }
  }
  if ((manda ?? (antes && stableKey(antes.j) === stableKey(j0) ? 'arriba' : 'abajo')) === 'arriba') {
    // Se movió el de arriba: el de abajo va igual de ancho y de fondo, con el mismo tablero y los mismos iguales.
    const { ancho, fondo } = st0.values, masAncho = Math.round(j0.ancho / cajas) === ancho ? 0 : ancho * cajas - j0.ancho, masFondo = fondo - j0.fondo, n = Math.max(1, Math.round((st0.opts.iguales || 1) / cajas)), st = abajo.base
    const v = medidasDe(abajo)!.v, k = 'ancho' in v ? 'ancho' : 'largo', movido = medidasDe(abajo)!.con({ ...(masAncho && { [k]: v[k] + masAncho }), ...(masFondo && 'fondo' in v && { fondo: v.fondo + masFondo }) })
    const iguales = !j0.opts || stableKey(j0.opts) === stableKey(de(st0.opts, IGUAL)), opts = iguales ? {} : de(st0.opts, IGUAL)
    if (masAncho || masFondo || n !== j0.n || !iguales) abajo = alDia(abajo, st ? { ...movido, suave: opts.suave ?? abajo.suave, base: { ...movido.base!, opts: { ...st.opts, ...opts, iguales: n } } } : { ...movido, q: n }, business)
    // Cambió de ancho: las puertas y divisiones que puso la app también cambian, igual que al moverlo desde el de abajo.
    if (masAncho) aJuego({ ...juegoDe(abajo)!, ancho: ancho * cajas })
  } else {
    // Se movió el de abajo: el de arriba lo sigue.
    cajas = cajasDe(j0)
    aJuego(j0)
  }
  const j = juegoDe(abajo)!, st = arriba.base!, { alto } = st.values
  // Lo que el de arriba lleva de más o de menos que el normal (cajones, repisas, extras) también es del mueble entero.
  const liso = j.opts ? st.opts : { ...st.opts, frente: undefined, gola: undefined, pushOpen: undefined, corredera: undefined, tablero: undefined }
  const a = calcBase(st, cfg), b = calcBase({ ...st, values: cajaNormal(j, alto, cajas), opts: liso }, cfg)
  const partido: Partido = { ...p, suma: { alto: abajo.base ? alto : alto / 10 }, mas: { mat: a.material - b.material + extra.mat, hrs: a.hours - b.hours + extra.hrs } }
  const entero = (km: number, mas = partido.mas) => precioEntero(cfg, types, { ...abajo, km, partido: { ...partido, mas } }, mats, over) ?? 0, pelon = entero(0, { mat: 0, hrs: 0 }), todo = entero(0)
  // Su parte del mueble pelón, más lo que se le puso a él. El flete lo cobra el que lo lleva.
  const menosCents = Math.max(5000, Math.min(todo - 5000, Math.round((pelon * (p.parte ?? 0)) / 5000) * 5000 + todo - pelon)), con = stableKey({ j, cajas, arriba: foto(arriba), suyos } satisfies Acuerdo)
  return {
    abajo: { ...abajo, partido: { ...partido, menosCents, con } },
    arriba: { ...arriba, partido: { ...u, extra, cents: menosCents + (arriba.km > 0 ? entero(arriba.km) - todo : 0) } },
  }
}

/** Revisa los muebles partidos de la cotización. `form`: el de pantalla, si se cobra. `partido` null = el de pantalla se quedó solo; `base`: a su mueble le cambiaron las puertas o divisiones para ir a juego. */
export function cuadrarCuerpos(lines: QLine[], form: QuoterForm | undefined, business: Business, extra = { mat: 0, hrs: 0 }): { lines: QLine[]; partido?: Partido | null; base?: BaseState; solos: string[] } | undefined {
  const todos = [...lines.map((l, i) => ({ form: l.form, i })), ...(form ? [{ form, i: -1 }] : [])].filter((x) => x.form.partido?.par)
  if (!todos.length) return undefined
  const k = quoterSettings(business), out = [...lines], solos: string[] = [], listos = new Set<number>()
  let partido: Partido | null | undefined, base: BaseState | undefined
  const pon = (i: number, f: QuoterForm) => { if (i < 0) { partido = f.partido; if (f.base && stableKey(f.base.values) !== stableKey(form!.base?.values)) base = f.base } else out[i] = conPrecioDe(lines[i], f, k) }
  for (const { form: f, i } of todos) {
    if (listos.has(i)) continue
    const busca = (cuerpo: Partido['cuerpo']) => todos.find((x) => !listos.has(x.i) && x.form.partido!.par === f.partido!.par && partidoDe(x.form)?.cuerpo === cuerpo), abajo = busca('abajo'), arriba = busca('arriba')
    if (partidoDe(f) && abajo && arriba) {
      listos.add(abajo.i); listos.add(arriba.i)
      const g = deAcuerdo(abajo.form, arriba.form, arriba.i < 0 ? 'arriba' : abajo.i < 0 ? 'abajo' : undefined, arriba.i < 0 ? extra : (arriba.form.partido!.extra ?? { mat: 0, hrs: 0 }), business)
      if (g) { pon(abajo.i, g.abajo); pon(arriba.i, g.arriba) }
      continue
    }
    listos.add(i)
    // Le falta el otro cuerpo (o ya es otro mueble): se cobra como cualquiera.
    if (i < 0) { partido = null; solos.push('') } else { out[i] = conPrecioDe(lines[i], sinPartido(f), k); solos.push(lines[i].name) }
  }
  return partido !== undefined || out.some((l, i) => l !== lines[i]) ? { lines: out, ...(partido !== undefined && { partido }), ...(base && { base }), solos } : undefined
}

/** Lo que hay que cambiar de la cotización para que la regla se cumpla, y el aviso si un cuerpo se quedó solo. */
export function conCuerpos(e: Estado, c: Cuentas, k: Conf, business: Business): { pon: Partial<Estado>; aviso?: string } | undefined {
  const x = cuadrarCuerpos(e.lines, c.solo ? undefined : c.form, business, c.extra)
  if (!x) return undefined
  const sola = x.partido === null, hoy = sola && c.my ? calcQuote(k.cfg, k.types, sinPartido(c.form), k.mats, k.over).priceCents : 0
  const suyo = x.base && propioDe({ type: 'otro', base: x.base, xmat: 0, xhrs: 0 }, k.cfg)
  const nombres = x.solos.map((n) => n || c.shownName)
  return {
    pon: { lines: x.lines, ...(x.partido !== undefined && { partido: x.partido ?? undefined }), ...(suyo && { baseSnap: x.base, propio: suyo, f: { ...e.f, ...conExtras(suyo, c.extra) } }), ...(c.my && sola && { mine: { ...c.my, cents: enProporcion(c.my.cents, c.my.sugCents ?? c.r0.priceCents, hoy), sugCents: hoy } }) },
    ...(nombres.length && { aviso: `${nombres.join(' y ')} ya no ${nombres.length === 1 ? 'va' : 'van'} con su otro cuerpo: ${nombres.length === 1 ? 'se cobra como mueble normal' : 'se cobran como muebles normales'}.` }),
  }
}
/** Un cambio de la cotización ya con los dos cuerpos de acuerdo: así «Deshacer» regresa todo de un jalón. */
export function cuadrado(e: Estado, pon: Partial<Estado>, k: Conf, business: Business): { pon: Partial<Estado>; aviso?: string } {
  const s = { ...e, ...pon }, x = conCuerpos(s, calcular(s, k), k, business)
  return { pon: { ...pon, ...x?.pon }, aviso: x?.aviso }
}
