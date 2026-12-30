// Lo que da api/_motor.js (sale de src/bot/motor.ts con «npm run build:motor»).
export type Lienzo = { ancho: number; alto: number; rgb: Uint8Array }
export type Para = { items: unknown[]; entendi: string; precioVistoCents: number; vioEnLinea: { lo: number; hi: number } }
export type PrecioBot = { ok: true; entendi: string; lo: number; hi: number; preguntas: string[]; para: Para; dibujos: Lienzo[] } | { ok: false; motivo: string }
export type Negocio = { id: string; name: string; currency?: string; country?: string; quoter?: unknown }
export function clavesBot(business: Negocio): string
export function cotizaBot(raw: unknown, business: Negocio): PrecioBot
