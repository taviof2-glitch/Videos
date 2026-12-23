import { beforeEach, describe, expect, it, test } from 'vitest'
import { businessContext, saleContext } from './assistant'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { createSale } from './transactions'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

test('el resumen trae el balance del día y quién debe', async () => {
  const b = await createBusiness({ name: 'House Lite' })
  const today = '2026-11-26'
  const ana = await createContact(b.id, 'customer', { name: 'Ana Ruiz' })
  await createSale(b.id, { amountCents: 150_000, date: `${today}T18:00:00.000Z` })
  await createSale(b.id, { amountCents: 80_000, date: `${today}T18:00:00.000Z`, credit: true, contactId: ana.id })
  const text = await businessContext((await db.business.get(b.id))!, today)
  for (const part of ['Agenda de hoy', 'Corte de caja de hoy', 'Capacidad del taller', 'Impuestos estimados', 'Retacera', 'Cotizador en línea', 'Ganancia por hora', 'Muebles favoritos']) expect(text).toContain(part)
  expect(text).toContain('Negocio: House Lite. Hoy es 2026-11-26.')
  expect(text).toMatch(/Hoy: cobrado \$1,500\.00 \(2 ventas registradas/)
  expect(text).toMatch(/Ana Ruiz: \$800\.00/)
  expect(text).toContain('Obras en curso: ninguno.')
})

test('para dictar una venta solo van clientes y productos, nada de dinero del negocio', async () => {
  const b = await createBusiness({ name: 'House Lite' })
  const today = '2026-11-26'
  const ana = await createContact(b.id, 'customer', { name: 'Ana Ruiz' })
  await createContact(b.id, 'supplier', { name: 'Maderas SA' })
  await createSale(b.id, { amountCents: 123_400, date: `${today}T18:00:00.000Z`, credit: true, contactId: ana.id })
  const text = await saleContext(b, today, '¿cuánto ganamos este mes?')
  expect(text).toContain(`Ana Ruiz [${ana.id.slice(0, 8)}]`)
  expect(text).not.toMatch(/1,234|balance|cobrado|gasto|deben|Maderas/i)
})

describe('ventas preparadas por el asistente', () => {
  it('crea cliente y producto nuevos (sobre pedido), la venta fiada con anticipo y la obra', async () => {
    const { planSale, executeSale } = await import('./assistant')
    const { listJobs } = await import('./jobs')
    const b = (await db.business.get((await createBusiness({ name: 'House Lite' })).id))!
    const action = { type: 'venta' as const, cliente: 'Juan Pérez', cliente_id: '', telefono: '33 1111 2222', productos: [{ nombre: 'Closet sencillo', producto_id: '', cantidad: 1, precio: 4500, medidas: '90 × 210 × 50 cm, 2 tubos' }], pago: 'fiado' as const, metodo: 'efectivo' as const, anticipo: 2000, encargo: true }
    const plan = await planSale(b, action)
    expect(plan.newContact).toBe('Juan Pérez')
    expect(plan.lines[0].newProduct).toEqual({ name: 'Closet sencillo', description: '90 × 210 × 50 cm, 2 tubos' })
    expect(plan.totalCents).toBe(450000)
    const sale = await executeSale(b, action)
    expect(sale.status).toBe('credit')
    const product = (await db.product.toArray())[0]
    expect(product).toMatchObject({ name: 'Closet sencillo', madeToOrder: true, priceCents: 450000 })
    const [job] = await listJobs(b.id)
    expect(job.balanceCents).toBe(250000)
    // La segunda vez reconoce al cliente y al producto que ya existen.
    const again = await planSale(b, { ...action, pago: 'contado', anticipo: 0, encargo: false })
    expect(again.contact?.name).toBe('Juan Pérez')
    expect(again.lines[0].product?.id).toBe(product.id)
  })
  it('una venta fiada sin cliente no se puede preparar', async () => {
    const { planSale } = await import('./assistant')
    const b = (await db.business.get((await createBusiness({ name: 'Taller' })).id))!
    await expect(planSale(b, { type: 'venta', cliente: '', cliente_id: '', telefono: '', productos: [{ nombre: 'Repisa', producto_id: '', cantidad: 1, precio: 500, medidas: '' }], pago: 'fiado', metodo: 'efectivo', anticipo: 0, encargo: false })).rejects.toThrow(/cliente/)
  })
})

describe('a quién se le vende', () => {
  const venta = { type: 'venta' as const, cliente: 'Lupita', cliente_id: '', telefono: '', productos: [{ nombre: 'Repisa', producto_id: '', cantidad: 1, precio: 500, medidas: '' }], pago: 'fiado' as const, metodo: 'efectivo' as const, anticipo: 0, encargo: false }
  it('dos con el mismo nombre se preguntan y no se guarda; con el escogido o uno nuevo sí', async () => {
    const { planSale, executeSale } = await import('./assistant')
    const b = await createBusiness({ name: 'Taller' })
    await createContact(b.id, 'customer', { name: 'Lupita', phone: '3781112222' })
    const otra = await createContact(b.id, 'customer', { name: 'Lupita' })
    const plan = await planSale(b, venta)
    expect(plan.contact).toBeUndefined()
    expect(plan.escoger?.opciones).toHaveLength(3)
    await expect(executeSale(b, venta)).rejects.toThrow(/escoge/)
    expect(await db.product.count()).toBe(0)
    expect((await executeSale(b, { ...venta, cliente_id: otra.id })).contactId).toBe(otra.id)
    expect((await planSale(b, { ...venta, cliente_id: 'nuevo' })).newContact).toBe('Lupita')
  })
  it('como suena es el mismo y se ve lo que se dijo; otro apellido se pregunta', async () => {
    const { planSale, saleLines } = await import('./assistant')
    const b = await createBusiness({ name: 'Taller' })
    await createContact(b.id, 'customer', { name: 'Hernández' })
    expect(saleLines(await planSale(b, { ...venta, cliente: 'Ernandez' }), 'MXN')[0]).toBe('Cliente: Hernández (dijiste «Ernandez»)')
    expect((await planSale(b, { ...venta, cliente: 'Fernández' })).escoger?.opciones).toHaveLength(2)
  })
})

describe('notas de la obra en el resumen', () => {
  it('va lo más nuevo, no el principio', async () => {
    const { notaReciente } = await import('./assistant')
    const vieja = `1 dic 2026: quiere luz led ${'y más '.repeat(37)}`
    expect(notaReciente(`${vieja}\n5 dic 2026: Ya no quiere la luz led`)).toBe('… 5 dic 2026: Ya no quiere la luz led')
    expect(notaReciente('uno\ndos')).toBe('uno / dos')
    expect(notaReciente('ya '.repeat(140)).length).toBeLessThan(250)
  })
})

describe('contexto corto', () => {
  it('manda los mencionados y los recientes, no toda la lista', async () => {
    const { relevant } = await import('./assistant')
    const list = Array.from({ length: 50 }, (_, i) => ({ name: `Cliente ${i}`, updatedAt: `2026-11-${String((i % 28) + 1).padStart(2, '0')}` })).concat([{ name: 'Marta López', updatedAt: '2020-01-01' }])
    const r = relevant(list, 'vendí un closet a marta', 5)
    expect(r.shown[0].name).toBe('Marta López')
    expect(r.shown).toHaveLength(5)
    expect(r.more).toBe(46)
  })
})

describe('cotizar un mueble desde el asistente', () => {
  const dato = (campo: string, valor: number, unidad: string, dicho = '') => ({ campo, valor, unidad, dicho })
  const raw = (x: object) => ({ type: 'cotizar_mueble', accion: 'nuevo', muebles: [], cambios: [], falta: [], cliente: {}, ...x })
  const mueble = (clave: string, datos: unknown[] = []) => ({ clave, cantidad: 1, datos, color: '', material: '', detalles: [] })
  const negocio = async () => (await db.business.get((await createBusiness({ name: 'House Lite' })).id))!

  it('el precio sale del cálculo de la app aunque el modelo mande otro', async () => {
    const { prepararCotizacion } = await import('./assistant')
    const { calcQuote, quoterSettings } = await import('./quoter')
    const b = await negocio()
    const c = (await prepararCotizacion(b, raw({ precio: 1, total: 99, muebles: [{ ...mueble('buro', [dato('ancho', 50, 'sin_unidad')]), precio: 7 }], cliente: { nombre: 'Lupita' } }), 'cotiza un buró de 50 para Lupita'))!
    const i = c.inbox!.items[0]
    if (i.kind !== 'form') throw new Error('sin mueble')
    const { cfg, types, mats, over } = quoterSettings(b)
    expect(c.abrir).toBe(true)
    expect(i.form.base?.values.ancho).toBe(500)
    expect(c.precioCents).toBe(calcQuote(cfg, types, i.form, mats, over).priceCents)
    expect(c.precioCents).toBeGreaterThan(10_000)
    expect(c.inbox!.client?.nombre).toBe('Lupita')
  })
  it('solo preguntar, guardar o mandar deja una tarjeta', async () => {
    const { prepararCotizacion } = await import('./assistant')
    const b = await negocio()
    for (const [q, accion] of [['¿Cuánto cuesta un buró?', 'nuevo'], ['un buró', 'preguntar_precio'], ['cotiza un buró y mándaselo a Lupita', 'nuevo'], ['cotiza un buró y guárdala', 'nuevo']]) {
      const c = (await prepararCotizacion(b, raw({ accion, muebles: [mueble('buro')] }), q))!
      expect([q, c.abrir, !!c.inbox]).toEqual([q, false, true])
    }
    expect((await prepararCotizacion(b, raw({ muebles: [mueble('nave_espacial')] }), 'cotiza una nave'))!).toMatchObject({ abrir: false, precioCents: 0, lines: expect.arrayContaining([expect.stringContaining('Cotizador')]) })
  })
  it('«cuánto cuesta, cotízame» sí es cotizar', async () => {
    const { soloPregunta, pideGuardarOMandar } = await import('./assistant')
    expect(soloPregunta('¿Cuánto me sale un clóset de 2.40?')).toBe(true)
    expect(soloPregunta('Cotízame un clóset, ¿cuánto sale?')).toBe(false)
    expect(soloPregunta('cotiza un buró de 50')).toBe(false)
    expect(pideGuardarOMandar('mándale la cotización a Ana')).toBe(true)
    expect(pideGuardarOMandar('cotiza un guardarropa de 2 metros')).toBe(false)
  })
  it('«el mismo pero de 2.60» y luego «ahora de 2.80»: el segundo parte del primero', async () => {
    const { prepararCotizacion } = await import('./assistant')
    const b = await negocio()
    for (const [clave, a, z, re] of [['cot_closet', 2.6, 2.8, /260.*280/], ['buro', 0.6, 0.8, /60.*80/]] as const) {
      let form = undefined as import('./quoter').QuoterForm | undefined
      const di = async (x: object) => { const c = (await prepararCotizacion(b, raw(x), 'x', form))!; const i = c.inbox!.items[0]; if (i.kind === 'form') form = i.form; return c }
      await di({ muebles: [mueble(clave)] })
      await di({ accion: 'cambiar', cambios: [{ mueble: 0, campo: 'ancho', op: 'poner', valor: a, unidad: 'm' }] })
      const c = await di({ accion: 'cambiar', cambios: [{ mueble: 0, campo: 'ancho', op: 'poner', valor: z, unidad: 'm' }] })
      expect(c.inbox!.cambio!.join()).toMatch(re)
    }
  })
  it('con varios muebles, corregir uno no toca ni borra el de pantalla', async () => {
    const { prepararCotizacion, textoEnPantalla } = await import('./assistant')
    const { itemKey, lineOf, quoterSettings } = await import('./quoter')
    const b = await negocio(), { cfg, types, mats, over } = quoterSettings(b)
    const de = async (clave: string, ...d: unknown[]) => { const i = (await prepararCotizacion(b, raw({ muebles: [mueble(clave, d)] }), 'x'))!.inbox!.items[0]; if (i.kind !== 'form') throw new Error(clave); return i.form }
    const comoda = await de('comoda'), buro = await de('buro'), closet = await de('cot_closet')
    const lines = [buro, closet].map((f) => lineOf(cfg, types, { ...f, km: 0 }, mats, over)), hay = { lines, cliente: 'Ana' }
    const di = async (x: object) => (await prepararCotizacion(b, raw({ accion: 'cambiar', ...x }), 'x', comoda, hay))!
    const ancho = { mueble: 0, campo: 'ancho', op: 'poner', valor: 60, unidad: 'cm' }
    // a) nombrado con cambios, b) nombrado con sus datos, c) por número.
    for (const x of [{ muebles: [mueble('buro')], cambios: [ancho] }, { muebles: [mueble('buro', [dato('ancho', 60, 'cm')])] }, { cambios: [{ ...ancho, mueble: 1 }] }]) {
      const c = await di(x), i = c.inbox!.items[0]
      expect(c.abrir).toBe(true)
      expect(c.inbox).toMatchObject({ accion: 'cambiar', renglon: itemKey(buro), sobre: { key: itemKey(comoda), cliente: 'Ana' } })
      expect(i.kind === 'form' && i.form.base).toMatchObject({ key: 'buro', values: { ancho: 600 } })
    }
    const c = await di({ muebles: [mueble('closet')], cambios: [{ ...ancho, valor: 2.8, unidad: 'm' }] })
    expect(c.inbox).toMatchObject({ renglon: itemKey(closet) }); expect(c.texto).toMatch(/280/)
    // Uno que no está: no cambia nada y lo dice.
    const n = await di({ muebles: [mueble('zapatera')], cambios: [ancho] })
    expect(n.inbox).toBeUndefined(); expect(n.texto).toContain('no cambié nada')
    expect((await di({ cambios: [{ ...ancho, mueble: 7 }] })).inbox).toBeUndefined()
    // Sin nombrar otro, el de pantalla.
    expect((await di({ cambios: [ancho] })).inbox!.renglon).toBeUndefined()
    const t = textoEnPantalla(b, comoda, 'Ana', lines)
    expect(t).toMatch(/^0 \(en pantalla\)/); expect(t).toMatch(/\n1: /); expect(t).toMatch(/\n2: /)
  })
  it('«la misma pero para Beto» es otra cotización con lo mismo; con «Mi precio» se dicen los dos', async () => {
    const { prepararCotizacion } = await import('./assistant')
    const { lineOf, quoterSettings } = await import('./quoter')
    const { learnKey } = await import('./priceLearning')
    const b = await negocio(), { cfg, types, mats, over } = quoterSettings(b)
    const i = (await prepararCotizacion(b, raw({ muebles: [mueble('comoda')] }), 'x'))!.inbox!.items[0]
    if (i.kind !== 'form') throw new Error('sin mueble')
    const l = lineOf(cfg, types, { ...i.form, km: 0 }, mats, over), total = lineOf(cfg, types, i.form, mats, over).priceCents + l.priceCents
    const c = (await prepararCotizacion(b, raw({ accion: 'cambiar', cliente: { nombre: 'Beto' } }), 'la misma pero para Beto', i.form, { cliente: 'Ana', quoteId: 'q1', lines: [l] }))!
    expect(c).toMatchObject({ abrir: true, precioCents: total, inbox: { accion: 'nueva', items: [{ kind: 'form', form: i.form }], lines: [l], client: { nombre: 'Beto' } } })
    expect((await prepararCotizacion(b, raw({ accion: 'cambiar', cliente: { nombre: 'Beto' } }), 'x'))!.texto).toContain('No hay ningún mueble')
    const m = (await prepararCotizacion(b, raw({ accion: 'cambiar', cambios: [{ mueble: 0, campo: 'ancho', op: 'poner', valor: 1, unidad: 'm' }] }), 'x', i.form, { mine: { key: learnKey(i.form), cents: 1_400_000 } }))!
    expect(m.texto).toMatch(/Lo sugerido es .*tienes puesto tu precio de \$14,000/)
  })
  it('el precio que dice es el que sale en el Cotizador: con IVA si lo lleva, sin cobrar otra vez el flete, y con el total al agregar', async () => {
    const { prepararCotizacion } = await import('./assistant')
    const { itemKey, lineOf, quoterSettings } = await import('./quoter')
    const { formatMoney } = await import('./money')
    const { calcular, draftDeForm, entrar, leerBorrador, todoDe } = await import('../ui/quoterDraft')
    const b = await negocio(), k = quoterSettings(b), { cfg, types, mats, over } = k, money = (c: number) => formatMoney(c, 'MXN')
    const vale = (f: import('./quoter').QuoterForm) => lineOf(cfg, types, f, mats, over).priceCents
    const uno = (await prepararCotizacion(b, raw({ muebles: [mueble('buro')] }), 'cotiza un buró', undefined, { iva: 16 }))!, i = uno.inbox!.items[0]
    if (i.kind !== 'form') throw new Error('x')
    expect(uno.texto).toContain(`Sale en ${money(uno.precioCents)} más IVA: ${money(Math.round(uno.precioCents * 1.16))}.`)
    // Para otra persona empieza sin IVA.
    expect((await prepararCotizacion(b, raw({ muebles: [mueble('buro')], cliente: { nombre: 'Beto' } }), 'x', i.form, { iva: 16, cliente: 'Ana' }))!.texto).not.toContain('IVA')
    // Un buró que ya trae el flete de 40 km, y se le agrega una credenza.
    const buro = { ...i.form, km: 40 }, draft = { ...draftDeForm(buro), elegido: true }, e = leerBorrador(draft, k), c0 = calcular(e, k), todo = todoDe(e, c0, k)
    const hay = { sumaCents: todo.reduce((s, l) => s + l.priceCents, 0), cliente: '' }
    const c = (await prepararCotizacion(b, raw({ accion: 'agregar', muebles: [mueble('credenza')] }), 'agrégale una credenza', buro, hay))!
    const { draft: queda } = entrar({ ...c.inbox!, v: 1, id: 'x', at: '' } as Parameters<typeof entrar>[0], { draft, form: buro, todo, vacio: false, solo: false }, b, [])
    const total = calcular(leerBorrador(queda, k), k).total
    expect(hay.sumaCents).toBe(vale(buro)); expect(itemKey(buro)).toBeTruthy()
    expect(hay.sumaCents + c.precioCents).toBe(total)
    expect(c.texto).toMatch(/^Agregué /); expect(c.texto).toContain(`: ${money(c.precioCents)}. Total: ${money(total)}.`)
    expect(c.sinAbrir).toContain('Sale en')
  })
  it('el flete de la obra no se pierde ni se cobra dos veces, y «Mi precio» de otro cliente se dice', async () => {
    const { prepararCotizacion } = await import('./assistant')
    const { DEFAULT_FORM, displayName, lineOf, quoterSettings } = await import('./quoter')
    const { learnKey } = await import('./priceLearning')
    const b = await negocio(), { cfg, types, mats, over } = quoterSettings(b)
    const de = async (clave: string) => { const i = (await prepararCotizacion(b, raw({ muebles: [mueble(clave)] }), 'x'))!.inbox!.items[0]; if (i.kind !== 'form') throw new Error(clave); return i.form }
    const comoda = { ...(await de('comoda')), km: 40 }, buro = { ...(await de('buro')), km: 0 }, zapatera = await de('zapatera')
    const hay = { cliente: 'Ana', lines: [lineOf(cfg, types, comoda, mats, over)] }
    const di = async (x: object, form = buro, h: object = hay) => (await prepararCotizacion(b, raw({ accion: 'cambiar', ...x }), 'x', form, h))!
    const forma = (c: Awaited<ReturnType<typeof di>>) => { const i = c.inbox!.items[0]; if (i.kind !== 'form') throw new Error('x'); return i.form }
    const vale = (f: typeof buro) => lineOf(cfg, types, f, mats, over).priceCents
    // Otro cliente: el buró iba en 0 porque el flete lo traía la cómoda.
    const beto = await di({ cambios: [{ mueble: 0, campo: 'ancho', op: 'poner', valor: 60, unidad: 'cm' }], cliente: { nombre: 'Beto' } })
    expect(forma(beto).km).toBe(40); expect(beto.precioCents).toBe(vale(forma(beto))); expect(beto.precioCents).toBeGreaterThan(vale({ ...forma(beto), km: 0 }))
    // El mismo cliente: sigue en 0.
    expect(forma(await di({ cambios: [{ mueble: 0, campo: 'ancho', op: 'poner', valor: 60, unidad: 'cm' }] })).km).toBe(0)
    // Cambiarlo por otro mueble: se queda con el flete del que sale.
    for (const [form, h, km] of [[buro, hay, 0], [comoda, { cliente: 'Ana' }, 40]] as const) {
      const c = await di({ muebles: [mueble('zapatera')] }, form, h)
      expect(forma(c).km).toBe(km); expect(c.precioCents).toBe(vale({ ...zapatera, km })); expect(c.inbox!.entendi).toBeTruthy()
    }
    expect(zapatera.km).toBe(DEFAULT_FORM.km)
    // La copia para otro dice que a Ana se le puso otro precio.
    const copia = await di({ cliente: { nombre: 'Beto' } }, comoda, { cliente: 'Ana', mine: { key: learnKey(comoda), cents: 900_000 } })
    expect(copia.texto).toMatch(/A Ana le pusiste tu precio de \$9,000/); expect(copia.inbox!.avisos!.some((a) => a.texto.includes('$9,000'))).toBe(true)
    // El que no está se nombra como en pantalla.
    const n = await di({ muebles: [mueble('cocina_inf')], cambios: [{ mueble: 0, campo: 'ancho', op: 'poner', valor: 60, unidad: 'cm' }] })
    expect(n.texto).toContain(`«${types.cocina_inf.n}»`); expect(displayName(types, comoda, cfg)).toBeTruthy()
  })
  it('sin la señal nueva, las herramientas son las de siempre', async () => {
    const { TOOLS, toolsFor } = await import('../../api/_tools')
    expect(toolsFor(false)).toBe(TOOLS)
    expect(TOOLS.some((t) => t.name === 'cotizar_mueble')).toBe(false)
    const con = toolsFor(true)
    expect(con).toHaveLength(TOOLS.length + 1)
    expect(con.find((t) => t.name === 'cotizar_mueble')?.strict).toBeUndefined()
  })
  it('el resumen con las claves cabe en lo que acepta el servidor', async () => {
    const { clavesParaCotizar } = await import('./assistant')
    expect(clavesParaCotizar(await negocio()).length).toBeLessThan(17_000)
  })
  it('la cita con avisos solo va a la app que ya la conoce, y sigue sin estricto', async () => {
    const { TOOLS, toolsFor, fillDefaults } = await import('../../api/_tools')
    const cita = (l: typeof TOOLS) => l.find((t) => t.name === 'proponer_cita')!
    expect(JSON.stringify(cita(toolsFor(true)))).not.toContain('recordatorio')
    const nueva = cita(toolsFor(true, true))
    expect(JSON.stringify(nueva)).toMatch(/recordatorio.*avisos_minutos/)
    expect(nueva.strict).toBeUndefined()
    expect(nueva.input_schema.required).not.toContain('avisos_minutos')
    expect(toolsFor(true, true).filter((t) => t.strict)).toHaveLength(TOOLS.filter((t) => t.strict).length)
    const obra = (l: typeof TOOLS) => l.find((t) => t.name === 'proponer_obra')!
    expect(obra(toolsFor(true)).input_schema.properties).not.toHaveProperty('metodo')
    expect(obra(toolsFor(true, true)).input_schema.properties).toHaveProperty('metodo')
    expect(obra(toolsFor(true, true)).input_schema.required).not.toContain('metodo')
    expect(fillDefaults('proponer_obra', {})).not.toHaveProperty('metodo')
    // Si no dijeron cuándo avisar, no se rellena con «ninguno».
    expect(fillDefaults('proponer_cita', { tipo: 'recordatorio' })).not.toHaveProperty('avisos_minutos')
  })
  it('los renglones de la venta para leerla', async () => {
    const { saleLines } = await import('./assistant')
    expect(saleLines({ newContact: 'Ana', lines: [{ newProduct: { name: 'Buró', description: '' }, quantity: 2, priceCents: 150_000 }], totalCents: 300_000, credit: true, advanceCents: 100_000, method: 'cash', asJob: true }, 'MXN'))
      .toEqual(['Cliente nuevo: Ana', '2 × Buró, producto nuevo: $3,000.00', 'Total: $3,000.00', 'Fiado, con anticipo de $1,000.00 (efectivo), se sigue en Obras'])
  })
})

describe('el resumen para quien no es el dueño', () => {
  it('no lleva proveedores, gastos, costos del material ni ganancias', async () => {
    const { createExpense } = await import('./transactions')
    const b = await createBusiness({ name: 'Taller' })
    const prov = await createContact(b.id, 'supplier', { name: 'Maderas Secretas' })
    await createExpense(b.id, { amountCents: 98765, concept: 'Hojas', credit: true, contactId: prov.id, categoryId: undefined } as never)
    const emp = { name: 'Beto', role: 'employee', permissions: ['balance'] } as never
    const todo = await businessContext(b, '2026-12-23'), suyo = await businessContext(b, '2026-12-23', '', emp)
    expect(todo).toContain('Maderas Secretas')
    for (const x of ['Maderas Secretas', 'debe a proveedores', 'Impuestos estimados', 'Ganancia por obra', 'próximas 4 semanas', 'Pagos del taller', 'gastos pagados']) { expect(todo).toContain(x); expect(suyo).not.toContain(x) }
  })
})

describe('lo que nunca sale en el resumen', () => {
  const NOTA = 'Alarma PIN 4521. CLABE 012180012345678901. https://houselite.app/s/AbCdEf123456'
  const nada = (t: string) => { for (const x of ['4521', '012180012345678901', 'AbCdEf123456']) expect(t).not.toContain(x) }
  it('PIN, CLABE ni enlaces privados de obras, citas y pedidos', async () => {
    const { createAppointment } = await import('./agenda'), { createSale } = await import('./transactions'), { startJob, updateJob } = await import('./jobs')
    const b = await createBusiness({ name: 'Taller' })
    const ana = await createContact(b.id, 'customer', { name: 'Ana' })
    const s = await createSale(b.id, { amountCents: 50_000, credit: true, contactId: ana.id, concept: 'Clóset' } as never)
    await startJob(s.id)
    await updateJob(s.id, { note: NOTA })
    const hoy = '2026-12-23'
    await createAppointment(b.id, { kind: 'medir', date: hoy, time: '10:00', contactId: ana.id, title: `Medir. ${NOTA}`, address: 'Hidalgo 12, clave 4521', note: '' })
    await db.order.add({ id: 'p1', businessId: b.id, number: 1, status: 'pending', source: 'web', customerName: 'Beto', notes: NOTA, totalCents: 0, createdAt: hoy, updatedAt: hoy } as never)
    const t = await businessContext(b, hoy)
    expect(t).toMatch(/Nota: Alarma PIN \[oculto\]/)
    expect(t).toContain('Hidalgo 12')
    expect(t).toContain('Beto')
    nada(t)
  })
  it('ningún recorte parte un emoji', async () => {
    const { notaReciente } = await import('./assistant')
    const { corta, cola } = await import('./privado')
    for (const f of [(s: string) => corta(s, 5), (s: string) => cola(s, 5), notaReciente]) for (const s of ['🪚'.repeat(300), `x${'🪚'.repeat(300)}`]) expect(f(s)).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/)
  })
  it('sin permiso de inventario no va lo que falta de material', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const emp = { name: 'Beto', role: 'employee', permissions: ['balance'] } as never
    const todo = await businessContext(b, '2026-12-23'), suyo = await businessContext(b, '2026-12-23', '', emp)
    for (const x of ['Material que falta comprar', 'Material con el color sin elegir', 'Obras listas para cortar']) { expect(todo).toContain(x); expect(suyo).not.toContain(x) }
  })
})

test('una CLABE escrita en un nombre no sale en el resumen', async () => {
  const b = await createBusiness({ name: 'House Lite' }), clabe = '012180012345678901', { createProduct } = await import('./products')
  const ana = await createContact(b.id, 'customer', { name: `Ana CLABE ${clabe}` }), t = await createContact(b.id, 'supplier', { name: 'Tabylam 012 180 0123 4567 8901' })
  await createProduct(b.id, { name: `Mesa ${clabe}`, priceCents: 1000 })
  await createSale(b.id, { amountCents: 80_000, credit: true, contactId: ana.id })
  const { createExpense } = await import('./transactions')
  await createExpense(b.id, { amountCents: 5_000, concept: 'Hojas', credit: true, contactId: t.id } as never)
  const todo = `${await businessContext(b, '2026-12-23', 'Ana Tabylam')}\n${await saleContext(b, '2026-12-23', 'Ana')}`
  expect(todo).toContain('Tabylam [oculto]')
  expect(todo).toContain('Ana CLABE [oculto]')
  expect(todo).not.toMatch(/2345 ?678|4567 8901/)
})
