// Las medidas se escriben en centímetros, pero en el taller también se dicen en metros («2.40») y en milímetros («600»).
// Aquí se entiende cualquiera de las tres por el tamaño normal de cada campo, y se avisa cuando no eran centímetros.
import { readNumber } from './number'

export type Leida = { mm: number; /** Cómo se entendió, cuando no se escribió en centímetros. */ aviso?: string; /** La otra medida que pudo querer decir (mm), para cambiarla con un toque. */ otra?: number }

const corto = (n: number, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d)
/** La medida como se escribe en el campo: 783 → «78.3». */
export const cmTexto = (mm: number): string => corto(mm / 10)
/** La medida en metros, para verla junto al campo: 2400 → «2.40 m». */
export const enMetros = (mm: number): string => `${(mm / 1000).toFixed(mm % 10 ? 3 : 2)} m`

/** Desde aquí una medida se dice en centímetros; lo más chico (gruesos, holguras) se queda en milímetros, como se compra. */
const MIN_CM = 35
/** Una nota para la persona con sus medidas en centímetros: «Hueco de 800 × 450 mm» → «Hueco de 80 × 45 cm», «fondo de 3 mm» se queda. */
export const notaCm = (t: string): string =>
  t.replace(/\d+(?:\.\d+)?(?:\s*[×x]\s*\d+(?:\.\d+)?)*\s*mm\b/g, (m) => (m.match(/\d+(?:\.\d+)?/g)!.every((n) => Number(n) >= MIN_CM) ? m.replace(/\d+(?:\.\d+)?/g, (n) => cmTexto(Number(n))).replace(/mm$/, 'cm') : m))

const POR = { cm: 10, mm: 1, m: 1000 } as const
type U = keyof typeof POR

/** Qué tan lejos queda del tamaño normal (0 = adentro). */
const lejos = (mm: number, [min, max]: [number, number]) => (mm <= 0 ? Infinity : mm < min ? Math.log(Math.max(1, min) / mm) : mm > max ? Math.log(mm / max) : 0)

/** Más de esto (veces lo más de lo normal) ya no se ofrece como otra lectura. */
const DE_MAS = 3.5
/** Cuánto se prefieren los centímetros cuando ninguna lectura es clara: el campo dice «cm». */
const PESO_CM = 0.8

/**
 * Lee una medida escrita a mano. Si cabe en centímetros, son centímetros. Si es más chica de lo normal, se toma en metros cuando
 * así queda más cerca. Si es más grande, puede ser en milímetros: gana la lectura que quede más cerca de lo normal y de la medida
 * de siempre (`normal`), con ventaja para los centímetros. Si la otra también pudo ser, viene en `otra` para cambiarla de un toque.
 * `undefined`: está vacío o no es un número.
 */
export function leerCm(texto: string, rangoMm: [number, number] = [1, 6000], normal?: number): Leida | undefined {
  const m = texto.trim().toLowerCase().match(/^(.*?)\s*(mm|cms?|m|mts?|metros?|cent[ií]metros?|mil[ií]metros?)?\.?$/)
  const n = readNumber(m?.[1] ?? '')
  if (n === null) return undefined
  const dijo: U | undefined = !m?.[2] ? undefined : /^(mm|mil)/.test(m[2]) ? 'mm' : /^c/.test(m[2]) ? 'cm' : 'm'
  const mmDe = (u: U) => Math.round(n * POR[u] * 10) / 10
  if (n === 0) return { mm: 0 }
  if (dijo) return { mm: mmDe(dijo) }
  const [min, max] = rangoMm, cm = mmDe('cm'), mm = mmDe('mm'), como = (u: 'mm' | 'm') => `Lo tomé como ${u === 'mm' ? `${corto(n)} mm` : `${corto(n, 3)} m`} = ${cmTexto(mmDe(u))} cm`
  if (cm < min) return lejos(mmDe('m'), rangoMm) < lejos(cm, rangoMm) - 1e-9 ? { mm: mmDe('m'), aviso: como('m') } : { mm: cm }
  if (cm <= max) return { mm: cm }
  const centro = normal && normal > 0 ? normal : Math.sqrt(Math.max(1, min) * max), pena = (x: number) => lejos(x, rangoMm) + Math.abs(Math.log(x / centro))
  if (pena(mm) < pena(cm) - PESO_CM) return { mm, aviso: como('mm'), ...(cm <= max * DE_MAS && { otra: cm }) }
  return { mm: cm, ...(mm >= min / DE_MAS && { otra: mm }) }
}

/**
 * Lo normal de un campo, para leer lo que se escribe. Los que pueden ir en 0 («0 = sin espejo») no dicen su mínimo: se toma
 * uno según su medida de siempre, para que «0.70» sea 70 cm y no 7 mm. No prohíbe el 0.
 */
export const rangoDe = (x: { min?: number; max?: number; def?: number }): [number, number] => {
  const max = x.max ?? 6000
  return [x.min || Math.max(1, Math.round(x.def ? x.def * 0.3 : max * 0.1)), max]
}

/** Lo que hay escrito en un campo de centímetros. `suyo`: lo escribió la persona y falta pasarlo a centímetros. */
export type CampoMedida = { texto: string; mm: number; suyo?: boolean; aviso?: string; otra?: number }
/** El texto que pone la app: siempre son centímetros, no se vuelve a leer. */
export const campoCon = (mm: number): CampoMedida => ({ texto: mm > 0 ? cmTexto(mm) : '', mm })
export function campoEscrito(texto: string, rango?: [number, number], normal?: number): CampoMedida {
  const x = leerCm(texto, rango, normal)
  // «2» de «240» no es una medida todavía: no se dice nada hasta que se vea completa.
  const completa = /[.,]\d/.test(texto) || texto.trim().length > 2
  return { texto, mm: x?.mm ?? 0, suyo: true, ...(completa && x?.aviso && { aviso: x.aviso }), ...(completa && x?.otra && { otra: x.otra }) }
}
/** Al salir del campo queda en centímetros. Si solo se tocó, sin escribir nada, se queda tal cual. */
export const campoAlSalir = (c: CampoMedida): CampoMedida => (c.suyo && c.mm > 0 ? { ...c, texto: cmTexto(c.mm), suyo: undefined } : c)
