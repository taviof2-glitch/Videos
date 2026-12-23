import { describe, expect, it } from 'vitest'
import type { JobItem } from './jobs'
import { parecido, resolver, resolverCon, resolverObra } from './resolve'

const p = (id: string, name: string) => ({ id: `${id}-0000-0000`, name })
const lista = [p('aaaaaaa1', 'Lupita Gómez'), p('aaaaaaa2', 'Lupita Ruiz'), p('bbbbbbb1', 'Juan Hernández'), p('ccccccc1', 'Mario González'), p('ddddddd1', 'Fernando Díaz')]
const uno = (t: string, l = lista) => { const r = resolver(t, l); return r.ok === 'uno' ? r.item.name : r.ok }

describe('resolver', () => {
  it('vacío no es nadie', () => { for (const t of ['', '   ', '¿?']) expect(resolver(t, lista).ok).toBe('ninguno') })
  it('id completo o de 8 letras; más corto no', () => {
    expect(uno('bbbbbbb1')).toBe('Juan Hernández')
    expect(uno('bbbbbbb1-0000-0000')).toBe('Juan Hernández')
    expect(uno('bbbbbbb')).toBe('ninguno')
  })
  it('exacto gana; dos iguales o dos posibles se preguntan', () => {
    expect(uno('LUPITA GOMEZ')).toBe('Lupita Gómez')
    expect(uno('Lupita')).toBe('varios')
    expect(uno('Lupita', [...lista, p('eeeeeee1', 'Lupita')])).toBe('Lupita')
    expect(uno('Lupita Ruiz', [...lista, p('eeeeeee2', 'Lupita Ruiz')])).toBe('varios')
  })
  it('como suena y con una letra de menos', () => {
    expect(uno('Ernandez')).toBe('Juan Hernández')
    expect(uno('don Juan Ernandes')).toBe('Juan Hernández')
    expect(parecido('Baldes', 'Valdez')).toBeGreaterThan(0.9)
    expect(parecido('Yamas', 'Llamas')).toBeGreaterThan(0.9)
    expect(parecido('Guadalpe', 'Guadalupe')).toBeGreaterThanOrEqual(0.85)
    expect(parecido('Mari Cruz', 'Maricruz')).toBeGreaterThan(0.9)
  })
  it('no confunde personas ni medidas distintas', () => {
    expect(uno('María González')).toBe('ninguno')
    expect(uno('Fernanda Díaz')).toBe('ninguno')
    expect(uno('Juan López')).toBe('ninguno')
    expect(uno('Lupita Gómez Ortega')).toBe('ninguno')
    expect(parecido('Daniel', 'Daniela')).toBeLessThan(0.85)
    const hojas = [p('fffffff1', 'Hoja de melamina 15 mm'), p('fffffff2', 'Hoja de melamina 16 mm')]
    expect(uno('melamina 16', hojas)).toBe('Hoja de melamina 16 mm')
    expect(uno('melamina', hojas)).toBe('varios')
    expect(uno('melamina 18', hojas)).toBe('ninguno')
  })
  it('id corto y nombre que se contradicen se preguntan; el id completo ya lo escogió la persona', () => {
    expect(resolverCon('bbbbbbb1', 'Mario González', lista).ok).toBe('varios')
    expect(resolverCon('bbbbbbb1-0000-0000', 'Mario González', lista)).toMatchObject({ ok: 'uno', item: { name: 'Juan Hernández' } })
    expect(resolverCon('bbbbbbb1', 'Juan', lista).ok).toBe('uno')
    expect(resolverCon('zzzzzzzz', 'Juan', lista).ok).toBe('uno')
    expect(resolverCon('bbbbbbb1', 'Juan Fernández', lista).ok).toBe('varios')
    expect(resolverCon('aaaaaaa1', 'Lupita', lista)).toMatchObject({ ok: 'uno', item: { name: 'Lupita Gómez' } })
  })
  it('el único que solo se parece se pregunta', () => {
    expect(resolver('Juan Fernández', lista)).toMatchObject({ ok: 'varios', items: [{ name: 'Juan Hernández' }] })
    expect(resolver('Marina', [p('eeeeeee1', 'Mariana')])).toMatchObject({ ok: 'varios', items: [{ name: 'Mariana' }] })
    const t = [p('fffffff1', 'Tornillo 1 1/2')]
    expect(resolver('Tornillo 1/2', t).ok).toBe('varios')
    expect(resolver('tornillo', t).ok).toBe('uno')
  })
})

