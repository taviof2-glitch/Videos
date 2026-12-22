// Cálculos sueltos sobre una obra, sin base de datos: los usan ventas, cotizaciones, obras y la sincronización.
import type { QuoteJob } from './types'

/** Con qué se reconoce una obra en los dos teléfonos: cuándo empezó. Al quitarla se apunta esto en `jobRemoved`. */
export const jobKey = (job: QuoteJob): string => job.startedAt ?? ''

/** Se deshizo su cobro: sin la marca de pagada y, si estaba «Liquidada», de regreso en «Instalado», para que vuelva a salir por cobrar. */
export function unsettled(job: QuoteJob): QuoteJob {
  const { paid: _p, ...rest } = job
  return rest.stage === 'liquidado' ? { ...rest, stage: 'instalado', stageAt: rest.deliveredAt ?? rest.stageAt } : rest
}
