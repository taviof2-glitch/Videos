import { describe, expect, it } from 'vitest'
import type { BPiece } from '../../data/bases'
import { newMaterial, newPiece } from '../../data/cutProject'
import { readPieces } from '../../data/piecesReader'
import { DEFAULT_CONFIG as cfg } from '../../data/quoter'
import { materialesDeMueble, materialLeido, tablasDe } from './materiales'

const pega = (texto: string) => {
  const base = newMaterial(cfg, 'Melamina blanca'), mats = [base]
  return readPieces(texto, { unidad: 'mm' }).piezas.map((p) => { const m = p.material ? materialLeido(p.material, mats, base, cfg, p.fondo) : base; if (!mats.includes(m)) mats.push(m); return [p.n, m.name, m.esp] })
}
describe('a qué material va cada pieza pegada', () => {
  it('cada color en el suyo: el que falta se crea, nunca se mete callado en otro', () => {
    expect(pega('Melamina blanca:\n720 560 2 lateral\nMelamina roble:\n700 400 2 puerta\n600 300 1 repisa')).toEqual([['lateral', 'Melamina blanca', 15], ['puerta', 'Melamina roble', 15], ['repisa', 'Melamina roble', 15]].map(([n, m, e]) => [String(n).replace(/^./, (c) => c.toUpperCase()), m, e]))
  })
  it('«Fondo» solo en un renglón cambia de material, no se queda con el de arriba', () => {
    for (const f of ['Fondo', 'Fondos:', 'Respaldo']) expect(pega(`Melamina blanca\n720 560 2 lateral\n${f}\n700 500 1 trasera`).map((x) => x[2]), f).toEqual([15, 3])
  })
  it.each(['Fondo mdf', 'Fondos mdf', 'Fondo de mdf', 'Fondos (mdf)', 'Fondos de cajón en mdf', 'Fondo\nMDF', 'Fdo mdf', 'Fondo fibracel', 'Fondito'])('«%s», sin grueso, es el de 3 mm; lo demás sigue en su tablero', (t) => {
    expect(pega(`${t}\n1 pza 900x720\n2 lados 720x560`).map((x) => x.slice(1))).toEqual([['Fondo MDF', 3], ['Melamina blanca', 15]])
  })
  it('fondo de triplay sin grueso: 3 mm con su nombre; con grueso o de melamina, el que dice', () => {
    for (const t of ['Fondo triplay\n1 pza 900x720', 'Fondos de triplay\n1 pza 900x720', '1 fondo 900x720 triplay']) expect(pega(t).map((x) => x.slice(1)), t).toEqual([['Triplay 3 mm', 3]])
    expect(pega('1 fondo 900x720 mdf\n2 laterales 720x560 mdf').map((x) => x.slice(1))).toEqual([['Fondo MDF', 3], ['MDF', 15]])
    expect(pega('Fondo mdf 18 mm\n1 pza 900x720')[0].slice(1)).toEqual(['MDF', 18])
    expect(pega('Fondo melamina blanca\n1 pza 900x720')[0].slice(1)).toEqual(['Melamina blanca', 15])
  })
  it('entiende el grueso y reconoce el que ya está', () => {
    const a = newMaterial(cfg, 'Melamina blanca'), b = { ...newMaterial(cfg, 'Melamina roble'), esp: 18 }
    expect(materialLeido('roble', [a, b], a, cfg)).toBe(b)
    expect(materialLeido('melamina blanco', [a, b], a, cfg)).toBe(a)
    expect(materialLeido('melamina', [a, b], b, cfg)).toBe(b)
    expect(materialLeido('mdf3', [a, b], a, cfg).esp).toBe(3)
    expect(materialLeido('MDF 18 mm', [a, b], a, cfg)).toMatchObject({ name: 'MDF', esp: 18 })
  })
  it('«1 fondo 700x500» es una pieza que se llama Fondo', () => {
    expect(readPieces('1 fondo 700x500', { unidad: 'mm' }).piezas).toMatchObject([{ n: 'Fondo', l: 700, a: 500, q: 1 }])
    expect(readPieces('1 fondo 700x500', { unidad: 'mm' }).piezas[0].duda).toBeUndefined()
  })
})
describe('un mueble o una obra en la Lista de cortes', () => {
  const pcs: BPiece[] = [{ n: 'Lateral', l: 700, a: 400, q: 2, e: '----', mat: { t: 'melamina', esp: 15 } }, { n: 'Tapa', l: 900, a: 500, q: 1, e: '----', mat: { t: 'madera', esp: 18, veta: true }, giro: 'cruz' }, { n: 'Fondo', l: 700, a: 600, q: 1, e: '----', mdf: true }]
  it('cada tablero con su grueso, su veta y el giro de sus piezas', () => {
    const x = materialesDeMueble(pcs, { mats: [newMaterial(cfg)], pieces: [] }, cfg, { nueva: true, color: 'Nogal' }), de = (i: number) => x.mats.find((m) => m.id === x.pieces[i].materialId)!
    expect([0, 1, 2].map((i) => [de(i).name, de(i).esp, de(i).veta])).toEqual([['Melamina Nogal', 15, false], ['Madera', 18, true], ['Fondo MDF', 3, false]])
    expect(x.pieces[1].giro).toBe('cruz')
    // De regreso a la obra son los mismos tableros.
    expect([...tablasDe(x.mats).values()].map((t) => `${t.t}|${t.esp}`)).toEqual(['melamina|15', 'madera|18'])
  })
  it('una obra con veta no entra a un material sin veta que ya tiene piezas', () => {
    const m = newMaterial(cfg), x = materialesDeMueble([{ ...pcs[0] }], { mats: [m], pieces: [newPiece(m.id, { l: 500, a: 300 })] }, cfg, { veta: true })
    expect(x.pieces[0].materialId).not.toBe(m.id)
    expect(x.mats.find((y) => y.id === x.pieces[0].materialId)!.veta).toBe(true)
    // Y el de casa, sin decir nada de veta, sí va con el que se está usando.
    expect(materialesDeMueble([{ n: 'A', l: 500, a: 300, q: 1, e: '----' }], { mats: [m], pieces: [newPiece(m.id, { l: 500, a: 300 })] }, cfg).pieces[0].materialId).toBe(m.id)
  })
  it('dos materiales con el mismo nombre y grueso no se juntan', () => {
    expect(new Set([...tablasDe([newMaterial(cfg), newMaterial(cfg)]).values()].map((t) => t.t)).size).toBe(2)
  })
})

