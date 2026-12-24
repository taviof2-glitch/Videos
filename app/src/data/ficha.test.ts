import { beforeEach, describe, expect, it, vi } from 'vitest'
import { calcBase } from './bases'
import { cutList } from './cutlist'
import frases from './ficha.frases.json'
import { aMm, aplicarCambios, cambiosDe, clavesCortas, fichaDeForm, formDeBase, leerFicha, renglonesAEntrada, repartir, resolverFicha, valoresDe, type Ficha, type FichaDato, type Unidad } from './ficha'
import { calcQuote, DEFAULT_CONFIG, quoterSettings, type QuoterForm } from './quoter'
import { leerPedidoEnLinea } from './leadTypes'
import { linePrice } from './house'
import { photoCatalog, tablasFromGuess } from './photoCatalog'
import { itemLine, newItem, newRoom } from './room'
import { mueblesQueCotizar } from './search'
import { initialBase, defaultValues, templateOf } from './bases'
import { DEFAULT_DESIGN } from './design'
import { DEFAULT_KITCHEN } from './kitchen'
import { fotoAEntrada, listaParaFotos, type FurnitureGuess } from '../sync/assistant'
import type { Business, Product } from './types'

// Claude simulado: cada prueba dice qué contesta y aquí se ve qué se le mandó.
const ia = vi.hoisted(() => ({ respuestas: [] as unknown[], pedidos: [] as { system: string; messages: { content: { type: string; text?: string }[] }[]; output_config: { format: { schema: { required: string[] } } } }[] }))
vi.mock('@anthropic-ai/sdk', () => {
  class Falla extends Error {}
  return { default: class { static AuthenticationError = Falla; static RateLimitError = Falla; static APIError = Falla; beta = { messages: { create: async (x: never) => { ia.pedidos.push(x); return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(ia.respuestas.shift()) }] } } } } } }
})

const b = { id: 'b1', name: 'Taller', currency: 'MXN', timezone: 'America/Mexico_City', country: 'MX' } as unknown as Business
const d = (campo: string, valor: number, unidad: Unidad = 'sin_unidad'): FichaDato => ({ campo, valor, unidad, dicho: '', origen: 'dicho' })
const ficha = (clave: string, datos: FichaDato[] = [], x: Partial<Ficha> = {}, cantidad = 1): Ficha => ({ accion: 'nuevo', muebles: [{ clave, cantidad, datos, color: '', material: '', detalles: [] }], cambios: [], falta: [], cliente: {}, ...x })
const forma = (f: Ficha, i = 0): QuoterForm => { const it = resolverFicha(f, b, []).items[i]; if (it?.kind !== 'form') throw new Error('sin mueble'); return it.form }
const precio = (f: QuoterForm) => { const s = quoterSettings(b); return calcQuote(s.cfg, s.types, f, s.mats, s.over).priceCents }
const CM = new Set(['cot_closet', 'cot_cocina_inf', 'cot_cocina_sup', 'cot_bano', 'cot_closet_sencillo'])

describe('leer la ficha del asistente', () => {
  it('nunca truena, venga lo que venga', () => {
    for (const x of [undefined, null, 3, 'hola', '{"muebles":', [], { muebles: 'no' }, { muebles: [null, 5, {}, { clave: 'buro', datos: [{ campo: 'ancho', valor: 'cinco' }, { valor: 3 }] }] }, { cambios: [{}, { campo: 'x' }] }, { cliente: [] }]) {
      const r = leerFicha(x)
      expect(Array.isArray(r.ficha.muebles) && Array.isArray(r.ficha.cambios)).toBe(true)
      expect(() => resolverFicha(r.ficha, b, [])).not.toThrow()
    }
  })
  it('acepta listas en texto, comas decimales y fechas buenas; tira las que no existen y lo que el modelo supuso', () => {
    const { ficha: f } = leerFicha({ muebles: JSON.stringify([{ clave: 'buro', cantidad: '2', datos: [{ campo: 'ancho', valor: '4,5', unidad: 'metros' }, { campo: 'alto', valor: 50, origen: 'normal' }] }]), cliente: { nombre: 'Ana', fecha: '2026-02-31', km: 12 } })
    expect(f.muebles[0]).toMatchObject({ cantidad: 2, datos: [{ campo: 'ancho', valor: 4.5, unidad: 'm' }] })
    expect(f.cliente).toEqual({ nombre: 'Ana', km: 12 })
    expect(leerFicha({ cliente: { fecha: '2026-02-28' } }).ficha.cliente.fecha).toBe('2026-02-28')
  })
})

