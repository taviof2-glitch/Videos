// Todo lo que se puede cotizar, para el buscador del Cotizador: nombre, familia y otras palabras con las que se busca.
import { altosDe, calcBase, conTablero, defaultValues, fieldMm, fieldShown, GROUPS, patasDe, TABLERO_LABEL, templateOf, TEMPLATES, type BaseState } from '../../data/bases'
import { DESIGN_KEY } from '../../data/design'
import { camposDe, formDeBase, formInicial, resolverFicha, valoresDe, type Ficha, type FichaDato, type Unidad } from '../../data/ficha'
import { restyle, type Style } from '../../data/library'
import { cmTexto } from '../../data/medida'
import { learnKey } from '../../data/priceLearning'
import { calcQuote, lineOf, noCaben, quoterSettings, type QLine, type QuoterForm, ANUNCIO_KEY, BOARD_KEY, BUILTIN_MEASURED, DESK_KEY, MEASURED_KIND, NIDO_KEY, opcionesQueCuentan, PICNIC_KEY, RECEPTION_KEY, SIMPLE_KEY, TABLAS_KEY, TAPIZ_KEY, TARIMA_KEY, unitName, type JobType } from '../../data/quoter'
import { isOn, SERVICES, type ServConfig } from '../../data/services'
import type { Business, Quote } from '../../data/types'
import { formPieces } from '../../data/workshop'
import type { PickItem } from '../pickSearch'

/** Otras palabras con las que la gente busca cada mueble. */
const PICK_ALIAS: Record<string, string> = {
  closet: 'ropero armario vestidor guardarropa', ropero: 'armario closet guardarropa', buro: 'mesita de noche cajonera chica', comoda: 'cajonera gavetero', tocador: 'peinador vanity maquillaje', zapatera: 'zapatos',
  librero: 'estante repisero', multiusos8: 'organizador cubos estante', repisa: 'flotante entrepaño repison', cubo: 'nicho', tv: 'tele television centro de entretenimiento', centro_tv: 'tele television', panel_tv: 'tele television lambrin',
  tv_modular: 'tele television centro de entretenimiento', barra: 'desayunador isla', mostrador: 'tienda negocio caja', cocina: 'integral gabinetes', coc_bajo: 'gabinete', alacena: 'gabinete alto', coc_caj: 'gavetas', sobre_refri: 'refrigerador alacena arriba encima',
  torre: 'despensa alacena alta', portamicro: 'microondas', columna_horno: 'horno empotrado', lavabo: 'baño ovalin vanity', cama: 'recamara individual matrimonial queen king tambor', cama_baja: 'recamara niño individual matrimonial', cama_sofa: 'daybed sofa cama', litera: 'camas dobles niños',
  cama_alta: 'litera niños', torre_castillo: 'juego niños casita', mesa_centro: 'sala', consola: 'recibidor entrada', carrito: 'auxiliar ruedas', planchador: 'burro planchar', puerta_mueble: 'frentes', caja_libre: 'cualquier mueble personalizado',
  escritorio: 'oficina estudio', cocinero: 'cocineta', ropero_infantil: 'closet niños', cabecera_buros: 'recamara respaldo cabezera', esquinero_repisas: 'esquina', esquinero_alto: 'esquina alacena',
  cocina_inf: 'gabinete integral', cocina_sup: 'gabinete alto', otro: 'cualquier cosa especial',
  vanity: 'baño lavabo ovalin gabinete mueble de baño', vanity_flotado: 'baño lavabo ovalin colgado suspendido volado', vanity_doble: 'baño lavabo dos ovalines matrimonial', cubierta_lavabo: 'baño vanity repisa barra ovalin sobreponer', vanity_maquillaje: 'tocador peinador camerino luces focos',
  botiquin: 'baño espejo gabinete', columna_bano: 'baño torre toallas', sobre_wc: 'baño taza lavadora repisa', escritorio_L: 'oficina esquinero ejecutivo', archivero: 'oficina cajonera carpetas', credenza: 'oficina librero bajo',
  mesa_juntas: 'oficina sala de juntas reuniones', estacion: 'oficina escritorios call center modulos', locker: 'loker lokers casilleros gimnasio escuela', mesa_comedor: 'comedor cocina', trinchador: 'trastero bufetera comedor aparador buffet', vitrina: 'trastero cristalero comedor vidrio',
  cantina: 'bar barra vinos licores', banca_baul: 'baul banco pie de cama recibidor', lavanderia: 'lavadora secadora cuarto de lavado', recibidor: 'entrada perchero banca zapatos', cabecera: 'recamara respaldo cama cabezera', cajonera_alta: 'chiffonier gavetero comoda alta',
  closet_corredizo: 'ropero armario puertas corredizas', isla: 'cocina barra desayunador', exhibidor: 'tienda negocio gondola estante mostrador', caja_cobro: 'tienda negocio punto de venta mostrador', juguetero: 'niños juguetes organizador cubos',
  escritorio_librero: 'estudio tareas niños oficina', puertas_closet: 'frentes corredizas closet de obra', casa_mascota: 'perro gato cama', pared: 'cualquier mueble librero closet a medida especial', por_hojas: 'cualquier trabajo rapido especial otro a ojo',
  mesa_libre: 'cualquier mesa banco base trabajo', puerta: 'porton tambor intercomunicacion entrada recamara baño', gabinete_multiusos: 'trastero limpieza despensa escobas guardar', tv_piso: 'tele television',
}
/** Ya salen arriba en el selector con su cotizador propio. */
const BASE_DUPES = ['recepcion', 'closet_sencillo', DESIGN_KEY]
/** Plantillas agregadas con medidas de catálogo: el dueño debe confirmarlas una vez. */
export const NEW_KEYS = new Set(['botiquin', 'columna_bano', 'sobre_wc', 'escritorio_L', 'archivero', 'credenza', 'mesa_juntas', 'estacion', 'locker', 'mesa_comedor', 'trinchador', 'vitrina', 'cantina', 'banca_baul', 'lavanderia', 'recibidor', 'cabecera', 'cajonera_alta', 'closet_corredizo', 'isla', 'exhibidor', 'caja_cobro', 'juguetero', 'escritorio_librero', 'puertas_closet', 'casa_mascota'])

