// Lo que se le puede agregar a un mueble en el 3D. Solo datos: no importa nada de la app, para que `quoter`, `bases` y `design` lo usen sin dar vueltas.
// Medidas en mm, precios en pesos (de referencia: el dueño los confirma en «Mis costos»).
export type Seccion = 'general' | 'closet' | 'cocina' | 'jaladeras' | 'mas'
export const SECCIONES: { id: Seccion; label: string }[] = [{ id: 'general', label: 'General' }, { id: 'closet', label: 'Clóset' }, { id: 'cocina', label: 'Cocina' }, { id: 'jaladeras', label: 'Jaladeras' }, { id: 'mas', label: 'Más' }]

/** Cada precio nuevo de «Mis costos», con su nombre y con qué empieza. */
export const ACC_PRECIOS = {
  accPantalonero: { label: 'Pantalonero extraíble (pieza)', precio: 2270 }, accCorbatero: { label: 'Corbatero o cinturonero (pieza)', precio: 280 },
  accPercha: { label: 'Gancho para colgar (pieza)', precio: 45 }, accPerchero: { label: 'Perchero extraíble de fondo (pieza)', precio: 260 },
  accTuboBaja: { label: 'Tubo que baja (pieza)', precio: 1950 }, accZapatera: { label: 'Zapatera extraíble (pieza)', precio: 1180 }, accCesto: { label: 'Cesto para ropa (pieza)', precio: 780 },
  accCanasta: { label: 'Canasta de alambre extraíble (pieza)', precio: 1055 }, accJoyero: { label: 'Joyero para cajón (pieza)', precio: 250 },
  accBote: { label: 'Bote de basura extraíble (pieza)', precio: 1250 }, accEspeciero: { label: 'Especiero extraíble (pieza)', precio: 1100 },
  accEspecieroPuerta: { label: 'Especiero para puerta (pieza)', precio: 280 }, accDespensero: { label: 'Despensero extraíble alto (pieza)', precio: 4200 },
  accGiratorio: { label: 'Charola giratoria de esquina (juego)', precio: 1600 }, accCubiertero: { label: 'Cubiertero para cajón (pieza)', precio: 300 },
  accDivisor: { label: 'Divisores para cajón (juego)', precio: 180 }, accEscurridor: { label: 'Escurridor de platos (pieza)', precio: 670 },
  accPortacopas: { label: 'Portacopas (cada fila)', precio: 190 }, accTarja: { label: 'Tarja con contracanasta (pieza)', precio: 1560 },
  accParrilla: { label: 'Parrilla de empotrar (pieza)', precio: 2400 }, accCerradura: { label: 'Cerradura para puerta o cajón (pieza)', precio: 95 },
  accReten: { label: 'Imán o retén para puerta (pieza)', precio: 25 }, accPasacables: { label: 'Pasacables (pieza)', precio: 80 },
  accContacto: { label: 'Contacto para mueble (pieza)', precio: 170 }, accRejilla: { label: 'Rejilla de ventilación (pieza)', precio: 70 },
  accSoporteTv: { label: 'Soporte para TV (pieza)', precio: 350 },
  jalArco: { label: 'Jaladera de arco (pieza)', precio: 45 }, jalT: { label: 'Jaladera de barra en T (pieza)', precio: 90 },
  jalLarga: { label: 'Jaladera larga (pieza)', precio: 900 }, jalConcha: { label: 'Jaladera de concha (pieza)', precio: 185 },
  jalEmbutida: { label: 'Jaladera embutida (pieza)', precio: 100 }, jalPerfil: { label: 'Perfil de canto como jaladera (metro)', precio: 260 },
  jalPiel: { label: 'Tirador de piel (pieza)', precio: 199 }, jalArgolla: { label: 'Argolla (pieza)', precio: 125 }, jalMadera: { label: 'Tirador de madera (pieza)', precio: 48 },
} as const satisfies Record<string, { label: string; precio: number }>
export type AccPrecio = keyof typeof ACC_PRECIOS

/** Una medida: fija, o lo que haya entre `min` y `max` (se toma lo más grande que quepa). */
export type Medida = number | { min: number; max: number }
export type Eje3 = 'w' | 'h' | 'd'
/** Dónde va. `piso`: sobre el piso del espacio. `cuelga`: del techo del espacio. `fondo`: en el respaldo. `lado`: en un costado. `llena`: usa todo el espacio.
 *  `cajon`: adentro de un cajón. `frente`: en una puerta o la tapa de un cajón. `cubierta`: en la cubierta del mueble. */
