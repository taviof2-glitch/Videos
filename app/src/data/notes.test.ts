import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { findNotes } from './apuntes'
import { mergeNote } from './noteMerge'
import { leerNota } from './noteReader'
import { readDoubts, linkNotes, missingToQuote, refreshSheet, undoNote, addNotePhoto, adoptVisitDraft, applyPhrase, attachNote, changeKind, getNote, keepDraft, leftovers, listNotes, newNote, newPiece, noteEmpty, noteForQuoter, noteText, noteTitle, noteOfAppointment, notePhotos, pieceName, pieceWarnings, removeNote, rescueDrafts, restoreNote, saveNote, toMeasures, type Note } from './notes'
import { createQuote, getQuote } from './quotes'
import { listTrash } from './trash'
import { saveVisit, visitText } from './visitSheet'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size } })
beforeEach(async () => { store.clear(); await Promise.all(db.tables.map((t) => t.clear())) })

const biz = () => createBusiness({ name: 'House Lite' })
const door = (): Note => newNote('medidas', 'n1', 'puerta')

describe('frases a campos', () => {
  it('llena la pieza abierta y la frase se queda', () => {
    const n = door(), r = applyPhrase(n, 'Puerta 80 por 2.10, muro 3 metros 20', n.pieces[0].id)
    expect(r.note.pieces).toHaveLength(1)
    expect(r.note.pieces[0].mm).toEqual({ ancho: 800, alto: 2100, muro: 3200 })
    expect(r.note.text).toBe('Puerta 80 por 2.10, muro 3 metros 20')
    expect(n.pieces[0].mm).toEqual({}) // la nota de antes no se toca: así funciona «Deshacer»
  })
  it('la segunda puerta es otra pieza; lo que falta va a la misma', () => {
    let r = applyPhrase(door(), 'puerta 80 por 2.10')
    r = applyPhrase(r.note, 'muro 15')
    expect(r.note.pieces).toHaveLength(1)
    r = applyPhrase(r.note, 'puerta 70 por 2.10')
    expect(r.note.pieces.map((p) => p.mm)).toEqual([{ ancho: 800, alto: 2100, grueso: 150 }, { ancho: 700, alto: 2100 }])
    expect(r.note.pieces.map((p) => pieceName(r.note, p))).toEqual(['Puerta 1', 'Puerta 2'])
    expect(r.changed).toEqual([])
    r = applyPhrase(r.note, 'puerta 1: ancho 85')
    expect(r.note.pieces[0].mm.ancho).toBe(850)
    expect(r.changed).toEqual(['Puerta 1, ancho: de 80 a 85 cm'])
  })
  it('varias de una vez y las iguales', () => {
    const r = applyPhrase(newNote('medidas'), 'dos puertas de 80 por 2.10 y un closet recámara de 2.40 por 2.50')
    expect(r.note.pieces.map((p) => pieceName(r.note, p))).toEqual(['Puerta 1', 'Puerta 2', 'Clóset · Recámara'])
    expect(noteTitle(r.note)).toBe('Puerta (2), Clóset')
  })
  it('sin medidas solo se apunta', () => {
    const r = applyPhrase(door(), 'la quiere blanca')
    expect(r.note.text).toBe('la quiere blanca')
    expect(r.note.pieces[0].mm).toEqual({})
  })
  it('una nota libre se pasa a medidas sin perder el texto', () => {
    const n = toMeasures({ ...newNote('libre'), text: 'Sra. Paty\npuerta 80 x 210\ncloset 2.40 x 2.50' })
    expect(n.pieces.map((p) => p.kind)).toEqual(['puerta', 'closet'])
    expect(n.text).toBe('Sra. Paty\npuerta 80 x 210\ncloset 2.40 x 2.50')
  })
})

