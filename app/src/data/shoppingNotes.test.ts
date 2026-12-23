import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { mergeShop } from './noteMerge'
import { addShop, alike, alikeCalc, changeShop, doneShop, groupShop, listShop, pendingShop, readShop, removeShop, restoreShop, shopAmount, splitLines, splitSpoken, tickShop, unpaidShop, type ShopLine } from './shoppingNotes'

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())) })

describe('leer un renglón', () => {
  it.each([
    ['10 pijas 2 pulgadas', 10, 'piezas', 'pijas 2 pulgadas'],
    ['2 hojas blanco 15', 2, 'hojas', 'blanco 15'],
    ['2 hojas de MDF', 2, 'hojas', 'MDF'],
    ['medio litro de thinner', 0.5, 'litros', 'thinner'],
    ['1/2 litro de resistol', 0.5, 'litros', 'resistol'],
    ['1 1/2 metros de tela', 1.5, 'metros', 'tela'],
    ['2½ litros sellador', 2.5, 'litros', 'sellador'],
    ['litro y medio de thinner', 1.5, 'litros', 'thinner'],
    ['2 litros y medio de barniz', 2.5, 'litros', 'barniz'],
    ['un cuarto de litro de tinte', 0.25, 'litros', 'tinte'],
    ['Dos docenas de bisagras', 24, 'piezas', 'bisagras'],
    ['docena de bisagras', 12, 'piezas', 'bisagras'],
    ['treinta y dos bisagras', 32, 'piezas', 'bisagras'],
    ['1,000 pijas', 1000, 'piezas', 'pijas'],
    ['4 pzas. jaladera negra', 4, 'piezas', 'jaladera negra'],
    ['2kg clavos', 2, 'kilos', 'clavos'],
    ['1.5 m tubo', 1.5, 'metros', 'tubo'],
    ['Resistol 2 litros', 2, 'litros', 'Resistol'],
    ['bisagras x 10', 10, 'piezas', 'bisagras'],
    ['bisagras (10)', 10, 'piezas', 'bisagras'],
    ['una caja de pijas', 1, 'cajas', 'pijas'],
    ['dos mil pijas', 2000, 'piezas', 'pijas'],
    ['2 mil pijas', 2000, 'piezas', 'pijas'],
    ['mil pijas', 1000, 'piezas', 'pijas'],
    ['mil quinientas pijas', 1500, 'piezas', 'pijas'],
    ['doscientos cincuenta tornillos', 250, 'piezas', 'tornillos'],
    ['ciento veinte taquetes', 120, 'piezas', 'taquetes'],
    ['cien taquetes', 100, 'piezas', 'taquetes'],
    ['un ciento de taquetes', 100, 'piezas', 'taquetes'],
    ['dos mil trescientas cuarenta y cinco pijas', 2345, 'piezas', 'pijas'],
    ['1.500 pijas', 1500, 'piezas', 'pijas'],
    ['1.500 litros de barniz', 1.5, 'litros', 'barniz'],
  ])('%s', (text, qty, unit, name) => expect(readShop(text)).toEqual({ qty, unit, name }))

  it.each(['resistol', '15 mm blanco', '2x4 de pino', '2 x 4 de pino', '80 por 60 tabla', '1/2 pulgada tubo', '3/4 broca', 'lija 100', 'tubo de 3 metros', 'WD-40', '10', '4" bisagra', '1/2" broca'])('no inventa cantidad: %s', (text) => expect(readShop(text)).toEqual({ name: text }))

  it('dice lo que entendió', () => {
    expect(shopAmount(readShop('una hoja blanca'))).toBe('1 hoja')
    expect(shopAmount(readShop('10 pijas'))).toBe('10 piezas')
    expect(shopAmount(readShop('resistol'))).toBe('')
  })
})

