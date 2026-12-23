// Acciones que el asistente puede preparar. Ninguna se guarda en el servidor: la app las muestra y solo las hace si la persona confirma.
import type Anthropic from '@anthropic-ai/sdk'

const str = (description: string) => ({ type: 'string', description })
const num = (description: string) => ({ type: 'number', description })
const metodo = { type: 'string', enum: ['efectivo', 'transferencia', 'tarjeta', 'otro'] }

// Modo estricto en las acciones de siempre (como antes). Las nuevas van sin estricto: con todas en estricto la API
// rechaza la petición («compiled grammar is too large»). A las no estrictas fillDefaults les completa lo que falte.
const STRICT = new Set(['proponer_venta', 'proponer_gasto', 'proponer_abono', 'proponer_cotizacion', 'proponer_estado_cotizacion', 'proponer_pago_taller', 'proponer_producto', 'proponer_contacto'])

function tool(name: string, description: string, properties: Record<string, unknown>): Anthropic.Tool {
  return { name, description, ...(STRICT.has(name) && { strict: true }), input_schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } }
}

export const TOOLS: Anthropic.Tool[] = [
  tool('proponer_venta', 'Prepara una venta. Úsala cuando pidan registrar o agregar una venta y ya sepas cliente (o que es sin cliente), qué se vendió, cantidad y precio. Las ventas fiadas necesitan cliente.', {
    cliente: str('Nombre del cliente; vacío si es venta de mostrador sin cliente.'),
    cliente_id: str('El id corto del cliente si ya existe en el resumen; vacío si es nuevo.'),
    telefono: str('Teléfono del cliente nuevo si lo dieron; vacío si no.'),
    productos: {
      type: 'array',
      items: {
        type: 'object',
        properties: { nombre: { type: 'string' }, producto_id: str('Id corto si ya existe; vacío si es nuevo.'), cantidad: { type: 'number' }, precio: num('Precio por pieza en pesos.'), medidas: str('Medidas o detalles; vacío si no.') },
        required: ['nombre', 'producto_id', 'cantidad', 'precio', 'medidas'],
        additionalProperties: false,
      },
    },
    pago: { type: 'string', enum: ['contado', 'fiado'] },
    metodo,
    anticipo: num('Anticipo en pesos si es fiado; 0 si no.'),
    encargo: { type: 'boolean', description: 'true si es un trabajo por encargo que falta hacer o entregar (se sigue en Obras).' },
  }),
  tool('proponer_gasto', 'Prepara un gasto del negocio (material, renta, gasolina, sueldo, etc.).', {
    concepto: str('Qué se pagó.'),
    monto: num('Monto en pesos.'),
    categoria: str('Categoría del gasto (de la lista del resumen si cabe); vacío si no aplica.'),
    proveedor: str('Proveedor; vacío si no hay.'),
    proveedor_id: str('Id corto del proveedor si ya existe; vacío si es nuevo o no hay.'),
    pago: { type: 'string', enum: ['contado', 'credito'] },
    metodo,
  }),
  tool('proponer_abono', 'Prepara un abono: lo que pagó un cliente de lo que debe, o lo que se le pagó a un proveedor.', {
    nombre: str('Nombre del cliente o proveedor.'),
    contacto_id: str('Id corto si está en el resumen; vacío si no.'),
    de: { type: 'string', enum: ['cliente', 'proveedor'] },
    monto: num('Monto en pesos.'),
    metodo,
  }),
  tool('proponer_cotizacion', 'Prepara una cotización nueva para un cliente.', {
    cliente: str('Nombre del cliente.'),
    cliente_id: str('Id corto si ya existe; vacío si es nuevo.'),
    telefono: str('Teléfono del cliente nuevo; vacío si no.'),
    titulo: str('Título corto, p. ej. «Cocina integral».'),
    lineas: {
      type: 'array',
      items: {
        type: 'object',
        properties: { nombre: { type: 'string' }, producto_id: str('Id corto si es un producto del inventario; vacío si no.'), cantidad: { type: 'number' }, precio: num('Precio por pieza en pesos.') },
        required: ['nombre', 'producto_id', 'cantidad', 'precio'],
        additionalProperties: false,
      },
    },
    anticipo: num('Anticipo que se pide en pesos; 0 si no.'),
    iva: { type: 'boolean', description: 'true si lleva IVA.' },
    vigencia_dias: num('Días de vigencia; 15 si no dicen.'),
  }),
  tool('proponer_estado_cotizacion', 'Cambia una cotización existente: marcarla aceptada o rechazada, o pasarla a obra (deja su venta por cobrar).', {
    numero: num('El número de la cotización (#n del resumen).'),
    estado: { type: 'string', enum: ['aceptada', 'rechazada', 'obra'] },
  }),
  tool('proponer_obra', 'Cambia una obra del taller: su etapa, fecha de entrega, nota, marcar que ya la liquidaron, o anotar un cambio que pidió el cliente a media obra (con su precio).', {
    referencia: str('Cómo identificarla: folio (#n), cliente o título, tal como viene en el resumen.'),
    etapa: { type: 'string', enum: ['', 'anticipo', 'material', 'corte', 'armado', 'listo', 'instalado', 'liquidado'], description: 'Nueva etapa; vacío para no cambiarla. anticipo = pedido recibido.' },
    fecha_entrega: str('Nueva fecha AAAA-MM-DD; vacío para no cambiarla.'),
    nota: str('Nota nueva; vacío para no cambiarla.'),
    liquidado: { type: 'string', enum: ['', 'si', 'no'], description: 'si = ya pagó todo (anota el cobro de lo que faltaba como venta o abono); vacío para no cambiarlo.' },
    horas_reales: num('Horas de trabajo reales que llevó la obra; -1 para no cambiarlas.'),
    material_real: num('Lo que costó de verdad el material en pesos; -1 para no cambiarlo.'),
    cambio: str('Si el cliente pidió un cambio a media obra: qué cambio (p. ej. «dos cajones más»); vacío si no.'),
    cambio_monto: num('Cuánto se cobra de más por ese cambio, en pesos; 0 si no cuesta o no hay cambio.'),
  }),
  tool('proponer_pago_taller', 'Registra un pago habitual del taller (renta, luz, sueldos…) de la lista del resumen.', {
    nombre: str('Nombre del pago habitual tal como viene en el resumen.'),
    monto: num('Monto pagado en pesos.'),
    metodo,
  }),
  tool('proponer_producto', 'Crea un producto del inventario o cambia uno existente (precio, costo, existencias, sobre pedido).', {
    nombre: { type: 'string' },
    producto_id: str('Id corto si ya existe; vacío si es nuevo.'),
    precio: num('Precio de venta en pesos; -1 para no cambiarlo.'),
    costo: num('Costo en pesos; -1 para no cambiarlo.'),
    existencias: num('Cantidad disponible; -1 para no cambiarla.'),
    sobre_pedido: { type: 'string', enum: ['', 'si', 'no'], description: 'si = se fabrica sobre pedido (sin existencias); vacío para no cambiarlo.' },
    descripcion: str('Medidas o descripción; vacío para no cambiarla.'),
  }),
  tool('proponer_contacto', 'Crea un cliente o proveedor, o cambia su teléfono.', {
    nombre: { type: 'string' },
    contacto_id: str('Id corto si ya existe; vacío si es nuevo.'),
    tipo: { type: 'string', enum: ['cliente', 'proveedor'] },
    telefono: str('Teléfono; vacío para no cambiarlo.'),
  }),
  tool('proponer_cita', 'Agenda una cita: ir a medir, instalar, entregar u otra.', {
    tipo: { type: 'string', enum: ['medir', 'instalar', 'entregar', 'otro'] },
    fecha: str('Día AAAA-MM-DD (calcula «mañana», «el jueves», etc. con la fecha de <ahora>).'),
    hora: str('Hora HH:MM en 24 h; vacío si no dijeron.'),
    cliente: str('Nombre del cliente; vacío si no es un cliente.'),
    cliente_id: str('Id corto si ya existe; vacío si no.'),
    titulo: str('Qué se va a hacer, p. ej. «Closet de recámara».'),
    direccion: str('Dirección; vacío si no la dieron (se usa la del cliente si la tiene).'),
    nota: str('Nota; vacío si no hay.'),
  }),
  tool('proponer_estado_cita', 'Marca una cita de la agenda como hecha o la desmarca.', {
    cita_id: str('El id corto de la cita del resumen (lo que va después de «cita»).'),
    hecha: { type: 'boolean' },
  }),
  tool('proponer_material', 'Cambia el material del taller (hojas, bisagras, correderas…): sumar o restar existencias, fijar existencia o mínimo, o darlo de alta.', {
    nombre: str('Nombre del material tal como viene en el resumen, o el nuevo.'),
    cambio: num('Cuánto sumar (positivo) o restar (negativo) a la existencia; 0 si no.'),
    existencia: num('Existencia exacta a poner; -1 para no fijarla.'),
    minimo: num('Mínimo para avisar que hay que comprar; -1 para no cambiarlo.'),
    unidad: str('hojas, piezas, pares, metros, litros o cajas; vacío para no cambiarla.'),
  }),
  tool('proponer_retazo', 'Guarda un sobrante (retazo) en la retacera.', {
    largo_mm: num('Largo en milímetros.'),
    ancho_mm: num('Ancho en milímetros.'),
    grosor_mm: num('Grosor en mm (16, 15, 18, 3…).'),
    color: str('Color o acabado, p. ej. «Blanco».'),
    tipo: { type: 'string', enum: ['tablero', 'fondo'] },
  }),
  tool('proponer_mensaje', 'Prepara un mensaje de WhatsApp para un cliente o proveedor (recordar saldo, confirmar cita, seguimiento de cotización, pedir reseña, campaña…). Se abre WhatsApp con el texto solo cuando la persona toca el botón.', {
    nombre: str('A quién va.'),
    contacto_id: str('Id corto si está en el resumen; vacío si no.'),
    telefono: str('Teléfono si lo dieron y no está guardado; vacío si no.'),
    texto: str('El mensaje completo, cordial y corto.'),
  }),
  tool('abrir_pantalla', 'Lleva a una pantalla de la app cuando lo que piden se hace mejor ahí (ver la ruta del día, lista para instalar, campañas, despiece, retacera, vista 3D, galería, corte, estadísticas, respaldos, datos del negocio, etc.).', {
    pantalla: { type: 'string', enum: ['inicio', 'agenda', 'obras', 'cotizaciones', 'cotizador', 'material', 'campanas', 'galeria', 'corte', 'estadisticas', 'pedidos', 'clientes', 'proveedores', 'inventario', 'compras', 'pagos', 'deudas', 'negocio', 'mas', 'catalogo', 'balance', 'cuenta', 'plan', 'buscar', 'material_necesario', 'herramientas', 'casa', 'disenar', 'cocina3d', 'cortes', 'plano', 'plano_casa', 'mi_dinero'] },
    motivo: str('Qué va a encontrar ahí, en una frase.'),
  }),
  tool('proponer_meta_mes', 'Pone o cambia la meta de ventas del mes.', { monto: num('Meta en pesos; 0 para quitarla.') }),
  tool('proponer_precio_linea', 'Cambia el precio por metro de un mueble en el cotizador en línea para clientes.', {
    tipo: { type: 'string', enum: ['closet', 'cocina', 'tv', 'librero', 'bano', 'escritorio'] },
    precio_por_metro: num('Precio por metro en pesos.'),
  }),
]

