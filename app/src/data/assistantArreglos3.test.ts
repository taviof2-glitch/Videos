// Tercera revisión de la etapa 3 del asistente: medidas que caían en otra pieza, Deshacer en Por comprar y lo tapado.
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppointment, getAppointment } from './agenda'
import { agregar, confirmables, confirmar, deshacer, nuevoLote, paraLeer, repasar, type Lote } from './assistantBatch'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { addDays, dayKey } from './dates'
import { db } from './db'
import { addNote, planAppend } from './apuntes'
import { traeMedidas } from './noteReader'
import { applyPhrase, getNote, listNotes, newNote, type NoteRow } from './notes'
import { createQuote } from './quotes'
import { changeShop, listShop, removeShop } from './shoppingNotes'
import { SOLO_OWNER } from './team'
import type { Business } from './types'

let biz: Business, lote: Lote
const pon = async (type: string, x: object) => { const r = await agregar(lote, { type, ...x }, biz, SOLO_OWNER); lote = r.lote; return r.paso }
const espera = () => new Promise((r) => setTimeout(r, 3))
const confirma = async () => { lote = await confirmar(lote, confirmables(lote), biz, SOLO_OWNER, () => undefined); expect(lote.pasos.at(-1)).toMatchObject({ estado: 'hecho' }); await espera() }
const conSi = async () => { const r = await repasar(lote, biz, SOLO_OWNER); lote = r.lote; return paraLeer(r.lote, r.preps, biz) }
const deshaz = async () => { const r = await deshacer(lote, biz, SOLO_OWNER); lote = r.lote; return r }
const nuevo = () => { lote = nuevoLote(biz.id) }
const con = (t: string) => applyPhrase(newNote('medidas'), t).note
const PUERTAS = 'puerta recámara 80 por 210, puerta baño 70 por 210'
/** Las medidas de cada pieza, para comparar. */
const mm = (n: { pieces: { mm: Record<string, number> }[] }) => n.pieces.map((p) => p.mm)

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); biz = await createBusiness({ name: 'House Lite' }); nuevo() })

