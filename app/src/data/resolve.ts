// A quién o a qué se refiere un nombre dicho o escrito: la misma regla para todas las acciones del asistente.
// Si hay duda no se escoge por la persona: se regresan los candidatos para que ella elija.
import type { JobItem } from './jobs'

export type Hallado<T> = { ok: 'uno'; item: T } | { ok: 'varios'; items: T[] } | { ok: 'ninguno' }

/** Desde aquí se acepta un parecido, y solo si le gana al que sigue por `VENTAJA`. */
const MINIMO = 0.85
const VENTAJA = 0.1
/** Debajo de esto solo se parece (Fernández y Hernández): puede ser otro, así que se pregunta aunque sea el único. */
const SEGURO = 0.9
/** Lo más que puntúa algo que solo se parece. */
const DUDA = 0.89
/** El id que se manda para decir «es alguien nuevo». */
export const NUEVO = 'nuevo'
/** Letras de un id corto, como los que van en el resumen. */
const ID_CORTO = 8

const plano = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const limpio = (s: string) => plano(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Mismo nombre, sin fijarse en acentos, mayúsculas ni signos. */
export const mismoNombre = (a: string, b: string) => !!limpio(a) && limpio(a) === limpio(b)
/** El nombre guardado y, si no es igual al que se dijo, también el dicho: así se nota si no era. */
export const conDicho = (nombre: string, dicho: string) => (!dicho.trim() || mismoNombre(nombre, dicho) ? nombre : `${nombre} (dijiste «${dicho.trim()}»)`)
/** Un contacto para escogerlo entre varios. */
export const quien = (c: { name: string; phone?: string; address?: string }) => `${c.name} · ${c.phone || c.address || 'sin teléfono'}`

const RELLENO = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'don', 'dona', 'sr', 'sra', 'senor', 'senora', 'y', 'para'])
function palabras(s: string): string[] {
  const todas = limpio(s).split(' ').filter(Boolean)
  const utiles = todas.filter((p) => !RELLENO.has(p))
  return utiles.length ? utiles : todas
}

/** Cómo suena: h muda, ll/y, b/v, s/c/z, c/k/qu, g/j y sin plural. */
function sonido(p: string): string {
  const s = p.replace(/ch/g, '#').replace(/h/g, '').replace(/ll/g, 'y').replace(/y$/, 'i').replace(/v/g, 'b').replace(/z/g, 's').replace(/c(?=[ei])/g, 's')
    .replace(/qu(?=[ei])/g, 'k').replace(/c/g, 'k').replace(/g(?=[ei])/g, 'j').replace(/gu(?=[ei])/g, 'g').replace(/(.)\1+/g, '$1')
  return s.length >= 5 ? s.replace(/s$/, '') : s
}

/** Letras que hay que cambiar para pasar de una palabra a otra. */
function cambios(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i]
    for (let j = 1; j <= b.length; j++) nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    fila = nueva
  }
  return fila[b.length]
}

function parecidoPalabra(a: string, b: string): number {
  if (a === b) return 1
  // Los números no se parecen: la hoja de 15 no es la de 16.
  if (/\d/.test(a) || /\d/.test(b)) return 0
  const x = sonido(a), y = sonido(b)
  if (x === y) return 0.97
  const d = cambios(x, y)
  if (d > 2) return 0
  const r = Math.min(DUDA, 1 - d / Math.max(x.length, y.length))
  // Fernando y Fernanda, Daniel y Daniela: solo cambia el final y son personas distintas.
  const alFinal = d === 1 && x.slice(0, -1) === y.slice(0, x.length - 1) && Math.abs(x.length - y.length) <= 1 && (x.length !== y.length || x.at(-1) !== y.at(-1))
  const sobraUna = d === 1 && (x === y.slice(0, -1) || y === x.slice(0, -1))
  return alFinal || sobraUna ? Math.min(0.8, r) : r
}

/**
 * Qué tanto se parece lo dicho (`a`) a un nombre guardado (`b`), de 0 a 1. Cada palabra dicha tiene que estar en el nombre;
 * al nombre le pueden sobrar («Lupita» y «Lupita Gómez»), a lo dicho no. Cuenta la palabra que menos se parece.
 */
