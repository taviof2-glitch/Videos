// Hoja de visita: qué medir y qué revisar en casa del cliente según el tipo de mueble, para no regresar por un dato.
import { db } from './db'
import type { VisitSheet } from './types'

/**
 * Un dato que se anota. Con `unit: 'cm'` es una medida (se lee en cm, metros o milímetros); con otra unidad o sin unidad es texto.
 * `rango`: lo normal en mm, para entender lo escrito y avisar si se ve raro. `mas`: no es de las de siempre, va escondida hasta que
 * se pide. `viejo`: así se guardaba antes; ya no se pregunta, pero lo guardado se sigue viendo.
 */
export type VisitField = { k: string; label: string; unit?: string; rango?: [number, number]; normal?: number; mas?: boolean; viejo?: boolean; opciones?: string[] }
/** `glyph`: su dibujo. `corto`: como se llama cada pieza («Puerta 1»). */
export type VisitTemplate = { key: string; name: string; corto: string; glyph: string; fields: VisitField[]; checks: string[] }

const f = (k: string, label: string, unit = 'cm'): VisitField => ({ k, label, unit })
/** Una medida con lo normal de ese campo (cm) y, si hay, la de siempre. */
const m = (k: string, label: string, min: number, max: number, normal?: number): VisitField => ({ k, label, unit: 'cm', rango: [min * 10, max * 10], ...(normal && { normal: normal * 10 }) })
const mas = (...x: VisitField[]): VisitField[] => x.map((y) => ({ ...y, mas: true }))
const viejo = (x: VisitField): VisitField => ({ ...x, viejo: true })
const WALL: VisitField[] = mas(f('desplome', 'Desplome del muro', 'mm por metro'), f('piso', 'Desnivel del piso', 'mm por metro'))
export const MM_POR_METRO = 'mm por metro'

