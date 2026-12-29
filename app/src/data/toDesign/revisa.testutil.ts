// Para las pruebas de cada familia: arma un mueble, lo pasa al 3D y revisa que caja, despiece y precio salgan de lo mismo.
import { expect } from 'vitest'
import { acomodoDe, buildBase, defaultOpts, defaultValues, medidas, templateOf, type BaseState, type BPiece } from '../bases'
import { aLaHoja } from '../altos'
import { DESIGN_KEY, type Box, type Design, type DNode } from '../design'
import { llevaATope, topeDe } from '../design'
import { cambiaCampo, piezaDe } from '../designEdit'
import { DEFAULT_CONFIG as cfg } from '../quoter'
import { toDesign } from '../toDesign'

export const de = (key: string, values: Record<string, number> = {}, opts: Partial<BaseState['opts']> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...(key === 'lavanderia' && { tubo: 0 }), ...values }, opts: { ...defaultOpts(cfg, t), ...(key === 'ropero_infantil' && { patas: 200 }), ...opts } } }
export const libre = (design: Design, ancho: number, alto: number, fondo: number, opts: Partial<BaseState['opts']> = {}): BaseState => ({ ...de(DESIGN_KEY, { ancho, alto, fondo }, opts), design })
export const pasa = (s: BaseState) => { const r = toDesign(s, cfg); if ('no' in r) throw new Error(`${s.key}: ${r.no}`); return r }
export const azar = (semilla: number) => () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647 }

const CAJA = /^(Lateral de cajón|Frente y contrafrente de cajón|Fondo de cajón)/
/** Cada caja de tablero es una pieza y cada pieza una caja (la caja del cajón va con su tapa), nada se encima y todo suma. */
export function revisa(s: BaseState, que = '') {
  const L = acomodoDe(s, cfg), { W, total } = medidas(s), e = s.opts.esp
  expect(L.ok, `${que} ${L.faltas.map((f) => f.texto).join(' ')}`).toBe(true)
  const tabla = L.boxes.filter((b) => !['tubo', 'madera', 'cubierta', 'vidrio', 'aparato'].includes(b.role) && !(b.acc && !b.acc.tabla))
  const clave = (a: number, b: number) => [Math.round(a), Math.round(b)].sort((x, y) => y - x).join('x')
  const deCaja = (b: Box) => clave(...([b.w, b.h, b.d].sort((x, y) => y - x).slice(0, 2) as [number, number]))
  const dePieza = (p: BPiece) => Array.from({ length: p.q }, () => clave(p.l, p.a))
  // Se comparan sin estilo (oculta y shaker cambian piezas después del acomodo).
  expect(L.pieces.filter((p) => !CAJA.test(p.n)).flatMap(dePieza).sort(), que).toEqual(tabla.map(deCaja).sort())
  expect(L.pieces.filter((p) => CAJA.test(p.n)).reduce((a, p) => a + p.q, 0), que).toBe(5 * L.cajones)
  // Todo se puede tocar y ninguna referencia se repite.
  expect(new Set(L.boxes.map((b) => JSON.stringify(b.ref))).size, que).toBe(L.boxes.length)
  // Nada se encima, salvo el fondo que entra en su ranura.
  const cuerpos = L.boxes.filter((b) => b.role !== 'fondo'), T = 0.35 // cada parte se redondea a décimas
  for (let i = 0; i < cuerpos.length; i++) for (let j = i + 1; j < cuerpos.length; j++) {
    const a = cuerpos[i], b = cuerpos[j]
    // Empotrado: la tabla que llega al frente lleva un saque donde topa con el marco (viene dicho en su pieza).
    if (/^Marco de/.test(a.name) !== /^Marco de/.test(b.name) && [a, b].some((x) => x.ref?.part === 'division' || x.ref?.part === 'repisa_fija')) continue
    if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > T && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > T && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > T) throw new Error(`${que}: «${a.name}» se encima con «${b.name}»`)
  }
  // Patas + caja + cubierta = total, y no sobresale nada más que lo que vuela la cubierta.
  const alto = (part: string) => L.boxes.filter((b) => b.ref?.part === part && !b.ref.cuerpo)
  // Las piezas de otro cuerpo no cuentan aquí: ese se revisa solo.
  if (s.design!.sinCaja) return L
  // A tope, los costados van entre la de abajo y la de arriba.
  const ras = llevaATope(s.design!), grueso = (p: string) => (ras ? (alto(p)[0]?.h ?? 0) : 0), lat = alto('lateral')[0].h + grueso('base') + grueso('techo') + grueso('zoclo'), cub = alto('cubierta').reduce((a, b) => a + b.h, 0), pata = alto('pata')[0]?.h ?? 0
  expect(pata + lat + cub, que).toBeCloseTo(total, 3)
  expect(Math.max(...L.boxes.filter((b) => b.role !== 'parrilla').map((b) => b.y + b.h)), que).toBeCloseTo(total, 3)
  for (const b of L.boxes) { expect(b.w > 0 && b.h > 0 && b.d > 0, `${que} ${b.name}`).toBe(true); if (b.ref?.part !== 'cubierta' && b.role !== 'cubierta') { expect(b.x, que).toBeGreaterThan(-0.2); expect(b.x + b.w, que).toBeLessThan(W + 0.2) } }
  // Las partes de cada grupo más sus divisiones dan el espacio completo.
  const suma = (n: DNode, w: number, h: number) => {
    if (n.kind === 'leaf') { if (n.dentro) suma(n.dentro, w, h); return }
    const sz = L.splits[n.id]
    expect(Math.abs(sz.reduce((a, x) => a + x, 0) + e * (sz.length - 1) - (n.dir === 'col' ? w : h)), que).toBeLessThan(0.1 * sz.length + 0.01)
    n.parts.forEach((p, i) => suma(p, n.dir === 'col' ? sz[i] : w, n.dir === 'row' ? sz[i] : h))
  }
  // Sin base o sin techo, el espacio llega hasta donde acaban los laterales.
  const lado = alto('lateral')[0], base = alto('base')[0], techo = alto('techo')[0] ?? alto('amarre').find((b) => (b.ref!.i ?? 0) > 0)
  suma(s.design!.root, W - 2 * e, (techo?.y ?? lado.y + lado.h) - (base ? base.y + e : lado.y))
  // El cotizador, el despiece y el 3D salen de lo mismo.
  // Lo que no cabe en la hoja sale en partes: se cuenta igual de los dos lados.
  const suman = (ps: BPiece[]) => ps.reduce((a, p) => a + p.q, 0), hechas = suman(buildBase({ ...s, opts: { ...s.opts, corredera: 'tele', frente: 'liso' } }, cfg).pieces), veces = s.opts.iguales || 1
  expect(topeDe(s.opts.tv, s.design) ? [suman(L.pieces) * veces, suman(aLaHoja(L.pieces).pieces) * veces] : [suman(L.pieces) * veces], que).toContain(hechas)
  return L
}

