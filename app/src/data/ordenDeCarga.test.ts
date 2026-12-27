import { expect, it, vi } from 'vitest'

// Los módulos de muebles se necesitan entre sí: cada pantalla empieza por uno distinto y con cualquiera debe cargar.
it('cualquier módulo se puede cargar primero', async () => {
  const todos = import.meta.glob(['./*.ts', './toDesign/*.ts', '!./**/*.test.ts', '!./**/*.testutil.ts', '!./*.worker.ts']), mal: string[] = []
  for (const [f, carga] of Object.entries(todos)) { vi.resetModules(); try { await carga() } catch (e) { mal.push(`${f}: ${(e as Error).message}`) } }
  expect(mal).toEqual([])
}, 60000)