describe('una medida siempre pide el dedo', () => {
  it('aunque no haya ninguna duda, corrija o no, y también desde la cita', async () => {
    const { id } = await addNote(biz.id, 'puerta 80 por 210')
    for (const texto of ['muro 15', 'puerta muro 15', 'ventana 120 por 100', 'otra puerta cocina 90 por 210', 'alto 210', 'el espejo de 45', 'quince de grueso', 'jaladera de metro y medio']) {
      expect((await pon('agregar_nota', { nota: '', nota_id: id, texto })).soloDedo, texto).toBe(true); expect(await conSi(), texto).toBeUndefined(); nuevo()
    }
    const a = await createAppointment(biz.id, { kind: 'medir', date: addDays(dayKey(Date.now(), biz.timezone), 3), time: '10:00', title: 'Visita', address: '', note: '' })
    await pon('nota', { texto: 'puerta 80 por 210', cita_id: a.id }); expect(await conSi()).toBeUndefined(); await confirma(); nuevo()
    for (const x of [{ texto: 'muro 15' }, { texto: 'muro 15', libre: true }]) { await pon('nota', { ...x, cita_id: a.id }); expect(await conSi()).toBeUndefined(); nuevo() }
    await pon('nota', { texto: 'quiere jaladera negra', cita_id: a.id }); expect(await conSi()).toBeDefined()
  })
  it('en una nota nueva también, y nunca inventa un muro de 12 metros', async () => {
    for (const texto of ['puerta 80 por 210, muro 15', 'la recámara muro 12', 'puerta baño 70 por 210 muro 15 y la recámara muro 12', 'recámara muro 12, baño muro 15', 'cuarto muro doce', 'muro 15']) for (const x of [{}, { libre: true }]) {
      expect((await pon('nota', { texto, ...x })).soloDedo, texto).toBe(true); expect(await conSi(), texto).toBeUndefined()
      await confirma(); expect(mm((await listNotes(biz.id))[0]).flatMap((n) => Object.values(n)).filter((n) => n >= 12000), texto).toEqual([])
      await Promise.all([db.table('doc').clear()]); nuevo()
    }
  })
  it('aunque parezca domicilio, dinero, teléfono o fecha; y en la nota de una cita o cotización', async () => {
    const { id } = await addNote(biz.id, 'Quiere nogal'), dia = addDays(dayKey(Date.now(), biz.timezone), 3), a = await createAppointment(biz.id, { kind: 'medir', date: dia, time: '10:00', title: 'Visita', address: '', note: '' })
    for (const texto of ['la puerta de la calle 90 por 210', 'largo total 240', 'clóset 1800 2400', 'melamina del 15', 'triplay de tres cuartos', 'ancho uno']) for (const [t, x] of [['nota', { texto }], ['nota', { texto, libre: true }], ['nota', { texto, cita_id: a.id }], ['agregar_nota', { nota: '', nota_id: id, texto }], ['cita', { tipo: 'medir', fecha: dia, hora: '12:00', titulo: 'Medir', nota: texto }], ['cambiar_cita', { cita: '', cita_id: a.id, nota_agregar: texto }]] as [string, object][]) { await pon(t, x); expect(await conSi(), `${t} ${texto}`).toBeUndefined(); nuevo() }
    await pon('cita', { tipo: 'medir', fecha: dia, hora: '12:00', titulo: 'Puerta 80 por 210', nota: '' }); expect(await conSi()).toBeUndefined(); nuevo()
    await pon('cambiar_cita', { cita: '', cita_id: a.id, nota_agregar: 'quiere nogal' }); expect(await conSi()).toBeDefined()
  })
  it('una medida que no se pudo poner se dice', async () => {
    for (const texto of ['muro 9', 'sala 8 por 7', 'recámara 10 por 8', 'la puerta de la calle 90 por 210', 'clóset interior 60', 'largo total 240', 'clóset 2400 1800 600', 'triplay de tres cuartos']) { expect((await pon('nota', { texto })).lineas.join(), texto).toContain('Revisa'); nuevo() }
  })
  it('lo que el lector entiende como otra cosa sale con «Revisa»', async () => {
    for (const [texto, dice] of [['puerta 80 por 210 desplome 1 cm', 'desplome'], ['puerta 80 por 210 con 2 centímetros de desplome', 'desplome'], ['puerta 80 por 210 desplome 2cm', 'desplome'], ['puerta 80 por 210 desplome: 2 cm', 'desplome'], ['puerta 80 por 210 desplome es de 2 cm', 'desplome'], ['puerta 80 por 210 a unos 20 del muro', 'distancia'], ['puerta 80 por 210 despegada 10 del muro', 'distancia'], ['puerta 80 por 210 a 20 del muro', 'distancia'], ['puerta 80 por 210 a 30 de la esquina', 'distancia'], ['puerta 90 por 210 separada 10 del muro', 'distancia'], ['ventana de la recámara 120 por cien noventa de antepecho', 'cien noventa']]) {
      expect((await pon('nota', { texto })).lineas.filter((l) => l.startsWith('Revisa')).join(), texto).toContain(dice); nuevo()
    }
    for (const texto of ['puerta 80 por 210, muro 15', 'puerta 80 por 210 grueso del muro 15', 'ventana 120 por cien, noventa de antepecho', 'puerta 80 por 210 desplome 3', 'puerta 80 por 210 desplome 3 muro 15 cm', 'puerta 80 por 210 sin desplome muro 15 cm', 'puerta 80 por 210 abre a la derecha del muro', 'mueble 120 a lo largo de la pared', 'mueble 120 a paño del muro', 'dos repisas separadas de 60', 'puerta ancho de 80 a 85 grueso del muro 15']) { expect((await pon('nota', { texto })).lineas.join(), texto).not.toMatch(/desplome se anota|distancia|son dos/); nuevo() }
  })
  it('un texto sin medidas y Por comprar siguen con «sí»', async () => {
    const { id } = await addNote(biz.id, 'puerta 80 por 210'), libre = await addNote(biz.id, 'Quiere nogal')
    for (const [nota_id, texto] of [[id, 'quiere jaladera negra'], [id, 'lleva una chapa y la quiere en nogal'], [libre.id, 'y jaladera negra']]) {
      const p = await pon('agregar_nota', { nota: '', nota_id, texto }); expect(p.soloDedo, texto).toBeUndefined(); expect(await conSi(), texto).toBeDefined(); nuevo()
    }
    await pon('nota', { texto: 'Lupita quiere jaladera negra' }); expect(await conSi()).toBeDefined(); nuevo()
    await pon('compras', { renglones: ['10 pijas de 2 pulgadas'] }); expect(await conSi()).toBeDefined()
  })
  it('qué cuenta como medida', () => {
    for (const t of ['muro 15', 'quince', 'dos metros', 'medio metro', '3/4', 'puerta 2 negra', 'muro 15 puertas', 'alto 90 centrados', 'menos 2 cm', '80,5', 'dos cajones', 'tres repisas y un espejo', 'puerta de la calle 90 por 210', 'ventana del departamento 120 por 100', 'largo total 240', 'clóset 2400 1800 600', 'puerta 80-210-15', 'melamina del 15', 'jaladera a las 12 del piso', 'triplay de tres cuartos', 'ancho uno', 'muro ½', 'un metro', 'triplay de cuarto', 'mdf de a cuarto', 'triplay de un cuarto', 'una cuarta de fondo', 'un decímetro', 'un dedo', 'cientoveinte', 'dosdiez', 'dosmil', 'dosmetros', 'mediometro', 'ventiuno', 'quinze', 'nobenta', 'sincuenta', 'seisientos', 'XV']) expect(traeMedidas(t), t).toBe(true)
    for (const t of ['quiere nogal', 'una puerta blanca', 'el cuarto del fondo', 'a pie de escalera', 'puerta de cuarto', 'lleva ventilación', 'el señor Ochoa', 'los asientos en negro', 'ya los vi', 'con ventilador y dosel', 'la quiere de encino, sin jaladera', 'el vecino tiene la llave']) expect(traeMedidas(t), t).toBe(false)
  })
})