describe('pegar y dictar varios', () => {
  it('un renglón por línea, sin viñetas y sin tocar las palabras', () => {
    expect(splitLines('- 10 pijas\r\n• resistol\n\n[ ] 2 hojas blanco, 15\n☐ lija 100\n---\n3. brochas')).toEqual(['10 pijas', 'resistol', '2 hojas blanco, 15', 'lija 100', '3. brochas'])
  })
  it('lo dictado se corta en comas y antes de otra cantidad', () => {
    expect(splitSpoken('diez pijas de dos pulgadas, dos hojas blanco quince y resistol')).toEqual(['diez pijas de dos pulgadas', 'dos hojas blanco quince', 'resistol'])
    expect(splitSpoken('10 pijas y 2 hojas de blanco')).toEqual(['10 pijas', '2 hojas de blanco'])
    expect(splitSpoken('treinta y dos bisagras')).toEqual(['treinta y dos bisagras'])
    expect(splitSpoken('litro y medio de thinner siguiente 2.5 metros de tela')).toEqual(['litro y medio de thinner', '2.5 metros de tela'])
    expect(splitSpoken('clavos y pijas')).toEqual(['clavos', 'pijas'])
  })
  it.each([
    ['diez pijas de dos pulgadas dos hojas de blanco quince y resistol', ['diez pijas de dos pulgadas', 'dos hojas de blanco quince', 'resistol']],
    ['dos hojas blanco quince tres litros de sellador', ['dos hojas blanco quince', 'tres litros de sellador']],
    ['dos hojas y resistol', ['dos hojas', 'resistol']],
    ['cinta de enmascarar y estopa', ['cinta de enmascarar', 'estopa']],
    ['jaladera blanca y negra', ['jaladera blanca y negra']],
    ['broca para madera y metal', ['broca para madera y metal']],
    ['resistol dos litros', ['resistol dos litros']],
    ['dos tubos de tres metros', ['dos tubos de tres metros']],
    ['doscientos cincuenta tornillos', ['doscientos cincuenta tornillos']],
    ['treinta y dos hojas de blanco', ['treinta y dos hojas de blanco']],
    ['dos cientos de pijas', ['dos cientos de pijas']],
  ])('dictado: %s', (t, out) => expect(splitSpoken(t)).toEqual(out))
  it('lo pegado de WhatsApp: sin negritas ni números de lista', () => {
    expect(splitLines('*Lista*\n1. lija 120\n2. *10* pijas\n3) 2 hojas blanco')).toEqual(['Lista', 'lija 120', '10 pijas', '2 hojas blanco'])
    expect(splitLines('* pijas\n2*4 de pino\n1.5 m tubo\n2.5 litros barniz')).toEqual(['pijas', '2*4 de pino', '1.5 m tubo', '2.5 litros barniz'])
  })
})

describe('se parece a lo calculado', () => {
  const calc = ['Hoja de melamina de 15 mm, color Blanco', 'Hoja de melamina de 15 mm, color Nogal', 'Hoja de fondo de 3 mm', 'Bisagras', 'Correderas', 'Cubrecanto', 'Tubo para colgar'].map((name) => ({ name }))
  const like = (t: string) => alike(t, calc).map((x) => x.name)
  it('reconoce el mismo material escrito de otra forma', () => {
    expect(like('2 hojas blanco 15')).toEqual(['Hoja de melamina de 15 mm, color Blanco'])
    expect(like('melamina nogal')).toEqual(['Hoja de melamina de 15 mm, color Nogal'])
    expect(like('3 hojas de fondo')).toEqual(['Hoja de fondo de 3 mm'])
    expect(like('20 bisagras cierre suave')).toEqual(['Bisagras'])
    expect(like('tapacanto blanco 20 metros')).toEqual(['Cubrecanto'])
    expect(like('chapacinta blanca')).toEqual(['Cubrecanto'])
    expect(like('vista blanca')).toEqual(['Cubrecanto'])
    expect(like('4 extensiones')).toEqual(['Correderas'])
    expect(like('2 mdf blanco 15')).toEqual(['Hoja de melamina de 15 mm, color Blanco'])
  })
  it('no confunde otro color, otro grueso ni otra cosa', () => {
    for (const t of ['2 hojas gris 15', '1 hoja blanco 18', '1 hoja mdf 15', 'resistol', '10 pijas 2 pulgadas', 'broca para bisagra', 'lija 100', '1 mdf rojo 15', 'extension electrica']) expect(like(t)).toEqual([])
  })
  it('si dijo que es aparte ya no se avisa', () => {
    expect(alikeCalc({ text: 'bisagras' }, calc)?.name).toBe('Bisagras')
    expect(alikeCalc({ text: 'bisagras', apart: true }, calc)).toBeUndefined()
  })
})

