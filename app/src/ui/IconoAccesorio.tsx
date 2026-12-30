// Dibujito de cada cosa de «Agregar» y de cada jaladera: 40 × 40, del color del texto. Lo que se agrega va fuerte; el mueble donde va, tenue.
// Solo adorno: el nombre va al lado.
import type { ReactNode } from 'react'

const l = (d: string, w = 2) => <path d={d} strokeWidth={w} />
/** Una pieza con cuerpo: orilla y relleno suave. */
const p = (d: string) => <path d={d} strokeWidth={1.8} fill="currentColor" fillOpacity={0.18} />
const r = (x: number, y: number, w: number, h: number, rx = 1.5) => <rect x={x} y={y} width={w} height={h} rx={rx} strokeWidth={1.8} fill="currentColor" fillOpacity={0.18} />
const c = (x: number, y: number, q: number) => <circle cx={x} cy={y} r={q} strokeWidth={1.8} fill="currentColor" fillOpacity={0.18} />
/** Relleno completo, para lo chiquito. */
const s = (x: number, y: number, q: number) => <circle cx={x} cy={y} r={q} fill="currentColor" stroke="none" />
const t = (d: string, w = 1.5) => <path d={d} strokeWidth={w} opacity={0.42} />
const caja = t('M6 5.5h28v29H6z')
const frente = t('M4 9h32v22H4z')
const cubierta = t('M3 13h34M6 13v22M34 13v22')

