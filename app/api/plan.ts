// Del plano a la cotización: Claude mira la foto del plano arquitectónico y saca las puertas, closets, cocina y demás
// muebles con sus medidas, por cuarto. La app calcula los precios con los costos del negocio.
import Anthropic from '@anthropic-ai/sdk'
import { allowed } from './_auth.js'

export const config = { maxDuration: 60 }

const MAX_IMAGE = 4_500_000

const SYSTEM = `Eres el ayudante de una carpintería en Tepatitlán, Jalisco, que hace puertas de tambor, cocinas integrales, closets, muebles de baño, muebles de TV y barras para casas. Te mandan la foto de un plano arquitectónico (de planta) de una casa o departamento.

Tu trabajo: hacer la lista de lo que la carpintería podría hacer en esa casa, cuarto por cuarto, con sus medidas en METROS.

Qué buscar:
- Puertas interiores y la principal: cada puerta con su ancho (el claro del vano; casi siempre 0.70 a 1.00 m) y alto (si no se ve, 2.10 m). No cuentes ventanas, canceles de baño de vidrio ni puertas corredizas de aluminio.
- Closets: el largo del hueco del closet (ancho) y alto 2.40 m si no se indica.
- Cocina: el largo de la cubierta de muebles bajos y el de las alacenas (normalmente el mismo muro). Si es en L pon el largo total de los dos muros y esquinas = 1; en U, esquinas = 2.
- Barra o isla si aparece. Mueble de baño en cada baño con lavabo (tipo "otro"). Cuarto de lavado o mueble de TV solo si el plano los marca.

Medidas:
- Usa las cotas del plano. Si el plano está en centímetros o milímetros, conviértelo a metros. Si una medida no viene, estímala por proporción con las que sí vienen y dilo en "supuestos".
- "cuarto": el nombre que trae el plano (Recámara 1, Recámara principal, Baño, Cocina, Sala…). Si no trae nombre, ponle uno claro.
- "m2": los metros cuadrados de construcción si vienen en el plano o se pueden calcular de las cotas generales; 0 si no se puede.
- Usa solo los tipos de la lista. "confianza": alta si las cotas se leen bien, media si estimaste varias, baja si casi todo es estimado.
- Si la foto no es un plano, regresa la lista vacía y dilo en "supuestos".`

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function POST(request: Request): Promise<Response> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!token) return json({ error: 'sin_sesion', message: 'Entra a tu cuenta en «Cuenta y nube» para usar el asistente.' }, 401)
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: 'sin_llave', message: 'El asistente todavía no está activado: falta la llave de Anthropic en el servidor.' }, 503)
  let body: PlanBody
  try { body = ((await request.json()) ?? {}) as PlanBody } catch { return json({ error: 'peticion', message: 'La petición no es válida.' }, 400) }
  try {
    if (!(await allowed(token))) return json({ error: 'sin_permiso', message: 'Tu sesión no tiene un negocio en la cuenta. Entra de nuevo en «Cuenta y nube».' }, 403)
  } catch { return json({ error: 'servidor', message: 'No se pudo comprobar tu sesión. Intenta de nuevo.' }, 502) }
  return readPlan(body)
}

export type PlanBody = { image?: string; mediaType?: string; text?: string; types?: { key: string; name: string }[] }

