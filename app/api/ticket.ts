// Ticket de compra: Claude lee la foto del ticket (maderería, ferretería…) y saca proveedor, fecha, total y artículos.
// Cada artículo se relaciona con el «Material del taller» que ya existe, si se parece. Nada se guarda aquí:
// la app muestra lo leído para revisarlo y solo lo registra si la persona confirma.
import Anthropic from '@anthropic-ai/sdk'
import { allowed } from './_auth.js'

export const config = { maxDuration: 60 }

const MAX_IMAGE = 4_000_000
const MAX_MATERIALS = 200

type Material = { id: string; name: string; unit: string }

const SYSTEM = `Eres el ayudante de una carpintería de muebles de melamina en Tepatitlán, Jalisco. Te mandan la foto de un ticket o nota de compra (maderería, ferretería, tlapalería, herrajes) y la lista del material que el taller lleva en existencia.

Tu trabajo: leer el ticket y regresar sus datos.

Reglas:
- Copia lo que dice el ticket; no inventes artículos ni precios. Si algo no se lee, ponlo lo más probable y dilo en "dudas".
- "proveedor": el nombre de la tienda (sin RFC, dirección ni «S.A. de C.V.»). Si es uno de la lista de proveedores del taller, usa exactamente ese nombre (p. ej. «MAXIMADERAS SA DE CV» es «Maximaderas»). Vacío si no se ve.
- "fecha": AAAA-MM-DD si se ve; vacío si no.
- Precios en pesos mexicanos. "precio_unitario" es por pieza/hoja/metro; si el ticket solo trae el importe de la línea, divídelo entre la cantidad.
- "total": el total a pagar del ticket (con IVA si lo trae).
- "material_id": el id de la lista de material del taller que es el mismo artículo (p. ej. «MELAMINA BCO 15MM 1.22X2.44» es «Hoja de melamina 15 mm»). Vacío si no hay uno igual.
- "nombre": un nombre corto y claro en español para el artículo, como lo diría un carpintero (p. ej. «Hoja de melamina blanca 15 mm», «Bisagra cierre suave»).
- "unidad": hojas, piezas, pares, metros, litros o cajas.
- "es_material": false para cosas que no son material del taller (refrescos, gasolina, comisiones, envío).`

const SYSTEM_LISTA = `Eres el ayudante de una carpintería de muebles de melamina en Tepatitlán, Jalisco. Te mandan la lista de precios de un proveedor (foto, captura o PDF de maderería, ferretería o herrajes) y la lista del material que el taller lleva en existencia.

Tu trabajo: sacar cada artículo de la lista con su precio.

Reglas:
- Copia lo que dice la lista; no inventes artículos ni precios. Si algo no se lee, dilo en "dudas".
- "proveedor": el nombre de la tienda si se ve (sin RFC ni «S.A. de C.V.»). Si es uno de los proveedores del taller, usa exactamente ese nombre. Vacío si no se ve.
- "fecha": la fecha de la lista en AAAA-MM-DD si se ve; vacío si no.
- "precio_unitario": el precio en pesos por pieza/hoja/metro. Si la lista trae precio sin IVA y con IVA, usa el que lleva IVA. Si trae varios precios por volumen, usa el de una pieza.
- "cantidad": siempre 1. "total": 0.
- "material_id": el id del material del taller que es el mismo artículo. Vacío si no hay uno igual.
- "nombre": un nombre corto y claro en español, como lo diría un carpintero (p. ej. «Hoja de melamina blanca 15 mm»).
- "unidad": hojas, piezas, pares, metros, litros o cajas.
- "es_material": true solo para lo que usa una carpintería (tableros, cantos, herrajes, tornillos, pegamento, barniz). Si la lista es muy larga, deja fuera lo que una carpintería de melamina no usa.`

