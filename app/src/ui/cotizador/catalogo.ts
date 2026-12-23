// Todo lo que se puede cotizar, para el buscador del Cotizador: nombre, familia y otras palabras con las que se busca.
import { GROUPS, TEMPLATES } from '../../data/bases'
import { DESIGN_KEY } from '../../data/design'
import { learnKey } from '../../data/priceLearning'
import { ANUNCIO_KEY, BOARD_KEY, BUILTIN_MEASURED, DESK_KEY, MEASURED_KIND, NIDO_KEY, PICNIC_KEY, RECEPTION_KEY, SIMPLE_KEY, TABLAS_KEY, TAPIZ_KEY, TARIMA_KEY, unitName, type JobType } from '../../data/quoter'
import type { Quote } from '../../data/types'
import type { PickItem } from '../pickSearch'

/** Otras palabras con las que la gente busca cada mueble. */
const PICK_ALIAS: Record<string, string> = {
  closet: 'ropero armario vestidor guardarropa', ropero: 'armario closet guardarropa', buro: 'mesita de noche cajonera chica', comoda: 'cajonera gavetero', tocador: 'peinador vanity maquillaje', zapatera: 'zapatos',
  librero: 'estante repisero', multiusos8: 'organizador cubos estante', repisa: 'flotante entrepaño', cubo: 'nicho', tv: 'tele television centro de entretenimiento', centro_tv: 'tele television', panel_tv: 'tele television lambrin',
  tv_modular: 'tele television centro de entretenimiento', barra: 'desayunador isla', mostrador: 'tienda negocio caja', cocina: 'integral gabinetes', coc_bajo: 'gabinete', alacena: 'gabinete alto', coc_caj: 'gavetas', sobre_refri: 'refrigerador alacena arriba encima',
  torre: 'despensa alacena alta', portamicro: 'microondas', columna_horno: 'horno empotrado', lavabo: 'baño ovalin vanity', cama: 'recamara', cama_baja: 'recamara niño', cama_sofa: 'daybed sofa cama', litera: 'camas dobles niños',
  cama_alta: 'litera niños', torre_castillo: 'juego niños casita', mesa_centro: 'sala', consola: 'recibidor entrada', carrito: 'auxiliar ruedas', planchador: 'burro planchar', puerta_mueble: 'frentes', caja_libre: 'cualquier mueble personalizado',
  escritorio: 'oficina estudio', cocinero: 'cocineta', ropero_infantil: 'closet niños', cabecera_buros: 'recamara respaldo', esquinero_repisas: 'esquina', esquinero_alto: 'esquina alacena',
  cocina_inf: 'gabinete integral', cocina_sup: 'gabinete alto', otro: 'cualquier cosa especial',
  vanity: 'baño lavabo ovalin gabinete mueble de baño', vanity_flotado: 'baño lavabo ovalin colgado suspendido volado', vanity_doble: 'baño lavabo dos ovalines matrimonial', cubierta_lavabo: 'baño vanity repisa barra ovalin sobreponer', vanity_maquillaje: 'tocador peinador camerino luces focos',
  botiquin: 'baño espejo gabinete', columna_bano: 'baño torre toallas', sobre_wc: 'baño taza lavadora repisa', escritorio_L: 'oficina esquinero ejecutivo', archivero: 'oficina cajonera carpetas', credenza: 'oficina librero bajo',
  mesa_juntas: 'oficina sala de juntas reuniones', estacion: 'oficina escritorios call center modulos', locker: 'casilleros gimnasio escuela', mesa_comedor: 'comedor cocina', trinchador: 'bufetera comedor aparador buffet', vitrina: 'cristalero comedor vidrio',
  cantina: 'bar barra vinos licores', banca_baul: 'baul banco pie de cama recibidor', lavanderia: 'lavadora secadora cuarto de lavado', recibidor: 'entrada perchero banca zapatos', cabecera: 'recamara respaldo cama', cajonera_alta: 'chiffonier gavetero comoda alta',
  closet_corredizo: 'ropero armario puertas corredizas', isla: 'cocina barra desayunador', exhibidor: 'tienda negocio gondola estante mostrador', caja_cobro: 'tienda negocio punto de venta mostrador', juguetero: 'niños juguetes organizador cubos',
  escritorio_librero: 'estudio tareas niños oficina', puertas_closet: 'frentes corredizas closet de obra', casa_mascota: 'perro gato cama', pared: 'cualquier mueble librero closet a medida especial', por_hojas: 'cualquier trabajo rapido especial otro a ojo',
  mesa_libre: 'cualquier mesa banco base trabajo',
}
/** Ya salen arriba en el selector con su cotizador propio. */
const BASE_DUPES = ['recepcion', 'closet_sencillo', DESIGN_KEY]
/** Plantillas agregadas con medidas de catálogo: el dueño debe confirmarlas una vez. */
export const NEW_KEYS = new Set(['botiquin', 'columna_bano', 'sobre_wc', 'escritorio_L', 'archivero', 'credenza', 'mesa_juntas', 'estacion', 'locker', 'mesa_comedor', 'trinchador', 'vitrina', 'cantina', 'banca_baul', 'lavanderia', 'recibidor', 'cabecera', 'cajonera_alta', 'closet_corredizo', 'isla', 'exhibidor', 'caja_cobro', 'juguetero', 'escritorio_librero', 'puertas_closet', 'casa_mascota'])

