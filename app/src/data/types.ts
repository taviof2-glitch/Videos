/** Todos los importes son enteros en centavos. Las fechas son ISO UTC. */
export interface Business {
  id: string
  name: string
  category: string
  country: string
  currency: string
  timezone: string
  phone: string
  address: string
  openingHours: string
  /** Logo del negocio como data URI (PNG o JPEG, ≤ 320 px). Sale en comprobantes y cotizaciones; viaja con la fila. */
  logo?: string
  /** Mensaje de bienvenida en el catálogo público. */
  catalogNote?: string
  /** Enlace de la página pública del catálogo, para compartirlo. */
  catalogUrl?: string
  /** Costos y tipos de trabajo del cotizador rápido (ver quoter.ts); lo que falta usa los valores iniciales. */
  /** Despieces del dueño (captura o archivo de su programa) comparados con el calculado, para aprender cómo corta. */
  cutLearn?: import('./priceLearning').CutLesson[]
  quoter?: { /** Día en que se guardaron o confirmaron los costos por última vez (ISO). */ pricedAt?: string; cfg?: Partial<import('./quoter').QuoterConfig>; types?: Record<string, import('./quoter').JobType>; /** Materiales con su precio por hoja. */ mats?: import('./quoter').Mat[]; /** Servicios extra encendidos y sus precios. */ serv?: import('./services').ServConfig; /** Costos propios de cada trabajo (lo que falta usa el general). */ over?: import('./quoter').JobOverrides; /** Precios de picnic, tapizados, tarima y anuncios. */ extras?: import('./quoter').QuoterExtras; /** Días que no se trabaja: «MM-DD» cada año o «AAAA-MM-DD». */ diasNo?: string[] }
  /** Pagos habituales del taller (renta, luz, sueldos…); cada pago hecho es un gasto normal enlazado por `fixedId`. */
  fixedPayments?: FixedPayment[]
  /** Material del taller (hojas, herrajes, retazos) con existencias y precios por proveedor (ver materials.ts). */
  materials?: WorkMaterial[]
  /** Factura electrónica (opcional, con Facturapi): si está activa, sus datos para timbrar. */
  invoicing?: InvoicingSettings
  /** Retazos de hoja en el taller (ver materialUse.ts). */
  offcuts?: Offcut[]
  /** Ids de los retazos que ya salieron de la retacera (los últimos): otro teléfono atrasado no los regresa. También las marcas de `marcaUsado`. */
  offcutsGone?: string[]
  /** De esos, los que salieron sin usarse (se quitó la marca de cortado): al volver a cortar pueden entrar otra vez. */
  offcutsSueltos?: string[]
  /** Igual a `updatedAt` cuando lo único que falta por subir de este negocio son retazos guardados solos: así no se pisa un precio que cambió otro teléfono. */
  retazosAt?: string
  /** Muestrario de colores de melamina con foto. */
  swatches?: Swatch[]
  /** Maquinaria del taller y su mantenimiento. */
  machines?: Machine[]
  /** Herramientas del taller (factura, garantía, a quién se prestó). */
  tools?: ShopTool[]
  /** Despieces libres (estilo plataforma de corte del proveedor) y precios del servicio. */
  cutProjects?: import('./cutProject').CutProject[]
  cutPrices?: import('./cutProject').CutPrices
  /** Muebles guardados del diseñador 3D. */
  designs?: { id: string; name: string; state: import('./bases').BaseState; color: string }[]
  /** Mi dinero: cómo se calcula tu sueldo de lo que cobra el negocio. */
  personal?: import('./personal').PersonalCfg
  /** Planos de toda la casa (cuartos acomodados juntos). */
  housePlans?: import('./houseplan').HousePlan[]
  /** Planos de cuartos (Plano del cuarto). */
  rooms?: import('./room').RoomState[]
  /** Plantillas propias de «Cotizar una casa». */
  houseTemplates?: HouseTemplate[]
  /** Medidas de la caja de la camioneta (mm) y carga en kg. */
  truck?: { l: number; a: number; h: number; kg: number }
  /** Código del enlace público de la galería de trabajos (/g/<código>). */
  galleryToken?: string
  /** Enlace para dejar reseña en Google (se manda a los clientes después de entregar). */
  reviewUrl?: string
  /** Meta de ventas del mes (centavos). */
  monthGoalCents?: number
  /** Datos para que los clientes paguen (salen en cotizaciones, comprobantes y enlaces). */
  payInfo?: PayInfo
  /** Cotizador en línea para clientes (/cotiza/<código>): precio por metro de cada tipo de mueble (centavos). */
  leadToken?: string
  leadPrices?: Record<string, number>
  /** Muebles favoritos de Bases para cotizar con un toque. */
  favorites?: { name: string; state: unknown }[]
  /** Lista de espera: gente que quiere un trabajo cuando el taller se desocupe. */
  waitlist?: WaitItem[]
  /** Zonas de entrega con sus km de ida, para poner el flete de un toque. */
  zones?: { name: string; km: number }[]
  /** «Mis muebles de siempre»: cotizaciones del Cotizador guardadas como plantilla (ver quoteTemplates.ts). */
  quoteTemplates?: { name: string; state: unknown }[]
  /** Para estimar impuestos del mes (aproximado; no sustituye al contador). */
  /** Raya semanal: lo que gana por hora cada persona (centavos) y las semanas ya pagadas (`persona|lunes`). */
  payRates?: Record<string, number>
  payPaid?: string[]
  /** Mensajes listos de WhatsApp que escribió el dueño. */
  quickReplies?: { id: string; title: string; text: string }[]
  tax?: { regime: 'resico' | 'actividad' | 'ninguno'; chargesIva: boolean; /** % de los gastos que tienen factura. */ invoicedPct: number }
  createdAt: string
  updatedAt: string
}