/** Cotizar un mueble: solo dice qué se entendió; medidas, reparto y precio los hace la app. Sin estricto (`STRICT`): su forma ya es grande. */
const COTIZAR: Anthropic.Tool = {
  name: 'cotizar_mueble',
  description: 'Arma en el Cotizador uno o varios muebles, servicios o productos del inventario, o cambia el que está en pantalla. Úsala siempre que pidan cotizar, armar, agregar o cambiar un mueble, o pregunten cuánto cuesta uno. Tú solo dices qué se entendió, con las palabras y los números tal como se dijeron: la app convierte unidades, reparte cajones y puertas y calcula el precio. Nunca mandes ni digas un precio.',
  input_schema: {
    type: 'object',
    properties: {
      accion: { type: 'string', enum: ['nuevo', 'agregar', 'cambiar', 'preguntar_precio', 'no_es_cotizacion'], description: 'nuevo: otra cotización. agregar: «también», «agrégale otro mueble» a la que está en pantalla. cambiar: «el mismo pero…», «ahora de…», «quítale un cajón», «al buró ponle…» sobre lo que hay en <en_pantalla>; también «la misma pero para Beto» (con el cliente y sin cambios). preguntar_precio: solo quieren saber cuánto cuesta, sin pedir la cotización.' },
      muebles: {
        type: 'array', description: 'Vacío con accion cambiar, salvo que pidan poner otro mueble en lugar del de pantalla.',
        items: {
          type: 'object',
          properties: {
            clave: str('La clave exacta de la lista «Claves para cotizar» del resumen (o prod_ y el id corto de un producto del inventario).'), cantidad: num('Cuántos iguales; 1 si no lo dicen.'),
            datos: {
              type: 'array', description: 'Solo lo que se dijo. Lo que no se dijo, no se manda.',
              items: { type: 'object', properties: { campo: str('Campo de esa clave.'), valor: num('El número tal como se dijo, sin convertir: 2.40, 45, 6. Cajones y puertas: el total del mueble. Opciones: el número de la opción (0 no, 1 sí).'), unidad: { type: 'string', enum: ['mm', 'cm', 'm', 'pulgada', 'pieza', 'sin_unidad'], description: 'La que se dijo; sin_unidad si no la dijeron.' }, dicho: str('Las palabras exactas.') }, required: ['campo', 'valor', 'unidad', 'dicho'], additionalProperties: false },
            },
            color: str('Color; vacío si no.'), material: str('Material; vacío si no.'), detalles: { type: 'array', items: { type: 'string' }, description: 'Lo demás que pidió y no es un campo.' },
          },
          required: ['clave', 'cantidad', 'datos', 'color', 'material', 'detalles'], additionalProperties: false,
        },
      },
      cambios: {
        type: 'array', description: 'Solo con accion cambiar: qué se mueve, de uno solo de los muebles de <en_pantalla>.',
        items: { type: 'object', properties: { mueble: num('El número que trae en <en_pantalla>: 0 es el que se está armando; 1, 2… los otros productos de la cotización. Si nombran uno («al buró ponle 60»), el número de ese, no 0.'), campo: str('Campo, o color, material, cantidad.'), op: { type: 'string', enum: ['poner', 'sumar', 'quitar'], description: 'poner: queda en ese valor. sumar o quitar: se le mueve ese tanto.' }, valor: num('El número tal como se dijo.'), unidad: { type: 'string', enum: ['mm', 'cm', 'm', 'pulgada', 'pieza', 'sin_unidad'] }, texto: str('Para color o material.') }, required: ['mueble', 'campo', 'op'], additionalProperties: false },
      },
      falta: { type: 'array', items: { type: 'string' }, description: 'Como mucho 2 campos sin los que el precio no sirve (por ejemplo forma en una cocina, puertas en un clóset). Vacío si con lo dicho alcanza.' },
      cliente: {
        type: 'object', description: 'Solo lo que se dijo del cliente.',
        properties: { nombre: { type: 'string' }, telefono: { type: 'string' }, cuando: str('Para cuándo, con sus palabras.'), fecha: str('AAAA-MM-DD si se puede sacar con la fecha de <ahora>.'), direccion: { type: 'string' }, resumen: { type: 'string' }, km: num('Kilómetros de ida, solo si los dijeron.') }, additionalProperties: false,
      },
    },
    required: ['accion', 'muebles', 'cambios', 'falta', 'cliente'], additionalProperties: false,
  },
}

