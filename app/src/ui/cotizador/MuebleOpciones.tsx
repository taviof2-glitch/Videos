import { useMemo, useState } from 'react'
import { APOYO_LABEL, conApoyo, CUBIERTA_LABEL, cubPrice, defaultOpts, faltaPatas, fieldMm, patasDe, templateOf, tipsDe, type Apoyo, type BaseState, type CubiertaTipo } from '../../data/bases'
import { cmTexto } from '../../data/medida'
import { setJala } from '../../data/designEdit'
import { opcionesQueCuentan } from '../../data/quoter'
import { deCotizador3D } from '../muebles3D'
import StylePicker from '../StylePicker'
import { Conteo, conteosDeVez, sinCero } from './MuebleCampos'
import { esAOjo, Extras } from './TrabajoCampos'
import type { Cot } from './useCotizador'

/** Lo que casi nunca se toca: cerrado, y el título dice qué cambió. Cada cambio mueve el precio, las piezas y las hojas. */
export default function MuebleOpciones({ c }: { c: Cot }) {
  const { cfg, types, money, e, set, form, extra, solo } = c, st = solo ? undefined : form.base, o = st?.opts
  const cuentan = useMemo(() => opcionesQueCuentan(cfg, types, form), [cfg, types, form])
  const [aviso, setAviso] = useState<{ /** Se le puso: el aviso dura mientras la lleve. */ puesta?: true; key: string; texto: string }>()
  if (solo || esAOjo(c)) return null
  const conSuave = !st && cuentan.suave, conFondo = !st && cuentan.fondo, extras = extra.mat > 0 || extra.hrs > 0
  const t = st && templateOf(st.key), normal = t && defaultOpts(cfg, t)
  const opt = (p: Partial<BaseState['opts']>) => st && c.ponerMueble({ ...st, opts: { ...st.opts, ...p } })
  // Con patas de madera falta saber si el alto ya las incluye: se pregunta arriba, junto a las medidas.
  const apoya = (a: Apoyo) => {
    if (!st) return
    const x = conApoyo(st, a)
    c.ponerMueble(x)
    if (faltaPatas(x)) setTimeout(() => { const el = document.getElementById('pregunta-patas'); el?.scrollIntoView({ block: 'center' }); el?.focus({ preventScroll: true }) }, 60)
  }
  /** Fuera de la cocina la gola va pieza por pieza: el mueble pasa a su diseño 3D y ahí se le pone. */
  const ponGola = () => {
    if (!st) return
    const x = st.design ? { base: st } : deCotizador3D(form, cfg)
    if (!x || 'no' in x) { setAviso({ key: st.key, texto: `No se le puede poner gola. ${x?.no ?? ''}`.trim() }); return }
    const r = setJala(x.base, { k: 'gola' }, undefined, cfg)
    if (!r.ok) { setAviso({ key: st.key, texto: r.avisos.join(' ') }); return }
    setAviso({ puesta: true, key: r.base.key, texto: st.design ? '' : 'Lleva gola en todos sus frentes. Para ponerla solo en un cajón o una puerta, ábrelo en 3D y tócalo.' })
    c.ponerMueble(r.base)
  }
  const deVez = st && !st.kitchen && !st.design ? conteosDeVez(st) : []
  const cambio = [
    ...deVez.map((fd) => { const n = st!.values[fd.k] ?? 0, que = sinCero(fd.label).toLowerCase(); return n > 0 ? (fieldMm(fd) ? `${que} ${cmTexto(n)}` : `${n} ${que}`) : '' }),
    ...(o && normal ? [
      o.esp !== normal.esp && `${o.esp} mm`, o.veta && !normal.veta && 'con veta', o.fondo !== normal.fondo && (o.fondo === 'ninguno' ? 'sin fondo' : `fondo ${o.fondo}`),
      o.frentes === 'fuera' && 'frentes por fuera', ((o.gola && !normal.gola) || (st?.design?.jala?.k === 'gola' && !o.pushOpen)) && 'gola', o.pushOpen && !normal.pushOpen && 'push-open', o.frente === 'shaker' && normal.frente !== 'shaker' && 'shaker', o.suave && !normal.suave && 'cierre suave',
      (o.apoyo ?? 'normal') !== (normal.apoyo ?? 'normal') && (patasDe(st!) ? `patas ${cmTexto(patasDe(st!))} cm` : APOYO_LABEL[o.apoyo ?? 'normal'].split(' (')[0].toLowerCase()), t!.cubierta && (o.cubierta ? 'con cubierta' : 'sin cubierta'),
    ] : []),
    conSuave && e.f.suave && 'cierre suave', conFondo && e.sinFondo && 'sin fondo', extras && 'material u horas extra',
  ].filter(Boolean).join(', ')
  return (
    <details className="mini-fold cot-opciones">
      <summary>Más opciones {cambio && <small className="muted">{cambio}</small>}</summary>
      <div className="grupo">
        {st && deVez.length > 0 && <div className="two fields">{deVez.map((fd) => <Conteo key={fd.k} c={c} st={st} fd={fd} />)}</div>}
        {st && o && t && (
          <>
            <div className="two">
              <label>
                Espesor del tablero
                <select value={o.esp} onChange={(x) => opt({ esp: Number(x.target.value) })}>
                  {[...new Set([9, 12, 15, 18, 19, 25, cfg.esp, o.esp])].sort((a, b) => a - b).map((x) => <option key={x} value={x}>{x} mm</option>)}
                </select>
              </label>
              <label>
                Fondo de atrás
                <select value={o.fondo} onChange={(x) => opt({ fondo: x.target.value as BaseState['opts']['fondo'] })}>
                  <option value="embutido">Embutido en ranura</option>
                  <option value="sobrepuesto">Sobrepuesto por detrás</option>
                  <option value="ninguno">Sin fondo</option>
                </select>
              </label>
              {(o.tv ?? 0) >= 5 && !st.design && t.fields.some((fd) => /puerta|cajon/i.test(fd.k)) && (
                <label className="wide">
                  Puertas y cajones
                  <select value={o.frentes ?? 'dentro'} onChange={(x) => opt({ frentes: x.target.value === 'fuera' ? 'fuera' : undefined })}>
                    <option value="dentro">Por dentro, al ras</option>
                    <option value="fuera">Por fuera, tapan el canto</option>
                  </select>
                </label>
              )}
              {t.estilo && !((o.tv ?? 0) >= 5) && (
                <label className="wide">
                  Estructura
                  <select value={o.estilo} onChange={(x) => opt({ estilo: x.target.value as BaseState['opts']['estilo'] })}>
                    <option value="A">A · laterales completos</option>
                    <option value="B">B · techo encima</option>
                  </select>
                </label>
              )}
              <label className="wide">
                Apoyo en el piso
                <select value={o.apoyo ?? 'normal'} onChange={(x) => apoya(x.target.value as Apoyo)}>
                  {(Object.keys(APOYO_LABEL) as Apoyo[]).map((k) => <option key={k} value={k}>{APOYO_LABEL[k]}</option>)}
                </select>
              </label>
            </div>
            <label className="check"><input type="checkbox" checked={o.veta} onChange={(x) => opt({ veta: x.target.checked, vetaSola: undefined })} /><span>Color con veta (no girar piezas)</span></label>
            <label className="check"><input type="checkbox" checked={o.suave} onChange={(x) => opt({ suave: x.target.checked })} /><span>Herrajes de cierre suave</span></label>
            <StylePicker state={st} onChange={c.ponerMueble} onGola={t.fields.some((fd) => /puerta|caj[oó]n/i.test(`${fd.k} ${fd.label}`)) || st.design ? ponGola : undefined} />
            {aviso?.texto && aviso.key === st.key && (!aviso.puesta || (st.design?.jala?.k === 'gola' && !o.pushOpen)) && <p className="notice" role="status">{aviso.texto}</p>}
            {t.cubierta && <label className="check"><input type="checkbox" checked={o.cubierta} onChange={(x) => opt({ cubierta: x.target.checked })} /><span>Incluir cubierta ({money(Math.round(cubPrice(cfg, o.cubiertaTipo) * 100))} por metro)</span></label>}
            {t.cubierta && o.cubierta && (
              <label>
                Tipo de cubierta
                <select value={o.cubiertaTipo ?? 'post'} onChange={(x) => opt({ cubiertaTipo: x.target.value as CubiertaTipo })}>
                  {(Object.keys(CUBIERTA_LABEL) as CubiertaTipo[]).map((k) => <option key={k} value={k}>{CUBIERTA_LABEL[k]}</option>)}
                </select>
              </label>
            )}
            {t.tips.length > 0 && <small className="muted">{tipsDe(st).join(' ')}</small>}
          </>
        )}
        {conSuave && <label className="check"><input type="checkbox" checked={e.f.suave} onChange={(x) => set({ f: { ...e.f, suave: x.target.checked } })} /><span>Herrajes de cierre suave</span></label>}
        {conFondo && <label className="check"><input type="checkbox" checked={!e.sinFondo} onChange={(x) => set({ sinFondo: !x.target.checked })} /><span>Lleva fondo trasero</span></label>}
        <Extras c={c} />
      </div>
    </details>
  )
}
