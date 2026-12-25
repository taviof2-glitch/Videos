import type { DosDeForm } from '../data/quoter'
import type { Paredes } from '../data/precioMetro'

const QUE: Record<Paredes, string> = { 0: 'empotrado', 1: 'con paredes', 2: 'con paredes y más trabajo' }

/** Pasa de la hoja: la puerta va del máximo y arriba lleva un fijo. Con un toque, mejor el maletero aparte con sus puertas. */
export function AvisoFijo({ nota, onAparte }: { nota?: string; onAparte?: () => void }) {
  if (!nota) return null
  const [dice] = nota.split(' Si lo prefieres')
  return <div className="note-box info price-drift" role="status"><span>{dice}</span>{onAparte && <div className="price-drift-btns"><button type="button" className="btn ghost small" onClick={onAparte}>Mejor maletero aparte</button></div>}</div>
}

/**
 * El mismo clóset cobrado por metro y por material: se ven los dos, cuál conviene y se escoge con un toque.
 * `onParedes`: si se cotiza solo por metro, aquí se dice si va empotrado o lleva paredes; `onDificil`: si ya se sabe que las lleva.
 */
export default function ClosetPrecio({ x, money, onCobro, onParedes, onDificil, onMedidas }: {
  x: DosDeForm; money: (centavos: number) => string; onCobro?: (c: 'metro' | 'material') => void; onParedes?: (p: Paredes) => void; onDificil?: (si: boolean) => void; onMedidas?: () => void
}) {
  const pesos = (n: number) => money(Math.round(n * 100)), dif = Math.abs(x.metro - x.material)
  const opcion = (k: 'metro' | 'material', titulo: string) => (
    <button type="button" className={x.va === k ? 'on' : ''} aria-pressed={x.va === k} disabled={!onCobro} onClick={() => onCobro?.(k)}>
      <span className="closet-op"><small>{titulo}</small><strong>{pesos(x[k])}</strong></span>
    </button>
  )
  return (
    <fieldset className="grupo closet-precio">
      <legend>Precio del clóset</legend>
      {onParedes && (
        <div className="seg three" role="group" aria-label="Cómo va el clóset">
          {([[0, 'Empotrado'], [1, 'Con paredes'], [2, 'Más difícil']] as const).map(([p, t]) => <button key={p} type="button" className={x.paredes === p ? 'on' : ''} aria-pressed={x.paredes === p} onClick={() => onParedes(p)}>{t}</button>)}
        </div>
      )}
      {onCobro
        ? <div className="seg" role="group" aria-label="Cómo se cobra">{opcion('metro', 'Por metro')}{opcion('material', 'Por material')}</div>
        : <div className="fixed-totals" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}><div><small className="muted">Por metro</small><strong>{pesos(x.metro)}</strong></div><div><small className="muted">Por material{x.aprox && ', más o menos'}</small><strong>{pesos(x.material)}</strong></div></div>}
      <small className="muted" aria-live="polite">
        {x.mejor === 'igual' ? 'Los dos salen casi igual: cobra como quieras.' : `Te conviene por ${x.mejor}: son ${pesos(dif)} más.`} El de metro es {QUE[x.paredes]}. Sin flete.
        {onMedidas && <> Para cobrarlo por material, <button type="button" className="link" onClick={onMedidas}>ponle sus medidas</button>.</>}
      </small>
      {onDificil && x.paredes > 0 && <label className="check"><input type="checkbox" checked={x.paredes === 2} onChange={(e) => onDificil(e.target.checked)} /><span>Da más trabajo de lo normal (sube el precio por metro)</span></label>}
    </fieldset>
  )
}
