import { useId } from 'react'
import { formatMoney } from '../data/money'
import { ANUNCIO_KINDS, DEFAULT_ANUNCIO, BASE_LABEL, LETRA_LABEL, anuncio, letterCount, textWidth, type AnuncioBase, type AnuncioKind, type AnuncioLetra, type AnuncioSpec } from '../data/anuncio'
import LiveNum from './LiveNum'
import { Medida } from './MedFields'

const GOLD = '#c9a13b', DARK = '#2b2b2b', PLATE = '#fbf6ea', WALL = '#b99672'

/** Dibujo del anuncio en la pared, con su texto y su luz (solo para darse una idea). */
export function AnuncioSketch({ spec: s, size = 260 }: { spec: AnuncioSpec; size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const K = ANUNCIO_KINDS[s.kind]
  const neon = s.kind === 'neon', caja = s.kind === 'caja_luz'
  const t1 = s.texto.trim() || (s.logo ? '' : 'TU TEXTO'), t2 = s.texto2.trim()
  const h1 = t1 ? Math.max(2, s.letraAlto) : 0, h2 = t2 ? Math.max(1.5, s.letra2Alto) : 0
  const lw = s.logo ? Math.max(5, s.logoAncho) : 0, lh = s.logo ? Math.max(5, s.logoAlto) : 0
  const gap = Math.max(3, h1 * 0.3)
  const needW = Math.max(textWidth(t1, h1), textWidth(t2, h2), lw, 10)
  const needH = h1 + h2 + lh + ((t1 ? 1 : 0) + (t2 ? 1 : 0) + (s.logo ? 1 : 0) - 1) * gap
  const A = K.base ? Math.max(20, s.ancho, 1) : needW, H = K.base ? Math.max(10, s.alto) : Math.max(needH, 6)
  const m = Math.max(A, H) * 0.14
  const W = A + 2 * m, T = H + 2 * m
  const ink = neon ? '#ffd27a' : s.letras === 'espejo' ? GOLD : caja ? DARK : s.letras === 'acrilico' ? DARK : '#5a4a3a'
  const glow = !!K.luz
  let y = m + (H - Math.min(needH, H)) / 2
  const out: React.ReactNode[] = []
  if (s.logo) {
    const r = Math.min(lw, lh) / 2
    out.push(<g key="logo" filter={s.kind === 'letras_halo' || neon ? `url(#g${id})` : undefined}><ellipse cx={W / 2} cy={y + lh / 2} rx={lw / 2} ry={lh / 2} fill={neon ? 'none' : ink} stroke={ink} strokeWidth={neon ? r * 0.08 : 0} />{!neon && [0.75, 0.5, 0.25].map((k) => <ellipse key={k} cx={W / 2} cy={y + lh / 2} rx={(lw / 2) * k} ry={(lh / 2) * k} fill="none" stroke={PLATE} strokeWidth={r * 0.05} opacity={0.8} />)}</g>)
    y += lh + gap
  }
  const line = (t: string, h: number, key: string) => {
    const w = Math.min(textWidth(t, h), A * 0.96)
    out.push(<text key={key} x={W / 2} y={y + h * 0.86} textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontSize={h * 1.2} fontWeight={600} textLength={w} lengthAdjust="spacingAndGlyphs" fill={neon ? 'none' : ink} stroke={neon ? ink : 'none'} strokeWidth={neon ? Math.max(0.6, h * 0.07) : 0} filter={s.kind === 'letras_halo' || neon ? `url(#g${id})` : undefined}>{t}</text>)
    y += h + gap
  }
  if (t1) line(t1, h1, 't1')
  if (t2) line(t2, h2, 't2')
  const rx = Math.min(A, H) * 0.12
  return (
    <svg viewBox={`0 0 ${W} ${T}`} width={size} height={(size * T) / W} role="img" aria-label="Dibujo del anuncio" style={{ maxWidth: '100%', height: 'auto', borderRadius: 10 }}>
      <defs>
        <filter id={`g${id}`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation={Math.max(A, H) * 0.012} result="b" /><feFlood floodColor="#ffe9a8" /><feComposite in2="b" operator="in" /><feMerge><feMergeNode /><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <filter id={`h${id}`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation={Math.max(A, H) * 0.035} /></filter>
      </defs>
      <rect width={W} height={T} fill={neon ? '#2a2420' : WALL} />
      {K.base && glow && !neon && <rect x={m} y={m} width={A} height={H} rx={rx} fill="#ffe2a0" filter={`url(#h${id})`} />}
      {K.base && <rect x={m} y={m} width={A} height={H} rx={rx} fill={neon ? 'rgba(255,255,255,.06)' : caja || s.base === 'acrilico' ? PLATE : s.base === 'pvc' ? '#f1efe9' : '#e9dfcf'} stroke={neon ? 'rgba(255,255,255,.35)' : '#d8c9a8'} strokeWidth={Math.max(A, H) * 0.004} />}
      {out}
    </svg>
  )
}

/** Campos de los anuncios y logos con LED dentro del Cotizador: tipo, medidas, texto, logo, materiales y precios. */
export default function AnuncioFields({ spec: s, onChange, currency, showCosts }: { spec: AnuncioSpec; onChange: (s: AnuncioSpec) => void; currency: string; showCosts: boolean }) {
  const r = anuncio(s)
  const K = ANUNCIO_KINDS[s.kind]
  const neon = s.kind === 'neon'
  const money = (p: number) => formatMoney(Math.round(p * 100), currency)
  const field = (k: keyof AnuncioSpec, label: string) => <label>{label}<LiveNum value={Number(s[k] ?? 0)} onChange={(n) => onChange({ ...s, [k]: n })} /></label>
  const cm = (k: 'ancho' | 'alto' | 'letraAlto' | 'letra2Alto' | 'logoAncho' | 'logoAlto', label: string, de: [number, number]) => <Medida label={label} de={de} siempre={DEFAULT_ANUNCIO[k]} v={s[k]} on={(n) => onChange({ ...s, [k]: n })} />
  const text = (k: 'texto' | 'texto2', label: string, ph: string) => <label>{label}<input value={s[k]} onChange={(e) => onChange({ ...s, [k]: e.target.value })} placeholder={ph} maxLength={60} autoCapitalize="characters" /></label>
  const elige = <T extends string>(label: string, opts: Record<T, string>, v: T, set: (v: T) => void) => <label>{label}<select value={v} onChange={(e) => set(e.target.value as T)}>{(Object.keys(opts) as T[]).map((k) => <option key={k} value={k}>{opts[k]}</option>)}</select></label>
  const chips = <T extends string>(label: string, opts: Record<T, string>, v: T, set: (v: T) => void) => <div className="chips scroll-x" role="group" aria-label={label}>{(Object.keys(opts) as T[]).map((k) => <button key={k} type="button" className={`chip ${v === k ? 'on' : ''}`} aria-pressed={v === k} onClick={() => set(k)}>{opts[k]}</button>)}</div>
  return (
    <fieldset className="grupo">
      <legend>Anuncio o logo <small className="muted">(con o sin luz LED)</small></legend>
      {chips('Qué anuncio es', Object.fromEntries((Object.keys(ANUNCIO_KINDS) as AnuncioKind[]).map((k) => [k, ANUNCIO_KINDS[k].corto])) as Record<AnuncioKind, string>, s.kind, (kind) => onChange({ ...s, kind }))}
      <div className="tapiz-big"><AnuncioSketch spec={s} size={200} /></div>
      {K.base && <div className="two">{cm('ancho', 'Ancho del anuncio', [20, 500])}{cm('alto', 'Alto del anuncio', [10, 300])}</div>}
      <div className="anuncio-texto">{text('texto', 'Texto grande', 'Ej. NOVATERRA')}{letterCount(s.texto) > 0 && cm('letraAlto', 'Alto de letra', [2, 150])}</div>
      <div className="anuncio-texto">{text('texto2', 'Segundo renglón', 'Si lleva')}{letterCount(s.texto2) > 0 && cm('letra2Alto', 'Alto de letra', [1.5, 150])}</div>
      <label className="check"><input type="checkbox" checked={s.logo} onChange={(e) => onChange({ ...s, logo: e.target.checked })} /><span>Lleva logo o emblema {neon ? 'en neón' : 'en relieve'}</span></label>
      {s.logo && <div className="two">{cm('logoAncho', 'Ancho del logo', [5, 300])}{cm('logoAlto', 'Alto del logo', [5, 300])}</div>}
      {!neon && <div className={s.kind === 'placa_luz' ? 'two' : 'grupo'}>
        {s.kind === 'placa_luz' && elige('La placa es de', BASE_LABEL, s.base, (base: AnuncioBase) => onChange({ ...s, base }))}
        {elige(s.logo ? 'Letras y logo de' : 'Las letras son de', LETRA_LABEL, s.letras, (letras: AnuncioLetra) => onChange({ ...s, letras }))}
      </div>}
      {!neon && s.kind !== 'letras_halo' && s.letras !== 'pvc' && <label className="check"><input type="checkbox" checked={s.cuerpo} onChange={(e) => onChange({ ...s, cuerpo: e.target.checked })} /><span>Letras con cuerpo de PVC por atrás (resaltan más)</span></label>}
      <label className="check"><input type="checkbox" checked={s.instalar} onChange={(e) => onChange({ ...s, instalar: e.target.checked })} /><span>Va instalado en el lugar</span></label>
      {/* Sin texto ni logo, lo que falta ya lo dice la barra del precio. */}
      {'error' in r ? (s.logo || letterCount(s.texto + s.texto2) > 0) && <p className="note-box bad">{r.error}</p> : (<>
        <p className="note-box">{r.ancho} × {r.alto} cm{r.letras ? ` · ${r.letras} letras` : ''}{r.ledM ? ` · ${r.ledM} m de LED` : ''} · {r.horas} h{showCosts ? ` · material ${money(r.materialPesos)}` : ''}</p>
        <details className="mini-fold"><summary>Lo que lleva y notas ({r.partes.length})</summary>
          <div className="table-scroll"><table className="cut-table"><thead><tr><th>Material</th><th>Cuánto</th>{showCosts && <th>Costo</th>}</tr></thead><tbody>
            {r.partes.map((p) => <tr key={p.n}><td>{p.n}</td><td>{p.qty} {p.unit}</td>{showCosts && <td>{money(p.pesos)}</td>}</tr>)}
          </tbody></table></div>
          <ul className="notes-list">{r.notas.map((n) => <li key={n}>{n}</li>)}</ul>
        </details>
      </>)}
      <details className="mini-fold"><summary>Precios de materiales y horas</summary>
        <div className="two">{field('acrilicoM2', 'Acrílico de 3 mm, por m² ($)')}{field('espejoM2', 'Acrílico espejo, por m² ($)')}{field('pvcM2', 'PVC espumado de 10 mm, por m² ($)')}{field('mdfM2', 'MDF, por m² ($)')}{field('pinturaM2', 'Pintura, por m² ($)')}{field('corteML', 'Corte láser o router, por metro ($)')}{field('ledML', 'Tira o módulos LED, por metro ($)')}{field('neonML', 'Neón LED flexible, por metro ($)')}{field('fuente', 'Fuente de poder, c/u ($)')}{field('separador', 'Separador de pared, c/u ($)')}{field('insumos', 'Pegamento, cinta, cable y taquetes ($)')}{field('desperdicio', 'Material que se pierde al cortar (%)')}{field('hDiseno', 'Horas para pasar el diseño a corte')}{field('hLetra', 'Horas por letra (limpiar y pegar)')}{field('hLogo', 'Horas del logo')}{field('hBaseM2', 'Horas por m² de placa')}{field('hLedM', 'Horas por metro de LED')}{field('hInstalar', 'Horas de instalación')}</div>
        <small className="muted">Estos precios son un punto de partida: pon los tuyos y se guardan en tu negocio, para todos tus teléfonos. «Cantidad» abajo es cuántos anuncios iguales.</small>
      </details>
    </fieldset>
  )
}
