/**
 * Parses duration strings like `15m`, `24h`, `30d` into milliseconds.
 *
 * Token lifetimes are configuration, and configuration is text. Doing this conversion in one
 * validated place stops `JWT_ACCESS_TTL=15m` from silently becoming 15 milliseconds somewhere.
 */

const UNIT_MS = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const

type Unit = keyof typeof UNIT_MS

export function parseDuration(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value)
  if (!match) {
    throw new Error(`Invalid duration "${value}". Expected a form like 15m, 24h or 30d.`)
  }

  const amount = Number(match[1])
  const unit = match[2] as Unit
  return amount * UNIT_MS[unit]
}

export function addDuration(from: Date, value: string): Date {
  return new Date(from.getTime() + parseDuration(value))
}