describe('piezas', () => {
  it('cambiar qué es no pierde lo escrito y regresa igual', () => {
    const p = { ...newPiece('closet'), mm: { anchoMed: 2400, altoIzq: 2500, fondo: 600, zoclo: 80 } }
    const q = changeKind(p, 'puerta')
    expect(q.mm).toMatchObject({ ancho: 2400, alto: 2500 })
    expect(leftovers(q).map((f) => f.label)).toEqual(['Fondo', 'Alto del zoclo'])
    expect(changeKind(q, 'closet').mm).toEqual(p.mm)
  })
  it('avisa sin impedir: medida rara y hueco disparejo', () => {
    expect(pieceWarnings({ ...newPiece('puerta'), mm: { ancho: 8000 } })[0]).toMatchObject({ k: 'ancho', fix: [800] })
    expect(pieceWarnings({ ...newPiece('puerta'), mm: { ancho: 800, alto: 2100, grueso: 150, muro: 3200 } })).toEqual([])
    expect(pieceWarnings({ ...newPiece('closet'), mm: { anchoArr: 2400, anchoAba: 2380 } })[0].text).toContain('Usa el más chico: 238 cm')
  })
  it('el texto para mandar', () => {
    const n = { ...applyPhrase(door(), '80 por 2.10 abre adentro izquierda').note, customer: 'Lupita', address: 'Reforma 10' }
    expect(noteText(n)).toBe('*Medidas · Lupita*\nReforma 10\n\n*Puerta*\nAncho: 80 cm\nAlto: 210 cm\nHacia dónde abre: Adentro, izquierda\n\n80 por 2.10 abre adentro izquierda')
  })
})

describe('guardar', () => {
  it('guarda, lista, busca, borra y deshace', async () => {
    const b = await biz()
    await saveNote(b.id, { ...applyPhrase(door(), 'puerta 80 por 2.10').note, customer: 'Lupita López' })
    await new Promise((r) => setTimeout(r, 5))
    await saveNote(b.id, { ...newNote('libre', 'n2'), text: 'Llevar taladro\ny brocas' })
    expect((await listNotes(b.id)).map((n) => n.name)).toEqual(['Llevar taladro', 'Lupita López · Puerta'])
    expect((await findNotes(b.id, 'lopez 80')).map((h) => h.to)).toEqual(['/notas/n1'])
    expect(await findNotes(b.id, 'BROCAS')).toHaveLength(1)
    expect(await findNotes(b.id, 'xyz')).toEqual([])
    expect((await db.outbox.toArray()).some((e) => e.tbl === 'doc' && e.rowId === 'n1')).toBe(true)
    await removeNote(b.id, 'n1')
    expect(await getNote(b.id, 'n1')).toBe('borrada')
    expect((await listTrash(b.id)).map((t) => t.title)).toEqual(['Lupita López · Puerta'])
    await restoreNote(b.id, 'n1')
    const back = (await listNotes(b.id)).find((n) => n.customer)!
    expect(back.pieces[0].mm).toEqual({ ancho: 800, alto: 2100 })
  })
  it('si se cerró la app a media palabra, se rescata; una vacía no se guarda', async () => {
    const b = await biz()
    keepDraft(b.id, { ...door(), quick: 'puerta 80 por' })
    keepDraft(b.id, newNote('medidas', 'n9', 'closet'))
    expect(await rescueDrafts(b.id)).toBe(1)
    expect((await listNotes(b.id)).map((n) => n.quick)).toEqual(['puerta 80 por'])
    expect(store.size).toBe(0)
    expect(noteEmpty(newNote('medidas', 'x', 'puerta'))).toBe(true)
  })
  it('la hoja de visita que estaba a medias pasa a una nota, una sola vez', async () => {
    const b = await biz(), key = `houselite-draft:${b.id}:visita`
    store.set(key, JSON.stringify({ kind: 'closet', values: { ancho: '240 y 238', fondo: '60', desplome: '8' }, checks: ['Fotos del hueco'], note: 'blanco' }))
    const id = await adoptVisitDraft(b.id), n = await getNote(b.id, id!)
    expect(n).toMatchObject({ type: 'medidas', text: 'Ancho del hueco (arriba, en medio y abajo): 240 y 238\nblanco' })
    expect((n as Note).pieces[0]).toMatchObject({ mm: { fondo: 600 }, texts: { desplome: '8' }, checks: ['Fotos del hueco'] })
    expect(await adoptVisitDraft(b.id)).toBeUndefined()
  })
  it('de una cita sale con su cliente, y otra vez abre la misma', async () => {
    const b = await biz(), c = await createContact(b.id, 'customer', { name: 'Ana', phone: '' })
    await db.appointment.put({ id: 'a1', businessId: b.id, kind: 'medir', contactId: c.id, title: '', date: '2026-12-24', address: 'Reforma 10', note: 'Trae perro', createdAt: 'x', updatedAt: 'x' } as never)
    const n = await noteOfAppointment(b.id, 'a1')
    expect(n).toMatchObject({ contactId: c.id, customer: 'Ana', address: 'Reforma 10', text: 'Trae perro', citaId: 'a1' })
    await saveNote(b.id, n)
    expect((await noteOfAppointment(b.id, 'a1')).id).toBe(n.id)
  })
  it('una nota de otra versión se abre aunque le falten cosas', async () => {
    const b = await biz()
    await db.doc.put({ id: 'z', businessId: b.id, kind: 'note', data: { id: 'z', type: 'medidas', pieces: [{ id: 'p', kind: 'nuevo-tipo' }] }, createdAt: '2026-01-01', updatedAt: '2026-01-01' })
    const [n] = await listNotes(b.id)
    expect(noteTitle(n)).toBe('Mueble')
  })
})