export type Sitio = 'piso' | 'cuelga' | 'fondo' | 'lado' | 'llena' | 'cajon' | 'frente' | 'cubierta'
/** Con qué material se dibuja su caja: solo papeles que ya existen en `Box['role']`. */
export type RolAcc = 'aparato' | 'tubo' | 'vidrio' | 'tela' | 'madera' | 'tarja' | 'parrilla'
export type Compra = {
  precio: AccPrecio | 'ledML' | 'espejoM2'
  unidad: 'piezas' | 'metros' | 'm²'
  /** Cuánto se compra de cada uno: 1, su `n`, su ancho en metros o su área de frente. */
  por: 'uno' | 'n' | 'ancho' | 'area'
}
export type AccItem = {
  id: string; tipo: 'acc'; seccion: Seccion[]; nombre: string; corto: string
  va: Sitio; w: Medida; h: Medida; d: Medida
  rol: RolAcc
  /** Pegado al frente, al fondo o a la mitad del fondo del espacio. */
  z: 'frente' | 'atras' | 'centro'
  /** Con `frente`: en qué se pone y de qué lado. */
  en?: ('puerta' | 'cajon')[]; cara?: 'fuera' | 'dentro'
  /** Cuántos lleva (ganchos, niveles, divisiones) y entre cuáles se puede. */
  n?: { ini: number; min: number; max: number; label: string }
  /** Ancho que pide cada uno de los `n`: con 3 filas de 110 hacen falta 330. */
  paso?: number
  /** Qué medidas puede cambiar él. */
  edita?: Eje3[]
  /** Lo que se compra; sin esto no se compra nada (lo pone el cliente o son tablas). */
  compra?: Compra
  /** Las tablas que lleva: las arma `tablasAcc` y van al despiece. */
  tablas?: 'zapatera' | 'casillero'
  /** Con `cubierta`: lo que mide el corte por abajo (ancho y alto libre) y el fondo que pide el mueble. */
  abajo?: { w: number; h: number; fondo: number }
  /** Horas de «Horas por accesorio» que cuenta cada uno. */
  hrs: number
  /** Lo que se le dice al que arma. */
  nota?: string
}
/** Algo que ya sabe hacer el mueble. `lugar`: se suelta en un espacio (`Toma` nueva). `mueble`: se pone de una vez. `suelta`: pieza suelta que se deja donde se quiera. */
export type AccionItem = { id: string; tipo: 'lugar' | 'mueble' | 'suelta'; seccion: Seccion[]; nombre: string; corto: string }
export type CatItem = AccItem | AccionItem

const a = (id: string, tipo: AccionItem['tipo'], seccion: Seccion[], nombre: string, corto: string): AccionItem => ({ id, tipo, seccion, nombre, corto })
const x = (id: string, seccion: Seccion[], nombre: string, corto: string, o: Omit<AccItem, 'id' | 'tipo' | 'seccion' | 'nombre' | 'corto'>): AccItem => ({ id, tipo: 'acc', seccion, nombre, corto, ...o })
const pza = (precio: AccPrecio, por: 'uno' | 'n' = 'uno'): Compra => ({ precio, unidad: 'piezas', por })
const de = (min: number, max: number): Medida => ({ min, max })

