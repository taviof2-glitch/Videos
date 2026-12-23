// Los casos del banco de pruebas de acomodos: siempre los mismos (la «suerte» sale de semillas fijas). Medidas en mm.
// Muebles de la app en muchas medidas, obras de varios muebles, listas al azar y rompecabezas con respuesta conocida.
import { TEMPLATES, buildBase, combineBuilt, defaultOpts, defaultValues, type BPiece, type SheetSpec } from '../../src/data/bases'
import { DEFAULT_CONFIG as cfg } from '../../src/data/quoter'

export type Caso = { n: string; grupo: 'mueble' | 'obra' | 'lista' | 'retazo' | 'fondo' | 'holgado' | 'perfecto'; pieces: BPiece[]; idx: number[]; sheet: SheetSpec; veta: boolean; stock?: { l: number; a: number; q: number }[]; /** Hojas con las que de seguro se puede. */ opt?: number }
/** Medidas de hoja que se venden: melamina, MDF, triplay y las grandes de importación. */
export const HOJAS: [string, number, number][] = [['2.44 × 1.22', 2440, 1220], ['2.44 × 1.83', 2440, 1830], ['2.44 × 2.15', 2440, 2150], ['2.75 × 1.83', 2750, 1830], ['2.80 × 2.07', 2800, 2070], ['3.05 × 1.22', 3050, 1220], ['3.05 × 1.52', 3050, 1525], ['1.83 × 1.22', 1830, 1220]]
const SIERRA = 2
/** Con SEMILLA=n salen otros casos parecidos, para ver que una mejora no sea solo de estos. */
const OTRA = (Number(process.env.SEMILLA) || 0) * 1000003
const rng = (s0: number) => { let s = s0 + OTRA; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const hoja = (i: number): SheetSpec => ({ l: HOJAS[i][1], a: HOJAS[i][2], sierra: SIERRA, refile: 0 })
const mk = (rows: [number, number, number?][]): BPiece[] => rows.map(([l, a, q = 1], i) => ({ n: `P${i + 1}`, l, a, q, e: '----' }))
const todas = (p: BPiece[]) => p.map((_, i) => i)

export function casos(): Caso[] {
  const out: Caso[] = []
  const T = TEMPLATES.filter((t) => t.key !== 'por_hojas')
  /** El mueble con sus medidas de inicio o movidas ±30 % (de 1 en 1 cm, sin salirse de lo que deja la app). */
  const mueble = (t: (typeof T)[number], r?: () => number, iguales = 1) => {
    const v: Record<string, number> = { ...defaultValues(t) }
    if (r) for (const f of t.fields) if (/^(ancho|alto|fondo|largo|paredA|paredB)$/.test(f.k)) v[f.k] = Math.min(f.max, Math.max(f.min, Math.round((v[f.k] * (0.7 + r() * 0.6)) / 10) * 10))
    return buildBase({ key: t.key, values: v, opts: { ...defaultOpts(cfg, t), iguales } } as Parameters<typeof buildBase>[0], cfg)
  }
  const add = (n: string, grupo: Caso['grupo'], pieces: BPiece[], h: number, veta: boolean, stock?: Caso['stock']) => {
    const idx = pieces.flatMap((p, i) => (p.mdf ? [] : [i]))
    if (idx.length) out.push({ n: `${n} · ${HOJAS[h][0]}${veta ? ' · veta' : ''}`, grupo, pieces, idx, sheet: hoja(h), veta, ...(stock && { stock }) })
  }
  T.forEach((t, i) => {
    const b = mueble(t)
    add(t.name, 'mueble', b.pieces, 0, false); add(t.name, 'mueble', b.pieces, 0, true)
    for (let k = 0; k < 3; k++) { const r = rng(5000 + i * 10 + k); add(`${t.name} (medida ${k + 1})`, 'mueble', mueble(t, r, r() < 0.25 ? 2 : 1).pieces, k ? 1 + Math.floor(r() * (HOJAS.length - 1)) : 0, r() < 0.4) }
  })
  for (let k = 0; k < 260; k++) {
    const r = rng(9000 + k), q = 2 + Math.floor(r() * 5)
    const b = combineBuilt(Array.from({ length: q }, () => mueble(T[Math.floor(r() * T.length)], r, r() < 0.3 ? 2 : 1)))
    add(`Obra ${k + 1} (${q} muebles)`, 'obra', b.pieces, k % 2 ? Math.floor(r() * HOJAS.length) : 0, r() < 0.4)
    if (k % 5 === 0) { const idx = b.pieces.flatMap((p, i) => (p.mdf ? [i] : [])); if (idx.length) out.push({ n: `Fondos de la obra ${k + 1}`, grupo: 'fondo', pieces: b.pieces, idx, sheet: hoja(0), veta: false }) }
  }
  for (let k = 0; k < 220; k++) {
    const r = rng(20000 + k), h = Math.floor(r() * HOJAS.length), z = (a: number, b: number) => Math.round((a + r() * (b - a)) / 5) * 5
    add(`Lista ${k + 1}`, 'lista', mk(Array.from({ length: 3 + Math.floor(r() * 14) }, () => [z(200, Math.min(2300, HOJAS[h][1])), z(60, 700), 1 + Math.floor(r() * 6)])), h, r() < 0.4)
  }
  for (let k = 0; k < 100; k++) {
    const r = rng(30000 + k), z = (a: number, b: number) => Math.round((a + r() * (b - a)) / 10) * 10
    const b = combineBuilt([mueble(T[Math.floor(r() * T.length)], r), mueble(T[Math.floor(r() * T.length)], r)])
    add(`Con retazos ${k + 1}`, 'retazo', b.pieces, 0, r() < 0.4, Array.from({ length: 1 + Math.floor(r() * 3) }, () => ({ l: z(500, 1800), a: z(250, 1100), q: 1 })))
  }
  // Hojas partidas al azar de lado a lado: se sabe que las piezas caben en `opt` hojas. «Perfecto» = sin que sobre nada.
  for (let k = 0; k < 160; k++) {
    const r = rng(40000 + k), h = Math.floor(r() * HOJAS.length), n = 1 + (k % 5), per = 6 + Math.floor(r() * 14), veta = r() < 0.4, rows: [number, number][] = []
    for (let s = 0; s < n; s++) {
      const parts: [number, number][] = [[HOJAS[h][1], HOJAS[h][2]]]
      while (parts.length < per) {
        parts.sort((a, b) => b[0] * b[1] - a[0] * a[1])
        const [w, al] = parts.shift()!, v = w >= al ? r() < 0.8 : r() < 0.2, D = v ? w : al, c = Math.round((0.25 + r() * 0.5) * D), e = D - c - SIERRA
        parts.push(...((v ? [[c, al], [e, al]] : [[w, c], [w, e]]) as [number, number][]))
      }
      rows.push(...parts)
    }
    for (let i = rows.length - 1; i; i--) { const j = Math.floor(r() * (i + 1));[rows[i], rows[j]] = [rows[j], rows[i]] }
    const perfecto = k % 4 === 0, tope = (n - [0.04, 0.08, 0.15][k % 3]) * HOJAS[h][1] * HOJAS[h][2]
    let a = 0
    const p = mk(perfecto ? rows : rows.filter(([l, w]) => (a + l * w <= tope ? ((a += l * w), true) : false)))
    out.push({ n: `${perfecto ? 'Rompecabezas' : 'Casi lleno'} ${k + 1} (${n} ${n === 1 ? 'hoja' : 'hojas'}) · ${HOJAS[h][0]}${veta ? ' · veta' : ''}`, grupo: perfecto ? 'perfecto' : 'holgado', pieces: p, idx: todas(p), sheet: hoja(h), veta, opt: n })
  }
  return out
}
