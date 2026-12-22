import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from '../data/business'
import { db } from '../data/db'
import type { SyncBackend } from './backend'
import { fetchWithTimeout, supabaseBackend } from './supabase'
import { connectBusiness, getSyncStatus, initSync, isInCloud, PHASE_TEXT, readyToShare, setRoundTimeoutForTests, setWriteDelayForTests, stopSyncForTests, syncNow } from './runner'
import type { Change } from './engine'
import { createContact, updateContact } from '../data/contacts'
import { linkKey } from './tables'

const session = { userId: 'u1', email: 'duena@example.com' }

function fakeBackend(hangFirstPush: boolean): SyncBackend & { pushes: number } {
  const b = {
    pushes: 0,
    getSession: async () => session,
    onSessionChange: () => undefined,
    signIn: async () => session,
    resendConfirmation: async () => undefined,
    signOut: async () => undefined,
    businessStatus: async () => 'member' as const,
    claimBusiness: async () => undefined,
    myBusinesses: async () => [],
    getCatalogPage: async () => null,
    setCatalogPage: async () => ({ slug: 'x', enabled: true }),
    push: async () => {
      b.pushes++
      if (hangFirstPush && b.pushes === 1) return new Promise<never>(() => undefined) // una petición que nunca contesta
      return []
    },
    pull: async () => [],
  }
  return b
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => {
  stopSyncForTests()
  setRoundTimeoutForTests(90_000)
  setWriteDelayForTests(2_000)
})

describe('sincronización colgada', () => {
  it('suelta la vuelta que no termina y la siguiente sincroniza normal', async () => {
    const biz = await createBusiness({ name: 'Muebles' }) // deja algo en la cola para que haya que subir
    await db.syncState.put({ key: linkKey(biz.id), value: { businessId: biz.id, ...session } })
    setRoundTimeoutForTests(400)
    const backend = fakeBackend(true)
    await initSync(backend)
    await syncNow()
    expect(getSyncStatus().phase).toBe('offline') // «Sin conexión», no «Sincronizando…» para siempre
    expect(getSyncStatus().lastProblem).toMatch(/^push:enviar-\d+: timeout/)
    await syncNow()
    expect(getSyncStatus().phase).toBe('idle')
    expect(backend.pushes).toBeGreaterThanOrEqual(2)
  })
})

describe('vuelta soltada', () => {
  it('una subida lenta se corta al soltar la vuelta: no llega después a pisar una edición más nueva', async () => {
    const biz = await createBusiness({ name: 'Muebles' })
    const c = await createContact(biz.id, 'customer', { name: 'v1' })
    await db.syncState.put({ key: linkKey(biz.id), value: { businessId: biz.id, ...session } })
    setRoundTimeoutForTests(60)
    setWriteDelayForTests(60_000)
    const cloud = new Map<string, unknown>()
    const save = (changes: Change[]) => { for (const x of changes) if ('row' in x) cloud.set(String(x.row.id), x.row.name) }
    let first = true
    const backend: SyncBackend = {
      ...fakeBackend(false),
      // El primer envío va lento y entra a los 600 ms, salvo que se corte la petición (como hace fetch).
      push: (_b, changes, signal) => {
        if (!first) return Promise.resolve(save(changes)).then(() => [])
        first = false
        return new Promise((resolve, reject) => {
          const t = setTimeout(() => { save(changes); resolve([]) }, 600)
          signal?.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason) })
        })
      },
    }
    await initSync(backend)
    // Una vuelta de la prueba anterior puede seguir en curso: se insiste hasta que sale el envío lento y se suelta.
    while (first) await syncNow()
    await updateContact(c.id, { name: 'v2' })
    while (cloud.get(c.id) !== 'v2') await syncNow()
    await new Promise((r) => setTimeout(r, 700))
    expect(cloud.get(c.id)).toBe('v2')
    expect((await db.contact.get(c.id))?.name).toBe('v2')
  })

  it('el tope es por paso: una vuelta larga que sí avanza no se suelta', async () => {
    const biz = await createBusiness({ name: 'Muebles' })
    await db.syncState.put({ key: linkKey(biz.id), value: { businessId: biz.id, ...session } })
    setRoundTimeoutForTests(300)
    const slow = () => new Promise<never[]>((r) => setTimeout(() => r([]), 180))
    await initSync({ ...fakeBackend(false), pull: slow, push: slow })
    await syncNow()
    expect(getSyncStatus().phase).toBe('idle')
  })
})

describe('conectar el negocio por primera vez', () => {
  it('si se corta al reclamar o en el primer envío, el reintento sube todo aunque no esté en la cola', async () => {
    const biz = await createBusiness({ name: 'Muebles' })
    const c = await createContact(biz.id, 'customer', { name: 'Ana' })
    await db.outbox.clear() // datos anteriores a la cola
    const cloud = new Set<string>()
    let claimed = false
    let fails = 2
    const backend: SyncBackend = {
      ...fakeBackend(false),
      businessStatus: async () => (claimed ? 'member' : 'unclaimed'),
      // El servidor lo reclama, pero la respuesta no llega.
      claimBusiness: async () => { claimed = true; fails--; throw new TypeError('Failed to fetch') },
      push: async (_b, changes) => {
        if (fails-- > 0) throw new TypeError('Failed to fetch')
        for (const x of changes) if ('row' in x) cloud.add(String(x.row.id))
        return []
      },
    }
    await initSync(backend)
    await expect(connectBusiness(biz.id)).rejects.toThrow('Failed to fetch')
    await expect(connectBusiness(biz.id)).rejects.toThrow('Failed to fetch')
    await connectBusiness(biz.id)
    expect([...cloud]).toEqual(expect.arrayContaining([biz.id, c.id]))
  })
})

