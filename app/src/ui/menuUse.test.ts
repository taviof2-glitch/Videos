import { describe, expect, it } from 'vitest'
import { topMenu } from './menuUse'

const tos = (xs: ReturnType<typeof topMenu>) => xs.map((x) => x.it.to)

describe('lo que más usas', () => {
  const fill = ['/material-necesario', '/cotizaciones', '/plan', '/agenda']
  it('sin uso todavía sale lo de fábrica, en su orden', () => {
    expect(tos(topMenu({}, { allowed: () => true, count: 3, fill }))).toEqual(['/material-necesario', '/cotizaciones', '/plan'])
  })
  it('lo usado va primero, sin repetir ni pasarse, y respeta permisos y lo que ya tiene botón', () => {
    const used = { '/agenda': 5, '/corte': 9, '/obras': 20, '/galeria': 1 }
    expect(tos(topMenu(used, { allowed: () => true, count: 4, fill, skip: ['/obras'] }))).toEqual(['/corte', '/agenda', '/material-necesario', '/cotizaciones'])
    expect(tos(topMenu(used, { allowed: (it) => it.need === undefined, count: 2, fill: ['/material', '/cotizaciones'], skip: ['/obras'] }))).toEqual(['/agenda', '/cotizaciones'])
  })
})
