import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/**
 * Tarjeta negra del precio. En su lugar se ve completa; al bajar se queda pegada arriba en un solo renglón (`short`)
 * para dejarle la pantalla a las medidas. Tocarla pegada regresa al detalle.
 */
export default function PriceCard({ short, foot, stale = false, children }: { short: ReactNode; /** Lo que se ve siempre, también pegada (los pasos del Cotizador). */ foot?: ReactNode; /** Se está recalculando: se ve más tenue. */ stale?: boolean; children: ReactNode }) {
  const mark = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLElement>(null)
  const fullHeight = useRef(0)
  const [stuck, setStuck] = useState(false)
  const [gap, setGap] = useState(0)

  useEffect(() => {
    const el = mark.current
    const box = card.current
    if (!el || !box || typeof IntersectionObserver === 'undefined') return
    const top = parseFloat(getComputedStyle(box).top) || 0
    // La marca va justo antes de la tarjeta: cuando se esconde bajo la barra de arriba, la tarjeta ya quedó pegada.
    const io = new IntersectionObserver(([entry]) => {
      const now = !entry.isIntersecting && entry.boundingClientRect.top <= top
      setStuck((was) => {
        if (now && !was) fullHeight.current = box.offsetHeight
        return now
      })
    }, { rootMargin: `-${Math.round(top)}px 0px 0px 0px` })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // El hueco que deja al encogerse se rellena con margen: así la página no brinca ni la marca vuelve a asomarse.
  useLayoutEffect(() => {
    setGap(stuck && card.current ? Math.max(0, fullHeight.current - card.current.offsetHeight) : 0)
  }, [stuck])

  const back = () => mark.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

  return (
    <>
      <div ref={mark} className="price-mark" aria-hidden />
      <section ref={card} className={`card quoter-price${stuck ? ' compact' : ''}${stale ? ' stale' : ''}`} aria-live="polite" style={gap ? { marginBottom: gap } : undefined}>
        {stuck ? <button type="button" className="quoter-peek" onClick={back} aria-label="Ver el detalle del precio">{short}</button> : children}
        {foot}
      </section>
    </>
  )
}