describe('a una cotización', () => {
  const quote = async (businessId: string) => {
    const c = await createContact(businessId, 'customer', { name: 'Ana' })
    return createQuote(businessId, { contactId: c.id, title: 'Puertas', validUntil: '2027-12-01', items: [{ name: 'Puerta', quantity: 1, unitPriceCents: 100000 }] } as never)
  }
  it('guarda la hoja, conserva la que ya había y no se repite', async () => {
    const b = await biz(), q = await quote(b.id)
    await saveVisit(q.id, { kind: 'closet', values: { ancho: '240 238 239', desplome: '8' }, checks: [], at: '2026-01-01' })
    const photo = await addNotePhoto(b.id, 'data:image/jpeg;base64,AAAA')
    const n = { ...applyPhrase(door(), 'puerta 80 por 2.10, puerta 70 por 2.10').note, photos: [photo] }
    expect(await notePhotos(n.photos)).toHaveLength(1)
    for (let i = 0; i < 2; i++) await attachNote(n, q.id)
    const s = (await getQuote(q.id))!, t = visitText(s.visit!)
    expect(t).toContain('Ancho: 80 cm')
    expect(t).toContain('Puerta 2: ancho 70 cm, alto 210 cm.')
    expect(t).toContain('Lo que ya decía la hoja: Visita: Clóset o vestidor')
    expect(t.match(/240 238 239/g)).toHaveLength(1)
    expect(s.measurePhotos).toHaveLength(1)
  })
  it('arma los muebles para el Cotizador con sus medidas y el cliente', async () => {
    const b = await biz(), c = await createContact(b.id, 'customer', { name: 'Ana López', phone: '5512345678' })
    const n = { ...applyPhrase(newNote('medidas'), 'puerta 80 por 2.10, closet arriba 240 abajo 238 alto 250 fondo 60, ventana 150 por 120, cocina 3 metros por 2 metros').note, contactId: c.id, address: 'Reforma 10' }
    const x = (await noteForQuoter(n, b))!
    expect(x.accion).toBe('auto')
    expect(x.client).toMatchObject({ contactId: c.id, nombre: 'Ana López', direccion: 'Reforma 10' })
    expect(x.items).toHaveLength(3) // la ventana es solo un dato
    const forms = x.items.map((i) => (i.kind === 'form' ? i.form : undefined))
    expect(forms[0]?.door).toEqual({ ancho: 80, alto: 210 }) // el Cotizador lleva la puerta en cm
    expect(forms[1]?.med).toMatchObject({ largo: 238, alto: 250, fondo: 60 })
    expect(forms[2]?.base?.key).toBe('cocina')
    expect(await noteForQuoter({ ...n, pieces: n.pieces.filter((p) => p.kind === 'ventana') }, b)).toBeUndefined()
  })
})

