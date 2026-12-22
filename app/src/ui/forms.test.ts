import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from '../data/business'
import { listContacts } from '../data/contacts'
import { db } from '../data/db'
import { NEW_OPTION, explicar, resolveContactId } from './forms'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('resolveContactId', () => {
  it('avisa del contacto creado para que un reintento no lo duplique', async () => {
    const b = await createBusiness({ name: 'Muebles' })
    let selected = NEW_OPTION
    const first = await resolveContactId(b.id, 'customer', selected, 'María López', (id) => (selected = id))
    expect(selected).toBe(first)
    // El formulario falló después y la persona reintenta: ahora el select ya apunta al contacto creado.
    const second = await resolveContactId(b.id, 'customer', selected, 'María López', (id) => (selected = id))
    expect(second).toBe(first)
    expect(await listContacts(b.id, 'customer')).toHaveLength(1)
  })
  it('sin nombre no crea nada y un id existente pasa tal cual', async () => {
    const b = await createBusiness({ name: 'Muebles' })
    expect(await resolveContactId(b.id, 'supplier', NEW_OPTION, '  ')).toBe('')
    expect(await resolveContactId(b.id, 'supplier', 'abc', 'x')).toBe('abc')
    expect(await listContacts(b.id, 'supplier')).toHaveLength(0)
  })
})

describe('explicar', () => {
  const named = (name: string, message = 'x', inner?: unknown) => Object.assign(new Error(message), { name, ...(inner ? { inner } : {}) })
  it('usa el mensaje propio de la app y traduce lo demás a qué hacer', () => {
    expect(explicar(new Error('Pon el nombre'), 'guardar')).toBe('Pon el nombre')
    expect(explicar(named('QuotaExceededError'), 'guardar la foto')).toBe('No se pudo guardar la foto. El teléfono ya no tiene espacio: borra fotos viejas de las obras.')
    expect(explicar(named('AbortError', 'Transaction aborted', { name: 'QuotaExceededError' }), 'guardar')).toContain('ya no tiene espacio')
    expect(explicar(new TypeError('Failed to fetch'), 'crear el enlace')).toBe('No se pudo crear el enlace. Revisa tu internet y vuelve a intentar.')
    expect(explicar(new TypeError('x is undefined'), 'guardar')).toMatch(/^No se pudo guardar\. Vuelve a intentar/)
    expect(explicar(undefined, 'guardar')).toMatch(/^No se pudo guardar\./)
  })
})
