import { describe, expect, it } from 'vitest'
import { calcBase, cutCsv, defaultOpts, defaultValues, templateOf } from './bases'
import { DEFAULT_CONFIG } from './quoter'
import { readPieces, type ReadOpts, type ReadPiece } from './piecesReader'

const MM: ReadOpts = { unidad: 'mm' }, CM: ReadOpts = { unidad: 'cm' }
/** Una sola pieza, sin duda. */
const una = (t: string, o?: ReadOpts): ReadPiece => { const r = readPieces(t, o); expect(r.malas, t).toEqual([]); expect(r.piezas, t).toHaveLength(1); expect(r.piezas[0].duda, t).toBeUndefined(); return r.piezas[0] }
const corto = (p: ReadPiece) => `${p.q} ${p.l}x${p.a} ${p.n}${p.e === '----' ? '' : ` ${p.e}`}`
const lista = (t: string, o?: ReadOpts) => readPieces(t, o).piezas.map(corto)
const duda = (t: string, o?: ReadOpts) => { const r = readPieces(t, o); expect(r.piezas.length + r.malas.length, t).toBeGreaterThan(0); return r.piezas.every((p) => p.duda) }

describe('readPieces: una pieza', () => {
  it('lo que pide el plan', () => {
    expect(una('2,720,560')).toMatchObject({ l: 720, a: 560, q: 2, fiel: true, fila: 1 })
    expect(una('720,5;560;2')).toMatchObject({ l: 720.5, a: 560, q: 2 })
    expect(una('72x56 cm')).toMatchObject({ l: 720, a: 560, q: 1 })
    expect(una('560x720')).toMatchObject({ l: 560, a: 720 })
    expect(corto(una('Dos laterales de 720 por 560, canto un largo'))).toBe('2 720x560 Laterales D---')
  })
  it('cantidad o nombre en cualquier lugar', () => {
    for (const t of ['720\t560\t2\tLateral', '2\t720\t560\tLateral', 'Lateral\t720\t560\t2', 'Lateral|720|560|2', '720x560 2 lateral', '720 560 2 lateral', '720x560 x2 lateral', 'lateral 720 x 560 x 2', 'lateral 720X560X2', '2 720 560 lateral', '2x lateral 720x560', 'x2 lateral 720x560', 'lateral: 2 de 720x560', 'lateral 720×560 (2)', 'Lateral 720 * 560 2 pzas', 'Lateral - 720 x 560 - 2', 'cantidad 2 largo 720 ancho 560 lateral', 'lateral ancho 560 largo 720, 2 piezas', '"720","560","2","Lateral"', 'dos piezas lateral 720 por 560']) expect(corto(una(t, MM)), t).toBe('2 720x560 Lateral')
  })
  it('unidades', () => {
    expect(una('1.20 m x 60 cm')).toMatchObject({ l: 1200, a: 600 })
    expect(una('un entrepaño de 1 metro 20 por 60 centímetros')).toMatchObject({ l: 1200, a: 600 })
    expect(una('28 1/2 x 22 pulgadas')).toMatchObject({ l: 723.9, a: 558.8 })
    expect(una('28.5" x 22" 2')).toMatchObject({ l: 723.9, a: 558.8, q: 2 })
    expect(una('72,5;56;2', CM)).toMatchObject({ l: 725, a: 560, q: 2 })
    expect(una('1,200;560;1')).toMatchObject({ l: 1200, a: 560, q: 1 })
    expect(lista('Medidas en cm\n72 x 56 2 lateral')).toEqual(['2 720x560 Lateral'])
  })
  it('cantos', () => {
    const e = (t: string) => una(`Lateral 720x560 2 pzas ${t}`, MM).e
    for (const [t, x] of [['canto un largo', 'D---'], ['canto al frente', 'D---'], ['canto los dos largos', 'DD--'], ['canto en los largos', 'DD--'], ['canto un largo y un ancho', 'D-D-'], ['canto un lado corto', '--D-'], ['1L', 'D---'], ['2L 1A', 'DDD-'], ['L1 L2 A1', 'DDD-'], ['D-DD', 'D-DD'], ['canto por los cuatro lados', 'DDDD'], ['los 4 cantos', 'DDDD'], ['canto grueso todo alrededor', 'GGGG'], ['4 lados con canto grueso', 'GGGG'], ['canto un largo grueso y dos anchos delgado', 'G-DD'], ['canto de 2 mm los 4 lados', 'GGGG'], ['sin canto', '----']]) expect(e(t), t).toBe(x)
  })
  it('un canto sin decir dónde, o un largo que es el lado corto, sale con duda', () => {
    for (const t of ['Lateral 720x560 con canto', 'Lateral 720x560 canto 2 lados', 'Frente 300x800 canto un largo', 'Lateral 720x560 canto 3 largos']) expect(duda(t, MM), t).toBe(true)
  })
  it('material y veta', () => {
    expect(una('fondo de mdf 3 mm 868x720 1', MM)).toMatchObject({ n: 'Fondo', material: 'MDF 3 mm', q: 1 })
    expect(una('2 puertas melamina nogal 715x397 con veta', MM)).toMatchObject({ n: 'Puertas', material: 'Melamina nogal', lock: true })
    expect(una('720x560 2', { ...MM, veta: true }).lock).toBe(true)
    expect(una('720x560 2 sin veta', { ...MM, veta: true }).lock).toBe(false)
    expect(una('720x560 2', MM)).not.toHaveProperty('lock')
    expect(readPieces('Melamina blanca:\n720x560 2', MM).piezas[0].material).toBe('Melamina blanca')
  })
})

