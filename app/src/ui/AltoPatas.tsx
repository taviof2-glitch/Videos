import { useId, useState } from 'react'
import { altosDe, conPatas, CUERPO_MIN, cuerpoMin, faltaPatas, PATA_NORMAL, templateOf, type BaseState, type FieldIssue } from '../data/bases'
import { cmTexto, rangoDe } from '../data/medida'
import { CampoCm } from './MedFields'
import NumField from './NumField'
import { altosVista, conMedidas } from './patas'

/** Los tres altos ligados de un mueble con patas de madera: al mover el total o las patas, el mueble se recalcula. */
export default function AltoPatas({ st, onChange, issue, id }: { st: BaseState; onChange: (s: BaseState) => void; issue?: FieldIssue; id?: string }) {
  const fd = templateOf(st.key).fields.find((x) => x.k === 'alto')!, { total, patas, cuerpo } = altosVista(st), rango = rangoDe(fd), nota = useId()
  return (
    <div className="grupo wide" role="group" aria-label="Alto con sus patas" aria-describedby={issue ? nota : undefined}>
      <div className="three cm-tres">
        <CampoCm id={id} label="Alto total" mm={total} rango={rango} normal={fd.def} error={issue?.level === 'error'} onChange={(mm) => onChange(conMedidas(st, { alto: mm }))} />
        {/* Al salir: con el campo vacío no se sabría si lleva patas. */}
        <CampoCm label="Patas" mm={patas} rango={[50, 1000]} normal={PATA_NORMAL} alSalir onChange={(mm) => { if (mm > 0) onChange(conPatas(st, total, mm)) }} />
        <CampoCm label="Mueble" mm={cuerpo} rango={[CUERPO_MIN, rango[1]]} normal={fd.def} onChange={(mm) => onChange(conPatas(st, mm + patas, patas))} />
      </div>
      {issue && <small id={nota} className={`hint ${issue.level === 'error' ? 'error' : 'field-warn'}`} role={issue.level === 'error' ? 'alert' : 'note'}>{issue.text.replace(' Aquí se escribe en centímetros.', '')}</small>}
    </div>
  )
}

/** Un mueble con patas de madera del que no se sabe si su alto ya las incluye. Nada cambia hasta que se contesta. `mm`: la pantalla escribe en milímetros. */
export function PreguntaPatas({ st, onChange, mm = false }: { st: BaseState; onChange: (s: BaseState) => void; mm?: boolean }) {
  const [patas, setPatas] = useState(PATA_NORMAL), titulo = useId(), { total: alto } = altosDe(st), cabe = alto - patas >= cuerpoMin(st)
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
