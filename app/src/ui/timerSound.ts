// Pitido de los relojes de secado (WebAudio, sin archivos de sonido).
type Ctx = typeof AudioContext
let ctx: AudioContext | undefined

/**
 * El navegador solo deja sonar después de un toque: se llama al tocar «Poner reloj» (y en cualquier toque mientras
 * haya relojes corriendo) para que el pitido pueda salir cuando el reloj termine solo.
 */
export function unlockSound(): void {
  try {
    const A = window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctx }).webkitAudioContext
    if (!A) return
    ctx ??= new A()
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
  } catch { /* este aparato no da sonido */ }
}

/** Tres pitidos cortos. */
export function beep(): void {
  unlockSound()
  if (!ctx || ctx.state !== 'running') return
  const t0 = ctx.currentTime
  for (let i = 0; i < 3; i++) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const at = t0 + i * 0.32
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.5, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22)
    osc.connect(gain).connect(ctx.destination)
    osc.start(at)
    osc.stop(at + 0.24)
  }
}
