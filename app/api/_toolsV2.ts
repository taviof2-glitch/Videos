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
const num = (description: string): Propiedad => ({ type: 'number', description })
/** Lo que no cambia y lo que se quita, al corregir algo ya guardado. */
const IGUAL = 'Vacío si no cambia.', QUITA = 'Vacío si no cambia; un guion (-) para quitarlo.', MISMO = '-1 si no cambia.'
const PAGOS = ['', 'efectivo', 'transferencia', 'tarjeta', 'otro']
const limite: Propiedad = { type: 'integer', description: 'Cuántos renglones como mucho; 20 está bien casi siempre.' }

/** `opcionales`: los que no se mandan si no lo dijeron. */
function tool(name: string, description: string, properties: Record<string, Propiedad>, opcionales: Record<string, Propiedad> = {}): Anthropic.Tool {
  return { name, description, input_schema: { type: 'object', properties: { ...properties, ...opcionales }, required: Object.keys(properties), additionalProperties: false } }
}

const TIPOS = ['cliente', 'proveedor', 'cita', 'obra', 'cotizacion', 'venta', 'gasto', 'abono', 'producto', 'material', 'pedido', 'trabajador', 'nota', 'compra']
const DESDE = str('Primer día, AAAA-MM-DD; vacío si no importa.')
const HASTA = str('Último día, AAAA-MM-DD, incluido; vacío si no importa.')