describe('dos teléfonos con la misma nota', () => {
  const base = (): Note => ({ ...newNote('medidas', 'n1'), text: 'Color nogal', pieces: [{ ...newPiece('puerta'), id: 'a', mm: { ancho: 800 } }, { ...newPiece('closet'), id: 'b', mm: { fondo: 600 } }] })
  const con = (n: Note, id: string, mm: Record<string, number>): Note => ({ ...n, pieces: n.pieces.map((p) => (p.id === id ? { ...p, mm: { ...p.mm, ...mm } } : p)) })
  it('junta piezas, medidas y texto de los dos', () => {
    const b = base(), mine = { ...con(b, 'a', { alto: 2100 }), text: 'Color nogal\nEntra por el patio' }
    const theirs = { ...con(b, 'b', { altoIzq: 2400 }), text: 'Color nogal\nLleva LED', customer: 'Lupita', pieces: [...con(b, 'b', { altoIzq: 2400 }).pieces, { ...newPiece('tv'), id: 'c', mm: { ancho: 2000 } }] }
    const { note, lost } = mergeNote(b, mine, theirs)
    expect(note.pieces.map((p) => [p.id, p.mm])).toEqual([['a', { ancho: 800, alto: 2100 }], ['b', { fondo: 600, altoIzq: 2400 }], ['c', { ancho: 2000 }]])
    expect(note.text).toBe('Color nogal\nLleva LED\nEntra por el patio')
    expect(note.customer).toBe('Lupita')
    expect(lost).toEqual([])
  })
  it('si los dos cambiaron la misma medida, la otra queda a la vista y no se repite', () => {
    const b = base(), theirs = con(b, 'a', { ancho: 820 }), r = mergeNote(b, con(b, 'a', { ancho: 810 }), theirs)
    expect(r.note.pieces[0]).toMatchObject({ mm: { ancho: 810 }, own: [{ name: 'Ancho (otro teléfono)', mm: 820 }] })
    expect(r.lost).toEqual(['Puerta, ancho: 82 cm'])
    expect(mergeNote(b, r.note, theirs).note.pieces[0].own).toHaveLength(1)
  })
  it('lo que uno quitó se queda quitado, salvo que el otro lo haya cambiado', () => {
    const b = base(), sinA = { ...b, pieces: [b.pieces[1]] }
    // La nube regresa los campos en otro orden: eso no es un cambio.
    const nube = { ...b, pieces: b.pieces.map((p) => ({ own: p.own, checks: p.checks, texts: p.texts, mm: p.mm, kind: p.kind, id: p.id })) }
    expect(mergeNote(b, sinA, { ...nube, text: 'x' }).note.pieces.map((p) => p.id)).toEqual(['b'])
    expect(mergeNote(b, sinA, con(b, 'a', { alto: 2100 })).note.pieces.map((p) => p.id).sort()).toEqual(['a', 'b'])
  })
  it('guardar no encima lo que cambió en otra pestaña', async () => {
    const b = await biz(), n = (await saveNote(b.id, base())).note
    await saveNote(b.id, { ...con(n, 'b', { zoclo: 80 }), customer: 'Lupita' }, n)
    const r = await saveNote(b.id, con(n, 'a', { alto: 2100 }), n)
    expect(r.note).toMatchObject({ customer: 'Lupita', pieces: [{ mm: { ancho: 800, alto: 2100 } }, { mm: { fondo: 600, zoclo: 80 } }] })
  })
  it('lo escrito sin guardar se junta aunque lo guardado sea más nuevo', async () => {
    const b = await biz(), n = (await saveNote(b.id, base())).note
    keepDraft(b.id, { ...n, text: `${n.text}\nSin zoclo` }, n)
    await new Promise((ok) => setTimeout(ok, 5))
    await saveNote(b.id, con(n, 'a', { alto: 2100 }), n)
    expect(await rescueDrafts(b.id)).toBe(1)
    expect(await getNote(b.id, 'n1')).toMatchObject({ text: 'Color nogal\nSin zoclo', pieces: [{ mm: { ancho: 800, alto: 2100 } }, {}] })
    expect(store.size).toBe(0)
  })
  it('si la borraron allá mientras se escribía aquí, queda una sola copia y «Borrar» la borra', async () => {
    const b = await biz(), n = (await saveNote(b.id, base())).note
    await removeNote(b.id, n.id)
    const r = await saveNote(b.id, { ...n, text: 'sigo escribiendo' }, n)
    expect(r.note.id).not.toBe(n.id)
    expect((await saveNote(b.id, { ...n, text: 'sigo' }, n)).note.id).toBe(r.note.id)
    expect((await getNote(b.id, n.id)) as Note).toMatchObject({ id: r.note.id })
    await removeNote(b.id, n.id)
    expect(await listNotes(b.id)).toHaveLength(0)
  })
})

