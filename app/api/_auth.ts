// Quién puede usar las funciones del servidor: una sesión cuya cuenta es miembro de un negocio de la lista ALLOWED_BUSINESS_IDS.
// (Los archivos que empiezan con _ no se publican como funciones en Vercel.)
export const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://opgiubxgxmzyjatexfzg.supabase.co'
export const SUPABASE_KEY = process.env.VITE_SUPABASE_KEY ?? 'sb_publishable_8pL8BLHSdgbhIdqhmeZBgg_JMZelR-U'

// Las páginas públicas (/s, /c, /g, /cotiza) arman HTML con datos que cualquiera puede haber guardado en su negocio:
// nada entra a la página sin pasar por aquí o por esc().
/** Una imagen incrustada completa (no solo el prefijo): sin comillas ni nada que cierre el atributo. Si no lo es, ''. */
export const safeImg = (s: unknown): string => (typeof s === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : '')
/** Código de moneda de tres letras; cualquier otra cosa haría fallar a Intl.NumberFormat y la página daría error. */
/**
 * Política de contenido de una página pública: nada de fuera, imágenes solo incrustadas y, si la página trae código,
 * solo el que lleva el `nonce` de esta respuesta (lo que se colara en los datos no corre ni puede mandar nada a otro sitio).
 */
export const pageCsp = (nonce?: string) =>
  `default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src ${nonce ? `'nonce-${nonce}'` : "'none'"}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`
export const safeCurrency = (s: unknown): string => (typeof s === 'string' && /^[A-Z]{3}$/.test(s) ? s : 'MXN')

/**
 * Los negocios que pueden usar las funciones (ids separados por coma en ALLOWED_BUSINESS_IDS, en Vercel).
 * Crear una cuenta y un negocio propio no basta: sin esto cualquiera gastaría el saldo de IA o timbraría facturas del dueño.
 * Mientras la variable no exista se acepta cualquier cuenta con negocio, como antes, para no dejar fuera al dueño.
 */
const allowedBusinesses = () => (process.env.ALLOWED_BUSINESS_IDS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)

/** Lo que se espera a la nube para comprobar la sesión: si se cuelga, la función alcanza a contestar con un mensaje claro. */
const SESION_MS = 10_000

/** La sesión es válida y su cuenta es miembro de un negocio permitido. Si la nube no contesta a tiempo, falla. */
export async function allowed(token: string): Promise<boolean> {
  const corte = new AbortController()
  const reloj = setTimeout(() => corte.abort(), SESION_MS)
  try {
    return await comprueba(token, corte.signal)
  } finally {
    clearTimeout(reloj)
  }
}

async function comprueba(token: string, signal: AbortSignal): Promise<boolean> {
  const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const user = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers, signal })
  if (!user.ok) return false
  const mine = await fetch(`${SUPABASE_URL}/rest/v1/rpc/sync_my_businesses`, { method: 'POST', headers, body: '{}', signal })
  if (!mine.ok) return false
  const list = (await mine.json()) as unknown
  if (!Array.isArray(list) || list.length === 0) return false
  const ok = allowedBusinesses()
  return ok.length === 0 || list.some((b: { business_id?: unknown }) => typeof b?.business_id === 'string' && ok.includes(b.business_id.toLowerCase()))
}