describe('la lista guardada', () => {
  const texts = async (id: string) => (await listShop(id)).map((l) => l.text)

  it('cada renglón es su fila; lo último va arriba y lo pegado conserva su orden', async () => {
    const b = await createBusiness({ name: 'House Lite' })
    await addShop(b.id, ['resistol'])
    await addShop(b.id, ['uno', ' dos ', '', 'tres'])
    expect(await texts(b.id)).toEqual(['uno', 'dos', 'tres', 'resistol'])
    expect(await db.doc.where({ businessId: b.id, kind: 'compra' }).count()).toBe(4)
    expect((await db.outbox.toArray()).filter((e) => e.tbl === 'doc')).toHaveLength(4)
  })

  it('palomear baja el renglón, se puede deshacer y no pisa el texto ni la obra', async () => {
    const b = await createBusiness({ name: 'House Lite' })
    const [a, c] = await addShop(b.id, ['pijas', 'lija'], { jobId: 'j1' })
    await changeShop([a], { text: 'pijas negras', supplier: 'Tornillera' })
    await tickShop([a], true)
    let all = await listShop(b.id)
    expect(pendingShop(all).map((l) => l.id)).toEqual([c])
    expect(doneShop(all)[0]).toMatchObject({ text: 'pijas negras', jobId: 'j1', supplier: 'Tornillera' })
    expect(unpaidShop(all).map((l) => l.id)).toEqual([a])
    await changeShop([a], { noExpense: true })
    expect(unpaidShop(await listShop(b.id))).toEqual([])
    await tickShop([a], false)
    all = await listShop(b.id)
    expect(pendingShop(all)).toHaveLength(2)
    expect(all.find((l) => l.id === a)).not.toHaveProperty('noExpense')
  })

  it('un texto vacío no borra lo escrito', async () => {
    const b = await createBusiness({ name: 'House Lite' })
    const [a] = await addShop(b.id, ['pijas'])
    await changeShop([a], { text: '  ' })
    expect(await texts(b.id)).toEqual(['pijas'])
  })

  it('quitar y deshacer: vuelve en su lugar, una sola vez; lo borrado no revive al cambiarlo', async () => {
    const b = await createBusiness({ name: 'House Lite' })
    const ids = await addShop(b.id, ['uno', 'dos', 'tres'])
    await removeShop([ids[1]])
    await changeShop([ids[1]], { text: 'otro' })
    expect(await texts(b.id)).toEqual(['uno', 'tres'])
    await restoreShop(b.id, [ids[1]])
    await restoreShop(b.id, [ids[1]])
    expect(await texts(b.id)).toEqual(['uno', 'dos', 'tres'])
  })

  it('agrupa por proveedor (aunque cambien acentos o mayúsculas) y por obra', async () => {
    const b = await createBusiness({ name: 'House Lite' })
    await addShop(b.id, ['a'], { supplier: 'Ferretería' })
    await addShop(b.id, ['b'], { supplier: 'ferreteria', jobId: 'j1' })
    await addShop(b.id, ['c'], { jobId: 'viejo' })
    const all = await listShop(b.id)
    expect(groupShop(all, 'supplier').map((g) => [g.title, g.lines.length])).toEqual([['ferreteria', 2], ['Sin proveedor', 1]])
    expect(groupShop(all, 'job', (id) => (id === 'j1' ? 'Clóset Ana' : '')).map((g) => g.title)).toEqual(['Clóset Ana', 'Obra que ya no está', 'Sin obra'])
  })
})

