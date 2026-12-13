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
        const el = e.target
        let v = el.value
        const at = el.selectionStart ?? v.length
        // Teclados que solo traen coma: la coma recién tecleada vale como punto decimal.
        if ((e.nativeEvent as InputEvent).data === ',' && v[at - 1] === ',' && !v.includes('.')) v = `${v.slice(0, at - 1)}.${v.slice(at)}`
        caret.current = liveMoney(v.slice(0, at)).replace(/,/g, '').length
        onChange(liveMoney(v))
      }}
    />
  )
}
