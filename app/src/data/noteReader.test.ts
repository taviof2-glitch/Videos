import { describe, expect, it } from 'vitest'
import { leerNota } from './noteReader'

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
