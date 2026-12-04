import { useLiveQuery } from 'dexie-react-hooks'
import { listDocs, type DocKind } from '../data/docs'

/** Los guardados de un tipo (planos, diseños…), al día con lo que llega del otro teléfono. `undefined` mientras carga. */
export function useDocsRaw<T>(businessId: string, kind: DocKind): T[] | undefined {
  return useLiveQuery(() => listDocs<T>(businessId, kind), [businessId, kind])
}
const EMPTY: never[] = []
export function useDocs<T>(businessId: string, kind: DocKind): T[] {
  return useDocsRaw<T>(businessId, kind) ?? (EMPTY as T[])
}