describe('lo que dice el título de un grupo', () => {
  const blanca = { ...newMaterial(cfg), name: 'Melamina blanca' }, fondo = { ...newMaterial(cfg), name: 'Fondo MDF', esp: 3 }
  it('«Triplay 6 mm» no se va al MDF de 3 mm', () => {
    const m = materialLeido('Triplay 6 mm', [blanca, fondo], blanca, cfg)
    expect([m.name, m.esp, m.id === fondo.id]).toEqual(['Triplay', 6, false])
    expect(materialLeido('Fondo', [blanca, fondo], blanca, cfg).id).toBe(fondo.id)
    expect(materialLeido('MDF 3 mm', [blanca, fondo], blanca, cfg).id).toBe(fondo.id)
  })
  it('«MDF 18» de una tabla es de 18 mm, y el título lo encuentra después', () => {
    const mats = [blanca, fondo], a = materialLeido('MDF 18', mats, blanca, cfg)
    expect([a.name, a.esp]).toEqual(['MDF', 18])
    const lista = [...mats, a], [p] = readPieces('MDF 18\n2 laterales 720x560', { unidad: 'mm', materiales: lista.map((m) => m.name) }).piezas
    expect(materialLeido(p.material!, lista, blanca, cfg)).toBe(a)
    expect(materialLeido('Color 18', mats, blanca, cfg)).toMatchObject({ name: 'Color 18', esp: 15 })
  })
  it('uno que ya se llama «MDF 18», aunque esté guardado con 15 mm, es ese', () => {
    const viejo = { ...newMaterial(cfg), name: 'MDF 18', esp: 15 }, mats = [blanca, viejo]
    for (const t of ['MDF 18', 'MDF 18 mm', 'MDF18', '18 mm MDF']) { const [p] = readPieces(`${t}\n2 laterales 720x560`, { unidad: 'mm', materiales: mats.map((m) => m.name) }).piezas; expect(materialLeido(p.material!, mats, blanca, cfg), t).toBe(viejo) }
  })
  it('el nombre exacto de la lista manda', () => {
    const cedro = { ...newMaterial(cfg), name: 'Respaldo cedro', esp: 18 }
    expect(materialLeido('respaldo cedro', [blanca, fondo, cedro], blanca, cfg).id).toBe(cedro.id)
  })
})
describe('con veta y liso del mismo material en la Lista de cortes', () => {
  it('son dos materiales con nombre claro, y de regreso a la obra siguen aparte', () => {
    const ps: BPiece[] = [{ n: 'A', l: 700, a: 400, q: 1, e: '----', mat: { t: 'melamina', esp: 15 } }, { n: 'B', l: 700, a: 400, q: 1, e: '----', mat: { t: 'melamina', esp: 15, veta: true, aparte: true } }]
    const x = materialesDeMueble(ps, { mats: [newMaterial(cfg)], pieces: [] }, cfg, { nueva: true }), de = x.pieces.map((p) => x.mats.find((m) => m.id === p.materialId)!)
    expect(de.map((m) => m.veta)).toEqual([false, true])
    expect(de[1].name).toBe('Melamina con veta')
    expect(de[0].name).not.toBe(de[1].name)
    expect([...tablasDe(x.mats).values()].map((t) => [t.t, t.esp, !!t.aparte])).toEqual([['melamina', 15, false], ['melamina', 15, true]])
  })
})
