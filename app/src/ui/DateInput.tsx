import type { InputHTMLAttributes } from 'react'
import { formatDayLong } from '../data/dates'

/** Campo de fecha que además dice el día de la semana («sábado 5 de diciembre»): el calendario del teléfono solo muestra números. */
export default function DateInput({ value, time, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { value: string; /** Fecha y hora. */ time?: boolean }) {
  const day = value ? formatDayLong(value) : ''
  return (
    <>
      <input type={time ? 'datetime-local' : 'date'} value={value} {...rest} />
      {day && <small className="date-day">{day}</small>}
    </>
  )
}
