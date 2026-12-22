import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Check, Images } from 'lucide-react'
import { CATEGORIES, categoryLabel, ensureGalleryToken, galleryJobs, galleryUrl, socialText } from '../data/gallery'
import { updateJob } from '../data/jobs'
import type { Business } from '../data/types'
import ShareLink from '../ui/ShareLink'

const PAGE = 12

/** Galería de trabajos: fotos de las obras por tipo de mueble, para mandar a clientes y publicar en redes. */
export default function Gallery({ business }: { business: Business }) {
  const jobs = useLiveQuery(() => galleryJobs(business.id), [business.id])
  const [cat, setCat] = useState('')
  const [textFor, setTextFor] = useState<string>()
  // Cómo le fue al último «Copiar texto» y en qué obra, para avisar en su propio botón.
  const [copied, setCopied] = useState<{ id: string; ok: boolean }>()
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(undefined), 2000); return () => clearTimeout(t) }, [copied])
  // Obras a la vista; el tope vuelve al principio al cambiar de tipo de mueble.
  const [page, setPage] = useState({ key: cat, limit: PAGE })
  const limit = page.key === cat ? page.limit : PAGE
  if (!jobs) return <p className="loading">Cargando…</p>
  const present = CATEGORIES.filter(([k]) => jobs.some((j) => j.category === k))
  const shown = cat ? jobs.filter((j) => j.category === cat) : jobs
  const published = jobs.filter((j) => j.job.gallery).length

  return (
    <>
      <h1>Galería de trabajos</h1>
      <p className="muted">Las fotos que subes en cada obra. Marca las que quieras mostrar y comparte el enlace cuando un cliente te pregunte qué has hecho.</p>
      {jobs.length === 0 ? (
        <section className="card empty-state"><Images aria-hidden strokeWidth={1.75} /><h2>Aún no hay fotos</h2><p className="muted">Sube fotos en Obras (abre una obra → Fotos de la obra) y aquí aparecen solas.</p></section>
      ) : (
        <>
          {present.length > 1 && (
            <div className="chips wrap" role="group" aria-label="Tipo de mueble">
              <button type="button" className={`chip ${cat ? '' : 'on'}`} aria-pressed={!cat} onClick={() => setCat('')}>Todos ({jobs.length})</button>
              {present.map(([k, l]) => <button key={k} type="button" className={`chip ${cat === k ? 'on' : ''}`} aria-pressed={cat === k} onClick={() => setCat(k)}>{l} ({jobs.filter((j) => j.category === k).length})</button>)}
            </div>
          )}
          <section className="card form">
            <p className="muted">{published === 0 ? 'Todavía no marcas ninguna obra para mostrar.' : `${published} ${published === 1 ? 'obra se muestra' : 'obras se muestran'} en tu galería pública.`}</p>
            <ShareLink rowId={business.id} token={business.galleryToken} create={() => ensureGalleryToken(business)} disabled={!published} urlOf={(t) => galleryUrl(t, cat || undefined)} text={(url) => `Le comparto algunos de nuestros trabajos${cat ? ` de ${categoryLabel(cat).toLowerCase()}` : ''}: ${url}`} country={business.country} shareTitle={`${business.name} · trabajos`} />
            {cat && published > 0 && <small className="muted">El enlace abre en {categoryLabel(cat).toLowerCase()}.</small>}
          </section>
          <div className="gallery-grid">
            {shown.slice(0, limit).map((j) => (
              <article key={j.id} className="card gallery-item">
                {j.job.before
                  ? <div className="before-after"><figure><img src={j.job.before} alt="Antes" loading="lazy" decoding="async" /><figcaption>Antes</figcaption></figure><figure><img src={j.job.photos![j.job.photos!.length - 1]} alt="Después" loading="lazy" decoding="async" /><figcaption>Después</figcaption></figure></div>
                  : <img src={j.job.photos![0]} alt={j.title} loading="lazy" decoding="async" />}
                {j.job.photos!.length > 1 && <div className="gallery-more">{j.job.photos!.slice(1).map((p, i) => <img key={i} src={p} alt="" loading="lazy" decoding="async" />)}</div>}
                <strong>{j.title}</strong>
                <small className="muted">{categoryLabel(j.category)}</small>
                <label className="check"><input type="checkbox" checked={!!j.job.gallery} onChange={(e) => void updateJob(j.id, { gallery: e.target.checked || undefined })} /><span>Mostrar en mi galería</span></label>
                <button type="button" className="link" onClick={() => setTextFor(textFor === j.id ? undefined : j.id)}>{textFor === j.id ? 'Ocultar texto' : 'Texto para redes'}</button>
                {textFor === j.id && (() => {
                  const t = socialText({ title: j.title, category: j.category, business: business.name, phone: business.phone, beforeAfter: !!j.job.before })
                  return (
                    <>
                      <textarea readOnly rows={8} value={t} />
                      <button type="button" className="btn ghost small" aria-live="polite" onClick={() => void navigator.clipboard.writeText(t).then(() => setCopied({ id: j.id, ok: true }), () => setCopied({ id: j.id, ok: false }))}>
                        {copied?.id !== j.id ? 'Copiar texto' : copied.ok ? <><Check className="i-inline" aria-hidden /> Copiado</> : 'No se pudo copiar'}
                      </button>
                      <small className="muted">Pégalo con la foto en Facebook, Instagram o Marketplace.</small>
                    </>
                  )
                })()}
              </article>
            ))}
          </div>
          {shown.length > limit && <button type="button" className="btn ghost" onClick={() => setPage({ key: cat, limit: limit + PAGE })}>Ver más ({shown.length - limit})</button>}
        </>
      )}
    </>
  )
}