describe('cada medida va a su pieza o sale «Revisa»', () => {
  it('«primera… segunda…» reparte cada una en la suya, en cualquier orden', () => {
    const casos: [string, string, object[]][] = [
      [PUERTAS, 'primera puerta muro 12, segunda puerta muro 15', [{ grueso: 120 }, { grueso: 150 }]],
      [PUERTAS, 'la primera puerta muro 12 y la segunda puerta alto 205', [{ grueso: 120, alto: 2100 }, { alto: 2050 }]],
      [PUERTAS, 'segunda puerta 75, primera puerta 85', [{ ancho: 850 }, { ancho: 750 }]],
      ['ventana sala 120 por 100, ventana baño 60 por 40', 'primera ventana antepecho 90, segunda ventana antepecho 150', [{ antepecho: 900 }, { antepecho: 1500 }]],
      ['clóset recámara 180, clóset pasillo 150', 'primer clóset fondo 60, segundo clóset fondo 55', [{ fondo: 600 }, { fondo: 550 }]],
    ]
    for (const [nota, t, quedan] of casos) { const p = planAppend(con(nota), t); expect(mm(p.note), t).toMatchObject(quedan); expect(p.note.pieces, t).toHaveLength(2); expect(p.warnings, t).toEqual([]) }
  })
  it('si no se puede saber de cuál es, se revisa y las que ya están no cambian', () => {
    for (const t of ['la segunda puerta muro 12 y la primera muro 15', 'la tercera puerta muro 15', 'la cuarta puerta muro 15', 'la última puerta muro 15', 'puerta de la segunda recámara muro 15', 'puerta del otro baño muro 15', 'segundo baño: puerta muro 15', 'en el otro baño la puerta muro 15', 'puerta de la recámara principal muro 15', 'puerta del baño de arriba muro 15', 'puerta del baño de visitas muro 15', 'puerta recámara 2 muro 15', 'otra puerta para el baño muro 15']) {
      const antes = con(PUERTAS), p = planAppend(antes, t); expect(p.warnings, t).not.toEqual([]); expect(mm(p.note).slice(0, 2), t).toEqual(mm(antes))
    }
    for (const t of ['la segunda muro 15', 'la segunda puerta muro 15', 'la del pasillo muro 15', 'puerta principal muro 15', 'la otra muro 15', 'muro 15 de la segunda puerta']) expect(planAppend(con('puerta recámara 80 por 210'), t).warnings, t).not.toEqual([])
    expect(planAppend(con(PUERTAS), 'puerta 1 baño muro 15').warnings.join()).toContain('Recámara')
  })
  it('de dónde es, dicho al final, también se revisa', () => {
    for (const t of ['puerta muro 15 de la entrada', 'puerta muro 15 del baño', 'puerta muro 15, es la del pasillo', 'muro 15 para el baño', 'puerta 90 muro 15 entrada', 'puerta muro quince de la entrada']) expect(planAppend(con('puerta recámara 80 por 210'), t).warnings.join(), t).toContain('revisa que sea «Puerta · Recámara»')
    for (const t of ['puerta muro 15 de la recámara', '15 de muro en la recámara', 'puerta 90 de ancho y 210 de alto']) expect(planAppend(con('puerta recámara 80 por 210'), t).warnings, t).toEqual([])
  })
  it('dos veces la misma pieza: se junta lo distinto y se revisa lo repetido', () => {
    const a = planAppend(con(PUERTAS), 'primera puerta muro 12, primera puerta alto 205'); expect(mm(a.note)[0]).toMatchObject({ grueso: 120, alto: 2050 }); expect(a.note.pieces).toHaveLength(2)
    expect(planAppend(con(PUERTAS), 'primera puerta muro 12, primera puerta muro 15').warnings.join()).toContain('dos veces')
  })
  it('si ya hay una con ese nombre, lo dice', () => {
    for (const t of ['una puerta para el baño 75 por 210', 'otra puerta del baño 90 por 210']) { const p = planAppend(con(PUERTAS), t); expect(p.note.pieces, t).toHaveLength(3); expect(p.warnings.join(), t).toContain('ya hay «Puerta 2 · Baño»') }
  })
  it('«muro 12» nunca es un muro de 12 metros', () => {
    for (const [nota, t] of [['puerta baño 70 por 210, ventana sala 120 por 100', 'puerta baño muro 15 y la recámara muro 12'], [PUERTAS, 'puerta baño muro 15 y la recámara muro 12'], ['ventana sala 120 por 100', 'la recámara muro doce'], ['muro sala 4 metros', 'muro 12'], ['cocina largo 3 metros', 'cocina muro 12']]) {
      const p = planAppend(con(nota), t); expect(mm(p.note).flatMap((x) => Object.values(x)).filter((x) => x === 12000), t).toEqual([]); expect(p.warnings.join(), t).toMatch(/12|doce/)
    }
    expect(mm(planAppend(con(PUERTAS), 'muro sala 12 metros').note)[2]).toEqual({ largo: 12000 })
    expect(mm(planAppend(con(PUERTAS), 'muro sala 4 por 2.40').note)[2]).toEqual({ largo: 4000, alto: 2400 })
  })
  it('lo que se dice bien no trae avisos de más', () => {
    for (const t of ['puerta baño muro 15, puerta recámara muro 12', 'a la puerta del baño ponle muro 15', 'la puerta del baño tiene muro de 15', 'puerta baño abre a la izquierda', 'la segunda puerta alto 205', 'ventana cocina 120 por 100']) expect(planAppend(con(PUERTAS), t).warnings, t).toEqual([])
  })
  it('el dictado de la pantalla de Notas no cambia', () => {
    const p = applyPhrase(con(PUERTAS), 'la recámara muro 12'); expect(p.note.pieces.at(-1)!.mm).toEqual({ largo: 12000 })
    expect(applyPhrase(con(PUERTAS), 'la tercera puerta muro 15').note.pieces[1].mm.grueso).toBe(150)
  })
})

