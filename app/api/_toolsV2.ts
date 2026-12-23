// Herramientas del asistente nuevo (`v: 2`): consultas que corren en el teléfono y propuestas que la persona confirma.
// Las de siempre salen de `_tools.ts`, que no se toca: lo usan las apps sin actualizar.
// Ninguna va en estricto: con tantas, la API rechaza la petición por tamaño. El teléfono completa y revisa lo que llega.
// Para agregar una: ponla en `CONSULTAS` o `PROPUESTAS`; si pide permiso, en `PIDE`. Cambia `pv` y los hilos empiezan de nuevo solos.
import type Anthropic from '@anthropic-ai/sdk'
import { toolsFor } from './_tools.js'

export type Puede = 'balance' | 'expenses' | 'inventory' | 'void' | 'owner'
export const PUEDE: readonly Puede[] = ['balance', 'expenses', 'inventory', 'void', 'owner']

type Propiedad = { type?: string; description?: string; enum?: unknown[]; [k: string]: unknown }
const str = (description: string): Propiedad => ({ type: 'string', description })
const lista = (valores: string[], description: string): Propiedad => ({ type: 'string', enum: valores, description })
const limite: Propiedad = { type: 'integer', description: 'Cuántos renglones como mucho; 20 está bien casi siempre.' }

function tool(name: string, description: string, properties: Record<string, Propiedad>): Anthropic.Tool {
  return { name, description, input_schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } }
}

const TIPOS = ['cliente', 'proveedor', 'cita', 'obra', 'cotizacion', 'venta', 'gasto', 'abono', 'producto', 'material', 'pedido', 'trabajador']
const DESDE = str('Primer día, AAAA-MM-DD; vacío si no importa.')
const HASTA = str('Último día, AAAA-MM-DD, incluido; vacío si no importa.')

const CONSULTAS: Anthropic.Tool[] = [
  tool('buscar', 'Busca por nombre, folio, teléfono o palabras en lo guardado en la app, aunque el nombre esté mal escrito o mal dictado. Úsala para saber quién o cuál es algo y sacar su id, y siempre antes de decir que algo no existe.', {
    texto: str('Lo que se busca, corto: «Lupita», «clóset recámara», «#12».'),
    tipos: { type: 'array', items: { type: 'string', enum: TIPOS }, description: 'En qué buscar; [] para buscar en todo.' },
    limite,
  }),
  tool('ver', 'Trae completo un solo registro: sus renglones, saldo, fechas, notas y estado. Úsala cuando ya tienes su id y el resumen o la lista no alcanza.', {
    tipo: lista(TIPOS, 'Qué es.'),
    id: str('Su id, corto (8 letras) o completo, tal como salió.'),
  }),
  tool('listar', 'Lista registros de un tipo, con filtro de estado y de fechas: la agenda de la semana, obras atrasadas, cotizaciones sin contestar, ventas de ayer, quién debe, qué material falta.', {
    que: lista(['citas', 'obras', 'cotizaciones', 'ventas', 'gastos', 'deudas', 'pagos', 'material', 'retazos', 'asistencia', 'pedidos', 'plan', 'papelera'], 'deudas = quién debe y a quién se le debe. pagos = abonos y cobros recibidos o hechos. plan = qué obra toca cada día en el taller. papelera = lo borrado.'),
    estado: str('Vacío para lo normal; en obras, cotizaciones y pedidos, vacío son solo los que siguen abiertos y «todas» trae también los terminados. Valores: citas pendientes, hechas, atrasadas, medir, instalar, entregar; obras en_curso, atrasadas, esta_semana, entregadas, por_cobrar, o la etapa; cotizaciones abiertas, por_vencer, vencidas, seguimiento, aceptadas, rechazadas, vendidas; ventas pagadas, fiadas; gastos pagados, credito; deudas clientes, proveedores, vencidas; pagos entraron, salieron, taller; material bajo, comprar; pedidos pendientes, pagados, cancelados.'),
    desde: DESDE, hasta: HASTA,
    texto: str('Solo los que tengan estas palabras: un cliente, «gasolina», un color o material; vacío para todos.'),
    limite,
  }),
  tool('sumar', 'Suma dinero de un periodo con las mismas cuentas de la app. Úsala para todo total por fechas, cliente o categoría: no sumes tú los renglones de una lista, que puede venir recortada.', {
    de: lista(['ventas', 'gastos', 'cobros', 'ganancia'], 'ventas = lo vendido, aunque no esté pagado. cobros = el dinero que sí entró. ganancia = lo cobrado menos lo gastado en el periodo; aparte dice lo que dejaron las obras.'),
    desde: DESDE, hasta: HASTA,
    agrupar: lista(['', 'dia', 'mes', 'cliente', 'categoria'], 'Cómo separarlo; vacío para un solo total.'),
    texto: str('Solo lo que tenga estas palabras (un cliente, «gasolina»); vacío para todo.'),
  }),
  tool('cortes', 'Las piezas y el acomodo en hojas de una obra: cuántas hojas lleva, qué se corta y qué falta. Tarda un poco: úsala solo si preguntan por cortes, piezas u hojas de esa obra.', {
    obra_id: str('Id de la obra. Si solo tienes el nombre, primero búscala.'),
  }),
  tool('precios', 'Los precios y costos del taller: material, hojas, herrajes, mano de obra y productos del inventario. No calcula lo que cuesta un mueble: para eso es cotizar_mueble.', {
    texto: str('De qué: «melamina blanca», «bisagra», «parota».'),
  }),
]