export const CATALOGO: CatItem[] = [
  a('caja', 'mueble', ['general', 'closet', 'cocina'], 'Caja', 'A un lado o arriba'),
  a('pared_v', 'lugar', ['general'], 'Pared vertical', 'Divide a lo ancho'), a('pared_h', 'lugar', ['general'], 'Pared horizontal', 'Repisa fija que divide'),
  a('repisa', 'lugar', ['general'], 'Repisa', 'Se puede mover'), a('repisa_vidrio', 'lugar', ['general'], 'Repisa de vidrio', 'Vidrio de 6 mm'),
  a('cajon', 'lugar', ['general', 'closet', 'cocina'], 'Cajón', 'Con su corredera'), a('cajones', 'lugar', ['general', 'closet', 'cocina'], '3 cajones', 'Llenan el espacio'),
  a('puerta', 'lugar', ['general'], 'Puerta', 'Con bisagras'), a('puertas', 'lugar', ['general'], '2 puertas', 'Una a cada lado'),
  a('corredizas', 'lugar', ['general', 'closet'], 'Puertas corredizas', 'Con riel'), a('abatible', 'lugar', ['general', 'cocina'], 'Puerta que sube', 'Con pistones'),
  a('puerta_vidrio', 'lugar', ['general', 'cocina'], 'Puerta de vidrio', 'Vidrio de 6 mm'),
  a('cubierta', 'mueble', ['general', 'cocina'], 'Cubierta', 'Hasta arriba'), a('zoclo', 'mueble', ['general'], 'Zoclo', 'Base de 8 cm'),
  a('patas', 'mueble', ['general'], 'Patas de madera', 'De 10 cm'), a('ruedas', 'mueble', ['general'], 'Ruedas', 'Las 4'),
  a('tabla', 'suelta', ['general'], 'Tabla suelta', 'Donde quieras'), a('costado', 'suelta', ['general'], 'Costado suelto', 'Tabla parada'),
  a('tubo', 'lugar', ['closet'], 'Tubo', 'Para colgar'), a('tubo2', 'lugar', ['closet'], 'Doble tubo', 'Arriba y abajo'), a('maletero', 'mueble', ['closet'], 'Maletero', 'Espacio hasta arriba'),
  x('luz', ['closet', 'cocina', 'mas'], 'Luz LED', 'Tira en este espacio', { va: 'cuelga', w: de(200, 3000), h: 12, d: 20, rol: 'vidrio', z: 'frente', compra: { precio: 'ledML', unidad: 'metros', por: 'ancho' }, hrs: 0 }),
  x('espejo', ['closet'], 'Espejo en puerta', 'Por fuera', { va: 'frente', en: ['puerta'], cara: 'fuera', w: de(150, 900), h: de(300, 2300), d: 3, rol: 'vidrio', z: 'frente', edita: ['w', 'h'], compra: { precio: 'espejoM2', unidad: 'm²', por: 'area' }, hrs: 1, nota: 'Pégalo con silicón neutro.' }),
  x('zapatera', ['closet'], 'Zapatera', 'Tablas para zapatos', { va: 'llena', w: de(250, 1200), h: de(300, 2400), d: de(250, 350), rol: 'madera', z: 'frente', n: { ini: 3, min: 1, max: 10, label: 'Tablas' }, tablas: 'zapatera', hrs: 0 }),
  x('zapatera_sale', ['closet'], 'Zapatera extraíble', 'De metal, sale', { va: 'piso', w: 664, h: 170, d: 460, rol: 'aparato', z: 'frente', compra: pza('accZapatera'), hrs: 1 }),
  x('pantalonero', ['closet'], 'Pantalonero', 'Sale jalando', { va: 'cuelga', w: de(340, 560), h: 140, d: 455, rol: 'aparato', z: 'frente', compra: pza('accPantalonero'), hrs: 1 }),
  x('corbatero', ['closet'], 'Corbatero', 'O para cinturones', { va: 'lado', w: 75, h: 90, d: 455, rol: 'aparato', z: 'frente', compra: pza('accCorbatero'), hrs: 1 }),
  x('percheros', ['closet'], 'Percheros', 'Ganchos al fondo', { va: 'fondo', w: de(200, 1200), h: 100, d: 50, rol: 'aparato', z: 'atras', n: { ini: 3, min: 1, max: 12, label: 'Ganchos' }, paso: 100, edita: ['w'], compra: pza('accPercha', 'n'), hrs: 0.5 }),
  x('perchero_fondo', ['closet'], 'Perchero extraíble', 'Para poco fondo', { va: 'cuelga', w: 60, h: 80, d: de(250, 400), rol: 'aparato', z: 'frente', compra: pza('accPerchero'), hrs: 0.5 }),
  x('tubo_baja', ['closet'], 'Tubo que baja', 'Para lo muy alto', { va: 'cuelga', w: de(540, 1210), h: 1000, d: 250, rol: 'tubo', z: 'centro', compra: pza('accTuboBaja'), hrs: 1.5 }),
  x('cesto', ['closet'], 'Cesto para ropa', 'Sale jalando', { va: 'piso', w: de(410, 430), h: 545, d: 505, rol: 'tela', z: 'frente', compra: pza('accCesto'), hrs: 1 }),
  x('canasta', ['closet', 'cocina'], 'Canasta', 'De alambre, sale', { va: 'piso', w: 430, h: 200, d: 450, rol: 'aparato', z: 'frente', compra: pza('accCanasta'), hrs: 1 }),
  x('joyero', ['closet'], 'Joyero', 'Adentro de un cajón', { va: 'cajon', w: de(250, 900), h: 50, d: de(230, 500), rol: 'tela', z: 'frente', compra: pza('accJoyero'), hrs: 0.5 }),
  x('bote', ['cocina'], 'Bote de basura', 'Sale jalando', { va: 'piso', w: de(240, 250), h: 400, d: de(420, 480), rol: 'aparato', z: 'frente', compra: pza('accBote'), hrs: 1 }),
  x('especiero', ['cocina'], 'Especiero', 'Angosto, sale', { va: 'piso', w: de(95, 150), h: 480, d: 470, rol: 'aparato', z: 'frente', compra: pza('accEspeciero'), hrs: 1 }),
  x('especiero_puerta', ['cocina'], 'Especiero en puerta', 'Por dentro', { va: 'frente', en: ['puerta'], cara: 'dentro', w: de(200, 500), h: 250, d: 90, rol: 'aparato', z: 'frente', compra: pza('accEspecieroPuerta'), hrs: 0.5 }),
  x('despensero', ['cocina'], 'Despensero', 'Alto, sale completo', { va: 'piso', w: de(250, 270), h: de(1700, 2000), d: 480, rol: 'aparato', z: 'frente', compra: pza('accDespensero'), hrs: 2 }),
  x('giratorio', ['cocina'], 'Charola giratoria', 'Para la esquina', { va: 'piso', w: 460, h: de(620, 840), d: 460, rol: 'aparato', z: 'centro', compra: pza('accGiratorio'), hrs: 1.5 }),
  x('cubiertero', ['cocina'], 'Cubiertero', 'Adentro de un cajón', { va: 'cajon', w: de(290, 530), h: 70, d: de(420, 485), rol: 'aparato', z: 'frente', compra: pza('accCubiertero'), hrs: 0.25 }),
  x('divisor', ['cocina', 'closet'], 'Divisores', 'Adentro de un cajón', { va: 'cajon', w: de(200, 1200), h: 80, d: de(230, 550), rol: 'madera', z: 'frente', compra: pza('accDivisor'), hrs: 0.25 }),
  x('escurridor', ['cocina'], 'Escurridor', 'Para platos', { va: 'piso', w: de(560, 770), h: 350, d: 250, rol: 'aparato', z: 'centro', compra: pza('accEscurridor'), hrs: 0.5 }),
  x('portacopas', ['cocina'], 'Portacopas', 'Copas colgadas', { va: 'cuelga', w: de(110, 900), h: 250, d: 350, rol: 'aparato', z: 'frente', n: { ini: 3, min: 1, max: 8, label: 'Filas' }, paso: 110, edita: ['w'], compra: pza('accPortacopas', 'n'), hrs: 0.5 }),
  x('casillero', ['cocina'], 'Casillero de botellas', 'De tablero', { va: 'llena', w: de(250, 900), h: de(250, 1200), d: de(250, 350), rol: 'madera', z: 'frente', n: { ini: 3, min: 2, max: 8, label: 'Botellas a lo ancho' }, tablas: 'casillero', hrs: 0 }),
  x('tarja', ['cocina'], 'Tarja', 'En la cubierta', { va: 'cubierta', w: 510, h: 180, d: de(280, 400), rol: 'tarja', z: 'centro', abajo: { w: 510, h: 180, fondo: 530 }, compra: pza('accTarja'), hrs: 2, nota: 'Corta la cubierta con la plantilla de la tarja y sella con silicón.' }),
  x('parrilla', ['cocina'], 'Parrilla', 'En la cubierta', { va: 'cubierta', w: 600, h: 40, d: 500, rol: 'parrilla', z: 'centro', abajo: { w: 555, h: 120, fondo: 550 }, compra: pza('accParrilla'), hrs: 1, nota: 'El corte de la cubierta es de unos 55.5 × 47 cm: usa la plantilla y, si topa con los amarres de arriba, recórtalos. El gas lo conecta un técnico.' }),
  x('horno', ['cocina'], 'Hueco para horno', 'El horno va aparte', { va: 'llena', w: de(560, 600), h: de(590, 600), d: de(550, 580), rol: 'aparato', z: 'frente', hrs: 1, nota: 'Deja 5 cm libres atrás del horno para que respire. Revisa la ficha del horno.' }),
  x('micro', ['cocina'], 'Hueco para micro', 'El micro va aparte', { va: 'llena', w: de(500, 600), h: de(380, 400), d: de(450, 550), rol: 'aparato', z: 'frente', hrs: 0.5, nota: 'Deja 5 cm libres para que respire. Revisa la ficha del micro.' }),
  x('cerradura', ['mas'], 'Cerradura', 'En puerta o cajón', { va: 'frente', en: ['puerta', 'cajon'], cara: 'fuera', w: 25, h: 25, d: 10, rol: 'aparato', z: 'frente', compra: pza('accCerradura'), hrs: 0.5, nota: 'Barreno de 22 mm; mide antes el cilindro de la tuya.' }),
  x('reten', ['mas'], 'Imán para puerta', 'Para que no se abra', { va: 'frente', en: ['puerta'], cara: 'dentro', w: 50, h: 15, d: 15, rol: 'aparato', z: 'frente', compra: pza('accReten'), hrs: 0.25 }),
  x('pasacables', ['mas'], 'Pasacables', 'Hoyo de 6 cm', { va: 'fondo', w: 60, h: 60, d: 10, rol: 'aparato', z: 'atras', compra: pza('accPasacables'), hrs: 0.25, nota: 'Broca de copa de 60 mm.' }),
  x('contacto', ['mas', 'closet', 'cocina'], 'Contacto', 'Para enchufar', { va: 'fondo', w: 120, h: 70, d: 15, rol: 'aparato', z: 'atras', compra: pza('accContacto'), hrs: 0.5, nota: 'La corriente la conecta un electricista.' }),
  x('rejilla', ['mas'], 'Rejilla', 'Para que respire', { va: 'fondo', w: 250, h: 60, d: 8, rol: 'aparato', z: 'atras', compra: pza('accRejilla'), hrs: 0.25 }),
  x('soporte_tv', ['mas'], 'Soporte para TV', 'Al fondo', { va: 'fondo', w: 400, h: 300, d: 40, rol: 'aparato', z: 'atras', compra: pza('accSoporteTv'), hrs: 0.5, nota: 'Va atornillado a la pared, no al fondo de 3 mm.' }),
  a('suave', 'mueble', ['mas'], 'Bisagras de cierre suave', 'Todas las puertas'), a('oculta', 'mueble', ['mas'], 'Correderas ocultas', 'Todos los cajones'), a('push', 'mueble', ['mas', 'jaladeras'], 'Sin jaladeras', 'Se abre empujando'),
]
export const itemDe = (id: string): CatItem | undefined => CATALOGO.find((c) => c.id === id)
export const accDe = (id: string): AccItem | undefined => { const c = itemDe(id); return c?.tipo === 'acc' ? c : undefined }
export const deSeccion = (s: Seccion): CatItem[] => CATALOGO.filter((c) => c.seccion.includes(s))

