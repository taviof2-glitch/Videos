// Módulos sueltos de cocina, muebles de baño y de negocio (recepción, mostrador, exhibidor).
// En los que se atienden por atrás (barras, mostradores, islas) el frente del 3D es el lado de las puertas y los cajones; el cliente queda atrás.
import { enBanco, GOLA_BAJOS, golaFits, patasDe, templateOf, type BaseState } from '../bases'
import { DESIGN_KEY, enBancoDeMaterial, leaf, split, type Cuerpo, type Design, type DNode, type PiezaLibre } from '../design'
import { CUBIERTA_ESP } from '../designEdit'
import { espacio, int, juntos, paraCajones, paraFrente, type Arma, type Familia, type V } from './comun'

type Caja = [x: number, y: number, z: number, w: number, h: number, d: number]
/** Una pieza de tablero suelta; el grueso va en la medida de su `eje`. */
const tabla = (id: string, n: string, eje: PiezaLibre['eje'], [x, y, z, w, h, d]: Caja, e = 'D---', mas: Partial<PiezaLibre> = {}): PiezaLibre => ({ id, n, mat: 'tablero', eje, x, y, z, w, h, d, e, ...mas })
const cuerpo = (id: string, [x, y, z, w, h, d]: Caja, design: Partial<Design> & { root: DNode }, n?: string): Cuerpo => ({ id, ...(n && { n }), x, y, z, w, h, d, design: { zoclo: 0, fondo: false, armado: { fondo: 'sobrepuesto' }, ...design } })
/** Solo piezas sueltas y otras cajas, sin caja principal. */
const suelto = (mide: Arma['mide'], resto: NonNullable<Arma['resto']>): Arma => ({ root: leaf(), zoclo: 0, mide, resto: { fondo: false, sinCaja: true, ...resto } })
const fondoDe = (s: BaseState): Pick<Design, 'fondo' | 'armado'> => ({ fondo: s.opts.fondo !== 'ninguno', armado: { fondo: s.opts.fondo === 'embutido' ? 'embutido' : 'sobrepuesto' } })
const entre = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
/** La cubierta comprada de «Incluir cubierta»: va encima del alto del catálogo. */
const comprada = (s: BaseState, f = 0): { alto: number; cubierta?: Design['cubierta'] } => {
  if (!s.opts.cubierta) return { alto: 0 }
  const mat = s.opts.cubiertaTipo ?? 'post', esp = CUBIERTA_ESP[mat]
  return { alto: esp, cubierta: { mat, esp, vuelo: { f, i: 0, d: 0 } } }
}
/** Un fondo que solo tapa una parte del mueble, clavado por atrás. */
const fondoEn = (s: BaseState, id: string, n: string, W: number, y: number, h: number): PiezaLibre[] => (s.opts.fondo === 'ninguno' || h < 20 ? [] : [{ id, n, mat: 'mdf', eje: 'z', x: 0, y, z: -3, w: W, h, d: 3, e: '----' }])
const GOLA = { no: 'La gola de las alacenas y las torres todavía no se edita en 3D. Ponle jaladera para poder pasarlo.' }
/** En los bajos la gola pasa como la jaladera del diseño; las alacenas y las torres se abren de otro modo y no pasan. */
const conGola = (f: Familia[string]): Familia[string] => (v, s) => {
  if (!s.opts.gola || !golaFits(s.key)) return f(v, s)
  const a = GOLA_BAJOS.includes(s.key) ? f(v, s) : GOLA
  return 'no' in a ? a : { ...a, resto: { ...a.resto, jala: { k: 'gola' } } }
}

