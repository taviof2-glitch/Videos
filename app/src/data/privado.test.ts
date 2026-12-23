import { describe, expect, it } from 'vitest'
import { OCULTO, sinPrivado } from './privado'

describe('lo que nunca sale del teléfono', () => {
  it.each([
    'Su CLABE es 012180012345678901', '012 180 0123 4567 8901', '012.180.0123.4567.8901', '012-180-01234567890-1', '012 180 01234567890-1', '012180 012345 678901', '0121 8001 2345 6789 01', '646 180 1234 5678 9012', '012 180 012 345 678 901',
    'CLABE: 01 21 80 01 23 45 67 89 01', '4152 3138 1234 5678', '4152-3138-1234-5678', '4152.3138.1234.5678', '4152 - 3138 - 1234 - 5678', '3782 822463 10005', 'Tabylam 012\u00a0180\u00a00123\u00a04567\u00a08901', 'Muro 2400 1800, cuenta 012 180 0123 4567 8901 y 600',
  ])('cuentas y tarjetas: %s', (x) => {
    const t = sinPrivado(x)
    expect(t).toContain(OCULTO)
    expect(t).not.toMatch(/8901|5678|9012|10005|89 01|678/)
  })
  it.each(['PIN: 4821', 'pin 4821', 'NIP de la tarjeta 4821', 'Clave del wifi casa4821', 'clave: 4 8 2 1', 'PIN 48 21', 'clave del portón de 90 cm 4821', 'La clave es a.4821', 'Contraseña: 4821', 'La clave de la alarma es 4821'])('códigos: %s', (x) => {
    expect(sinPrivado(x)).toContain(OCULTO)
    expect(sinPrivado(x)).not.toMatch(/4821|4 8|2 1|48|21/)
  })
  it('llaves y enlaces', () => {
    expect(sinPrivado('sk-ant-api03-AbCdEfGhIjKlMnOpQrStUvWxYz12')).toBe(OCULTO)
    expect(sinPrivado('Ver https://app.test/s/AbCdEf123')).toBe('Ver app.test')
  })
  it.each([
    'Medidas del muro 2400 1800 1200 600 mm. Bisagra con pin de 35 mm', 'Hojas 1220 2440 1830 15', 'Hojas 2400 1800 1200 6000', 'Clave del color: Nogal 16 mm', 'Clave del color 4021', '120x60x45+240x60x45+80x40x30+90x45x20', '2400mm+1800mm+1200mm+600mm+2400mm',
    'Medidas 2438 1219 1830 1525', '2438 1219 1185 1562 mm', '240 120 60 45', '562 397 562 397 284 284', '600 400 2400 1800 1200', '562 397 2438 1219 1185', 'pin de 3/8 y pin 120x60', 'Comprar pin 200 piezas', 'Tel 378 111 2233 y 3781112234 3781112235', '2026-01-05 2026-01-08 10:00', '2026-12-23 3781112233', '$1,250.50 y 2.40 x 1.80 x 0.60', 'Espina de 4021 y clavel 4021',
  ])('las medidas y notas del taller se quedan: %s', (x) => expect(sinPrivado(x)).toBe(x))
  it('un texto larguísimo no lo traba', () => {
    const t0 = Date.now()
    for (const x of ['clave '.repeat(5000), '35 mm '.repeat(5000), 'pin 3 3 3 '.repeat(3000), '012 180 '.repeat(5000), 'clave 35 mm 35 mm '.repeat(2000)]) sinPrivado(x)
    expect(Date.now() - t0).toBeLessThan(3000)
  })
})
