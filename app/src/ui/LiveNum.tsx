import { useRef, useState, type InputHTMLAttributes } from 'react'
import { readNumber } from '../data/number'

const parse = (t: string) => readNumber(t) ?? 0

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'type'> & {
  value: number
  /** Se llama en cada tecla con el número escrito (0 si el campo está vacío o no es un número). */
  onChange: (n: number) => void
}

/**
 * Campo de número que mueve el precio en cada tecla y se pone al día cuando el valor cambia por fuera (abrir una
 * cotización guardada, «Pasar al cotizador», una medida común). Guarda su propio texto para no estorbar al escribir
 * («7.» o el campo vacío se quedan como están mientras tiene el foco).
 */
export default function LiveNum({ value, onChange, onFocus, onBlur, inputMode = 'decimal', ...rest }: Props) {
  const [text, setText] = useState(String(value))
  const [seen, setSeen] = useState(value)
  const focused = useRef(false)
  if (value !== seen) {
    setSeen(value)
    if (parse(text) !== value && !(focused.current && !text.trim())) setText(String(value))
  }
  return (
    <input
      {...rest}
      value={text}
      inputMode={inputMode}
      onChange={(e) => { setText(e.target.value); onChange(parse(e.target.value)) }}
      onFocus={(e) => { focused.current = true; onFocus?.(e) }}
      onBlur={(e) => { focused.current = false; if (parse(text) !== value) setText(String(value)); onBlur?.(e) }}
    />
  )
}
