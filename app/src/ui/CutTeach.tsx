// «Enséñale tu despiece»: el dueño sube una captura o el archivo de su programa de cortes; la app lee las piezas,
// las compara con las que ella calculó para este mueble y guarda la diferencia para irse acercando a cómo corta él.
import { useState } from 'react'
import type { BPiece } from '../data/bases'
import { TABLAS_ITEM, tablasFromGuess } from '../data/photoCatalog'
import { conSuVeta, lessonFrom, looksBinary, readSct, saveCutLesson, type CutLesson, type SctRead } from '../data/priceLearning'
import { readPieces } from '../data/piecesReader'
import { tablasPieces } from '../data/quoter'
import { analyzeFurniture } from '../sync/assistant'
import { shrinkPhoto } from './photoShrink'
import ToCutsButton from './ToCuts'

const MAX_FILES = 4
const ASK = 'Es mi despiece (lista de cortes de mi programa). Lee TODAS las piezas con su largo, ancho y cantidad. No inventes piezas.'

export default function CutTeach({ businessId, learnKey, calc, title, veta }: { businessId: string; learnKey: string; calc: BPiece[]; title: string; /** El mueble que se cotiza va con veta. */ veta?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  /** Por qué hay que revisar cada renglón (los que se entienden de una sola forma no salen). */
  const [porque, setPorque] = useState<Record<number, string>>({})
  const dudas = Object.keys(porque).length
  const [read, setRead] = useState<{ pieces: BPiece[]; lesson?: CutLesson; sct?: SctRead }>()

  async function take(files: File[]) {
    setBusy(true)
    setMsg(undefined)
    setRead(undefined)
    setPorque({})
    try {
      const imgs = files.filter((f) => f.type.startsWith('image/'))
      let pieces: BPiece[] = []
      let sct: SctRead | undefined
      if (imgs.length) {
        const photos = await Promise.all(imgs.slice(0, MAX_FILES).map((f) => shrinkPhoto(f, 1600)))
        const g = await analyzeFurniture({ images: photos.map((p) => p.data), mediaType: 'image/jpeg', text: ASK, catalog: [TABLAS_ITEM] })
        pieces = tablasPieces(tablasFromGuess(g.values))
      } else {
        const text = await files[0].text()
        sct = readSct(text)
        if (sct) pieces = sct.pieces
        else if (looksBinary(text)) throw new Error('Ese archivo no se puede leer directo. Mejor manda una captura de la lista de piezas, o expórtala como CSV o texto.')
        if (!sct) {
          // Solo se confía si casi todos los renglones eran piezas; si no, es otro formato y lo lee el asistente.
          const r = readPieces(text)
          if (r.piezas.length > r.malas.length * 1.5) { pieces = r.piezas.map((p): BPiece => ({ n: p.n || 'Pieza', l: p.l, a: p.a, q: p.q, e: p.e, fiel: true, ...(p.lock && { giro: 'largo' as const }) })); setPorque(Object.fromEntries(r.piezas.flatMap((p, i) => (p.duda ? [[i, p.duda]] : [])))) }
        }
        if (!pieces.length) {
          const g = await analyzeFurniture({ text: `${ASK}\n\n${text.slice(0, 5500)}`, catalog: [TABLAS_ITEM] })
          pieces = tablasPieces(tablasFromGuess(g.values))
        }
      }
      if (!pieces.length) throw new Error('No encontré piezas con medidas. Prueba con una captura más clara de la lista.')
      setRead({ pieces, ...(sct && { sct }), ...(calc.length > 0 && { lesson: { ...lessonFrom(learnKey, pieces, calc), ...(sct && { sheets: sct.sheets, rotates: sct.fixed === 0 }) } }) })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo leer.' })
    }
    setBusy(false)
  }

  const l = read?.lesson
  const pct = l ? Math.round((l.m2Ratio - 1) * 100) : 0
  return (
    <div className="cut-teach">
      <label className={`btn ghost ${busy ? 'disabled' : ''}`}>
        {busy ? 'Leyendo tu despiece…' : 'Enséñale tu despiece (captura o archivo de SketchCut)'}
        <input type="file" accept="image/*,.sct,.csv,.txt,.tsv,.xml,.json,text/*" multiple hidden disabled={busy} onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void take(fs) }} />
      </label>
      {msg && <p className={`note-box ${msg.ok ? '' : 'bad'}`} role="status">{msg.text}</p>}
      {read && (
        <div className="note-box" role="status">
          <strong>Leí {read.pieces.reduce((a, p) => a + p.q, 0)} piezas.</strong>
          {dudas > 0 && <> {dudas === 1 ? 'Revisa el renglón en amarillo.' : `Revisa los ${dudas} renglones en amarillo.`}</>}
          {l ? (
            <>
              {' '}Contra lo que yo calculé: {Math.abs(pct) < 1 ? 'el mismo tablero' : `tú usas ${Math.abs(pct)} % ${pct > 0 ? 'más' : 'menos'} tablero`}.
              {l.added.length > 0 && <><br />Tú traes y yo no: {l.added.join(', ')}.</>}
              {l.removed.length > 0 && <><br />Yo puse y tú no: {l.removed.join(', ')}.</>}
              {!l.added.length && !l.removed.length && <><br />Las piezas coinciden.</>}
            </>
          ) : ' Este trabajo no tiene despiece calculado para comparar, pero lo puedes pasar a Cortes.'}
          {read.sct && <><br />Tu archivo de SketchCut: {read.sct.sheets} {read.sct.sheets === 1 ? 'hoja' : 'hojas'}{read.sct.sheet ? ` de ${read.sct.sheet.l} × ${read.sct.sheet.a} mm` : ''}; {read.sct.fixed ? `${read.sct.fixed} piezas con veta (sin girar)` : `deja girar las piezas (${read.sct.rotated} giradas)`}.</>}
          <ul className="quoter-cut-list">
            {read.pieces.map((p, i) => <li key={i} className={porque[i] ? 'duda' : undefined}><span>{p.q} × {p.n}{porque[i] && <small> · {porque[i]}</small>}</span><span className="num">{Math.round(p.l)} × {Math.round(p.a)} mm</span></li>)}
          </ul>
          <div className="row-wrap">
            {l && <button type="button" className="btn small" onClick={() => void saveCutLesson(businessId, l).then(() => { setRead(undefined); setMsg({ ok: true, text: 'Guardado. Ya lo tomo en cuenta para este mueble.' }) }, () => setMsg({ ok: false, text: 'No se pudo guardar.' }))}>Guardar para que aprenda</button>}
            <ToCutsButton {...conSuVeta(read.pieces, !read.sct && veta)} title={title} className="btn ghost small" />
          </div>
        </div>
      )}
    </div>
  )
}
