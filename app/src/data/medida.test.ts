import { describe, expect, it } from 'vitest'
import { TEMPLATES, fieldMm } from './bases'
import { campoAlSalir, campoCon, campoEscrito, cmTexto, enMetros, leerCm, notaCm, rangoDe } from './medida'
import { SERVICES } from './services'
import { anchoNormal, ORILLA } from './kitchen'
import { NORMAL, pasaDe } from '../ui/MedFields'

const FONDO: [number, number] = [100, 1200], ALTO: [number, number] = [1800, 2440], ANCHO: [number, number] = [300, 6000]

describe('leerCm', () => {
  it('en un fondo, 600, 60 y 0.60 son lo mismo', () => {
    expect(leerCm('60', FONDO)).toEqual({ mm: 600 })
    expect(leerCm('600', FONDO)).toEqual({ mm: 600, aviso: 'Lo tomé como 600 mm = 60 cm' })
    expect(leerCm('0.60', FONDO)).toEqual({ mm: 600, aviso: 'Lo tomé como 0.6 m = 60 cm' })
  })
  it('acepta medios centímetros, coma y metros', () => {
    expect(leerCm('78.3', FONDO)).toEqual({ mm: 783 })
    expect(leerCm('78,3', FONDO)).toEqual({ mm: 783 })
    expect(leerCm('2.40', ALTO)?.mm).toBe(2400)
    expect(leerCm('2,40', ALTO)?.mm).toBe(2400)
    expect(leerCm('2,400', ALTO)?.mm).toBe(2400)
  })
  it('si cabe en centímetros, son centímetros aunque también quepa de otro modo', () => {
    expect(leerCm('400', ANCHO)).toEqual({ mm: 4000 })
  })
  it('un poco más de lo normal sigue siendo centímetros', () => {
    expect(leerCm('260', ALTO)).toEqual({ mm: 2600 })
    expect(leerCm('8', FONDO)).toEqual({ mm: 80 })
  })
  it('más grande de lo normal en centímetros no se vuelve muy chico en milímetros', () => {
    const gabinete: [number, number] = [400, 1200]
    expect(['240', '245', '260', '2.60', '2600'].map((t) => leerCm(t, gabinete)?.mm)).toEqual([2400, 2450, 2600, 2600, 2600])
    expect(leerCm('260', gabinete)?.aviso).toBeUndefined()
    expect(leerCm('250', [500, 1200])?.mm).toBe(2500)
    // Lo que sí cabe en milímetros sigue igual.
    expect(leerCm('900', gabinete)?.mm).toBe(900)
  })
  it('respeta la unidad escrita', () => {
    expect(leerCm('45 mm', FONDO)).toEqual({ mm: 45 })
    expect(leerCm('1.2 m', FONDO)).toEqual({ mm: 1200 })
    expect(leerCm('60 cm', FONDO)).toEqual({ mm: 600 })
  })
  it('vacío o letras no es una medida', () => {
    expect(leerCm('', FONDO)).toBeUndefined()
    expect(leerCm('abc', FONDO)).toBeUndefined()
    expect(leerCm('0', FONDO)).toEqual({ mm: 0 })
  })
  it('la medida normal de cada campo se escribe y se vuelve a leer igual', () => {
    for (const t of TEMPLATES) for (const fd of t.fields) {
      if (!fieldMm(fd) || !fd.def) continue
      expect([t.key, fd.k, leerCm(cmTexto(fd.def), rangoDe(fd), fd.def)]).toEqual([t.key, fd.k, { mm: fd.def }])
    }
  })
})
/** Lo que se lee en un campo de una plantilla. */
const lee = (key: string, k: string, texto: string) => { const fd = TEMPLATES.find((t) => t.key === key)!.fields.find((x) => x.k === k)!; return leerCm(texto, rangoDe(fd), fd.def)! }
describe('en los campos del Cotizador', () => {
  it('metros en los que pueden ir en 0: «0.70» son 70 cm, no 7 mm', () => {
    expect([['vanity_maquillaje', 'espejo', '0.70'], ['vitrina', 'bajo', '0.70'], ['isla', 'vuelo', '0.25'], ['cocinero', 'hueco', '0.45'], ['ropero', 'zoclo', '0.08'], ['recepcion', 'retorno', '1.50']].map(([a, b, c]) => lee(a, b, c).mm)).toEqual([700, 700, 250, 450, 80, 1500])
    expect(lee('vitrina', 'bajo', '0.70').aviso).toBe('Lo tomé como 0.7 m = 70 cm')
    // El 0 y las medidas chicas de verdad se quedan.
    expect([lee('vitrina', 'bajo', '0').mm, lee('torre_castillo', 'vuelo', '2.5').mm, lee('ropero', 'zoclo', '5').mm, lee('isla', 'vuelo', '5').mm]).toEqual([0, 25, 50, 50])
    // Ningún campo: su medida de siempre escrita en metros es la misma que en centímetros.
    for (const t of TEMPLATES) for (const fd of t.fields) if (fieldMm(fd) && fd.def) expect([t.key, fd.k, lee(t.key, fd.k, String(fd.def / 1000)).mm]).toEqual([t.key, fd.k, fd.def])
  })
  it('centímetros un poco arriba de lo normal siguen siendo centímetros, con la otra lectura a un toque', () => {
    const casos: [string, string, string, number][] = [['alacena', 'ancho', '240', 2400], ['repisa', 'ancho', '260', 2600], ['repisa', 'ancho', '300', 3000], ['caja_libre', 'ancho', '250', 2500], ['caja_libre', 'ancho', '260', 2600], ['puerta_mueble', 'alto', '245', 2450], ['cocinero', 'hueco', '65', 650], ['isla', 'vuelo', '40', 400], ['vitrina', 'bajo', '110', 1100], ['vanity_maquillaje', 'espejo', '130', 1300]]
    for (const [a, b, c, mm] of casos) expect([a, b, c, lee(a, b, c).mm]).toEqual([a, b, c, mm])
    expect(lee('alacena', 'ancho', '240')).toEqual({ mm: 2400, otra: 240 })
  })
  it('milímetros apenas abajo de lo menos siguen siendo milímetros', () => {
    expect([['librero', 'fondo', '180'], ['buro', 'fondo', '240'], ['buro', 'fondo', '250'], ['buro', 'ancho', '290']].map(([a, b, c]) => lee(a, b, c).mm)).toEqual([180, 240, 250, 290])
    expect(lee('buro', 'fondo', '240').aviso).toBe('Lo tomé como 240 mm = 24 cm')
  })
  it('en cualquier campo, su medida de siempre en milímetros se entiende', () => {
    for (const t of TEMPLATES) for (const fd of t.fields) if (fieldMm(fd) && fd.def && fd.def * 10 > (fd.max ?? 6000)) expect([t.key, fd.k, lee(t.key, fd.k, String(fd.def)).mm]).toEqual([t.key, fd.k, fd.def])
  })
  it('los servicios en centímetros también entienden metros y milímetros', () => {
    for (const s of SERVICES) for (const x of s.fields) if (x.unit === 'cm') {
      expect([s.key, x.k, !!x.rango]).toEqual([s.key, x.k, true])
      const r: [number, number] = [x.rango![0] * 10, x.rango![1] * 10], de = (t: string) => leerCm(t, r, x.def * 10)?.mm
      expect([s.key, x.k, de(String(x.def)), de(String(x.def / 100)), de(`${x.def} cm`)]).toEqual([s.key, x.k, x.def * 10, x.def * 10, x.def * 10])
    }
    expect(leerCm('600', [200, 2400], 600)?.mm).toBe(600)
  })
  it('cocina: el módulo de 160, 180 o 240 no se vuelve más chico sin avisar, y «Desde la orilla» entiende metros', () => {
    const mod = (t: string, kind: 'bajo' | 'ajuste' = 'bajo') => { const { rango, normal } = anchoNormal(kind); return leerCm(t, rango, normal)! }
    expect(['160', '180', '600', '60', '0.60', '15'].map((t) => mod(t).mm)).toEqual([1600, 1800, 600, 600, 600, 150])
    expect(mod('180').otra).toBe(180)
    // Ni 24 ni 240 cm son raros del todo: se dice cuál se tomó y la otra queda a un toque.
    expect(mod('240')).toEqual({ mm: 240, aviso: 'Lo tomé como 240 mm = 24 cm', otra: 2400 })
    expect(mod('5', 'ajuste').mm).toBe(50)
    expect(['1.20', '120', '0', '12'].map((t) => leerCm(t, ORILLA)?.mm)).toEqual([1200, 1200, 0, 120])
  })
  it('clóset sencillo y barra de recepción: un fondo de 180 o 190 son milímetros y se dice; el de 140 se avisa', () => {
    expect([['180', 500], ['190', 600], ['260', 600], ['600', 500], ['50', 500], ['0.6', 600]].map(([t, n]) => leerCm(t as string, NORMAL.fondo, n as number)!.mm)).toEqual([180, 190, 260, 600, 500, 600])
    expect(leerCm('190', NORMAL.fondo, 600)).toEqual({ mm: 190, aviso: 'Lo tomé como 190 mm = 19 cm', otra: 1900 })
    expect([leerCm('140', NORMAL.fondo, 500), pasaDe(1400, NORMAL.fondo)]).toEqual([{ mm: 1400, otra: 140 }, 'Más de lo normal (80 cm). Revisa.'])
  })
  it('tocar y salir sin escribir no cambia lo que se ve, aunque pase de lo normal', () => {
    for (const mm of [2400, 3000, 1300]) expect(campoAlSalir(campoCon(mm))).toEqual({ texto: cmTexto(mm), mm })
    const c = campoAlSalir(campoEscrito('2.40', [200, 1200], 900))
    expect([c.texto, c.mm]).toEqual(['240', 2400])
    expect(campoAlSalir(c)).toEqual(c)
    // El aviso y la otra lectura siguen ahí después de salir y volver a tocar.
    const d = campoAlSalir(campoAlSalir(campoEscrito('240', [200, 1200], 900)))
    expect([d.texto, d.mm, d.otra]).toEqual(['240', 2400, 240])
    expect(campoAlSalir(campoEscrito('', [200, 1200])).texto).toBe('')
  })
})
it('las notas dicen centímetros; gruesos y holguras se quedan en milímetros', () => {
  expect(['Nicho libre de 804 × 300 mm.', 'Cuélgalo del fondo de 3 mm.', 'Altura libre abajo: 700 mm.', 'Espejo de 6 mm de 804 × 600 mm', 'Pasacables de 60 mm.', 'Muescas de 15 mm (150 mm)', 'Repisa de 120 cm'].map(notaCm))
    .toEqual(['Nicho libre de 80.4 × 30 cm.', 'Cuélgalo del fondo de 3 mm.', 'Altura libre abajo: 70 cm.', 'Espejo de 6 mm de 80.4 × 60 cm', 'Pasacables de 6 cm.', 'Muescas de 15 mm (15 cm)', 'Repisa de 120 cm'])
})
it('se enseña en centímetros y en metros', () => { expect([cmTexto(783), cmTexto(2400), enMetros(2400), enMetros(783)]).toEqual(['78.3', '240', '2.40 m', '0.783 m']) })
