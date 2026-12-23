// Las 76 frases de prueba contra el asistente DE VERDAD, para saber qué tan bien entiende. Cuesta dinero: solo corre a mano,
// con la llave en ANTHROPIC_API_KEY y diciendo que sí se quiere gastar. No forma parte de `npm test`.
// Uso: ANTHROPIC_API_KEY=... node scripts/ia-frases.mjs --si-gasta [--solo f01,f22] [--max 10]
import 'fake-indexeddb/auto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const args = process.argv.slice(2)
const valor = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
if (!process.env.ANTHROPIC_API_KEY) { console.error('Falta la llave: ponla en ANTHROPIC_API_KEY. No se llamó a nadie.'); process.exit(2) }
if (!args.includes('--si-gasta')) { console.error('Esto llama a la inteligencia artificial y cuesta dinero. Si de verdad quieres, agrega --si-gasta. No se llamó a nadie.'); process.exit(2) }

const todas = JSON.parse(await readFile(new URL('../src/data/ficha.frases.json', import.meta.url), 'utf8'))
const solo = valor('--solo')?.split(','), max = Number(valor('--max') ?? todas.length)
const frases = todas.filter((x) => !solo || solo.includes(x.id)).slice(0, max)

const vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
let bien = 0
const uso = { entrada: 0, salida: 0, cache: 0 }
try {
  const { answer } = await vite.ssrLoadModule('/api/assistant.ts')
  const { aplicarCambios, cambiosDe, leerFicha, resolverFicha, valoresDe } = await vite.ssrLoadModule('/src/data/ficha.ts')
  const { clavesParaCotizar, textoEnPantalla } = await vite.ssrLoadModule('/src/data/assistant.ts')
  // Un taller inventado: ningún dato real sale de aquí.
  const b = { id: 'prueba', name: 'Taller de prueba', currency: 'MXN', timezone: 'America/Mexico_City', country: 'MX' }
  const context = `Negocio: ${b.name}. Hoy es ${new Date().toISOString().slice(0, 10)}.\n${clavesParaCotizar(b)}`
  const CM = new Set(['cot_closet', 'cot_cocina_inf', 'cot_cocina_sup', 'cot_bano', 'cot_closet_sencillo'])
  for (const x of frases) {
    const fallas = []
    try {
      const antes = x.antes && resolverFicha(leerFicha({ accion: 'nuevo', muebles: [x.antes] }).ficha, b, []).items[0]?.form
      const res = await answer([{ role: 'user', content: x.frase }], context, (u) => { uso.entrada += u.input_tokens; uso.salida += u.output_tokens; uso.cache += u.cache_read_input_tokens ?? 0 }, { cotiza: true, ...(antes && { borrador: textoEnPantalla(b, antes) }) })
      const { action, message } = await res.json()
      if (action?.type !== 'cotizar_mueble') fallas.push(message ?? `no armó mueble (${action?.type ?? 'solo texto'})`)
      else {
        const { ficha } = leerFicha(action)
        const r = resolverFicha(ficha, b, [])
        const nuevos = r.items.flatMap((i) => (i.kind === 'form' ? [i.form] : []))
        const forms = !antes ? nuevos : ficha.accion === 'cambiar' ? [aplicarCambios(antes, cambiosDe(ficha), b).form] : [antes, ...nuevos]
        if (forms.length !== x.esperado.muebles.length) fallas.push(`${forms.length} muebles, esperaba ${x.esperado.muebles.length}`)
        x.esperado.muebles.forEach((e, i) => {
          const v = forms[i] && valoresDe(forms[i], b)
          if (!v) return
          if (v.clave !== e.clave) { fallas.push(`${v.clave}, esperaba ${e.clave}`); return }
          for (const [k, n] of Object.entries(e.valores)) {
            const debe = e.medidas.includes(k) && CM.has(e.clave) ? n / 10 : n
            if (Math.abs((v.valores[k] ?? NaN) - debe) > 0.01 || v.valores[k] === undefined) fallas.push(`${e.clave}.${k}: ${v.valores[k]}, esperaba ${debe}`)
          }
        })
      }
    } catch (e) { fallas.push(e instanceof Error ? e.message : String(e)) }
    if (!fallas.length) bien++
    console.log(`${fallas.length ? '✗' : '✓'} ${x.id}: ${x.frase.slice(0, 80).replace(/\n/g, ' ')}${fallas.length ? `\n    ${fallas.join('\n    ')}` : ''}`)
  }
} finally { await vite.close() }
console.log(`\n${bien} de ${frases.length} frases bien. Letras usadas (tokens): ${uso.entrada} de entrada, ${uso.cache} de memoria y ${uso.salida} de salida.`)
process.exit(bien === frases.length ? 0 : 1)
