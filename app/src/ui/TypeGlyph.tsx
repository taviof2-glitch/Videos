// Dibujitos para elegir qué se va a cotizar (madera clara, herrajes oscuros). Solo adorno: el nombre va al lado.
const W = '#e6d2ac', WD = '#b98f5e', K = '#2c2c2e', F = '#c3ceca', S = '#8f969d'
const r = (x: number, y: number, w: number, h: number, fill = W, rx = 1.5) => <rect x={x} y={y} width={w} height={h} rx={rx} fill={fill} stroke="#8b7654" strokeWidth={0.8} />
const l = (d: string, stroke = K, w = 1.6) => <path d={d} fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" />

const thin = '#8b7654'
const c = (cx: number, cy: number, rad: number, fill = K) => <circle cx={cx} cy={cy} r={rad} fill={fill} />
/** Dibujos de los muebles de Bases, por su clave. */
const BY_KEY: Record<string, () => React.ReactNode> = {
  buro: () => <>{r(9, 9, 22, 23)}{l('M9 20.5h22', thin, 0.8)}{l('M17 15h6M17 26h6')}{l('M11.5 32v4M28.5 32v4', WD, 2.2)}</>,
  comoda: () => <>{r(5, 8, 30, 26)}{l('M5 16.7h30M5 25.3h30', thin, 0.8)}{l('M17 12.4h6M17 21h6M17 29.6h6')}</>,
  coc_caj: () => <>{r(3, 6, 34, 3, WD, 1)}{r(8, 9, 24, 26)}{l('M8 17.7h24M8 26.3h24', thin, 0.8)}{l('M17 13.4h6M17 22h6M17 30.6h6')}</>,
  zapatera: () => <>{r(7, 5, 26, 30, '#f5f1e8')}{l('M9 14.5l22-3M9 23.5l22-3M9 32.5l22-3', WD, 1.8)}</>,
  librero: () => <>{r(8, 4, 24, 32, '#f5f1e8')}{l('M8 12h24M8 20h24M8 28h24', WD, 1.6)}{r(11, 6, 3, 6, '#aebfd0', 0.5)}{r(15, 7, 3, 5, '#d9b7a6', 0.5)}{r(23, 14, 3, 6, '#b9c9b4', 0.5)}{r(12, 22, 3, 6, '#d9b7a6', 0.5)}</>,
  multiusos8: () => <>{r(5, 5, 30, 30, '#f5f1e8')}{l('M5 20h30M12.5 5v30M20 5v30M27.5 5v30', WD, 1.5)}</>,
  repisa: () => <>{l('M5 15h30', WD, 3.6)}{l('M9 28h22', WD, 3.6)}{r(10, 7, 3, 6, '#aebfd0', 0.5)}{r(14, 8, 3, 5, '#d9b7a6', 0.5)}{c(25, 23.5, 2.6, '#b9c9b4')}</>,
  cubo: () => <>{r(5, 5, 14, 14, '#f5f1e8')}{r(21, 5, 14, 14, '#f5f1e8')}{r(5, 21, 14, 14, '#f5f1e8')}{r(21, 21, 14, 14, '#f5f1e8')}</>,
  esquinero_repisas: () => <>{l('M8 4v32', WD, 2.6)}{l('M8 12h9M8 20h15M8 28h21M8 36h26', WD, 2.2)}</>,
  tocador: () => <><rect x={13} y={3} width={14} height={15} rx={7} fill={F} stroke={thin} strokeWidth={0.8} />{r(4, 20, 32, 4, WD, 1)}{r(6, 24, 10, 9)}{l('M9 28.5h4')}{l('M33 24v12M7 33v3', WD, 2.2)}</>,
  cabecera_buros: () => <>{r(3, 6, 34, 15, WD, 2)}{r(11, 20, 18, 9, '#f5f1e8', 2.5)}{r(3, 22, 7, 11)}{r(30, 22, 7, 11)}{l('M5 27h3M32 27h3', K, 1.3)}</>,
  litera: () => <>{l('M6 4v32M34 4v32', WD, 2.6)}{r(6, 10, 28, 5, '#f5f1e8', 2)}{r(6, 26, 28, 5, '#f5f1e8', 2)}{l('M25 15v11M30 15v11M25 19h5M25 22.5h5', K, 1.1)}</>,
  cama_alta: () => <>{l('M6 4v32M22 9v27', WD, 2.6)}{r(6, 8, 28, 5, '#f5f1e8', 2)}{r(23, 29, 12, 7)}{r(27, 22, 8, 7)}{r(31, 15, 4, 7)}</>,
  torre_castillo: () => <>{r(11, 15, 18, 21)}{r(11, 11, 4, 4)}{r(18, 11, 4, 4)}{r(25, 11, 4, 4)}<path d="M13 11 20 3l7 8z" fill="#d9b7a6" stroke={thin} strokeWidth={0.8} />{r(17, 27, 6, 9, WD, 3)}</>,
  mesa_centro: () => <>{r(4, 14, 32, 4, WD, 1)}{l('M8 18v14M32 18v14', thin, 2.2)}{l('M8 27h24', WD, 1.8)}</>,
  consola: () => <>{r(4, 9, 32, 4, WD, 1)}{r(6, 13, 28, 6)}{l('M13 16h4M23 16h4', K, 1.3)}{l('M8 19v17M32 19v17', thin, 2.2)}</>,
  carrito: () => <>{r(9, 7, 22, 23)}{l('M9 18.5h22', thin, 0.8)}{l('M17 13h6M17 24h6')}{c(13, 33.5, 2.4)}{c(27, 33.5, 2.4)}</>,
  planchador: () => <>{r(4, 10, 32, 4, F, 2)}{l('M12 14l16 21M28 14 12 35', S, 1.8)}</>,
  portamicro: () => <>{r(9, 3, 22, 34)}{r(12, 8, 16, 9, K, 1.5)}{l('M9 21h22', thin, 0.8)}{l('M18 25v5M22 25v5')}</>,
  columna_horno: () => <>{r(9, 3, 22, 34)}{r(12, 13, 16, 11, K, 1.5)}{l('M14 15.5h12', S, 1.2)}{l('M17 7h6M17 30h6')}</>,
  lavabo: () => <>{l('M20 11V6h5', S, 1.8)}{r(9, 11, 22, 5, '#f5f1e8', 2.5)}{r(6, 16, 28, 18)}{l('M20 16v18', thin, 0.8)}{l('M17 23v5M23 23v5')}</>,
  coc_fregadero: () => <>{l('M20 9V4h5', S, 1.8)}{r(3, 9, 34, 4, WD, 1)}{r(11, 9, 18, 4, F, 1.5)}{r(5, 13, 30, 21)}{l('M20 13v21', thin, 0.8)}{l('M17 21v5M23 21v5')}</>,
  torre: () => <>{r(11, 3, 18, 34)}{l('M11 21h18', thin, 0.8)}{l('M25.5 10v6M25.5 26v6')}</>,
  cocinero: () => <>{r(6, 3, 28, 11)}{l('M20 3v11', thin, 0.8)}{l('M17 7v4M23 7v4')}{r(4, 20, 32, 3, WD, 1)}{r(6, 23, 28, 13)}{l('M20 23v13', thin, 0.8)}{l('M17 27v4M23 27v4')}</>,
  esquinero_alto: () => <><path d="M5 6h30v14H19v0H5z" fill={W} stroke={thin} strokeWidth={0.8} />{l('M20 6v14', thin, 0.8)}{l('M16 11v4M24 11v4')}{l('M5 32h30', S, 1.2)}</>,
  ropero: () => <>{r(5, 3, 30, 26)}{l('M20 3v26', thin, 0.8)}{r(5, 29, 30, 7)}{l('M17 14v5M23 14v5M17 32.5h6')}</>,
  ropero_infantil: () => <>{r(6, 4, 28, 28, '#f5f1e8')}{l('M20 4v28', WD, 1.5)}{l('M8 9h10', S, 1.6)}{r(10, 10, 3, 9, '#aebfd0', 1)}{r(14, 10, 3, 7, '#d9b7a6', 1)}{r(21, 18, 12, 6)}{r(21, 25, 12, 6)}{l('M25 21h4M25 28h4', K, 1.2)}{l('M9 32v4M31 32v4', WD, 2.2)}</>,
  panel_tv: () => <>{r(6, 4, 28, 25, WD, 1.5)}{r(11, 9, 18, 11, K, 1.5)}{l('M8 34h24', WD, 3.2)}</>,
  centro_tv: () => <>{r(4, 4, 32, 20, WD, 1.5)}{r(11, 8, 18, 11, K, 1.5)}{r(4, 26, 32, 9)}{l('M13 30.5h4M23 30.5h4', K, 1.4)}</>,
  tv_modular: () => <>{r(9, 5, 22, 15, '#f5f1e8', 1)}{r(12, 8, 16, 9, K, 1.5)}{r(3, 25, 34, 9)}{l('M12 29.5h4M24 29.5h4', K, 1.4)}{r(33, 5, 4, 20)}</>,
  cama_baja: () => <>{r(4, 9, 5, 22, WD)}{r(9, 15, 27, 7, '#f5f1e8', 3)}{r(9, 22, 27, 9)}{l('M22.5 22v9', thin, 0.8)}{l('M14 26.5h4M27 26.5h4', K, 1.4)}</>,
  cama_sofa: () => <>{r(4, 8, 32, 10, WD, 2)}{r(4, 14, 5, 16, WD)}{r(31, 14, 5, 16, WD)}{r(9, 18, 22, 7, '#f5f1e8', 3)}{r(9, 25, 22, 6)}</>,
  puerta_mueble: () => <>{r(5, 6, 13, 28)}{r(22, 6, 13, 28)}{l('M15 18v5M25 18v5')}</>,
  caja_libre: () => <>{r(6, 8, 28, 26, '#f5f1e8')}{l('M6 8l28 26M34 8 6 34', thin, 0.7)}{l('M3 5h6M3 5v6M37 35h-6M37 35v-6', K, 1.4)}</>,
  vanity: () => <>{l('M20 9V5h5', S, 1.8)}{r(4, 9, 32, 4, '#f5f1e8', 2)}{r(6, 13, 28, 19)}{l('M20 13v19', thin, 0.8)}{l('M17 20v5M23 20v5')}{r(8, 32, 24, 3, WD, 0.5)}</>,
  vanity_flotado: () => <>{l('M20 9V5h5', S, 1.8)}{r(4, 9, 32, 4, '#f5f1e8', 2)}{r(6, 13, 28, 14)}{l('M6 20h28', thin, 0.8)}{l('M17 16.5h6M17 23.5h6')}{l('M5 36h30', S, 1.2)}</>,
  vanity_doble: () => <>{l('M11 9V5.5h3M27 9V5.5h3', S, 1.6)}{r(2, 9, 36, 4, '#f5f1e8', 2)}{r(3, 13, 34, 19)}{l('M15 13v19M25 13v19', thin, 0.8)}{l('M12 20v5M28 20v5')}{l('M18 17h4M18 23h4M18 29h4', K, 1.3)}{r(5, 32, 30, 3, WD, 0.5)}</>,
  cubierta_lavabo: () => <>{l('M20 13V8h5', S, 1.8)}{r(12, 13, 16, 5, '#f5f1e8', 2.5)}{r(3, 18, 34, 7, W, 1)}{l('M5 36h30', S, 1.2)}</>,
  vanity_maquillaje: () => <><rect x={9} y={3} width={22} height={15} rx={2} fill={F} stroke={thin} strokeWidth={0.8} />{c(7, 6, 1, '#e4b467')}{c(7, 11, 1, '#e4b467')}{c(7, 16, 1, '#e4b467')}{c(33, 6, 1, '#e4b467')}{c(33, 11, 1, '#e4b467')}{c(33, 16, 1, '#e4b467')}{r(4, 20, 32, 3, WD, 1)}{r(24, 23, 10, 11)}{l('M27 28.5h4')}{l('M6 23v13M34 34v2', WD, 2.2)}</>,
  'srv:espejo': () => <><rect x={10} y={4} width={20} height={32} rx={3} fill={F} stroke={thin} strokeWidth={1.4} />{l('M14 14l6-6M14 22l12-12M20 30l6-6', '#ffffff', 1.4)}</>,
  muro: () => <>{r(4, 8, 32, 24, '#d9b7a6')}{l('M4 14h32M4 20h32M4 26h32M14 8v6M26 8v6M9 14v6M20 14v6M31 14v6M14 20v6M26 20v6M9 26v6M20 26v6M31 26v6', thin, 0.8)}</>,
  ventana: () => <>{r(5, 6, 30, 26)}{r(8, 9, 11, 20, F, 0.5)}{r(21, 9, 11, 20, F, 0.5)}{l('M12 13l4-3M25 13l4-3', '#ffffff', 1.4)}{l('M3 34h34', WD, 2.4)}</>,
  bano: () => <>{l('M20 11V6h5', S, 1.8)}{r(9, 11, 22, 5, '#f5f1e8', 2.5)}{r(6, 16, 28, 18)}{l('M20 16v18', thin, 0.8)}{l('M17 23v5M23 23v5')}</>,
}