describe('readPieces: tablas', () => {
  it('encabezados en cualquier orden, con cantos y unidad', () => {
    expect(lista('Nombre\tAncho\tAlto\tCant\tL1\tL2\tA1\tA2\nPuerta\t397\t715\t2\tG\tG\tG\tG\nLateral\t560\t720\t2\tD\t\t\t')).toEqual(['2 715x397 Puerta GGGG', '2 720x560 Lateral D---'])
    expect(lista('Largo (cm);Ancho (cm);Pzas;Pieza;Canto\n72,5;56;2;Lateral;un largo\n86.8;10;1;Zoclo;')).toEqual(['2 725x560 Lateral D---', '1 868x100 Zoclo'])
    expect(lista('Largo Ancho Cantidad Nombre\n720 560 2 Lateral izquierdo')).toEqual(['2 720x560 Lateral izquierdo'])
    expect(lista('Pieza\tMedidas\tCantidad\nLateral\t720x560\t2')).toEqual(['2 720x560 Lateral'])
    expect(readPieces('No.\tPieza\tLargo\tAncho\tCant\tMaterial\tVeta\n1\tLateral\t720\t560\t2\tNogal\tsí').piezas[0]).toMatchObject({ n: 'Lateral', q: 2, material: 'Nogal', lock: true })
  })
  it('los renglones claros enseñan dónde va la cantidad', () => {
    expect(duda('4,72,56', CM)).toBe(false)
    expect(duda('30;60;40', CM)).toBe(true)
    expect(readPieces('72;56;2\n86;56;1\n60;40;30', CM).piezas[2]).toMatchObject({ l: 600, a: 400, q: 30 })
    expect(readPieces('72;56;2\n86;56;1\n60;40;30', CM).piezas[2].duda).toBeUndefined()
  })
  it('renglones numerados', () => {
    expect(lista('1;720;560;2\n2;868;560;1\n3;800;300;4')).toEqual(['2 720x560 Pieza 1', '1 868x560 Pieza 2', '4 800x300 Pieza 3'])
    expect(lista('1. Lateral 720x560 2\n2. Base 868x560')).toEqual(['2 720x560 Lateral', '1 868x560 Base'])
  })
})

describe('readPieces: dictado', () => {
  it('varias piezas de corrido, con números en palabras', () => {
    const r = readPieces('dos laterales de setenta y dos por cincuenta y seis canto al frente y una base de ochenta y seis punto ocho por cincuenta y seis y cuatro repisas de ochenta por treinta canto dos largos y un ancho', CM)
    expect(r.piezas.map(corto)).toEqual(['2 720x560 Laterales D---', '1 868x560 Base', '4 800x300 Repisas DDD-'])
    expect(r.piezas.every((p) => !p.duda)).toBe(true)
  })
  it('sin comas ni «y»', () => {
    expect(lista('dos laterales de 720 por 560 dos bases de 868 por 560 canto un largo media docena de repisas de 800 por 300')).toEqual(['2 720x560 Laterales', '2 868x560 Bases D---', '6 800x300 Repisas'])
    expect(lista('un par de laterales de setecientos veinte por quinientos sesenta')).toEqual(['2 720x560 Laterales'])
    expect(lista('setecientos veinte por quinientos sesenta dos piezas')).toEqual(['2 720x560 Pieza 1'])
  })
  it('lo que se dice igual y significa dos cosas sale con duda', () => {
    for (const t of ['repisa de uno veinte por sesenta', 'dos de setecientos veinte por quinientos sesenta y tres de ochocientos por trescientos', 'repisa de 1 20 por 60', 'laterales 720x560 2 base 868x560 1']) expect(duda(t, CM), t).toBe(true)
  })
})

