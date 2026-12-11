// Apartados del mes: de lo que ya entró, cuánto separar para impuestos, gastos del taller y tu sueldo, y qué queda libre.
import { estimateTaxes, type TaxSettings } from './taxes'

export type Aside = { name: string; cents: number; hint: string }
export type AsidePlan = { rows: Aside[]; freeCents: number; shortCents: number }

/** `sueldo` y `gastos` vienen de «Mis costos» (pesos al mes). Los impuestos salen del estimado del mes. */
export function setAside(incomeCents: number, expenseCents: number, tax: TaxSettings, sueldoPesos: number, gastosPesos: number): AsidePlan {
  const taxes = tax.regime === 'ninguno' ? 0 : Math.max(0, estimateTaxes(tax, incomeCents, expenseCents).totalCents)
  const rows: Aside[] = [
    { name: 'Impuestos', cents: taxes, hint: tax.regime === 'ninguno' ? 'No tienes régimen puesto' : 'Estimado con lo que va del mes' },
    { name: 'Gastos del taller', cents: Math.round(Math.max(0, gastosPesos) * 100), hint: 'Renta, luz y fijos de «Mis costos»' },
    { name: 'Tu sueldo', cents: Math.round(Math.max(0, sueldoPesos) * 100), hint: 'El sueldo que te pusiste en «Mis costos»' },
  ]
  const left = incomeCents - expenseCents - rows.reduce((s, r) => s + r.cents, 0)
  // Los gastos fijos ya pagados este mes están dentro de `expenseCents`: no se restan dos veces.
  const fixedPaid = Math.min(rows[1].cents, expenseCents)
  const free = left + fixedPaid
  return { rows, freeCents: Math.max(0, free), shortCents: Math.max(0, -free) }
}
