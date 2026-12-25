import { ChevronUp, Copy, MessageCircle, Save, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { unitName } from '../../data/quoter'
import { whatsappLink } from '../../data/reminder'
import { IVA_RATE } from '../quoterDraft'
import { useAtras } from '../useAtras'
import { useOverlay } from '../useOverlay'
import { dudasDeCot } from './BotonEn3D'
import Precio from './Precio'
import type { Cot } from './useCotizador'

/** Cómo va el precio contra lo que te cuesta. */
function semaforo(c: Cot): { tono: 'bad' | 'warn' | 'ok'; dice: string } | undefined {
  const costo = c.costos.costCents, gana = c.price - costo
  if (c.miss || !(costo > 0) || !(c.price > 0)) return undefined
  return gana < 0 ? { tono: 'bad', dice: 'Debajo de tu costo' } : gana < costo * 0.1 ? { tono: 'warn', dice: 'Ganas poco' } : { tono: 'ok', dice: 'Buen precio' }
}

/** Siempre a la vista: el precio (el único grande), Guardar y Enviar. Tocar el precio enseña cómo se arma y «Mi precio». */
export default function BarraPrecio({ c, showCosts }: { c: Cot; showCosts: boolean }) {
  const { e, miss, busy, msg, setMsg, text, business, money, total, price, solo, lines, project, form, type, r, my, hours } = c
  const navigate = useNavigate()
  const [abre, setAbre] = useState(false), caja = useRef<HTMLDivElement>(null)
  useOverlay(abre, () => setAbre(false), caja)
  useAtras(abre, () => setAbre(false))
  // Lo que salió bien se quita solo; un error se queda hasta que se arregla.
  useEffect(() => { if (!msg?.ok) return; const t = setTimeout(() => setMsg(undefined), 9000); return () => clearTimeout(t) }, [msg, setMsg])
  // «Guardada» deja de ser cierto en cuanto se cambia algo.
  const quedo = useRef(false)
  useEffect(() => { if (!msg?.guardada) quedo.current = false; else if (!c.sucio) quedo.current = true; else if (quedo.current) setMsg(undefined) }, [msg, c.sucio, setMsg])
  const km = Math.max(solo ? 0 : form.km, 0, ...lines.map((l) => l.form.km)), luz = showCosts ? semaforo(c) : undefined
  const cuantos = solo ? lines.length : lines.length + 1 + project.length
  const metro = !solo && (form.tv ?? 0) >= 3 && form.base?.key === 'cocina' ? (form.base.opts.cubierta ? 'incluye cubierta' : 'sin cubierta') : '', conCub = metro === 'incluye cubierta' && km > 0
  const pie = [cuantos > 1 ? `${cuantos} productos` : '', e.iva && `con IVA ${IVA_RATE} %`, !conCub && metro, conCub ? `incluye cubierta y flete ${km} km` : km > 0 ? `incluye flete ${km} km` : 'sin flete'].filter(Boolean).join(' · ')
  const nada = c.pristine && !lines.length
  // Lo que salió de una foto y nadie ha confirmado: se dice antes de mandárselo al cliente.
  const seguro = () => { const d = dudasDeCot(c); return !d.length || window.confirm(`Falta confirmar en el 3D:\n${d.join('\n')}\n\n¿La mandas así?`) }
  async function copiar() {
    if (!seguro()) return
    try { await navigator.clipboard.writeText(text); setMsg({ ok: true, text: 'Texto copiado.' }) } catch { setMsg({ ok: false, text: 'No se pudo copiar. Usa el botón de WhatsApp.' }) }
  }
  return (
    <section className="cot-barra" aria-label="Precio, guardar y enviar">
      {msg && (
        <p className={`cot-dice ${msg.ok ? 'success' : 'error'}`} role={msg.ok ? 'status' : 'alert'}>
          <span>{msg.text}</span>
          {msg.ok && e.quoteId && !c.sucio && <button type="button" className="link" onClick={() => navigate(`/cotizaciones/${e.quoteId}`)}>Ver la cotización</button>}
          <button type="button" className="icon-btn" aria-label="Quitar el aviso" onClick={() => setMsg(undefined)}><X aria-hidden /></button>
        </p>
      )}
      <button type="button" className="cot-precio" aria-haspopup="dialog" aria-expanded={abre} onClick={() => setAbre(true)}>
        <span className="cot-total"><strong className={`quoter-big${luz?.tono === 'bad' ? ' under' : ''}`} aria-live="polite">{miss || nada ? '—' : money(total)}</strong>{luz && !nada && <span className={`luz ${luz.tono}`}>{luz.dice}</span>}<ChevronUp aria-hidden /></span>
        <small className={miss && !nada ? 'quoter-miss' : 'muted'} role={miss && !nada ? 'alert' : undefined}>{nada ? 'Elige un mueble o dime qué cotizar' : miss ?? `${my && !solo ? 'Tu precio' : conCub ? 'Sugerido' : 'Precio sugerido'} · ${pie}`}</small>
      </button>
      <div className="cot-acciones">
        <button type="button" className="btn primary" disabled={busy || !!miss || nada} aria-label={e.quoteId ? 'Actualizar cotización' : 'Guardar cotización'} onClick={() => void c.guardar({ sinNombre: true })}><Save aria-hidden /> <span>{e.quoteId ? 'Actualizar' : 'Guardar'}</span></button>
        {miss || nada
          ? <button type="button" className="btn sale" disabled aria-label="Enviar por WhatsApp"><MessageCircle aria-hidden /> <span>Enviar</span></button>
          : <a className="btn sale" aria-label="Enviar por WhatsApp" href={whatsappLink(text, e.phone, business.country)} target="_blank" rel="noopener noreferrer" onClick={(ev) => { if (!seguro()) { ev.preventDefault(); return } void c.guardar({ sinNombre: true, envio: true }) }}><MessageCircle aria-hidden /> <span>Enviar</span></a>}
        <button type="button" className="btn ghost cot-copiar" disabled={!!miss || nada} aria-label="Copiar texto" title="Copiar texto" onClick={() => void copiar()}><Copy aria-hidden /></button>
      </div>
      {abre && createPortal(
        <div className="sheet-backdrop" onClick={(x) => { if (x.target === x.currentTarget) setAbre(false) }}>
          <div className="sheet cot-detalle" role="dialog" aria-modal="true" aria-label="Detalle del precio" ref={caja}>
            <div className="row-between"><h2>{miss || nada ? 'Precio' : money(total)}</h2><button type="button" className="icon-btn" aria-label="Cerrar" onClick={() => setAbre(false)}><X aria-hidden /></button></div>
            {!miss && !nada && <small className="muted">{e.iva ? `${money(price)} + IVA ${IVA_RATE} % · ` : ''}{!solo && cuantos === 1 && form.q > 0 ? `${money(Math.round(r.priceCents / form.q))} por ${unitName(type.u)} · ` : ''}{Math.round(hours)} h de trabajo · {pie}</small>}
            {nada ? <p className="empty-line">Aún no hay nada que cobrar.</p> : <Precio c={c} showCosts={showCosts} />}
          </div>
        </div>, document.body)}
    </section>
  )
}
