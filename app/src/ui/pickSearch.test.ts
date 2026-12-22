import { expect, it } from 'vitest'
import { searchPicks, type PickItem } from './pickSearch'

const p = (n: string, g = 'Otros', alias?: string): PickItem => ({ v: n, n, g, tag: '', alias })

it('primero el nombre exacto, luego los que empiezan igual, y al final los que solo coinciden por grupo', () => {
  const list = [p('Buró', 'Cama'), p('Base de cama'), p('Camarote'), p('Repisa', 'Otros', 'para la cama'), p('Cama')]
  expect(searchPicks(list, 'cama').map((i) => i.n)).toEqual(['Cama', 'Camarote', 'Base de cama', 'Repisa', 'Buró'])
})

it('sin acentos ni mayúsculas, sin repetir y sin lo que no coincide', () => {
  expect(searchPicks([p('Clóset'), p('Clóset'), p('Mesa')], 'CLOSET').map((i) => i.n)).toEqual(['Clóset'])
})