export interface WaitItem { id: string; name: string; phone: string; what: string; at: string }

export interface InvoicingSettings {
  enabled: boolean
  /** Código postal del domicilio fiscal del negocio (se usa en facturas a público en general). */
  zip: string
  /** Clave de producto o servicio del SAT para los conceptos (01010101 si no se eligió). */
  productKey: string
  /** Los precios de las ventas ya traen IVA (lo normal). */
  taxIncluded: boolean
}

/** Datos fiscales de un cliente para facturarle (el RFC va en `documentId`). */
export interface FiscalData {
  /** Razón social exacta, como en su constancia de situación fiscal. */
  legalName: string
  taxSystem: string
  zip: string
  email?: string
  use?: string
}

/** Factura timbrada de una venta. */
export interface SaleInvoice {
  id: string
  uuid: string
  series: string
  folio: string
  at: string
  test?: boolean
  canceled?: boolean
  /** Los renglones que ampara. Los pone la sincronización al subir la venta, para el teléfono que los haya cambiado sin saber de la factura. */
  lines?: TransactionItem[]
}

/** Un material del taller. */
export interface WorkMaterial {
  id: string
  name: string
  /** hojas, piezas, pares, metros… */
  unit: string
  stock: number
  /** Si baja de aquí, hay que comprar. */
  min?: number
  /** A cuánto lo vende cada proveedor (centavos por unidad). */
  prices: { supplier: string; priceCents: number }[]
  /** Precios de cada compra (de los tickets), para ver cómo han subido. Los últimos 24. */
  history?: { supplier: string; priceCents: number; date: string }[]
}

export type FixedFreq = 'semanal' | 'quincenal' | 'mensual' | 'bimestral' | 'anual'

/** Un pago habitual del taller. */
export interface FixedPayment {
  id: string
  name: string
  /** Lo que se paga cada vez (aproximado: al registrar el pago se pone lo real). */
  amountCents: number
  freq: FixedFreq
  /** Día del mes en que vence (mensual, bimestral, anual). */
  day?: number
  /** Mes (1–12) en que toca: el anual, ese mes; el bimestral, ese y cada dos meses. */
  month?: number
  /** Categoría con la que se guarda cada pago. Sin ella se usa la que va con el nombre (Renta, Luz…). */
  categoryId?: string
  /** Mes (AAAA-MM) en que se dio de alta: los meses anteriores no cuentan como vencidos. */
  since?: string
}

export interface Meta {
  key: string
  value: string
}

/** Campos comunes a las filas que se sincronizarán (T15). */
interface Row {
  id: string
  businessId: string
  createdAt: string
  updatedAt: string
  /** Borrado lógico: la fila se oculta pero se conserva para el historial y la sincronización. */
  deletedAt?: string
  /** T13: empleado (o dueño con PIN) que lo registró; falta si no había control de usuarios o vino del catálogo. */
  createdBy?: string
}

export interface Category extends Row {
  kind: 'product' | 'expense'
  name: string
}

export interface Product extends Row {
  name: string
  /** '' si no tiene. Único por negocio entre los productos no borrados. */
  barcode: string
  categoryId?: string
  priceCents: number
  costCents: number
  /** Caché de la suma de StockMovement.delta; solo cambia junto con un movimiento. Admite decimales (kg, m). */
  stock: number
  /** 0 = sin alerta de stock bajo. */
  minStock: number
  /** Hasta 3 imágenes ya reducidas a 500×500. */
  photos: Blob[]
  /** T15: rutas de las fotos en Storage (viajan con el producto; los Blob de `photos` quedan en el dispositivo). */
  photoPaths?: string[]
  /** Texto que se muestra en el catálogo público. */
  description?: string
  /** Si el producto sale en el catálogo público. */
  visibleInCatalog?: boolean
  /** Sobre pedido: se fabrica al venderlo. No lleva stock, nunca sale agotado ni pide reabastecer. */
  madeToOrder?: boolean
  /** Con variantes, `stock` es la suma de todas y cada variante lleva su propio stock (ver variants.ts). */
  hasVariants?: boolean
  /** Atributos que generan las variantes, p. ej. [{ name: 'Color', values: ['Natural', 'Nogal'] }]. Hasta 2. */
  variantAttributes?: { name: string; values: string[] }[]
}

/** Una combinación de atributos de un producto (p. ej. "Nogal / Grande") con su propio stock. */
export interface ProductVariant extends Row {
  productId: string
  /** Un valor por atributo, en el mismo orden que `variantAttributes`. */
  values: string[]
  /** Los valores unidos: "Nogal / Grande". */
  name: string
  barcode: string
  /** Si falta, se usa el precio o el costo del producto. */
  priceCents?: number
  costCents?: number
  stock: number
  minStock: number
  position: number
}

export type StockReason = 'sale' | 'purchase' | 'adjust' | 'order' | 'void'

export interface StockMovement {
  id: string
  businessId: string
  productId: string
  /** En productos con variantes, a qué variante corresponde. */
  variantId?: string
  transactionId?: string
  delta: number
  reason: StockReason
  createdAt: string
}

export type ContactType = 'customer' | 'supplier'

export interface Contact extends Row {
  type: ContactType
  name: string
  /** '' si no tiene. Se guarda como lo escribió el usuario; los enlaces de WhatsApp lo normalizan (T6). */
  phone: string
  /** RFC, CURP u otro documento. */
  documentId: string
  notes: string
  /** Dirección (para ir a medir, instalar o entregar); falta en contactos viejos. */
  address?: string
  /** Quién lo recomendó (nombre). */
  referredBy?: string
  /** Cumpleaños, MM-DD (sin año). */
  birthday?: string
  /** Datos fiscales para facturarle (solo si se ha facturado). */
  fiscal?: FiscalData
}

