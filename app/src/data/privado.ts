// Lo que cuida todo texto guardado antes de salir del teléfono hacia el asistente. Lo usan el resumen, las consultas y las tarjetas.

export const OCULTO = '[oculto]'
/** ¿El texto trae lo tapado, escrito como sea («[ Oculto ]»)? Guardarlo borraría el dato de verdad: la única revisión, para todos los campos. */
export const traeOculto = (s: unknown): boolean => String(s ?? '').replace(/[\s\p{Cf}]+/gu, '').toLowerCase().includes(OCULTO)

// En el taller se escriben muchas medidas seguidas («2400 1800 1200 600»), y «pin» y «clave» también son herrajes y colores.
// Una tarjeta o una CLABE se reconoce por cómo se agrupan sus números; lo que además parece medida se deja.
const GRUPOS = new Set(['4,4,4,4', '4,6,5', '4,4,4,4,3', '3,3,11,1', '3,3,12', '3,15', '3,14,1', '4,4,4,4,2', '2,4,4,4,4', '3,4,4,4,3', '5,5,5,3', '6,6,6', '3,3,3,3,3,3', '9,9', '6,12', '3,3,6,6', '3,3,5,6', '3,3,10,2', '3,3,4,4,4', '3,3,4,4,3,1', '3,3,8,4'])
/** El último número de una CLABE sale de los otros 17. */
const esClabe = (d: string) => d.length === 18 && (10 - ([...d.slice(0, 17)].reduce((s, x, i) => s + ((Number(x) * [3, 7, 1][i % 3]) % 10), 0) % 10)) % 10 === Number(d[17])
/** Ningún mueble ni hoja pasa de 6.10 m. `antes` y `luego`: lo que está escrito a los lados. */
function sonMedidas(g: string[], antes: string, luego: string): boolean {
  if (g.some((x) => x.length > 4 || x[0] === '0' || Number(x) > 6100)) return false
  return g.every((x) => Number(x) % 5 === 0) || /^\s?(mm|cm|mil[ií]metros|cent[ií]metros)\b/i.test(luego) || /\b(medidas?|miden?|largos?|anchos?|altos?|muros?)\b[^\d]{0,20}$/i.test(antes)
    || (g.join() !== '4,4,4,4' && g.join('').length === 18 && !esClabe(g.join('')))
}
/** Tapa las tarjetas y cuentas escritas en grupos: «012 180 0123 4567 8901», «4152-3138-…», «012.180.…». */
const sinCuentas = (s: string) => s.replace(/\d+(?:(?: - |[ .·–-])\d+)+/g, (todo, at: number) => {
  const nums = [...todo.matchAll(/\d+/g)].map((m) => ({ d: m[0], a: m.index, z: m.index + m[0].length }))
  let out = '', van = 0
  for (let i = 0; i < nums.length; i++) for (let k = Math.min(6, nums.length - i); k >= 2; k--) {
    const v = nums.slice(i, i + k), g = v.map((x) => x.d), z = v[k - 1].z
    if (!GRUPOS.has(g.map((x) => x.length).join()) || sonMedidas(g, s.slice(0, at + v[0].a), s.slice(at + z))) continue
    out += todo.slice(van, v[0].a) + OCULTO; van = z; i += k - 1
    break
  }
  return out + todo.slice(van)
})
/** 32 letras o números pegados son una llave, menos si es una suma de medidas: «120x60x45+240x60x45+…». */
const sinLlaves = (s: string) => s.replace(/[A-Za-z0-9+/_=-]{32,}/g, (t) => (/[x+]/i.test(t) && t.split(/[+/_=-]+/).every((x) => /^(\d{1,4}(x\d{1,4})*(mm|cm|m)?)?$/i.test(x)) ? t : OCULTO))

const UNIDAD = String.raw`(?:mm|cm|mts?|m|metros?|mil[ií]metros?|cent[ií]metros?|pulgadas?|pulg|kg|pzas?|piezas?|"|'')(?![\p{L}\d])`
/** Un número que es medida o cantidad: «35 mm», «3/8», «120x60», o uno o dos números solos. */
const MEDIDA = String.raw`(?<![\p{L}\d])(?:\d{1,4}(?:(?: ?[x×] ?|[.,/])\d{1,4})* ?${UNIDAD}|\d{1,4}(?: ?[x× ]? ?[x×] ?\d{1,4})+(?![\p{L}\d])|\d{1,2}(?:/\d{1,2})?(?![\p{L}\d]|[-/ ]\d))`
const CLAVE = new RegExp(String.raw`(?<![\p{L}\d])(pin|nip|clave)(?![\p{L}\d])(?! (?:del?|de la) (?:colou?r|material|tablero|melamina|mdf|herraje|bisagra|jaladera|producto|mueble|pieza|cat[aá]logo|art[ií]culo|modelo|proveedor|tela|chapacinta|cubrecanto)(?!\p{L}))((?:${MEDIDA}|[^.;/\d]){0,30}?)(?!${MEDIDA})(\d(?:[ -]\d){2,}(?!\d)|\d\d[ -]\d\d(?!\d)|[^\s;/]*\d\S*)`, 'giu')

/** Un texto guardado, en un renglón y sin lo que nunca debe salir: enlaces privados, cuentas, llaves ni PIN. */
export const sinPrivado = (s: unknown): string => sinCuentas(sinLlaves(String(s ?? '')
  .replace(/[<>]/g, ' ').replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ')
  .replace(/https?:\/\/([^\s/?#]+)\S*/gi, '$1').replace(/\S*\/(?:c|s|v|g|cotiza)\/[\w-]{6,}\S*/gi, OCULTO)
  .replace(/data:\S+/gi, OCULTO))
  .replace(/\b(contrase[nñ]a|password)\b[^.;/]{0,25}?\S*\d\S*/gi, `$1 ${OCULTO}`)
  // Dicho que es una cuenta, da igual cómo la agruparon.
  .replace(/\b(clabe|tarjeta|(?<!en )cuenta)\b(\D{0,25})\d(?:[ .·–-]{0,3}\d){14,}/gi, `$1$2${OCULTO}`)
  .replace(/\d{15,}/g, OCULTO))
  .replace(CLAVE, `$1 ${OCULTO}`)
  .replace(/\s+/g, ' ').trim()

/** Las primeras `max` letras, sin partir un emoji a la mitad (medio emoji hace que el servidor de la IA rechace todo). */
export const corta = (s: string, max: number): string => (s.length <= max ? s : s.slice(0, max).replace(/[\uD800-\uDBFF]$/, ''))
/** Lo mismo con las últimas `max`. */
export const cola = (s: string, max: number): string => (s.length <= max ? s : s.slice(-max).replace(/^[\uDC00-\uDFFF]/, ''))