it('40 renglones revueltos: lo que no es seguro nunca pasa callado', () => {
  // [texto, lo que debe salir]. `null` = tiene que ir a «malas» o llevar duda.
  const filas: [string, string | null][] = [
    ['Lateral 720 x 560 2', '2 720x560 Lateral'], ['2 bases 868 x 560 canto un largo', '2 868x560 Bases D---'], ['Techo;868;560;1', '1 868x560 Techo'], ['868\t100\t2\tAmarre', '2 868x100 Amarre'],
    ['Puerta 715x397 2 pzas canto 4 lados', '2 715x397 Puerta DDDD'], ['3,850,540', '3 850x540 Pieza 7'], ['Cajón 2;400;150;4', '4 400x150 Cajón 2'], ['560x720 1 costado', '1 560x720 Costado'],
    ['tres repisas de ochocientos por trescientos', '3 800x300 Repisas'], ['1.20 m x 60 cm 2 cubierta', '2 1200x600 Cubierta'], ['División 700.5 x 540', '1 700.5x540 División'], ['Zoclo 868x100 1L', '1 868x100 Zoclo D---'],
    ['2 puertas de 71.5 cm por 39.7 cm', '2 715x397 Puertas'], ['frentes de cajón: 4 de 400 x 180', '4 400x180 Frentes de cajón'], ['1764 x 100 x 2 amarre', '2 1764x100 Amarre'], ['Fondo 868 x 720 1', '1 868x720 Fondo'],
    ['6 600 350 entrepaño', '6 600x350 Entrepaño'], ['Lateral izq. 720x560, 1', '1 720x560 Lateral izq.'], ['costado largo 720 ancho 560 cantidad 2', '2 720x560 Costado'], ['720,5;560;2;Base', '2 720.5x560 Base'],
    ['Entrepaño 28 1/2 x 14 pulgadas 2 pzas', '2 723.9x355.6 Entrepaño'], ['450x350 3', '3 450x350 Pieza 22'],
    // Malos o dudosos.
    ['72O x 560 x 2', null], ['720 x', null], ['720,5,560,2', null], ['720;0;2', null], ['-720;560;2', null], ['5500 x 560 2', null], ['720 x 560 o 580', null], ['720 x 560 x 0', null], ['puertas dos', null],
    ['lateral 720 x 560 900 pzas', null], ['1,200,560', null], ['72 x 56 2', null], ['repisas 720 x 560', null], ['720x560x15', null], ['Total 15 piezas', null], ['12/05/2026', null], ['2500 x 600 1', null], ['Buró 50 x 60 x 40 cm', null],
  ]
  expect(filas).toHaveLength(40)
  expect(filas.filter((f) => f[1] === null).length).toBeGreaterThanOrEqual(10)
  const r = readPieces(filas.map((f) => f[0]).join('\n'))
  let equivocadas = 0
  for (const [i, [texto, bien]] of filas.entries()) {
    const ps = r.piezas.filter((p) => p.fila === i + 1), malas = r.malas.filter((m) => m.fila === i + 1)
    expect(ps.length + malas.length, texto).toBe(1)
    if (malas.length) { expect(malas[0].texto).toBe(texto.trim()); expect(malas[0].motivo.length).toBeGreaterThan(5) }
    const seguro = ps.filter((p) => !p.duda).map(corto).join()
    if (bien === null ? seguro : seguro && seguro.replace(/Pieza \d+/, '') !== bien.replace(/Pieza \d+/, '')) equivocadas++
    if (bien !== null) expect(seguro.replace(/Pieza \d+/, ''), texto).toBe(bien.replace(/Pieza \d+/, ''))
  }
  expect(equivocadas).toBe(0)
})

it('otras formas de fallar: con duda o en malas, nunca calladas', () => {
  for (const t of ['720 x 560 2 1', '2 laterales 720x560 x 3', '720x560,2', 'Lateral 720x560 $35', '720 x 560 20%', '720-560-2', 'Mueble 240 x 60 x 90 cm', '2,400,600', '1,20,60', 'Tel 55 1234 5678', '720 cm x 56 cm', '720;560;2;1;0;1;0', 'Largo;Ancho;Cantidad\n720;560;dos y tres', 'Largo,Ancho,Cantidad\n720,5,560,2']) {
    const r = readPieces(t, MM)
    expect(r.piezas.length + r.malas.length, t).toBeGreaterThan(0)
    expect(r.piezas.filter((p) => !p.duda), t).toEqual([])
  }
})

