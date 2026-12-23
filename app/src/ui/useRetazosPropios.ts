import { useCallback, useEffect, useState } from 'react'
import { retazosPropios } from '../data/sobrantes'
import type { Business, Offcut } from '../data/types'

/** Dice si un retazo es de esa misma obra: son los sobrantes de sus propias hojas y no se le ofrecen. */
export function useRetazosPropios(business: Business, jobId: string | undefined): (o: Offcut) => boolean {
  const [suyos, setSuyos] = useState<{ de: string; ids: Set<string> }>()
  useEffect(() => {
    if (!jobId || !business.offcuts?.length) return
    let vivo = true
    void retazosPropios(business.id, jobId).then((ids) => { if (vivo) setSuyos({ de: jobId, ids }) }).catch(() => {})
    return () => { vivo = false }
  }, [business, jobId])
  return useCallback((o) => !!jobId && (o.job === jobId || (suyos?.de === jobId && suyos.ids.has(o.id))), [jobId, suyos])
}