export function parecido(a: string, b: string): number {
  const dichas = palabras(a), quedan = palabras(b)
  if (!dichas.length || !quedan.length) return 0
  if (dichas.join(' ') === quedan.join(' ')) return 1
  // «Mari Cruz» y «Maricruz».
  const juntas = !/\d/.test(a + b) && sonido(dichas.join('')) === sonido(quedan.join('')) ? 0.95 : 0
  if (dichas.length > quedan.length) return juntas
  let peor = 1
  for (const p of dichas) {
    let mejor = 0, cual = 0
    quedan.forEach((q, i) => { const r = parecidoPalabra(p, q); if (r > mejor) { mejor = r; cual = i } })
    if (!mejor) return juntas
    quedan.splice(cual, 1)
    peor = Math.min(peor, mejor)
  }
  // «Tornillo 1/2» no es «Tornillo 1 1/2»: si se dijo una medida y al nombre le sobra otra, puede ser otra cosa.
  if (/\d/.test(a) && quedan.some((q) => /\d/.test(q))) peor = Math.min(peor, DUDA)
  return Math.max(juntas, quedan.length ? peor * 0.96 : peor)
}

const segun = <T>(items: T[]): Hallado<T> => (items.length === 1 ? { ok: 'uno', item: items[0] } : items.length ? { ok: 'varios', items } : { ok: 'ninguno' })

/** Por id completo o por sus primeras letras (8 o más). */
export function porId<T extends { id: string }>(id: string, lista: T[]): Hallado<T> {
  const t = id.trim().toLowerCase()
  if (t.length < ID_CORTO) return { ok: 'ninguno' }
  const igual = lista.find((x) => x.id.toLowerCase() === t)
  return igual ? { ok: 'uno', item: igual } : segun(lista.filter((x) => x.id.toLowerCase().startsWith(t)))
}

/**
 * Id, luego nombre exacto, luego uno que suena igual o lo contiene, con ventaja. Si nada más se parece se regresa como
 * «varios», aunque sea uno solo: hay que preguntar. Texto vacío no es nadie.
 */
export function resolver<T extends { id: string; name: string }>(texto: string, lista: T[]): Hallado<T> {
  if (!limpio(texto)) return { ok: 'ninguno' }
  const id = porId(texto, lista)
  if (id.ok !== 'ninguno') return id
  const iguales = lista.filter((x) => mismoNombre(texto, x.name))
  if (iguales.length) return segun(iguales)
  const puntos = lista.map((x) => ({ x, r: parecido(texto, x.name) })).sort((a, b) => b.r - a.r)
  if (!puntos.length || puntos[0].r < MINIMO) return { ok: 'ninguno' }
  const cerca = puntos.filter((p) => puntos[0].r - p.r < VENTAJA).map((p) => p.x)
  return puntos[0].r < SEGURO ? { ok: 'varios', items: cerca } : segun(cerca)
}

/**
 * Como `resolver`, para registros con nombre armado (cliente y de qué es): llamarse justo así no gana. «Lupita» es la venta
 * sin concepto de Lupita, y también cualquier otra suya. `tambien`: otra forma de ser el que se dijo (por su monto).
 */
export function resolverTodos<T extends { id: string; name: string }>(texto: string, lista: T[], tambien: (x: T) => boolean = () => false): Hallado<T> {
  const id = porId(texto, lista)
  if (id.ok !== 'ninguno') return id
  const h = resolver(texto, lista), ya = h.ok === 'uno' ? [h.item] : h.ok === 'varios' ? h.items : []
  const items = lista.filter((x) => ya.includes(x) || tambien(x) || parecido(texto, x.name) >= SEGURO)
  return h.ok === 'varios' && items.length ? { ok: 'varios', items } : segun(items)
}

/**
 * Cuando vienen el id corto y el nombre: manda el id, pero si el nombre dice claramente otro registro se pregunta. Un id
 * completo ya lo escogió la persona y no se discute.
 */
export function resolverCon<T extends { id: string; name: string }>(id: string, texto: string, lista: T[]): Hallado<T> {
  const a = porId(id, lista)
  if (a.ok === 'ninguno') return resolver(texto, lista)
  if (a.ok === 'varios' || a.item.id.toLowerCase() === id.trim().toLowerCase()) return a
  const b = resolver(texto, lista)
  const otros = b.ok === 'uno' ? [b.item] : b.ok === 'varios' ? b.items : []
  if (!otros.length || (otros.includes(a.item) && parecido(texto, a.item.name) >= SEGURO)) return a
  return { ok: 'varios', items: [a.item, ...otros.filter((x) => x !== a.item)] }
}