describe('Deshacer respeta cada renglón de Por comprar', () => {
  const textos = async () => (await listShop(biz.id)).map((l) => l.text).sort()
  const apunta = async (...renglones: string[]) => { await pon('compras', { renglones }); await confirma() }
  const marca = async (que: string, ...cuales: string[]) => { await pon('marcar_compras', { que, cuales }); await confirma() }
  const id = async (t: string) => (await listShop(biz.id)).find((l) => l.text.startsWith(t))!.id
  it('lo que otra persona corrigió no se borra, aunque se haya quitado otro renglón', async () => {
    await apunta('Resistol', 'Pijas'); await marca('quitar', 'Pijas')
    await changeShop([await id('Resistol')], { text: 'Resistol 5 litros', supplier: 'Truper', done: new Date().toISOString() }); await espera()
    const r = await deshaz(); expect(r.hechos).toHaveLength(1); expect(r.no.join()).toContain('alguien lo cambió después')
    expect(await textos()).toEqual(['Pijas', 'Resistol 5 litros'])
  })
  it('antes o después de quitar, con más pasos en medio', async () => {
    await apunta('Resistol', 'Pijas', 'Lija'); await marca('comprado', 'Lija'); await changeShop([await id('Resistol')], { text: 'Resistol 5 litros' }); await espera()
    await marca('quitar', 'Pijas'); await marca('quitar', 'Lija')
    const r = await deshaz(); expect(r.hechos).toHaveLength(3); expect(r.no).toHaveLength(1); expect(await textos()).toEqual(['Lija', 'Pijas', 'Resistol 5 litros'])
  })
  it('lo que otra persona quitó sigue quitado', async () => {
    await apunta('Resistol', 'Pijas'); await marca('quitar', 'Pijas'); await removeShop([await id('Resistol')]); await espera()
    expect((await deshaz()).no.join()).toContain('ya no está'); expect(await textos()).toEqual(['Pijas'])
  })
  it('sin cambios ajenos se deshace todo', async () => {
    await apunta('Resistol', 'Pijas', 'Lija'); await marca('comprado', 'Resistol', 'Pijas'); await marca('quitar', 'Pijas'); await marca('falta', 'Resistol'); await marca('quitar', 'Lija', 'Resistol')
    expect((await deshaz()).no).toEqual([]); expect(await textos()).toEqual([])
  })
})