// La cita para la app que ya sabe de recordatorios y avisos. Una app sin actualizar no conoce ese tipo y su Agenda falla.
// Sin estricto, como la de siempre: así no crece la gramática. `avisos_minutos` no es obligatorio: si falta, van los de siempre.
const CITA = TOOLS.find((t) => t.name === 'proponer_cita')!
const CITA_CON_AVISOS: Anthropic.Tool = {
  ...CITA,
  description: 'Agenda una cita (ir a medir, instalar, entregar u otra) o un recordatorio («recuérdame…», «ponme una alarma»). El aviso suena solo si la persona lo agrega a su calendario con el botón «Agregar con alarma», que sale al guardar: no digas que la alarma ya quedó puesta. Si es para hoy, no dijeron hora y ya pasaron las 8:00, pregunta a qué hora avisar antes de usarla.',
  input_schema: {
    ...CITA.input_schema,
    properties: {
      ...(CITA.input_schema.properties as Record<string, unknown>),
      tipo: { type: 'string', enum: ['medir', 'instalar', 'entregar', 'otro', 'recordatorio'], description: 'recordatorio = algo que la persona no quiere olvidar; lo que hay que recordar va en titulo.' },
      avisos_minutos: { type: 'array', items: { type: 'integer' }, description: 'Cuántos minutos antes avisar, máximo 5: 0 = a la hora, 60 = una hora antes, 1440 = un día antes. Sin hora se cuentan desde las 8:00. No lo mandes si no dijeron cuándo avisar; [] solo si no quieren aviso.' },
    },
  },
}

