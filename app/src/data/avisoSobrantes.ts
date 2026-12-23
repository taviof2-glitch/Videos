// El aviso de «2 retazos guardados en Mis retazos». Va aparte de sobrantes.ts (que trae todo el cotizador) porque se pinta desde
// que abre la app.

/** Qué pasó con los retazos al marcar o cambiar de etapa. `guardados` y `quitados`: sobrantes; `usados`: retazos que ya se cortaron. */
export type SobraAviso = { jobId: string; hojas: string[]; guardados: number; quitados: number; usados: number; /** Ids de los guardados: los que quita «Deshacer». */ nuevos: string[] }

let ultimo: SobraAviso | undefined
const oyen = new Set<() => void>()
export const avisoSobrantes = () => ultimo
export function oyeSobrantes(fn: () => void): () => void { oyen.add(fn); return () => { oyen.delete(fn) } }
export function avisaSobrantes(a: SobraAviso | undefined) { ultimo = a; for (const f of oyen) f() }
const n = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`
export function sobrasText(a: SobraAviso): string {
  return [
    a.guardados ? `${n(a.guardados, 'retazo guardado', 'retazos guardados')} en Mis retazos.` : '',
    a.usados ? `${a.usados === 1 ? 'El retazo que cortaste ya salió' : `Los ${a.usados} retazos que cortaste ya salieron`} de Mis retazos.` : '',
    a.quitados ? `${a.quitados === 1 ? 'Se quitó 1 retazo' : `Se quitaron ${a.quitados} retazos`} de Mis retazos porque ese corte ya no está marcado.` : '',
  ].filter(Boolean).join(' ')
}