describe('unidades', () => {
  it('sin unidad: menos de 10 son metros, hasta 399 centímetros, y de 400 en adelante milímetros', () => {
    expect([2.4, 45, 180, 399, 400, 1400].map((x) => aMm(x, 'sin_unidad').mm)).toEqual([2400, 450, 1800, 3990, 400, 1400])
    expect(aMm(32, 'pulgada').mm).toBe(813)
    expect(aMm(47.25, 'cm').mm).toBe(473)
  })
  it('si así no puede ser y con otra unidad sí, usa esa y lo dice', () => {
    expect(aMm(2.4, 'mm', [600, 3000])).toEqual({ mm: 2400, duda: 'Tomé 2.4 como 2.40 m.' })
    expect(aMm(45, 'm', [300, 800])).toMatchObject({ mm: 450 })
    expect(aMm(2.6, 'm', [500, 2400]).mm).toBe(2600) // un poco fuera de lo normal se respeta
  })
  it('«ancho 2.4» queda en 2400 mm, con aviso', () => {
    for (const u of ['sin_unidad', 'mm', 'cm'] as Unidad[]) {
      const r = resolverFicha(ficha('ropero', [d('ancho', 2.4, u)]), b, [])
      expect(r.items[0]).toMatchObject({ kind: 'form', form: { base: { values: { ancho: 2400 } } } })
      expect(r.avisos.some((a) => /2\.40 m/.test(a.texto))).toBe(true)
    }
  })
  it('una medida imposible no se usa: se pregunta con botones que la arreglan', () => {
    const r = resolverFicha(ficha('buro', [d('ancho', 4.5)]), b, [])
    expect(r.items[0]).toMatchObject({ form: { base: { values: { ancho: 450 } } } })
    expect(r.preguntas[0].texto).toBe('¿Ancho de 45 cm o de 4.50 m?')
    const it = r.items[0]
    if (it.kind !== 'form') throw new Error()
    expect(aplicarCambios(it.form, r.preguntas[0].botones[1].cambios, b).form.base?.values.ancho).toBe(4500)
  })
  it('un campo que ese mueble no tiene, avisa y no estorba', () => {
    const r = resolverFicha(ficha('buro', [d('ancho', 50), d('tubos', 2)]), b, [])
    expect(r.avisos).toContainEqual({ mueble: 0, campo: 'tubos', nivel: 'revisar', texto: 'Buró / mesa de noche no lleva «tubos»: no lo puse.' })
    expect(r.precioCents).toBeGreaterThan(0)
  })
})

