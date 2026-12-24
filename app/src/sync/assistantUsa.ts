// Qué hace el teléfono con cada herramienta que pide el asistente: leer datos, o poner, corregir y quitar tarjetas.
// Nada de aquí guarda un registro: eso pasa solo cuando la persona toca «Confirmar» (`confirmar`, en `assistantBatch.ts`).
// Para una herramienta nueva: si solo lee, va en `assistantRead.ts`; si propone, basta con que exista su acción
// (`proponer_x` se arma como la acción `x`); si es otra cosa, un caso en `creaUsa` y su texto en `progreso`.
import { agregar, corregir, nombreDePaso, porDeshacer, quitar, repasar, type Lote, type Paso, type PreparadoLote } from '../data/assistantBatch'
import { LEE, leer } from '../data/assistantRead'
import { corta, sinPrivado } from '../data/privado'
import { currentActor } from '../data/team'
import type { Business } from '../data/types'
import type { ChatMessage } from './assistant'
import type { Correr } from './assistantLoop'
import type { MessageParam } from './assistantV2'

type Suelta = Record<string, unknown>
const objeto = (x: unknown): Suelta => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Suelta) : {})
const EN: Record<string, string> = {
  citas: 'Revisando tu agenda…', obras: 'Revisando tus obras…', cotizaciones: 'Buscando en tus cotizaciones…', ventas: 'Buscando en tus ventas…', gastos: 'Buscando en tus gastos…',
  deudas: 'Revisando quién debe…', pagos: 'Revisando los pagos…', material: 'Revisando tu material…', retazos: 'Buscando en la retacera…', asistencia: 'Revisando la asistencia…',
  pedidos: 'Revisando los pedidos…', plan: 'Revisando el plan de la semana…', papelera: 'Buscando en la papelera…', notas: 'Buscando en tus notas…', por_comprar: 'Revisando tu lista por comprar…', cobros: 'Sumando lo que entró…', ganancia: 'Sacando la ganancia…',
}

/** Lo que se lee mientras trabaja: «Buscando en tus ventas…». */
export function progreso(name: string, input: unknown): string {
  const o = objeto(input)
  const en = typeof o.que === 'string' && Object.hasOwn(EN, o.que) ? EN[o.que] : undefined
  switch (name) {
    case 'buscar': return 'Buscando en la app…'
    case 'ver': return 'Leyendo los detalles…'
    case 'listar': return en ?? 'Revisando tus datos…'
    case 'sumar': return o.de === 'ventas' ? 'Sumando tus ventas…' : o.de === 'gastos' ? 'Sumando tus gastos…' : typeof o.de === 'string' && Object.hasOwn(EN, o.de) ? EN[o.de] : 'Sacando cuentas…'
    case 'cortes': return 'Acomodando las piezas…'
    case 'precios': return 'Buscando precios…'
    case 'cotizar_mueble': return 'Armando la cotización…'
    case 'cambiar_pendiente': case 'quitar_pendiente': return 'Corrigiendo…'
    case 'deshacer_ultimo': return 'Revisando lo último…'
    default: return 'Preparando lo que pediste…'
  }
}

const vivo = (p: Paso) => p.estado === 'pendiente' || p.estado === 'fallo' || p.estado === 'haciendo'
/** ¿Queda algo por confirmar? Si no, lo siguiente que se proponga va en otro lote. */
export const porConfirmar = (l: Lote | undefined): Paso[] => l?.pasos.filter(vivo) ?? []
const corto = (s: string, max = 400) => (s.length > max ? `${corta(s, max)}…` : s)
/** Un renglón por tarjeta viva, para que el asistente sepa qué hay en pantalla. */
export const renglonesVivos = (l: Lote | undefined): string[] =>
  porConfirmar(l).map((p) => corto(`${p.id}: ${sinPrivado(p.titulo)}: ${p.lineas.map(sinPrivado).join('; ')}${p.escoger ? ' (falta que la persona escoja cuál)' : ''}${p.error ? ` (no se pudo guardar: ${sinPrivado(p.error)})` : ''}`).replace(/\s+/g, ' '))
/** Lo que se le cuenta al asistente de algo que ya se guardó. */
export const hechoDe = (p: Paso): string => corto(`${p.id} guardado: ${nombreDePaso(p)}${p.creado ? ` (${p.creado.tipo} ${p.creado.id.slice(0, 8)})` : ''}`)

/** Lo que se lee en voz alta de las tarjetas recién puestas. */
export function vozDe(pasos: Paso[]): { title: string; lines: string[]; cierre?: string } | undefined {
  if (!pasos.length) return undefined
  if (pasos.length === 1) return { title: pasos[0].titulo, lines: pasos[0].lineas, ...(pasos[0].escoger ? { cierre: 'Escoge en la pantalla.' } : pasos[0].open && { cierre: 'Toca el botón para abrir.' }) }
  return { title: `Son ${pasos.length} cosas por confirmar`, lines: pasos.map((p) => (p.escoger ? `${p.titulo.replace(/ por confirmar$/, '')}: falta escoger` : nombreDePaso(p))), cierre: 'Revísalas y confirma en la pantalla.' }
}