/** Con otras palabras también se encuentra. */
const TAMBIEN: Record<string, string> = {
  pared_v: 'division costado separador', pared_h: 'entrepano division separador', repisa: 'entrepano', repisa_vidrio: 'entrepano cristal vitrina', tabla: 'pieza', costado: 'pared lateral pieza', cajon: 'gaveta cajonera', cajones: 'gaveta cajonera',
  puertas: 'dos puertas', puerta_vidrio: 'cristal vitrina', abatible: 'hacia arriba piston', corredizas: 'closet riel', cubierta: 'tapa barra', ruedas: 'llanta rodaja', patas: 'pie', tubo: 'colgador barra', tubo2: 'colgador barra dos tubos',
  luz: 'foco tira lampara luces iluminacion', percheros: 'gancho percha colgador', perchero_fondo: 'colgador gancho', pantalonero: 'pantalon', corbatero: 'corbata cinturon', cesto: 'ropa sucia', joyero: 'reloj relojero relojes joya', bote: 'basurero',
  especiero: 'especias', especiero_puerta: 'especias', despensero: 'alacena despensa', giratorio: 'esquinero', cubiertero: 'cubiertos separador', divisor: 'separador organizador', escurridor: 'trastes', portacopas: 'copero', casillero: 'vino cava',
  tarja: 'lavabo fregadero lavaplatos', parrilla: 'estufa hornilla quemador', horno: 'estufa', micro: 'microondas', cerradura: 'chapa llave cerrojo', pasacables: 'cable hoyo', contacto: 'enchufe luz', rejilla: 'ventilacion', soporte_tv: 'tele television pantalla',
  oculta: 'riel corredera suave cajon', suave: 'bisagra', push: 'jaladera manija',
}
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Lo que se escribe, palabra por palabra y sin plurales: «botes» también halla el bote. */
const palabras = (q: string) => plano(q).split(/[^a-z0-9]+/).filter((w) => w && !/^(de|para|con|en|la|el|los|las|un|una)$/.test(w)).map((w) => w.replace(/([nrld])es$/, '$1').replace(/([aeiou])s$/, '$1'))
/** Lo del catálogo y las jaladeras que se llaman así o parecido. */
export function busca(q: string): { items: CatItem[]; jalas: JalaItem[] } {
  const ws = palabras(q), va = (t: string) => { const x = plano(t); return ws.length > 0 && ws.every((w) => x.includes(w)) }
  return { items: CATALOGO.filter((c) => va(`${c.nombre} ${c.corto} ${TAMBIEN[c.id] ?? ''}`)), jalas: JALADERAS.filter((j) => va(`${j.nombre} jaladera manija agarradera${j.id === 'gola' ? ' canal aluminio uñero' : ''}`)) }
}