export type AppointmentKind = 'medir' | 'instalar' | 'entregar' | 'otro' | 'recordatorio'

/** Cita de la agenda: ir a medir, instalar, entregar, otra o un recordatorio. */
export interface Appointment extends Row {
  kind: AppointmentKind
  /** Día (AAAA-MM-DD) y hora opcional (HH:MM), en la hora del negocio. */
  date: string
  time?: string
  contactId?: string
  /** A quién se visita si no es un cliente guardado, o qué se va a hacer. */
  title: string
  address: string
  note: string
  /** Obra, cotización o venta relacionada (id). */
  linkId?: string
  done?: boolean
  /** Cosas ya revisadas de la lista para salir a instalar. */
  checked?: string[]
  /** Avisos del calendario, en minutos antes (sin hora cuentan desde las 8:00). Sin el campo: los de su tipo; vacío: ninguno. */
  alarms?: number[]
  /** Sube en cada cambio: es la versión que lleva la cita al calendario. */
  rev?: number
}

export type PaymentMethod = 'cash' | 'transfer' | 'card' | 'other'

/** Venta o gasto. Los importes son centavos. `status` siempre es 'paid' hasta T6 (fiados). */
export interface Transaction extends Row {
  type: 'sale' | 'expense'
  amountCents: number
  /** Texto libre; en ventas con productos se genera a partir de los productos si no se escribe. */
  concept: string
  /** Cuándo ocurrió (ISO UTC); se puede registrar con fecha pasada. */
  date: string
  paymentMethod: PaymentMethod
  status: 'paid' | 'credit'
  /** Cliente (venta) o proveedor (gasto). */
  contactId?: string
  /** Solo gastos. */
  categoryId?: string
  dueDate?: string
  /** Si este gasto lo originó una compra (ver purchases.ts); solo se edita o anula desde la compra. */
  purchaseId?: string
  /** Si este gasto es un pago habitual del taller (ver fixed.ts). */
  fixedId?: string
  /** Solo gastos: la obra para la que se compró (id de la cotización o venta que es obra); suma a su costo real. */
  jobId?: string
  /** Si esta venta la originó un pedido (ver orders.ts); solo se edita o anula desde el pedido. */
  orderId?: string
  /** Solo ventas: si es un encargo que se sigue en Obras (ver jobs.ts). */
  job?: QuoteJob
  /** La obra que se quitó a propósito (cuándo había empezado), para que no regrese con una copia atrasada del otro teléfono. */
  jobRemoved?: string
  /** Solo ventas: foto de referencia del mueble (JPEG reducido en data URI; ver refPhoto.ts). */
  refPhoto?: string
  /** Más fotos de referencia (otros artículos del mismo encargo); la primera es `refPhoto`. */
  refMore?: string[]
  /** Solo ventas: se marcó que no es obra (no sale en «Aceptado, falta pasarlo a obra»). */
  noJob?: boolean
  /** Solo ventas: factura electrónica timbrada. */
  invoice?: SaleInvoice
  /** Solo gastos: es el sueldo que se pagó el dueño (nómina, desde Mi dinero). */
  ownerPay?: boolean
  /** Solo gastos: pago de nómina. 'week' = raya por cronómetro (`key` es la semana pagada en `business.payPaid`); 'shifts' = turnos de Horas. */
  payroll?: { kind: 'week'; key: string } | { kind: 'shifts' }
  /** Al borrarlo: la cotización y los gastos de obra que se soltaron, para volver a ligarlos si se recupera. */
  voidLinks?: {
    quoteId?: string; quotePaid?: boolean; expenseIds?: string[]
    /** La obra de esa cotización estaba «Liquidada» (y desde qué día): al borrar el cobro regresó a «Instalado». */
    quoteSettled?: { at?: string }
    /** El total de la cotización al borrar la venta, si eran iguales: si después cambió, la venta vuelve con el nuevo. */
    quoteCents?: number
  }
  /** Es la copia con la que se recuperó un movimiento borrado (el id del borrado). */
  restoredFrom?: string
  /** Solo ventas: la cotización de la que salió. Mientras nadie pague nada, la venta se mantiene igual a ella (ver salePair.ts). */
  fromQuote?: string
  /** Esa venta se cambió a mano en Ventas: ya no se iguala sola a su cotización. */
  saleApart?: boolean
  /** Marcas de cada cambio de monto, cliente o artículos (ver `mergeEdits`). */
  edits?: string[]
}

/** Línea de una venta, con precio y costo "congelados" al momento de vender. */
export interface TransactionItem {
  id: string
  transactionId: string
  productId?: string
  variantId?: string
  name: string
  quantity: number
  unitPriceCents: number
  unitCostCents: number
  /** Orden de la línea dentro de la venta (0, 1, 2…). Las filas anteriores a T7 no lo tienen. */
  position?: number
  /** Descuento de la línea en centavos (el importe es cantidad × precio − descuento). Falta = sin descuento. */
  discountCents?: number
}

/**
 * Abono de un cliente (entra dinero) o pago a un proveedor (sale dinero) contra una venta o gasto a crédito.
 * Un abono grande se reparte entre las deudas más antiguas: una fila por deuda, todas con el mismo `batchId`.
 */
export interface Payment extends Row {
  transactionId: string
  contactId: string
  batchId: string
  direction: 'in' | 'out'
  amountCents: number
  method: PaymentMethod
  date: string
}

export type QuoteStatus = 'pending' | 'accepted' | 'rejected' | 'converted'