// Con qué pagaron al liquidar una obra. Va con la misma señal: una app sin actualizar no lo lee y lo anotaría en efectivo.
const OBRA = TOOLS.find((t) => t.name === 'proponer_obra')!
const OBRA_CON_METODO: Anthropic.Tool = {
  ...OBRA,
  input_schema: { ...OBRA.input_schema, properties: { ...(OBRA.input_schema.properties as Record<string, unknown>), metodo: { ...metodo, description: 'Con qué pagaron lo que faltaba, al liquidarla. No lo mandes si no lo dijeron: la tarjeta pondrá efectivo; díselo para que lo corrija.' } } },
}

/** Los tipos de cita que se le ofrecen a esta app. */
export const tiposDeCita = (avisos: boolean): unknown[] => ((avisos ? CITA_CON_AVISOS : CITA).input_schema.properties as { tipo: { enum: unknown[] } }).tipo.enum

/** Las herramientas para esta app: las de siempre y, solo si la app ya sabe recibirlas, cotizar un mueble las citas con avisos y con qué se liquidó una obra. */
export function toolsFor(cotiza: boolean, avisos = false): Anthropic.Tool[] {
  const base = avisos ? TOOLS.map((t) => (t === CITA ? CITA_CON_AVISOS : t === OBRA ? OBRA_CON_METODO : t)) : TOOLS
  if (!cotiza) return base
  return [...base.map((t) => (t.name === 'proponer_cotizacion' ? { ...t, description: 'Prepara una cotización con el precio que dictó el dueño. Úsala solo cuando él diga el precio; si no lo dice, usa cotizar_mueble.' } : t)), COTIZAR]
}

export const TOOL_NAMES = new Set([...TOOLS, COTIZAR].map((t) => t.name))

/** Rellena los campos que el modelo no mandó (herramientas no estrictas): texto vacío, -1 donde «-1 para no cambiarlo», 0, false o []. */
export function fillDefaults(name: string, input: Record<string, unknown>): Record<string, unknown> {
  const t = [...TOOLS, COTIZAR].find((x) => x.name === name)
  const props = (t?.input_schema.properties ?? {}) as Record<string, { type?: string; description?: string; enum?: unknown[] }>
  const out: Record<string, unknown> = { ...input }
  for (const [k, p] of Object.entries(props)) {
    if (out[k] !== undefined && out[k] !== null) continue
    out[k] = p.enum ? (p.enum.includes('') ? '' : p.enum[0]) : p.type === 'number' ? (/-1/.test(p.description ?? '') ? -1 : 0) : p.type === 'boolean' ? false : p.type === 'array' ? [] : ''
  }
  return out
}
