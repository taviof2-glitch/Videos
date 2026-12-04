// Hoja de visita: qué medir y qué revisar en casa del cliente según el tipo de mueble, para no regresar por un dato.
import { db } from './db'
import type { VisitSheet } from './types'

export type VisitField = { k: string; label: string; unit?: string }
export type VisitTemplate = { key: string; name: string; fields: VisitField[]; checks: string[] }

const f = (k: string, label: string, unit = 'cm'): VisitField => ({ k, label, unit })
const WALL: VisitField[] = [f('desplome', 'Desplome del muro', 'mm por metro'), f('piso', 'Desnivel del piso', 'mm por metro')]

export const VISIT_TEMPLATES: VisitTemplate[] = [
  { key: 'cocina', name: 'Cocina', fields: [f('largo1', 'Largo del muro principal'), f('largo2', 'Largo del segundo muro (si es en L)'), f('alto', 'Alto de piso a techo'), f('ventana', 'Altura a la que empieza la ventana'), f('agua', 'Toma de agua: distancia desde la esquina'), f('drenaje', 'Drenaje: distancia desde la esquina'), f('gas', 'Toma de gas: distancia desde la esquina'), f('estufa', 'Ancho de la estufa'), f('refri', 'Ancho y alto del refrigerador', ''), f('tarja', 'Medida de la tarja', ''), ...WALL],
    checks: ['Contactos y apagadores marcados en el croquis', 'Dónde va la campana y su salida', 'Boiler, tubos o registros que estorben', 'Tipo de cubierta que quiere', 'Color y jaladeras platicados', 'Fotos de cada muro', '¿Hay que quitar la cocina vieja?', 'Por dónde entra el mueble (puerta, escalera)'] },
  { key: 'closet', name: 'Closet o vestidor', fields: [f('ancho', 'Ancho del hueco (arriba, en medio y abajo)', ''), f('alto', 'Alto del hueco (izquierda y derecha)', ''), f('fondo', 'Fondo disponible'), f('zoclo', 'Alto del zoclo del cuarto'), f('puerta', 'Lo que abre la puerta del cuarto hacia el closet'), ...WALL],
    checks: ['Puertas: abatibles, corredizas o sin puertas', 'Qué guarda: vestidos largos, zapatos, maletas', 'Cuántos cajones y dónde', 'Contactos o apagadores dentro del hueco', 'Cornisa o trabe en el techo', 'Luz LED: de dónde se toma la corriente', 'Fotos del hueco', 'Por dónde entra el mueble'] },
  { key: 'bano', name: 'Mueble de baño', fields: [f('ancho', 'Ancho disponible'), f('fondo', 'Fondo disponible'), f('alto', 'Alto a la cubierta'), f('agua', 'Altura de las tomas de agua'), f('drenaje', 'Altura y centro del drenaje', ''), f('lavabo', 'Medida del lavabo u ovalín', ''), ...WALL],
    checks: ['Flotado o al piso', 'Lavabo: de sobreponer o de empotrar', 'Lleva espejo o botiquín', 'Material contra humedad platicado', 'Que no estorbe la puerta ni la regadera', 'Fotos'] },
  { key: 'tv', name: 'Mueble de TV o librero', fields: [f('ancho', 'Ancho del muro'), f('alto', 'Alto de piso a techo'), f('tele', 'Pulgadas de la tele'), f('contacto', 'Altura de contactos y salida de cable'), f('zoclo', 'Alto del zoclo'), ...WALL],
    checks: ['Tele colgada o sobre el mueble', 'Aparatos que guarda (consola, bocinas, módem)', 'Pasacables y ventilación', 'Luz LED y de dónde se conecta', 'Flotado: revisar de qué es el muro', 'Fotos'] },
  { key: 'recepcion', name: 'Recepción o mostrador', fields: [f('largo', 'Largo del frente'), f('retorno', 'Largo del retorno (si es en L)'), f('fondo', 'Fondo disponible'), f('alto', 'Alto de atención y de trabajo', ''), f('contacto', 'Dónde hay contactos y red'), ...WALL],
    checks: ['Cajoneras: cuántas y de qué lado', 'Lleva logo o panel de pared', 'Luz LED y lambrín', 'Por dónde pasan los cables de la computadora', 'Horario para instalar sin estorbar', 'Fotos'] },
  { key: 'general', name: 'Otro mueble', fields: [f('ancho', 'Ancho'), f('alto', 'Alto'), f('fondo', 'Fondo'), ...WALL], checks: ['Para qué lo va a usar', 'Color y acabado', 'Contactos o tubos que estorben', 'Fotos del espacio', 'Por dónde entra el mueble'] },
]

export const visitTemplate = (key: string) => VISIT_TEMPLATES.find((t) => t.key === key) ?? VISIT_TEMPLATES[VISIT_TEMPLATES.length - 1]

/** Grados de inclinación a milímetros por metro (para anotar el desplome). */
export const mmPerMeter = (deg: number) => Math.round(Math.tan((Math.abs(deg) * Math.PI) / 180) * 1000)

export function visitText(v: VisitSheet, customer = ''): string {
  const t = visitTemplate(v.kind)
  const lines = [`*Visita: ${t.name}${customer ? ` · ${customer}` : ''}*`]
  for (const fd of t.fields) if (v.values[fd.k]?.trim()) lines.push(`${fd.label}: ${v.values[fd.k].trim()}${fd.unit ? ` ${fd.unit}` : ''}`)
  const missing = t.checks.filter((c) => !v.checks.includes(c))
  if (v.checks.length) lines.push(`Revisado: ${v.checks.join('; ')}.`)
  if (missing.length) lines.push(`Falta revisar: ${missing.join('; ')}.`)
  if (v.note?.trim()) lines.push(`Notas: ${v.note.trim()}`)
  return lines.join('\n')
}

export async function saveVisit(quoteId: string, v: VisitSheet | undefined): Promise<void> {
  const q = await db.quote.get(quoteId)
  if (!q || q.deletedAt) throw new Error('La cotización ya no existe')
  await db.quote.update(quoteId, { visit: v, updatedAt: new Date().toISOString() })
}