/** Cotización por pieza. Los totales se guardan al guardar (los precios no cambian aunque cambie el inventario). */
/** Contrato de una obra: lo que no viene ya en la cotización, y la firma del cliente. */
export interface QuoteContract {
  /** Día del contrato, 'YYYY-MM-DD'. */
  date: string
  place: string
  /** 'YYYY-MM-DD' o '' si se acuerda después. */
  deliveryDate: string
  warrantyMonths: number
  /** Acuerdos especiales escritos por el dueño. */
  extra: string
  /** Quién firmó, cuándo (ISO) y la firma dibujada (PNG chico en data URL). Al cambiar el contrato se borra la firma. */
  signer?: string
  signedAt?: string
  signature?: string
}

export interface Quote extends Row {
  /** Color o acabado que escogió el cliente (del muestrario). */
  color?: string
  /** Si se hizo en «Cotizar una casa»: sus renglones, para volver a abrirla ahí. */
  house?: HouseLine[]
  houseInfo?: HouseInfo
  /** Hoja de visita llenada al ir a medir. */
  visit?: VisitSheet
  /** Foto de referencia del mueble que mandó el cliente (JPEG reducido en data URI; ver refPhoto.ts). */
  refPhoto?: string
  /** Más fotos de referencia (otros artículos del mismo encargo); la primera es `refPhoto`. */
  refMore?: string[]
  /** Fotos del espacio con las medidas marcadas encima (JPEG reducido; máximo 2). */
  measurePhotos?: string[]
  /** El dueño quitó los bocetos de esta cotización (no salen en PDF, imagen ni presentación). */
  noSketch?: boolean
  /** Consecutivo por negocio; no se reutiliza al borrar. */
  number: number
  /** T15: número provisional (creada sin conexión); el servidor asigna el definitivo al subirla. */
  numberPending?: boolean
  title: string
  contactId: string
  /** Última fecha de vigencia, 'YYYY-MM-DD'. */
  validUntil: string
  /** Se marcó que no es obra (no sale en «Aceptado, falta pasarlo a obra»). */
  noJob?: boolean
  /** Es obra sin venta y se pidió no avisar más (obras de cuando pasar a obra no anotaba la venta). */
  noSale?: boolean
  /** Día en que se espera cobrar (anticipo o total), 'YYYY-MM-DD'; para «Cuánto dinero viene». */
  payDate?: string
  /** Cuándo se marcó como aceptada (ISO). */
  acceptedAt?: string
  status: QuoteStatus
  /** Porcentaje de IVA (16 = 16 %); 0 = sin IVA. */
  taxRate: number
  /** Suma de los descuentos de las líneas (ya restada del subtotal). */
  discountCents: number
  subtotalCents: number
  taxCents: number
  totalCents: number
  /** Anticipo que se pide, en centavos (0 = sin anticipo). Al convertir en venta se propone como abono. */
  advanceCents: number
  /** Fecha estimada de pago del resto, 'YYYY-MM-DD'. */
  payBy?: string
  notes: string
  /** Venta en que se convirtió. */
  transactionId?: string
  /** Si salió del cotizador rápido: los datos para volver a abrirla y cambiarla. */
  quoter?: QuoterSnapshot
  /** Contrato (solo en obras grandes, si el dueño lo pide). */
  contract?: QuoteContract
  /** Si ya es una obra del taller: en qué etapa va, cuándo se entrega y lo que costó de verdad (ver jobs.ts). */
  job?: QuoteJob
  /** La obra que se quitó a propósito (cuándo había empezado), para que no regrese con una copia atrasada del otro teléfono. */
  jobRemoved?: string
  /** Hasta qué día se conserva aunque no se concrete ('YYYY-MM-DD'); sin esto, 30 días desde la última vez que se movió. */
  keepUntil?: string
  /** Días en que se le dio seguimiento al cliente ('YYYY-MM-DD'). */
  followUps?: string[]
  /** Opciones para el cliente (Básica, Media, Premium…): precio total de cada una. */
  options?: QuoteOption[]
  /** El 3D guardado con la cotización (cajas empacadas) y su link para el cliente (/v/<código>), solo si se compartió. */
  view3d?: View3D
  /** La opción que eligió el cliente (índice en `options`). */
  chosenOption?: number
  /** Ya se agregó a la cotización la diferencia de la opción elegida. */
  optionApplied?: boolean
  /** Cómo estaba la cotización antes de ponerle una opción (anticipo, total y los descuentos que se tocaron, por lugar del artículo), para poder cambiar de opción. */
  optionBase?: { advanceCents: number; totalCents: number; discounts: { index: number; discountType?: 'percent' | 'amount'; discountValue?: number }[] }
  /** Código del enlace para que el cliente la vea y la acepte (/c/<código>); solo si se compartió. */
  shareToken?: string
  /** Cuándo la aceptó el cliente desde el enlace. */
  acceptedOnline?: string
  /** Por qué no se concretó (al rechazarla). */
  lostReason?: string
  /** Marcas de cada cambio de precio, cliente o artículos, para saber cuál teléfono trae lo último (ver `mergeEdits`). */
  edits?: string[]
  /** Igual, para la lista de opciones: va aparte del precio. */
  optionEdits?: string[]
}

export interface View3D { token?: string; /** De qué muebles se dibujó (`firmaMuebles`): si la cotización ya trae otros, el 3D puede estar atrasado. */ de?: string; title: string; boxes: number[][]; /** Los colores de las piezas que no van del color del mueble. */ tonos?: string[]; W: number; H: number; D: number; color: string; wallColor?: string; floorColor?: string; counterColor?: string; view: 'frente' | 'cocina'; /** Jaladeras del 3D (barra si falta). */ handle?: 'barra' | 'boton' | 'ninguna'; /** Su jaladera, si es especial. */ jala?: import('./accesorios').Jala; /** Frentes shaker (con marco). */ shaker?: boolean }