describe('deshacer una frase', () => {
  it('quita solo lo que puso, no lo que se escribió después', () => {
    const before = { ...applyPhrase(door(), 'puerta 80 por 210').note, quick: 'puerta 75 por 200' }, after = applyPhrase({ ...before, quick: undefined }, 'ancho 75, sentido', before.pieces[0].id).note
    const later = { ...after, customer: 'Ana', pieces: after.pieces.map((p) => ({ ...p, mm: { ...p.mm, grueso: 150 } })) }
    const u = undoNote(before, after, later)
    expect(u.pieces[0].mm).toEqual({ ancho: 800, alto: 2100, grueso: 150 })
    expect(u).toMatchObject({ customer: 'Ana', text: 'puerta 80 por 210', quick: 'puerta 75 por 200' })
  })
  it('en la pieza que creó deja lo que se le puso después', () => {
    const before = newNote('medidas'), after = applyPhrase(before, 'puerta 80 por 210').note
    const u = undoNote(before, after, { ...after, pieces: after.pieces.map((p) => ({ ...p, mm: { ...p.mm, grueso: 120 } })) })
    expect(u.pieces.map((p) => p.mm)).toEqual([{ grueso: 120 }])
  })
  it('quita la pieza que creó', () => {
    const before = applyPhrase(door(), 'puerta 80 por 210').note, after = applyPhrase(before, 'closet 240 por 250').note
    expect(undoNote(before, after, after).pieces).toHaveLength(1)
  })
  it('regresa las medidas a la nota libre', () => {
    const n = { ...newNote('libre'), text: 'puerta 80 por 210' }, after = toMeasures(n)
    expect(undoNote(n, after, after)).toMatchObject({ type: 'libre', pieces: [], text: n.text })
  })
})

describe('frases con una puerta ya llena', () => {
  it.each([['muro 15 y puerta 80 por 210', 2], ['muro 15', 1]])('%s', (t, n) => {
    const r = applyPhrase(applyPhrase(door(), 'puerta 70 por 200').note, t)
    expect(r.note.pieces.map((p) => p.kind)).toEqual(Array(n).fill('puerta'))
    expect(r.note.pieces[n - 1].mm.grueso).toBe(150)
  })
  it('las habitaciones nombran cada puerta', () => {
    const r = applyPhrase(newNote('medidas'), 'recámara\npuerta 80 por 210\nbaño\npuerta 70 por 210')
    expect(r.note.pieces.map((p) => [p.kind, p.name, p.mm.ancho])).toEqual([['puerta', 'Recámara', 800], ['puerta', 'Baño', 700]])
  })
})

describe('dudas antes de anotar', () => {
  it('una medida fuera de lo normal se dice y no se anota sola', () => {
    expect(leerNota('puerta 8 por 210').flatMap((r) => readDoubts(r))).toEqual(['Ancho: 800 cm se ve muy grande. ¿Son 80 cm?'])
    expect(leerNota('puerta 80 por 2.10, muro 15').flatMap((r) => readDoubts(r))).toEqual([])
    expect(leerNota('8 por 210', 'puerta').flatMap((r) => readDoubts(r, 'puerta'))).toHaveLength(1)
  })
})