describe('[oculto] se rechaza escrito como sea', () => {
  it('en la nota de una cita, en las notas de una cotización y en lo demás', async () => {
    const hoy = dayKey(Date.now(), biz.timezone), a = await createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, 3), time: '10:00', title: 'Visita', address: '', note: 'clave de la reja 4821, portón' })
    const c = await createContact(biz.id, 'customer', { name: 'Ana' }), q = await createQuote(biz.id, { title: 'Puerta', contactId: c.id, validUntil: '2099-01-01', notes: 'clave 4821', items: [{ name: 'Puerta', quantity: 1, unitPriceCents: 100_00 }] })
    for (const o of ['[oculto]', '[Oculto]', '[OCULTO]', '[ oculto ]', '[ OCULTO\n]', '[o c u l t o]', '[\u00a0oculto\u200b]']) {
      for (const campo of ['nota', 'nota_agregar', 'direccion']) await expect(pon('cambiar_cita', { cita_id: a.id, [campo]: `clave ${o}, portón negro` }), campo + o).rejects.toThrow()
      for (const campo of ['notas', 'notas_agregar', 'titulo']) await expect(pon('cambiar_cotizacion', { cotizacion_id: q.id, [campo]: `clave ${o}` }), campo + o).rejects.toThrow()
      await expect(pon('compras', { renglones: ['Lija', o] }), o).rejects.toThrow()
    }
    expect((await getAppointment(a.id))!.note).toContain('4821')
  })
})

it('una nota se confirma con el dedo y queda como se vio', async () => {
  const { id } = await addNote(biz.id, PUERTAS); await pon('agregar_nota', { nota: '', nota_id: id, texto: 'primera puerta muro 12, segunda puerta muro 15' }); await confirma()
  expect(mm((await getNote(biz.id, id)) as NoteRow)).toMatchObject([{ grueso: 120 }, { grueso: 150 }]); expect((await deshaz()).no).toEqual([])
})
