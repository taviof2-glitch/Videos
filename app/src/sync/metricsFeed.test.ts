// api/galeria?metricas=: lo que contesta al gadget del celular.
import { afterEach, expect, it, vi } from 'vitest'
import galeria from '../../api/galeria'

const TOKEN = 'a'.repeat(43)
async function get(metricas: string, answer: { status?: number; body?: unknown } | Error) {
  const f = vi.fn(async (_u: string, _i: { body: string }) => {
    if (answer instanceof Error) throw answer
    return { ok: (answer.status ?? 200) < 400, json: async () => answer.body }
  })
  vi.stubGlobal('fetch', f)
  const headers: Record<string, string> = {}
  const out = { code: 0, body: '', headers, fetch: f }
  const res = { status: (n: number) => ((out.code = n), res), setHeader: (k: string, v: string) => void (headers[k.toLowerCase()] = v), send: (b: string) => void (out.body = b) }
  await galeria({ query: { metricas } } as never, res as never)
  return out
}
afterEach(() => vi.unstubAllGlobals())

it('entrega los totales sin caché y sin poner el enlace en la dirección', async () => {
  const r = await get(TOKEN, { body: { vendido: 100 } })
  expect([r.code, JSON.parse(r.body)]).toEqual([200, { vendido: 100 }])
  expect(r.headers).toMatchObject({ 'cache-control': 'private, no-store', 'content-type': 'application/json; charset=utf-8' })
  expect(r.fetch.mock.calls[0][0]).not.toContain(TOKEN)
  expect(JSON.parse(r.fetch.mock.calls[0][1].body)).toEqual({ p_token: TOKEN })
})
it('malo o quitado: 404; con la nube caída: 503', async () => {
  const bad = await get('corto', { body: null })
  expect(bad.fetch).not.toHaveBeenCalled()
  expect([bad.code, (await get(TOKEN, { body: null })).code, (await get(TOKEN, { status: 500 })).code, (await get(TOKEN, new Error('red'))).code]).toEqual([404, 404, 503, 503])
})
