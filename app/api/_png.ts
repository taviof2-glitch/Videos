// Una imagen PNG a partir de sus puntos, sin librerías.
import { crc32, deflateSync } from 'node:zlib'

const parte = (nombre: string, datos: Buffer) => {
  const o = Buffer.alloc(datos.length + 12)
  o.writeUInt32BE(datos.length, 0); o.write(nombre, 4, 'latin1'); datos.copy(o, 8)
  o.writeUInt32BE(crc32(o.subarray(4, 8 + datos.length)), 8 + datos.length)
  return o
}

export function png({ ancho, alto, rgb }: { ancho: number; alto: number; rgb: Uint8Array }): Buffer {
  const filas = Buffer.alloc(alto * (ancho * 3 + 1)), cabeza = Buffer.alloc(13)
  for (let y = 0; y < alto; y++) filas.set(rgb.subarray(y * ancho * 3, (y + 1) * ancho * 3), y * (ancho * 3 + 1) + 1)
  cabeza.writeUInt32BE(ancho, 0); cabeza.writeUInt32BE(alto, 4); cabeza[8] = 8; cabeza[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), parte('IHDR', cabeza), parte('IDAT', deflateSync(filas)), parte('IEND', Buffer.alloc(0))])
}