/** Bajo de cocina o de lavabo: la caja va sobre patas niveladoras, el zoclo aparte abajo y la cubierta encima. */
const bajoCocina = (v: V, s: BaseState, root: DNode, conFondo: boolean): Arma => {
  const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, c = comprada(s, 20), f = fondoDe(s)
  return suelto({ ancho: W, alto: 100 + H + c.alto, fondo: D }, {
    ...(c.cubierta && { cubierta: c.cubierta }), libres: [tabla('zoclo', 'Zoclo', 'z', [0, 0, D - 60 - e, W, 100, e])],
    cuerpos: [cuerpo('caja', [0, 100, 0, W, H, D], { root, arriba: 'amarres', fondo: conFondo && f.fondo, armado: { ...f.armado!, niveladoras: 4 } })],
  })
}
/** Donde ya hay banco de material: el alto es el del hueco, sin zoclo ni patas. */
const enSuBanco = (v: V, s: BaseState): Arma => { const c = comprada(s, 20); return { root: espacio(int(v.puertas), 0), zoclo: 0, mide: { ancho: v.ancho, alto: v.alto + c.alto, fondo: v.fondo }, resto: { ...enBancoDeMaterial(), ...(c.cubierta && { cubierta: c.cubierta }) } } }
/** Alacena: dos soportes y su tira de atrás para colgarla. */
const colgado = (v: V, s: BaseState): Arma => ({ root: espacio(int(v.puertas), int(v.repisas)), zoclo: 0, resto: { armado: { ...fondoDe(s).armado!, soportes: 2, traseras: 1 } } })

/** Espejo del vanity: cuerpo aparte de 5 cm de fondo, arriba del mueble. */
const espejoVanity = (W: number, y: number, E: number, e: number): PiezaLibre[] => [
  tabla('respaldo', 'Respaldo del espejo', 'z', [0, y, 50 - e, W, E, e], 'GGGG'),
  tabla('bast_l', 'Bastidor del espejo (largo)', 'y', [0, y, 0, W, e, 50 - e], 'D---', { q: 2, paso: { y: E - e } }),
  tabla('bast_a', 'Bastidor del espejo (alto)', 'x', [0, y + e, 0, e, E - 2 * e, 50 - e], 'D---', { q: 2, paso: { x: W - e } }),
  { id: 'espejo', n: 'Espejo', mat: 'espejo', eje: 'z', x: 0, y, z: 50, w: W, h: E, d: 3 },
]
/** Caja de baño sin fondo, con sus traseras. El espejo de arriba se cuenta en el alto. */
const vanity = (v: V, s: BaseState, root: DNode, zoclo: number): Arma | { no: string } => {
  const { ancho: W, alto: H, fondo: D } = v, c = comprada(s, 20), E = v.espejo >= 200 ? v.espejo : 0
  const caja: Omit<Design, 'root'> = { zoclo, fondo: false, arriba: 'amarres', armado: { fondo: 'sobrepuesto', traseras: zoclo ? 1 : 2 } }
  if (!E) return { root, zoclo, mide: { ancho: W, alto: H + c.alto, fondo: D }, resto: { fondo: false, arriba: 'amarres', armado: caja.armado, ...(c.cubierta && { cubierta: c.cubierta }) } }
  if (c.cubierta) return { no: 'Con cubierta comprada y espejo arriba todavía no se edita en 3D. Quítale el espejo y cotízalo aparte para poder pasarlo.' }
  return suelto({ ancho: W, alto: H + E, fondo: D }, { libres: espejoVanity(W, H, E, s.opts.esp), cuerpos: [cuerpo('mueble', [0, 0, 0, W, H, D], { ...caja, root }, 'El mueble')] })
}
const vanityCaja = (zoclo: number): Familia[string] => (v, s) => {
  const W = v.ancho, e = s.opts.esp, nc = int(v.cajones), n0 = int(v.puertas), colW = !nc ? 0 : n0 ? entre(Math.round(W * 0.4), 250, 450) : W, lado = W - colW >= 250
  const puertas = espacio(lado ? n0 : 0, lado ? int(v.repisas) : 0)
  return vanity(v, s, !nc ? puertas : colW === W ? leaf('cajones', nc) : split('col', [puertas, leaf('cajones', nc)], [null, Math.round(colW - 1.5 * e - 2)]), zoclo)
}