describe('cajones y puertas en total', () => {
  it('«clóset 2.40 x 2.60 con 6 cajones» lleva 6 en total, y 3 corredizas son 3', () => {
    const f = forma(ficha('cot_closet', [d('largo', 2.4), d('alto', 2.6), d('cajones', 6), d('puertas', 3), d('corredizas', 1)]))
    const p = cutList(f.med!)
    expect(p.find((x) => x.name === 'Frente de cajón')?.qty).toBe(6)
    expect(p.find((x) => x.name === 'Puerta corrediza')?.qty).toBe(3)
  })
  it('por medidas, los cajones del clóset salen justos o se avisa cuántos quedan', () => {
    for (let n = 0; n <= 12; n++) {
      const r = resolverFicha(ficha('cot_closet', [d('largo', 2.4), d('cajones', n)]), b, [])
      const it = r.items[0]
      if (it.kind !== 'form') throw new Error()
      const hay = cutList(it.form.med!).find((x) => x.name === 'Frente de cajón')?.qty ?? 0
      if (hay !== n) expect(r.avisos.some((a) => a.texto.includes(`quedan ${hay}`)), `${n}`).toBe(true)
      expect(hay, `${n}`).toBeGreaterThanOrEqual(n)
    }
  })
  it('cocina de 3 m con 6 puertas lleva 6, y con cajones las reparte en las demás', () => {
    for (const [largo, puertas, cajones] of [[3, 6, 0], [3, 4, 3], [2.4, 4, 0], [4, 6, 6], [1.8, 2, 3]]) {
      const v = valoresDe(forma(ficha('cot_cocina_inf', [d('largo', largo), d('puertas', puertas), d('cajones', cajones)])), b)!.valores
      expect([v.puertas, v.cajones], `${largo} ${puertas} ${cajones}`).toEqual([puertas, cajones])
    }
  })
  it('los de Bases que van por torre, columna, lado o buró también', () => {
    const casos: [string, 'cajones' | 'puertas', number][] = [['closet', 'cajones', 4], ['comoda', 'cajones', 6], ['comoda', 'cajones', 3], ['comoda', 'cajones', 5], ['tocador', 'cajones', 4], ['cajonera_alta', 'cajones', 5], ['cabecera_buros', 'cajones', 4], ['recepcion', 'cajones', 3], ['vanity_doble', 'puertas', 4], ['locker', 'puertas', 12], ['buro', 'cajones', 3]]
    for (const [k, que, n] of casos) {
      const f = forma(ficha(k, [d(que, n, 'pieza')]))
      expect(valoresDe(f, b)!.valores[que], k).toBe(n)
      if (f.base) expect(calcBase(f.base, DEFAULT_CONFIG).built[que], k).toBe(n)
    }
  })
  it('repartir avisa cuando no salen parejos', () => {
    expect(repartir('cabecera_buros', {}, { cajones: 3 })).toMatchObject({ values: { cajones: 2 }, aviso: expect.stringContaining('quedan 4') })
    expect(repartir('comoda', { columnas: 2 }, { cajones: 5 }).values).toMatchObject({ columnas: 2, porColumna: 3 })
    expect(repartir('buro', {}, { cajones: 2 })).toEqual({ values: { cajones: 2 } })
  })
})

describe('las 76 frases, con la respuesta del asistente simulada', () => {
  it('son 76', () => expect(frases).toHaveLength(76))
  for (const x of frases) it(`${x.id}: ${x.frase.slice(0, 70).replace(/\n/g, ' ')}`, () => {
    const { ficha: f } = leerFicha(x.ficha)
    const r = resolverFicha(f, b, [])
    let forms = r.items.flatMap((i) => (i.kind === 'form' ? [i.form] : []))
    if (x.antes) {
      const antes = forma(leerFicha({ accion: 'nuevo', muebles: [x.antes] }).ficha)
      forms = f.accion === 'cambiar' ? [aplicarCambios(antes, cambiosDe(f), b).form] : [antes, ...forms]
    }
    expect(forms).toHaveLength(x.esperado.muebles.length)
    x.esperado.muebles.forEach((e, i) => {
      const v = valoresDe(forms[i], b)!
      expect(v.clave).toBe(e.clave)
      // Repisas y puertas sueltas traen su propia cantidad.
      const { cantidad: suya, ...resto } = e.valores as Record<string, number>
      expect(v.valores.cantidad).toBe(suya ?? e.cantidad)
      for (const [k, n] of Object.entries(resto)) expect(v.valores[k], `${e.clave}.${k}`).toBeCloseTo((e.medidas as string[]).includes(k) && CM.has(e.clave) ? n / 10 : n, 5)
      expect(precio(forms[i])).toBeGreaterThan(0)
    })
    if (x.esperado.pregunta && forms.length) expect(r.preguntas.length).toBeGreaterThan(0)
    expect(r.preguntas.length).toBeLessThanOrEqual(2)
  })
})

