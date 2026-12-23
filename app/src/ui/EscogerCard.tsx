import { useState } from 'react'

export type Opcion = { id: string; label: string }

/** Había más de uno que podía ser: se escoge con el dedo y la tarjeta se arma otra vez. No guarda nada. */
export default function EscogerCard({ titulo, opciones, resto = [], nombreQuitar, disabled, onEscoger, onCancelar, suelta = true }: {
  titulo: string
  opciones: Opcion[]
  /** Renglones de abajo: «Y 3 más: dímelo con el nombre completo». */
  resto?: string[]
  /** Cómo se dice el botón de quitar cuando hay varias tarjetas juntas. */
  nombreQuitar?: string
  disabled?: boolean
  onEscoger: (o: Opcion) => Promise<void>
  onCancelar: () => void
  /** Tarjeta por su cuenta; dentro de un lote va sin fondo. */
  suelta?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const quieto = busy || disabled
  const escoge = (o: Opcion) => {
    setBusy(true); setError('')
    void onEscoger(o).catch((e: unknown) => setError(e instanceof Error ? e.message : 'No se pudo preparar')).finally(() => setBusy(false))
  }
  return (
    <section className={suelta ? 'card form' : 'lote-escoger'} aria-label={titulo}>
      {suelta ? <h2>{titulo}</h2> : <h3>{titulo}</h3>}
      <div className="escoger" role="group" aria-label={titulo}>
        {opciones.map((o) => <button key={o.id} type="button" className="btn ghost" disabled={quieto} onClick={() => escoge(o)}>{o.label}</button>)}
      </div>
      {resto.map((l, i) => <p key={i} className="hint lote-texto">{l}</p>)}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className={suelta ? 'btn ghost' : 'btn ghost small'} disabled={quieto} aria-label={nombreQuitar} onClick={onCancelar}>{suelta ? 'Cancelar' : 'Quitar'}</button>
    </section>
  )
}