const CONSULTAS: Anthropic.Tool[] = [
  tool('buscar', 'Busca por nombre, folio, teléfono o palabras en lo guardado en la app, aunque el nombre esté mal escrito o mal dictado. Úsala para saber quién o cuál es algo y sacar su id, y siempre antes de decir que algo no existe.', {
    texto: str('Lo que se busca, corto: «Lupita», «clóset recámara», «#12».'),
    tipos: { type: 'array', items: { type: 'string', enum: TIPOS }, description: 'En qué buscar; [] para buscar en todo.' },
    limite,
  }),
  tool('ver', 'Trae completo un solo registro: sus renglones, saldo, fechas, medidas, notas y estado. Úsala cuando ya tienes su id y el resumen o la lista no alcanza.', {
    tipo: lista(TIPOS, 'Qué es.'),
    id: str('Su id, corto (8 letras) o completo, tal como salió.'),
  }),
  tool('listar', 'Lista registros de un tipo, con filtro de estado y de fechas: la agenda de la semana, obras atrasadas, cotizaciones sin contestar, ventas de ayer, quién debe, qué material falta.', {
    que: lista(['citas', 'obras', 'cotizaciones', 'ventas', 'gastos', 'deudas', 'pagos', 'material', 'retazos', 'asistencia', 'pedidos', 'plan', 'papelera', 'notas', 'por_comprar'], 'deudas = quién debe y a quién se le debe. pagos = abonos y cobros recibidos o hechos. plan = qué obra toca cada día en el taller. papelera = lo borrado. notas = las medidas y apuntes de Notas. por_comprar = la lista que la gente apunta de lo que falta comprar.'),
    estado: str('Vacío para lo normal; en obras, cotizaciones y pedidos, vacío son solo los que siguen abiertos y «todas» trae también los terminados. Valores: citas pendientes, hechas, atrasadas, medir, instalar, entregar; obras en_curso, atrasadas, esta_semana, entregadas, por_cobrar, o la etapa; cotizaciones abiertas, por_vencer, vencidas, seguimiento, aceptadas, rechazadas, vendidas; ventas pagadas, fiadas; gastos pagados, credito; deudas clientes, proveedores, vencidas; pagos entraron, salieron, taller; material bajo, comprar; pedidos pendientes, pagados, cancelados; notas medidas, libres; por_comprar pendientes (lo normal), compradas, todas.'),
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
/** Pantallas que una app de antes no sabe abrir: solo se le ofrecen a la que avisa que las tiene (`pantallas: 1`). */
const NUEVAS = ['papelera', 'horas']
const PANTALLA = (toolsFor(true, true).find((t) => t.name === 'abrir_pantalla')!.input_schema.properties as Record<string, Propiedad>).pantalla

const AVISOS = (toolsFor(true, true).find((t) => t.name === 'proponer_cita')!.input_schema.properties as Record<string, Propiedad>).avisos_minutos

const PROPUESTAS: Anthropic.Tool[] = [
  ...toolsFor(true, true).map((t): Anthropic.Tool => ({
    name: t.name, description: t.description,
    input_schema: { ...t.input_schema, properties: { ...(t.input_schema.properties as Record<string, Propiedad>), ...AGREGADOS[t.name], ...(t.name === 'abrir_pantalla' && { pantalla: { ...PANTALLA, enum: [...PANTALLA.enum!, 'notas', 'mi_calendario', ...NUEVAS] } }) } },
  })),
  tool('proponer_nota', 'Prepara una nota nueva en Notas: las medidas que dictan en casa del cliente («puerta 80 por 2.10, muro 15») o cualquier apunte («Lupita quiere jaladera negra»). La app entiende las medidas y las pone en sus campos. Si la nota es de una cita, manda su id: si esa cita ya tiene nota, se le agrega. Para agregar algo a una nota que ya existe usa proponer_agregar_nota; para recordar algo un día, proponer_cita con recordatorio.', {
    texto: str('Lo que hay que anotar, con las palabras y los números tal como los dijeron, sin convertir ni acomodar medidas. No repitas aquí el cliente ni la dirección.'),
    cliente: str('De quién es, si lo dijeron; vacío si no. No se da de alta: solo se escribe su nombre.'),
    cliente_id: str('Su id, si lo tienes; vacío si no.'),
    direccion: str('Dirección, solo si la dijeron; vacío si no.'),
    cita_id: str('Id de la cita de esa visita, si la nota es de una; búscala antes. Vacío si no.'),
    libre: { type: 'boolean', description: 'true si pidieron dejarla como puro texto, sin separar las medidas; casi siempre false.' },
  }),
  tool('proponer_agregar_nota', 'Prepara agregar o corregir algo en una nota que ya está guardada: «agrégale a la nota de Lupita que el muro es de 15». La tarjeta enseña qué decía y cómo queda. Si la nota tiene varias piezas, nombra cada una como está en la nota y con su medida: «puerta baño 75 de ancho, puerta recámara 75 de ancho», no «la del baño» ni «la segunda»; si es otra pieza, dilo con «otra». El grueso del muro va junto a su puerta: «puerta baño muro 15». Una medida para una nota que ya tiene piezas se confirma tocando el botón, no con «sí». No sirve para una nota que sigue por confirmar: esa se corrige con cambiar_pendiente.', {
    nota: str('Cuál nota: el cliente o de qué es, como lo dijeron.'),
    nota_id: str('Su id, si lo tienes; vacío si no.'),
    texto: str('Solo lo nuevo, tal como lo dijeron: «muro 15», «quiere dos cajones».'),
  }),
  tool('proponer_compras', 'Prepara apuntar cosas en la lista «Por comprar»: «hay que comprar diez pijas y dos hojas de blanco», «se acabó el resistol», «faltan taquetes». Solo apunta; no es un gasto ni cambia las existencias.', {
    renglones: { type: 'array', items: { type: 'string' }, description: 'Una cosa por renglón, con su cantidad y como la dijeron: ["10 pijas de 2 pulgadas", "2 hojas blanco 15"]. No inventes cantidades.' },
    obra: str('La obra para la que es: su id, su folio (#n) o el cliente; vacío si no lo dijeron.'),
    proveedor: str('Con quién se compra, si lo dijeron; vacío si no.'),
    proveedor_id: str('Su id, si lo tienes; vacío si no.'),
  }),
  tool('proponer_marcar_compras', 'Prepara marcar renglones de «Por comprar» como ya comprados, regresarlos a lo que falta, o quitarlos de la lista. Para «ya compré todo» primero usa listar por_comprar y manda todos los ids.', {
    que: lista(['comprado', 'falta', 'quitar'], 'comprado = ya se compró. falta = se marcó por error y sigue faltando. quitar = ya no se necesita: se borra de la lista.'),
    cuales: { type: 'array', items: { type: 'string' }, description: 'Los ids de los renglones o, si no los tienes, sus palabras: ["pijas", "resistol"].' },
    gasto_aparte: { type: 'boolean', description: 'true solo si dijeron cuánto costó y en esta misma respuesta propones su gasto con proponer_gasto: así la lista no lo vuelve a preguntar.' },
  }),
  tool('proponer_cambiar_cita', 'Prepara mover o cambiar una cita que ya está guardada: «pasa la de Lupita al viernes a las 4». Manda solo lo que cambia y lo demás vacío. Los avisos se recorren solos con la cita. No sirve para una cita que sigue por confirmar: esa se corrige con cambiar_pendiente.', {
    cita: str('De quién o de qué es, como lo dijeron.'), cita_id: str('Id de la cita, de una consulta. Vacío si no lo tienes.'),
    tipo: lista(['', 'medir', 'instalar', 'entregar', 'otro', 'recordatorio'], 'Vacío si no cambia.'), fecha: str(`Día nuevo, AAAA-MM-DD. ${IGUAL}`), hora: str(`Hora nueva, HH:MM en 24 horas. ${QUITA}`),
    cliente: str(`Otro cliente. ${QUITA}`), cliente_id: str('Id del cliente nuevo.'), titulo: str(QUITA), direccion: str(QUITA), nota: str(`Solo para reemplazar o borrar toda la nota que tiene: cómo debe quedar completa. ${QUITA} Para sumarle algo usa nota_agregar.`),
  }, { nota_agregar: str('Lo nuevo que se le suma a la nota de la cita: «trae llave». Lo que ya decía se queda; no lo repitas.'), avisos_minutos: { ...AVISOS, description: 'Solo si piden otros avisos: minutos antes de la cita, por ejemplo [60]. No lo mandes si no lo dijeron.' } }),
  tool('proponer_corregir_venta', 'Prepara corregir una venta ya guardada: total, concepto, fecha, forma de pago, cliente, o si fue fiada. Si tiene factura, varios productos, viene de un pedido o su obra ya se empezó, la tarjeta lleva a la pantalla y dice por qué.', {
    venta: str('De quién, de qué o de cuánto es.'), venta_id: str('Id de la venta, de una consulta.'), monto: num(`Total nuevo en pesos. ${MISMO}`), concepto: str(IGUAL), fecha: str(`AAAA-MM-DD. ${IGUAL}`), metodo: lista(PAGOS, 'Vacío si no cambia.'),
    cliente: str(`Otro cliente. ${QUITA}`), cliente_id: str('Id del cliente nuevo.'), pago: lista(['', 'contado', 'fiado'], 'Vacío si no cambia.'), vence: str(`Fecha límite de lo fiado, AAAA-MM-DD. ${QUITA}`),
  }),
  tool('proponer_corregir_gasto', 'Prepara corregir un gasto ya guardado. Lo que nació en una compra o en nómina se corrige ahí: la tarjeta lleva a esa pantalla.', {
    gasto: str('De qué, de quién o de cuánto es.'), gasto_id: str('Id del gasto, de una consulta.'), monto: num(`Monto nuevo en pesos. ${MISMO}`), concepto: str(QUITA), fecha: str(`AAAA-MM-DD. ${IGUAL}`), metodo: lista(PAGOS, 'Vacío si no cambia.'),
    categoria: str(`De las que ya existen. ${QUITA}`), proveedor: str(`Otro proveedor. ${QUITA}`), proveedor_id: str('Id del proveedor nuevo.'), obra: str(`A qué obra se le carga: su id, su número o el cliente. ${QUITA}`),
    pago: lista(['', 'contado', 'credito'], 'Vacío si no cambia.'), vence: str(`Fecha límite del crédito, AAAA-MM-DD. ${QUITA}`),
  }),
  tool('proponer_corregir_abono', 'Prepara corregir un abono de un cliente o un pago a un proveedor: de cuánto fue, qué día o cómo pagaron. La tarjeta dice cómo queda el saldo.', {
    abono: str('De quién o de cuánto es.'), abono_id: str('Id del abono, de listar abonos.'), monto: num(`Monto nuevo en pesos. ${MISMO}`), fecha: str(`AAAA-MM-DD. ${IGUAL}`), metodo: lista(PAGOS, 'Vacío si no cambia.'),
  }),
  tool('proponer_cambiar_cotizacion', 'Prepara cambiar los datos de una cotización ya guardada: título, cliente, hasta cuándo vale, anticipo y notas. Sus renglones y precios se cambian en la pantalla.', {
    cotizacion: str('De quién es o su número.'), cotizacion_id: str('Id de la cotización.'), titulo: str(QUITA), cliente: str(`Otro cliente. ${IGUAL}`), cliente_id: str('Id del cliente nuevo.'),
    vence: str(`Hasta qué día vale, AAAA-MM-DD. ${IGUAL}`), anticipo: num(`Anticipo en pesos. ${MISMO}`), notas: str(`Solo para reemplazar o borrar todas sus notas: cómo deben quedar completas. ${QUITA} Para sumarles algo usa notas_agregar.`),
  }, { notas_agregar: str('Lo nuevo que se le suma a sus notas. Lo que ya decían se queda; no lo repitas.') }),
  tool('proponer_borrar', 'Prepara borrar un registro ya guardado. Solo si lo pidieron claro. Va a la Papelera, menos los abonos, que no se recuperan. Si no se puede (tiene factura, abonos, saldo o su obra ya se empezó), la tarjeta dice por qué. Para quitar una tarjeta sin confirmar es quitar_pendiente.', {
    que: lista(['cita', 'venta', 'gasto', 'abono', 'cotizacion', 'cliente', 'proveedor', 'producto', 'nota'], 'Qué se borra.'), cual: str('De quién, de qué o de cuánto es, como lo dijeron.'), id: str('Su id, de una consulta.'),
  }),
  tool('proponer_recuperar', 'Prepara regresar algo de la Papelera a como estaba. Primero búscalo con listar papelera.', { cual: str('Qué es, como lo dijeron.'), id: str('Su id, de listar papelera.') }),
  tool('proponer_asistencia', 'Prepara anotar en «Horas del equipo» a qué hora entró o salió alguien, corregir su turno, o decir que faltó. «Ya llegó Beto» es entrada sin hora; «Beto trabajó ayer de 8 a 6» es turno. Lo que cambie lo que se le paga se confirma con el dedo.', {
    trabajador: str('A quién.'), trabajador_id: str('Su id, de listar trabajadores.'), que: lista(['entrada', 'salida', 'falta', 'turno'], 'entrada o salida de hoy; turno: el día completo, nuevo o corregido; falta: no vino.'),
    dia: str('AAAA-MM-DD. Vacío: hoy.'), hora: str('Hora de entrada, HH:MM en 24 horas; con que «salida», a qué hora salió. Vacía si es en este momento, o si en un turno no cambia.'), hora_salida: str('En turno: a qué hora salió, HH:MM. Vacía si no cambia.'),
    comida_min: num('Minutos de comida que se descuentan, en turno o en salida; -1 si no lo dijeron.'), turno_id: str('Vacío; se llena al escoger en la tarjeta.'),
  }),
  tool('proponer_pago_semana', 'Prepara el pago de la semana (la raya) de un trabajador por las horas anotadas en «Horas del equipo». El monto lo saca la app: no lo calcules. Si le pagan una cantidad acordada, sin horas, es proponer_gasto o proponer_pago_taller.', {
    trabajador: str('A quién.'), trabajador_id: str('Su id, de listar trabajadores.'), semana: str('Un día de esa semana, AAAA-MM-DD. Vacío: esta semana.'), metodo: lista(['efectivo', 'transferencia', 'tarjeta', 'otro'], 'Cómo se le paga; efectivo si no dicen.'),
  }),
  tool('cambiar_pendiente', 'Corrige una tarjeta que todavía no se confirma (las de <por_confirmar>), cuando la persona se corrige: «no, mejor el viernes», «eran 600». Cambia solo lo que dijo y deja lo demás. Para cambiar los productos o renglones de una venta o cotización, usa quitar_pendiente y propón otra completa. No sirve para lo ya guardado.', {
    accion: str('El número de la tarjeta: a1, a2…'),
    cambios: {
      type: 'array', description: 'Qué cambia.',
      items: { type: 'object', properties: { campo: str('El nombre del campo, igual que en la herramienta con que se propuso: fecha, hora, monto, cliente…'), valor: str('El valor nuevo, como texto: «2026-12-25», «600». Un guion (-) para dejarlo vacío. En renglones o cuales, todos separados por punto y coma.') }, required: ['campo', 'valor'], additionalProperties: false },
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
  proponer_corregir_venta: 'void', proponer_corregir_gasto: 'expenses', proponer_corregir_abono: 'void',
  proponer_recuperar: 'owner', proponer_asistencia: 'owner', proponer_pago_semana: 'owner',
  proponer_meta_mes: 'balance', proponer_precio_linea: 'owner',
}

/** Las que se le ofrecen a quien pregunta, siempre en el mismo orden. Es para no ofrecer de más: el permiso se revisa en el teléfono. */
export const toolsV2 = (puede: readonly Puede[], pantallas = true): Anthropic.Tool[] =>
  TODAS.filter((t) => !PIDE[t.name] || puede.includes('owner') || puede.includes(PIDE[t.name])).map((t) => {
    if (pantallas || t.name !== 'abrir_pantalla') return t
    const props = t.input_schema.properties as Record<string, Propiedad>
    return { ...t, input_schema: { ...t.input_schema, properties: { ...props, pantalla: { ...props.pantalla, enum: props.pantalla.enum!.filter((x) => !NUEVAS.includes(String(x))) } } } }
  })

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
    // Qué se borra o qué se anota de alguien no se supone: sin eso, la propuesta se regresa con su error.
    if (k === 'que' && ['proponer_borrar', 'proponer_asistencia', 'proponer_marcar_compras'].includes(name)) continue
    const p = props[k]
    out[k] = p.enum ? (p.enum.includes('') ? '' : p.enum[0])
      : p.type === 'number' || p.type === 'integer' ? (/-1/.test(p.description ?? '') ? -1 : 0)
        : p.type === 'boolean' ? false : p.type === 'array' ? [] : p.type === 'object' ? {} : ''
  }
  return out
}