const famOf = (k: string, n: string) => { const x = `${k} ${n}`; return /cocina|alacena/i.test(x) ? 'Cocinas' : /cl[oó]set|ropero|vestidor/i.test(x) ? 'Clósets y roperos' : /tv/i.test(x) ? 'Muebles de TV' : /barra|isla|mostrador/i.test(x) ? 'Barras e islas' : /puerta/i.test(x) ? 'Puertas' : /escritorio/i.test(x) ? 'Escritorios' : /librero|repisa/i.test(x) ? 'Repisas y libreros' : /cama|bur[oó]/i.test(x) ? 'Recámaras y burós' : /ba[ñn]o/i.test(x) ? 'Baños' : 'Otros trabajos' }
const ORDEN: string[] = ['Lo que más cotizas', ...GROUPS, 'Cortes y tablas', 'Madera y tapizados', 'Anuncios', 'Servicios', 'Otros trabajos']

const SERV_ALIAS: Record<string, string> = { espejo: 'vidrio luna cristal baño tocador', drywall: 'tabla roca panel yeso', aluminio: 'vidrio ventana cancel', instalacion: 'montaje mano de obra', electrica: 'luz cableado', madera: 'puerta tambor porton' }
const deServicio = (x: (typeof SERVICES)[number]): PickItem => ({ v: `srv:${x.key}`, n: x.key === 'espejo' ? 'Espejo a la medida' : x.name, g: 'Servicios', tag: x.key === 'espejo' ? 'Por cm²' : 'Servicio', alias: `${SERV_ALIAS[x.key] ?? ''} ${x.desc}` })
/** Los servicios que no ha encendido: no se cotizan, pero si los busca se le dice dónde prenderlos. */
export const serviciosApagados = (serv?: ServConfig): PickItem[] => SERVICES.filter((x) => !isOn(x.key, serv)).map(deServicio)
/** Lo rápido, lo de despiece exacto y los servicios encendidos juntos, por familias, para encontrarlo a la primera. */
export const todoLoCotizable = (types: Record<string, JobType>, serv?: ServConfig): PickItem[] => [
    ...Object.entries(types).map(([k, t]) => ({ v: k, n: t.n, g: famOf(k, t.n), tag: k === 'cocina_inf' ? 'Parte de una cocina, por metro' : k === 'cocina_sup' ? 'Mueble suelto, por medidas o por metro' : k in MEASURED_KIND ? 'Rápido: por medidas o por metro' : `Rápido: por ${unitName(t.u)}`, alias: PICK_ALIAS[k] })),
    ...(!(DESK_KEY in types) ? [{ v: DESK_KEY, n: 'Escritorio a la medida', g: 'Escritorios', tag: 'Rápido: por medidas' }] : []),
    ...Object.entries(BUILTIN_MEASURED).filter(([k]) => !(k in types)).map(([k, n]) => ({ v: k, n, g: famOf(k, n), tag: 'Rápido: por medidas' })),
    ...(!(SIMPLE_KEY in types) ? [{ v: SIMPLE_KEY, n: 'Clóset sencillo abierto (con tubos)', g: 'Clósets y roperos', tag: 'Rápido: por medidas', alias: 'ropero armario' }] : []),
    ...(!(RECEPTION_KEY in types) ? [{ v: RECEPTION_KEY, n: 'Barra de recepción (recta o en L)', g: 'Mostradores', tag: 'Con LED y lambrín a elegir', alias: 'mostrador recibidor negocio' }] : []),
    ...(!(NIDO_KEY in types) ? [{ v: NIDO_KEY, n: 'Base de cama (sencilla, con cajones o cama extra)', g: 'Recámaras y burós', tag: 'Por tamaño de colchón', alias: 'nido canguro cama individual matrimonial queen king' }] : []),
    ...(!(TABLAS_KEY in types) ? [{ v: TABLAS_KEY, n: 'Tablas de melamina a la medida', g: 'Cortes y tablas', tag: 'Por m², con canto', alias: 'despiece lista cortes repisas piezas sueltas' }] : []),
    ...(!(BOARD_KEY in types) ? [{ v: BOARD_KEY, n: 'Tabla de picar', g: 'Madera y tapizados', tag: 'Madera maciza, por cm²', alias: 'quesos servir parota' }] : []),
    ...(!(PICNIC_KEY in types) ? [{ v: PICNIC_KEY, n: 'Mesa de picnic de madera', g: 'Madera y tapizados', tag: 'Por personas', alias: 'jardin banca' }] : []),
    ...(!(ANUNCIO_KEY in types) ? [{ v: ANUNCIO_KEY, n: 'Anuncios y logos con luz LED', g: 'Anuncios', tag: 'Por pieza', alias: 'letrero letras 3d rotulo neon caja de luz acrilico logo led anuncio luminoso' }] : []),
    ...(!(TARIMA_KEY in types) ? [{ v: TARIMA_KEY, n: 'Muebles de tarima (bancas, mesas, jardineras)', g: 'Madera y tapizados', tag: 'Por pieza', alias: 'pallet palet' }] : []),
    ...(!(TAPIZ_KEY in types) ? [{ v: TAPIZ_KEY, n: 'Sillas, bancas, sillones y cabeceras tapizadas', g: 'Madera y tapizados', tag: 'Madera sólida y tela', alias: 'sofa sala comedor' }] : []),
    ...SERVICES.filter((x) => isOn(x.key, serv)).map(deServicio),
    ...TEMPLATES.filter((x) => !BASE_DUPES.includes(x.key)).map((x) => ({ v: `base:${x.key}`, n: x.name, g: x.group as string, tag: x.key === 'cocina' ? 'Cocina completa, por metro' : x.group === 'Cocinas' ? 'Mueble suelto, por despiece' : 'Con despiece exacto', alias: PICK_ALIAS[x.key] })),
]