export interface QuoteOption {
  name: string
  priceCents: number
  desc: string
}

export interface PayInfo {
  bank: string
  clabe: string
  holder: string
  /** Enlace de pago con tarjeta (Mercado Pago, etc.), opcional. */
  link?: string
}

export type JobStage = 'anticipo' | 'material' | 'corte' | 'armado' | 'listo' | 'instalado' | 'liquidado'

/** Fases que se cronometran en una obra. */
export type TimerPhase = 'corte' | 'enchapado' | 'armado' | 'instalado'
/** Cronómetro de la obra: milisegundos guardados por fase y, si va corriendo, en cuál y desde cuándo. */
/** `log`: tiempo cronometrado por persona y día (para la raya semanal). */
export interface JobTimer { ms: Partial<Record<TimerPhase, number>>; run?: { phase: TimerPhase; since: string; who?: string }; last?: TimerPhase; noInstall?: boolean; /** Horas que ya estaban escritas a mano al empezar a cronometrar: se suman al total. */ before?: number; log?: { who: string; day: string; ms: number }[] }
/** Algo que se usó en la obra y lo que costó (centavos). */
export interface JobCostLine { id: string; n: string; cents: number }

/** El seguimiento de una obra. */
export interface QuoteJob {
  /** Día en que entró a la etapa actual (AAAA-MM-DD). */
  stageAt?: string
  /** Puntos de calidad ya revisados antes de entregar. */
  qc?: string[]
  /** Firma del cliente al recibir (PNG chico) y cuándo. */
  signature?: string
  signedAt?: string
  /** Encuesta al entregar: calificación 1-5 y si lo recomendaría. */
  survey?: { score: number; recommend?: boolean; note?: string }
  /** Cronómetro por fase (su total se copia a `realHours`). */
  timer?: JobTimer
  /** Lo que se usó, cosa por cosa (su suma se copia a `realMaterialCents`). */
  costs?: JobCostLine[]
  stage: JobStage
  startedAt: string
  /** Fecha prometida de entrega o instalación, 'YYYY-MM-DD'. */
  deliveryDate?: string
  /** Día en que se espera cobrar el saldo, si no es el de la entrega ('YYYY-MM-DD'). */
  payDate?: string
  note?: string
  /** Lo que de verdad se gastó en material (centavos) y las horas que de verdad llevó. */
  realMaterialCents?: number
  realHours?: number
  /** Horas que lleva la obra según el dueño (cuando lo calculado se pasa o se queda corto). */
  planHours?: number
  /** Día en que se entregó o instaló, 'YYYY-MM-DD' (se pone solo al llegar a «instalado»). */
  deliveredAt?: string
  /** Meses de garantía desde la entrega. */
  warrantyMonths?: number
  /** Fotos de la obra (JPEG reducido como data URI; máximo 4 para que la fila viaje ligera). */
  photos?: string[]
  /** Obra que no salió del cotizador: qué mueble es y cuánto, para calcular su material y horas (ver jobProfit). */
  est?: { type: string; q: number }
  /** En qué etapa iba la obra cuando se tomó cada foto (mismo orden que `photos`; las de antes no lo traen). */
  photoStages?: JobStage[]
  /** Ya lo liquidaron (pagó todo) aunque no se haya entregado. Se marca a mano cuando no hay abonos registrados. */
  paid?: boolean
  /** Código del enlace público de seguimiento (/s/<código>); solo existe si se compartió. */
  trackToken?: string
  /** Material del taller que ya se descontó por esta obra (para no descontarlo dos veces y poder deshacerlo). */
  materialUse?: MaterialUse
  /** Sale en la galería pública de trabajos (solo si se marca; son fotos de casas de clientes). */
  gallery?: boolean
  /** Foto del espacio antes de hacer el mueble (para el antes y después). */
  before?: string
  /** Días (AAAA-MM-DD) en que se planeó trabajar esta obra en el taller. */
  planDays?: string[]
  /** Material agregado a mano a la obra (además del que sale de su cotización). */
  extraMaterial?: { name: string; qty: number; unit: string }[]
  /** Lista de material editada a mano: si existe, manda sobre el cálculo (cada renglón puede apuntar a un material del taller). */
  materialList?: { name: string; qty: number; unit: string; materialId?: string }[]
  /** Postventa: día en que se le pidió reseña y en que se le ofreció el ajuste de los 6 meses. */
  reviewAsked?: string
  adjustOffered?: string
  /** Despiece corregido y guardado a mano (mm): si existe, manda sobre el que se calcula de la cotización. */
  pieces?: import('./bases').BPiece[]
  /** Las `pieces` las guardó la app al marcar la primera pieza de un despiece propuesto (para que los números no se muevan): no es un despiece corregido por el dueño. */
  piecesAuto?: boolean
  /** Huella de la cotización con que se fijaron sus piezas, para avisar si cambia. */
  piezasDe?: string
  /** Los herrajes y las patas que van con las `pieces` guardadas: cambian junto con ellas, no con la cotización. `de`: de qué piezas son (si ya no son esas, no cuentan). */
  herrajes?: { de: string; hw: import('./bases').Hardware; puertas: number; cajones: number; apoyo?: import('./workshop').ApoyoObra; cubiertas?: import('./bases').CubiertaObra[]; /** Los accesorios y jaladeras especiales que se compran. */ accesorios?: import('./workshop').Comprado[]; /** Qué jaladera va en cada frente, si alguna es especial. */ jalas?: import('./design').JalaPuesta[]; /** Las piezas las guardó un teléfono que ya entiende los muebles en 3D. */ con3D?: true; /** Y también sus accesorios y jaladeras. */ conAcc?: true }
  /** Retazos que se van a usar para cortar esta obra (mm): las piezas se acomodan primero ahí y lo demás en hojas enteras. `id` = el de la retacera, si salió de ahí; `taken` = ya se quitó de la retacera. */
  useOffcuts?: { id?: string; l: number; a: number; kind: 'tablero' | 'fondo'; color?: string; taken?: boolean; /** La veta corre a lo largo de `l` (ver `Offcut.veta`). */ veta?: true; /** De qué tablero es, si la obra lleva más de uno. */ mat?: string; /** La hoja del acomodo en que ya se cortó (ver sobrantes.ts). */ hoja?: string }[]
  /** Los sobrantes de cada hoja ya cortada que se guardaron solos en la retacera (clave = la hoja, ver sobrantes.ts). */
  sobras?: Record<string, SobrasHoja>
  /** Retazos de esta obra que ya se habían guardado a mano desde la lista de cortes, para no guardarlos otra vez al cortar. */
  yaRetazos?: { id: string; l: number; a: number; kind: 'tablero' | 'fondo' }[]
  /** Sentido de los cortes de la obra: tiras a lo largo de la hoja, a lo ancho, o mixto (lo que más convenga). */
  cutDir?: 'auto' | 'largo' | 'ancho'
  /** Si las piezas se pueden girar en la hoja y en los retazos (si no se dice: sí, salvo color con veta). */
  rotate?: boolean
  /** El acomodo con que se está cortando esta obra: se guarda con la primera marca para que las hojas ya no se muevan. */
  sheetPlan?: import('./sheetPlan').SavedPlan & { /** La hoja y el disco de ese día: aunque cambien en «Mis costos», una obra empezada no se mueve. */ hoja?: import('./bases').SheetSpec }
  /** La primera marca se hizo ya con los escritorios y clósets sencillos de la lista entre sus piezas: siguen contando. Las obras empezadas antes no lo traen. */
  conSueltas?: boolean
  /** Avance de cada pieza del despiece (clave = número de etiqueta): 1 cortada, 2 enchapada, 3 armada. */
  pieceState?: Record<string, number>
  /** Pasos de la hoja de armado ya palomeados (su lugar en la lista, desde 0). */
  assemblyDone?: number[]
  /** Cambios que pidió el cliente a media obra, con su precio. */
  changes?: JobChangeOrder[]
  /** Receta del acabado, para igualarlo después. */
  finish?: FinishRecipe
  /** Bitácora: lo que se hizo cada día (escrito o dictado). */
  log?: { at: string; text: string }[]
}