describe('subir al guardar', () => {
  it('lo que se guarda sube a los pocos segundos, sin esperar al reloj de un minuto', async () => {
    const biz = await createBusiness({ name: 'Muebles' })
    await db.syncState.put({ key: linkKey(biz.id), value: { businessId: biz.id, ...session } })
    setWriteDelayForTests(30)
    const backend = fakeBackend(false)
    await initSync(backend)
    await syncNow()
    const before = backend.pushes
    await createContact(biz.id, 'customer', { name: 'Gilbert' })
    await new Promise((r) => setTimeout(r, 400))
    expect(backend.pushes).toBeGreaterThan(before)
    expect(getSyncStatus().pending).toBe(0)
  })
})

describe('fotos', () => {
  it('si las fotos fallan, los datos quedan «Al día» y el fallo se anota aparte', async () => {
    const biz = await createBusiness({ name: 'Muebles' })
    await db.syncState.put({ key: linkKey(biz.id), value: { businessId: biz.id, ...session } })
    await db.product.add({ id: 'p1', businessId: biz.id, name: 'Mesa', price: 100, cost: 0, stock: 0, photos: [new Blob(['x'])], createdAt: new Date().toISOString() } as never)
    const backend = {
      ...fakeBackend(false),
      photos: {
        upload: async () => {
          throw new Error('Failed to fetch')
        },
        download: async () => new Blob(),
        remove: async () => undefined,
      },
    }
    await initSync(backend)
    await syncNow()
    await syncNow()
    expect(getSyncStatus().phase).toBe('idle')
    expect(getSyncStatus().lastSyncAt).toBeTruthy()
    expect(getSyncStatus().photoProblem).toMatch(/Failed to fetch/)
  })
})

describe('enlaces para clientes', () => {
  it('no está listo hasta que la fila sube, y entonces ya se puede mandar', async () => {
    const biz = await createBusiness({ name: 'Muebles' })
    await db.syncState.put({ key: linkKey(biz.id), value: { businessId: biz.id, ...session } })
    await initSync(fakeBackend(false))
    await syncNow()
    await db.business.update(biz.id, { galleryToken: 'abc' })
    expect(await isInCloud(biz.id)).toBe(false)
    expect(await readyToShare(biz.id)).toBeUndefined()
    expect(await isInCloud(biz.id)).toBe(true)
  })

  it('sin señal o sin cuenta dice por qué, en vez de dar un enlace que no abre', async () => {
    const biz = await createBusiness({ name: 'Muebles' })
    await db.syncState.put({ key: linkKey(biz.id), value: { businessId: biz.id, ...session } })
    await initSync({ ...fakeBackend(false), push: async () => { throw new TypeError('Failed to fetch') } })
    await syncNow()
    expect((await readyToShare(biz.id))?.text).toMatch(/conexión/)
    stopSyncForTests()
    await initSync({ ...fakeBackend(false), getSession: async () => null })
    expect(await readyToShare(biz.id)).toMatchObject({ account: true })
  })
})

describe('sesión caducada', () => {
  it('con el negocio conectado y sin sesión, el estado tiene texto para avisarlo y la cola no se pierde', async () => {
    const biz = await createBusiness({ name: 'Muebles' })
    await db.syncState.put({ key: linkKey(biz.id), value: { businessId: biz.id, ...session } })
    await initSync({ ...fakeBackend(false), getSession: async () => null })
    const st = getSyncStatus()
    expect(st.phase).toBe('signed-out')
    expect(st.link?.businessId).toBe(biz.id)
    expect(PHASE_TEXT[st.phase]).toBe('Vuelve a entrar') // sin texto, la cabecera no pinta nada y nadie se entera
    expect(await db.outbox.count()).toBeGreaterThan(0)
  })
})

describe('fetchWithTimeout', () => {
  it('soltar la vuelta corta la petición real de subida y no la repite', async () => {
    const realFetch = globalThis.fetch
    const signals: AbortSignal[] = []
    globalThis.fetch = ((_: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        signals.push(init!.signal!)
        init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))
      })) as typeof fetch
    try {
      const ctrl = new AbortController()
      const sent = expect(supabaseBackend.push('b1', [], ctrl.signal)).rejects.toThrow(/timeout/)
      while (!signals.length) await new Promise((r) => setTimeout(r, 10))
      ctrl.abort(new Error('timeout: la vuelta se soltó'))
      await sent
      expect(signals).toHaveLength(1)
      expect(signals[0].aborted).toBe(true)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  it('corta una petición que no contesta', async () => {
    const realFetch = globalThis.fetch
    globalThis.fetch = ((_: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch
    try {
      await expect(fetchWithTimeout('https://example.invalid', {}, 20)).rejects.toThrow(/timeout/)
    } finally {
      globalThis.fetch = realFetch
    }
  })
})