describe('el precio sale del motor', () => {
  it('aunque el modelo mande otro', () => {
    const { ficha: f } = leerFicha({ accion: 'nuevo', precio: 1, muebles: [{ clave: 'buro', precio: 99, precioCents: 5, datos: [{ campo: 'precio', valor: 10, unidad: 'pieza' }, { campo: 'ancho', valor: 50, unidad: 'cm' }] }] })
    const r = resolverFicha(f, b, [])
    expect(r.precioCents).toBe(precio(forma(ficha('buro', [d('ancho', 50)]))))
  })
  it('varios muebles: el flete va una sola vez y el total es la suma', () => {
    const r = resolverFicha({ ...ficha('buro'), muebles: [...ficha('buro').muebles, ...ficha('comoda').muebles], cliente: { km: 20 } }, b, [])
    const fs = r.items.flatMap((i) => (i.kind === 'form' ? [i.form] : []))
    expect(fs.map((f) => f.km)).toEqual([20, 0])
    expect(r.precioCents).toBe(fs.reduce((a, f) => a + precio(f), 0))
  })
  it('un producto del inventario va con su precio', () => {
    const p = { id: 'a1b2c3d4-0000', name: 'Bisagra', priceCents: 4500 } as Product
    expect(resolverFicha(ficha('prod_a1b2c3d4', [], {}, 3), b, [p])).toMatchObject({ precioCents: 13500, items: [{ kind: 'product', productId: p.id, q: 3 }] })
  })
  it('entre dos cálculos queda el que más se ha usado; si no hay, el de despiece exacto', () => {
    const f = ficha('cot_librero', [d('alto', 180), d('repisas', 5)])
    const clave = (u?: Record<string, number>) => { const i = resolverFicha(f, b, [], u).items[0]; return i.kind === 'form' && valoresDe(i.form, b)!.clave }
    expect(clave()).toBe('librero')
    expect(clave({ librero: 3, 'base:librero': 1 })).toBe('cot_librero')
    expect(clave({ librero: 1, 'base:librero': 3 })).toBe('librero')
  })
  it('un mueble que no existe no se inventa', () => {
    expect(resolverFicha(ficha('nave_espacial'), b, [])).toMatchObject({ items: [], precioCents: 0, avisos: [{ nivel: 'error' }] })
  })
  it('color sin precio propio va a la descripción; con material del negocio, cambia el tablero', () => {
    const f = ficha('cot_closet'); f.muebles[0].color = 'nogal'
    expect(resolverFicha(f, b, []).desc).toBe('Color: nogal')
    const m = ficha('cot_closet'); m.muebles[0].material = 'MDF'
    expect(forma(m).mat).toBe('MDF para pintar')
  })
  it('pedido en madera: con veta y de 18, como al escogerla en el Cotizador', () => {
    const m = ficha('librero'); m.muebles[0].material = 'madera'
    expect(forma(m).base!.opts).toMatchObject({ tablero: 'madera', veta: true, esp: 18 })
  })
})

describe('el mismo pero…', () => {
  const ancho = (valor: number) => [{ mueble: 0, campo: 'ancho', op: 'poner' as const, valor, unidad: 'sin_unidad' as const }]
  it('el segundo cambio parte del primero, por medidas y de Bases', () => {
    const c0 = forma(ficha('cot_closet', [d('largo', 2.4), d('cajones', 6)]))
    const c1 = aplicarCambios(c0, ancho(2.6), b)
    expect(c1.antesDespues).toEqual(['Ancho: 240 → 260 cm'])
    const c2 = aplicarCambios(c1.form, ancho(2.8), b)
    expect(c2.antesDespues).toEqual(['Ancho: 260 → 280 cm'])
    expect(valoresDe(c2.form, b)!.valores).toMatchObject({ largo: 280, cajones: 6 })
    const b1 = aplicarCambios(forma(ficha('buro')), ancho(50), b), b2 = aplicarCambios(b1.form, ancho(60), b)
    expect(b2.antesDespues).toEqual(['Ancho: 50 → 60 cm'])
    expect(b2.form.xmat).toBeGreaterThan(b1.form.xmat)
  })
  it('sirve para cualquier trabajo y su precio es el del motor', () => {
    const casos: [string, string, number][] = [['cot_escritorio', 'cajones', 3], ['cot_closet_sencillo', 'ancho', 120], ['recepcion', 'ancho', 300], ['tabla_picar', 'largo', 50], ['cot_mesa_picnic', 'personas', 8], ['cot_base_nido', 'cajones', 4], ['cot_tapizado', 'tipo', 2], ['cot_tarima', 'ancho', 150], ['cot_puerta', 'ancho', 120], ['cocina', 'paredA', 3.5], ['srv_espejo', 'ancho', 80], ['tablas_melamina', 'cantidad', 2]]
    for (const [clave, campo, valor] of casos) {
      const f0 = { ...forma(ficha(clave === 'cot_escritorio' ? 'cot_escritorio' : clave)) }
      const r = aplicarCambios(f0, [{ mueble: 0, campo, op: 'poner', valor, unidad: campo === 'cajones' || campo === 'cantidad' ? 'pieza' : 'sin_unidad' }], b)
      expect(r.antesDespues.length, clave).toBe(1)
      expect(precio(r.form), clave).toBeGreaterThan(0)
      expect(r.form, clave).not.toEqual(f0)
    }
  })
  it('conserva los iguales, el material extra y la distancia', () => {
    const f = forma({ ...ficha('buro', [], { cliente: { km: 30 } }, 4) })
    const r = aplicarCambios({ ...f, xmat: f.xmat + 500 }, ancho(50), b).form
    expect(r.base?.opts.iguales).toBe(4)
    expect(r.km).toBe(30)
    expect(r.xmat - calcBase(r.base!, DEFAULT_CONFIG).material).toBeCloseTo(500, 5)
  })
})

