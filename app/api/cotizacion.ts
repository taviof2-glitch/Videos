// Cotización por enlace (/c/<código>): el cliente la ve con sus opciones y los datos de pago, y puede aceptarla.
// Al aceptar, la cotización queda «Aceptada» (con la opción elegida) y le llega un aviso al negocio.
import webpush from 'web-push'
import { pageCsp, safeCurrency, safeImg, SUPABASE_KEY, SUPABASE_URL } from './_auth.js'

type Req = { method?: string; query?: Record<string, string | string[] | undefined>; body?: unknown }
type Res = { status: (n: number) => Res; setHeader: (k: string, v: string) => void; send: (b: string) => void }
type Item = { name: string; quantity: number; unit?: string; unitPriceCents: number; width?: number; height?: number; discountType?: string; discountValue?: number }
type Q = {
  business: { name?: string; phone?: string; country?: string; logo?: string; currency: string; payInfo?: { bank?: string; clabe?: string; holder?: string; link?: string } }
  customer?: string; number?: number; title?: string; status: string; validUntil?: string; totalCents: number; taxCents?: number; taxRate?: number
  advanceCents?: number; notes?: string; options?: { name: string; priceCents: number; desc: string }[]; chosenOption?: number; optionApplied?: boolean; acceptedOnline?: string
  items: Item[]
}

const cant = (n: number) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 }).format(n)
/** Lo que vale cada renglón, con las mismas cuentas de la app (`quoteLineNet` en src/data/quotes.ts, que no se puede cargar aquí). */
function renglon(i: Item) {
  const area = !!i.width && !!i.height, cobra = area ? Math.round(i.width! * i.height! * i.quantity * 1000) / 1000 : i.quantity
  const bruto = Math.round(cobra * i.unitPriceCents), v = Number(i.discountValue) || 0
  const desc = i.discountType && v ? Math.min(bruto, i.discountType === 'percent' ? Math.round((bruto * Math.round(v * 100)) / 10000) : Math.round(v)) : 0
  return { area, cobra, desc, neto: bruto - desc }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''
const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' }
const rpc = (fn: string, body: unknown) => fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(body) }).catch(() => null)

