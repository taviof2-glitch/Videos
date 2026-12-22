import { useState } from 'react'
import DateInput from './DateInput'
import { isOffDay, saveOffDays } from '../data/quoter'
import type { Business } from '../data/types'

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** «24 dic (cada año)» o «2 ene 2027». */
const dayLabel = (d: string) => (d.length === 5 ? `${Number(d.slice(3))} ${MES[Number(d.slice(0, 2)) - 1]} (cada año)` : `${Number(d.slice(8))} ${MES[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`)

/** Días que el taller no trabaja (vacaciones, fiestas): la fecha de entrega de las cotizaciones los brinca. Se guardan al momento. */
export default function OffDays({ business }: { business: Business }) {
  const days = business.quoter?.diasNo ?? []
  const [date, setDate] = useState('')
  const [yearly, setYearly] = useState(false)
  const [err, setErr] = useState('')
  const save = (list: string[]) => saveOffDays(business.id, list).then(() => setErr(''), () => setErr('No se pudo guardar. Vuelve a intentar.'))
  const add = () => {
    const d = yearly ? date.slice(5) : date
    if (!isOffDay(d)) return setErr('Elige un día.')
    setDate('')
    void save([...days, d])
  }
  return (
    <details className="card form fold-card">
      <summary><h2>Días que no trabajas</h2></summary>
      <p className="muted">Los domingos y los días festivos oficiales ya se brincan solos al calcular la entrega. Aquí apunta tus vacaciones o las fiestas del pueblo.</p>
      {days.length > 0
        ? <div className="chips wrap">{days.map((d) => <button key={d} type="button" className="chip del" aria-label={`Quitar ${dayLabel(d)}`} onClick={() => void save(days.filter((x) => x !== d))}>✕ {dayLabel(d)}</button>)}</div>
        : <p className="empty-line">Ningún día apuntado.</p>}
      <label>
        Día que no se trabaja
        <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="check"><input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} /><span>Se repite cada año</span></label>
      <button type="button" className="btn ghost" disabled={!date} onClick={add}>Agregar día</button>
      {err && <p className="notice bad" role="alert">{err}</p>}
    </details>
  )
}