describe('lo que lee el asistente', () => {
  it('el catálogo corto trae las claves que resuelve, y cabe', () => {
    const t = clavesCortas(b)
    expect(t.length).toBeLessThan(16_000)
    for (const l of t.split('\n')) expect(resolverFicha(ficha(l.split('=')[0]), b, []).items, l).toHaveLength(1)
    expect(t).toMatch(/^buro=Buró \/ mesa de noche: ancho,alto,fondo,cajones,patas,altoSinPatas$/m)
  })
  it('dice lo que hay en pantalla con sus unidades', () => {
    expect(fichaDeForm(forma(ficha('cot_closet', [d('largo', 2.6), d('cajones', 6)])), b)).toMatch(/^cot_closet \(Closet\): cantidad=1, largo=260cm, alto=240cm, .*cajones=6/)
  })
})

describe('correcciones de la revisión', () => {
  const pon = (f: QuoterForm, campo: string, valor: number, op: 'poner' | 'sumar' = 'poner', unidad: Unidad = 'pieza') => aplicarCambios(f, [{ mueble: 0, campo, op, valor, unidad }], b)
  const v = (f: QuoterForm) => valoresDe(f, b)!.valores
  it('un producto con el mismo nombre no tapa al mueble a la medida: se avisa', () => {
    const p = { id: 'p1', name: 'Buró', priceCents: 90000 } as unknown as Product
    const r = resolverFicha(ficha('Buró', [d('ancho', 50, 'cm')]), b, [p])
    expect(r.items[0]).toMatchObject({ kind: 'form', form: { base: { key: 'buro', values: { ancho: 500 } } } })
    expect(r.avisos.some((a) => /inventario también tienes/.test(a.texto) && /900/.test(a.texto))).toBe(true)
  })
  it('más de 99 piezas se cotizan 99 y se dice', () => {
    const r = resolverFicha(leerFicha({ muebles: [{ clave: 'buro', cantidad: 150, datos: [] }] }).ficha, b, [])
    expect(r.avisos.map((a) => a.texto).join()).toContain('Pediste 150, el máximo es 99.')
  })
  it('sumar un cajón a una cocina no le quita puertas', () => {
    const f = forma(ficha('cot_cocina_inf', [d('largo', 4, 'm'), d('puertas', 6, 'pieza'), d('cajones', 4, 'pieza')]))
    const antes = v(f), r = pon(f, 'cajones', 1, 'sumar')
    expect(antes).toMatchObject({ puertas: 6, cajones: 4 })
    expect(v(r.form)).toMatchObject({ puertas: 6 }); expect(v(r.form).cajones).toBeGreaterThanOrEqual(5)
  })
  it('cambiar las torres o columnas no multiplica cajones ni puertas', () => {
    const c = forma(ficha('closet', [d('torres', 2, 'pieza'), d('cajones', 6, 'pieza'), d('puertas', 4, 'pieza')]))
    expect(v(pon(c, 'torres', 3).form)).toMatchObject({ torres: 3, cajones: 6 })
    const k = forma(ficha('comoda', [d('columnas', 2, 'pieza'), d('cajones', 8, 'pieza')])), r = pon(k, 'columnas', 3)
    // 8 no se reparte parejo en 3 columnas: queda en 9, nunca en 12, y se dice.
    expect(v(k).cajones).toBe(8); expect(v(r.form).cajones).toBe(9); expect(r.antesDespues.join()).toMatch(/8.*9/)
    expect(v(pon(forma(ficha('locker', [d('columnas', 3, 'pieza'), d('puertas', 9, 'pieza')])), 'columnas', 2).form).puertas).toBe(10)
  })
})