/** El mismo mueble con dos cálculos: el despiece exacto y el rápido por medidas. */
const PARES: [string, string][] = [['librero', 'cot_librero'], ['tv', 'cot_tv'], ['escritorio', 'cot_escritorio'], ['barra', 'cot_barra']]
const vDe = (clave: string) => (clave.startsWith('cot_') ? clave.slice(4) : `base:${clave}`)
const parDe = (v: string) => PARES.find((p) => p.some((c) => vDe(c) === v))

/** Cuántas veces ha cotizado cada mueble, de sus guardadas. */
export function usadosEn(saved: Quote[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const q of saved) if (q.quoter) { const k = learnKey(q.quoter); out[k] = (out[k] ?? 0) + 1 }
  return out
}

/** La lista del buscador en su orden: arriba, lo que más ha cotizado (de sus cotizaciones guardadas). El que tiene dos cálculos sale una vez. */
export function listaDelBuscador(todo: PickItem[], saved: Quote[]): PickItem[] {
  const usados = usadosEn(saved)
  const sobra = new Set(PARES.map(([exacta, rapida]) => ((usados[vDe(rapida)] ?? 0) > (usados[vDe(exacta)] ?? 0) ? vDe(exacta) : vDe(rapida))))
  const una = todo.filter((i) => !sobra.has(i.v))
  const mostUsed = Object.entries(usados).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => una.find((i) => i.v === k)).filter((i): i is PickItem => !!i).map((i) => ({ ...i, g: 'Lo que más cotizas' }))
  return [...mostUsed, ...una].sort((a, b) => ORDEN.indexOf(a.g) - ORDEN.indexOf(b.g))
}