// ── Jaladeras ──
/** La que lleva un frente. `c` = entre barrenos (mm); `o` = acostada o parada; `y` = a qué altura de la puerta. Lo que falta es lo normal de ese diseño. */
/** La gola usa `o` y `y` en las puertas: `v` = al lado, de arriba a abajo; `h` = arriba, o abajo con `y: 'abajo'`; sin nada, según el alto de la puerta. */
export type Jala = { k: string; c?: number; o?: 'h' | 'v'; y?: 'arriba' | 'centro' | 'abajo' }
export type JalaItem = {
  id: string; nombre: string
  /** Medidas entre barrenos; la primera es la normal. Vacío: no lleva dos barrenos. */
  centros: number[]; tornillos: 0 | 1 | 2
  /** Sin precio propio: es la normal del taller (`cfg.jal`). */
  precio?: AccPrecio | 'golaML'
  /** `frente`: se compra por metro, del largo del frente (cajón) o del alto (puerta). */
  por: 'uno' | 'frente'
  /** Lo que sobra de largo afuera de los barrenos (mm) y cuánto sale del frente. */
  sobra: number; sale: number
  /** Cómo la dibuja y la cuenta un teléfono sin actualizar. */
  vieja: 'barra' | 'boton'
  nota?: string
}
export const JALADERAS: JalaItem[] = [
  { id: 'barra', nombre: 'Barra', centros: [96, 128, 160, 192], tornillos: 2, por: 'uno', sobra: 40, sale: 30, vieja: 'barra' },
  { id: 'boton', nombre: 'Botón', centros: [], tornillos: 1, por: 'uno', sobra: 30, sale: 25, vieja: 'boton' },
  { id: 'arco', nombre: 'Arco', centros: [96, 128, 160], tornillos: 2, precio: 'jalArco', por: 'uno', sobra: 10, sale: 28, vieja: 'barra' },
  { id: 't', nombre: 'Barra en T', centros: [160, 192, 256], tornillos: 2, precio: 'jalT', por: 'uno', sobra: 60, sale: 32, vieja: 'barra' },
  { id: 'larga', nombre: 'Larga', centros: [500, 900], tornillos: 2, precio: 'jalLarga', por: 'uno', sobra: 100, sale: 35, vieja: 'barra' },
  { id: 'concha', nombre: 'Concha', centros: [76], tornillos: 2, precio: 'jalConcha', por: 'uno', sobra: 20, sale: 25, vieja: 'barra' },
  { id: 'embutida', nombre: 'Embutida', centros: [], tornillos: 0, precio: 'jalEmbutida', por: 'uno', sobra: 70, sale: 1, vieja: 'barra', nota: 'Va en una caja fresada en el frente: usa la plantilla de la jaladera.' },
  { id: 'perfil', nombre: 'Perfil de canto', centros: [], tornillos: 0, precio: 'jalPerfil', por: 'frente', sobra: 0, sale: 18, vieja: 'barra', nota: 'Va en el canto, del largo del frente.' },
  { id: 'gola', nombre: 'Perfil gola', centros: [], tornillos: 0, precio: 'golaML', por: 'frente', sobra: 0, sale: 0, vieja: 'barra', nota: 'Va en el mueble, no en el frente: el frente no se perfora y se abre metiendo los dedos en el canal.' },
  { id: 'piel', nombre: 'Tirador de piel', centros: [150], tornillos: 2, precio: 'jalPiel', por: 'uno', sobra: 30, sale: 12, vieja: 'barra' },
  { id: 'argolla', nombre: 'Argolla', centros: [], tornillos: 1, precio: 'jalArgolla', por: 'uno', sobra: 50, sale: 18, vieja: 'boton' },
  { id: 'madera', nombre: 'Tirador de madera', centros: [], tornillos: 1, precio: 'jalMadera', por: 'uno', sobra: 40, sale: 30, vieja: 'boton' },
  { id: 'ninguna', nombre: 'Sin jaladera', centros: [], tornillos: 0, por: 'uno', sobra: 0, sale: 0, vieja: 'barra', nota: 'Se abre por el canto.' },
]
export const jalaDe = (id?: string): JalaItem => JALADERAS.find((j) => j.id === id) ?? JALADERAS[0]
/** Como se escribe en la lista de compras: «Jaladera arco de 128 mm». Mismo nombre = mismo renglón. */
export const nombreJala = (j: Jala): string => { const it = jalaDe(j.k), c = j.c ?? it.centros[0]; return `${/^(Perfil|Tirador|Argolla)/.test(it.nombre) ? it.nombre : `Jaladera ${it.nombre.toLowerCase()}`}${c ? ` de ${c} mm` : ''}` }