it('texto sin sentido no truena, no inventa renglones y nada se pierde', () => {
  let s = 5
  const r = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff }
  const trozos = ['720', '560', '2', 'x', ' ', ' ', ',', ';', '\t', '.', 'por', 'canto', 'largo', 'dos', 'y', 'mil', 'cm', '"', '-', '|', '1/2', 'L1', 'D---', '(', 'de', 'mdf', '3 mm', 'veta', '0', 'ñ', '🙂', 'punto', 'par de', 'ancho']
  for (let t = 0; t < 3000; t++) {
    const txt = Array.from({ length: 1 + Math.floor(r() * 14) }, () => trozos[Math.floor(r() * trozos.length)]).join(r() < 0.5 ? ' ' : '')
    const got = readPieces(txt, t % 2 ? MM : undefined)
    for (const p of got.piezas) { expect(p.l >= 15 && p.a >= 15 && p.l <= 3660 && p.a <= 3660 && Number.isInteger(p.q) && p.q >= 1 && p.q <= 500, txt).toBe(true); expect(p.e, txt).toMatch(/^[DG-]{4}$/); expect(p.n, txt).not.toBe('') }
    if (/7/.test(txt)) expect(got.piezas.length + got.malas.length, txt).toBeGreaterThan(0)
  }
  expect(readPieces('')).toEqual({ piezas: [], malas: [] })
})

describe('readPieces: lo que se revisó en la ola 2', () => {
  it('«2 a …» son dos piezas, no dos anchos', () => {
    for (const [t, x] of [['lateral 720x560 2 a lo largo', '2 720x560 Lateral'], ['720x560 2 a la veta', '2 720x560 Pieza 1'], ['costado 720x560 2 a mano', '2 720x560 Costado a mano'], ['puerta 600x400 2 a pintar', '2 600x400 Puerta a pintar'], ['repisa 800x300 dos a lo largo', '2 800x300 Repisa'], ['2 a 720x560', '2 720x560 Pieza 1']]) expect(lista(t, MM), t).toEqual([x])
    for (const t of ['lateral 720x560 2 a lo largo', '720x560 2 a la veta', 'repisa 800x300 dos a lo largo', '720x560 2 veta']) expect(readPieces(t, MM).piezas[0], t).toMatchObject({ q: 2, lock: true })
    // Pegado o hablando del canto sí son lados.
    expect(lista('lateral 720x560 2 pzas 2A', MM)).toEqual(['2 720x560 Lateral --DD'])
    expect(lista('lateral 720x560 2 pzas canto 2 a', MM)).toEqual(['2 720x560 Lateral --DD'])
    expect(lista('lateral 720x560 2 pzas canto a lo largo', MM)).toEqual(['2 720x560 Lateral D---'])
  })
  it('dictado: «y dos costados…» es la pieza que sigue y «treinta y dos» son 32', () => {
    expect(lista('dos laterales de 720 por 560 con canto en un largo y dos costados de 800 por 300', MM)).toEqual(['2 720x560 Laterales D---', '2 800x300 Costados'])
    expect(lista('treinta y dos tablas de sesenta por diez', CM)).toEqual(['32 600x100 Tablas'])
    expect(lista('dos laterales de setenta por treinta y dos costados de uno ochenta por treinta', CM)).toEqual(['2 700x300 Laterales', '2 1800x300 Costados'])
  })
  it('formas de escribir', () => {
    expect(lista('1.20 x .60 2 pzas', CM)).toEqual(['2 1200x600 Pieza 1'])
    expect(lista('28½ x 22 pulgadas')).toEqual(['1 723.9x558.8 Pieza 1'])
    expect(lista('x2 720x560', MM)).toEqual(['2 720x560 Pieza 1'])
    expect(lista('fondo 1000x700 3mm', MM)).toEqual(['1 1000x700 Fondo'])
  })
  it('la tabla que baja la app se vuelve a leer igual: medidas, cantidad, cantos y veta', () => {
    const t = templateOf('comoda'), r = calcBase({ key: 'comoda', values: defaultValues(t), opts: { ...defaultOpts(DEFAULT_CONFIG, t), veta: true } }, DEFAULT_CONFIG)
    const got = readPieces(cutCsv(r, true), MM)
    expect(got.malas).toEqual([])
    expect(got.piezas.map((p) => [p.l, p.a, p.q, p.e, !!p.lock])).toEqual(r.built.pieces.map((p) => [Math.round(p.l * 10) / 10, Math.round(p.a * 10) / 10, p.q, p.e.padEnd(4, '-'), !p.mdf]))
  })
})