const ficha = (clave: string, datos: FichaDato[] = []): Ficha => ({ accion: 'nuevo', muebles: [{ clave, cantidad: 1, datos, color: '', material: '', detalles: [] }], cambios: [], falta: [], cliente: {} })

/** Lo que se eligió en el buscador, con el cálculo que le toca: el mismo que ponen el asistente y la foto. */
export function conSuCalculo(v: string, business: Business, usados: Record<string, number>): { v: string; form?: QuoterForm } {
  const par = parDe(v)
  if (!par) return { v }
  const it = resolverFicha(ficha(par[0]), business, [], usados).items[0]
  if (it?.kind !== 'form') return { v }
  // La barra rápida comparte clave con la de despiece: se pone ya armada.
  return it.form.base ? { v: `base:${it.form.base.key}` } : it.form.type === 'barra' ? { v, form: it.form } : { v: it.form.type }
}

export type OtroCalculo = { form: QuoterForm; cents: number; exacto: boolean; /** Grosor y veta, cuando van en el despiece y no en el mueble. */ prefs?: { grosor: number; girar: boolean }; /** Lo elegido que el otro cálculo no puede llevar. */ falta: string[] }
/** Lo que se le agregó encima al mueble: material y horas que no son suyas. */
export const extrasDeForm = (f: QuoterForm, business: Business) => { const suyo = f.base && formDeBase(f.base, business); return { mat: Math.max(0, f.xmat - (suyo?.xmat ?? 0)), hrs: Math.max(0, f.xhrs - (suyo?.xhrs ?? 0)) } }
/** El mismo mueble con otras medidas: su material y sus horas al día, con los extras que ya llevaba. */
export const alDia = (de: QuoterForm, a: QuoterForm, business: Business): QuoterForm => { if (!a.base) return a; const extra = extrasDeForm(de, business), g = formDeBase(a.base, business); return { ...a, xmat: g.xmat + extra.mat, xhrs: g.xhrs + extra.hrs } }
/** Pone en el otro cálculo lo que ya se había escogido: extras, tablero, grosor, veta y cierre. */
export function conLoMismo(de: QuoterForm, a: QuoterForm, business: Business, prefs?: { grosor: number; girar: boolean }): Pick<OtroCalculo, 'form' | 'prefs' | 'falta'> {
  const { cfg, types, mats } = quoterSettings(business), extra = extrasDeForm(de, business), falta: string[] = [], con = (f: QuoterForm): QuoterForm => ({ ...f, km: de.km, xmat: f.xmat + extra.mat, xhrs: f.xhrs + extra.hrs })
  if (a.base) {
    const tablero = de.pint || /mdf|pintar|laca/i.test(de.mat ?? '') ? 'mdf' as const : /madera/i.test(de.mat ?? '') ? 'madera' as const : undefined
    if (de.mat && !tablero) falta.push(de.mat)
    const o = { ...(tablero ? conTablero(a.base.opts, tablero) : a.base.opts), suave: de.suave }
    return { form: con({ ...a, ...formDeBase({ ...a.base, opts: { ...o, ...(prefs && prefs.grosor > 15 && { esp: Math.max(o.esp, prefs.grosor) }), ...(prefs && !prefs.girar && { veta: true }) } }, business, de.km) }), falta }
  }
  const o = de.base?.opts, que = o?.tablero && o.tablero !== 'melamina' ? o.tablero : undefined, mat = que && mats.find((m) => m.n.toLowerCase().includes(que)), form: QuoterForm = { ...a, suave: de.suave, ...(mat && { mat: mat.n }), ...(que === 'mdf' && { pint: true }) }
  if (que && !(mat && opcionesQueCuentan(cfg, types, form).mat)) falta.push(TABLERO_LABEL[que])
  return { form: con(form), falta, ...(o && (o.esp !== 15 || o.veta) && { prefs: { grosor: o.esp, girar: !o.veta } }) }
}
/** El otro cálculo del mismo mueble con las mismas medidas y lo que ya se había escogido, y lo que sale. Con sus patas de madera no hay otro: por medidas no se pueden poner y sería otro mueble. */
export function otroCalculo(form: QuoterForm, business: Business, prefs?: { grosor: number; girar: boolean }): OtroCalculo | undefined {
  if (form.base && patasDe(form.base) > 0) return undefined
  const a = valoresDe(form, business), par = a && PARES.find((p) => p.includes(a.clave))
  if (!a || !par) return undefined
  const exacto = a.clave !== par[0], otra = exacto ? par[0] : par[1], f0 = formInicial(otra, business), b = f0 && valoresDe(f0, business)
  if (!b) return undefined
  const mide = new Map(camposDe(a.clave, business).map((c) => [c.k, (/\((mm|cm|m)\)$/.exec(c.label)?.[1] ?? 'pieza') as Unidad]))
  const alla = (k: string) => k in b.valores || (k === 'largo' && 'ancho' in b.valores) || (k === 'ancho' && 'largo' in b.valores) || (['repisas', 'entrepanos'].includes(k) && ('repisas' in b.valores || 'entrepanos' in b.valores))
  const datos = Object.entries(a.valores).filter(([k]) => k === 'cantidad' || (mide.has(k) && alla(k))).map(([campo, valor]): FichaDato => ({ campo: campo in b.valores ? campo : campo === 'largo' ? 'ancho' : campo === 'ancho' ? 'largo' : campo === 'repisas' ? 'entrepanos' : campo === 'entrepanos' ? 'repisas' : campo, valor, unidad: mide.get(campo) ?? 'pieza', dicho: '', origen: 'dicho' }))
  // Se pide ese cálculo a propósito, no el que más usa.
  const it = resolverFicha(ficha(otra, datos), business, [], exacto ? {} : { [vDe(par[1])]: 1 }).items[0]
  if (it?.kind !== 'form' || !!it.form.base !== exacto) return undefined
  const { cfg, types, mats, over } = quoterSettings(business), otro = conLoMismo(form, it.form, business, prefs)
  return { ...otro, cents: calcQuote(cfg, types, otro.form, mats, over).priceCents, exacto }
}

