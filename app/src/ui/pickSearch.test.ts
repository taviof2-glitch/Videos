import { expect, it } from 'vitest'
import { buscaIgual, searchPicks, type PickItem } from './pickSearch'

const p = (n: string, g = 'Otros', alias?: string): PickItem => ({ v: n, n, g, tag: '', alias })

it('primero el nombre exacto, luego los que empiezan igual, y al final los que solo coinciden por grupo', () => {
  const list = [p('Buró', 'Cama'), p('Base de cama'), p('Camarote'), p('Repisa', 'Otros', 'para la cama'), p('Cama')]
  expect(searchPicks(list, 'cama').map((i) => i.n)).toEqual(['Cama', 'Camarote', 'Base de cama', 'Repisa', 'Buró'])
})

it('como se dice en el taller: palabras de más, terminaciones y, si nada lleva todo, lo que se parece', () => {
  const list = [p('Ropero'), p('Clóset con puertas corredizas', 'Clósets'), p('Mueble de TV flotante', 'Muebles de TV', 'tele'), p('Buró')], de = (q: string) => searchPicks(list, q).map((i) => i.n)
  expect(de('ropero grande')).toEqual(['Ropero'])
  expect(de('closet corredizo')).toEqual(['Clóset con puertas corredizas'])
  expect(de('mueble para tele')).toEqual(['Mueble de TV flotante'])
  expect(de('ropero con espejo')).toEqual(['Ropero'])
  expect(buscaIgual(list, 'ropero con espejo')).toEqual([])
  expect(de('xyz')).toEqual([])
})

it('sin acentos ni mayúsculas, sin repetir y sin lo que no coincide', () => {
  expect(searchPicks([p('Clóset'), p('Clóset'), p('Mesa')], 'CLOSET').map((i) => i.n)).toEqual(['Clóset'])
})