const ARMA: Familia = {
  // ── Cocina ──
  coc_bajo: conGola((v, s) => enBanco(s) ? enSuBanco(v, s) : bajoCocina(v, s, espacio(int(v.puertas), int(v.repisas)), true)),
  coc_caj: conGola((v, s) => bajoCocina(v, s, leaf('cajones', Math.max(1, int(v.cajones))), true)),
  coc_fregadero: conGola((v, s) => enBanco(s) ? enSuBanco(v, s) : bajoCocina(v, s, espacio(int(v.puertas), 0), false)),
  alacena: conGola((v, s) => colgado(v, s)),
  sobre_refri: conGola((v, s) => colgado(v, s)),
  columna_horno: conGola((v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, nc = int(v.cajones), abajo = v.base - 100, arriba = H - v.base - v.nicho - 50, Wi = W - 2 * e
    // Del piso: zoclo, cajones, el horno sobre su entrepaño (a `base`), la rejilla y, si queda lugar, el gabinete de arriba.
    const cajones = nc ? leaf('cajones', nc) : leaf(), hueco = leaf(), hondo = abajo - 2 * e, alHorno = v.nicho + 50
    if (arriba < 60 + 2 * e) return { no: 'Arriba del horno casi no queda lugar: hazla más alta para poder pasarla al 3D.' }
    const repisa = arriba > 500 ? 1 : 0, puerta = arriba > 200 ? espacio(1, repisa) : leaf()
    // Atrás del horno va abierto: los fondos son dos y no llegan ahí.
    return { root: split('row', [puerta, hueco, cajones], [null, alHorno, hondo]), zoclo: 100, resto: {
      fondo: false, armado: { fondo: 'sobrepuesto', niveladoras: 4 },
      libres: [tabla('rejilla', 'Rejilla de ventilación (frente)', 'z', [e, v.base + v.nicho, D - e, Wi, 50, e]), ...fondoEn(s, 'fondo_abajo', 'Fondo de abajo', W, 100, abajo), ...fondoEn(s, 'fondo_arriba', 'Fondo de arriba', W, H - arriba, arriba)],
    } }
  }),
  portamicro: (v, s) => {
    const e = s.opts.esp
    return { root: split('row', [leaf(), espacio(int(v.puertas), 1)], [null, paraFrente(Math.max(200, v.alto - 484 - e), e, true)]), zoclo: 80, resto: { cubierta: { mat: 'tablero', esp: e, vuelo: { f: 0, i: 0, d: 0 } } } }
  },
  cocinero: (v, s) => {
    const e = s.opts.esp, H = v.alto, hueco = int(v.hueco), arriba = Math.max(0, H - 750 - hueco), nc = int(v.cajones), pb = int(v.puertasBajo)
    // La tabla que divide los cajones de las puertas es la repisa del bajo.
    const bajo = nc ? split('row', [leaf('cajones', nc), espacio(pb, 0)], [paraCajones(nc, 150, e, false), null]) : espacio(pb, 1), alto = espacio(int(v.puertasArriba), arriba > 500 ? 2 : 1), partes: DNode[] = []
    if (arriba > 0) partes.push(alto)
    if (hueco || !arriba) partes.push(leaf())
    return { root: split('row', [...partes, bajo], partes.length > 1 ? [arriba - 2 * e, null, 750 - 2 * e] : [null, 750 - 2 * e]), zoclo: 0, resto: { armado: { ...fondoDe(s).armado!, niveladoras: 4 } } }
  },
  isla: (v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, c = comprada(s), Dc = Math.max(400, D - v.vuelo - e), hc = H - 100 - (c.cubierta ? 0 : e), nc = int(v.cajones), z = D - Dc
    const lado = espacio(int(v.puertas), int(v.repisas))
    return suelto({ ancho: W, alto: H + c.alto, fondo: D }, {
      cubierta: c.cubierta ?? { mat: 'tablero', esp: e, vuelo: { f: 0, i: 20, d: 20 } },
      libres: [tabla('panel', 'Panel visto (lado del comedor)', 'z', [0, 100, z - e, W, hc, e], 'GGGG'), tabla('zoclo', 'Zoclo', 'z', [0, 0, D - 60 - e, W, 100, e])],
      cuerpos: [cuerpo('caja', [0, 100, z, W, hc, Dc], { root: nc ? split('col', [leaf('cajones', nc), lado]) : lado, arriba: 'amarres', armado: { fondo: 'sobrepuesto', niveladoras: 6 } })],
    })
  },
  barra: (v, s) => {
    if (v.repisero === 1) return { no: 'Lleva repisero colgado del techo y ese todavía no se edita en 3D. Quítaselo para poder pasarla.' }
    const W = v.ancho, H = v.alto, e = s.opts.esp, comp = comprada(s), rep = v.repisero === 2, n = rep ? int(v.repNiveles) : 0
    if (rep && comp.cubierta) return { no: 'Con cubierta comprada y repisero encima todavía no se edita en 3D. Quítale el repisero para poder pasarla.' }
    // Aquí el alto del catálogo ya cuenta la cubierta, comprada (3 cm) o de tablero.
    const Hb = H - (comp.cubierta ? comp.alto : e), BL = Math.min(v.baseLargo, W), BD = Math.min(v.fondo, 600), x = (W - BL) / 2, z = Math.max(0, 580 - BD), Wi = BL - 2 * e
    const nc = int(v.cajones), np = int(v.puertas), r = int(v.repisas), lado = espacio(np, r), sop = (v.base ? 0 : Math.max(2, Math.ceil(W / 600))) + (rep ? 2 : 0), alto = n * v.repSep, xr = (W - v.repLargo) / 2
    const cuerpos = v.base === 1 ? [cuerpo('base', [x, 0, z, BL, Hb, BD], { root: !nc ? lado : np ? split('col', [lado, leaf('cajones', nc)], [null, Math.min(450, Math.floor(Wi / 2))]) : leaf('cajones', nc), arriba: 'amarres', ...fondoDe(s) }, 'La base')] : []
    const libres = [
      ...(v.base === 2 ? [tabla('costado', 'Costado de la base', 'x', [x, 0, z, e, Hb, BD], 'D-DD', { q: 2, paso: { x: BL - e } }), tabla('piso', 'Piso de la base', 'y', [x + e, 0, z, Wi, e, BD]), tabla('travesano', 'Travesaño trasero', 'z', [x + e, Hb - 100, z, Wi, 100, e], '----')] : []),
      ...(rep ? [tabla('cubierta', 'Cubierta', 'y', [0, Hb, 0, W, e, 600], 'GGGG'), tabla('rep_costado', 'Costado del repisero', 'x', [xr, H, 0, e, alto, v.repFondo], 'D-DD', { q: 2, paso: { x: v.repLargo - e } }), tabla('rep_repisa', 'Repisa del repisero', 'y', [xr + e, H + v.repSep - e, 0, v.repLargo - 2 * e, e, v.repFondo], 'D---', { q: n, paso: { y: v.repSep } })] : []),
    ]
    return suelto({ ancho: W, alto: H + alto, fondo: 600 }, {
      ...(!rep && { cubierta: comp.cubierta ?? { mat: 'tablero' as const, esp: e, vuelo: { f: 0, i: 0, d: 0 } } }), ...(libres.length && { libres }), ...(cuerpos.length && { cuerpos }),
      armado: { fondo: 'sobrepuesto', ...(v.base && { niveladoras: 4 }), ...(sop && { soportes: sop }) },
    })
  },
  // ── Baño ──
  lavabo: (v, s) => bajoCocina(v, s, espacio(int(v.puertas), 0), false),
  botiquin: (v) => ({ root: espacio(Math.max(1, int(v.puertas)), int(v.repisas)), zoclo: 0, soportes: 2 }),
  columna_bano: (v, s) => {
    const e = s.opts.esp, nc = int(v.cajones), n = int(v.puertas), r = int(v.repisas), arriba = Math.max(1, n)
    // Cada puerta tapa su nivel: las tablas que los dividen cuentan como repisas, y las que sobran van adentro, de abajo hacia arriba.
    const q = Math.max(0, r - (arriba - 1) - (nc ? 1 : 0)), niveles = Array.from({ length: arriba }, (_, i) => espacio(n ? 1 : 0, Math.floor(q / arriba) + (arriba - 1 - i < q % arriba ? 1 : 0)))
    return { root: juntos('row', [...niveles, ...(nc ? [leaf('cajones', nc)] : [])], [...niveles.map(() => null), ...(nc ? [paraCajones(nc, 180, e, true)] : [])]), zoclo: 80 }
  },
  sobre_wc: (v, s) => {
    const { ancho: W, alto: H } = v, e = s.opts.esp, G = Math.min(v.gabinete, H - 600), Wi = W - 2 * e
    // Abajo va libre, sin base ni fondo.
    return { root: split('row', [espacio(int(v.puertas), int(v.repisas)), leaf()], [G - 2 * e, null]), zoclo: 0, resto: {
      sinBase: true, fondo: false, libres: [tabla('amarre', 'Amarre trasero', 'z', [e, 100, 0, Wi, 100, e], '----', { q: 2, paso: { y: H - G - 200 } }), ...fondoEn(s, 'fondo', 'Fondo', W, H - G, G)],
    } }
  },
  vanity: vanityCaja(100),
  vanity_flotado: vanityCaja(0),
  vanity_doble: (v, s) => {
    const nc = int(v.cajones), n = entre(int(v.puertas), 1, 2), r = int(v.repisas), lado = () => espacio(n, r)
    return vanity(v, s, nc ? split('col', [lado(), leaf('cajones', nc), lado()], [null, entre(Math.round(v.ancho * 0.25), 300, 500) - s.opts.esp - 2, null]) : split('col', [lado(), lado()]), 100)
  },
  cubierta_lavabo: (v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, h = Math.max(30, H - 2 * e), n = Math.max(1, Math.floor(W / 450) - 1), paso = (W - e) / (n + 1)
    return suelto({ ancho: W, alto: H, fondo: D }, { libres: [
      tabla('tapa', 'Tapa', 'y', [0, H - e, 0, W, e, D], 'GGGG'), tabla('base', 'Base', 'y', [0, 0, 0, W, e, D], 'D-DD'), tabla('frente', 'Frente', 'z', [0, e, D - e, W, h, e]), tabla('trasera', 'Trasera', 'z', [e, e, 0, W - 2 * e, h, e], '----'),
      tabla('costado', 'Costado y costilla', 'x', [0, e, 0, e, h, D - e], 'D---', { q: 2, paso: { x: W - e } }), tabla('costilla', 'Costado y costilla', 'x', [paso, e, e, e, h, D - 2 * e], 'D---', { q: n, paso: { x: paso } }),
    ] })
  },
  vanity_maquillaje: (v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, E = v.espejo >= 200 ? v.espejo : 0, nc = int(v.cajones), colW = nc ? entre(Math.round(W * 0.35), 300, 400) : 0, der = Math.round(colW - 1.5 * e - 2), izq = nc ? W - 3 * e - der : W - 2 * e
    // Abierto abajo para las piernas; la tabla de abajo de los cajones hace de amarre y deja 8 cm libres al piso.
    const caja: Omit<Design, 'root'> = { zoclo: 0, sinBase: true, fondo: false, armado: { fondo: 'sobrepuesto' }, cubierta: { mat: 'tablero', esp: e, vuelo: { f: 0, i: 0, d: 0 } } }
    const root = nc ? split('col', [leaf(), split('row', [leaf('cajones', nc), leaf()], [null, Math.max(60, 80 - e)])], [null, der]) : leaf(), faldon = tabla('faldon', 'Faldón trasero', 'z', [e, H - e - 300, 0, izq, 300, e])
    if (!E) return { root, zoclo: 0, mide: { ancho: W, alto: H, fondo: D }, resto: { ...caja, libres: [faldon] } }
    return suelto({ ancho: W, alto: H + E, fondo: D }, {
      libres: [faldon, tabla('respaldo', 'Respaldo del espejo', 'z', [0, H, 0, W, E, e], 'GGGG'), { id: 'espejo', n: 'Espejo', mat: 'espejo', eje: 'z', x: 80, y: H + 80, z: e, w: W - 160, h: E - 160, d: 3 }],
      cuerpos: [cuerpo('mesa', [0, 0, 0, W, H, D], { ...caja, root }, 'La mesa')],
    })
  },
  // ── Negocio ──
  recepcion: (v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, Wi = W - 2 * e, h = 750 - e, nCaj = entre(int(v.cajoneras), 0, 2), nc = entre(int(v.cajones), 1, 4), alto = Math.floor((h - 3 * (nc + 1)) / nc)
    if (v.retorno > 0) return { no: 'Es en L: el retorno va en otra dirección y el editor solo arma muebles rectos.' }
    if (W > 2400) return { no: 'De más de 2.40 m se arma en tramos y así todavía no se edita en 3D.' }
    // Cajones de más de 30 cm no: lo que sobra queda abierto abajo.
    const cajones = () => (alto > 300 ? split('row', [leaf('cajones', nc), leaf()], [paraCajones(nc, 300, e, false, true), null]) : leaf('cajones', nc))
    return suelto({ ancho: W, alto: H, fondo: D }, {
      libres: [
        tabla('frente', 'Frente alto', 'z', [0, 100, 0, W, H - 100 - e, e], 'D-DD'), tabla('atencion', 'Cubierta de atención', 'y', [0, H - e, 0, W, e, 300], 'GGGG'), tabla('trabajo', 'Cubierta de trabajo', 'y', [e, h, e, Wi, e, D - 60], 'G---'),
        tabla('zoclo', 'Zoclo', 'z', [e, 0, e, Wi, 100, e], '----'), tabla('amarre', 'Amarre', 'z', [e, h - 100, e, Wi, 100, e], '----'), tabla('amarre2', 'Amarre', 'z', [e, H - e - 100, e, Wi, 100, e], '----'),
        tabla('costado', 'Costado', 'x', [0, 0, e, e, H - e, D - e], 'DD-D', { q: 2, paso: { x: W - e } }), tabla('soporte', 'Soporte intermedio', 'x', [(W - e) / 2, 0, 2 * e, e, h, D - 80]),
      ],
      ...(nCaj && { cuerpos: Array.from({ length: nCaj }, (_, i) => cuerpo(`cajonera${i + 1}`, [i ? W - e - 450 : e, 0, 2 * e, 450, h, D - 80], { root: cajones(), fondo: true }, nCaj > 1 ? `Cajonera ${i + 1}` : 'Cajonera')) }),
    })
  },
  mostrador: (v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, c = comprada(s, 20)
    return suelto({ ancho: W, alto: H - e + (c.cubierta ? c.alto : e), fondo: D }, {
      cubierta: c.cubierta ?? { mat: 'tablero', esp: e, vuelo: { f: 40, i: 20, d: 20 } }, libres: [tabla('frente', 'Frente', 'z', [0, 0, 0, W, H - e, e], 'D-DD')],
      cuerpos: [cuerpo('caja', [0, 0, e, W, H - e, D - e], { root: espacio(int(v.puertas), int(v.repisas)), arriba: 'abierto' })],
    })
  },
  exhibidor: (v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, n = int(v.puertas), r = Math.max(1, int(v.repisas))
    // La tabla de arriba de la bodega es una de las repisas. El copete va entre los costados, al frente.
    return { root: n ? split('row', [espacio(0, r - 1), espacio(n, 0)], [null, paraFrente(600, e, true)]) : espacio(0, r), zoclo: 80, ...(v.copete && { resto: { libres: [tabla('copete', 'Copete para letrero', 'z', [e, H - e - 200, D - e, W - 2 * e, 200, e], 'GGGG')] } }) }
  },
  caja_cobro: (v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, nc = int(v.cajones), r = int(v.repisas), h = H - e
    // El frente visto cierra por el lado del cliente; atrás de él la caja, con la cubierta de trabajo a 75 cm.
    const cajones = split('row', [leaf('cajones', nc), leaf()], [paraCajones(nc, 150, e, false), null])
    return suelto({ ancho: W, alto: H, fondo: D }, {
      libres: [tabla('atencion', 'Repisa de atención', 'y', [0, h, 0, W, e, 300], 'GGGG'), tabla('frente', 'Frente visto', 'z', [0, 80, 0, W, h - 80, e], 'GGGG'), tabla('zoclo', 'Zoclo', 'z', [e, 0, 0, W - 2 * e, 80, e])],
      cuerpos: [cuerpo('caja', [0, 0, e, W, h, D - e], { root: split('row', [leaf(), nc ? split('col', [espacio(0, r), cajones], [null, 400]) : espacio(0, r)], [null, 750 - e]), sinBase: true, arriba: 'abierto' })],
    })
  },
  estacion_barberia: (v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, nc = int(v.cajones), r = int(v.repisasArriba), y = Math.min(900, H - 920 - 120 * r), n = W > 1220 ? 2 : 1
    if (y < 850) return { no: 'Con ese alto no caben el espejo y sus repisas: hazla más alta o quítale una repisa.' }
    return suelto({ ancho: W, alto: H, fondo: D }, {
      armado: { fondo: 'sobrepuesto', soportes: 6 + 2 * r },
      libres: [
        tabla('panel', n > 1 ? 'Panel trasero (en 2 partes)' : 'Panel trasero', 'z', [0, 0, 0, W / n, H, e], 'DDDD', n > 1 ? { q: 2, paso: { x: W / 2 } } : {}), tabla('trabajo', 'Repisa de trabajo', 'y', [0, 850 - e, e, W, e, D - e], 'GGGG'),
        { id: 'espejo', n: 'Espejo', mat: 'espejo', eje: 'z', x: 50, y, z: e, w: W - 100, h: 900, d: 3 }, ...(r ? [tabla('flotante', 'Repisa flotante', 'y', [0, y + 920, e, W, e, 150], 'GGGG', { q: r, paso: { y: 120 } })] : []),
      ],
      cuerpos: [cuerpo('cajones', [0, 850 - e - 180, e, W, 180, D - 20 - e], { root: nc ? juntos('col', Array.from({ length: nc }, () => leaf('cajones', 1))) : leaf(), arriba: 'abierto' }, 'La caja de cajones')],
    })
  },
  // ── Comedor y sala ──
  vitrina: (v, s) => {
    const e = s.opts.esp, z = patasDe(s) ? 0 : 80, B = Math.max(0, Math.min(v.bajo, v.alto - 500)), vidrio = { ...espacio(v.ancho > 500 ? 2 : 1, int(v.repisas)), vidrio: true as const }
    if (B > 0 && B < z + 200) return { no: 'La parte cerrada de abajo queda muy baja: ponle 28 cm o más, o quítasela.' }
    return { root: B ? split('row', [vidrio, espacio(int(v.puertas), 1)], [null, paraFrente(B - z - 4, e, true)]) : vidrio, zoclo: z }
  },
  cantina: (v, s) => {
    const { ancho: W, alto: H, fondo: D } = v, e = s.opts.esp, z = v.vuelo
    // La barra vuela hacia el cliente (atrás): ese vuelo cuenta en el fondo.
    return suelto({ ancho: W, alto: H, fondo: D + z }, {
      cubierta: { mat: 'tablero', esp: e, vuelo: { f: 0, i: 20, d: 20 } }, libres: [tabla('frente', 'Frente visto', 'z', [0, 80, z, W, H - e - 80, e], 'GGGG'), ...((s.opts.tv ?? 0) >= 5 ? [] : [tabla('zoclo', 'Zoclo', 'z', [e, 0, z + e, W - 2 * e, 80, e])])],
      cuerpos: [cuerpo('caja', [0, 0, z + e, W, H - e, D - e], { root: espacio(int(v.puertas), int(v.repisas)), zoclo: 80, arriba: 'abierto' })],
    })
  },
  cava: (v, s) => {
    const cols = Math.max(2, int(v.columnas)), filas = Math.max(2, int(v.filas))
    // En el catálogo repisas y divisiones se cruzan con muescas; aquí las divisiones van enteras y cada columna lleva sus repisas.
    return { root: split('col', Array.from({ length: cols }, () => leaf('repisas', filas - 1))), zoclo: 80, resto: { cubierta: { mat: 'tablero', esp: s.opts.esp, vuelo: { f: 0, i: 0, d: 0 } } } }
  },
}

/** Fuera de las medidas que acepta el editor no se podría guardar: mejor decirlo antes de pasarlo. */
const conLimites = (f: Familia[string]): Familia[string] => (v, s) => {
  const a = f(v, s)
  if ('no' in a) return a
  const m = a.mide ?? { ancho: v.ancho, alto: v.alto, fondo: v.fondo }
  for (const { k, min = 0, max = Infinity } of templateOf(DESIGN_KEY).fields) {
    const x = m[k as keyof typeof m]
    if (x < min || x > max) return { no: `El editor 3D arma muebles de ${min / 10} a ${max / 10} cm de ${k} y este mide ${Math.round(x) / 10}.` }
  }
  return a
}
export const GABINETES: Familia = Object.fromEntries(Object.entries(ARMA).map(([k, f]) => [k, conLimites(f)]))