const DIBUJO: Record<string, ReactNode> = {
  // General
  pared_v: <>{caja}{r(18, 5.5, 4, 29, 0.5)}</>,
  pared_h: <>{caja}{r(6, 18, 28, 4, 0.5)}</>,
  repisa: <>{caja}{l('M7 20h26', 2.6)}{s(9.5, 24, 1.3)}{s(30.5, 24, 1.3)}</>,
  repisa_vidrio: <>{caja}{r(7, 18, 26, 3.6, 0.5)}{l('M13 14.5l4-4M19 14.5l4-4', 1.4)}</>,
  cajon: <>{caja}{r(6, 22, 28, 12.5)}{l('M16 28h8')}</>,
  cajones: <>{r(6, 5.5, 28, 9)}{r(6, 15.5, 28, 9)}{r(6, 25.5, 28, 9)}{l('M17 10h6M17 20h6M17 30h6')}</>,
  caja: <>{t('M4 9h15v24H4z')}{r(21, 9, 15, 24)}{l('M28.5 17v8M24.5 21h8', 1.9)}</>,
  puerta: <>{r(9, 4.5, 22, 31)}{l('M26.5 17v6')}{t('M9 10h3M9 30h3', 2.4)}</>,
  puertas: <>{r(5, 4.5, 14.5, 31)}{r(20.5, 4.5, 14.5, 31)}{l('M16 17v6M24 17v6')}</>,
  corredizas: <>{t('M4 5h32M4 35h32', 2)}{r(5, 7.5, 17, 25)}{r(18, 7.5, 17, 25)}{l('M9 20h7M9 20l2.4-2.4M9 20l2.4 2.4M31 20h-7M31 20l-2.4-2.4M31 20l-2.4 2.4', 1.5)}</>,
  abatible: <>{t('M6 14h28v20H6z')}{p('M6 14l5-9h28l-5 9z')}{l('M20 29v-8M20 21l-3 3M20 21l3 3', 1.7)}</>,
  puerta_vidrio: <>{r(9, 4.5, 22, 31)}{l('M13 8.5h14v23H13z', 1.3)}{l('M16 19l7-7M16 25l7-7', 1.4)}</>,
  cubierta: <>{r(3, 9, 34, 5, 1)}{t('M6 14v20.5h28V14')}</>,
  zoclo: <>{t('M6 5.5h28V28H6z')}{r(8, 28, 24, 6.5, 0.5)}</>,
  patas: <>{t('M5 7h30v16H5z')}{p('M8 23h5l-1.5 12h-2zM27 23h5l-1.5 12h-2z')}</>,
  ruedas: <>{t('M5 6h30v18H5z')}{l('M11 24v4M29 24v4')}{c(11, 31.5, 3.6)}{c(29, 31.5, 3.6)}</>,
  tabla: <>{p('M4 24l10-7h22l-10 7z')}{l('M4 24v3h22l10-7v-3', 1.8)}</>,
  costado: <>{p('M14 10l9-5v25l-9 5z')}{l('M14 10l-3-1.6v25L14 35', 1.8)}{l('M11 8.4l9-5 3 1.6', 1.8)}</>,
  // Clóset
  tubo: <>{caja}{l('M7 12h26', 2.8)}{l('M20 12v3l-7 6h14l-7-6', 1.6)}</>,
  tubo2: <>{caja}{l('M7 10h26M7 22.5h26', 2.8)}{l('M20 10v2.5l-5 4h10l-5-4M20 22.5V25l-5 4h10l-5-4', 1.4)}</>,
  maletero: <>{caja}{l('M6 15.5h28', 2.4)}{r(13, 9, 14, 6.5, 1)}{l('M18 9V7.4h4V9', 1.5)}{t('M20 15.5v19')}</>,
  luz: <>{caja}{l('M9 8.5h22', 3)}{l('M20 14v6M12.5 13.5l-2 5.5M27.5 13.5l2 5.5M16 14l-1 5.5M24 14l1 5.5', 1.6)}</>,
  espejo: <>{t('M7 4h26v32H7z')}{r(12, 7.5, 16, 25, 1)}{l('M16 19l7-7M16 26l8-8', 1.5)}</>,
  zapatera: <>{caja}{l('M7 18.5h26M7 32h26', 2.4)}{p('M11 17v-6.5h4l3 3 7 1.2c1.6.3 2 1.2 2 2.3z')}{p('M11 30.5V24h4l3 3 7 1.2c1.6.3 2 1.2 2 2.3z')}</>,
  zapatera_sale: <>{t('M4 8h32M4 8v26M36 8v26')}{l('M7 21l26 5M7 21v8M33 26v3M7 29h26', 1.8)}{p('M12 19.5v-6h4l3 3.4 7 2c1.6.5 2 1.6 1.8 3.4z')}</>,
  pantalonero: <>{l('M5 8h30M7 8v5M33 8v5M7 13h26', 2)}{p('M11 13h7v21h-7zM22 13h7v17h-7z')}</>,
  corbatero: <>{l('M5 8h30', 2.6)}{l('M11 8v4M20 8v4M29 8v4', 1.6)}{p('M9.4 12h3.2l1.6 15-3.2 5-3.2-5zM18.4 12h3.2l1.6 15-3.2 5-3.2-5zM27.4 12h3.2l1.6 15-3.2 5-3.2-5z')}</>,
  percheros: <>{r(4, 9, 32, 7, 1)}{l('M11 16v6a3.4 3.4 0 0 0 6.8 0M24 16v6a3.4 3.4 0 0 0 6.8 0')}{s(17.8, 21, 1.7)}{s(30.8, 21, 1.7)}{l('M11 9V6M24 9V6', 1.8)}</>,
  perchero_fondo: <>{l('M6 9h28', 2.8)}{l('M9 9v9M31 9v9M6 18h28')}{l('M20 18v3l-8 7h16l-8-7', 1.7)}{s(34, 18, 2)}</>,
  tubo_baja: <>{t('M10 5h20v30')}{l('M10 32V8M30 32V8M10 8h20', 2.2)}{l('M20 8v11', 1.7)}{l('M20 23v8M20 31l-3.4-3.4M20 31l3.4-3.4', 1.7)}</>,
  cesto: <>{p('M9 12h22l-2.4 23H11.4z')}{l('M7 12h26', 2.6)}{l('M14 12c0-6 5-7 8-4 3-2 5 1 5 4', 1.7)}</>,
  canasta: <>{l('M5 13h30', 2.6)}{l('M7 13l2.5 18h21L33 13M8.4 22h23.2M14 13l1.4 18M20 13v18M26 13l-1.4 18', 1.5)}</>,
  joyero: <>{r(4, 9, 32, 22)}{l('M17 9v22M17 20h19M26.5 9v22', 1.4)}{l('M7 14h7M7 20h7M7 26h7', 2.2)}<circle cx={21.8} cy={25.4} r={2.6} strokeWidth={1.6} />{s(31, 14.6, 1.6)}</>,
  // Cocina
  bote: <>{p('M10 13h20l-2 22H12z')}{l('M7 13h26', 2.6)}{l('M16 13V9h8v4', 1.8)}{l('M16.5 19l.6 11M23.5 19l-.6 11', 1.6)}</>,
  especiero: <>{l('M12 4v32M28 4v32M12 19h16M12 35h16')}{r(15, 10, 4, 9, 1)}{r(21, 12, 4, 7, 1)}{r(15, 28, 4, 7, 1)}{r(21, 25, 4, 10, 1)}</>,
  especiero_puerta: <>{t('M8 4h24v32H8z')}{l('M11 18h18M11 14.5h18M11 32h18M11 28.5h18', 1.7)}{r(13.5, 9.5, 4, 8.5, 1)}{r(21.5, 11, 4, 7, 1)}{r(13.5, 24, 4, 8, 1)}{r(21.5, 22.5, 4, 9.5, 1)}</>,
  despensero: <>{l('M12 3v34M28 3v34')}{r(12, 8, 16, 5, 0.5)}{r(12, 19, 16, 5, 0.5)}{r(12, 30, 16, 5, 0.5)}{l('M31.5 20H37M37 20l-2.4-2.4M37 20l-2.4 2.4', 1.5)}</>,
  giratorio: <>{l('M20 4v32')}<ellipse cx={20} cy={13} rx={14} ry={4.4} strokeWidth={1.8} fill="currentColor" fillOpacity={0.18} /><ellipse cx={20} cy={28} rx={14} ry={4.4} strokeWidth={1.8} fill="currentColor" fillOpacity={0.18} />{l('M9 21.5c5 2.6 17 2.6 22 0M31 21.5l-1 2.8M31 21.5l-3-.2', 1.5)}</>,
  cubiertero: <>{r(5, 6, 30, 28)}{l('M15 6v28M25 6v28', 1.4)}{l('M10 19v10M20 18v11M30 11v18', 1.8)}<ellipse cx={10} cy={14.5} rx={2.4} ry={4} strokeWidth={1.6} />{l('M17.6 11v4.6c0 3.2 4.8 3.2 4.8 0V11M20 11v5', 1.4)}{l('M30 11c2.4 2 2.4 7 0 10', 1.6)}</>,
  divisor: <>{t('M4 8h32v24H4z', 1.8)}{l('M14.6 8v24M25.3 8v24M4 20h32', 2.6)}</>,
  escurridor: <>{l('M4 29h32M7 29v5M33 29v5', 2.2)}{c(13, 19, 7.5)}{l('M20 12c5 2 5 12 0 14M26.5 12c5 2 5 12 0 14', 1.8)}{t('M9 29v-3M17 29v-3M25 29v-3M31 29v-3')}</>,
  portacopas: <>{l('M4 7h32', 2.8)}{l('M9 10h8M13 10v9M23 10h8M27 10v9', 1.8)}{p('M10.4 19h5.2c2.6 4 2.6 8 1.4 13H9c-1.2-5-1.2-9 1.4-13zM24.4 19h5.2c2.6 4 2.6 8 1.4 13h-8c-1.2-5-1.2-9 1.4-13z')}</>,
  casillero: <>{r(5, 5, 30, 30)}{l('M5 15h30M5 25h30M15 5v30M25 5v30', 1.6)}<circle cx={10} cy={20} r={2.7} strokeWidth={1.6} />{s(30, 10, 2.4)}<circle cx={20} cy={30} r={2.7} strokeWidth={1.6} />{s(20, 10, 2.4)}</>,
  tarja: <>{cubierta}{p('M10 13h20v7a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z')}{l('M20 13V7a3.5 3.5 0 0 1 7 0v2.5')}{l('M20 24v4', 1.8)}</>,
  parrilla: <>{r(4, 8, 32, 24, 2.5)}<circle cx={13} cy={16} r={4.2} strokeWidth={1.8} /><circle cx={27} cy={16} r={4.2} strokeWidth={1.8} />{s(13, 16, 1.3)}{s(27, 16, 1.3)}{s(12, 27, 1.6)}{s(17.3, 27, 1.6)}{s(22.6, 27, 1.6)}{s(28, 27, 1.6)}</>,
  horno: <>{r(5, 5, 30, 30, 2)}{l('M5 13h30', 1.6)}{l('M10 18h20', 2.4)}{l('M10 22.5h20v8H10z', 1.5)}{s(11, 9, 1.5)}{s(29, 9, 1.5)}{l('M17 9h6', 1.6)}</>,
  micro: <>{r(3, 10, 34, 20, 2)}{l('M7 14h17v12H7z', 1.5)}{l('M27.5 14v12', 2)}{s(32.2, 15.5, 1.3)}{s(32.2, 20, 1.3)}{s(32.2, 24.5, 1.3)}</>,
  // Más
  cerradura: <>{t('M7 4h26v32H7z')}{c(20, 20, 8.5)}{s(20, 18, 2.2)}{l('M20 18v6', 2.4)}</>,
  reten: <>{p('M9 7h7v14a4 4 0 0 0 8 0V7h7v14a11 11 0 0 1-22 0z')}{l('M9 12.5h7M24 12.5h7', 1.6)}{l('M14 36h12', 2.4)}</>,
  pasacables: <>{c(20, 17, 11)}{c(20, 17, 5)}{l('M20 20c0 8-8 5-8 15', 2.4)}</>,
  contacto: <>{r(4, 9, 32, 22, 3)}{l('M11 15.5v5M16 15.5v5M24 15.5v5M29 15.5v5', 2)}{s(13.5, 25, 1.4)}{s(26.5, 25, 1.4)}</>,
  rejilla: <>{r(4, 9, 32, 22, 2)}{l('M8.5 14.5h23M8.5 20h23M8.5 25.5h23', 2.2)}</>,
  soporte_tv: <>{r(4, 6, 32, 20, 2)}{l('M20 26v5M14 35h12M20 31l-6 4M20 31l6 4')}{t('M12 11h16v10H12z')}</>,
  suave: <>{t('M7 4h9v32H7zM16 9h17v22H16')}{c(16, 12, 3.2)}{c(16, 28, 3.2)}{l('M22 20c2.5-3.5 4 3.5 7 0', 1.8)}</>,
  oculta: <>{frente}{l('M8 26h24', 3)}{t('M12 14h16v9H12z')}{l('M8 21.5v4.5M32 21.5v4.5', 1.8)}</>,
  push: <>{t('M8 4h24v32H8z')}{c(24, 20, 3)}<circle cx={24} cy={20} r={7} strokeWidth={1.4} />{l('M4 20h9M13 20l-3-3M13 20l-3 3', 1.8)}</>,
  // Jaladeras: vistas de frente o de lado, lo que mejor se reconozca.
  barra: <>{frente}{l('M9 18h22', 4)}{l('M13 18v6M27 18v6', 2)}</>,
  boton: <>{frente}{c(20, 20, 6)}{s(20, 20, 1.8)}</>,
  arco: <>{frente}{l('M9 25c0-12 22-12 22 0', 3.2)}</>,
  t: <>{frente}{l('M5.5 17h29', 3)}{l('M14 17v8M26 17v8', 3)}</>,
  larga: <>{t('M10 3h20v34H10z')}{l('M25 6v28', 3.4)}{l('M25 10h-4M25 30h-4', 2.2)}</>,
  concha: <>{frente}{p('M9 24c0-13 22-13 22 0z')}{l('M7.5 24h25', 2.2)}</>,
  embutida: <>{frente}<rect x={9} y={14.5} width={22} height={11} rx={5.5} strokeWidth={2} fill="currentColor" fillOpacity={0.45} /></>,
  gola: <>{t('M4 4.5h32v10H4zM4 22h32v13.5H4z')}{r(4, 14.5, 32, 7.5, 0.5)}{l('M20 28v-8M20 20l-3 3M20 20l3 3', 1.7)}</>,
  perfil: <>{t('M4 14h32v19H4z')}{r(4, 9, 32, 5, 1)}{l('M4 14h32', 2.6)}</>,
  piel: <>{frente}<path d="M8 17.5c6-4 18-4 24 0v5c-6-4-18-4-24 0z" strokeWidth={1.8} fill="currentColor" fillOpacity={0.35} />{s(11, 19.2, 1.3)}{s(29, 19.2, 1.3)}</>,
  argolla: <>{frente}{s(20, 14.5, 3)}<circle cx={20} cy={21.5} r={6} strokeWidth={2.4} /></>,
  madera: <>{frente}{c(20, 20, 7)}{l('M15.5 18.5c3-2 6 1.5 9-.5M15.5 22c3-2 6 1.5 9-.5', 1.3)}</>,
  ninguna: <>{t('M4 9h32v22H4z', 2)}{t('M14 24l12-8', 2.4)}</>,
}
/** El dibujito de una cosa del catálogo o de una jaladera, por su `id`. */
export function AccIcono({ id }: { id: string }) {
  return <svg className="acc-icono" viewBox="0 0 40 40" width={40} height={40} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{DIBUJO[id] ?? caja}</svg>
}
