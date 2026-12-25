// Estándar del taller: dónde va cada pieza, las reglas con las que la app saca el despiece, los avisos cuando un mueble
// se sale de ellas y el conteo exacto de material de una obra. Las reglas están redactadas con nuestras palabras.
import { shelfWarning, usableSheet, type ShelfUse } from './carpentry'
import { edgeLength, fasteners, hardwareList, MDF_SHEET, type BPiece, type CubiertaObra, type Hardware } from './bases'
import { BOTTOM_RE } from './pieceNames'
import type { QuoterConfig } from './quoter'
import { apoyoNombre, cubiertaTexto, tipoDeHoja, type ApoyoObra, type CutSheet } from './workshop'

// ── Dónde va cada pieza ─────────────────────────────────────────────────────────────────────────────────────────────
export type Role = { where: string; how: string }

/** Nombre de la pieza → dónde va en el mueble y cómo se orienta. La primera regla que coincide gana. */
const ROLES: [RegExp, string, string][] = [
  [/^Lateral de caj/i, 'Costado de la caja del cajón (uno izquierdo y uno derecho)', 'Ranura abajo y hacia adentro; el canto va arriba. La corredera se atornilla al centro del alto, al ras del frente.'],
  [/^Frente y contrafrente de caj/i, 'Frente y trasero de la caja del cajón, entre los dos laterales', 'Ranura abajo y hacia adentro; el canto va arriba.'],
  [/^Fondo de caj/i, 'Piso del cajón', 'Entra en la ranura de las 4 piezas antes de cerrar la caja.'],
  [/^(Tapa|Frente) de caj/i, 'Frente a la vista del cajón', 'Se atornilla desde dentro de la caja con 4 tornillos de 4 × 30, con 3 mm de luz con sus vecinas.'],
  [/^(Hoja corrediza|Puerta corrediza)/i, 'Frente del mueble, corre en el riel', 'Rodajas arriba y guías abajo; una hoja pasa por delante de la otra.'],
  [/^Puerta abatible hacia arriba/i, 'Frente del mueble, abre hacia arriba', 'Bisagras en el canto de arriba y un pistón por lado.'],
  [/^Frente abatible/i, 'Frente del mueble, gira por abajo', 'Lleva su canasta atornillada por dentro y el herraje de giro abajo.'],
  [/^Fijo de arriba/i, 'Al frente, arriba de las puertas', 'Va atornillado desde adentro: no abre. Deja 3 mm de luz con la puerta de abajo; si va en partes, la unión cae sobre un lateral o una división.'],
  [/^Puerta de maletero/i, 'Frente del maletero, arriba de las otras puertas', 'Cazoletas del lado que cuelga; 3 mm de luz con la puerta de abajo.'],
  [/^Puerta/i, 'Frente del mueble, colgada de un lateral o división', 'Cazoletas del lado que cuelga y jaladera del lado contrario; 3 mm de luz pareja.'],
  [/^Marco shaker/i, 'Pegado sobre la puerta o la tapa', 'Largueros a todo el alto y travesaños entre ellos; se pega, se resana y se pinta.'],
  [/^Marco de (lado|arriba)/i, 'Marco del clóset empotrado, de canto y pegado al muro', 'Canto al frente. Va con taquete y tornillo, a plomo; ahí se cuelgan las puertas.'],
  [/^Costado contra el muro/i, 'Atrás del marco, pegado al muro, donde van los cajones', 'Al ras del marco por dentro; ahí se atornillan las correderas.'],
  [/^Costado de canasta/i, 'Costado de la canasta, por dentro del frente abatible', 'Va atornillado al frente por dentro; corte en diagonal por atrás.'],
  [/^(Charola|Piso) de canasta/i, 'Piso de la canasta, entre sus dos costados', 'Atornillado a los costados de la canasta.'],
  [/^(Lateral|Costado)/i, 'Costado del mueble, de pie (uno izquierdo y uno derecho)', 'Canto al frente. Son espejo: marca cuál es izquierdo y cuál derecho antes de perforar.'],
  [/^Techo y base/i, 'Arriba y abajo, entre los dos laterales', 'Canto al frente.'],
  [/^Techo/i, 'Arriba del mueble', 'Canto al frente; si va encima de los laterales, también en los costados.'],
  [/^(Cubierta|Tablero|Repisa de trabajo)/i, 'Arriba, encima de los laterales', 'Canto grueso en los 4 lados; el vuelo queda al frente.'],
  [BOTTOM_RE, 'Piso del mueble, entre los laterales', 'Va arriba del zoclo, con el canto al frente.'],
  [/^Zoclo/i, 'Abajo, bajo la base, entre los laterales', 'El del frente va metido 50 mm; el de atrás, al ras.'],
  [/^(Amarre|Travesa|Larguero)/i, 'Tira que une los laterales o va a la pared', 'Arriba y atrás; por ella se fija el mueble al muro.'],
  [/^(Divisi[oó]n|Vertical)/i, 'De pie adentro del mueble, entre la base y el techo', 'Canto al frente. Mide su lugar arriba y abajo para que quede a plomo.'],
  [/^(Repisa fija|Entrepa|Maletero)/i, 'Acostada adentro del mueble, fija', 'Atornillada desde los laterales; canto al frente.'],
  [/^Repisa flotante/i, 'En la pared, suelta del mueble', 'Con soporte oculto; canto en los 4 lados.'],
  [/^Repisa/i, 'Acostada adentro del mueble', 'Canto al frente, metida 20 mm. Fija con tornillos o movible con 4 soportes.'],
  [/^(Fondo|Respaldo)/i, 'Atrás del mueble', 'Antes de clavar revisa la escuadra: las dos diagonales deben medir igual.'],
  [/^Panel/i, 'Contra la pared, atrás de todo', 'Se fija primero al muro; lo demás se atornilla a él.'],
  [/^Fald[oó]n/i, 'Bajo la cubierta, atrás, entre las patas o laterales', 'Quita el bamboleo; canto abajo.'],
  [/^Pata/i, 'De pie bajo la cubierta', 'Canto al frente y atrás.'],
  [/^Baranda/i, 'Encima de la cubierta, en la orilla', 'Atornillada por abajo de la cubierta.'],
  [/^Cabecera/i, 'De pie contra la pared, en la cabeza de la cama', 'Canto grueso en los 4 lados.'],
  [/^Bastidor/i, 'Atrás del espejo, pegado a la pared', 'Tiras que forman el marco donde se pega el espejo.'],
  // Las de los muebles hechos en el 3D.
  [/^Trasera/i, 'Atrás del mueble, entre los laterales', 'Va de canto contra la pared; por ella se atornilla el mueble al muro.'],
  [/^Copete/i, 'Arriba del mueble, al frente', 'Atornillado desde los laterales.'],
  [/^(Frente|Mampara|Placa)/i, 'Al frente del mueble, a la vista', 'Atornillado desde dentro para que no se vean los tornillos.'],
  [/^(Columna|Parante|Soporte intermedio|Brazo)/i, 'De pie, carga lo que va encima', 'Canto al frente; revisa que quede a plomo.'],
  [/^(M[eé]nsula|Refuerzo)/i, 'Debajo de la tabla que carga', 'Atornillado a la pared o al costado y a la tabla de arriba.'],
  [/^(Pelda[ñn]o|Porta-?planchador|Tabla|Base de|Tapa|Charola)/i, 'Acostada, entre las piezas que la cargan', 'Canto al frente.'],
  [/^Rejilla/i, 'Al frente, donde ventila', 'Se quita para limpiar: ponla con pocos tornillos.'],
]

