// Temporal: prueba de la lectura de planos (se borra después).
import { readPlan, type PlanBody } from './plan.js'

export async function POST(request: Request): Promise<Response> {
  const key = process.env.DIAG_KEY
  if (!key || request.headers.get('x-diag') !== key) return new Response('no', { status: 404 })
  return readPlan((await request.json()) as PlanBody)
}