/** Un producto de la lista con otro estilo. Conserva sus extras, su nombre y su precio si lo puso el dueño (ajustado en proporción a lo que cambió el mueble). */
export function conEstilo(l: QLine, st: Style, business: Business): { linea: QLine; suyo: boolean } {
  const { cfg, types, mats, over } = quoterSettings(business), de = (f: QuoterForm) => lineOf(cfg, types, f, mats, over), antes = de(l.form), extra = extrasDeForm(l.form, business)
  const g = formDeBase(restyle(l.form.base!, st), business, l.form.km), otra = de({ ...l.form, ...g, km: l.form.km, xmat: g.xmat + extra.mat, xhrs: g.xhrs + extra.hrs }), suyo = l.priceCents !== antes.priceCents
  // El mismo estilo que ya tenía no mueve nada; uno distinto mueve el precio puesto a mano lo mismo que al del mueble.
  const cents = !suyo ? otra.priceCents : otra.priceCents === antes.priceCents ? l.priceCents : Math.round((l.priceCents * otra.priceCents) / Math.max(1, antes.priceCents) / 5000) * 5000
  return { suyo, linea: { ...l, ...otra, name: l.name === antes.name ? otra.name : l.name, priceCents: cents } }
}

// ---------------------------------------------------------------------------------------------------------------------
// Un mueble más grande que la hoja: qué medida lo pasa y cómo se arregla

