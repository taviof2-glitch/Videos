import { useId, useState } from 'react'
import { altosDe, CON_PATAS, conPatas, CUERPO_MIN, cuerpoMin, faltaPatas, PATA_NORMAL, patasDe, templateOf, type BaseState, type FieldIssue } from '../data/bases'
import { cmTexto, rangoDe } from '../data/medida'
import { CampoCm } from './MedFields'
import NumField from './NumField'
import { conMedidas } from './patas'

/** Los tres altos ligados de un mueble con patas de madera: al mover el total o las patas, el mueble se recalcula. */
export default function AltoPatas({ st, onChange, issue, id }: { st: BaseState; onChange: (s: BaseState) => void; issue?: FieldIssue; id?: string }) {
  const fd = templateOf(st.key).fields.find((x) => x.k === 'alto')!, { total, patas, cuerpo } = altosDe(st), rango = rangoDe(fd), nota = useId(), [quitar, setQuitar] = useState(false)
  return (
    <div className="grupo wide" role="group" aria-label="Alto con sus patas" aria-describedby={issue ? nota : undefined}>
      <div className="three cm-tres">
        <CampoCm id={id} label="Alto total" mm={total} rango={rango} normal={fd.def} error={issue?.level === 'error'} onChange={(mm) => { setQuitar(false); onChange(conMedidas(st, { alto: mm })) }} />
        {/* Al salir: con el campo vacío no se sabría si lleva patas. Sin medida no se quitan solas: se dice cómo. */}
        <CampoCm label="Patas" mm={patas} rango={[50, 1000]} normal={PATA_NORMAL} alSalir alVacio={() => setQuitar(true)} onChange={(mm) => { setQuitar(false); onChange(conPatas(st, total, mm)) }} />
        <CampoCm label="Mueble" mm={cuerpo} rango={[CUERPO_MIN, rango[1]]} normal={fd.def} onChange={(mm) => { setQuitar(false); onChange(conPatas(st, mm + patas, patas)) }} />
      </div>
      {quitar && <small className="hint field-warn" role="status">Para quitar las patas, cambia el «Apoyo en el piso».</small>}
      {issue && <small id={nota} className={`hint ${issue.level === 'error' ? 'error' : 'field-warn'}`} role={issue.level === 'error' ? 'alert' : 'note'}>{issue.text.replace(' Aquí se escribe en centímetros.', '')}</small>}
    </div>
  )
}

/** Un mueble con patas de madera del que no se sabe si su alto ya las incluye. Nada cambia hasta que se contesta. `mm`: la pantalla escribe en milímetros. */
export function PreguntaPatas({ st, onChange, mm = false }: { st: BaseState; onChange: (s: BaseState) => void; mm?: boolean }) {
  const [patas, setPatas] = useState(PATA_NORMAL), titulo = useId(), { total: alto } = altosDe(st), cabe = alto - patas >= cuerpoMin(st)
  // El ropero infantil ya cuenta sus patas en el alto: se dice cuánto miden y se cambian si quiere.
  if (st.opts.apoyo === 'madera' && CON_PATAS.includes(st.key) && !patasDe(st) && !faltaPatas(st)) return <small className="muted wide">Lleva patas de {cmTexto(PATA_NORMAL)} cm. <button type="button" className="link" onClick={() => onChange(conPatas(st, alto, PATA_NORMAL))}>Cambiar su alto</button></small>
  if (!faltaPatas(st) || !(alto > 0)) return null
  const dice = (x: number) => (mm ? `${x} mm` : `${cmTexto(x)} cm`)
  return (
    <div id="pregunta-patas" className="notice warn wide aviso-hoja" role="group" aria-labelledby={titulo} tabIndex={-1}>
      <span id={titulo}>¿Los {dice(alto)} ya incluyen las patas?</span>
      {mm ? <label>Alto de las patas (mm)<NumField value={patas} min={50} max={1000} unit="mm" onCommit={setPatas} /></label> : <CampoCm label="Alto de las patas" mm={patas} rango={[50, 1000]} normal={PATA_NORMAL} alSalir onChange={(x) => { if (x > 0) setPatas(x) }} />}
      <span className="aviso-btns">
        <button type="button" className="btn ghost small" disabled={!cabe} onClick={() => onChange(conPatas(st, alto, patas))}>{cabe ? `Sí: mueble de ${dice(alto - patas)}` : 'Sí: no cabe el mueble'}</button>
        <button type="button" className="btn ghost small" onClick={() => onChange(conPatas(st, alto + patas, patas))}>No: total de {dice(alto + patas)}</button>
      </span>
    </div>
  )
}
