// Respaldos semanales en la nube: el servidor guarda cada semana una copia de todo el negocio (últimas 8).
// Aquí se listan y se descargan como archivo de copia normal (el mismo que se restaura en «Más»).
import { BACKUP_APP, BACKUP_TABLES, BACKUP_VERSION, type BackupFile } from '../data/backup'
import { SUPABASE_KEY, SUPABASE_URL } from './config'
import { sessionToken } from './runner'

export type CloudBackup = { id: number; created_at: string; rows: number }

async function rpc<T>(fn: string, body: unknown): Promise<T> {
  if (!navigator.onLine) throw new Error('Sin conexión.')
  const t = await sessionToken().catch(() => undefined)
  if (!t) throw new Error('Entra a tu cuenta en «Cuenta y nube» para ver los respaldos.')
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error('No se pudieron leer los respaldos.')
  return (await r.json()) as T
}

/** Cómo va el respaldo semanal: al día, atrasado (el servidor hace uno cada 6 o 7 días) o todavía sin el primero. */
export type BackupHealth = { tone: 'ok' | 'warn' | 'wait'; text: string }
const DAY_MS = 86_400_000
const HELP = 'Descarga una copia en «Copia de seguridad» y avísale a quien te ayuda con la app.'

/** `emptySince`: cuándo se vio por primera vez la lista vacía en este teléfono (ISO), para no alarmar el primer día. */
export function backupHealth(list: CloudBackup[], now: Date, emptySince?: string): BackupHealth {
  const last = list.reduce((max, b) => Math.max(max, Date.parse(b.created_at) || 0), 0)
  if (!last) {
    const waiting = emptySince ? (now.getTime() - Date.parse(emptySince)) / DAY_MS : 0
    return waiting > 2 ? { tone: 'warn', text: `Aún no se ha hecho ningún respaldo y ya debería haber uno. ${HELP}` } : { tone: 'wait', text: 'Todavía no hay respaldos: el primero se hace mañana a las 8:00.' }
  }
  const days = Math.max(0, Math.floor((now.getTime() - last) / DAY_MS))
  const ago = days === 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`
  return days > 9 ? { tone: 'warn', text: `El último respaldo fue ${ago}: ya tocaba otro. ${HELP}` } : { tone: 'ok', text: `Último respaldo: ${ago}.` }
}

export const listCloudBackups = (businessId: string) => rpc<CloudBackup[]>('list_backups', { p_business: businessId })

/** Convierte las filas del respaldo del servidor en un archivo de copia de la app. */
export function toBackupFile(rows: { tbl: string; data: Record<string, unknown> }[], createdAt: string, businessId: string): BackupFile {
  const tables: Record<string, Record<string, unknown>[]> = Object.fromEntries(BACKUP_TABLES.map((t) => [t, []]))
  for (const r of rows) if (r.tbl !== 'meta' && tables[r.tbl] && r.data) tables[r.tbl].push(r.data)
  // Al restaurarla, este negocio queda abierto.
  tables.meta = [{ key: 'currentBusinessId', value: businessId }]
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: createdAt, tables }
}

export async function downloadCloudBackup(businessId: string, b: CloudBackup): Promise<BackupFile> {
  const rows = await rpc<{ tbl: string; data: Record<string, unknown> }[] | null>('get_backup', { p_business: businessId, p_id: b.id })
  return toBackupFile(rows ?? [], b.created_at, businessId)
}
