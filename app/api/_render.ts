// Foto del espacio del cliente → imagen de cómo quedaría con el mueble (Google Gemini, edición de imagen).
// Opcional: solo funciona si el dueño guardó su llave en Vercel (GEMINI_API_KEY). El modelo se puede cambiar con
// GEMINI_IMAGE_MODEL sin tocar el código. Vive dentro de api/furniture.ts (POST /api/furniture?render=1) por el
// límite de 12 funciones de Vercel.
import { allowed } from './_auth.js'

const MAX_IMAGE = 4_000_000
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

type Body = { image?: string; mediaType?: string; furniture?: string; color?: string; extra?: string }
type Part = { text?: string; inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } }

/** Lo que se le pide al modelo: cambiar solo el mueble y dejar el cuarto igual. */
export function renderPrompt(b: Pick<Body, 'furniture' | 'color' | 'extra'>): string {
  const clean = (s?: string) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 600)
  return [
    'Edit this photo of a real room in a home or business. Show how it would look with new custom-built furniture installed by a carpenter.',
    `Furniture to add (described in Spanish): ${clean(b.furniture) || 'mueble a la medida'}.`,
    b.color ? `Material and color of the furniture: melamina / madera color ${clean(b.color)}.` : '',
    b.extra ? `Extra instructions from the carpenter (Spanish): ${clean(b.extra)}.` : '',
    'If there is old furniture in the place where the new one goes, replace it. Keep everything else exactly the same: walls, floor, ceiling, windows, doors, appliances, lighting, camera angle and perspective.',
    'The furniture must look realistic and buildable: flat panels, clean edges, real proportions that fit the space. Photorealistic result. Do not add people, text, logos or watermarks.',
  ].filter(Boolean).join('\n')
}

export async function renderHandler(request: Request): Promise<Response> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!token) return json({ message: 'Entra a tu cuenta en «Cuenta y nube» para hacer la imagen.' }, 401)
  if (!process.env.GEMINI_API_KEY) return json({ error: 'sin_llave', message: 'La imagen con IA no está activada: falta la llave de Google Gemini en Vercel (GEMINI_API_KEY).' }, 503)
  try {
    if (!(await allowed(token))) return json({ message: 'Tu sesión no tiene un negocio en la cuenta.' }, 403)
  } catch {
    return json({ message: 'No se pudo comprobar tu sesión. Intenta de nuevo.' }, 502)
  }
  const b = (await request.json().catch(() => null)) as Body | null
  if (!b?.image || b.image.length > MAX_IMAGE || !/^[A-Za-z0-9+/=]+$/.test(b.image)) return json({ message: 'Falta la foto o es muy pesada.' }, 400)
  const mime = /^image\/(jpeg|png|webp)$/.test(b.mediaType ?? '') ? b.mediaType! : 'image/jpeg'
  const model = (process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image').replace(/[^\w.-]/g, '')
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: renderPrompt(b) }, { inline_data: { mime_type: mime, data: b.image } }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }),
  }).catch(() => null)
  if (!r) return json({ message: 'No se pudo conectar con Google. Intenta de nuevo.' }, 502)
  const out = (await r.json().catch(() => null)) as { candidates?: { content?: { parts?: Part[] } }[]; error?: { message?: string } } | null
  if (!r.ok) return json({ message: r.status === 404 ? `Google no reconoce el modelo «${model}». Cambia GEMINI_IMAGE_MODEL en Vercel.` : `Google: ${out?.error?.message ?? `error ${r.status}`}` }, 502)
  for (const p of out?.candidates?.[0]?.content?.parts ?? []) {
    const d = p.inlineData?.data ?? p.inline_data?.data
    if (d) return json({ image: d, mediaType: p.inlineData?.mimeType ?? p.inline_data?.mime_type ?? 'image/png' })
  }
  return json({ message: 'Google no regresó imagen (a veces rechaza la foto). Prueba con otra foto o cambia la descripción.' }, 502)
}