export interface FinishRecipe { tinta?: string; sellador?: string; acabado?: string; manos?: string; marca?: string; nota?: string }

export interface ShopTool {
  id: string
  name: string
  brand?: string
  /** Día de compra 'YYYY-MM-DD' y lo que costó (centavos). */
  bought?: string
  priceCents?: number
  warrantyMonths?: number
  /** A quién se le prestó (vacío = está en el taller) y desde cuándo. */
  lentTo?: string
  lentAt?: string
  note?: string
}

/** Hoja de visita: lo que se midió y revisó en casa del cliente. */
export interface VisitSheet {
  kind: string
  values: Record<string, string>
  checks: string[]
  note?: string
  at: string
  /** La nota de medidas de donde salió: si se vuelve a guardar la misma, se reemplaza en vez de repetirse. */
  noteId?: string
  /** Lo que ya decía la hoja antes de guardarle otra encima, en texto. */
  antes?: string
  /** Lo mismo, separado por visita, para no repetir la de una nota que se vuelve a guardar. */
  previas?: { noteId?: string; text: string }[]
}

/** Cambio pedido a media obra («orden de cambio»). `applied`: ya se sumó a la cotización. */
export interface JobChangeOrder {
  id: string
  at: string
  text: string
  /** Lo que se cobra de más (con IVA si la cotización lleva), en centavos; puede ser 0. */
  cents: number
  status: 'pendiente' | 'aceptado' | 'rechazado'
  acceptedAt?: string
  /** Lo aceptó el cliente desde su enlace. */
  online?: boolean
  applied?: boolean
}

/** Lo que dejó una hoja de la obra. `k` = la medida del sobrante («600x400.0»). */
export interface SobrasHoja {
  /** Cuántas veces se le quitó la marca de cortada: cada vuelta guarda retazos con otro id. */
  v?: number
  /** Sus sobrantes ya están guardados. */
  on?: true
  /** `mio`: ya se había guardado a mano y la hoja solo lo reconoce; ni quitar la marca ni «Deshacer» lo sacan. */
  ids?: { id: string; k: string; mio?: true }[]
  /** Ya se cortó. Sin `on`: sus sobrantes esperan a guardarse (se deshizo la tarjeta de material). */
  cortada?: true
  /** La guardó la tarjeta de material: los que ahí se desmarcaron (regresan al deshacerla). */
  tarjeta?: string[]
  /** Los que ya se usaron, se borraron o no se quisieron: no regresan. */
  no?: string[]
  /** La hoja se cortó antes de que se guardaran solos: no se toca. */
  antes?: true
  /** La hoja era este retazo y salió de la retacera al cortarse. */
  de?: Offcut
}

