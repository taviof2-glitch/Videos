import { describe, expect, it } from 'vitest'
import { leerNota } from './noteReader'
import { readDoubts } from './notes'

/** «ancho=800 alto=2100 abre=Corrediza +nicho=450», una línea por pieza: fácil de leer cuando algo falla. */
const di = (texto: string, base = '') =>
  leerNota(texto, base).map((p) => [`${p.kind || '-'}${p.numero ? `#${p.numero}` : ''}${p.veces > 1 ? `*${p.veces}` : ''}${p.nombre ? `(${p.nombre})` : ''}`, ...p.medidas.map((m) => `${m.k ?? `+${m.nombre}`}=${m.mm}`), ...Object.entries(p.textos).map(([k, v]) => `${k}=${v}`)].join(' '))

/** El orden de las medidas no importa; el de las piezas sí. */
const orden = (xs: string[]) => xs.map((x) => { const [a, ...r] = x.split(/ (?=[+\w]+=)/); return [a, ...r.sort()].join(' ') })

describe('lee medidas escritas o dictadas', () => {
  it.each([
    ['puerta 80 por 2.10, muro 3 metros 20', ['puerta ancho=800 alto=2100 muro=3200']],
    ['Puerta 80x210', ['puerta ancho=800 alto=2100']],
    ['puerta 80 x 2,10 muro 15', ['puerta ancho=800 alto=2100 grueso=150']],
    ['puerta de ochenta por dos diez', ['puerta ancho=800 alto=2100']],
    ['una puerta de ochenta por dos diez, muro de quince', ['puerta ancho=800 alto=2100 grueso=150']],
    ['puerta ancho 80 alto 210 muro 15', ['puerta ancho=800 alto=2100 grueso=150']],
    ['puerta: ancho: 80 cm, alto: 2.10 m, grueso del muro: 12 cm', ['puerta ancho=800 alto=2100 grueso=120']],
    ['puerta 80 de ancho y 2.10 de alto', ['puerta ancho=800 alto=2100']],
    ['ochenta de ancho por dos diez de alto', ['- ancho=800 alto=2100']],
    ['puerta 80 ancho 210 alto', ['puerta ancho=800 alto=2100']],
    ['puerta 80 alto 210', ['puerta alto=2100 ancho=800']],
    ['puerta 0.90 por 2.40', ['puerta ancho=900 alto=2400']],
    ['puerta 900 por 2100', ['puerta ancho=900 alto=2100']],
    ['puerta noventa punto cinco por dos punto diez', ['puerta ancho=905 alto=2100']],
    ['puerta ochenta y cinco por dos metros cinco', ['puerta ancho=850 alto=2050']],
    ['puerta ochenta y cinco y medio por dos cero cinco', ['puerta ancho=855 alto=2050']],
    ['puerta 80 por 210 abre adentro a la izquierda', ['puerta ancho=800 alto=2100 abre=Adentro, izquierda']],
    ['puerta corrediza 90 por 2.10', ['puerta ancho=900 alto=2100 abre=Corrediza']],
    ['puerta baño 70 por 2.10', ['puerta(Baño) ancho=700 alto=2100']],
    ['puerta del baño 70 por 2.10', ['puerta(Baño) ancho=700 alto=2100']],
    ['baño: puerta 70 por 2.10', ['puerta(Baño) ancho=700 alto=2100']],
    ['puerta entrada 1 metro por 2.40', ['puerta(Entrada) ancho=1000 alto=2400']],
    ['puerta 80 por 2.10 ancho del muro 3.20', ['puerta ancho=800 alto=2100 muro=3200']],
  ])('%s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })

  it.each([
    ['puerta 1 80 por 210, puerta 2 70 por 210', ['puerta#1 ancho=800 alto=2100', 'puerta#2 ancho=700 alto=2100']],
    ['puerta 1: 80 x 210\npuerta 2: 90 x 210', ['puerta#1 ancho=800 alto=2100', 'puerta#2 ancho=900 alto=2100']],
    ['puerta uno ochenta por dos diez puerta dos setenta por dos diez', ['puerta#1 ancho=800 alto=2100', 'puerta#2 ancho=700 alto=2100']],
    ['dos puertas de 80 por 2.10', ['puerta*2 ancho=800 alto=2100']],
    ['3 puertas de 80 por 2.10 y una ventana de 1.50 por 1.20', ['puerta*3 ancho=800 alto=2100', 'ventana ancho=1500 alto=1200']],
    ['puerta recámara 80 por 2.10, closet recámara 2.40 por 2.50', ['puerta(Recámara) ancho=800 alto=2100', 'closet(Recámara) anchoMed=2400 altoIzq=2500']],
    ['closet 2.40 por 2.50, puerta 80 por 2.10', ['closet anchoMed=2400 altoIzq=2500', 'puerta ancho=800 alto=2100']],
    ['una puerta de 80 por 2.10 y otra de 70 por 2.10', ['puerta ancho=800 alto=2100', 'puerta ancho=700 alto=2100']],
    ['tres puertas 80x210 70x210 90x210', ['puerta ancho=800 alto=2100', 'puerta ancho=700 alto=2100', 'puerta ancho=900 alto=2100']],
    ['muro 3.20 x 2.40 con ventana de 1.20 x 1.00', ['muro largo=3200 alto=2400', 'ventana ancho=1200 alto=1000']],
  ])('varias piezas: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })

  it.each([
    ['closet arriba 240 en medio 239 abajo 238 fondo 60', ['closet anchoArr=2400 anchoMed=2390 anchoAba=2380 fondo=600']],
    ['closet ancho arriba 240, ancho abajo 238, alto izquierda 250, alto derecha 249, zoclo 8', ['closet anchoArr=2400 anchoAba=2380 altoIzq=2500 altoDer=2490 zoclo=80']],
    ['closet ancho 240 239 238 fondo 60', ['closet anchoArr=2400 anchoMed=2390 anchoAba=2380 fondo=600']],
    ['clóset uno ochenta por dos cuarenta por sesenta', ['closet anchoMed=1800 altoIzq=2400 fondo=600']],
    ['closet de tres metros de ancho, dos cincuenta de alto y sesenta de fondo', ['closet anchoMed=3000 altoIzq=2500 fondo=600']],
    ['closet 2.40 de largo 2.50 de alto con 4 cajones', ['closet anchoMed=2400 altoIzq=2500']],
    ['cocina 3 metros por 2 metros, alto 2.40, ventana a 1.10, estufa 76', ['cocina largo1=3000 largo2=2000 alto=2400 ventana=1100 estufa=760']],
    ['cocina muro 3.20 muro 1.80 agua a 1 metro de la esquina', ['cocina largo1=3200 largo2=1800 agua=1000']],
    ['cocina largo 3 metros y medio refri 70 por 1.70', ['cocina largo1=3500 refri=70 × 1.70']],
    ['mueble de baño 90 por 50 alto 85', ['bano alto=850 ancho=900 fondo=500']],
    ['baño 90 por 85', ['bano ancho=900 alto=850']],
    ['mueble de tele 1.80, tele 55 pulgadas, fondo 40', ['tv ancho=1800 fondo=400 tele=55']],
    ['librero 1.20 de ancho 2.40 de alto 30 de fondo', ['tv(Librero) ancho=1200 alto=2400 fondo=300']],
    ['muro 3.20 por 2.40', ['muro largo=3200 alto=2400']],
    ['cuarto 3 por 4', ['muro(Cuarto) largo=3000 largo2=4000']],
    ['ventana 150 por 120 del piso 90', ['ventana antepecho=900 ancho=1500 alto=1200']],
    ['closet ancho arriba 2.41 enmedio 2.40 abajo 2.38 alto izq 2.50 der 2.49', ['closet anchoArr=2410 anchoMed=2400 anchoAba=2380 altoIzq=2500 altoDer=2490']],
    ['escritorio 1.20 por 75 por 60', ['general(Escritorio) ancho=1200 alto=750 fondo=600']],
  ])('otros muebles: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })

  it.each([
    ['metro ochenta', 1800], ['un metro', 1000], ['metro y medio', 1500], ['medio metro', 500], ['3 metros con 5', 3050], ['dos metros y medio', 2500], ['ciento veinte', 1200], ['doscientos diez', 2100], ['2 m 10', 2100], ['2 10', 2100], ['tres metros veinte centímetros', 3200], ['dos y medio', 2500], ['78.5', 785], ['1500 mm', 1500], ['veinticinco centímetros y medio', 255],
  ])('cuánto es «%s»', (t, mm) => { expect(leerNota(`ancho ${t}`, 'general')[0].medidas[0].mm).toBe(mm) })

  it('va a la pieza abierta cuando no dice qué es', () => {
    expect(di('80 por 2.10 muro 15', 'puerta')).toEqual(['- grueso=150 ancho=800 alto=2100'])
  })

  it('lo que no conoce queda con su nombre, no se pierde', () => {
    expect(di('puerta 80 por 2.10, nicho 45')).toEqual(['puerta ancho=800 alto=2100 +Nicho=450'])
    expect(di('trabe a 2.30, castillo 15', 'closet').join(' ')).toContain('=2300')
  })

  it('dice cuando pudo ser otra cosa', () => {
    const [v] = leerNota('puerta 2.10 por 80')
    expect(v.medidas.map((m) => `${m.k}=${m.mm}`)).toEqual(['alto=2100', 'ancho=800'])
    expect(v.avisos.join()).toContain('Revisa')
    expect(leerNota('closet 2.40')[0].avisos.join()).toContain('arriba y abajo')
    expect(leerNota('puerta 1 80 por 210')[0].medidas[0]).toMatchObject({ mm: 1800, otra: 800 })
    expect(leerNota('puerta 0.80 por 2.10')[0].medidas[0].aviso).toBeTruthy()
  })

  it.each([
    ['Puerta 1\n80x210\nPuerta 2\n70x210', ['puerta#1 ancho=800 alto=2100', 'puerta#2 ancho=700 alto=2100']],
    ['Puerta 1\nancho 80\nalto 210', ['puerta#1 ancho=800 alto=2100']],
    ['ventana 1\n150 x 120', ['ventana#1 ancho=1500 alto=1200']],
    ['muro 1\n320 x 240', ['muro#1 largo=3200 alto=2400']],
    ['puerta 1, 80 por 210', ['puerta#1 ancho=800 alto=2100']],
    ['cocina\nmuro 1: 3.20\nmuro 2: 1.80', ['cocina largo1=3200 largo2=1800']],
    ['cocina\nmuro 1\n3.20\nmuro 2\n1.80', ['cocina largo1=3200 largo2=1800']],
    ['closet 3, alto 2.40, fondo 60', ['closet anchoMed=3000 altoIzq=2400 fondo=600']],
    ['puerta 1, 2.10', ['puerta ancho=1000 alto=2100']],
    ['closet 3 de ancho', ['closet anchoMed=3000']],
    ['muro 15 y puerta 80 por 210', ['puerta ancho=800 alto=2100 grueso=150']],
    ['recámara\npuerta 80 por 2.10\nbaño\npuerta 70 por 2.10', ['puerta(Recámara) ancho=800 alto=2100', 'puerta(Baño) ancho=700 alto=2100']],
  ])('títulos con número y lugares: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })

  it('con la puerta abierta, el muro y su grueso no tocan el ancho de la puerta', () => {
    expect(orden(di('muro 3 metros de ancho y 15 de grueso', 'puerta'))).toEqual(orden(['- muro=3000 grueso=150']))
    expect(orden(di('muro 15 y puerta 80 por 210', 'puerta'))).toEqual(orden(['puerta ancho=800 alto=2100 grueso=150']))
  })

  it.each([
    ['closet ancho 240 arriba y 238 abajo', ['closet anchoArr=2400 anchoAba=2380']],
    ['closet 240 de arriba, 239 de en medio y 238 de abajo', ['closet anchoArr=2400 anchoMed=2390 anchoAba=2380']],
    ['closet ancho 240 arriba, 239 en medio, 238 abajo', ['closet anchoArr=2400 anchoMed=2390 anchoAba=2380']],
    ['closet 240 arriba 239 en medio 238 abajo', ['closet anchoArr=2400 anchoMed=2390 anchoAba=2380']],
    ['closet 2.50 a la izquierda y 2.49 a la derecha', ['closet altoIzq=2500 altoDer=2490']],
    ['closet alto 250 izquierda 249 derecha', ['closet altoIzq=2500 altoDer=2490']],
    ['closet ancho 240 izquierda 250 derecha 249', ['closet anchoMed=2400 altoIzq=2500 altoDer=2490']],
  ])('el lado después de la medida: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })

  it.each([
    ['mil doscientos', 1200], ['mil quinientos milímetros', 1500], ['dos mil cien milímetros', 2100], ['1,200 mm', 1200], ['1.200 mm', 1200], ['1,200 m', 1200], ['80½', 805], ['78 3/4', 788], ['31 1/2 pulgadas', 800], ['2 1/2 metros', 2500], ['3/4', 750],
    ['dos metros cuarenta y tres y medio', 2435], ['4 metros 5 centímetros y medio', 4055], ['dos metros treinta y ocho y medio', 2385], ['dos treinta y ocho y medio', 2385], ['2.38 y medio', 2385],
  ])('miles, quebrados y medios: «%s»', (t, mm) => { expect(Math.round(leerNota(`ancho ${t}`, 'closet')[0].medidas[0].mm)).toBe(mm) })

  it.each([
    ['puerta 2,100 mm por 800 mm', ['puerta alto=2100 ancho=800']],
    ['puerta 80½ por 210', ['puerta ancho=805 alto=2100']],
    ['closet 2 1/2 metros de ancho', ['closet anchoMed=2500']],
    ['closet 3/4 de fondo', ['closet fondo=750']],
    ['puerta 80 por 2.10 para el 15 de enero', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 2.10 para el quince de enero', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 2.10 a las 5 de la tarde', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 2.10 a las 10:30', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 2.10 el 15/12', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 2.10 menos 2 cm', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 2.10 en 3 pagos', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 2.10 anticipo 1500', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 2.10, calle 5 de mayo 120', ['puerta ancho=800 alto=2100']],
    ['tv 65 pulgadas en muro de 3.20', ['tv ancho=3200 tele=65']],
    ['puerta con hueco de 86 por 2.15', ['puerta hueco=860 alto=2150']],
    ['cocina 3.40 alacenas de 70 de alto', ['cocina +Alacenas alto=700 largo1=3400']],
    ['closet 2.40 con 2 cajones de 20', ['closet anchoMed=2400 +Cajones=200']],
    ['closet 2.40 con 4 cajones fondo 60', ['closet anchoMed=2400 fondo=600']],
    ['puerta 80 más 2 cm por 210', ['puerta ancho=800 alto=2100']],
    ['cocina 3.20 isla 1.80 x 90', ['cocina largo1=3200 +Isla=1800 +Isla=900']],
    ['puerta 80, digo 85, por 2.10', ['puerta ancho=850 alto=2100']],
    ['puerta 80, perdón, 85 por 2.10', ['puerta ancho=850 alto=2100']],
    ['puerta no es de 80 es de 90 por 2.10', ['puerta ancho=900 alto=2100']],
    ['puerta de 80 a 85 por 2.10', ['puerta ancho=800 alto=2100']],
  ])('no confunde: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })

  it('duda en vez de aplicar solo', () => {
    expect(leerNota('puerta de 80 a 85 por 2.10')[0].medidas[0]).toMatchObject({ mm: 800, otra: 850 })
    expect(leerNota('puerta 80 por 2.10 menos 2 cm')[0].avisos.join()).toContain('menos 2 cm')
    expect(leerNota('puerta 8 por 210')[0].medidas.some((m) => m.aviso)).toBe(true)
    expect(leerNota('Puerta\n80x210')[0].medidas.map((m) => m.dicho)).toEqual(['80', '210'])
  })

  it('no inventa medidas donde no hay', () => {
    expect(leerNota('')).toEqual([])
    expect(leerNota('comprar pegamento y llamar a Lupita')).toEqual([])
    expect(leerNota('teléfono 55 1234 5678')).toEqual([])
    expect(leerNota('quiere 4 cajones y 3 repisas')).toEqual([])
    expect(leerNota('le cobré $1500')).toEqual([])
    expect(leerNota('una puerta')).toEqual([])
    expect(leerNota('calle 5 de mayo 120')).toEqual([])
  })
})

/** Encontradas al revisar la junta: cada una ponía una medida en otro campo sin decirlo. */
describe('medidas que se iban a otro campo', () => {
  it.each([
    ['closet 2.40 de ancho por 2.50', ['closet anchoMed=2400 altoIzq=2500']],
    ['closet 1.80 de ancho por 2.40', ['closet anchoMed=1800 altoIzq=2400']],
    ['closet dos metros de ancho por dos cuarenta', ['closet anchoMed=2000 altoIzq=2400']],
    ['closet ancho 2.40 por 2.50', ['closet anchoMed=2400 altoIzq=2500']],
    ['closet tres metros de largo por dos cincuenta', ['closet anchoMed=3000 altoIzq=2500']],
    ['closet 1.80 de ancho x 2.40 x 60', ['closet anchoMed=1800 altoIzq=2400 fondo=600']],
    ['closet ancho 1.80 2.40 60', ['closet anchoMed=1800 altoIzq=2400 fondo=600']],
    ['closet 2.40 de alto por 1.80', ['closet altoIzq=2400 anchoMed=1800']],
    ['closet 2.40 de ancho, 2.50', ['closet anchoMed=2400 altoIzq=2500']],
    ['closet 240 de ancho, 239, 238', ['closet anchoArr=2400 anchoMed=2390 anchoAba=2380']],
    ['cocina 3 metros de largo por 2 metros', ['cocina largo1=3000 largo2=2000']],
    ['muro 3.20 de largo por 2.40', ['muro largo=3200 alto=2400']],
    ['closet 2.40 arriba 2.38 abajo 2.50 de alto', ['closet anchoArr=2400 anchoAba=2380 altoIzq=2500']],
    ['closet 2.38 abajo 2.40 arriba 2.52 de alto', ['closet anchoArr=2400 anchoAba=2380 altoIzq=2520']],
    ['closet 2.40 abajo 2.38 en medio 2.41 arriba 2.50 de alto', ['closet anchoAba=2400 anchoMed=2380 anchoArr=2410 altoIzq=2500']],
    ['closet 2.40 arriba 2.38 abajo 60 de fondo', ['closet anchoArr=2400 anchoAba=2380 fondo=600']],
    ['closet 2.40 arriba 2.38 abajo alto 2.50', ['closet anchoArr=2400 anchoAba=2380 altoIzq=2500']],
    ['closet 2.40 arriba 2.38 abajo 2.50', ['closet anchoArr=2400 anchoAba=2380 altoIzq=2500']],
    ['closet 2.40 arriba 2.38 abajo 2.50 alto 60 fondo', ['closet anchoArr=2400 anchoAba=2380 altoIzq=2500 fondo=600']],
    ['closet 2.40 izquierda 2.50 derecha 2.49', ['closet anchoMed=2400 altoIzq=2500 altoDer=2490']],
    ['closet ancho 240 izquierda 250 derecha 249 fondo 60', ['closet anchoMed=2400 altoIzq=2500 altoDer=2490 fondo=600']],
    ['ventana 1.50 ancho 1.20 alto 90 del piso', ['ventana ancho=1500 alto=1200 antepecho=900']],
    ['ventana 1.50 ancho 1.20 alto 90', ['ventana ancho=1500 alto=1200 antepecho=900']],
    ['ventana 1.50 ancho 1.20 alto del piso 90', ['ventana ancho=1500 alto=1200 antepecho=900']],
    ['puerta 80 ancho 210 alto muro 15', ['puerta ancho=800 alto=2100 grueso=150']],
    ['puerta 80 ancho 210 alto 15', ['puerta ancho=800 alto=2100 grueso=150']],
    ['puerta 80 ancho 210 alto 15 de grueso', ['puerta ancho=800 alto=2100 grueso=150']],
    ['puerta 2.10 ancho 80', ['puerta ancho=800 alto=2100']],
    ['puerta 80 alto 210 muro 15', ['puerta ancho=800 alto=2100 grueso=150']],
    ['closet alto 250 249 ancho 240', ['closet altoIzq=2500 altoDer=2490 anchoMed=2400']],
    ['recepción 2 metros por 60 retorno 1.20', ['recepcion largo=2000 fondo=600 retorno=1200']],
    ['cuarto 3 4', ['muro(Cuarto) largo=3000 largo2=4000']],
    ['cocina 3.20 agua 1 metro gas 2 metros', ['cocina largo1=3200 agua=1000 gas=2000']],
  ])('%s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })

  it('con el clóset ya abierto, igual', () => {
    expect(orden(di('2.40 de ancho por 2.50', 'closet'))).toEqual(orden(['- anchoMed=2400 altoIzq=2500']))
    // Dos anchos seguidos sin más: puede ser el alto, así que se dice.
    expect(leerNota('closet ancho 2.40 2.50')[0].avisos.join()).toContain('Si es el alto')
  })

  it.each([
    ['dos ocho', 2080], ['2 08', 2080], ['dos siete', 2070], ['2 07', 2070], ['2 7', 2070], ['dos nueve', 2090], ['dos cinco', 2050], ['dos cero ocho', 2080], ['2 metros 8', 2080],
  ])('«puerta 80 por %s»', (t, mm) => {
    expect(orden(di(`puerta 80 por ${t}`))).toEqual(orden([`puerta ancho=800 alto=${mm}`]))
    expect(orden(di(`puerta 80 por ${t} muro 15`))).toEqual(orden([`puerta ancho=800 alto=${mm} grueso=150`]))
  })
  it('«tres cinco» es 3.05 y se pregunta; «2 08» no tiene duda', () => {
    expect(di('cocina tres cinco')).toEqual(['cocina largo1=3050'])
    expect(leerNota('cocina tres cinco')[0].medidas[0].otra).toBe(3500)
    expect(leerNota('puerta 80 por 2 08')[0].medidas.some((m) => m.aviso || m.otra)).toBe(false)
  })

  it.each([
    ['2 burós de 45 x 50 x 40', ['general*2(Buró) ancho=450 alto=500 fondo=400']],
    ['dos escritorios de 1.20 x 75 x 60', ['general*2(Escritorio) ancho=1200 alto=750 fondo=600']],
    ['2 mesas de 1.20 por 80', ['general*2(Mesa) ancho=1200 alto=800']],
    ['dos libreros de 80 x 1.80 x 30', ['tv*2(Librero) ancho=800 alto=1800 fondo=300']],
    ['2 cocinas de 3 metros por 2', ['cocina*2 largo1=3000 largo2=2000']],
    ['2 baños de 90 x 50 x 85', ['bano*2 ancho=900 fondo=500 alto=850']],
    ['2 roperos de 1.80 por 2.40', ['closet*2 anchoMed=1800 altoIzq=2400']],
    ['dos vestidores de 1.80 por 2.40', ['closet*2 anchoMed=1800 altoIzq=2400']],
    ['2 cabeceras de 1.60 por 1.20', ['general*2(Cabecera) ancho=1600 alto=1200']],
    ['3 burós 45 x 50 x 40', ['general*3(Buró) ancho=450 alto=500 fondo=400']],
    ['closet 2.40 por 2.50 y 2 burós de 45 x 50 x 40', ['closet anchoMed=2400 altoIzq=2500', 'general*2(Buró) ancho=450 alto=500 fondo=400']],
    ['casa con 2 baños y 3 recámaras, puerta 80 por 2.10', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 2.10 con 2 vidrios', ['puerta ancho=800 alto=2100']],
    ['closet 2.40 por 2.50 con 2 nichos de 40', ['closet anchoMed=2400 altoIzq=2500 +Nichos=400']],
  ])('varios iguales: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })

  it.each([
    'puerta 80 por 2.10 el 24', 'puerta 80 por 2.10 número 24', 'puerta 80 por 2.10 # 24', 'puerta 80 por 2.10 num. 24', 'puerta 80 por 2.10 son 12 en total', 'puerta 80 por 2.10 son 12', 'puerta 80 por 2.10, 12 en total', 'puerta 80 por 2.10 casa 24', 'puerta 80 por 2.10 el 24 de diciembre', 'puerta 80 por 2.10 para el 24', 'puerta 80 por 2.10 la del 24',
  ])('no es medida: %s', (t) => { expect(di(t)).toEqual(['puerta ancho=800 alto=2100']) })
  it('pero lo que sí es medida se queda', () => {
    expect(orden(di('puerta 80 por 2.10 el muro 15'))).toEqual(orden(['puerta ancho=800 alto=2100 grueso=150']))
    expect(orden(di('puerta número 2: 80 por 2.10'))).toEqual(orden(['puerta#2 ancho=800 alto=2100']))
    expect(orden(di('puerta 80 por 2.10 el grueso son 12'))).toEqual(orden(['puerta ancho=800 alto=2100 grueso=120']))
    expect(orden(di('puerta son 80 por 2.10'))).toEqual(orden(['puerta ancho=800 alto=2100']))
  })

  it.each([
    ['closet con 2 puertas 1.80 por 2.40', ['closet anchoMed=1800 altoIzq=2400']],
    ['closet con puertas 1.80 por 2.40', ['closet anchoMed=1800 altoIzq=2400']],
    ['closet de pared a pared 2.95 por 2.45 de alto', ['closet anchoMed=2950 altoIzq=2450']],
    ['closet entre muros 2.80 por 2.50', ['closet anchoMed=2800 altoIzq=2500']],
    ['closet en muro de 2.80 por 2.50', ['closet anchoMed=2800 altoIzq=2500']],
    ['closet junto a la puerta 1.80 por 2.40', ['closet anchoMed=1800 altoIzq=2400']],
    ['puertas: baño 70x210, recámara 80x210, entrada 100x240', ['puerta(Baño) ancho=700 alto=2100', 'puerta(Recámara) ancho=800 alto=2100', 'puerta(Entrada) ancho=1000 alto=2400']],
    ['3 puertas: baño 70x210, recámara 80x210, entrada 100x240', ['puerta(Baño) ancho=700 alto=2100', 'puerta(Recámara) ancho=800 alto=2100', 'puerta(Entrada) ancho=1000 alto=2400']],
    ['puertas\nbaño 70x210\nrecámara 80x210', ['puerta(Baño) ancho=700 alto=2100', 'puerta(Recámara) ancho=800 alto=2100']],
    ['2 puertas de 80x210, cocina 3 metros x 2 metros', ['puerta*2 ancho=800 alto=2100', 'cocina largo1=3000 largo2=2000']],
    ['puerta del clóset 60 por 2.10', ['puerta(Clóset) ancho=600 alto=2100']],
    ['muro 3.20 por 2.40 con 2 puertas de 80 por 2.10', ['muro largo=3200 alto=2400', 'puerta*2 ancho=800 alto=2100']],
    ['tele de 65 mueble 2.20', ['tv ancho=2200 tele=65']],
    ['closet 2.40 x 60', ['closet anchoMed=2400 fondo=600']],
    ['tv 65 mueble 2.20 x 40', ['tv ancho=2200 fondo=400 tele=65']],
    ['cocina ventana de 1.20 de ancho a 1.10 del piso', ['cocina +Ventana ancho=1200 ventana=1100']],
    ['cocina ventana de 1.20 a 1.10 del piso', ['cocina +Ventana ancho=1200 ventana=1100']],
    ['cocina 3.20 ventana 1.10 del piso agua 1 metro', ['cocina largo1=3200 ventana=1100 agua=1000']],
    ['closet entre 2 muros 1.80 por 2.40', ['closet anchoMed=1800 altoIzq=2400']],
    ['closet con puertas corredizas 1.80 por 2.40', ['closet anchoMed=1800 altoIzq=2400']],
    ['puerta del vestidor 70 por 2.10', ['puerta(Vestidor) ancho=700 alto=2100']],
    ['puertas recámara 80x210 baño 70x210 entrada 100x240', ['puerta(Recámara) ancho=800 alto=2100', 'puerta(Baño) ancho=700 alto=2100', 'puerta(Entrada) ancho=1000 alto=2400']],
    ['cocina isla de 1.80 por 90', ['cocina +Isla=1800 +Isla=900']],
    ['cocina con isla de 1.80 por 90 muro 3.20', ['cocina +Isla=1800 +Isla=900 largo1=3200']],
    ['centro de entretenimiento 2.40 por 2.40 por 40', ['tv ancho=2400 alto=2400 fondo=400']],
  ])('otra palabra de mueble en la frase: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })
})

/** Lo que impide que una frase dictada se anote sola (lo mismo que revisa `QuickBox`). */
const dudas = (t: string, base = '') => leerNota(t, base).flatMap((p) => [...readDoubts(p, base), ...p.medidas.filter((m) => m.otra).map((m) => `¿${m.mm} o ${m.otra}?`)])

describe('el nombre antes o después del número: se compara la frase completa', () => {
  it.each([
    ['ventana 1.50 ancho 1.20 alto 90 del piso muro 15', ['ventana ancho=1500 alto=1200 antepecho=900 grueso=150']],
    ['ventana 1.50 ancho 1.20 alto 90 del piso grueso 15', ['ventana ancho=1500 alto=1200 antepecho=900 grueso=150']],
    ['ventana 150 por 120 90 del piso muro 15', ['ventana ancho=1500 alto=1200 antepecho=900 grueso=150']],
    ['ventana altura del piso 90 ancho 150 alto 120', ['ventana ancho=1500 alto=1200 antepecho=900']],
    ['mueble tv 180 ancho 240 alto fondo 40 zoclo 10', ['tv ancho=1800 alto=2400 fondo=400 zoclo=100']],
    ['mueble tv 180 ancho 240 alto tele 55 fondo 40', ['tv ancho=1800 alto=2400 fondo=400 tele=55']],
    ['cocina 320 largo 240 alto ventana 110 estufa 76 agua 50', ['cocina largo1=3200 alto=2400 ventana=1100 estufa=760 agua=500']],
    ['puerta 210 alto 80 ancho muro 15', ['puerta ancho=800 alto=2100 grueso=150']],
    ['puerta muro 15 de grueso 80 de ancho 210 de alto', ['puerta ancho=800 alto=2100 grueso=150']],
    ['puerta ancho del muro 320, 2.40 alto, muro 20, 90 ancho', ['puerta ancho=900 alto=2400 grueso=200 muro=3200']],
    ['cocina 3 metros refri 80', ['cocina largo1=3000 refri=80']],
    ['1 buró de 45 x 50 x 40', ['general(Buró) ancho=450 alto=500 fondo=400']],
    ['1 puerta 80 por 210', ['puerta ancho=800 alto=2100']],
    ['puerta 80 por 210, cabecera 1.60 por 1.20', ['puerta ancho=800 alto=2100', 'general(Cabecera) ancho=1600 alto=1200']],
  ])('sin duda: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)); expect(dudas(t)).toEqual([]) })

  // Con dos medidas, el segundo número de un buró puede ser el alto o el fondo: se separan bien las piezas y eso se pregunta.
  it.each([
    ['dos burós de 45 por 50 y una cabecera de 1.60 por 1.20', ['general*2(Buró) ancho=450 alto=500', 'general(Cabecera) ancho=1600 alto=1200']],
    ['puerta 80 por 210 y una jardinera de 1.60 por 40', ['puerta ancho=800 alto=2100', 'general(Jardinera) ancho=1600 alto=400']],
  ])('dos muebles: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)); expect(dudas(t).join()).toContain('es «Alto» o «Fondo»?') })

  // En el clóset siempre se avisa que falta medir los otros lados; aquí importa que cada una quede en su campo.
  it.each([
    ['closet 250 de alto a la izquierda y 248 a la derecha y 180 de ancho', ['closet altoIzq=2500 altoDer=2480 anchoMed=1800']],
    ['closet 240 arriba 238 abajo 60', ['closet anchoArr=2400 anchoAba=2380 fondo=600']],
    ['closet 240 ancho 250 alto fondo 60 zoclo 10', ['closet anchoMed=2400 altoIzq=2500 fondo=600 zoclo=100']],
    ['closet 250 izquierda 248 derecha 240', ['closet altoIzq=2500 altoDer=2480 anchoMed=2400']],
    ['closet 240 de ancho 250 de alto a la izquierda y 249 a la derecha', ['closet anchoMed=2400 altoIzq=2500 altoDer=2490']],
  ])('clóset: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)) })
})

describe('no se anota sola si algo no cuadra', () => {
  it.each([
    ['closet 250 izquierda 248 derecha 240', '¿«250» es «Alto izquierda» o «Ancho en medio»?'],
    ['cocina 3 metros por 2.40', '¿«2.40» es «Largo del segundo muro» o «Alto de piso a techo»?'],
    ['ventana muro 15 120', '¿«120» es «Ancho» o «Alto»?'],
    ['puerta 2.40 ancho del muro 2.80', '¿«2.40» es «Ancho» o «Alto»?'],
    ['puerta 80 ancho 210 alto muro', 'Dijiste «muro» y no le vi su medida'],
    ['puerta ancho y alto 80 por 210', 'Dijiste «ancho» y no le vi su medida'],
    ['puerta 80 210 15 320', 'lo puse aparte'],
    ['puerta 80 por 2.10, nicho 45', 'lo puse aparte'],
    ['3 puertas 80x210 70x210', 'Dijiste 3 y vi medidas de 2'],
    ['puerta 80 por 210 son 12', '¿Son 12 iguales?'],
    ['2 baños, puerta 80 por 210', 'Dijiste «2 baños»'],
    ['puerta y closet 240 por 250', 'De esta no vi medidas'],
    ['puerta 12, alto 200', 'como su número'],
    ['mueble 1 por 45 por 50', '¿Es una medida o cuántos son?'],
    ['puerta 80 por 210 y jardinera 160 x 40', '¿«Jardinera» es otro mueble?'],
    ['puerta setenta y dos diez', '¿700 o 720?'],
    ['puerta 80 por dos ocho', '¿2080 o 2800?'],
  ])('%s', (t, duda) => { expect(dudas(t).join(' | ')).toContain(duda) })

  it.each([
    'puerta 80 por 2.10', 'puerta 80 por 210 muro 15', 'puerta ancho 80 alto 210 muro 15', 'puerta 80 ancho 210 alto', 'puerta de 80 de ancho por 2.10 de alto', 'puerta 80 de ancho 2.10 de alto y 15 de grueso',
    'puerta 80 por 2.10 con muro de 12', 'puerta 80 alto 210', 'puerta de baño 70 por 2.10', 'puerta 80 por 2.10 abre a la izquierda', 'puerta 80 por 2.10 en color nogal', 'dos puertas de 80 por 2.10', 'una puerta de 80 por 2.10 y otra de 70 por 2.10',
    'puerta 80 por 2.10 y ventana 1.50 por 1.20', 'ventana 1.50 por 1.20 del piso 90', 'ventana 1.50 por 1.20 a 90 del piso', 'ventana 1.50 de ancho, 1.20 de alto, 90 del piso', 'cocina 3 metros por 2 metros', 'cocina 3.20 por 1.80',
    'cocina largo 3.20 alto 2.40 ventana 1.10 agua 1 metro', 'cocina 3 metros por 2 metros alto 2.40', 'cocina 3.20 estufa 76', 'cocina 3 metros con tarja y estufa', 'mueble de baño 90 por 50 alto 85', 'mueble de tele 1.80 fondo 40', 'tele de 65 mueble 2.20',
    'librero 80 por 1.80 por 30', 'escritorio 1.20 ancho 75 alto 60 fondo', 'dos burós de 45 por 50 por 40', 'muro 3.20 por 2.40', 'cuarto 3 por 4 alto 2.40', 'recepción 2 metros por 60 retorno 1.20', 'mueble 1.20 por 90 por 40',
    'closet arriba 240 en medio 239 abajo 238 alto izquierda 250 derecha 249 fondo 60', 'closet ancho 240 239 238 fondo 60',
  ])('las frases de siempre no preguntan: %s', (t) => { expect(dudas(t)).toEqual([]) })
})

describe('metros y centímetros seguidos, y otra pieza después de «y»', () => {
  it.each([
    ['escritorio 75 de alto y un metro veinte de ancho', ['general(Escritorio) alto=750 ancho=1200']],
    ['mueble 90 de alto y 2 metros 40 de largo', ['general alto=900 ancho=2400']],
    ['ventana 1.20 de alto y un metro cincuenta de ancho', ['ventana alto=1200 ancho=1500']],
    ['barra 1.10 de alto y dos metros cuarenta de largo', ['general(Barra) alto=1100 ancho=2400']],
    ['puerta 80 de ancho y dos metros diez de alto', ['puerta ancho=800 alto=2100']],
    ['muro 3 metros 20 de largo y 2 metros 40 de alto', ['muro largo=3200 alto=2400']],
    ['cocina 2.40 de alto y 3 metros 20 de largo', ['cocina alto=2400 largo1=3200']],
    ['recepción 60 de fondo y dos metros cuarenta de largo', ['recepcion fondo=600 largo=2400']],
    ['mueble tv ancho de dos metros veinte alto de 2.50', ['tv ancho=2200 alto=2500']],
    ['mueble 1 metro 20 de alto', ['general alto=1200']],
    ['puerta de 80 por dos metros y una ventana de 1.50 por 1.20', ['puerta ancho=800 alto=2000', 'ventana ancho=1500 alto=1200']],
    ['puerta de 80 por 2 metros y dos ventanas de 1.50 por 1.20', ['puerta ancho=800 alto=2000', 'ventana*2 ancho=1500 alto=1200']],
    ['puerta de 80 por 2.00 m y una ventana de 1.50 por 1.20', ['puerta ancho=800 alto=2000', 'ventana ancho=1500 alto=1200']],
    ['puerta de ochenta por dos cuarenta y una ventana de 1.50 por 1.20', ['puerta ancho=800 alto=2400', 'ventana ancho=1500 alto=1200']],
    ['cocina de tres metros y una puerta de 80 por 2.10', ['cocina largo1=3000', 'puerta ancho=800 alto=2100']],
    ['3 ventanas de uno cincuenta por un metro y dos escritorios de uno cincuenta por noventa por sesenta', ['ventana*3 ancho=1500 alto=1000', 'general*2(Escritorio) ancho=1500 alto=900 fondo=600']],
    ['3 ventanas de 1.80 por 60, cocina 3 metros por 1.50', ['ventana*3 ancho=1800 alto=600', 'cocina largo1=3000 largo2=1500']],
    ['puerta 80 por 210 ventanas de 1.50 por 1.20', ['puerta ancho=800 alto=2100', 'ventana ancho=1500 alto=1200']],
    ['puerta 1.00 m de ancho 2.00 de alto 10 cm muro cocina 4.00 por 1.80', ['puerta ancho=1000 alto=2000 grueso=100', 'cocina largo1=4000 largo2=1800']],
    ['puerta 70 cm por 2.00 m y 20 cm de muro', ['puerta ancho=700 alto=2000 grueso=200']],
    ['ventana de 1.80 m por 1.00 m 90 cm antepecho', ['ventana ancho=1800 alto=1000 antepecho=900']],
    ['escritorio 1.00 m 45 cm fondo', ['general(Escritorio) ancho=1000 fondo=450']],
    ['puerta 1.00 m 20 cm muro', ['puerta ancho=1000 grueso=200']],
    ['puerta doce de grueso del muro dos cero cinco de altura', ['puerta grueso=120 alto=2050']],
    ['mueble de tele 240 por 250 por 35 contactos a 45', ['tv ancho=2400 alto=2500 fondo=350 contacto=450']],
    ['mueble de tele 240 por 250 con 2 contactos a 45', ['tv ancho=2400 alto=2500 contacto=450']],
    ['mueble de tele 240 alto de 250 contacto 110', ['tv ancho=2400 alto=2500 contacto=1100']],
    ['mueble de tele 220 de ancho y 45 contacto', ['tv ancho=2200 contacto=450']],
    ['mueble tv ancho 240 alto 250 fondo 35 contacto 45', ['tv ancho=2400 alto=2500 fondo=350 contacto=450']],
    ['ventana 1.80 de largo 1.20 de alto altura del piso 1 metro', ['ventana ancho=1800 alto=1200 antepecho=1000']],
    ['cocina 3 metros 20 largo 2 metros 40 alto 1 metro 10 ventana 1 metro 50 agua', ['cocina largo1=3200 alto=2400 ventana=1100 agua=1500']],
    ['mueble tv 180 zoclo 10 contacto 40', ['tv ancho=1800 zoclo=100 contacto=400']],
    ['mueble tv de 3.20 zoclo de 8 contacto de 40', ['tv ancho=3200 zoclo=80 contacto=400']],
    ['mueble tv 240 por 250 cuarenta y cinco contacto', ['tv ancho=2400 alto=2500 contacto=450']],
    ['ventana 1.80 altura del piso 1.10', ['ventana ancho=1800 antepecho=1100']],
    ['ventana 180 altura del piso 90', ['ventana ancho=1800 antepecho=900']],
    ['ventana 2.00 altura del piso 90 muro de 15', ['ventana ancho=2000 antepecho=900 grueso=150']],
    ['ventana ancho 1.50 alto 1.20 altura del piso 90', ['ventana ancho=1500 alto=1200 antepecho=900']],
    ['dos ventanas 90 por 1.50 altura del piso de cuarenta y closet 2.40 por 2.50 por 60', ['ventana*2 ancho=900 alto=1500 antepecho=400', 'closet anchoMed=2400 altoIzq=2500 fondo=600']],
    ['dos puertas: una de 80 por 2.10 y una de 70 por 2.10', ['puerta ancho=800 alto=2100', 'puerta ancho=700 alto=2100']],
    ['tres puertas, dos de 80 por 2.10 y una de 70 por 2.10', ['puerta*2 ancho=800 alto=2100', 'puerta ancho=700 alto=2100']],
    ['ventana 1.20 alto 1.50', ['ventana ancho=1200 alto=1500']],
    ['mueble de baño 80 alto 85', ['bano ancho=800 alto=850']],
    ['mueble tv 2.40 alto 2.50', ['tv ancho=2400 alto=2500']],
    ['escritorio 1.20 alto 75 fondo 60', ['general(Escritorio) ancho=1200 alto=750 fondo=600']],
    ['cocina 4 metros alto 2.40', ['cocina largo1=4000 alto=2400']],
    ['muro 3.20 alto 2.40 grueso 15', ['muro largo=3200 alto=2400 grueso=150']],
    ['puerta 80 muro 15', ['puerta ancho=800 grueso=150']],
    ['ventana 90 por 90', ['ventana ancho=900 alto=900']],
    ['ventana de noventa por noventa', ['ventana ancho=900 alto=900']],
  ])('sin duda: %s', (t, esperado) => { expect(orden(di(t))).toEqual(orden(esperado)); expect(dudas(t).filter((d) => !d.includes('mide también'))).toEqual([]) })

  it.each([
    ['dos puertas de 80 por 2.10 y una de 70 por 2.10', ['puerta*2 ancho=800 alto=2100', 'puerta ancho=700 alto=2100'], '¿Son 3 o 2 en total?'],
    ['tres puertas: una de 80 por 2.10 y una de 70 por 2.10', ['puerta ancho=800 alto=2100', 'puerta ancho=700 alto=2100'], 'Dijiste 3 y vi medidas de 2'],
    ['puerta 70 cm por 2 metros y 20 cm de muro', ['puerta ancho=700 alto=2000 grueso=200'], '¿«2 metros y 20 cm» es una sola medida o son dos?'],
    ['escritorio 1 metro 45 de fondo', ['general(Escritorio) ancho=1000 fondo=450'], 'es una sola medida o son dos?'],
    ['ventana de 1.50 por un metro cuarenta del piso', ['ventana ancho=1500 antepecho=1400'], 'es una sola medida o son dos?'],
    ['recepción de 1.80 retorno un metro y 50 cm de fondo', ['recepcion largo=1800 retorno=1000 fondo=500'], 'es una sola medida o son dos?'],
    ['closet largo un metro ochenta y ocho de zoclo', ['closet anchoMed=1000 zoclo=88'], 'es una sola medida o son dos?'],
    ['mesa de comedor 1.80 por 90', ['general(Mesa comedor) ancho=1800 alto=900'], '¿«90» es «Alto» o «Fondo»?'],
    ['repisa de 1.20 por 25', ['general(Repisa) ancho=1200 alto=250'], '¿«25» es «Alto» o «Fondo»?'],
    ['cama matrimonial 1.35 por 1.90', ['general(Cama matrimonial) ancho=1350 alto=1900'], '¿«1.90» es «Alto» o «Fondo»?'],
    ['escritorio 1.20 por 60 por 75', ['general(Escritorio) ancho=1200 alto=600 fondo=750'], '¿«60» es «Alto» o «Fondo»?'],
    ['cocina 3 metros, ventana 1.80', ['cocina largo1=3000 ventana=1800'], 'empieza la ventana o cuánto mide?'],
    ['cocina 3 metros y una ventana de 90', ['cocina largo1=3000 ventana=900'], 'empieza la ventana o cuánto mide?'],
  ])('pregunta: %s', (t, esperado, duda) => { expect(orden(di(t))).toEqual(orden(esperado)); expect(dudas(t).join(' | ')).toContain(duda) })
  it('«escritorio 1.20 por 60 y dos puertas sesenta»: no se sabe de quién es', () => { expect(dudas('escritorio altura 75, 50 de fondo y dos puertas sesenta').join()).toContain('¿De quién es la medida') })
})

/** Se arman frases sabiendo qué se quiso decir, con el nombre antes o después: ninguna debe quedar mal sin decirlo. */
it('frases armadas al azar: nunca un número mal sin preguntar', () => {
  let s = 11
  const azar = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const de = <T,>(xs: T[]) => xs[Math.floor(azar() * xs.length)]
  const PIEZAS: [string, Record<string, [string, number[]]>][] = [
    ['puerta', { ancho: ['ancho', [70, 80, 100]], alto: ['alto', [200, 210, 240]], grueso: ['grueso', [12, 15]], muro: ['ancho del muro', [280, 320]] }],
    ['ventana', { ancho: ['ancho', [120, 150, 200]], alto: ['alto', [100, 120]], antepecho: ['del piso', [40, 90, 100]], grueso: ['muro', [12, 15]] }],
    ['mueble tv', { ancho: ['ancho', [180, 240]], alto: ['alto', [240, 250]], fondo: ['fondo', [35, 40]], zoclo: ['zoclo', [8, 10]], contacto: ['contacto', [40, 45, 110]] }],
    ['cocina', { largo1: ['largo', [280, 320]], alto: ['alto', [240, 260]], ventana: ['ventana', [100, 110]], estufa: ['estufa', [60, 76]], agua: ['agua', [50, 120]], gas: ['gas', [40, 150]] }],
    ['closet', { anchoArr: ['arriba', [240, 241]], anchoMed: ['en medio', [239, 240]], anchoAba: ['abajo', [237, 238]], altoIzq: ['izquierda', [250, 251]], altoDer: ['a la derecha', [248, 249]], fondo: ['fondo', [55, 60]], zoclo: ['zoclo', [8, 10]] }],
    ['escritorio', { ancho: ['ancho', [120, 150]], alto: ['alto', [75, 90]], fondo: ['fondo', [50, 60]] }],
  ]
  const mal: string[] = []
  let preguntas = 0
  for (let i = 0; i < 1500; i++) {
    const [w, campos] = de(PIEZAS), ks = Object.keys(campos).sort(() => azar() - 0.5).slice(0, 2 + Math.floor(azar() * 4)), dicho: string[] = []
    const partes = ks.map((k) => { const cm = de(campos[k][1]), m = Math.floor(cm / 100), modo = azar(), n = cm < 100 || modo < 0.4 ? String(cm) : modo < 0.7 ? (cm / 100).toFixed(2) : `${m} metro${m > 1 ? 's' : ''}${cm % 100 ? ` ${cm % 100}` : ''}`; dicho.push(`${k}=${cm * 10}`); return azar() < 0.5 ? `${campos[k][0]} ${n}` : `${n}${azar() < 0.4 && !campos[k][0].startsWith('del') && !campos[k][0].startsWith('a la') ? ' de' : ''} ${campos[k][0]}` })
    const frase = `${w} ${partes.join(de([' ', ' ', ' y ', ', ']))}`, r = leerNota(frase)
    if (dudas(frase).some((d) => !d.includes('mide también'))) { preguntas++; continue }
    const leido = r.flatMap((p) => p.medidas.map((m) => `${m.k}=${m.mm}`))
    if (r.length !== 1 || leido.sort().join() !== dicho.sort().join()) mal.push(`${frase} → ${leido.join(' ')}`)
  }
  expect(mal).toEqual([])
  expect(preguntas).toBeLessThan(120)
})
