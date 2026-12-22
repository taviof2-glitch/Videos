// Llamadas con tiempo límite. Sin dependencias: lo usan las pantallas (facturar, avisos) y la conexión con la nube.

/** Tiempo máximo de una llamada al servidor: con mala señal (o al volver de segundo plano) una petición puede quedarse colgada para siempre. */
const REQUEST_TIMEOUT_MS = 30_000

export function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, ms = REQUEST_TIMEOUT_MS): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(new Error('timeout: el servidor no respondió a tiempo')), ms)
  const outer = init.signal
  if (outer) {
    if (outer.aborted) ctrl.abort(outer.reason)
    else outer.addEventListener('abort', () => ctrl.abort(outer.reason), { once: true })
  }
  return fetch(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(timer))
}

/** La llamada se cortó por tiempo o no hubo red (no es una respuesta del servidor). */
export const noAnswer = (e: unknown) => e instanceof Error && (/^timeout/.test(e.message) || e.name === 'AbortError' || e instanceof TypeError)
