import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react'

/** "1500.5" -> "1,500.5": solo dígitos, un punto y dos decimales, con comas de miles. */
export function liveMoney(raw: string): string {
  const clean = raw.replace(/[^\d.]/g, '')
  const dot = clean.indexOf('.')
  const whole = (dot < 0 ? clean : clean.slice(0, dot)).replace(/^0+(?=\d)/, '')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  if (dot < 0) return grouped
  return `${grouped || '0'}.${clean.slice(dot + 1).replace(/\./g, '').slice(0, 2)}`
}

/** true en aparatos con región de coma decimal (España, Argentina…): ahí el teclado numérico no trae punto. */
const COMMA_IS_DECIMAL = (1.1).toLocaleString().includes(',')

/**
 * El texto del campo después de teclear `typed` con el cursor en `at`. La coma solo vale como punto decimal donde la
 * región usa coma decimal; en México es la de miles y se ignora (si no, «1,500.5» se volvía $1.50).
 * `caret` = cuántos dígitos o puntos quedan a la izquierda del cursor.
 */
export function typedMoney(v: string, at: number, typed: string | null, commaIsDecimal = COMMA_IS_DECIMAL): { text: string; caret: number } {
  if (commaIsDecimal && typed === ',' && v[at - 1] === ',' && !v.includes('.')) v = `${v.slice(0, at - 1)}.${v.slice(at)}`
  return { text: liveMoney(v), caret: liveMoney(v.slice(0, at)).replace(/,/g, '').length }
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onChange: (v: string) => void }

/** Campo de dinero: pone las comas de miles mientras escribes y deja el cursor en su lugar. */
export default function MoneyInput({ value, onChange, ...rest }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null) // cuántos dígitos o puntos quedan a la izquierda del cursor
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || caret.current === null || document.activeElement !== el) return
    let pos = 0
    for (let seen = 0; pos < el.value.length && seen < caret.current; pos++) if (el.value[pos] !== ',') seen++
    caret.current = null
    try { el.setSelectionRange(pos, pos) } catch { /* algunos teclados no lo permiten */ }
  })
  return (
    <input
      {...rest}
      ref={ref}
      value={liveMoney(value)}
      inputMode="decimal"
      onChange={(e) => {
        const at = e.target.selectionStart ?? e.target.value.length
        const next = typedMoney(e.target.value, at, (e.nativeEvent as InputEvent).data)
        caret.current = next.caret
        onChange(next.text)
      }}
    />
  )
}
