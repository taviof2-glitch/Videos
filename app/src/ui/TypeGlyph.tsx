// Dibujitos para elegir qué se va a cotizar (madera clara, herrajes oscuros). Solo adorno: el nombre va al lado.
const W = '#e6d2ac', WD = '#b98f5e', K = '#2c2c2e', F = '#c3ceca', S = '#8f969d'
const r = (x: number, y: number, w: number, h: number, fill = W, rx = 1.5) => <rect x={x} y={y} width={w} height={h} rx={rx} fill={fill} stroke="#8b7654" strokeWidth={0.8} />
const l = (d: string, stroke = K, w = 1.6) => <path d={d} fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" />

export default function TypeGlyph({ kind }: { kind: string }) {
  const k = kind.replace(/^_+/, '')
  let body
  if (/cocina_sup|alacena/.test(k)) body = <>{r(4, 6, 15, 16)}{r(21, 6, 15, 16)}{l('M16 14v4M24 14v4')}{l('M4 32h32', S, 1.2)}</>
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
  else if (/tarima/.test(k)) body = <>{l('M8 6v28M32 6v28', WD, 3)}{r(5, 6, 30, 4, W, 1)}{r(9, 13, 22, 3, W, 1)}{r(4, 21, 32, 3, W, 1)}{r(6, 24, 28, 3, WD, 1)}</>
  else if (/nido|cama/.test(k)) body = <>{r(4, 8, 5, 24, WD)}{r(9, 16, 27, 7, '#f5f1e8', 3)}{r(9, 23, 27, 9)}{l('M15 27.5h5M25 27.5h5', K, 1.4)}</>
  else if (/tapiz|sill|sofa/.test(k)) body = <>{l('M8 30v5M32 30v5', WD, 2.4)}{r(7, 9, 26, 14, F, 4)}{r(4, 18, 6, 12, F, 3)}{r(30, 18, 6, 12, F, 3)}{r(8, 22, 24, 9, '#dfe5e3', 3)}</>
  else if (/otro/.test(k)) body = <>{r(5, 14, 30, 12, W, 2)}{l('M10 14v5M15 14v3M20 14v5M25 14v3M30 14v5', '#8b7654', 1.1)}</>
  else body = <>{r(6, 8, 28, 26)}{l('M6 20h28M20 8v26', '#8b7654', 0.8)}{l('M11 14h4M25 14h4M11 27h4M25 27h4', K, 1.4)}</>
  return <svg className="glyph" viewBox="0 0 40 40" aria-hidden>{body}</svg>
}