export function pieceRole(name: string): Role {
  const hit = ROLES.find(([re]) => re.test(name))
  return hit ? { where: hit[1], how: hit[2] } : { where: 'Ve la nota del mueble o pregunta antes de armar', how: '' }
}

/** Nombre sin el «(1 de 2)» de las etiquetas. */
export const baseName = (name: string) => name.replace(/ \(\d+ de \d+\)$/, '')

// ── Avisos cuando el mueble se sale del estándar ────────────────────────────────────────────────────────────────────
export const MAX_DOOR = 600
export const MAX_SHELF = 1200
export const MAX_DRAWER = 1200

/**
 * Lo que conviene corregir antes de cortar. Lista vacía = todo dentro del estándar. La hoja se mide ya sin la orilla que se
 * refila. `uso`: lo que van a cargar las repisas; sin él solo se avisa de las muy largas.
 */
export function standardWarnings(pieces: BPiece[], cfg: Pick<QuoterConfig, 'hojaL' | 'hojaA'> & Partial<Pick<QuoterConfig, 'refile'>>, uso?: ShelfUse, esp = 15): string[] {
  const out = new Set<string>()
  const cm = (mm: number) => Math.round(mm / 10)
  const util = usableSheet({ l: cfg.hojaL, a: cfg.hojaA, sierra: 0, refile: cfg.refile ?? 0 })
  for (const p of pieces) {
    const big = Math.max(p.l, p.a), small = Math.min(p.l, p.a)
    const sheet = p.mdf ? MDF_SHEET : util
    if (big > Math.max(sheet.l, sheet.a) || small > Math.min(sheet.l, sheet.a)) out.add(`«${p.n}» de ${cm(p.l)} × ${cm(p.a)} cm no cabe en una hoja: pártela en 2 o cambia la medida.`)
    if (/^Puerta/i.test(p.n) && !/corrediza|arriba/i.test(p.n) && small > MAX_DOOR) out.add(`Puerta de ${cm(small)} cm de ancho: lo estándar es máximo ${MAX_DOOR / 10} cm. Pon más puertas para que no se cuelgue.`)
    if (!p.mdf && /^(Repisa|Entrepa)/i.test(p.n) && !/flotante|trabajo|monitor/i.test(p.n) && (uso || big > MAX_SHELF)) {
      const aviso = uso && shelfWarning(big, small, esp, uso)
      if (aviso) out.add(aviso)
      else if (!uso) out.add(`«${p.n}» de ${cm(big)} cm sin apoyo: de más de ${MAX_SHELF / 10} cm se pandea con el peso. Pon una división o un refuerzo.`)
    }
    if (/^Tapa de caj/i.test(p.n) && big > MAX_DRAWER) out.add(`Cajón de ${cm(big)} cm de ancho: de más de ${MAX_DRAWER / 10} cm usa corredera reforzada o pártelo en 2 cajones.`)
  }
  return [...out]
}

