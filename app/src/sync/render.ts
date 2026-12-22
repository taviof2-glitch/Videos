// Imagen de cómo quedaría el mueble en la foto del cliente: habla con api/_render.ts por /api/furniture?render=1 (Gemini).
import { sessionToken } from './runner'

/** Manda la foto (base64 sin encabezado) y la descripción; regresa la imagen nueva como data URL. */
export async function renderSpace(input: { image: string; mediaType: string; furniture: string; color?: string; extra?: string }): Promise<string> {
  if (!navigator.onLine) throw new Error('Sin conexión. Para hacer la imagen se necesita internet.')
  const t = await sessionToken().catch(() => undefined)
  if (!t) throw new Error('Entra a tu cuenta en «Cuenta y nube» para hacer la imagen.')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 58_000)
  try {
    const res = await fetch('/api/furniture?render=1', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify(input), signal: ctrl.signal })
    const out = (await res.json().catch(() => null)) as { image?: string; mediaType?: string; message?: string } | null
    if (!res.ok || !out?.image) throw new Error(out?.message ?? 'No se pudo hacer la imagen. Vuelve a intentar.')
    return `data:${out.mediaType ?? 'image/png'};base64,${out.image}`
  } catch (e) {
    if (ctrl.signal.aborted) throw new Error('Tardó demasiado. Vuelve a intentar.')
    throw e instanceof Error ? e : new Error('No se pudo hacer la imagen.')
  } finally {
    clearTimeout(timer)
  }
}