export default function TypeGlyph({ kind }: { kind: string }) {
  const k = kind.replace(/^_+/, '')
  const own = BY_KEY[k.split(' ')[0].replace(/^base:/, '')]
  let body
  if (own) body = own()
  else if (/cocina_sup|alacena/.test(k)) body = <>{r(4, 6, 15, 16)}{r(21, 6, 15, 16)}{l('M16 14v4M24 14v4')}{l('M4 32h32', S, 1.2)}</>
  else if (/cocina|isla/.test(k)) body = <>{r(3, 9, 34, 3, WD, 1)}{r(4, 13, 11, 6)}{r(4, 20, 11, 6)}{r(4, 27, 11, 6)}{r(16, 13, 10, 20)}{r(27, 13, 9, 20)}{l('M8 16h3M8 23h3M8 30h3M24 21v4M29 21v4')}</>
  else if (/simple|sencillo/.test(k)) body = <>{r(5, 4, 30, 32, '#f5f1e8')}{l('M7 10h26', S, 1.8)}{r(11, 11, 4, 14, '#aebfd0', 1.5)}{r(18, 11, 4, 17, '#d9b7a6', 1.5)}{r(25, 11, 4, 12, '#b9c9b4', 1.5)}{l('M6 31h28', WD, 1.4)}</>
  else if (/closet|vestidor/.test(k)) body = <>{r(5, 4, 15, 32)}{r(20, 4, 15, 32)}{l('M17 18v5M23 18v5')}</>
  else if (/tv/.test(k)) body = <>{r(8, 5, 24, 14, K, 2)}{r(3, 24, 34, 9)}{l('M14 28.5h4M23 28.5h4M20 19v5', K, 1.4)}</>
  else if (/recep|barra|mostrador/.test(k)) body = <>{r(3, 12, 34, 4, WD, 1)}{r(5, 16, 30, 18)}{l('M13 16v18M27 16v18', '#8b7654', 0.8)}</>
  else if (/puerta/.test(k)) body = <>{r(10, 3, 20, 34)}{r(13, 7, 14, 10, '#dcc59a', 1)}{r(13, 20, 14, 13, '#dcc59a', 1)}<circle cx={26.5} cy={20} r={1.4} fill={K} /></>
  else if (/rest|pint/.test(k)) body = <>{r(8, 18, 24, 16, '#f5f1e8', 3)}{l('M8 22h24', WD, 3)}{l('M20 18V9', K, 2)}{r(14, 4, 12, 6, WD, 2)}</>
  else if (/escritorio|desk/.test(k)) body = <>{r(3, 11, 34, 4, WD, 1)}{r(24, 15, 11, 18)}{l('M6 15v18M27 21h5M27 27h5')}</>
  else if (/tabla|board/.test(k)) body = <><rect x={7} y={9} width={22} height={26} rx={5} fill={WD} stroke="#8b7654" strokeWidth={0.8} transform="rotate(-18 18 22)" /><circle cx={12.5} cy={13.5} r={1.8} fill="#fff" /></>
  else if (/picnic/.test(k)) body = <>{r(4, 12, 32, 4, WD, 1)}{r(2, 22, 36, 3, W, 1)}{l('M12 16 7 34M28 16l5 18', '#8b7654', 2.2)}</>
  else if (/anuncio/.test(k)) body = <>{r(4, 9, 32, 22, '#ffe9a8', 6)}{r(6, 11, 28, 18, '#fbf6ea', 5)}{l('M11 24V16l5 8V16M21 16v8h4M28 16v8', '#c9a13b', 2)}</>
  else if (/tarima/.test(k)) body = <>{l('M8 6v28M32 6v28', WD, 3)}{r(5, 6, 30, 4, W, 1)}{r(9, 13, 22, 3, W, 1)}{r(4, 21, 32, 3, W, 1)}{r(6, 24, 28, 3, WD, 1)}</>
  else if (/nido|cama/.test(k)) body = <>{r(4, 8, 5, 24, WD)}{r(9, 16, 27, 7, '#f5f1e8', 3)}{r(9, 23, 27, 9)}{l('M15 27.5h5M25 27.5h5', K, 1.4)}</>
  else if (/tapiz|sill|sofa/.test(k)) body = <>{l('M8 30v5M32 30v5', WD, 2.4)}{r(7, 9, 26, 14, F, 4)}{r(4, 18, 6, 12, F, 3)}{r(30, 18, 6, 12, F, 3)}{r(8, 22, 24, 9, '#dfe5e3', 3)}</>
  else if (/otro/.test(k)) body = <>{r(5, 14, 30, 12, W, 2)}{l('M10 14v5M15 14v3M20 14v5M25 14v3M30 14v5', '#8b7654', 1.1)}</>
  else body = <>{r(6, 8, 28, 26)}{l('M6 20h28M20 8v26', '#8b7654', 0.8)}{l('M11 14h4M25 14h4M11 27h4M25 27h4', K, 1.4)}</>
  return <svg className="glyph" viewBox="0 0 40 40" aria-hidden>{body}</svg>
}
