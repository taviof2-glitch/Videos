import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { avisaSobrantes, avisoSobrantes, oyeSobrantes, sobrasText } from '../data/avisoSobrantes'
import { useCan } from './actor'
import { explicar } from './forms'

/**
 * Aviso de los retazos que se guardaron (o salieron) solos al marcar piezas cortadas o cambiar de etapa. Se quita solo.
 * `dentro`: va dentro de la pantalla de cortes, para no tapar sus botones; si no, abajo de la pantalla.
 * `sinGuardar`: los que se guardaron ya se dijeron junto a la pieza marcada; solo avisa de los que salen.
 */
export default function SobrantesAviso({ dentro, sinGuardar }: { dentro?: boolean; sinGuardar?: boolean }) {
  const aviso = useSyncExternalStore(oyeSobrantes, avisoSobrantes)
  const can = useCan()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ de: typeof aviso; text: string }>()
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => { if (avisoSobrantes() === aviso) avisaSobrantes(undefined) }, 10000); return () => clearTimeout(t) }, [aviso])
  if (!aviso || (sinGuardar && aviso.guardados > 0)) return null
  const deshacer = async () => {
    setBusy(true)
    try {
      const { deshacerSobrantes } = await import('../data/sobrantes')
      await deshacerSobrantes(aviso.jobId, aviso.hojas, aviso.nuevos)
      avisaSobrantes(undefined)
    } catch (e) { setError({ de: aviso, text: explicar(e, 'quitar los retazos') }) } finally { setBusy(false) }
  }
  return (
    <div className={dentro ? 'notice ok cut-undo' : 'toast sobras-aviso'} role="status">
      <span>{error?.de === aviso ? error.text : sobrasText(aviso)}</span>
      {aviso.guardados > 0 && <button type="button" className={dentro ? 'btn ghost small' : 'link'} disabled={busy} onClick={() => void deshacer()}>Deshacer</button>}
      {!dentro && can('inventory') && <Link to="/material#retazos" className="link" onClick={() => avisaSobrantes(undefined)}>Ver</Link>}
    </div>
  )
}