describe('la foto', () => {
  beforeEach(() => { ia.respuestas = []; ia.pedidos = [] })
  const pide = async (x: object) => { const { analyze } = await import('../../api/furniture'); const r = await analyze(x as never); return { status: r.status, body: (await r.json()) as FurnitureGuess & { error?: string } } }
  const dato = (campo: string, valor: number, unidad: Unidad, origen = 'dicho') => ({ campo, valor, unidad, dicho: `${valor}`, origen })
  const salida = (x: object) => ({ clase: 'mueble', muebles: [], tablas: [], falta: [], supuestos: [], explicacion: 'Es un mueble.', confianza: 'alta', cliente: { nombre: '', telefono: '', cuando: '', fecha: '', direccion: '', resumen: '' }, ...x })
  const mueble = (clave: string, datos: object[], x: object = {}) => ({ clave, cantidad: 1, datos, color: '', material: '', detalles: [], ...x })
  const vieja = { clave: 'buro', campos: [{ campo: 'ancho', valor: 500 }, { campo: 'inventado', valor: 3 }], explicacion: 'Un buró.', supuestos: ['Fondo normal'], confianza: 'media', cliente: { nombre: 'Ana', telefono: '33 1111', cuando: '', direccion: '', resumen: '' } }

  it('una app sin actualizar pide y recibe lo mismo de siempre, sin ficha', async () => {
    ia.respuestas = [vieja]
    const r = await pide({ image: 'AAAA', text: 'buró de 50', catalog: photoCatalog(b) })
    expect(r).toEqual({ status: 200, body: { key: 'buro', values: { ancho: 500 }, explanation: 'Un buró.', assumptions: ['Fondo normal'], confidence: 'media', client: { name: 'Ana', phone: '331111', when: '', address: '', summary: '' } } })
    expect(ia.pedidos).toHaveLength(1)
    expect(ia.pedidos[0].output_config.format.schema.required).toEqual(['clave', 'campos', 'explicacion', 'supuestos', 'confianza', 'cliente'])
    expect(ia.pedidos[0].messages[0].content.map((c) => c.type)).toEqual(['image', 'text'])
  })
  it('«Enseñar cortes» sigue leyendo las filas de `values`', async () => {
    ia.respuestas = [{ ...vieja, clave: 'tablas_melamina', campos: [{ campo: 't1_largo', valor: 600 }, { campo: 't1_ancho', valor: 300 }, { campo: 't1_cant', valor: 2 }] }]
    const r = await pide({ text: '2 de 60x30', catalog: photoCatalog(b).filter((c) => c.key === 'tablas_melamina') })
    expect(tablasFromGuess(r.body.values).tablas).toEqual([{ n: 'Tabla 1', largo: 60, ancho: 30, q: 2, e: '----' }])
  })
  it('con ficha: fotos numeradas antes del texto, campos de hoy más la ficha, y el mismo precio que el asistente', async () => {
    ia.respuestas = [salida({ muebles: [mueble('buro', [dato('ancho', 50, 'cm'), dato('cajones', 2, 'pieza', 'visto')], { color: 'nogal' })] })]
    const lista = await listaParaFotos(b, [])
    const r = await pide({ images: ['AAAA', 'BBBB'], text: 'de 50', catalog: lista, ficha: 1 })
    expect(ia.pedidos[0].messages[0].content.map((c) => c.text?.slice(0, 7) ?? c.type)).toEqual(['Foto 1:', 'image', 'Foto 2:', 'image', '<mueble'])
    expect(r.body).toMatchObject({ clase: 'mueble', key: 'buro', values: { ancho: 500, cajones: 2 }, confidence: 'alta' })
    const e = (await fotoAEntrada(r.body, b, [], 'foto'))!
    expect(e).toMatchObject({ accion: 'auto', origen: 'foto', desc: 'Color: nogal' })
    expect(e.precioVistoCents).toBe(resolverFicha(ficha('buro', [d('ancho', 50), d('cajones', 2)]), b, []).precioCents)
  })
  it('la medida principal que falta se busca una vez más; si ya está, no', async () => {
    const lista = await listaParaFotos(b, [])
    ia.respuestas = [salida({ muebles: [mueble('buro', [dato('ancho', 45, 'cm', 'calculado')])] }), { medidas: [{ campo: 'ancho', valor: 52, unidad: 'cm', dicho: '52' }] }]
    const r = await pide({ image: 'AAAA', text: '', catalog: lista, ficha: 1 })
    expect(ia.pedidos).toHaveLength(2)
    expect(r.body.values.ancho).toBe(520)
    ia.pedidos = []; ia.respuestas = [salida({ muebles: [mueble('buro', [dato('ancho', 45, 'cm')])] })]
    await pide({ image: 'AAAA', text: '', catalog: lista, ficha: 1 })
    expect(ia.pedidos).toHaveLength(1)
  })
  it('lo que no se puede usar se avisa, no se borra callado', async () => {
    ia.respuestas = [salida({ muebles: [mueble('buro', [dato('ancho', 50, 'cm'), dato('alto', -3, 'cm'), dato('tubos', 2, 'pieza')])] })]
    const r = await pide({ text: 'buró', catalog: await listaParaFotos(b, []), ficha: 1 })
    expect(r.body.avisos?.join()).toContain('alto')
    const e = await fotoAEntrada(r.body, b, [], 'foto')
    expect(e!.avisos!.map((a) => a.texto).join()).toMatch(/alto.*tubos/)
  })
  it('una lista de medidas llega completa, en la unidad en que se escribió', async () => {
    ia.respuestas = [salida({ muebles: [mueble('tablas_melamina', [])], tablas: [{ largo: 120, ancho: 40, unidad: 'cm', cantidad: 2, canto: 5 }, { largo: 60, ancho: 8, unidad: 'sin_unidad', cantidad: 1, canto: 0 }] })]
    const r = await pide({ image: 'AAAA', text: '', catalog: await listaParaFotos(b, []), ficha: 1 })
    expect(r.body.values).toMatchObject({ t1_largo: 1200, t1_ancho: 400, t1_cant: 2, t1_canto: 5, t2_largo: 600, t2_ancho: 80 })
    const e = await fotoAEntrada(r.body, b, [], 'foto')
    expect(e!.items[0]).toMatchObject({ kind: 'form', form: { type: 'tablas_melamina', tablas: { tablas: [{ largo: 120, ancho: 40, q: 2, e: 'DDDD' }, { largo: 60, ancho: 8 }] } } })
    expect(e!.precioVistoCents).toBeGreaterThan(0)
  })
  it('un ticket no trae mueble, y al corregirlo sí', async () => {
    const lista = await listaParaFotos(b, [])
    ia.respuestas = [salida({ clase: 'ticket' }), salida({ clase: 'ticket', muebles: [mueble('buro', [dato('ancho', 50, 'cm')])] })]
    expect((await pide({ image: 'AAAA', text: '', catalog: lista, ficha: 1 })).body).toMatchObject({ clase: 'ticket', key: '' })
    expect((await pide({ image: 'AAAA', text: '', catalog: lista, ficha: 1, clase: 'mueble' })).body).toMatchObject({ clase: 'mueble', key: 'buro' })
  })
  it('un chat trae al cliente y varios muebles; si el servidor es viejo, sirven sus valores', async () => {
    ia.respuestas = [salida({ clase: 'chat', muebles: [mueble('buro', [dato('ancho', 50, 'cm')], { cantidad: 2 }), mueble('comoda', [])], cliente: { nombre: 'Lupita', telefono: '378 123 4567', cuando: 'para el sábado', fecha: '', direccion: 'Centro 5', resumen: 'Dos burós y una cómoda' } })]
    const r = await pide({ text: 'chat', catalog: await listaParaFotos(b, []), ficha: 1 })
    const e = (await fotoAEntrada(r.body, b, [], 'chat'))!
    expect(e.items).toHaveLength(2)
    expect(e.client).toMatchObject({ nombre: 'Lupita', telefono: '3781234567', cuando: 'para el sábado' })
    const viejo = await fotoAEntrada({ key: 'buro', values: { ancho: 500 }, explanation: '', assumptions: [], confidence: 'alta' }, b, [], 'foto')
    expect(viejo!.items[0]).toMatchObject({ kind: 'form', form: { base: { key: 'buro', values: { ancho: 500 } } } })
  })
})

