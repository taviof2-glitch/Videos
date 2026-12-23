import { Suspense, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { BuyLine } from '../data/purchaseList'
import type { Business } from '../data/types'
import { useCan } from '../ui/actor'
import { lazyPage } from '../ui/lazyPage'
import ShoppingList from '../ui/ShoppingList'

const NeedsPanel = lazyPage(() => import('../ui/NeedsPanel'))

/**
 * Qué comprar: «Lo que yo apunté» (abre al instante, sin esperar cuentas) y «Lo que falta según las obras».
 * `?apuntar=1` abre con el cursor listo; `?tab=` (material, obras o comprar) pone primero lo de las obras.
 * Quien no tiene permiso de inventario usa la lista, sin el cálculo ni sus precios.
 */
export default function MaterialNeeds({ business }: { business: Business }) {
  const [params] = useSearchParams()
  const can = useCan()
  const [calc, setCalc] = useState<BuyLine[]>()
  const asked = params.get('tab')
  const list = <ShoppingList key="lista" business={business} calc={calc} autoFocus={params.has('apuntar')} />
  const needs = can('inventory') && <Suspense key="obras" fallback={<p className="loading">Calculando lo de las obras…</p>}><NeedsPanel business={business} asked={asked} onBuy={setCalc} /></Suspense>
  return (
    <>
      <h1>Qué comprar</h1>
      {asked ? [needs, list] : [list, needs]}
    </>
  )
}
