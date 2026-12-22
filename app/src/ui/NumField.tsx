import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'

/** Lo tecleado a número (acepta punto o coma); `null` si no es un número. */
function parseNum(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** Deja el número dentro de sus topes; sin decimales, lo redondea. */
function clampNum(n: number, o: { min?: number; max?: number; decimals?: boolean }): number {
  const v = o.decimals ? n : Math.round(n)
  return Math.min(o.max ?? Infinity, Math.max(o.min ?? -Infinity, v))
}

const show = (n: number | undefined) => (n === undefined || Number.isNaN(n) ? '' : String(n))
const fmt = (n: number) => n.toLocaleString('es-MX')

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'type'> & {
  /** El valor guardado. `undefined` = campo vacío. */
  value: number | undefined
  /** Se llama una sola vez, al salir del campo o con Enter, ya con el número dentro de sus topes. */
  onCommit: (n: number) => void
  min?: number
  max?: number
  /** Acepta decimales (3.2). Sin esto, redondea a entero. */
  decimals?: boolean
  /** Se puede dejar vacío: avisa con `onClear` en lugar de regresar al valor anterior. */
  onClear?: () => void
  /** Unidad para el aviso de tope: «Máximo 12,000 mm». */
  unit?: string
}

/**
 * Campo para teclear un número sin que la app lo cambie a media escritura: guarda su propio texto, y solo al salir del
 * campo (o con Enter) lo convierte, le aplica mínimo y máximo y lo entrega. Si lo tecleado no es un número, regresa al
 * valor anterior. Si el valor cambia desde fuera (deshacer, abrir un guardado), se pone al día.
 */
export default function NumField({ value, onCommit, min, max, decimals, onClear, unit, onBlur, onKeyDown, onFocus, ...rest }: Props) {
  const [text, setText] = useState(show(value))
  const [note, setNote] = useState('')
  const focused = useRef(false)

  useEffect(() => { if (!focused.current) setText(show(value)) }, [value])
  // El aviso de tope se quita solo.
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 4000); return () => clearTimeout(t) }, [note])

  const commit = (text: string) => {
    const n = parseNum(text)
    if (n === null) {
      if (onClear && !text.trim()) { if (value !== undefined) onClear(); setText(''); return }
      setText(show(value))
      return
    }
    const v = clampNum(n, { min, max, decimals })
    const u = unit ? ` ${unit}` : ''
    if (max !== undefined && n > max) setNote(`Máximo ${fmt(max)}${u}`)
    else if (min !== undefined && n < min) setNote(`Mínimo ${fmt(min)}${u}`)
    setText(show(v))
    if (v !== value) onCommit(v)
  }

  return (
    <>
      <input
        {...rest}
        value={text}
        inputMode={decimals ? 'decimal' : 'numeric'}
        onChange={(e) => {
          setNote('')
          // El medidor láser escribe en el campo aunque no tenga el foco: ahí no habrá «salir del campo», se aplica ya.
          if (focused.current) setText(e.target.value)
          else commit(e.target.value)
        }}
        onFocus={(e) => { focused.current = true; onFocus?.(e) }}
        onBlur={(e) => { focused.current = false; commit(text); onBlur?.(e) }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(text) } onKeyDown?.(e) }}
      />
      {note && <small className="hint num-note" role="status">{note}</small>}
    </>
  )
}