export async function readPlan(body: PlanBody): Promise<Response> {
  const image = typeof body.image === 'string' ? body.image : ''
  const mediaType = body.mediaType === 'image/png' ? 'image/png' : 'image/jpeg'
  if (!image) return json({ error: 'peticion', message: 'Manda la foto del plano.' }, 400)
  if (image.length > MAX_IMAGE) return json({ error: 'largo', message: 'La foto pesa demasiado. Tómala otra vez o recórtala.' }, 413)
  const types = (Array.isArray(body.types) ? body.types : []).filter((t) => t && /^[a-z0-9_]{2,40}$/.test(t.key)).slice(0, 40)
  const keys = [...new Set([...types.map((t) => t.key), 'puerta', 'otro'])]
  const list = [...types, ...(types.some((t) => t.key === 'puerta') ? [] : [{ key: 'puerta', name: 'Puerta' }]), { key: 'otro', name: 'Otro mueble (baño, lavado, etc.)' }].map((t) => `- ${t.key}: ${t.name}`).join('\n')
  const text = typeof body.text === 'string' ? body.text.slice(0, 1000) : ''
  const schema = {
    type: 'object',
    properties: {
      renglones: { type: 'array', items: { type: 'object', properties: { tipo: { type: 'string', enum: keys }, nombre: { type: 'string' }, cuarto: { type: 'string' }, ancho: { type: 'number' }, alto: { type: 'number' }, cantidad: { type: 'integer' }, esquinas: { type: 'integer' }, nota: { type: 'string' } }, required: ['tipo', 'nombre', 'cuarto', 'ancho', 'alto', 'cantidad', 'esquinas', 'nota'], additionalProperties: false } },
      m2: { type: 'number' },
      supuestos: { type: 'array', items: { type: 'string' } },
      confianza: { type: 'string', enum: ['alta', 'media', 'baja'] },
    },
    required: ['renglones', 'm2', 'supuestos', 'confianza'],
    additionalProperties: false,
  }
  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      // Planos: Claude Sonnet 5.6, que lee bien las cotas de una foto. Si declina, la API reintenta con su respaldo.
      model: 'claude-sonnet-5-6',
      max_tokens: 8000,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mediaType, data: image } }, { type: 'text', text: `<tipos>\n${list}\n</tipos>\n\nNotas del carpintero: ${text.trim() || '(ninguna)'}` }] }],
    })
    if (response.stop_reason === 'refusal') return json({ error: 'rechazo', message: 'No pude leer esa foto. Prueba con otra.' }, 200)
    if ((response.stop_reason as string) === 'schema_enforcement_failed') return json({ error: 'api', message: 'La lectura salió mal y no se usó. Intenta de nuevo.' }, 502)
    if (response.stop_reason === 'max_tokens') return json({ error: 'corte', message: 'El plano trae demasiado; recórtalo en dos fotos.' }, 502)
    const raw = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    const out = JSON.parse(raw) as { renglones: { tipo: string; nombre: string; cuarto: string; ancho: number; alto: number; cantidad: number; esquinas: number; nota: string }[]; m2: number; supuestos: string[]; confianza: string }
    const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v * 100) / 100 : 0)
    const cut = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
    const lines = out.renglones.filter((r) => keys.includes(r.tipo)).slice(0, 80).map((r) => ({ type: r.tipo, name: cut(r.nombre, 60) || 'Mueble', place: cut(r.cuarto, 60), ancho: num(r.ancho, 30), alto: num(r.alto, 5), qty: Math.max(1, Math.min(50, Math.round(r.cantidad || 1))), corners: Math.max(0, Math.min(2, Math.round(r.esquinas || 0))), note: cut(r.nota, 120) }))
    return json({ lines, m2: num(out.m2, 5000), assumptions: out.supuestos.slice(0, 10).map((x) => cut(x, 200)), confidence: out.confianza })
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: 'api', message: 'No se entendió la respuesta del asistente. Intenta de nuevo.' }, 502)
    if (error instanceof Anthropic.AuthenticationError) return json({ error: 'llave', message: 'La llave de Anthropic del servidor no es válida. Revísala en Vercel.' }, 503)
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'limite', message: 'Hay muchas peticiones a la vez. Espera un momento e intenta de nuevo.' }, 429)
    if (error instanceof Anthropic.APIError) return json({ error: 'api', message: 'El asistente no pudo leer el plano. Intenta de nuevo en un momento.' }, 502)
    return json({ error: 'conexion', message: 'No se pudo conectar con el asistente. Intenta de nuevo.' }, 502)
  }
}
