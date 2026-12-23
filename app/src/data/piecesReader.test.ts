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

describe('readPieces: títulos de grupo', () => {
  const mats = ['Melamina blanca', 'Parota'], o: ReadOpts = { unidad: 'mm', materiales: mats, actual: 'Melamina blanca' }
  const de = (t: string) => readPieces(t, o).piezas.map((p) => `${p.q} ${p.n} ${p.l}x${p.a} ${p.material ?? '-'}`)
  it('«Fondo» vale hasta el siguiente título; ahí vuelve el material de antes y los títulos nombran sus piezas', () => {
    expect(de('Melamina nogal\n2 700x400 lateral\nFondo\n1 868x720\nPuertas\n2 715x397\nFrentes:\n3 397x180\nCajones\n6 400x120')).toEqual(['2 Lateral 700x400 Melamina nogal', '1 Fondo 868x720 Fondo', '2 Puerta 715x397 Melamina nogal', '3 Frente 397x180 Melamina nogal', '6 Cajón 400x120 Melamina nogal'])
    expect(readPieces('Fondo\n1 868x720\nPuertas\n2 715x397', o).malas).toEqual([])
    expect(de('Fondo\nMDF 3 mm\n1 868x720\nPuertas\n2 715x397')).toEqual(['1 Fondo 868x720 MDF 3 mm', '2 Puerta 715x397 -'])
  })
  it('un renglón que trae su nombre se queda con el suyo', () => expect(de('Puertas\n2 715x397 frente falso\n1 700x300')).toEqual(['2 Frente falso 715x397 -', '1 Puerta 700x300 -']))
  it.each([['MDF 18', 'MDF 18 mm'], ['Fondo triplay 6 mm', 'Triplay 6 mm'], ['parota', 'Parota'], ['MELAMINA BLANCA:', 'Melamina blanca'], ['Blanca', 'Melamina blanca'], ['Melamina blanca 18', 'Melamina blanca 18 mm'], ['Triplay de pino 18 mm', 'Triplay de pino 18 mm']])('«%s» es título de material', (t, m) => {
    const r = readPieces(`${t}\n1 700x400`, o)
    expect([r.piezas.map((p) => p.material), r.malas]).toEqual([[m], []])
  })
  it('un renglón que no se entiende dice en qué material van las piezas de abajo', () => {
    const r = readPieces('Parota\n1 700x400\nPara el baño\n1 600x300\nMueble 2\n1 500x300', o)
    expect(r.malas.map((m) => [m.texto, m.abajo])).toEqual([['Para el baño', 'Parota'], ['Mueble 2', 'Parota']])
    expect(readPieces('Para el baño\n1 600x300', o).malas[0].abajo).toBe('Melamina blanca')
    expect(readPieces('Puertas 18 mm\n1 600x300', o).malas[0].abajo).toBe('Melamina blanca')
    // Sin piezas abajo no hay nada que decir.
    expect(readPieces('1 600x300\nGracias', o).malas[0].abajo).toBeUndefined()
  })
  it('el nombre de una pieza no se toma como material', () => {
    for (const t of ['Puertas', 'Respaldo de cama', 'Tapa', 'Base', 'Puertas blancas']) expect(readPieces(`${t}\n1 700x400`, o).piezas[0].material, t).toBeUndefined()
    expect(readPieces('Melamina que me sobró\n1 700x400', o).piezas[0].material).toBeUndefined()
    expect(readPieces('2 puerta parota 700x400', o).piezas[0].n).toBe('Puerta parota')
  })
  it.each(['Puertas x2', 'Puertas (2)', '2 puertas', 'Puertas - 2 pzas', 'Puertas 2 pz', 'PUERTAS (2)', '1. Puertas', '2) Puertas'])('«%s» cierra el fondo y nombra las de abajo', (t) => {
    const r = readPieces(`Fondo\n1 pza 900 x 720\n${t}\n2 pzas 715 x 397`, o)
    expect([r.piezas.map((p) => [p.n, p.material, p.fondo, p.duda]), r.malas]).toEqual([[['Fondo', 'Fondo', true, undefined], ['Puerta', undefined, undefined, undefined]], []])
  })
  it.each([['18 mm MDF', 'MDF 18 mm'], ['Melamina blanca (15 mm)', 'Melamina blanca 15 mm'], ['MDF18', 'MDF 18 mm'], ['1) MDF 18', 'MDF 18 mm']])('«%s» cierra el fondo y dice el material', (t, m) => {
    const r = readPieces(`Fondo\n1 pza 900 x 720\n${t}\n2 pzas 715 x 397`, o)
    expect([r.piezas.map((p) => p.material), r.malas]).toEqual([['Fondo', m], []])
  })
  it.each(['Puertas 40 cm', 'Módulo A1', 'MDF 3/4', '15 mm', 'Puertas 18 mm', 'Para la recámara 3', 'Puertas dos'])('«%s» no se entiende: cierra el fondo y dice a dónde van las de abajo', (t) => {
    const r = readPieces(`Fondo\n1 pza 900 x 720\n${t}\n2 pzas 715 x 397`, o)
    expect([r.piezas[1].material, r.malas.map((m) => [m.texto, m.abajo])]).toEqual([undefined, [[t, 'Melamina blanca']]])
  })
  it('una medida mal escrita no cierra el fondo; otro mueble sí', () => {
    for (const t of ['72O x 560 x 2', '800 x']) expect(readPieces(`Fondo\n${t}\n1 pza 700 x 400`, o).piezas[0].material, t).toBe('Fondo')
    expect(readPieces('Fondo\n1 pza 900x720\nBuró 50 x 60 x 40 cm\n2 pzas 715x397', o).piezas[2].material).toBeUndefined()
  })
  it('la cantidad del título se revisa y, si no trae medidas, no se pierde', () => {
    expect(readPieces('2 puertas\n715x397', o).piezas[0].duda).toMatch(/dice 2/)
    expect(readPieces('2 puertas\n3 cajones', o).malas.map((m) => m.texto)).toEqual(['2 puertas', '3 cajones'])
  })
  it('bajo «Fondo», lo que dice ser otra parte va en el material de antes', () => {
    expect(de('Parota\nFondo\n1 pza 900x720\n2 puertas 715x397\n4 frentes 397x180\n1 trasera 500x400\n1 pza 300x200')).toEqual(['1 Fondo 900x720 Fondo', '2 Puertas 715x397 Parota', '4 Frentes 397x180 Parota', '1 Trasera 500x400 Fondo', '1 Pieza 5 300x200 Parota'])
    expect(de('Fondos de cajón\n4 cajón 400x300')).toEqual(['4 Cajón 400x300 Fondos'])
  })
  it.each([
    ['Fondo\n1 pza 900x720\n2 laterales 720x560\n3 pzas 868x540', ['1 Fondo 900x720 Fondo', '2 Laterales 720x560 Parota', '3 Pieza 3 868x540 Parota']],
    ['Fondo\n1 pza 900x720\nLaterales: 2 pzas 720x560\n3 pzas 868x540', ['1 Fondo 900x720 Fondo', '2 Laterales 720x560 Parota', '3 Pieza 3 868x540 Parota']],
    ['Fondo\n900 x 720 1\nPuerta 715 x 397 2\n720 x 560 2', ['1 Fondo 900x720 Fondo', '2 Puerta 715x397 Parota', '2 Pieza 3 720x560 Parota']],
  ])('bajo «Fondo», otra parte lo cierra: las de después sin nombre van en el material de antes (%#)', (t, van) => {
    const r = readPieces(`Parota\n${t}`, o)
    expect([de(`Parota\n${t}`), r.piezas.map((p) => !!p.fondo), r.piezas.map((p) => p.duda), r.malas]).toEqual([van, [true, false, false], [undefined, undefined, undefined], []])
    // Sin material antes, quedan en el escogido.
    expect(readPieces(t, o).piezas.map((p) => p.material)).toEqual(['Fondo', undefined, undefined])
  })
  it('después de cerrarse, lo que dice fondo, trasera o respaldo sigue en el material del fondo, hasta otro título o mueble', () => {
    expect(de('Parota\nFondo triplay 6 mm\n1 pza 900x720\n2 laterales 720x560\n1 fondo 800x700\n1 trasera 500x400\n1 respaldo 600x400\n2 pzas 300x200')).toEqual(['1 Fondo 900x720 Triplay 6 mm', '2 Laterales 720x560 Parota', '1 Fondo 800x700 Triplay 6 mm', '1 Trasera 500x400 Triplay 6 mm', '1 Respaldo 600x400 Triplay 6 mm', '2 Pieza 6 300x200 Parota'])
    expect(readPieces('Fondo\n1 pza 900x720\n2 laterales 720x560\nPuertas\n1 respaldo 600x400', o).piezas[2].material).toBeUndefined()
    expect(readPieces('Fondo\n1 pza 900x720\n2 laterales 720x560\nBuró 50 x 60 x 40 cm\n1 respaldo 600x400', o).piezas.at(-1)!.material).toBeUndefined()
  })
  it('bajo «Fondo», cualquier pieza con nombre propio es otra parte, esté o no en la lista de nombres', () => {
    expect(de('Fondo\n1 pza 900x720\n2 lados 720x560\n3 pzas 868x540')).toEqual(['1 Fondo 900x720 Fondo', '2 Lados 720x560 -', '3 Pieza 3 868x540 -'])
    expect(de('Melamina blanca\n2 costados 720x560\nFondo\n1 pza 900x720\n2 divisores 720x560\n2 tiras 868x80')).toEqual(['2 Costados 720x560 Melamina blanca', '1 Fondo 900x720 Fondo', '2 Divisores 720x560 Melamina blanca', '2 Tiras 868x80 Melamina blanca'])
    for (const n of ['soleras', 'puertitas', 'repisitas', 'charolas', 'lat', 'pta', 'lado izquierdo', 'gaveta grande', 'hoja corrediza', 'panel A']) {
      const r = readPieces(`Parota\nFondo\n1 pza 900x720\n2 ${n} 700x500\n1 pza 868x540`, o)
      expect(r.piezas.map((p) => [p.material, !!p.fondo]), n).toEqual([['Fondo', true], ['Parota', false], ['Parota', false]])
    }
  })
  it.each(['chico', 'grandes', 'izquierdo', 'de abajo', 'superior derecho', 'de en medio', 'A', 'B2', 'no 3', 'blanco', 'nogal', 'parota', 'mdf', 'pieza grande', 'con ranura', 'respaldito', 'de atrás', 'panel trasero', 'espalda', 'base de cajón'])('bajo «Fondo», «%s» solo dice cómo es: sigue siendo fondo', (n) => {
    const r = readPieces(`Fondo\n1 pza 900x720\n2 ${n} 700x500\n1 pza 868x540`, o)
    expect(r.piezas.map((p) => !!p.fondo)).toEqual([true, true, true])
  })
  it('la que repite el título es de esos fondos', () => {
    const f = (t: string) => readPieces(t, o).piezas.map((p) => !!p.fondo)
    expect(f('Fondos de cajón\n4 cajón grande 400x300\n2 chicos 300x200\n2 frente de cajón 400x180')).toEqual([true, true, false])
    expect(f('Fondo de closet\n1 closet 900x700\n1 pza 800x700')).toEqual([true, true])
  })
  const van = (t: string) => readPieces(t, o).piezas.map((p) => [!!p.fondo, !!p.duda])
  it.each(['traseras de cajón', 'laterales con ranura para fondo', 'amarre trasero', 'refuerzos traseros', 'zoclo trasero', 'travesaños de atrás', 'tiras traseras', 'tiras para el fondo', 'puertas traseras', 'entrepaño del fondo', 'división de fondo', 'lado del fondo', 'marco del respaldo', 'respaldos de cajón', 'panel trasero de cajón', 'respaldo de cama'])('«%s» va en el tablero, antes y después de cerrarse el fondo', (n) => {
    expect(van(`Fondo\n1 pza 900x720\n2 ${n} 700x500`)).toEqual([[true, false], [false, false]])
    expect(van(`Fondo\n1 pza 900x720\n2 lados 720x560\n2 ${n} 700x500`)).toEqual([[true, false], [false, false], [false, false]])
  })
  it('bajo «Fondos de cajones» la trasera va en el tablero; «tapa trasera» y «base de cajón» son fondo', () => {
    expect(van('Fondos de cajones\n4 cajones 400x300\n4 traseras 400x120')).toEqual([[true, false], [false, false]])
    for (const n of ['tapa trasera', 'panel trasero', 'panel del fondo', 'base de cajón', 'fondo de cajón']) expect(van(`Fondo\n1 pza 900x720\n2 lados 720x560\n2 ${n} 700x500`)[2], n).toEqual([true, false])
    expect(van('Fondo\n1 pza 900x720\n4 lados de cajón 450x120\n2 traseras 400x120')[2]).toEqual([false, true])
  })
  it.each(['Fondos\ncloset 900x700 1\nburó 500x400 2\ncajones 400x350 4', 'Fondos\n1 del closet 900x700\n2 del cajón 400x350\n1 para María 500x400', 'Fondos mdf 3 mm\n1 900x720 mueble\n4 400x300 cajon\n1 pza 500x400', 'Fondos\nCloset 1 900 720\nCajón 4 400 350\nHorno 1 600 560', 'Fondo mdf 3 mm\nmódulo 1 900x700\ntorre izquierda 900x700\nbajo tarja 800x700', 'Fondos\ncloset 900 x 700 x 1\nburó 500 x 400 x 2\nsala 600 x 400 x 1'])('bajo «Fondos», un mueble o un lugar dice de quién es el fondo (%#)', (t) => {
    expect(van(t).map((x) => x[0])).toEqual(van(t).map(() => true))
  })
  it('un nombre que no se conoce, o un mueble bajo «Fondo» a secas, va en el tablero con duda, y los de abajo sin nombre también', () => {
    expect(van('Fondos\n1 zafiro 900x700\n1 pza 500x400')).toEqual([[false, true], [false, true]])
    expect(van('Fondo\n1 pza 900x720\ncloset 900x700 1')).toEqual([[true, false], [false, true]])
    expect(readPieces('Fondos\n1 zafiro 900x700', o).piezas[0].duda).toMatch(/fondo de 3 mm o en el tablero/)
    // Con tres medidas ya es otro mueble.
    expect(van('Fondos\n1 pza 900x720\nBuró 50 x 60 x 40 cm\n2 pzas 715x397').at(-1)).toEqual([false, false])
  })
  it.each(['Fdo', 'Fdos', 'Fondito', 'Espalda', 'Espalda blanca'])('«%s» abre un grupo de fondo', (t) => {
    const r = readPieces(`Melamina nogal\n2 lados 720x560\n${t}\n1 900x720`, o)
    expect([r.piezas[1].fondo, /^Fondos?\b/.test(r.piezas[1].material!), r.malas]).toEqual([true, true, []])
  })
  it('«Traseras» puede ser del mueble o de cajón: tablero con duda; «Traseras de cajón», tablero y ya', () => {
    for (const t of ['Traseras', 'Trasera', 'Tapa trasera', 'Respaldo de closet', 'Traseras mdf']) expect(van(`${t}\n2 pzas 700x500`), t).toEqual([[false, true]])
    for (const t of ['Traseras de cajón', 'Respaldo de cama', 'Traseras mdf 3 mm']) expect(van(`${t}\n2 pzas 700x500`), t).toEqual([[false, false]])
  })
  it('«MDF fondos» solo vale para los fondos', () => expect(de('Parota\nMDF fondos\n1 pza 900x720\n2 lados 720x560')).toEqual(['1 Fondo 900x720 MDF', '2 Lados 720x560 Parota']))
  it('el renglón que se llama Fondo y dice mdf, sin grueso, es de fondo', () => {
    expect(van('1 fondo 900x720 mdf\n2 laterales 720x560 mdf\n1 fondo 900x720 mdf 18 mm\n4 fondos de cajón triplay 400x300').map((x) => x[0])).toEqual([true, false, false, true])
  })
  it('el nombre exacto de la lista se usa tal cual', () => expect(readPieces('MDF 18\n1 700x400', { ...o, materiales: [...mats, 'MDF 18'] }).piezas[0].material).toBe('MDF 18'))
})
