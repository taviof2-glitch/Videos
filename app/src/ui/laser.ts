// Medidor láser por Bluetooth (Chrome en Android; el iPhone no deja usar Bluetooth desde la web).
// Bosch GLM con Bluetooth (50 C, 100 C, 120 C…) y Leica DISTO (D1, D2, D110, X3…). Cada medida que se toma con el
// botón del medidor llega aquí en milímetros.

type Char = { startNotifications(): Promise<unknown>; writeValue(v: BufferSource): Promise<void>; addEventListener(t: string, f: (e: Event) => void): void; value?: DataView }
type Service = { getCharacteristic(uuid: string): Promise<Char> }
type Server = { getPrimaryService(uuid: string): Promise<Service>; disconnect(): void; connected: boolean }
type Device = { name?: string; gatt?: { connect(): Promise<Server> }; addEventListener(t: string, f: () => void): void }
type BT = { requestDevice(o: unknown): Promise<Device> }

const BOSCH_SVC = '00005301-0000-0041-5253-534f46540000'
const BOSCH_CHR = '00004301-0000-0041-5253-534f46540000'
const LEICA_SVC = '3ab10100-f831-4395-b29d-570977d5bf94'
const LEICA_CHR = '3ab10101-f831-4395-b29d-570977d5bf94'

export const laserSupported = () => typeof navigator !== 'undefined' && 'bluetooth' in navigator

/** Lee la medida de un paquete de Bosch: viene en metros (float) a partir del byte 7. */
export function parseBosch(v: DataView): number | null {
  if (v.byteLength < 11 || v.getUint8(0) !== 0xc0 || v.getUint8(1) !== 0x55 || v.getUint8(2) !== 0x10) return null
  const m = v.getFloat32(7, true)
  return Number.isFinite(m) && m > 0 ? Math.round(m * 1000) : null
}
/** Leica manda la distancia en metros (float) sola. */
export function parseLeica(v: DataView): number | null {
  if (v.byteLength < 4) return null
  const m = v.getFloat32(0, true)
  return Number.isFinite(m) && m > 0 ? Math.round(m * 1000) : null
}

export type Laser = { name: string; disconnect: () => void }

/** Busca el medidor, se conecta y llama `onMm` con cada medida. */
export async function connectLaser(onMm: (mm: number) => void, onLost?: () => void): Promise<Laser> {
  const bt = (navigator as unknown as { bluetooth?: BT }).bluetooth
  if (!bt) throw new Error('Este teléfono o navegador no deja conectar Bluetooth. Usa Chrome en Android.')
  const dev = await bt.requestDevice({ filters: [{ services: [BOSCH_SVC] }, { services: [LEICA_SVC] }, { namePrefix: 'GLM' }, { namePrefix: 'DISTO' }], optionalServices: [BOSCH_SVC, LEICA_SVC] })
  const server = await dev.gatt!.connect()
  dev.addEventListener('gattserverdisconnected', () => onLost?.())
  let svc: Service | undefined
  try {
    svc = await server.getPrimaryService(BOSCH_SVC)
    const ch = await svc.getCharacteristic(BOSCH_CHR)
    ch.addEventListener('characteristicvaluechanged', () => { const mm = ch.value && parseBosch(ch.value); if (mm) onMm(mm) })
    await ch.startNotifications()
    // Pide que mande cada medida en cuanto se toma.
    await ch.writeValue(new Uint8Array([0xc0, 0x55, 0x02, 0x01, 0x00, 0x1a]))
  } catch {
    svc = await server.getPrimaryService(LEICA_SVC)
    const ch = await svc.getCharacteristic(LEICA_CHR)
    ch.addEventListener('characteristicvaluechanged', () => { const mm = ch.value && parseLeica(ch.value); if (mm) onMm(mm) })
    await ch.startNotifications()
  }
  return { name: dev.name ?? 'Medidor', disconnect: () => { try { server.disconnect() } catch { /* ya estaba */ } } }
}

/** Escribe un valor en un campo como si se hubiera tecleado (para que la pantalla lo tome). */
export function typeInto(el: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Convierte la medida al tipo de campo: `data-unit="m"` o `"cm"`; si no dice, milímetros. */
export function forField(mm: number, unit: string | undefined): string {
  if (unit === 'm') return String(Math.round(mm) / 1000)
  if (unit === 'cm') return String(Math.round(mm) / 10)
  return String(Math.round(mm))
}