const FECHA_DINERO = str('Día en que pasó, AAAA-MM-DD, si no fue hoy («ayer pagué…»). No la mandes si fue hoy; nunca una fecha futura.')
/** Lo que la app ya sabe recibir en las de siempre y las apps viejas no. No es obligatorio. */
const AGREGADOS: Record<string, Record<string, Propiedad>> = {
  proponer_gasto: { fecha: FECHA_DINERO, obra: str('La obra para la que se compró: su id, su folio (#n) o el cliente. No lo mandes si no lo dijeron.') },
  proponer_abono: { fecha: FECHA_DINERO },
  proponer_venta: { fecha: FECHA_DINERO, vence: str('Solo si es fiada y dijeron para cuándo paga: AAAA-MM-DD. No la mandes si no lo dijeron.') },
}

/** Las pantallas de siempre; las nuevas no se le ofrecen al asistente de antes, que sus apps no las traen. */
const PANTALLA = (toolsFor(true, true).find((t) => t.name === 'abrir_pantalla')!.input_schema.properties as Record<string, Propiedad>).pantalla

const PROPUESTAS: Anthropic.Tool[] = [
  ...toolsFor(true, true).map((t): Anthropic.Tool => ({
    name: t.name, description: t.description,
    input_schema: { ...t.input_schema, properties: { ...(t.input_schema.properties as Record<string, Propiedad>), ...AGREGADOS[t.name], ...(t.name === 'abrir_pantalla' && { pantalla: { ...PANTALLA, enum: [...PANTALLA.enum!, 'notas', 'mi_calendario'] } }) } },
  })),
  tool('cambiar_pendiente', 'Corrige una tarjeta que todavía no se confirma (las de <por_confirmar>), cuando la persona se corrige: «no, mejor el viernes», «eran 600». Cambia solo lo que dijo y deja lo demás. Para cambiar los productos o renglones de una venta o cotización, usa quitar_pendiente y propón otra completa. No sirve para lo ya guardado.', {
    accion: str('El número de la tarjeta: a1, a2…'),
    cambios: {
      type: 'array', description: 'Qué cambia.',
      items: { type: 'object', properties: { campo: str('El nombre del campo, igual que en la herramienta con que se propuso: fecha, hora, monto, cliente…'), valor: str('El valor nuevo, como texto: «2026-12-25», «600». Un guion (-) para dejarlo vacío.') }, required: ['campo', 'valor'], additionalProperties: false },
    },
  }),
  tool('quitar_pendiente', 'Quita tarjetas que todavía no se confirman, cuando la persona se arrepiente: «ese no», «olvida lo del gasto». No borra nada guardado.', {
    acciones: { type: 'array', items: { type: 'string' }, description: 'Los números de las tarjetas: ["a1"].' },
  }),
  tool('deshacer_ultimo', 'Le pregunta en pantalla a la persona si deshace lo último que confirmó en esta plática: «deshaz eso», «me equivoqué, quítalo». No deshace nada por sí sola, y no sirve para cosas de antes ni hechas en otra pantalla.', {}),
]

const TODAS = [...CONSULTAS, ...PROPUESTAS]
export const CONSULTA_NAMES: ReadonlySet<string> = new Set(CONSULTAS.map((t) => t.name))
export const NAMES_V2: ReadonlySet<string> = new Set(TODAS.map((t) => t.name))

/** El permiso sin el que no se ofrece. Lo que depende de los datos (abono a proveedor, liquidar) lo revisa el teléfono. */
const PIDE: Record<string, Puede> = {
  proponer_gasto: 'expenses', proponer_pago_taller: 'expenses',
  proponer_producto: 'inventory', proponer_material: 'inventory', proponer_retazo: 'inventory',
  proponer_meta_mes: 'balance', proponer_precio_linea: 'owner',
}

/** Las que se le ofrecen a quien pregunta, siempre en el mismo orden. Es para no ofrecer de más: el permiso se revisa en el teléfono. */
export const toolsV2 = (puede: readonly Puede[]): Anthropic.Tool[] => TODAS.filter((t) => !PIDE[t.name] || puede.includes('owner') || puede.includes(PIDE[t.name]))

/**
 * Los campos obligatorios que el modelo no mandó: texto vacío, -1 donde «-1 para no cambiarlo», 0, false o [].
 * Los que no son obligatorios se quedan sin poner: ahí que falte significa algo. No cambia `input`.
 */
export function completar(name: string, input: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = input && typeof input === 'object' && !Array.isArray(input) ? { ...input } : {}
  const forma = TODAS.find((t) => t.name === name)?.input_schema
  const props = (forma?.properties ?? {}) as Record<string, Propiedad>
  for (const k of (forma?.required ?? []) as string[]) {
    if (out[k] !== undefined && out[k] !== null) continue
    const p = props[k]
    out[k] = p.enum ? (p.enum.includes('') ? '' : p.enum[0])
      : p.type === 'number' || p.type === 'integer' ? (/-1/.test(p.description ?? '') ? -1 : 0)
        : p.type === 'boolean' ? false : p.type === 'array' ? [] : p.type === 'object' ? {} : ''
  }
  return out
}
