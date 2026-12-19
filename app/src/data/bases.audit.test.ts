import { describe, expect, it } from 'vitest'
import { TEMPLATES, calcBase, defaultOpts, defaultValues, hingesFor } from './bases'
import { DEFAULT_CONFIG as cfg } from './quoter'

// Revisión del estándar del taller sobre TODOS los muebles y todos sus modelos: cada pieza con medida válida y que
// quepa en la hoja, un par de correderas y un fondo por cajón, bisagras según el alto de la puerta, ninguna puerta
// de más de 60 cm de ancho, los cajones caben en el fondo del mueble y el dibujo del frente no se sale del mueble.
describe('estándar de despiece en todos los muebles', () => {
  const skip = ['disenador', 'cocina', 'por_hojas']
  const cases = TEMPLATES.filter((t) => !skip.includes(t.key)).flatMap((t) => [{ name: 'medidas de inicio', v: {} }, ...(t.presets ?? [])].map((c) => ({ t, c })))

  it('revisa más de 250 combinaciones', () => expect(cases.length).toBeGreaterThan(250))

  it('ninguna se sale del estándar', () => {
    const bad: string[] = []
    for (const { t, c } of cases) {
      const values = { ...defaultValues(t), ...c.v }
      const r = calcBase({ key: t.key, values, opts: defaultOpts(cfg, t) }, cfg)
      const b = r.built
      const [W, H, D] = t.dims(values)
      const tag = `${t.key} / ${c.name}`
      for (const p of b.pieces) {
        if (!(p.l > 0 && p.a > 0) || p.a > p.l || p.l !== Math.round(p.l) || p.a !== Math.round(p.a)) bad.push(`${tag}: medida de «${p.n}» ${p.l} × ${p.a}`)
        if (!(p.q >= 1) || p.q !== Math.round(p.q)) bad.push(`${tag}: cantidad de «${p.n}» ${p.q}`)
        if (p.e.length !== 4) bad.push(`${tag}: cantos de «${p.n}» ${p.e}`)
        if (p.l > Math.max(W, H, D) + 250) bad.push(`${tag}: «${p.n}» de ${p.l} es más grande que el mueble`)
      }
      if (r.board.tooBig.length || r.mdf.tooBig.length) bad.push(`${tag}: hay piezas que no caben en la hoja`)
      const pares = Object.values(b.hw.corr).reduce((a, n) => a + n, 0)
      const count = (re: RegExp) => b.pieces.filter((p) => re.test(p.n)).reduce((a, p) => a + p.q, 0)
      if (pares !== b.cajones || count(/^Fondo de cajón/) !== b.cajones || count(/^Tapa de cajón/) !== b.cajones) bad.push(`${tag}: cajones ${b.cajones}, correderas ${pares}, fondos ${count(/^Fondo de cajón/)}, tapas ${count(/^Tapa de cajón/)}`)
      for (const p of b.pieces.filter((x) => x.n.startsWith('Lateral de cajón'))) if ((D > 0 && p.l > D - 15) || p.a < 80) bad.push(`${tag}: lateral de cajón ${p.l} × ${p.a} en fondo de ${D}`)
      for (const lc of Object.keys(b.hw.corr)) if (D > 0 && +lc > D - 15) bad.push(`${tag}: corredera de ${lc} en fondo de ${D}`)
      const doors = b.pieces.filter((p) => /^Puerta/.test(p.n) && !/corrediza|arriba/i.test(p.n))
      if (b.hw.bis < doors.reduce((a, p) => a + p.q * hingesFor(p.l), 0)) bad.push(`${tag}: faltan bisagras`)
      for (const p of doors) if (p.a > 600) bad.push(`${tag}: puerta de ${p.a} de ancho`)
      if (count(/^(Puerta|Hoja|Frente abatible)/) !== b.puertas) bad.push(`${tag}: puertas ${b.puertas} y piezas ${count(/^(Puerta|Hoja|Frente abatible)/)}`)
      if (b.hw.jal > b.puertas + b.cajones) bad.push(`${tag}: más jaladeras que frentes`)
      for (const fp of b.front ?? []) if (fp.x < -1 || fp.y < -1 || fp.x + fp.w > W + 1 || fp.y + fp.h > H + 1) bad.push(`${tag}: el dibujo del frente se sale del mueble`)
      if (!(r.precio! > 0)) bad.push(`${tag}: sin precio`)
    }
    expect(bad).toEqual([])
  })
})