const folioLlano = (s: string) => plano(s).replace(/[#\s]/g, '').replace(/^0+(?=\d)/, '')

const DE_OBRA = new Set(['obra', 'cotizacion', 'folio', 'numero', 'num', 'no'])
const lista = <T>(h: Hallado<T>): T[] => (h.ok === 'uno' ? [h.item] : h.ok === 'varios' ? h.items : [])

/**
 * La obra de la que se habla: id, folio exacto («#12», «012», «obra 12») o cliente y título. Un número que no es folio de
 * ninguna obra no se busca en los títulos. Si el título trae un «#número» («Casa #1 Lomas») o el nombre no es el de ese
 * folio («Marta #2»), no gana el folio: se pregunta, o se toma la que coincide en todo. `nombres`: el nombre de cada cliente, por su id.
 */
export function resolverObra(ref: string, obras: JobItem[], nombres?: Map<string, string>): Hallado<JobItem> {
  const id = porId(ref, obras)
  if (id.ok !== 'ninguno') return id
  const texto = limpio(ref).split(' ').filter((p) => !DE_OBRA.has(p)).join(' ')
  if (!texto) return { ok: 'ninguno' }
  const conFolio = (n: string) => obras.filter((o) => folioLlano(o.folio) === folioLlano(n))
  const folios = conFolio(ref)
  if (folios.length) return segun(folios)
  const cliente = (o: JobItem) => nombres?.get(o.contactId ?? '') ?? ''
  const porNombre = (t: string) => lista(resolver(t, obras.map((item) => ({ id: item.id, name: `${cliente(item)} ${item.title}`, item })))).map((x) => x.item)
  // Tal como la escriben la tarjeta («cliente · título · folio») y el resumen.
  const completas = obras.filter((o) => [`${cliente(o)} ${o.title} ${o.folio}`, `${o.folio} ${o.title} ${cliente(o)}`].some((c) => mismoNombre(c, ref)))
  const numeros = [...ref.matchAll(/#\s*(\d+)/g)]
  if (!numeros.length) {
    if (completas.length) return segun(completas)
    const solo = palabras(texto).join(' ')
    if (/^\d+$/.test(solo)) return segun(conFolio(solo))
    // Cliente y título completos, en cualquier orden («clóset de Juan»); luego el cliente que se llama así: «Juan» es Juan y
    // no Juan Pérez, como en las demás acciones. El título solo no basta: «Cocina» también puede ser la «Cocina integral».
    const enteras = obras.filter((o) => cliente(o) && parecido(texto, `${cliente(o)} ${o.title}`) === 1)
    if (enteras.length) return segun(enteras)
    const suyas = obras.filter((o) => parecido(texto, cliente(o)) === 1)
    if (suyas.length) return segun([...new Set([...suyas, ...obras.filter((o) => mismoNombre(o.title, texto))])])
    const r = resolver(texto, obras.map((item) => ({ id: item.id, name: `${cliente(item)} ${item.title}`, item })))
    return r.ok === 'uno' ? { ok: 'uno', item: r.item.item } : r.ok === 'varios' ? { ok: 'varios', items: r.items.map((x) => x.item) } : r
  }
  const claras = new Set([...completas, ...obras.filter((o) => mismoNombre(o.title, ref) || mismoNombre(`${cliente(o)} ${o.title}`, ref))])
  const dudosas = new Set<JobItem>()
  for (const n of numeros) {
    const resto = limpio(`${ref.slice(0, n.index)} ${ref.slice(n.index + n[0].length)}`).split(' ').filter((p) => p && !DE_OBRA.has(p) && !RELLENO.has(p)).join(' ')
    const suyas = conFolio(n[1])
    for (const o of suyas) (!resto || parecido(resto, `${cliente(o)} ${o.title} ${o.quote?.color ? `color ${o.quote.color}` : ''}`) >= MINIMO ? claras : dudosas).add(o)
    if (resto && suyas.length) for (const o of porNombre(resto)) dudosas.add(o)
    if (resto) for (const o of porNombre(texto)) dudosas.add(o)
  }
  if (claras.size) return segun([...claras])
  return dudosas.size ? { ok: 'varios', items: [...dudosas] } : { ok: 'ninguno' }
}