export const VISIT_TEMPLATES: VisitTemplate[] = [
  { key: 'puerta', name: 'Puerta', corto: 'Puerta', glyph: 'puerta', fields: [m('ancho', 'Ancho', 50, 240, 80), m('alto', 'Alto', 180, 300, 210), m('grueso', 'Grueso del muro', 7, 45, 15), m('muro', 'Ancho del muro', 60, 1000, 300),
    { k: 'abre', label: 'Hacia dónde abre', opciones: ['Adentro, izquierda', 'Adentro, derecha', 'Afuera, izquierda', 'Afuera, derecha', 'Corrediza'] },
    ...mas(m('altoMuro', 'Alto del muro', 180, 500, 240), m('hueco', 'Ancho del hueco sin marco', 50, 260, 86)), ...WALL],
    checks: ['El hueco está a escuadra', '¿Lleva marco y chambranas nuevas?', '¿Hay que quitar la puerta vieja?', 'Contactos o apagadores junto a la puerta', 'Chapa y color platicados', 'El piso ya está terminado', 'Fotos'] },
  { key: 'closet', name: 'Clóset o vestidor', corto: 'Clóset', glyph: 'closet', fields: [m('anchoArr', 'Ancho arriba', 60, 700, 240), m('anchoMed', 'Ancho en medio', 60, 700, 240), m('anchoAba', 'Ancho abajo', 60, 700, 240), m('altoIzq', 'Alto izquierda', 180, 400, 240), m('altoDer', 'Alto derecha', 180, 400, 240), m('fondo', 'Fondo', 30, 120, 60), m('zoclo', 'Alto del zoclo', 4, 20, 8),
    viejo(f('ancho', 'Ancho del hueco (arriba, en medio y abajo)', '')), viejo(f('alto', 'Alto del hueco (izquierda y derecha)', '')), ...mas(m('puerta', 'Lo que abre la puerta del cuarto hacia el clóset', 50, 120, 80)), ...WALL],
    checks: ['Puertas: abatibles, corredizas o sin puertas', 'Qué guarda: vestidos largos, zapatos, maletas', 'Cuántos cajones y dónde', 'Contactos o apagadores dentro del hueco', 'Cornisa o trabe en el techo', 'Luz LED: de dónde se toma la corriente', 'Fotos del hueco', 'Por dónde entra el mueble'] },
  { key: 'cocina', name: 'Cocina', corto: 'Cocina', glyph: 'cocina', fields: [m('largo1', 'Largo del muro principal', 100, 900, 300), m('largo2', 'Largo del segundo muro', 60, 900, 200), m('largo3', 'Largo del tercer muro', 60, 900, 200), m('alto', 'Alto de piso a techo', 200, 500, 240), m('ventana', 'Altura a la que empieza la ventana', 70, 200, 110), m('agua', 'Toma de agua: desde la esquina', 5, 800, 100), m('drenaje', 'Drenaje: desde la esquina', 5, 800, 100), m('gas', 'Toma de gas: desde la esquina', 5, 800, 100), m('estufa', 'Ancho de la estufa', 45, 125, 76),
    f('refri', 'Ancho y alto del refrigerador', ''), f('tarja', 'Medida de la tarja', ''), ...WALL],
    checks: ['Contactos y apagadores marcados en el croquis', 'Dónde va la campana y su salida', 'Boiler, tubos o registros que estorben', 'Tipo de cubierta que quiere', 'Color y jaladeras platicados', 'Fotos de cada muro', '¿Hay que quitar la cocina vieja?', 'Por dónde entra el mueble (puerta, escalera)'] },
  { key: 'bano', name: 'Mueble de baño', corto: 'Baño', glyph: 'bano', fields: [m('ancho', 'Ancho disponible', 35, 400, 90), m('fondo', 'Fondo disponible', 25, 70, 50), m('alto', 'Alto a la cubierta', 71, 110, 85), m('agua', 'Altura de las tomas de agua', 30, 120, 55), f('drenaje', 'Altura y centro del drenaje', ''), f('lavabo', 'Medida del lavabo u ovalín', ''), ...WALL],
    checks: ['Flotado o al piso', 'Lavabo: de sobreponer o de empotrar', 'Lleva espejo o botiquín', 'Material contra humedad platicado', 'Que no estorbe la puerta ni la regadera', 'Fotos'] },
  { key: 'tv', name: 'Mueble de TV o librero', corto: 'Mueble de TV', glyph: 'tv', fields: [m('ancho', 'Ancho del muro', 60, 900, 240), m('alto', 'Alto de piso a techo', 180, 500, 240), m('fondo', 'Fondo', 15, 70, 40), f('tele', 'Pulgadas de la tele', 'pulgadas'), m('contacto', 'Altura de contactos y salida de cable', 10, 200, 40), m('zoclo', 'Alto del zoclo', 4, 20, 8), ...WALL],
    checks: ['Tele colgada o sobre el mueble', 'Aparatos que guarda (consola, bocinas, módem)', 'Pasacables y ventilación', 'Luz LED y de dónde se conecta', 'Flotado: revisar de qué es el muro', 'Fotos'] },
  { key: 'muro', name: 'Muro o cuarto', corto: 'Muro', glyph: 'muro', fields: [m('largo', 'Largo del muro', 30, 2000, 300), m('alto', 'Alto', 180, 600, 240), m('largo2', 'Largo del otro muro (si es cuarto)', 60, 2000, 300), m('grueso', 'Grueso del muro', 7, 45, 15), ...mas(m('zoclo', 'Alto del zoclo', 4, 20, 8)), ...WALL],
    checks: ['De qué es el muro (block, tablaroca, concreto)', 'Contactos y apagadores', 'Tubos o cables por dentro', 'Fotos'] },
  { key: 'ventana', name: 'Ventana', corto: 'Ventana', glyph: 'ventana', fields: [m('ancho', 'Ancho', 30, 600, 150), m('alto', 'Alto', 30, 300, 120), m('antepecho', 'Del piso a la ventana', 5, 220, 100), m('grueso', 'Grueso del muro', 7, 45, 15),
    { k: 'abre', label: 'Cómo abre', opciones: ['Corrediza', 'Abatible', 'Fija'] }, ...WALL],
    checks: ['El hueco está a escuadra', 'Lleva mosquitero', 'Color del aluminio', 'Fotos'] },
  { key: 'recepcion', name: 'Recepción o mostrador', corto: 'Recepción', glyph: 'recepcion', fields: [m('largo', 'Largo del frente', 80, 900, 200), m('retorno', 'Largo del retorno (si es en L)', 40, 500, 120), m('fondo', 'Fondo disponible', 30, 150, 60), f('alto', 'Alto de atención y de trabajo', ''), f('contacto', 'Dónde hay contactos y red', ''), ...WALL],
    checks: ['Cajoneras: cuántas y de qué lado', 'Lleva logo o panel de pared', 'Luz LED y lambrín', 'Por dónde pasan los cables de la computadora', 'Horario para instalar sin estorbar', 'Fotos'] },
  { key: 'general', name: 'Otro', corto: 'Mueble', glyph: 'caja_libre', fields: [m('ancho', 'Ancho', 5, 900, 100), m('alto', 'Alto', 5, 500, 90), m('fondo', 'Fondo', 3, 250, 40), ...WALL], checks: ['Para qué lo va a usar', 'Color y acabado', 'Contactos o tubos que estorben', 'Fotos del espacio', 'Por dónde entra el mueble'] },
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
  if (v.antes?.trim()) lines.push(`Lo que ya decía la hoja: ${v.antes.trim()}`)
  return lines.join('\n')
}

export async function saveVisit(quoteId: string, v: VisitSheet | undefined): Promise<void> {
  const q = await db.quote.get(quoteId)
  if (!q || q.deletedAt) throw new Error('La cotización ya no existe')
  await db.quote.update(quoteId, { visit: v, updatedAt: new Date().toISOString() })
}
