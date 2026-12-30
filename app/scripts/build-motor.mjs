// Junta el Cotizador en un solo archivo para el servidor (api/_motor.js): Vercel no arma los imports de src/ sin extensión.
// Se corre con `npm run build:motor` cada vez que cambian precios, reglas o muebles; motor.test.ts avisa si se quedó atrás.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'

const raiz = fileURLToPath(new URL('..', import.meta.url))
export async function armaMotor() {
  const b = await rolldown({
    input: `${raiz}src/bot/motor.ts`, platform: 'node', cwd: raiz,
    // El acomodo de hojas en segundo plano es cosa del teléfono: el bot no lo usa.
    plugins: [{ name: 'sin-worker', resolveId: (id) => (id.includes('?worker') ? '\0nada' : null), load: (id) => (id === '\0nada' ? 'export default class {}' : null) }],
  })
  const { output } = await b.generate({ format: 'esm', minify: true, codeSplitting: false })
  await b.close()
  return `// Archivo generado con «npm run build:motor». No se edita a mano.\n/* oxlint-disable */\n${output[0].code}`
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await armaMotor()
  writeFileSync(`${raiz}api/_motor.js`, code)
  console.log(`api/_motor.js: ${Math.round(code.length / 1024)} KB`)
}
