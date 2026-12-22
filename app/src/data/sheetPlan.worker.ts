// Trabajo de fondo del acomodo: hace la búsqueda sin trabar la pantalla (lo llama `improvePlan` en sheetPlan.ts).
import { candidateSteps, drain, type SearchJob } from './cutSearch'

const me = self as unknown as { onmessage: ((e: MessageEvent<{ job: SearchJob; maxMs: number }>) => void) | null; postMessage: (x: unknown) => void }
me.onmessage = (e) => {
  // Primero avisa que sí arrancó: si la página no deja usar trabajos de fondo, quien llama lo hace por pedacitos.
  me.postMessage('listo')
  me.postMessage(drain(candidateSteps(e.data.job), e.data.maxMs))
}