/** Toca cada pieza y prueba lo menos y lo más de cada campo: todo lo que se ofrece se tiene que poder armar. */
export function revisaCampos(s: BaseState, nombre = s.design?.origen?.key ?? '') {
  for (const b of acomodoDe(s, cfg).boxes) {
    const p = piezaDe(s, b.ref!, cfg)!, que = `${nombre} ${JSON.stringify(b.ref)}`
    expect(p?.campos.length, que).toBeGreaterThan(0)
    for (const c of p.campos) {
      expect(c.label && c.max >= c.min, `${que} ${c.k}`).toBe(true)
      if (typeof c.valor === 'number') { expect(c.valor, `${que} ${c.k}`).toBeGreaterThanOrEqual(c.min); expect(c.valor, `${que} ${c.k}`).toBeLessThanOrEqual(c.max) }
      for (const v of c.opciones ? c.opciones.map((o) => o.v) : [c.min, c.max]) {
        const r = cambiaCampo(s, c, v, cfg)
        // «Sin fijo» se deja escoger siempre, pero si las puertas no caben en la hoja dice por qué no y no mueve nada.
        if (c.k === 'fijo_arriba' && v === 'sin' && !r.ok) { expect(r.base).toBe(s); expect(r.avisos.join(), que).toMatch(/hoja mide 244 cm/); continue }
        expect(r.ok, `${que} ${c.k}=${v} (${c.min} a ${c.max}): ${r.avisos.join(' ')}`).toBe(true)
        if (c.k !== 'cubierta') revisa(r.base, `${que} ${c.k}=${v}`)
      }
      if (c.tipo !== 'mm') continue
      // Con más de lo que cabe, el mueble crece y sigue armándose; lo que no crece, se queda como estaba.
      const r = cambiaCampo(s, c, c.max + 50, cfg)
      if (c.crece && r.ok) revisa(r.base, `${que} ${c.k} crece`)
      else expect(r).toMatchObject({ ok: false, base: s })
    }
  }
}
