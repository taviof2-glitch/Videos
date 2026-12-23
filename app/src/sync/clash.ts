// Aviso de «dos teléfonos cambiaron lo mismo»: aparte del motor para que la pantalla no cargue toda la sincronización.
export const CLASH_KEY = 'houselite-choques'
export type Clash = { what: string; name: string; at: number; /** Se quedó lo del otro teléfono. */ theirs?: boolean; /** Quedaron los dos: así se llama el de este teléfono. */ copia?: string }
