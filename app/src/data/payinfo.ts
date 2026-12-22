// Datos de pago del negocio (CLABE, banco, titular y enlace de pago) para cotizaciones, comprobantes y enlaces.
import { db } from './db'
import type { Business, PayInfo } from './types'

export const CLABE_RE = /^\d{18}$/

/** Dígito verificador de la CLABE: pesos 3, 7, 1 sobre los primeros 17 dígitos; atrapa un número mal tecleado. */
export function clabeOk(clabe: string): boolean {
  if (!CLABE_RE.test(clabe)) return false
  const w = [3, 7, 1]
  const sum = [...clabe.slice(0, 17)].reduce((s, d, i) => s + ((Number(d) * w[i % 3]) % 10), 0)
  return (10 - (sum % 10)) % 10 === Number(clabe[17])
}

/** Los 3 primeros dígitos de la CLABE dicen de qué banco es. Solo los más comunes; los demás se escriben a mano. */
const CLABE_BANKS: Record<string, string> = {
  '002': 'Banamex', '012': 'BBVA', '014': 'Santander', '021': 'HSBC', '030': 'BanBajío', '036': 'Inbursa', '044': 'Scotiabank', '058': 'Banregio',
  '072': 'Banorte', '127': 'Banco Azteca', '137': 'BanCoppel', '638': 'Nu', '646': 'STP',
}
export const clabeBank = (clabe: string): string | undefined => CLABE_BANKS[clabe.replace(/\s/g, '').slice(0, 3)]

export async function savePayInfo(businessId: string, p: PayInfo | undefined): Promise<void> {
  if (p) {
    const clabe = p.clabe.replace(/\s/g, '')
    if (clabe && !CLABE_RE.test(clabe)) throw new Error('La CLABE debe tener 18 números')
    if (clabe && !clabeOk(clabe)) throw new Error('Revisa la CLABE: un número no cuadra')
    if (p.link && !/^https:\/\//.test(p.link.trim())) throw new Error('El enlace de pago debe empezar con https://')
    p = { bank: p.bank.trim(), clabe, holder: p.holder.trim(), ...(p.link?.trim() && { link: p.link.trim() }) }
    if (!p.bank && !p.clabe && !p.holder && !p.link) p = undefined
  }
  await db.business.update(businessId, { payInfo: p, updatedAt: new Date().toISOString() })
}

/** «1234 5678 …» en grupos de 4 para leerla fácil. */
export const prettyClabe = (c: string) => c.replace(/(\d{4})(?=\d)/g, '$1 ')

/** Las líneas de «Datos para tu pago», con el título primero (vacío si no hay datos). */
export function payLines(b: Pick<Business, 'payInfo'>, lang?: 'en'): string[] {
  const p = b.payInfo
  if (!p || (!p.clabe && !p.link)) return []
  const en = lang === 'en'
  return [
    en ? 'Payment details:' : 'Datos para tu pago:',
    ...(p.bank ? [`${en ? 'Bank' : 'Banco'}: ${p.bank}`] : []),
    ...(p.clabe ? [`CLABE: ${prettyClabe(p.clabe)}`] : []),
    ...(p.holder ? [`${en ? 'Account holder' : 'A nombre de'}: ${p.holder}`] : []),
    ...(p.link ? [`${en ? 'Pay by card' : 'Pago con tarjeta'}: ${p.link}`] : []),
  ]
}