describe('no perder nada al cotizar', () => {
  const una = (kind: string, mm: Record<string, number>, name?: string): Note => ({ ...newNote('medidas'), pieces: [{ ...newPiece(kind), mm, ...(name && { name }) }] })
  it('un librero va como librero, con su alto', async () => {
    const x = (await noteForQuoter(una('tv', { ancho: 1800, alto: 2200, fondo: 300 }, 'Librero'), await biz()))!
    const f = x.items[0].kind === 'form' ? x.items[0].form : undefined
    expect([f?.type, f?.med]).toMatchObject(['librero', { largo: 180, alto: 220, fondo: 30 }])
  })
  it('en el mueble de TV avisa que el alto del muro no se pasó', async () => {
    const x = (await noteForQuoter(una('tv', { ancho: 1800, alto: 2400, fondo: 400 }), await biz()))!
    expect(x.avisos?.some((a) => a.nivel === 'revisar' && a.texto.includes('240 cm de piso a techo'))).toBe(true)
  })
  it('sin las medidas principales no se cotiza y dice cuál falta', async () => {
    const b = await biz()
    for (const [k, mm, falta] of [['closet', { zoclo: 80 }, ['ancho', 'alto']], ['cocina', { alto: 2400, ventana: 1100 }, ['largo del muro principal']], ['puerta', { grueso: 150 }, ['ancho', 'alto']]] as [string, Record<string, number>, string[]][]) {
      const n = una(k, mm)
      expect(missingToQuote(n.pieces[0])).toEqual(falta)
      expect(await noteForQuoter(n, b)).toBeUndefined()
    }
    expect(missingToQuote(newPiece('ventana'))).toBeUndefined()
    const dos = una('puerta', { ancho: 800, alto: 2100 }); dos.pieces.push({ ...newPiece('closet'), mm: { fondo: 600 } })
    const x = (await noteForQuoter(dos, b))!
    expect(x.items).toHaveLength(1)
    expect(x.avisos?.map((a) => a.texto)).toContain('Clóset no se pasó: falta ancho y alto.')
    expect(x.nota).toBe(dos.id)
  })
  it('una medida que no se entendió se guarda como se escribió', () => {
    const n = una('puerta', { alto: 2100 }); n.pieces[0].texts = { ancho: '80 libre 78' }; n.pieces[0].own = [{ id: 'o', name: 'Nicho', mm: 0, raw: '30 y 32' }]
    expect(noteText(n)).toContain('Ancho: 80 libre 78')
    expect(noteText(n)).toContain('Nicho: 30 y 32')
    expect(applyPhrase(n, 'ancho 80').note.pieces[0]).toMatchObject({ mm: { ancho: 800 }, texts: {} })
  })
  it('de clóset a puerta con solo el ancho de arriba', () => {
    const p = changeKind({ ...newPiece('closet'), mm: { anchoArr: 900 } }, 'puerta')
    expect(p.mm).toEqual({ ancho: 900 })
    expect(changeKind(p, 'closet').mm).toEqual({ anchoMed: 900 })
  })
})

describe('la nota y su cotización', () => {
  const quote = async (businessId: string) => createQuote(businessId, { contactId: (await createContact(businessId, 'customer', { name: 'Ana' })).id, title: 'Puerta', validUntil: '2027-12-01', items: [{ name: 'Puerta', quantity: 1, unitPriceCents: 1000 }] } as never)
  it('dos notas por turnos no repiten lo de antes', async () => {
    const b = await biz(), q = await quote(b.id)
    const [a, c] = [applyPhrase(newNote('medidas'), 'puerta 80 por 210').note, applyPhrase(newNote('medidas'), 'closet 240 por 250').note]
    for (const n of [a, c, a, c, a]) await attachNote(n, q.id)
    const t = visitText((await getQuote(q.id))!.visit!)
    expect(t.match(/Lo que ya decía la hoja/g)).toHaveLength(1)
    expect(t.match(/Visita: Clóset/g)).toHaveLength(1)
    expect(t.match(/Visita: Puerta/g)).toHaveLength(1)
  })
  it('al guardar en el Cotizador queda ligada, y corregirla pone al día la hoja', async () => {
    const b = await biz(), q = await quote(b.id), n = { ...applyPhrase(newNote('medidas'), 'puerta 80 por 210, muro 15').note, customer: 'Ana', address: 'Reforma 10' }
    await saveNote(b.id, n)
    await linkNotes(b.id, [n.id], q.id, 'Pedro')
    expect((await getQuote(q.id))!.visit).toBeUndefined()
    await linkNotes(b.id, [n.id], q.id, 'Ana López')
    expect((await getQuote(q.id))!.visit).toMatchObject({ noteId: n.id, values: { grueso: '15' } })
    const saved = (await getNote(b.id, n.id)) as Note
    expect(saved.quoteId).toBe(q.id)
    const at = (await getQuote(q.id))!.updatedAt
    await refreshSheet(b.id, n.id)
    expect((await getQuote(q.id))!.updatedAt).toBe(at)
    await saveNote(b.id, applyPhrase(saved, 'muro 20', saved.pieces[0].id).note, saved)
    await refreshSheet(b.id, n.id)
    expect((await getQuote(q.id))!.visit!.values.grueso).toBe('20')
  })
})