export interface MaterialUse {
  at: string
  lines: { materialId: string; name: string; qty: number; unit: string; costCents: number }[]
  /** Retazos que dejó la obra (ids en `Business.offcuts`). */
  offcutIds: string[]
  /** Sus retazos quedaron anotados por hoja en `QuoteJob.sobras` (los de antes no). */
  porHoja?: true
  /** Lo que la obra lleva y no se pudo descontar: no está en el taller, se cuenta en otra unidad o no alcanzó. */
  skipped?: { name: string; qty: number; unit: string; why: 'falta' | 'unidad' | 'poco' }[]
}

/** Retazo (pedacera) de tablero o fondo que sobró de un mueble y se puede aprovechar en otro. Medidas en mm. */
export interface Offcut {
  id: string
  /** Largo y ancho en mm. El largo es el lado mayor, salvo con `veta`: entonces el largo va con la veta. */
  l: number
  a: number
  /** Se sabe por dónde corre la veta: a lo largo de `l`. Sin esto hay que preguntar antes de usarlo con un material de veta. */
  veta?: true
  /** Grosor en mm (15, 16, 18, 3…). */
  esp: number
  /** Color o acabado, p. ej. «Blanco», «Nogal Tzalam». */
  color: string
  kind: 'tablero' | 'fondo'
  /** De qué mueble u obra salió, y de qué hoja. */
  from?: string
  sheet?: number
  /** La obra de la que es: lo guardó sola al cortarse, lo reconoció como suyo o salió de su lista de cortes. */
  job?: string
  /** La hoja de esa obra que lo dejó (`claveHoja`). Sin esto y con `job`: se guardó desde su lista de cortes y la hoja no se ha cortado. */
  hoja?: string
  /** Se anotó a mano desde que se lleva la cuenta de los que salen: si otro teléfono no lo trae, se junta. */
  junta?: true
  at: string
}

/** Lo que se capturó en el cotizador rápido (el costo es el mínimo para no perder; no se muestra al cliente). */
export interface QuoterSnapshot {
  /** El dueño puso su propio precio: el suyo y el que sugería la app (sin IVA), y lo que eligió agregar. Con esto la app aprende cómo cotiza. */
  mine?: { cents: number; sugCents: number; extras?: { t: string; cents: number }[] }
  /** Mesa de picnic. */
  picnic?: import('./picnic').PicnicSpec
  /** Base con individual que se saca y cajones. */
  nido?: import('./nido').NidoSpec
  tapiz?: import('./tapiz').TapizSpec
  /** Mueble de madera de tarima. */
  tarima?: import('./tarima').TarimaSpec
  /** Anuncio o logo con LED. */
  anuncio?: import('./anuncio').AnuncioSpec
  /** Otros productos de la misma cotización. */
  lines?: import('./quoter').QLine[]
  /** La cotización lleva solo los productos de `lines`: no hay un producto más en el formulario. */
  soloLineas?: true
  /** No lleva fondo trasero. */
  sinFondo?: boolean
  /** Clóset por metro: con sus paredes (1) o con paredes y más trabajo (2). Sin esto, empotrado. */
  paredes?: 1 | 2
  /** 2 = se cotizó con las piezas corregidas (ver carpentry.ts); 3 = además con el precio por metro (precioMetro.ts). Sin esto, su despiece y su precio salen como siempre. */
  tv?: 2 | 3 | 4 | 5
  /** Tabla de picar (cm). */
  board?: import('./quoter').BoardSpec
  /** Tablas de melamina sueltas (cm). */
  tablas?: import('./quoter').TablasSpec
  /** Barra de recepción (cm). */
  recep?: import('./quoter').ReceptionSpec
  type: string
  q: number
  suave: boolean
  pint: boolean
  cub: boolean
  km: number
  xmat: number
  xhrs: number
  /** Mueble de Bases: material ($) y horas del puro mueble al guardar; lo que pase de ahí en `xmat`/`xhrs` son extras del dueño. */
  std?: { mat: number; hrs: number }
  desc: string
  delivery: string
  /** Entrega que se puso sola por la carga del taller: su rango (AAAA-MM-DD), para avisar si ya no sale y fechar la obra. */
  deliveryFrom?: string
  deliveryTo?: string
  deliveryAuto?: boolean
  iva: boolean
  costCents: number
  /** Escritorio a la medida: medidas en cm y cajones. */
  desk?: { largo: number; fondo: number; alto: number; cajones: number; retorno?: number }
  /** Puerta: medida del vano en cm (por si lleva fijo). */
  door?: { ancho: number; alto: number }
  /** Closet sencillo abierto (cm). */
  simple?: import('./quoter').SimpleCloset
  /** Mueble cotizado por medidas (cocina, closet, TV): lo mismo que usa el despiece. */
  med?: import('./cutlist').CutSpec
  /** El despiece guardado con la cotización: las medidas con que se hizo y sus piezas (no se manda al cliente). */
  /** Material elegido (nombre de la lista de materiales); falta = el de siempre. */
  mat?: string
  /** false si los demás muebles del proyecto no se suman al precio. */
  sumMore?: boolean
  /** La distancia de la obra (km) que quitó un mueble de precio fijo: la toma el siguiente mueble que se elija. */
  kmAntes?: number
  /** Si el boceto del mueble va dentro de la cotización que recibe el cliente (imagen y PDF). */
  sketch?: boolean
  /** Si salió de la pestaña Bases: el mueble, sus medidas y opciones (para volver a abrirlo ahí). */
  base?: import('./bases').BaseState
  /** Un cuerpo de un mueble partido en dos: el precio sale del entero. */
  partido?: import('./quoter').Partido
  /** Si salió de la pestaña Servicios: el servicio y sus valores. */
  serv?: import('./services').ServState
  /** Si junta varias partidas (muebles de Bases y servicios). */
  parts?: import('./services').Part[]
  /** El acomodo en hojas que se vio al cotizar (ver `sheetPlan.ts`): lo usan la lista de cortes, la obra, el .sct y la impresión si las piezas siguen iguales. */
  sheetPlan?: import('./sheetPlan').SavedPlan
  /** Un mueble con veta y otro liso del mismo material y grueso van en hojas aparte. Sin esto (las de antes), siguen juntos. */
  vetaAparte?: true
  cut?: { spec: import('./cutlist').CutSpec; /** Los demás muebles del proyecto, acomodados en las mismas hojas. */ more?: import('./cutlist').CutSpec[]; girar: boolean; pieces: import('./cutlist').Piece[] }
}