describe('cantidades que se leían mal', () => {
  it.each([
    ['2 y media hojas de blanco', 2.5, 'hojas', 'blanco'], ['una y media hojas de blanco', 1.5, 'hojas', 'blanco'], ['diez y seis bisagras', 16, 'piezas', 'bisagras'], ['veinte y cinco pijas', 25, 'piezas', 'pijas'],
    ['tres cuartos de litro de tinta', 0.75, 'litros', 'tinta'], ['3/4 de litro de tinta', 0.75, 'litros', 'tinta'], ['un cuarto de litro de tinta', 0.25, 'litros', 'tinta'], ['treinta y dos pijas', 32, 'piezas', 'pijas'],
    ['3 mts2 de lambrín', undefined, undefined, '3 mts2 de lambrín'], ['3 metros cuadrados de lambrín', undefined, undefined, '3 metros cuadrados de lambrín'], ['3 mts de lambrín', 3, 'metros', 'lambrín'], ['2 y media pulgadas pijas', undefined, undefined, '2 y media pulgadas pijas'],
  ])('%s', (t, qty, unit, name) => expect(readShop(t)).toEqual({ name, ...(qty && { qty, unit }) }))
  it.each([
    ['veinte bisagras diez correderas', ['veinte bisagras', 'diez correderas']], ['20 bisagras 10 correderas y resistol', ['20 bisagras', '10 correderas', 'resistol']],
    ['tres hojas de blanco dos de nogal', ['tres hojas de blanco', 'dos de nogal']], ['2 hojas de blanco 3 de nogal', ['2 hojas de blanco', '3 de nogal']],
    ['dos hojas de blanco quince de arauco', ['dos hojas de blanco quince de arauco']], ['diez pijas de dos pulgadas', ['diez pijas de dos pulgadas']], ['dos y media hojas de blanco', ['dos y media hojas de blanco']],
    ['un taladro dos baterías', ['un taladro dos baterías']], ['una caja de cien pijas', ['una caja de cien pijas']], ['diez y seis bisagras', ['diez y seis bisagras']], ['closet con dos puertas', ['closet con dos puertas']],
  ])('dictado: %s', (t, out) => expect(splitSpoken(t)).toEqual(out))
})

describe('mergeShop: lo que se escribió en otro teléfono', () => {
  const l = (text: string, other?: string): ShopLine => ({ id: 'a', order: 1, text, ...(other && { other }) })
  const mix = (b: ShopLine | undefined, m: ShopLine, t: ShopLine) => { const r = mergeShop(b, m, t).line; return [r.text, r.other] }
  it('el choque nuevo no lo encima el que venía en la fila', () => {
    expect(mix(l('blanca'), l('Resistol'), l('4 L', 'blanca'))).toEqual(['Resistol', '4 L'])
    expect(mix(undefined, l('Resistol'), l('4 L', 'blanca'))).toEqual(['Resistol', '4 L · blanca'])
  })
  it('uno sin contestar se junta con el nuevo, y no se repite al volver a juntar', () => {
    const b = l('4 L', 'blanca'), r = mergeShop(b, l('5 L', 'blanca'), l('6 L', 'blanca')).line
    expect([r.text, r.other]).toEqual(['5 L', '6 L · blanca'])
    expect(mix(b, r, l('6 L', 'blanca'))).toEqual(['5 L', '6 L · blanca'])
  })
  it('sin choque se conserva, y si uno ya lo contestó no regresa', () => {
    expect(mix(l('blanca'), { ...l('blanca'), done: 'x' }, l('4 L', 'blanca'))).toEqual(['4 L', 'blanca'])
    expect(mix(l('4 L', 'blanca'), l('4 L'), { ...l('4 L', 'blanca'), done: 'x' })).toEqual(['4 L', undefined])
    expect(mix(l('4 L', 'blanca'), l('blanca'), l('4 L', 'blanca'))).toEqual(['blanca', undefined])
  })
})