export type NoCabe = { /** La medida que lo pasa. */ k: string; piezas: string[]; /** Hasta dónde se puede bajar (mm). */ hasta: number; mm: number; /** Con esa no alcanza: después hay que arreglar también esta otra. */ luego?: string }

/** Las medidas (mm) de un mueble con despiece o por medidas, y cómo cambiarle una. */
export function medidasDe(form: QuoterForm): { v: Record<string, number>; min: (k: string) => number; con: (x: Record<string, number>) => QuoterForm } | undefined {
  const { base: st, med } = form
  if (st) {
    const t = templateOf(st.key), v = { ...defaultValues(t), ...st.values }
    return { v, min: (k) => { const fd = t.fields.find((x) => x.k === k && fieldMm(x)); return fd ? (fd.min ?? 100) : Infinity }, con: (x) => ({ ...form, base: { ...st, values: { ...st.values, ...x } } }) }
  }
  if (med) return { v: { alto: med.alto * 10, largo: med.largo * 10, fondo: med.fondo * 10 }, min: () => 300, con: (x) => ({ ...form, med: { ...med, ...Object.fromEntries(Object.entries(x).map(([k, mm]) => [k, mm / 10])) } }) }
  return undefined
}
function sinLugar(form: QuoterForm, business: Business): string[] {
  const { cfg } = quoterSettings(business)
  try { return noCaben(cfg, form.base ? calcBase(form.base, cfg).built.pieces : formPieces(business, form, undefined, undefined, '').pieces, form.base?.opts.veta) } catch { return [] }
}

/** Qué medida hace que sus piezas no quepan en la hoja, y la más grande con la que sí caben. */
export function noCabe(form: QuoterForm, business: Business): NoCabe | undefined {
  const m = medidasDe(form), piezas = m ? sinLugar(form, business) : []
  if (!m || !piezas.length) return undefined
  const ks = ['alto', 'ancho', 'largo', 'fondo'].filter((k) => m.v[k] > 0 && m.min(k) !== Infinity), piso = (k: string) => Math.max(m.min(k), Math.floor(m.v[k] / 10) * 10 - 1500)
  /** La más grande de esa medida con la que sí cabe todo; `con`: otra medida que también se baja. */
  const baja = (k: string, con: Record<string, number> = {}) => {
    const tope = Math.floor(m.v[k] / 10) * 10
    for (let mm = tope; mm >= piso(k); mm -= mm > tope - 300 ? 10 : 50) if (mm < m.v[k] && !sinLugar(m.con({ ...con, [k]: mm }), business).length) return mm
  }
  for (const k of ks) { const hasta = baja(k); if (hasta) return { k, piezas, hasta, mm: m.v[k] } }
  // Con una sola no alcanza: se pasa de dos. El alto va al final, que es el que se arregla partiendo el mueble.
  for (const k of [...ks.filter((x) => x !== 'alto'), 'alto']) for (const luego of ks) if (luego !== k && m.v[k] > 0) { const hasta = baja(k, { [luego]: piso(luego) }); if (hasta) return { k, piezas, hasta, mm: m.v[k], luego } }
  return { k: '', piezas, hasta: 0, mm: 0 }
}
/** El mismo mueble con esa medida (mm). */
export const conMedida = (form: QuoterForm, k: string, mm: number): QuoterForm => medidasDe(form)?.con({ [k]: mm }) ?? form

/** Las medidas normales que puso la app y nadie ha escrito ni revisado. */
export function puestasPorApp(st: BaseState, vistos: string[]): { k: string; texto: string }[] {
  if (st.kitchen || st.design || vistos.includes('*')) return []
  return templateOf(st.key).fields.filter((fd) => !fd.choices && !vistos.includes(fd.k) && (st.values[fd.k] ?? fd.def) > 0 && fieldShown(fd, st.values)).map((fd) => {
    // Con patas, el alto se dice como en su campo: del piso hasta arriba.
    const conPata = fd.k === 'alto' && patasDe(st) > 0, n = conPata ? altosDe(st).total : st.values[fd.k] ?? fd.def, que = conPata ? 'alto total' : fd.label.replace(/\s*\(.*\)$/, '').toLowerCase()
    return { k: fd.k, texto: fieldMm(fd) ? `${que} ${cmTexto(n)}` : `${n} ${que}` }
  })
}