/** Cómo se llaman la tira de luz y su fuente: mismo nombre = mismo renglón. */
export const LED = 'Tira LED con perfil y difusor', FUENTE = 'Fuente para LED'
/** Cómo se llama en la lista de compras y en la obra. Los que se compran por cada uno de sus `n` se llaman por su pieza: «Gancho para colgar». */
export const nombreCompra = (it: AccItem): string => (it.id === 'luz' ? LED : it.compra?.por === 'n' && it.compra.precio in ACC_PRECIOS ? ACC_PRECIOS[it.compra.precio as AccPrecio].label.replace(/ \(.*\)$/, '') : it.nombre)
const sinMm = (n: string) => n.replace(/ de \d+ mm$/, '')
/** Es una jaladera especial, por su nombre en la lista. */
export const esJala = (name: string): boolean => JALADERAS.some((j) => sinMm(nombreJala({ k: j.id })) === sinMm(name))
/** Lo que hay que saber al armarlo, por su nombre en la lista. */
export const notaDe = (name: string): string | undefined => CATALOGO.find((c): c is AccItem => c.tipo === 'acc' && nombreCompra(c) === name)?.nota ?? JALADERAS.find((j) => j.precio && sinMm(nombreJala({ k: j.id })) === sinMm(name))?.nota

/** Lo menos que tiene que medir un mueble de fregadero para que la tarja alcance (mm); nada si alcanza. */
export function avisoTarja(ancho: number, fondo: number, esp = 15): string | undefined {
  const t = accDe('tarja')!.abajo!, pide = Math.ceil(t.w + 2 * esp), cm = (mm: number) => Math.round(mm) / 10
  const mal = [fondo < t.fondo && `de fondo mide ${cm(fondo)} cm y necesita ${cm(t.fondo)}`, ancho < pide && `de ancho mide ${cm(ancho)} cm y necesita ${cm(pide)}`].filter(Boolean)
  return mal.length ? `La tarja no alcanza en este mueble: ${mal.join('; ')}. Hazlo más grande o pon la tarja en otro mueble.` : undefined
}
