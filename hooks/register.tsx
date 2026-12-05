import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Limit, Snapshot } from '../types'

const snap = atom({ plugin: 'buget-tokeni', key: 'snap' } as const, null)
const warned = atom({ plugin: 'buget-tokeni', key: 'warned' } as const, 0)

const NAMES: Record<string, string> = {
  five_hour: 'Limită 5h',
  seven_day: 'Limită 7 zile',
  spend_limit: 'Buget',
}

function toSnap(u: {
  rateLimits: readonly Limit[]
  context: { percent?: number }
  cost?: { usd: number }
}): Snapshot {
  return {
    limits: u.rateLimits.map(l => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt })),
    contextPercent: u.context.percent,
    costUsd: u.cost?.usd,
  }
}

function until(iso: string | undefined, now: number): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  const mins = Math.max(0, Math.round((t - now) / 60000))
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  const rel = d > 0 ? `${d}z ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`
  let clock = ''
  try {
    clock = new Date(t).toLocaleString('ro-RO', {
      timeZone: 'Europe/Bucharest',
      weekday: d > 0 ? 'short' : undefined,
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    clock = new Date(t).toISOString().slice(11, 16) + ' UTC'
  }
  return `resetare ${clock} (în ${rel})`
}

function advice(worst: number): { text: string; color: string } {
  if (worst >= 90) return { text: 'Oprește-te sau doar sarcini foarte mici', color: 'red' }
  if (worst >= 75) return { text: 'Cereri scurte și precise', color: 'yellow' }
  if (worst >= 50) return { text: 'Ritm moderat', color: 'yellow' }
  return { text: 'Spațiu din belșug', color: 'green' }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    await update($, snap, () => null)
    const u = await $.session.usage()
    await update($, snap, () => toSnap(u))
    return r
  })

  on('session.measure', async ($, e, next) => {
    const s = toSnap(e)
    await update($, snap, () => s)

    const worst = Math.max(0, ...s.limits.map(l => l.percentUsed))
    const level = worst >= 95 ? 95 : worst >= 80 ? 80 : 0
    const before = await read($, warned)
    if (level > before) {
      $.ui.toast(`Atenție: ai folosit ${worst}% din limită. ${advice(worst).text}.`)
    }
    if (level !== before) await update($, warned, () => level)

    const short = s.limits.map(l => `${NAMES[l.kind] ?? l.kind} ${Math.round(100 - l.percentUsed)}% rămas`).join(' · ')
    $.ui.status(short || undefined)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const s = await read($, snap)
    if (e.props.hasSurvey || s === null) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const now = await $.clock.now()

    if (s.limits.length === 0) {
      return (
        <Box>
          <Text dimColor>
            Buget: încă nicio citire a limitelor (apare după primul răspuns)
            {s.contextPercent !== undefined ? ` · context ${s.contextPercent}%` : ''}
          </Text>
        </Box>
      )
    }

    const worst = Math.max(...s.limits.map(l => l.percentUsed))
    const a = advice(worst)

    return (
      <Box flexDirection="column">
        {s.limits.map(l => {
          const left = Math.max(0, Math.round((100 - l.percentUsed) * 10) / 10)
          const color = advice(l.percentUsed).color
          return (
            <Text key={l.kind}>
              <Text bold>{NAMES[l.kind] ?? l.kind}: </Text>
              <Text color={color}>{left}% rămas</Text>
              <Text dimColor> ({l.percentUsed}% folosit) · {until(l.resetsAt, now)}</Text>
            </Text>
          )
        })}
        <Text>
          <Text color={a.color}>● {a.text}</Text>
          <Text dimColor>
            {s.contextPercent !== undefined ? ` · context conversație ${s.contextPercent}%` : ''}
          </Text>
        </Text>
      </Box>
    )
  })
}