describe('resolverObra', () => {
  const o = (id: string, folio: string, title: string, contactId = 'c1') => ({ id: `${id}-0000`, folio, title, contactId }) as JobItem
  const obras = [o('aaaaaa12', '#12', 'Cocina'), o('aaaaaa01', '#1', 'Closet 2 puertas', 'c2'), o('aaaaaa03', 'P-AB12CD', 'Closet', 'c1')]
  const nombres = new Map([['c1', 'Marta Ruiz'], ['c2', 'Beto']])
  const f = (ref: string) => { const r = resolverObra(ref, obras, nombres); return r.ok === 'uno' ? r.item.folio : r.ok }
  it('«#1» no es la #12, aunque la #12 vaya primero', () => {
    for (const r of ['#1', '1', '# 001', 'obra 1', 'la obra #1', '#1 Closet']) expect(f(r)).toBe('#1')
    expect(f('#12')).toBe('#12')
    expect(f('#2')).toBe('ninguno')
    expect(f('2')).toBe('ninguno')
    expect(f('p-ab12cd')).toBe('P-AB12CD')
  })
  it('vacío no es ninguna', () => { for (const r of ['', ' ', '#', 'la obra']) expect(f(r)).toBe('ninguno') })
  it('por cliente y título; si caben varias, se pregunta', () => {
    expect(f('closet de marta')).toBe('P-AB12CD')
    expect(f('beto')).toBe('#1')
    expect(f('marta')).toBe('varios')
    expect(f('closet')).toBe('varios')
  })
  it('un «#número» en el título no es el folio, y un nombre que no es el de ese folio se pregunta', () => {
    const l = [o('aaaaaa01', '#1', 'Closet'), o('aaaaaa02', '#2', 'Casa #1 Lomas', 'c2')]
    const g = (ref: string) => { const r = resolverObra(ref, l, nombres); return r.ok === 'uno' ? r.item.folio : r.ok === 'varios' ? r.items.map((x) => x.folio).sort().join() : r.ok }
    for (const r of ['Casa #1 Lomas', 'casa # 1 lomas', 'Beto · Casa #1 Lomas · #2', '#2 Casa #1 Lomas — Beto', 'Beto #2']) expect(g(r)).toBe('#2')
    expect(g('Marta Ruiz · Closet · #1')).toBe('#1')
    expect(g('Marta #2')).toBe('#1,#2')
    expect(g('Casa #1')).toBe('#1,#2')
    expect(g('Marta #9')).toBe('ninguno')
  })
  it('el cliente que se llama justo así gana, como en las demás acciones; el título solo se pregunta', () => {
    const l = [o('aaaaaa01', '#1', 'Clóset', 'j'), o('aaaaaa02', '#2', 'Cocina', 'jp'), o('aaaaaa03', '#3', 'Cocina integral', 'l'), o('aaaaaa04', '#4', 'Clóset', 'jp')]
    const n = new Map([['j', 'Juan'], ['jp', 'Juan Pérez'], ['l', 'Lupita Gómez']])
    const g = (ref: string, obras = l) => { const r = resolverObra(ref, obras, n); return r.ok === 'uno' ? r.item.folio : r.ok === 'varios' ? r.items.map((x) => x.folio).sort().join() : r.ok }
    for (const r of ['Juan', 'don juan', 'la obra de Juan', 'clóset de Juan', 'Juan clóset']) expect(g(r)).toBe('#1')
    expect(g('Juan Pérez')).toBe('#2,#4')
    expect(g('clóset de Juan Pérez')).toBe('#4')
    expect(g('Cocina')).toBe('#2,#3')
    // Dos obras del mismo Juan, o una que se titula como él: se pregunta.
    expect(g('Juan', [...l, o('aaaaaa05', '#5', 'Buró', 'j')])).toBe('#1,#5')
    expect(g('Juan', [...l, o('aaaaaa06', '#6', 'Juan', 'l')])).toBe('#1,#6')
  })
  it('sin nombres busca solo en el título', () => expect(resolverObra('cocina', obras)).toMatchObject({ ok: 'uno', item: { folio: '#12' } }))
})