export interface QuoteItem {
  id: string
  quoteId: string
  position: number
  productId?: string
  variantId?: string
  name: string
  unit: string
  /** Piezas. En un artículo por área, la cantidad cobrada son m² = ancho × alto × piezas. */
  quantity: number
  unitPriceCents: number
  /** Descuento de la línea: porcentaje (0-100) o monto en centavos. */
  discountType?: 'percent' | 'amount'
  discountValue?: number
  /** Medidas en metros; solo en artículos por área (sin inventario). */
  width?: number
  height?: number
}

/** Entrada de mercancía de un proveedor. Crea un gasto (`transactionId`) que es el que cuenta en el balance o en las deudas. */
export interface Purchase extends Row {
  supplierId?: string
  date: string
  totalCents: number
  /** Gasto que originó esta compra (contado o a crédito). */
  transactionId: string
  notes: string
}

export interface PurchaseItem {
  id: string
  purchaseId: string
  position: number
  productId: string
  variantId?: string
  name: string
  quantity: number
  unitCostCents: number
  /** Costo del producto justo antes y después de esta compra, para poder revertirlo al anularla. */
  costBeforeCents: number
  costAfterCents: number
}

export type OrderStatus = 'pending' | 'processing' | 'paid' | 'cancelled'

/** Pedido de un cliente (casi siempre llegado por el catálogo y WhatsApp). Al cobrarse crea una venta. */
export interface Order extends Row {
  /** Consecutivo por negocio; no se reutiliza. */
  number: number
  /** T15: número provisional (creado sin conexión); el servidor asigna el definitivo al subirlo. */
  numberPending?: boolean
  customerName: string
  notes: string
  status: OrderStatus
  totalCents: number
  source: 'catalog' | 'manual' | 'web'
  /** Pedido del catálogo: la huella de su código (8 letras), para avisar si el mismo mensaje se pega dos veces. */
  code?: string
  /** Venta creada al cobrarlo. */
  transactionId?: string
}

export interface OrderItem {
  id: string
  orderId: string
  position: number
  /** Sin producto: renglón libre (lo que pide el cotizador en línea). */
  productId?: string
  variantId?: string
  name: string
  quantity: number
  /** El precio que vio el cliente al pedir. */
  unitPriceCents: number
}

/** T13: persona que usa la app en el aparato. El dueño también tiene una fila (con su PIN) cuando se enciende el control de usuarios. */
export interface Employee extends Row {
  name: string
  role: 'owner' | 'employee'
  /** Qué puede hacer además de vender, cobrar y ver clientes (el dueño siempre puede todo). */
  permissions: ('balance' | 'expenses' | 'inventory' | 'void')[]
  active: boolean
  /** PBKDF2-SHA256 del PIN con su sal; el PIN nunca se guarda. */
  pinSalt: string
  pinHash: string
}

export interface Swatch {
  id: string
  name: string
  supplier: string
  /** Grosores en que se consigue (mm), p. ej. [16, 15]. */
  esp: number[]
  /** Foto (data URI, chica). */
  photo?: string
  /** Si no es un color sino una jaladera o herraje del muestrario. */
  kind?: 'herraje'
}

export interface MachineTask {
  id: string
  name: string
  everyDays: number
  lastDone?: string
}

export interface Machine {
  id: string
  name: string
  tasks: MachineTask[]
}

/** Un renglón de «Cotizar una casa»: algo que se midió en la visita (puerta, closet, cocina…). */
export interface HouseLine {
  id: string
  /** Si se va a poner (los apagados no se cobran pero se conservan). */
  on: boolean
  /** Clave del trabajo en el cotizador (closet, cocina_inf, puerta…) u «otro» con precio a mano. */
  type: string
  /** Qué es y dónde va: «Closet», «Recámara principal». */
  name: string
  place: string
  /** Medidas en metros. */
  ancho: number
  alto: number
  qty: number
  note: string
  /** Precio puesto a mano por pieza (centavos); si falta, lo calcula el cotizador. */
  manualCents?: number
  /** 3 = con los precios por metro de hoy. Los renglones de antes no lo traen y se cobran como siempre. */
  tv?: 3 | 4 | 5 | 4
  /** Cocina en L (1) o en U (2): esquinas que no se cobran dos veces. */
  corners?: number
  /** Cajas o paquetes en que se lleva (para las etiquetas). */
  cajas?: number
  /**
   * En varias casas iguales: `qty` es el total de todas juntas, no por casa (lo que se agregó o se contó a mano en la cotización).
   * Se conserva aunque sea una sola casa, para que no se multiplique si después son más.
   */
  suelto?: boolean
  /** Solo al reabrir una casa guardada (no se guarda): lo que ya se cobró por el renglón, que se respeta mientras siga igual. */
  cobrado?: { cents: number; de: string; titulo: string; casas: string; item: import('./quotes').QuoteItemInput }
}

export interface HouseTemplate { id: string; name: string; lines: HouseLine[] }

/** Datos de la casa guardados con la cotización. */
export interface HouseInfo { m2?: number; casas?: number; descPct?: number; /** Distancia a la casa. */ km?: number }
