// Clima de los próximos días (Open-Meteo, sin llave) para avisar de lluvia en instalaciones o humedad para barnizar.
export type DayWeather = { date: string; rainPct: number; rainMm: number; humidity: number; max: number; min: number }

/** Tepatitlán de Morelos, Jalisco. */
export const TEPA = { lat: 20.8167, lon: -102.7633 }

export function parseForecast(j: unknown): DayWeather[] {
  const d = (j as { daily?: Record<string, unknown[]> })?.daily
  if (!d || !Array.isArray(d.time)) return []
  return d.time.map((t, i) => ({
    date: String(t), rainPct: Number(d.precipitation_probability_max?.[i] ?? 0), rainMm: Number(d.precipitation_sum?.[i] ?? 0),
    humidity: Number(d.relative_humidity_2m_max?.[i] ?? 0), max: Number(d.temperature_2m_max?.[i] ?? 0), min: Number(d.temperature_2m_min?.[i] ?? 0),
  }))
}

export async function forecast(lat = TEPA.lat, lon = TEPA.lon): Promise<DayWeather[]> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=precipitation_probability_max,precipitation_sum,relative_humidity_2m_max,temperature_2m_max,temperature_2m_min&timezone=America%2FMexico_City&forecast_days=7`
  const r = await fetch(url)
  if (!r.ok) throw new Error('No se pudo ver el clima')
  return parseForecast(await r.json())
}

/** Aviso para un día: lluvia (instalar) y humedad o frío (barnizar). */
export function weatherWarn(w: DayWeather | undefined): { rain: boolean; finish: boolean; text: string } | undefined {
  if (!w) return undefined
  const rain = w.rainPct >= 50 || w.rainMm >= 3
  const finish = w.humidity >= 85 || w.min <= 8
  if (!rain && !finish) return undefined
  const parts = [rain && `${w.rainPct} % de lluvia${w.rainMm ? ` (${Math.round(w.rainMm)} mm)` : ''}: protege los muebles al bajarlos`, finish && (w.min <= 8 ? `frío (${Math.round(w.min)} °C): el barniz tarda más en secar` : `humedad alta (${Math.round(w.humidity)} %): mejor no barnizar`)].filter(Boolean)
  return { rain, finish, text: parts.join('; ').replace(/^./, (c) => c.toUpperCase()) }
}
