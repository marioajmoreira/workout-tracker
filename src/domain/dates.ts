// Display helpers. Storage is always ISO 8601; display is always dd/mm/yyyy (UK).

const pad = (n: number) => String(n).padStart(2, '0')

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${formatDate(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Parses dd/mm/yyyy (optionally with hh:mm) into an ISO string. Returns null if invalid. */
export function parseUkDate(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/)
  if (!m) return null
  const [, dd, mm, yyyy, hh = '0', mi = '0'] = m
  const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(mi))
  if (d.getDate() !== Number(dd) || d.getMonth() !== Number(mm) - 1) return null
  return d.toISOString()
}

export const nowIso = () => new Date().toISOString()