function page(title: string, body: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>
:root{--bg:#f4f5f3;--card:#fff;--ink:#141414;--muted:#6b6f6a;--brand:#2f4d40;--gold:#c9a24a;--line:#e3e5e1}
@media (prefers-color-scheme:dark){:root{--bg:#121412;--card:#1c1f1c;--ink:#f1f2ef;--muted:#a3a8a1;--line:#2c302c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:560px;margin:0 auto;padding:16px;display:grid;gap:14px}.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px}
header{display:flex;gap:12px;align-items:center}header img{width:56px;height:56px;border-radius:12px;object-fit:cover}h1{margin:0;font-size:1.3rem}h2{margin:0 0 10px;font-size:1.05rem}
.muted{color:var(--muted)}.row{display:flex;justify-content:space-between;gap:10px;padding:4px 0}.total{font-size:1.4rem;font-weight:800}
.opt{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:14px;padding:12px;margin:8px 0;cursor:pointer}.opt input{margin-top:4px;accent-color:var(--brand)}
.btn{display:block;width:100%;text-align:center;border:0;background:var(--brand);color:#fff;font:inherit;font-weight:700;padding:15px;border-radius:14px;cursor:pointer;text-decoration:none}
.btn.wa{background:#1f8f4e}.btn.ghost{background:transparent;color:var(--ink);border:1px solid var(--line)}.ok{background:#e9f5ee;color:#1f6b41;border-radius:14px;padding:14px;font-weight:600}
code{font-size:1.05rem;letter-spacing:.04em}
</style></head><body><main>${body}</main></body></html>`
}

// El botón de copiar no lleva datos dentro del código: lee la CLABE del texto que ya está en la página.
const copyScript = (nonce: string) => `<script nonce="${nonce}">document.getElementById('copiar').addEventListener('click',function(){var b=this;navigator.clipboard.writeText(document.getElementById('clabe').textContent).then(function(){b.textContent='CLABE copiada ✓'})})</script>`

async function notifyOwner(business: string, title: string) {
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY, key = process.env.DIGEST_KEY
  if (!pub || !priv || !key) return
  const r = await rpc('push_subs_for_business', { p_key: key, p_business: business })
  if (!r || !r.ok) return
  const subs = (await r.json()) as { endpoint: string; p256dh: string; auth: string }[]
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:avisos@houselite.app', pub, priv)
  const payload = JSON.stringify({ title: '✅ Cotización aceptada', body: title, url: '/cotizaciones', tag: `acepta-${title}`.slice(0, 80) })
  await Promise.all(subs.map((s) => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86_400 }).catch(() => undefined)))
}

/**
 * ¿Falta poner en la cotización el precio de la opción que eligió el cliente? Solo se dice que sí cuando consta;
 * si no se puede saber, la página muestra el total guardado, que es el que puso el taller.
 */
function optionPending(q: Q, chosen: { name: string; priceCents: number }, justChosen: boolean): boolean {
  // Con IVA el total ya aplicado puede quedar a centavos del precio de la opción: menos de un peso de diferencia es el mismo precio.
  if (Math.abs(chosen.priceCents - q.totalCents) < 100) return false
  if (q.optionApplied !== undefined) return !q.optionApplied
  // El servidor sin la migración 0020 no manda `optionApplied`. La acaba de elegir en esta página: el taller no la ha tocado.
  if (justChosen) return true
  // Al aplicar una más cara, la app agrega su renglón («Opción Media: …»): si está, ese precio ya va en el total (aunque después se haya editado).
  const line = `Opción ${chosen.name}`
  if (q.items.some((i) => i.name === line || i.name.startsWith(`${line}:`))) return false
  // Sin su renglón y con el total exacto de otra opción más barata, la cotización sigue como estaba antes de elegir.
  return !!q.acceptedOnline && chosen.priceCents > q.totalCents && q.options!.some((o) => o.priceCents === q.totalCents)
}

export default async function handler(req: Req, res: Res) {
  const token = one(req.query?.t)
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  const nonce = crypto.randomUUID()
  res.setHeader('Content-Security-Policy', pageCsp(nonce))
  const notFound = () => res.status(404).send(page('Cotización', '<section class="card"><h1>Enlace no válido</h1><p class="muted">Esta cotización ya no está disponible. Pide una nueva a quien te la mandó.</p></section>'))
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return notFound()

  const load = async () => {
    const r = await rpc('public_quote', { p_token: token })
    return r && r.ok ? ((await r.json()) as Q | null) : null
  }
  let q = await load()
  if (!q) return notFound()
  const before = q.chosenOption
  // «Hoy» en la hora del taller: una cotización vencida se ve, pero ya no se puede aceptar.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
  const expired = q.status === 'pending' && !!q.validUntil && q.validUntil.slice(0, 10) < today

  let justAccepted = false
  if (req.method === 'POST' && q.status === 'pending' && !expired) {
    const body = (typeof req.body === 'string' ? Object.fromEntries(new URLSearchParams(req.body)) : (req.body as Record<string, string>)) ?? {}
    const opt = body.o !== undefined && body.o !== '' ? Number(body.o) : null
    const r = await rpc('public_accept_quote', { p_token: token, p_option: Number.isInteger(opt) ? opt : null })
    const out = r && r.ok ? ((await r.json()) as { ok: boolean; business?: string; title?: string; number?: number } | null) : null
    if (out?.ok && out.business) {
      justAccepted = true
      await notifyOwner(out.business, `${out.title || 'Cotización'}${out.number ? ` #${out.number}` : ''}`).catch(() => undefined)
      q = (await load()) ?? q
    }
  }

  const fmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency: safeCurrency(q.business.currency) })
  const money = (c: number) => fmt.format(c / 100)
  const name = q.business.name || 'Tu carpintería'
  const logoSrc = safeImg(q.business.logo)
  const logo = logoSrc ? `<img src="${esc(logoSrc)}" alt="">` : ''
  const phone = (q.business.phone ?? '').replace(/\D/g, '')
  const wa = (text: string) => (phone ? `https://wa.me/${phone.length === 10 ? `52${phone}` : phone}?text=${encodeURIComponent(text)}` : '')
  const p = q.business.payInfo
  // La CLABE solo lleva números y el enlace de pago solo puede ser https: lo demás no se muestra.
  const clabe = String(p?.clabe ?? '').replace(/\D/g, '')
  const payLink = typeof p?.link === 'string' && /^https:\/\//.test(p.link) ? p.link : ''
  const accepted = q.status === 'accepted' || q.status === 'converted'
  const chosen = q.chosenOption !== undefined ? q.options?.[q.chosenOption] : undefined
  // Si eligió una opción y el taller aún no pone ese precio en la cotización, lo que debe ver junto a los datos de pago
  // es el precio de SU opción, con el anticipo en la misma proporción (la misma cuenta que hace la app al aplicarla).
  const applied = !chosen || q.status !== 'accepted' || !optionPending(q, chosen, justAccepted && before !== q.chosenOption)
  const total = applied ? q.totalCents : chosen.priceCents
  const advance = applied || !q.advanceCents ? q.advanceCents : Math.min(total, Math.round((q.advanceCents * total) / Math.max(1, q.totalCents) / 100) * 100)
  const num = q.number ? ` #${q.number}` : ''
  const valid = q.validUntil ? new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${q.validUntil}T12:00:00Z`)) : ''

  const cuentas = q.items.map(renglon)
  // Si lo que se ve no suma el total guardado (el servidor sin la migración 0022 no manda medidas ni descuentos), van solo los nombres y el total.
  const cuadra = Math.abs(cuentas.reduce((s, r) => s + r.neto, 0) + (q.taxCents ?? 0) - q.totalCents) <= 1
  // Los precios de las opciones ya llevan IVA: la opción sin aplicar se enseña sin él, y el IVA es el de su precio.
  const iva = applied ? (q.taxCents ?? 0) : q.taxCents && q.taxRate ? total - Math.round(total / (1 + q.taxRate / 100)) : 0
  const difOpcion = total - iva - (q.totalCents - (q.taxCents ?? 0))
  const filas = q.items.map((i, n) => {
    const r = cuentas[n]
    if (!cuadra) return `<div class="row"><span>${cant(i.quantity)} × ${esc(i.name)}</span></div>`
    const nota = [r.area ? `${cant(i.quantity)} pza de ${cant(i.width!)} × ${cant(i.height!)} m · ${money(i.unitPriceCents)} por m²` : '', r.desc ? `${i.discountType === 'percent' ? `${cant(i.discountValue!)}% de ` : ''}descuento: −${money(r.desc)}` : ''].filter(Boolean).join(' · ')
    return `<div class="row"><span>${r.area ? `${cant(r.cobra)} m² de` : `${cant(i.quantity)} ×`} ${esc(i.name)}${nota ? `<br><small class="muted">${nota}</small>` : ''}</span><span>${money(r.neto)}</span></div>`
  }).join('')

  const body = `<header>${logo}<div><h1>${esc(name)}</h1><div class="muted">Cotización${num}${q.customer ? ` para ${esc(q.customer)}` : ''}</div></div></header>
${justAccepted || (accepted && q.acceptedOnline) ? `<p class="ok">✓ ¡Gracias! Recibimos tu aceptación${chosen ? ` (opción ${esc(chosen.name)})` : ''}. Te contactamos para el anticipo y la fecha.</p>` : ''}
<section class="card"><h2>${esc(q.title || 'Tu cotización')}</h2>
${filas}
${cuadra && !applied ? `<div class="row"><span>Opción ${esc(chosen.name)}</span><span>${difOpcion >= 0 ? '+' : '−'}${money(Math.abs(difOpcion))}</span></div>` : ''}
${cuadra && iva ? `<div class="row muted"><span>IVA ${q.taxRate}%</span><span>${money(iva)}</span></div>` : ''}
<div class="row"><strong>Total</strong><span class="total">${money(total)}</span></div>
${advance ? `<div class="row muted"><span>Anticipo</span><span>${money(advance)}</span></div>` : ''}
${q.notes ? `<p class="muted">${esc(q.notes)}</p>` : ''}${valid ? `<p class="muted">${expired ? `Esta cotización venció el ${esc(valid)}. Pide una actualizada y con gusto te la mandamos.` : `Vigente hasta el ${esc(valid)}.`}</p>` : ''}</section>
${q.status === 'pending' && !expired ? `<form method="post" class="card"><h2>${q.options?.length ? 'Elige tu opción' : '¿Te gusta?'}</h2>
${(q.options ?? []).map((o, i) => `<label class="opt"><input type="radio" name="o" value="${i}" required${q.options!.length === 1 ? ' checked' : ''}><span><strong>${esc(o.name)} · ${money(o.priceCents)}</strong><br><span class="muted">${esc(o.desc)}</span></span></label>`).join('')}
<button class="btn" type="submit">Acepto la cotización</button></form>` : ''}
${p && (clabe || payLink) ? `<section class="card"><h2>Datos para tu pago</h2>${p.bank ? `<div class="row"><span>Banco</span><strong>${esc(String(p.bank))}</strong></div>` : ''}${clabe ? `<div class="row"><span>CLABE</span><code id="clabe">${clabe}</code></div><button class="btn ghost" type="button" id="copiar">Copiar CLABE</button>` : ''}${p.holder ? `<div class="row"><span>A nombre de</span><strong>${esc(String(p.holder))}</strong></div>` : ''}${payLink ? `<p><a class="btn" href="${esc(payLink)}" rel="noopener">Pagar con tarjeta</a></p>` : ''}</section>${clabe ? copyScript(nonce) : ''}` : ''}
${phone ? (expired ? `<a class="btn wa" href="${wa(`Hola, quiero actualizar la cotización${num}.`)}">Pedir una actualizada por WhatsApp</a>` : `<a class="btn wa" href="${wa(`Hola, tengo una duda sobre la cotización${num}.`)}">Preguntar por WhatsApp</a>`) : ''}`
  return res.status(200).send(page(`${q.title || 'Cotización'} · ${name}`, body))
}