const SYSTEM_PAGO = `Eres el ayudante de una carpintería en Tepatitlán, Jalisco. Te mandan la captura de un comprobante de pago que mandó un cliente: transferencia SPEI, depósito en banco o tienda, o pago con app (BBVA, Banorte, Santander, Mercado Pago, Nu, Spin, OXXO…).

Tu trabajo: leer el comprobante y regresar sus datos.

Reglas:
- Copia lo que dice el comprobante; no inventes nada. Lo que no se vea va vacío (o 0 si es el monto) y lo dices en "dudas".
- "es_comprobante": false si la imagen no es un comprobante de pago.
- "monto": la cantidad transferida o depositada, en pesos (sin comisiones).
- "fecha": el día de la operación en AAAA-MM-DD; vacío si no se ve.
- "ordenante": el nombre de quien pagó (titular de la cuenta de origen). Vacío si no se ve.
- "beneficiario": el nombre de quien recibió.
- "banco": el banco o app de donde salió el dinero.
- "concepto": el concepto o motivo de pago que escribió el cliente.
- "referencia": la clave de rastreo, folio o número de referencia.`

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function POST(request: Request): Promise<Response> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!token) return json({ error: 'sin_sesion', message: 'Entra a tu cuenta en «Cuenta y nube» para usar el asistente.' }, 401)
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: 'sin_llave', message: 'El asistente todavía no está activado: falta la llave de Anthropic en el servidor.' }, 503)

  let body: { image?: string; mediaType?: string; materials?: Material[]; suppliers?: string[]; kind?: string }
  try {
    body = ((await request.json()) ?? {}) as typeof body
  } catch {
    return json({ error: 'peticion', message: 'La petición no es válida.' }, 400)
  }
  const image = typeof body.image === 'string' ? body.image : ''
  const kind = body.kind === 'lista' || body.kind === 'pago' ? body.kind : 'ticket'
  const pdf = kind === 'lista' && body.mediaType === 'application/pdf'
  const mediaType = body.mediaType === 'image/png' ? 'image/png' : 'image/jpeg'
  const materials = (Array.isArray(body.materials) ? body.materials : []).filter((m) => m && typeof m.id === 'string' && typeof m.name === 'string' && typeof m.unit === 'string').slice(0, MAX_MATERIALS)
  if (!image) return json({ error: 'peticion', message: 'Manda la foto del ticket.' }, 400)
  if (image.length > MAX_IMAGE) return json({ error: 'largo', message: pdf ? 'El PDF pesa demasiado. Manda una foto de la hoja que te interesa.' : 'La foto pesa demasiado. Toma otra o recórtala.' }, 413)

  try {
    if (!(await allowed(token))) return json({ error: 'sin_permiso', message: 'Tu sesión no tiene un negocio en la cuenta. Entra de nuevo en «Cuenta y nube».' }, 403)
  } catch {
    return json({ error: 'servidor', message: 'No se pudo comprobar tu sesión. Intenta de nuevo.' }, 502)
  }

  const suppliers = (Array.isArray(body.suppliers) ? body.suppliers : []).filter((s) => typeof s === 'string').map((s) => s.slice(0, 80)).slice(0, 100)
  const ids = materials.map((m) => m.id)
  const list = materials.map((m) => `- ${m.id}: ${m.name.slice(0, 80)} (${m.unit.slice(0, 20)})`).join('\n') || '(todavía no hay material registrado)'
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    pdf ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: image } } : { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
    kind === 'pago' ? { type: 'text', text: 'Lee el comprobante de pago de la imagen.' } : { type: 'text', text: `<material_del_taller>\n${list}\n</material_del_taller>\n<proveedores_del_taller>\n${suppliers.join('\n') || '(ninguno)'}\n</proveedores_del_taller>\n\n${kind === 'lista' ? 'Saca los artículos y precios de esta lista de precios.' : 'Lee el ticket de la foto.'}` },
  ]
  const schema = {
    type: 'object',
    properties: {
      proveedor: { type: 'string' },
      fecha: { type: 'string' },
      total: { type: 'number' },
      lineas: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            texto_ticket: { type: 'string' },
            nombre: { type: 'string' },
            cantidad: { type: 'number' },
            unidad: { type: 'string', enum: ['hojas', 'piezas', 'pares', 'metros', 'litros', 'cajas'] },
            precio_unitario: { type: 'number' },
            material_id: { type: 'string' },
            es_material: { type: 'boolean' },
          },
          required: ['texto_ticket', 'nombre', 'cantidad', 'unidad', 'precio_unitario', 'material_id', 'es_material'],
          additionalProperties: false,
        },
      },
      dudas: { type: 'array', items: { type: 'string' } },
    },
    required: ['proveedor', 'fecha', 'total', 'lineas', 'dudas'],
    additionalProperties: false,
  }

  const paySchema = {
    type: 'object',
    properties: {
      es_comprobante: { type: 'boolean' }, monto: { type: 'number' }, fecha: { type: 'string' }, ordenante: { type: 'string' }, beneficiario: { type: 'string' },
      banco: { type: 'string' }, concepto: { type: 'string' }, referencia: { type: 'string' }, dudas: { type: 'array', items: { type: 'string' } },
    },
    required: ['es_comprobante', 'monto', 'fecha', 'ordenante', 'beneficiario', 'banco', 'concepto', 'referencia', 'dudas'],
    additionalProperties: false,
  }
  const what = kind === 'pago' ? 'el comprobante' : kind === 'lista' ? 'la lista' : 'el ticket'

  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      // Fotos: Claude Sonnet 5.6. Si declina, la API reintenta con su respaldo.
      model: 'claude-sonnet-5-6',
      max_tokens: kind === 'lista' ? 12000 : 6000,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: kind === 'pago' ? paySchema : schema } },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: kind === 'pago' ? SYSTEM_PAGO : kind === 'lista' ? SYSTEM_LISTA : SYSTEM,
      messages: [{ role: 'user', content }],
    })
    if (response.stop_reason === 'refusal') return json({ error: 'rechazo', message: 'No pude leer esa foto. Prueba con otra.' }, 200)
    if ((response.stop_reason as string) === 'schema_enforcement_failed') return json({ error: 'api', message: 'La lectura salió mal y no se usó. Intenta de nuevo.' }, 502)
    if (response.stop_reason === 'max_tokens') return json({ error: 'corte', message: kind === 'lista' ? 'La lista es muy larga. Manda una hoja a la vez.' : 'El ticket es muy largo. Toma la foto en dos partes.' }, 502)
    const raw = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    if (kind === 'pago') {
      const pay = JSON.parse(raw) as { es_comprobante: boolean; monto: number; fecha: string; ordenante: string; beneficiario: string; banco: string; concepto: string; referencia: string; dudas: string[] }
      const cut = (s: string, n = 80) => (typeof s === 'string' ? s : '').slice(0, n)
      return json({ pay: { isReceipt: !!pay.es_comprobante, amountCents: Math.max(0, Math.round((Number(pay.monto) || 0) * 100)), date: /^\d{4}-\d{2}-\d{2}$/.test(pay.fecha) ? pay.fecha : '', payer: cut(pay.ordenante), payee: cut(pay.beneficiario), bank: cut(pay.banco, 40), concept: cut(pay.concepto, 120), reference: cut(pay.referencia, 60), doubts: (pay.dudas ?? []).slice(0, 6) } })
    }
    const out = JSON.parse(raw) as { proveedor: string; fecha: string; total: number; lineas: { texto_ticket: string; nombre: string; cantidad: number; unidad: string; precio_unitario: number; material_id: string; es_material: boolean }[]; dudas: string[] }
    const lines = out.lineas.slice(0, kind === 'lista' ? 150 : 60).map((l) => ({
      text: l.texto_ticket.slice(0, 120), name: l.nombre.slice(0, 80) || l.texto_ticket.slice(0, 80), quantity: Math.max(0, Math.round(l.cantidad * 100) / 100), unit: l.unidad,
      unitCents: Math.max(0, Math.round(l.precio_unitario * 100)), materialId: ids.includes(l.material_id) ? l.material_id : '', isMaterial: l.es_material,
    }))
    return json({ supplier: out.proveedor.slice(0, 80), date: /^\d{4}-\d{2}-\d{2}$/.test(out.fecha) ? out.fecha : '', totalCents: Math.max(0, Math.round(out.total * 100)), lines, doubts: out.dudas.slice(0, 6) })
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: 'api', message: 'No se entendió la respuesta del asistente. Intenta de nuevo.' }, 502)
    if (error instanceof Anthropic.AuthenticationError) return json({ error: 'llave', message: 'La llave de Anthropic del servidor no es válida. Revísala en Vercel.' }, 503)
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'limite', message: 'Hay muchas peticiones a la vez. Espera un momento e intenta de nuevo.' }, 429)
    if (error instanceof Anthropic.APIError) return json({ error: 'api', message: `El asistente no pudo leer ${what}. Intenta de nuevo en un momento.` }, 502)
    return json({ error: 'conexion', message: 'No se pudo conectar con el asistente. Intenta de nuevo.' }, 502)
  }
}