/** Lo último de la plática que se ve, para que un hilo nuevo no empiece de cero. Empieza en la persona y termina en el asistente. */
export function siembra(messages: ChatMessage[], max = 8): MessageParam[] {
  const out: MessageParam[] = []
  for (const m of messages.slice(-max)) {
    // Lo que dijo la app puede llevar nombres guardados; lo que escribió la persona va como lo escribió.
    const text = corta(m.role === 'assistant' ? m.content.split('\n').map(sinPrivado).join('\n').trim() : m.content.trim(), 2_000)
    if (!text || (!out.length && m.role !== 'user')) continue
    const antes = out.at(-1)
    if (antes?.role === m.role) antes.content.push({ type: 'text', text })
    else out.push({ role: m.role, content: [{ type: 'text', text }] })
  }
  if (out.at(-1)?.role === 'user') out.pop()
  return out
}

export interface Pantalla {
  business: Business
  /** Donde se ponen las tarjetas: si ya no queda nada por confirmar, uno nuevo. */
  lote: () => Lote
  /** El que está en pantalla, con lo que ya se guardó: el que se puede deshacer. */
  enPantalla: () => Lote | undefined
  /** Se llama con cada cambio. `venta` y lo demás que no se guarda vienen en `preps`. */
  pon: (l: Lote, preps: Record<string, PreparadoLote>) => void
  /** Qué está haciendo, para enseñarlo mientras tanto. */
  paso: (texto: string) => void
  /** Arma el mueble; lo abre la pantalla al terminar. */
  cotiza: (input: unknown) => Promise<string>
  /** Abre la pregunta de deshacer. */
  preguntaDeshacer: () => void
}
const FALTA = 'Falta que la persona la confirme en la pantalla.'
const idDe = (x: unknown) => `a${String(x ?? '').replace(/\D/g, '')}`

/** `usa` para `correrTurno`. Nunca lanza. */
export function creaUsa(h: Pantalla): Correr['usa'] {
  return async (name, input) => {
    h.paso(progreso(name, input))
    const o = objeto(input)
    try {
      // Quién está en este momento, no quien estaba cuando se armó la pantalla.
      const actor = await currentActor(h.business.id)
      if (!actor) return { content: 'Nadie ha entrado con su PIN en este teléfono.', is_error: true }
      if (LEE.includes(name)) return await leer(h.business, actor, name, input)
      if (name === 'cotizar_mueble') return { content: await h.cotiza(input) }
      if (name === 'cambiar_pendiente') {
        const cambios = (Array.isArray(o.cambios) ? o.cambios : []).map(objeto).filter((c) => typeof c.campo === 'string').map((c) => ({ campo: String(c.campo), valor: String(c.valor ?? '') }))
        if (!cambios.length) return { content: 'Faltó decir qué cambia: manda campo y valor.', is_error: true }
        const r = await corregir(h.lote(), idDe(o.accion), cambios, h.business, actor)
        const todo = await repasar(r.lote, h.business, actor)
        h.pon(todo.lote, todo.preps)
        return { content: `Tarjeta ${r.paso.id} corregida: ${dice(r.paso)}` }
      }
      if (name === 'quitar_pendiente') {
        const ids = (Array.isArray(o.acciones) ? o.acciones : [o.acciones]).map(idDe)
        const antes = porConfirmar(h.lote()).map((p) => p.id as string)
        const van = ids.filter((id) => antes.includes(id))
        if (!van.length) return { content: `No hay ninguna tarjeta con ese número. ${antes.length ? `Por confirmar: ${antes.join(', ')}.` : 'No hay nada por confirmar.'}`, is_error: true }
        const r = await repasar(quitar(h.lote(), van), h.business, actor)
        h.pon(r.lote, r.preps)
        return { content: `Se quitó: ${van.join(', ')}. No se guardó nada.` }
      }
      if (name === 'deshacer_ultimo') {
        const l = h.enPantalla(), si = l ? porDeshacer(l).si : []
        if (!si.length) return { content: 'De lo último no hay nada que se pueda deshacer desde aquí. Se cambia o se borra en su pantalla.', is_error: true }
        h.preguntaDeshacer()
        return { content: `Ya se le pregunta en la pantalla si deshace: ${si.map((p) => sinPrivado(nombreDePaso(p))).join('; ')}. Todavía no se deshace nada: falta que toque el botón.` }
      }
      const type = name.replace(/^proponer_/, '')
      const accion: Suelta = { ...o, type }
      // Un tipo de cita que esta versión no conoce no debe tirar el encargo.
      if (type === 'cita' && !['medir', 'instalar', 'entregar', 'otro', 'recordatorio'].includes(String(o.tipo))) accion.tipo = 'otro'
      const r = await agregar(h.lote(), accion, h.business, actor)
      const todo = await repasar(r.lote, h.business, actor)
      h.pon(todo.lote, todo.preps)
      return { content: `Lista como ${r.paso.id}: ${dice(r.paso)}` }
    } catch (e) {
      // Puede citar un nombre guardado.
      return { content: sinPrivado(e instanceof Error ? e.message : 'No se pudo preparar.'), is_error: true }
    }
  }
}
/** Lleva nombres, notas y direcciones guardados: sin < ni >, y sin lo que nunca debe salir. */
const dice = (p: Paso) => corto(`${sinPrivado(p.titulo)}: ${p.lineas.map(sinPrivado).join('; ')}`, 1_200) + (p.escoger ? '. Hay más de uno: la persona escoge cuál en la pantalla.' : p.open ? '. La persona toca el botón para abrirlo; no se manda solo.' : `. ${FALTA}`)