// ── Las reglas, para leerlas en el taller ───────────────────────────────────────────────────────────────────────────
export type StandardGroup = { title: string; rules: string[] }

export function shopStandards(cfg: Pick<QuoterConfig, 'esp' | 'hojaL' | 'hojaA' | 'sierra' | 'refile' | 'holgCajon'>): StandardGroup[] {
  return [
    { title: 'Tablero y corte', rules: [
      `Melamina de ${cfg.esp} mm en hoja de ${cfg.hojaL / 1000} × ${cfg.hojaA / 1000} m. Fondos de MDF de 3 mm.`,
      `La sierra se come ${cfg.sierra} mm por corte${cfg.refile > 0 ? ` y se refilan ${cfg.refile} mm de la orilla de la hoja antes de medir` : '; la hoja se usa completa, sin refilar la orilla'}.`,
      'Corta siempre a la medida de la app, en milímetros. No redondees ni «compenses» a ojo.',
      'Primero los cortes largos de lado a lado; después, las piezas de cada tira.',
    ] },
    { title: 'Cantos', rules: [
      'Canto delgado en lo que se ve del cuerpo (el frente de laterales, repisas, base y divisiones).',
      'Canto grueso de 2 mm en los 4 lados de puertas, tapas de cajón y cubiertas.',
      'Se enchapa antes de armar. Lo que va contra la pared o tapado por otra pieza no lleva canto.',
    ] },
    { title: 'La caja', rules: [
      'La base y las repisas van entre los laterales; el techo, entre ellos o encima según el mueble.',
      'Tornillo de 4 × 50 con barreno guía de 3 mm: a 50 mm de cada orilla y uno al centro si el fondo pasa de 400 mm.',
      'Zoclo de 80 mm (100 en cocina), metido 50 mm del frente.',
      'Repisa cargada (libros, trastes): lo ideal es no pasar de 90 cm sin apoyo.',
      `Repisa metida 20 mm del frente. De más de ${MAX_SHELF / 10} cm de largo lleva división o refuerzo.`,
      'Repisas movibles: barrenos de 5 mm a 50 mm del frente y de atrás, cada 32 mm.',
    ] },
    { title: 'Fondos', rules: [
      'Sobrepuesto: mide lo mismo que el mueble por atrás y va clavado cada 12 cm.',
      'Embutido: 22 mm menos de alto y de ancho; entra en ranura de 4 × 8 mm.',
      'Antes de clavar mide las dos diagonales: si miden igual, está a escuadra.',
    ] },
    { title: 'Puertas', rules: [
      'Ancho de cada puerta = (ancho del mueble − 6 mm − 10 mm por cada junta entre puertas) ÷ número de puertas.',
      `Ninguna puerta de más de ${MAX_DOOR / 10} cm de ancho: se cuelga.`,
      'Bisagras según el alto: hasta 90 cm, 2; hasta 150 cm, 3; hasta 200 cm, 4; más alta, 5.',
      'Cazoleta de 35 mm a 12.5 mm de profundidad, con el centro a 22 mm del canto. La primera y la última, a 100 mm de cada extremo.',
      'Base de la bisagra en el lateral: línea a 37 mm del canto del frente.',
      'Luz de 3 mm pareja alrededor.',
    ] },
    { title: 'Cajones', rules: [
      'La caja mide 26 mm menos que su hueco (13 mm por corredera de cada lado).',
      'Alto de la caja = alto de la tapa − 40 mm (nunca menos de 80 ni más de 250).',
      `Corredera: la más larga que quepa dejando ${cfg.holgCajon} mm libres atrás. El lateral mide lo de la corredera (hasta 30 mm más si cabe).`,
      'Fondo de 3 mm en ranura de 4 × 8 mm, a 18 mm del borde de abajo.',
      'La tapa se pone al final, desde dentro, con 3 mm de luz.',
    ] },
    { title: 'Medidas de uso', rules: [
      'Cocina: bajos de 90 cm con cubierta y 60 de fondo; alacena de 30 a 35 de fondo, a 50–60 cm sobre la cubierta.',
      'Clóset: fondo de 55 a 60 cm. Tubo para ropa corta a 100 cm y para ropa larga a 150 cm de espacio libre.',
      'Escritorio de 75 cm de alto con 60 cm libres para las piernas. Buró a ras del colchón.',
      'Mueble de más de 1.50 m de alto: se fija a la pared.',
    ] },
  ]
}