describe('los demás caminos', () => {
  it('un pedido en línea se lee: tipo, metros y lo que vio el cliente', () => {
    expect(leerPedidoEnLinea('Closet de 2 m (estimado $11,100–$15,000)')).toEqual({ tipo: 'closet', clave: 'cot_closet', metros: 2, lo: 1_110_000, hi: 1_500_000 })
    expect(leerPedidoEnLinea('Cocina integral de 3.5 m × 2.4 m de alto (estimado $26,800–$36,200)')).toMatchObject({ clave: 'cocina', metros: 3.5, altoM: 2.4 })
    expect(leerPedidoEnLinea('Repisa de 2 m')).toBeUndefined()
    for (const [clave, campo] of [['cot_closet', 'largo'], ['cocina', 'paredA'], ['cot_tv', 'ancho'], ['cot_librero', 'ancho'], ['cot_bano', 'largo'], ['cot_escritorio', 'largo']]) {
      const r = resolverFicha(ficha(clave, [d('ancho', 1.5, 'm')]), b, []), it = r.items[0]
      if (it.kind !== 'form') throw new Error(clave)
      const x = valoresDe(it.form, b)!
      expect(Math.round((x.valores[campo] ?? x.valores.largo ?? x.valores.ancho) * (/^cot_/.test(x.clave) ? 10 : 1)), clave).toBe(1500)
      expect(r.precioCents, clave).toBeGreaterThan(0)
    }
  })
  it('buscar «litera» la da ya cotizada; una palabra que no es mueble, nada', async () => {
    const [h] = await mueblesQueCotizar(b, 'litera')
    expect(h).toMatchObject({ kind: 'cotizar', to: '/cotizador', entrada: { origen: 'buscador', items: [{ kind: 'form', form: { base: { key: 'litera' } } }] } })
    expect(h.entrada!.precioVistoCents).toBe(precio(forma(ficha('litera'))))
    expect(await mueblesQueCotizar(b, 'Fernández')).toEqual([])
    expect((await mueblesQueCotizar(b, 'closet')).length).toBeGreaterThan(0)
  })
  it('el plano pasa cada mueble con el precio que se veía', () => {
    const { cfg, types } = quoterSettings(b)
    const room = newRoom(), dis = { ...initialBase(cfg), key: 'disenador', values: { ancho: 1000, alto: 2000, fondo: 500 }, design: DEFAULT_DESIGN }
    const its = [newItem('closet', room, { mine: true, type: 'closet', w: 2000 }), newItem('cajonera', room, { mine: true, type: 'otro', manualCents: 350_000 }), newItem('cajonera', room, { mine: true, type: 'otro' })]
    const rs = its.map((it) => { const l = itemLine(room, it), cents = linePrice(b, l).cents; return { nombre: l.name, cents, q: l.type === 'closet' ? 2 : 1, ...(l.type === 'closet' && { form: { type: 'closet', q: 2, km: 0, suave: true, pint: false, cub: !!types.closet.cub, xmat: 0, xhrs: 0 } }) } })
    const x = renglonesAEntrada([...rs, { nombre: 'Diseño', cents: 777_700, q: 1, form: formDeBase(dis, b, 0) }], b)!
    expect(x.items[0]).toMatchObject({ kind: 'form', form: { type: 'closet', km: 0 } })
    expect(x.lines!.map((l) => l.priceCents)).toEqual([350_000, 777_700])
    expect(x.precioVistoCents).toBe(rs[0].cents + 350_000 + 777_700)
    expect(x.avisos.map((a) => a.texto).join()).toMatch(/sin flete.*no tiene precio/)
    expect(renglonesAEntrada([{ nombre: 'x', cents: 0, q: 1 }], b)).toBeUndefined()
  })
  it('diseño y cocina 3D: el trabajo sin flete cuesta lo mismo que en su pantalla', () => {
    const { cfg } = quoterSettings(b)
    for (const st of [{ ...initialBase(cfg), key: 'disenador', values: { ancho: 1000, alto: 2000, fondo: 500 }, design: DEFAULT_DESIGN }, { ...initialBase(cfg), key: 'cocina', values: defaultValues(templateOf('cocina')), kitchen: DEFAULT_KITCHEN }]) {
      const r = calcBase(st, cfg)
      expect(precio(formDeBase(st, b, 0))).toBe(precio({ type: 'otro', q: 1, km: 0, suave: st.opts.suave, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: st }))
    }
  })
})