const famOf = (k: string, n: string) => { const x = `${k} ${n}`; return /cocina|alacena/i.test(x) ? 'Cocinas' : /cl[oó]set|ropero|vestidor/i.test(x) ? 'Clósets y roperos' : /tv/i.test(x) ? 'Muebles de TV' : /barra|isla|mostrador/i.test(x) ? 'Barras e islas' : /puerta/i.test(x) ? 'Puertas' : /escritorio/i.test(x) ? 'Escritorios' : /librero|repisa/i.test(x) ? 'Repisas y libreros' : /cama|bur[oó]/i.test(x) ? 'Recámaras y burós' : /ba[ñn]o/i.test(x) ? 'Baños' : 'Otros trabajos' }
const ORDEN: string[] = ['Lo que más cotizas', ...GROUPS, 'Cortes y tablas', 'Madera y tapizados', 'Anuncios', 'Otros trabajos']

/** Lo rápido y lo de despiece exacto juntos, por familias, para encontrarlo a la primera. */
export const todoLoCotizable = (types: Record<string, JobType>): PickItem[] => [
    ...Object.entries(types).map(([k, t]) => ({ v: k, n: t.n, g: famOf(k, t.n), tag: k === 'cocina_inf' ? 'Parte de una cocina, por metro' : k === 'cocina_sup' ? 'Mueble suelto, por medidas o por metro' : k in MEASURED_KIND ? 'Rápido: por medidas o por metro' : `Rápido: por ${unitName(t.u)}`, alias: PICK_ALIAS[k] })),
    ...(!(DESK_KEY in types) ? [{ v: DESK_KEY, n: 'Escritorio a la medida', g: 'Escritorios', tag: 'Rápido: por medidas' }] : []),
    ...Object.entries(BUILTIN_MEASURED).filter(([k]) => !(k in types)).map(([k, n]) => ({ v: k, n, g: famOf(k, n), tag: 'Rápido: por medidas' })),
    ...(!(SIMPLE_KEY in types) ? [{ v: SIMPLE_KEY, n: 'Clóset sencillo abierto (con tubos)', g: 'Clósets y roperos', tag: 'Rápido: por medidas', alias: 'ropero armario' }] : []),
    ...(!(RECEPTION_KEY in types) ? [{ v: RECEPTION_KEY, n: 'Barra de recepción (recta o en L)', g: 'Mostradores', tag: 'Con LED y lambrín a elegir', alias: 'mostrador recibidor negocio' }] : []),
    ...(!(NIDO_KEY in types) ? [{ v: NIDO_KEY, n: 'Base de cama (sencilla, con cajones o cama extra)', g: 'Recámaras y burós', tag: 'Por tamaño de colchón', alias: 'nido canguro' }] : []),
    ...(!(TABLAS_KEY in types) ? [{ v: TABLAS_KEY, n: 'Tablas de melamina a la medida', g: 'Cortes y tablas', tag: 'Por m², con canto', alias: 'despiece lista cortes repisas piezas sueltas' }] : []),
    ...(!(BOARD_KEY in types) ? [{ v: BOARD_KEY, n: 'Tabla de picar', g: 'Madera y tapizados', tag: 'Madera maciza, por cm²', alias: 'quesos servir parota' }] : []),
    ...(!(PICNIC_KEY in types) ? [{ v: PICNIC_KEY, n: 'Mesa de picnic de madera', g: 'Madera y tapizados', tag: 'Por personas', alias: 'jardin banca' }] : []),
    ...(!(ANUNCIO_KEY in types) ? [{ v: ANUNCIO_KEY, n: 'Anuncios y logos con luz LED', g: 'Anuncios', tag: 'Por pieza', alias: 'letrero letras 3d rotulo neon caja de luz acrilico logo led anuncio luminoso' }] : []),
    ...(!(TARIMA_KEY in types) ? [{ v: TARIMA_KEY, n: 'Muebles de tarima (bancas, mesas, jardineras)', g: 'Madera y tapizados', tag: 'Por pieza', alias: 'pallet palet' }] : []),
    ...(!(TAPIZ_KEY in types) ? [{ v: TAPIZ_KEY, n: 'Sillas, bancas, sillones y cabeceras tapizadas', g: 'Madera y tapizados', tag: 'Madera sólida y tela', alias: 'sofa sala comedor' }] : []),
    { v: 'srv:espejo', n: 'Espejo a la medida', g: 'Otros trabajos', tag: 'Por cm²', alias: 'vidrio luna cristal baño tocador' },
    ...TEMPLATES.filter((x) => !BASE_DUPES.includes(x.key)).map((x) => ({ v: `base:${x.key}`, n: x.name, g: x.group as string, tag: x.key === 'cocina' ? 'Cocina completa, por metro' : x.group === 'Cocinas' ? 'Mueble suelto, por despiece' : 'Con despiece exacto', alias: PICK_ALIAS[x.key] })),
]

/** La lista del buscador en su orden: arriba, lo que más ha cotizado (de sus cotizaciones guardadas). */
export function listaDelBuscador(todo: PickItem[], saved: Quote[]): PickItem[] {
  const usedCount = new Map<string, number>()
  for (const q of saved) if (q.quoter) { const k = learnKey(q.quoter); usedCount.set(k, (usedCount.get(k) ?? 0) + 1) }
  const mostUsed = [...usedCount].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => todo.find((i) => i.v === k)).filter((i): i is PickItem => !!i).map((i) => ({ ...i, g: 'Lo que más cotizas' }))
  return [...mostUsed, ...todo].sort((a, b) => ORDEN.indexOf(a.g) - ORDEN.indexOf(b.g))
}