// ── Conteo exacto de material de una obra ───────────────────────────────────────────────────────────────────────────
export type BoardCount = {
  /** «Tablero», «Fondo 3 mm» o, si la obra lleva varios, el tablero: «Madera 18». */
  kind: string
  /** Hojas enteras que se abren. */
  hojas: number
  /** Retazos del taller que se aprovechan. */
  retazos: number
  /** m² en piezas, m² de las hojas y retazos que se abren, y lo que sobra. */
  m2Piezas: number
  m2Abierto: number
  m2Sobra: number
  /** % aprovechado de lo que se abre. */
  pct: number
  /** Sobrantes que vale la pena guardar (mm), de mayor a menor. */
  guardar: { l: number; a: number }[]
}
export type MaterialCount = { boards: BoardCount[]; canto: { d: number; g: number }; herrajes: string[]; menudos: string[] }

const r2 = (x: number) => Math.round(x * 100) / 100

/** Cuánto se ocupa y cuánto sobra: hojas, m², retazos para guardar, metros de canto (con 10 % de merma) y herrajes. */
export function materialCount(sheets: CutSheet[], pieces: BPiece[], hw: Hardware, suave = false, apoyo?: ApoyoObra, cubiertas: CubiertaObra[] = []): MaterialCount {
  const boards: BoardCount[] = [...new Set((['Tablero', 'Fondo 3 mm'] as const).flatMap((k) => sheets.filter((s) => s.kind === k).map(tipoDeHoja)))].flatMap((kind) => {
    const list = sheets.filter((s) => tipoDeHoja(s) === kind)
    if (!list.length) return []
    const m2Piezas = list.reduce((a, s) => a + s.steps.reduce((b, p) => b + p.w * p.h, 0), 0) / 1e6
    const m2Abierto = list.reduce((a, s) => a + s.l * s.a, 0) / 1e6
    const guardar = list.flatMap((s) => s.rest ?? []).sort((x, y) => y.l * y.a - x.l * x.a)
    return [{ kind, hojas: list.filter((s) => !s.offcut).length, retazos: list.filter((s) => s.offcut).length, m2Piezas: r2(m2Piezas), m2Abierto: r2(m2Abierto), m2Sobra: r2(Math.max(0, m2Abierto - m2Piezas)), pct: m2Abierto > 0 ? Math.round((m2Piezas / m2Abierto) * 100) : 0, guardar }]
  })
  const e = edgeLength(pieces)
  const f = fasteners(pieces, hw)
  const tramos = Math.ceil(hw.tubo / 3 - 1e-9)
  // Las patas de madera y ruedas de la obra van en lugar de las niveladoras de ese mueble.
  const herrajes = [...hardwareList(apoyo ? { ...hw, pata: apoyo.niveladoras } : hw, f.tornillos, suave, { screws: f.screws, angulos: f.angulos, tramos, apoyo: { tipo: 'normal', n: 0 } }), ...(apoyo?.otros ?? []).map((a) => `${a.n} ${apoyoNombre(a).toLowerCase()}`), ...cubiertas.map(cubiertaTexto)]
  const menudos = [...(f.tapas ? [`${f.tapas} tapa tornillos`] : []), ...(f.clavos ? [`${f.clavos} clavos o grapas para los fondos`] : [])]
  return { boards, canto: { d: Math.ceil(e.d * 1.1 * 10) / 10, g: Math.ceil(e.g * 1.1 * 10) / 10 }, herrajes, menudos }
}
