import { useEffect, useState } from 'react'
import { CLASH_KEY, type Clash } from '../sync/clash'

const read = (): Clash[] => { try { return (JSON.parse(localStorage.getItem(CLASH_KEY) ?? '[]') as Clash[]).filter((c) => Date.now() - c.at < 86_400_000) } catch { return [] } }

/** Aviso cuando dos teléfonos cambiaron lo mismo: dice cuál se quedó, para revisarlo. */
export default function ClashNote() {
  const [list, setList] = useState(read)
  useEffect(() => {
    const on = () => setList(read())
    window.addEventListener(CLASH_KEY, on)
    return () => window.removeEventListener(CLASH_KEY, on)
  }, [])
  if (!list.length) return null
  const last = list[list.length - 1]
  return (
    <p className="note-box warn" role="status">
      Tú y otra persona cambiaron {last.what}{last.name ? ` (${last.name})` : ''} casi al mismo tiempo{list.length > 1 ? ` y ${list.length - 1} cosa${list.length > 2 ? 's' : ''} más` : ''}. {last.copia ? `Quedaron los dos: lo tuyo está aparte como «${last.copia}»` : last.both ? 'Junté lo de los dos y dejé anotado aparte lo que no coincidía' : last.theirs ? 'Se quedó lo del otro teléfono' : 'Se quedó lo que guardaste en este teléfono'}: revísalo.{' '}
      <button type="button" className="link" onClick={() => { try { localStorage.removeItem(CLASH_KEY) } catch { /* nada */ } setList([]) }}>Entendido</button>
    </p>
  )
}
