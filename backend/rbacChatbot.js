import { Arena, Booking, Equipment, Expense, SlotHold, User } from './models.js'
import {
  getNowIST,
  getRollingScheduleDays,
  isSlotExpired,
} from './timeUtils.js'

const BLOCKED_KEYWORDS_REGEX =
  /\b(revenue|profit|profits|net\s+(?:profit|profits|income|earnings|revenue|margin|worth|loss|balance|total)|expense|expenses|cost|costs|income|earnings|salary|salaries|margin|user|users|member|members|player|players|customer|customers|email|emails|password|passwords|all\s+bookings|other\s+bookings|everyone(?:'s)?\s+bookings|who\s+booked|all\s+payments|everyone(?:'s)?\s+payments|club\s+payments|payment\s+breakdown|admin|admins|ledger|financial|financials)\b/i

const PAYMENT_KEYWORDS_REGEX =
  /\b(payment|payments|pay|upi|card|cash|counter|checkout|method|methods)\b/i

const EQUIPMENT_KEYWORDS_REGEX =
  /\b(equipment|gear|rental|rentals|rent|addon|addons|paddle|paddles|bib|bibs|kit|kits|ball|balls|stumps|bat|bats|racket|rackets)\b/i

function getLiveScheduleDays() {
  return getRollingScheduleDays(5).map((d) => ({
    ...d,
    shortLabel: `${d.shortDay} (${d.shortDate})`,
  }))
}

const MONTH_NAME_TO_INDEX = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
}

const WEEKDAY_TOKEN_TO_DOW = [
  { regex: /\b(sun|sunday)\b/i, dow: 0 },
  { regex: /\b(mon|monday)\b/i, dow: 1 },
  { regex: /\b(tue|tues|tuesday)\b/i, dow: 2 },
  { regex: /\b(wed|wednesday)\b/i, dow: 3 },
  { regex: /\b(thu|thur|thurs|thursday)\b/i, dow: 4 },
  { regex: /\b(fri|friday)\b/i, dow: 5 },
  { regex: /\b(sat|saturday)\b/i, dow: 6 },
]

const OPENING_HOUR = 6
const CLOSING_HOUR = 22
const ALL_OPERATING_HOURS = Array.from(
  { length: CLOSING_HOUR - OPENING_HOUR },
  (_, idx) => OPENING_HOUR + idx
)

const TYPO_ALIASES = {
  comfirm: 'confirm',
  confrm: 'confirm',
  confrim: 'confirm',
  confim: 'confirm',
  comfirmed: 'confirmed',
  confrmed: 'confirmed',
  confrimed: 'confirmed',
  approv: 'approve',
  aprove: 'approve',
  aproved: 'approved',
  bookinbg: 'booking',
  bokking: 'booking',
  bookng: 'booking',
  boook: 'book',
  bookinbgs: 'bookings',
  bokkings: 'bookings',
  bookins: 'bookings',
  resrvation: 'reservation',
  reservtion: 'reservation',
  reservetion: 'reservation',
  cancle: 'cancel',
  cancl: 'cancel',
  cancell: 'cancel',
  cancelation: 'cancellation',
  equipmnt: 'equipment',
  eqipment: 'equipment',
  equpment: 'equipment',
  eqipmnt: 'equipment',
  avaiable: 'available',
  avalable: 'available',
  availabe: 'available',
  availble: 'available',
  avalible: 'available',
  availabilty: 'availability',
  paymnt: 'payment',
  paymet: 'payment',
  pyment: 'payment',
  payemnt: 'payment',
  paymant: 'payment',
  pendng: 'pending',
  pnding: 'pending',
  futball: 'football',
  footbal: 'football',
  fotball: 'football',
  pikleball: 'pickleball',
  picklball: 'pickleball',
  pickelball: 'pickleball',
  criket: 'cricket',
  crickett: 'cricket',
  revnue: 'revenue',
  revenu: 'revenue',
  reveune: 'revenue',
  expence: 'expenses',
  expences: 'expenses',
  expnse: 'expenses',
  expnses: 'expenses',
  proft: 'profit',
  profitt: 'profit',
}

const DOMAIN_VOCAB = [
  'confirm',
  'confirmed',
  'booking',
  'bookings',
  'cancel',
  'cancelled',
  'equipment',
  'available',
  'availability',
  'payment',
  'pending',
  'schedule',
  'football',
  'pickleball',
  'cricket',
  'revenue',
  'profit',
  'expenses',
]

const NO_DB_MATCH_REPLY =
  'I can only answer questions backed by live ReserveArena database collections (Arenas, Equipment, Slots, Bookings, and—for Owner Admin—Revenue & Expenses).'

function editDistance(a, b) {
  const m = a.length
  const n = b.length
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i += 1) dp[i][0] = i
  for (let j = 0; j <= n; j += 1) dp[0][j] = j
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      )
    }
  }
  return dp[m][n]
}

function normalizePromptTypos(rawText) {
  return String(rawText || '')
    .toLowerCase()
    .replace(/\b[a-z]+\b/g, (token) => {
      if (TYPO_ALIASES[token]) return TYPO_ALIASES[token]
      if (token.length < 5 || DOMAIN_VOCAB.includes(token)) return token

      const maxDist = token.length >= 7 ? 2 : 1
      let bestMatch = null
      let bestDist = Infinity
      for (const word of DOMAIN_VOCAB) {
        if (Math.abs(word.length - token.length) > maxDist) continue
        if (word[0] !== token[0]) continue
        const dist = editDistance(token, word)
        if (dist <= maxDist && dist < bestDist) {
          bestDist = dist
          bestMatch = word
        }
      }
      return bestMatch || token
    })
}

function formatINR(value) {
  const num = Number(value || 0)
  const prefix = num < 0 ? '-' : ''
  return `${prefix}₹${Math.abs(num).toLocaleString('en-IN')}`
}

function formatHourLabel(hour24) {
  const normalized = ((Number(hour24) % 24) + 24) % 24
  const period = normalized >= 12 ? 'PM' : 'AM'
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12
  return `${String(hour12).padStart(2, '0')}:00 ${period}`
}

function formatHourRange(hour24) {
  return `${formatHourLabel(hour24)} - ${formatHourLabel(hour24 + 1)}`
}

function parseClockLabelToHour24(label) {
  const match = /^(\d{1,2})(?::00)?\s*(am|pm)$/i.exec(String(label || '').trim())
  if (!match) return null
  let h = Number(match[1])
  const meridiem = match[2].toUpperCase()
  if (meridiem === 'AM' && h === 12) h = 0
  if (meridiem === 'PM' && h !== 12) h += 12
  return h
}

function formatNiceDate(rawDate) {
  const str = String(rawDate || '').trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str)
  if (!match) return str
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  )
  return date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatMongoValue(val) {
  if (val instanceof RegExp) return val.toString()
  if (Array.isArray(val)) return `[${val.map(formatMongoValue).join(', ')}]`
  if (val && typeof val === 'object') {
    const entries = Object.entries(val).map(
      ([k, v]) => `${k}: ${formatMongoValue(v)}`
    )
    return `{ ${entries.join(', ')} }`
  }
  return JSON.stringify(val)
}

function formatMongoQuery(collection, op, filter = {}, projection = null, sort = null) {
  const args = [formatMongoValue(filter)]
  if (projection) args.push(formatMongoValue(projection))
  let stmt = `${collection}.${op}(${args.join(', ')})`
  if (sort) stmt += `.sort(${formatMongoValue(sort)})`
  return stmt
}

function extractBookingLockedHours(booking) {
  const locked = new Set()
  const entries = []
  if (Array.isArray(booking.slots) && booking.slots.length > 0) {
    entries.push(...booking.slots)
  }
  if (booking.slot) {
    entries.push(booking.slot)
  }

  for (const rawEntry of entries) {
    const parts = String(rawEntry || '')
      .split('-')
      .map((s) => s.trim())
      .filter(Boolean)
    if (parts.length === 0) continue

    const startH = parseClockLabelToHour24(parts[0])
    if (startH === null) continue

    if (parts.length >= 2) {
      const parsedEnd = parseClockLabelToHour24(parts[1])
      const endH =
        parsedEnd !== null && parsedEnd > startH ? parsedEnd : startH + 1
      for (let h = startH; h < endH; h += 1) {
        locked.add(h)
      }
    } else {
      const dur = Math.max(1, Number(booking.durationHours || 1))
      for (let idx = 0; idx < dur; idx += 1) {
        locked.add(startH + idx)
      }
    }
  }
  return locked
}

function matchArenasFromPrompt(q, liveArenas) {
  const explicitMatches = liveArenas.filter((arena) => {
    const sport = String(arena.sport || '').toLowerCase()
    const name = String(arena.name || '').toLowerCase()
    if (sport && new RegExp(`\\b${sport}\\b`, 'i').test(q)) return true
    if (name && q.includes(name)) return true
    if (sport === 'football' && /\bsoccer\b/i.test(q)) return true
    return false
  })

  if (explicitMatches.length > 0) return explicitMatches

  const broadQuery = /\b(all|arenas|turfs|courts|rates|prices|pricing)\b/i.test(q)
  const targetedIntent =
    /\b(book|reserve|slot|slots|hour|hours|hr|hrs|open|free|available|availability|play)\b/i.test(
      q
    )

  if (!broadQuery && targetedIntent) {
    const nounMatches = liveArenas.filter((arena) => {
      const words = `${arena.name} ${arena.sport}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !['green', 'bright', 'blue', 'indoor', 'box'].includes(w))
      return words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(q))
    })
    if (nounMatches.length === 1) return nounMatches
  }

  return null
}

function extractTimeEntity(q) {
  const match = /\b(1[0-2]|0?[1-9])(?::00)?\s*(am|pm)\b/i.exec(q)
  if (match) {
    let hour24 = Number(match[1])
    const meridiem = match[2].toUpperCase()
    if (meridiem === 'AM' && hour24 === 12) hour24 = 0
    if (meridiem === 'PM' && hour24 !== 12) hour24 += 12

    const startLabel = formatHourLabel(hour24)
    const noLeadingZero = startLabel.replace(/^0/, '')
    return {
      type: 'exact',
      outOfHours: hour24 < OPENING_HOUR || hour24 >= CLOSING_HOUR,
      hour24,
      startLabel,
      rangeLabel: formatHourRange(hour24),
      slotRegex: new RegExp(`^(?:${startLabel}|${noLeadingZero})`, 'i'),
      isPeak: hour24 >= 19,
    }
  }

  if (/\b(peak|evening|night)\b/i.test(q)) {
    return {
      type: 'window',
      label: 'Evening Peak (07:00 PM - 10:00 PM)',
      hours24: [19, 20, 21],
      isPeak: true,
    }
  }
  if (/\bmorning\b/i.test(q)) {
    return {
      type: 'window',
      label: 'Morning (06:00 AM - 12:00 PM)',
      hours24: [6, 7, 8, 9, 10, 11],
      isPeak: false,
    }
  }
  if (/\bafternoon\b/i.test(q)) {
    return {
      type: 'window',
      label: 'Afternoon (12:00 PM - 07:00 PM)',
      hours24: [12, 13, 14, 15, 16, 17, 18],
      isPeak: false,
    }
  }
  return null
}

function extractDateEntity(q) {
  const liveDays = getLiveScheduleDays()
  const nowIST = getNowIST()

  const isoMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(q)
  if (isoMatch) {
    const known = liveDays.find((d) => d.key === isoMatch[1])
    return (
      known || {
        key: isoMatch[1],
        shortDay: formatNiceDate(isoMatch[1]),
        shortLabel: formatNiceDate(isoMatch[1]),
      }
    )
  }

  if (/\b(today|tonight)\b/i.test(q)) return liveDays[0]
  if (/\b(tomorrow|tmrw|tommorow)\b/i.test(q)) return liveDays[1]

  const dayMonthMatch =
    /\b(\d{1,2})\s*(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b/i.exec(
      q
    ) ||
    /\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s*(\d{1,2})\b/i.exec(
      q
    )
  if (dayMonthMatch) {
    const firstIsNum = /^\d+$/.test(dayMonthMatch[1])
    const dayNum = Number(firstIsNum ? dayMonthMatch[1] : dayMonthMatch[2])
    const monthName = String(
      firstIsNum ? dayMonthMatch[2] : dayMonthMatch[1]
    ).toLowerCase()
    const monthNum = MONTH_NAME_TO_INDEX[monthName]
    if (monthNum && dayNum >= 1 && dayNum <= 31) {
      const targetKey = `${nowIST.year}-${String(monthNum).padStart(2, '0')}-${String(
        dayNum
      ).padStart(2, '0')}`
      const known = liveDays.find((d) => d.key === targetKey)
      return (
        known || {
          key: targetKey,
          shortDay: formatNiceDate(targetKey),
          shortLabel: formatNiceDate(targetKey),
        }
      )
    }
  }

  for (const entry of WEEKDAY_TOKEN_TO_DOW) {
    if (entry.regex.test(q)) {
      const rollingMatch = liveDays.find((d) => {
        const dt = new Date(`${d.key}T00:00:00Z`)
        return dt.getUTCDay() === entry.dow
      })
      if (rollingMatch) return rollingMatch

      // Fallback to next upcoming occurrence of that weekday in IST
      const todayDow = new Date(`${nowIST.dateStr}T00:00:00Z`).getUTCDay()
      const delta = (entry.dow - todayDow + 7) % 7
      const futureDt = new Date(
        Date.UTC(nowIST.year, nowIST.month - 1, nowIST.day + delta)
      )
      const futureKey = futureDt.toISOString().slice(0, 10)
      return {
        key: futureKey,
        shortDay: formatNiceDate(futureKey),
        shortLabel: formatNiceDate(futureKey),
      }
    }
  }

  return null
}

function extractHoursCount(q) {
  const match = /\b(\d+)\s*(hour|hours|hr|hrs)\b/i.exec(q)
  if (!match) return null
  const hrs = Number(match[1])
  return Number.isFinite(hrs) && hrs > 0 ? Math.min(24, hrs) : null
}

function extractStatusEntity(q) {
  const hasConfirmed = /\bconfirmed\b/i.test(q)
  const hasPending = /\bpending\b/i.test(q)
  const hasCancelled = /\bcancelled\b/i.test(q)
  const count = Number(hasConfirmed) + Number(hasPending) + Number(hasCancelled)
  if (count !== 1) return null
  if (hasConfirmed) return 'confirmed'
  if (hasPending) return 'pending'
  return 'cancelled'
}

function extractEntities(q, liveArenas) {
  const matchedArenas = matchArenasFromPrompt(q, liveArenas)
  const arenaFilter = !matchedArenas
    ? {}
    : matchedArenas.length === 1
    ? { sport: matchedArenas[0].sport }
    : { id: { $in: matchedArenas.map((a) => a.id) } }

  return {
    matchedArenas,
    arenaFilter,
    dateFilter: extractDateEntity(q),
    timeFilter: extractTimeEntity(q),
    hoursCount: extractHoursCount(q),
    statusFilter: extractStatusEntity(q),
    isPaymentQuery: PAYMENT_KEYWORDS_REGEX.test(q),
  }
}

function buildResponse({
  reply,
  query,
  blocked = false,
  summary = null,
  items = null,
  action = null,
}) {
  return {
    reply,
    ...(summary ? { summary } : {}),
    ...(Array.isArray(items) ? { items } : {}),
    ...(action ? { action } : {}),
    query_executed: query,
    sql_query: query,
    blocked,
  }
}

async function queryArenaAvailabilityAndQuotes({ entities, q }) {
  const {
    matchedArenas,
    arenaFilter,
    dateFilter,
    timeFilter,
    hoursCount,
    isPaymentQuery,
  } = entities

  if (timeFilter?.outOfHours) {
    const qStr = formatMongoQuery('Arena', 'find', arenaFilter, {
      _id: 0,
      id: 1,
      name: 1,
      sport: 1,
    })
    return buildResponse({
      query: qStr,
      summary: {
        title: `${timeFilter.startLabel} is Outside Club Hours`,
        subtitle: 'Open Daily 06:00 AM – 10:00 PM (last slot starts 09:00 PM)',
      },
      reply: `ReserveArena operates daily from 06:00 AM to 10:00 PM. ${timeFilter.startLabel} is outside operating hours.`,
    })
  }

  const arenaProj = {
    _id: 0,
    id: 1,
    name: 1,
    sport: 1,
    base_rate: 1,
    peak_rate: 1,
    rating: 1,
  }
  const arenaQueryStr = formatMongoQuery('Arena', 'find', arenaFilter, arenaProj, {
    id: 1,
  })
  const arenas = await Arena.find(arenaFilter, arenaProj).sort({ id: 1 }).lean()

  if (arenas.length === 0) {
    return buildResponse({
      query: arenaQueryStr,
      reply: 'The arenas collection currently has 0 matching facilities.',
    })
  }

  const asksRatesOnly =
    !timeFilter &&
    !dateFilter &&
    !hoursCount &&
    !isPaymentQuery &&
    !/\b(book|reserve|slot|slots|open|free|available|availability|play)\b/i.test(q)

  if (asksRatesOnly) {
    const lines = arenas.map(
      (r) =>
        `• ${r.name} (${r.sport}) — Standard: ${formatINR(r.base_rate)}/hr · Peak: ${formatINR(
          r.peak_rate
        )}/hr · ★${r.rating}`
    )
    return buildResponse({
      query: arenaQueryStr,
      summary: {
        title:
          arenas.length === 1
            ? `${arenas[0].name} (${arenas[0].sport})`
            : 'ReserveArena Facilities & Turf Rates',
        subtitle: `${arenas.length} live arena(s) from MongoDB · Standard & Peak rates`,
      },
      items: arenas.map((r) => ({
        type: 'arena',
        title: r.name,
        sport: r.sport,
        baseRate: Number(r.base_rate || 0),
        peakRate: Number(r.peak_rate || 0),
        rating: r.rating,
        unit: 'per hour',
      })),
      reply: `Live ReserveArena Rates:\n${lines.join('\n')}`,
    })
  }

  const liveScheduleDays = getLiveScheduleDays()
  const nowIST = getNowIST()
  const arenaIds = arenas.map((a) => a.id)
  const targetDays = dateFilter ? [dateFilter] : liveScheduleDays
  const dateKeys = targetDays.map((d) => d.key)

  const lockFilter = {
    ...(arenaIds.length === 1
      ? { arena_id: arenaIds[0] }
      : { arena_id: { $in: arenaIds } }),
    ...(dateFilter ? { date: dateFilter.key } : { date: { $in: dateKeys } }),
    status: { $in: ['pending', 'confirmed', 'Pending', 'Confirmed'] },
  }
  const lockProj = {
    _id: 0,
    arena_id: 1,
    arena_name: 1,
    date: 1,
    slot: 1,
    slots: 1,
    durationHours: 1,
    status: 1,
  }
  const lockQueryStr = formatMongoQuery(
    'Booking',
    'find',
    {
      ...(arenaIds.length === 1
        ? { arena_id: arenaIds[0] }
        : { arena_id: { $in: arenaIds } }),
      ...(dateFilter ? { date: dateFilter.key } : {}),
      ...(timeFilter?.slotRegex ? { slot: timeFilter.slotRegex } : {}),
      status: { $in: ['pending', 'confirmed'] },
    },
    lockProj,
    { date: 1, slot: 1 }
  )

  const queriesToRun = [Booking.find(lockFilter, lockProj).sort({ date: 1, slot: 1 }).lean()]
  if (isPaymentQuery) {
    queriesToRun.push(Booking.distinct('paymentMethod'))
  }

  const [lockedRows, distinctPaymentMethods] = await Promise.all(queriesToRun)
  const queryParts = [arenaQueryStr, lockQueryStr]
  if (isPaymentQuery) {
    queryParts.push("Booking.distinct('paymentMethod')")
  }
  const fullQuery = queryParts.join('; ')

  const lockStatusMap = new Map()
  for (const row of lockedRows) {
    const status = String(row.status || 'pending').toLowerCase()
    const hours = extractBookingLockedHours(row)
    for (const h of hours) {
      const key = `${row.arena_id}__${row.date}__${h}`
      const existing = lockStatusMap.get(key)
      if (!existing || status === 'confirmed') {
        lockStatusMap.set(key, status)
      }
    }
  }

  const liveMethodsList = Array.isArray(distinctPaymentMethods)
    ? distinctPaymentMethods.map((m) => String(m || '').trim()).filter(Boolean)
    : []

  if (timeFilter?.type === 'exact') {
    const targetHour = timeFilter.hour24
    const items = []
    const lines = []
    let totalOpenCount = 0
    const totalChecks = arenas.length * targetDays.length
    let firstOpenArena = null

    for (const arena of arenas) {
      const hourlyRate = timeFilter.isPeak
        ? Number(arena.peak_rate || 0)
        : Number(arena.base_rate || 0)
      const rateTag = `${formatINR(hourlyRate)}/hr ${
        timeFilter.isPeak ? 'Peak' : 'Standard'
      }`
      const quoteNote = hoursCount
        ? ` · ${hoursCount}h est: ${formatINR(hourlyRate * hoursCount)}`
        : ''

      const openDays = []
      const bookedDays = []
      const expiredDays = []
      const targetSlotRange = `${formatHourLabel(targetHour)} - ${formatHourLabel(
        targetHour + 1
      )}`
      for (const day of targetDays) {
        const lock = lockStatusMap.get(`${arena.id}__${day.key}__${targetHour}`)
        const expired = isSlotExpired(day.key, targetSlotRange, nowIST)
        if (lock) {
          bookedDays.push({ label: day.shortLabel, status: lock.toUpperCase() })
        } else if (expired) {
          expiredDays.push(day.shortLabel)
        } else {
          openDays.push(day.shortLabel)
        }
      }

      totalOpenCount += openDays.length
      if (!firstOpenArena && openDays.length > 0) {
        firstOpenArena = arena
      }

      const statusBadge =
        openDays.length === 0
          ? bookedDays.length > 0
            ? bookedDays[0].status === 'PENDING'
              ? 'PENDING'
              : 'BOOKED'
            : 'CLOSED'
          : targetDays.length === 1
          ? 'OPEN'
          : `${openDays.length}/${targetDays.length} OPEN`

      items.push({
        type: 'availability',
        arenaId: arena.id,
        arenaName: arena.name,
        sport: arena.sport,
        rateLabel: `${rateTag}${quoteNote}`,
        timeLabel: timeFilter.rangeLabel,
        statusBadge,
        isOpen: openDays.length > 0,
        openText:
          openDays.length > 0
            ? `Open: ${openDays.join(', ')}`
            : expiredDays.length === targetDays.length
            ? `Time has passed on ${expiredDays.join(', ')} (Closed)`
            : `No open ${timeFilter.startLabel} slots`,
        bookedText: [
          bookedDays.length > 0
            ? `Held: ${bookedDays.map((b) => `${b.label} (${b.status})`).join(', ')}`
            : '',
          expiredDays.length > 0 && bookedDays.length === 0 && openDays.length > 0
            ? `Passed: ${expiredDays.join(', ')}`
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
      })

      lines.push(
        `• ${arena.name} (${rateTag}${quoteNote}): ${
          openDays.length > 0
            ? `OPEN on ${openDays.join(', ')}`
            : expiredDays.length === targetDays.length
            ? `CLOSED (time passed on ${expiredDays.join(', ')})`
            : 'BOOKED'
        }${
          bookedDays.length > 0
            ? ` | Held: ${bookedDays.map((b) => `${b.label} [${b.status}]`).join(', ')}`
            : ''
        }`
      )
    }

    const ctaArena = firstOpenArena || arenas[0]
    const primaryRate = timeFilter.isPeak
      ? Number(ctaArena.peak_rate || 0)
      : Number(ctaArena.base_rate || 0)

    if (arenas.length === 1 && targetDays.length === 1 && totalOpenCount === 0) {
      const onlyDay = targetDays[0]
      const periodHours = ALL_OPERATING_HOURS.filter((h) =>
        timeFilter.isPeak ? h >= 19 : h < 12
      )
      const isHourAvailable = (h) =>
        !lockStatusMap.get(`${ctaArena.id}__${onlyDay.key}__${h}`) &&
        !isSlotExpired(onlyDay.key, `${formatHourLabel(h)} - ${formatHourLabel(h + 1)}`, nowIST)
      const fallbackHours = periodHours.some(isHourAvailable)
        ? periodHours
        : ALL_OPERATING_HOURS
      const openAlt = fallbackHours.filter(isHourAvailable)
      if (openAlt.length > 0) {
        const preview = openAlt.slice(0, 6).map(formatHourLabel)
        items.push({
          type: 'metric',
          label: `Other Open ${ctaArena.sport} Slots (${onlyDay.shortLabel})`,
          note: `${preview.join(', ')}${
            openAlt.length > 6 ? ` +${openAlt.length - 6} more` : ''
          }`,
          value: `${openAlt.length} Open`,
          tone: 'emerald',
        })
        lines.push(`• Other open slots on ${onlyDay.shortLabel}: ${preview.join(', ')}`)
      }
    }

    if (isPaymentQuery) {
      const totalEstimate = hoursCount ? primaryRate * hoursCount : primaryRate
      items.push(
        {
          type: 'metric',
          label: hoursCount
            ? `Verified Total (${hoursCount} Hr${hoursCount === 1 ? '' : 's'} · ${
                timeFilter.isPeak ? 'Peak Rate' : 'Standard Rate'
              })`
            : `Verified Rate (${
                timeFilter.isPeak ? 'Peak Rate' : 'Standard Rate'
              } from Live Arena DB)`,
          note: `${ctaArena.name} · ${timeFilter.rangeLabel}`,
          value: hoursCount ? formatINR(totalEstimate) : `${formatINR(primaryRate)}/hr`,
          tone: timeFilter.isPeak ? 'amber' : 'emerald',
        },
        {
          type: 'metric',
          label: 'Live DB Payment Methods',
          note:
            liveMethodsList.length > 0
              ? `Recorded in MongoDB: ${liveMethodsList.join(' · ')}`
              : '0 recorded payment methods in MongoDB yet (selectable at Checkout)',
          value: liveMethodsList.length > 0 ? `${liveMethodsList.length} Active` : 'Checkout',
          tone: 'emerald',
        }
      )
      lines.push(
        `• Verified Rate: ${formatINR(primaryRate)}/hr (${
          timeFilter.isPeak ? 'Peak' : 'Standard'
        })`,
        `• Live DB Payment Methods: ${liveMethodsList.join(' · ') || 'Selectable at Checkout'}`
      )
    }

    const scopeLabel =
      targetDays.length === 1
        ? targetDays[0].shortLabel
        : `${liveScheduleDays[0].shortLabel} – ${
            liveScheduleDays[liveScheduleDays.length - 1].shortLabel
          }`
    const titlePrefix = isPaymentQuery
      ? `Booking & Payment Ready · ${arenas.length === 1 ? ctaArena.name : timeFilter.rangeLabel}`
      : arenas.length === 1
      ? `${arenas[0].name} · ${timeFilter.rangeLabel}`
      : `${timeFilter.rangeLabel} Availability (${scopeLabel})`

    return buildResponse({
      query: fullQuery,
      summary: {
        title: titlePrefix,
        subtitle: isPaymentQuery
          ? `${timeFilter.rangeLabel} · ${formatINR(primaryRate)}/hr ${
              timeFilter.isPeak ? 'Peak' : 'Standard'
            } · ${totalOpenCount}/${totalChecks} OPEN`
          : totalOpenCount > 0
          ? `${totalOpenCount} of ${totalChecks} slot(s) OPEN · ${
              timeFilter.isPeak ? 'Peak Rates' : 'Standard Rates'
            }`
          : items.length > 0 && items.every((i) => i.statusBadge === 'CLOSED')
          ? 'Requested slot(s) have already passed (Closed)'
          : `All ${totalChecks} requested slot(s) currently held`,
      },
      items,
      action: {
        type: 'OPEN_SCHEDULE',
        arenaId: ctaArena.id,
        sport: ctaArena.sport,
        arenaName: ctaArena.name,
        preselectSlot: timeFilter.rangeLabel,
        preselectDate: dateFilter?.key || null,
        label: isPaymentQuery
          ? `Proceed to Book & Pay for ${timeFilter.startLabel} ${ctaArena.sport} →`
          : totalOpenCount > 0
          ? `Book ${timeFilter.startLabel} ${
              arenas.length === 1 ? ctaArena.sport : ''
            } Slot on Schedule →`.replace(/\s+/g, ' ')
          : `View ${arenas.length === 1 ? ctaArena.sport : 'Live'} Schedule →`,
      },
      reply: `${titlePrefix}:\n${lines.join('\n')}`,
    })
  }

  const hoursToCheck = timeFilter?.hours24 || ALL_OPERATING_HOURS
  const items = []
  const lines = []
  let grandOpenSlots = 0
  let firstOpenArena = null

  if (arenas.length === 1 && !timeFilter && !dateFilter) {
    const arena = arenas[0]
    const baseRate = Number(arena.base_rate || 0)
    const peakRate = Number(arena.peak_rate || 0)
    let totalPossible = 0
    let openTotal = 0
    for (const day of targetDays) {
      for (const h of ALL_OPERATING_HOURS) {
        const range = `${formatHourLabel(h)} - ${formatHourLabel(h + 1)}`
        if (isSlotExpired(day.key, range, nowIST)) continue
        totalPossible += 1
        if (!lockStatusMap.get(`${arena.id}__${day.key}__${h}`)) {
          openTotal += 1
        }
      }
    }

    items.push({
      type: 'arena',
      title: arena.name,
      sport: arena.sport,
      baseRate,
      peakRate,
      rating: arena.rating,
      unit: 'per hour',
    })
    lines.push(
      `${arena.name} (${arena.sport} · ★${arena.rating}):`,
      `• Standard Rate: ${formatINR(baseRate)}/hr · Peak Rate: ${formatINR(peakRate)}/hr`
    )

    if (hoursCount) {
      const stdTotal = hoursCount * baseRate
      const peakTotal = hoursCount * peakRate
      items.push(
        {
          type: 'metric',
          label: `${hoursCount} Hour${hoursCount === 1 ? '' : 's'} · Standard Rate`,
          note: `${hoursCount} × ${formatINR(baseRate)}/hr (06:00 AM – 07:00 PM)`,
          value: formatINR(stdTotal),
          tone: 'emerald',
        },
        {
          type: 'metric',
          label: `${hoursCount} Hour${hoursCount === 1 ? '' : 's'} · Peak Rate`,
          note: `${hoursCount} × ${formatINR(peakRate)}/hr (07:00 PM – 10:00 PM)`,
          value: formatINR(peakTotal),
          tone: 'amber',
        }
      )
      lines.push(
        `• ${hoursCount}-Hour Standard Total: ${formatINR(stdTotal)}`,
        `• ${hoursCount}-Hour Peak Total: ${formatINR(peakTotal)}`
      )
    }

    items.push({
      type: 'metric',
      label: 'Live Weekly Availability',
      note: `${lockedRows.length} held booking(s) in MongoDB`,
      value: `${openTotal}/${totalPossible} Open`,
      tone: openTotal > 0 ? 'emerald' : 'rose',
    })
    lines.push(
      `• Live Availability: ${openTotal} of ${totalPossible} weekly hourly slots open (${lockedRows.length} held)`
    )

    if (isPaymentQuery) {
      items.push({
        type: 'metric',
        label: 'Live DB Payment Methods',
        note:
          liveMethodsList.length > 0
            ? `Recorded in MongoDB: ${liveMethodsList.join(' · ')}`
            : 'Selectable during Checkout',
        value: liveMethodsList.length > 0 ? `${liveMethodsList.length} Active` : 'Checkout',
        tone: 'emerald',
      })
    }

    const summary = isPaymentQuery
      ? {
          title: `Booking & Payment Ready · ${arena.name}`,
          subtitle: hoursCount
            ? `${hoursCount}h Est: ${formatINR(hoursCount * baseRate)} Std / ${formatINR(
                hoursCount * peakRate
              )} Peak · ${openTotal}/${totalPossible} open`
            : `Standard: ${formatINR(baseRate)}/hr · Peak: ${formatINR(peakRate)}/hr`,
        }
      : hoursCount
      ? {
          title: `${arena.name} — ${hoursCount}-Hour Quote`,
          subtitle: `Standard: ${formatINR(hoursCount * baseRate)} · Peak: ${formatINR(
            hoursCount * peakRate
          )} · ${openTotal}/${totalPossible} slots open`,
        }
      : {
          title: `${arena.name} (${arena.sport})`,
          subtitle: `Standard: ${formatINR(baseRate)}/hr · Peak: ${formatINR(
            peakRate
          )}/hr · ${openTotal}/${totalPossible} slots open`,
        }

    return buildResponse({
      query: fullQuery,
      summary,
      items,
      action: {
        type: 'OPEN_SCHEDULE',
        arenaId: arena.id,
        sport: arena.sport,
        arenaName: arena.name,
        label: isPaymentQuery
          ? `Proceed to Book & Pay for ${arena.sport} →`
          : `Select ${arena.sport} Slots on Schedule →`,
      },
      reply: lines.join('\n'),
    })
  }

  const windowLabel = timeFilter?.label || 'All Day (06:00 AM - 10:00 PM)'
  for (const arena of arenas) {
    const rate =
      timeFilter?.isPeak === true
        ? Number(arena.peak_rate || 0)
        : Number(arena.base_rate || 0)
    const rateDesc =
      timeFilter?.isPeak === true
        ? `${formatINR(arena.peak_rate)}/hr Peak`
        : timeFilter?.isPeak === false
        ? `${formatINR(arena.base_rate)}/hr Standard`
        : `${formatINR(arena.base_rate)} base / ${formatINR(arena.peak_rate)} peak`

    let arenaOpenCount = 0
    let arenaCheckableCount = 0
    const dayHighlights = []
    const heldHighlights = []

    for (const day of targetDays) {
      const openHours = []
      const heldHours = []
      let dayCheckable = 0
      for (const h of hoursToCheck) {
        const slotRange = `${formatHourLabel(h)} - ${formatHourLabel(h + 1)}`
        if (lockStatusMap.get(`${arena.id}__${day.key}__${h}`)) {
          dayCheckable += 1
          heldHours.push(formatHourLabel(h))
        } else if (!isSlotExpired(day.key, slotRange, nowIST)) {
          dayCheckable += 1
          openHours.push(formatHourLabel(h))
        }
      }
      arenaOpenCount += openHours.length
      arenaCheckableCount += dayCheckable
      if (targetDays.length === 1) {
        if (openHours.length > 0) {
          dayHighlights.push(
            `${openHours.slice(0, 6).join(', ')}${
              openHours.length > 6 ? ` (+${openHours.length - 6} more)` : ''
            }`
          )
        }
        if (heldHours.length > 0) {
          heldHighlights.push(heldHours.join(', '))
        }
      } else if (openHours.length > 0) {
        dayHighlights.push(`${day.shortDay} (${openHours.length}/${dayCheckable || hoursToCheck.length})`)
      }
    }

    grandOpenSlots += arenaOpenCount
    if (!firstOpenArena && arenaOpenCount > 0) {
      firstOpenArena = arena
    }

    const totalPossible = arenaCheckableCount || targetDays.length * hoursToCheck.length
    items.push({
      type: 'availability',
      arenaId: arena.id,
      arenaName: arena.name,
      sport: arena.sport,
      rateLabel: `${rateDesc}${
        hoursCount ? ` · ${hoursCount}h est: ${formatINR(rate * hoursCount)}` : ''
      }`,
      timeLabel: windowLabel,
      statusBadge: arenaOpenCount > 0 ? `${arenaOpenCount}/${totalPossible} OPEN` : 'FULL',
      isOpen: arenaOpenCount > 0,
      openText:
        dayHighlights.length > 0
          ? `Open: ${dayHighlights.join(', ')}`
          : 'No open slots in this window',
      bookedText: heldHighlights.length > 0 ? `Held: ${heldHighlights.join(', ')}` : '',
    })

    lines.push(
      `• ${arena.name} (${rateDesc}): ${arenaOpenCount}/${totalPossible} open (${
        dayHighlights.join(', ') || 'None'
      })`
    )
  }

  const ctaArena = firstOpenArena || arenas[0]
  const scopeTitle =
    targetDays.length === 1
      ? `${targetDays[0].shortLabel} · ${windowLabel}`
      : `${windowLabel} (${liveScheduleDays[0].shortLabel} – ${
          liveScheduleDays[liveScheduleDays.length - 1].shortLabel
        })`

  return buildResponse({
    query: fullQuery,
    summary: {
      title:
        matchedArenas?.length === 1 ? `${arenas[0].name} — ${scopeTitle}` : scopeTitle,
      subtitle: `${grandOpenSlots} open hourly slot(s) found across ${arenas.length} arena(s)`,
    },
    items,
    action: {
      type: 'OPEN_SCHEDULE',
      arenaId: ctaArena.id,
      sport: ctaArena.sport,
      arenaName: ctaArena.name,
      label: isPaymentQuery
        ? `Proceed to Book & Pay for ${ctaArena.sport} →`
        : `Select ${ctaArena.sport} Slots on Schedule →`,
    },
    reply: `${scopeTitle}:\n${lines.join('\n')}`,
  })
}

async function handleBookingStatusOrConfirmQuery({ q, user, entities }) {
  const uid = Number(user.id)
  const { matchedArenas, dateFilter } = entities

  if (user.role === 'admin') {
    const wantsAll = /\ball\b/i.test(q) && !/\bpending\b/i.test(q)
    const dbFilter = wantsAll ? {} : { status: { $regex: /^pending$/i } }
    if (dateFilter) dbFilter.date = dateFilter.key
    if (matchedArenas?.length === 1) dbFilter.arena_id = matchedArenas[0].id

    const bProj = {
      _id: 0,
      id: 1,
      user_id: 1,
      userPhone: 1,
      arena_name: 1,
      date: 1,
      slot: 1,
      amount: 1,
      status: 1,
    }
    const query = formatMongoQuery(
      'Booking',
      'find',
      wantsAll ? {} : { status: 'pending' },
      bProj,
      { date: 1, slot: 1 }
    )

    const [rows, users] = await Promise.all([
      Booking.find(dbFilter, bProj).sort({ date: 1, slot: 1 }).lean(),
      User.find({}, { _id: 0, id: 1, name: 1, phone: 1 }).lean(),
    ])
    const userById = new Map(users.map((u) => [u.id, u]))

    const items = rows.slice(0, 10).map((r) => {
      const owner = userById.get(r.user_id)
      return {
        type: 'booking',
        id: r.id,
        arenaName: r.arena_name,
        date: formatNiceDate(r.date),
        rawDate: r.date,
        slot: r.slot,
        amount: Number(r.amount || 0),
        status: String(r.status || 'pending').toLowerCase(),
        userName: owner?.name || `Member #${r.user_id}`,
        userPhone: r.userPhone || owner?.phone || '',
      }
    })

    return buildResponse({
      query,
      summary: {
        title:
          rows.length > 0
            ? `Admin Action Queue — ${rows.length} Pending Booking(s)`
            : 'Pending Booking Approvals — All Clear (0 Pending)',
        subtitle:
          rows.length > 0
            ? 'Click Confirm in Admin Portal to lock slots & email player receipts'
            : 'All submitted reservations have already been processed',
      },
      items:
        items.length > 0
          ? items
          : [
              {
                type: 'metric',
                label: 'Pending Approval Queue',
                note: '0 bookings waiting for confirmation right now',
                value: '0 Pending',
                tone: 'emerald',
              },
            ],
      action: {
        type: 'OPEN_ADMIN',
        label: 'Review & Confirm in Admin Portal →',
      },
      reply:
        rows.length > 0
          ? `Pending Bookings Awaiting Admin Approval (${rows.length}):\n${items
              .map(
                (b) =>
                  `• #${b.id} ${b.arenaName} — ${b.date} · ${b.slot} · ${formatINR(b.amount)} (${b.userName})`
              )
              .join('\n')}`
          : 'There are currently 0 pending bookings awaiting Admin confirmation in MongoDB.',
    })
  }

  // Player booking confirmation / pending / status / cancellation query
  const filter = { user_id: uid }
  if (dateFilter) filter.date = dateFilter.key
  if (matchedArenas?.length === 1) filter.arena_id = matchedArenas[0].id

  const proj = {
    _id: 0,
    id: 1,
    arena_name: 1,
    date: 1,
    slot: 1,
    amount: 1,
    status: 1,
    paymentMethod: 1,
  }
  const query = formatMongoQuery('Booking', 'find', filter, proj, {
    date: 1,
    slot: 1,
  })
  const rows = await Booking.find(filter, proj).sort({ date: 1, slot: 1 }).lean()

  const pendingRows = []
  const confirmedRows = []
  const cancelledRows = []
  for (const r of rows) {
    const s = String(r.status || 'pending').toLowerCase()
    if (s === 'confirmed') confirmedRows.push(r)
    else if (s === 'cancelled') cancelledRows.push(r)
    else pendingRows.push(r)
  }

  const wantsCancelInfo = /\b(cancel|cancellation|cancelled)\b/i.test(q)
  const orderedRows = wantsCancelInfo
    ? [...pendingRows, ...confirmedRows, ...cancelledRows]
    : [...pendingRows, ...confirmedRows]

  const items = [
    {
      type: 'metric',
      label: wantsCancelInfo
        ? 'How Confirmation & Cancellation Work'
        : 'How Booking Confirmation Works',
      note: wantsCancelInfo
        ? 'Slots submitted on Schedule start PENDING; Owner Admin can Confirm or Cancel slots to release them back to Open.'
        : pendingRows.length > 0
        ? `You have ${pendingRows.length} pending booking(s) awaiting Owner Admin approval (confirmation emails are sent automatically).`
        : 'Slots selected in Schedule → Review & Pay start PENDING in MongoDB and are confirmed by the Owner Admin (with an email receipt).',
      value: `${pendingRows.length} Pending · ${confirmedRows.length} Confirmed`,
      tone: pendingRows.length > 0 ? 'amber' : 'emerald',
    },
    ...orderedRows.slice(0, 7).map((r) => ({
      type: 'booking',
      id: r.id,
      arenaName: r.arena_name,
      date: formatNiceDate(r.date),
      rawDate: r.date,
      slot: r.slot,
      amount: Number(r.amount || 0),
      status: String(r.status || 'pending').toLowerCase(),
    })),
  ]

  return buildResponse({
    query,
    summary: {
      title: `${user.name} — ${pendingRows.length} Pending · ${confirmedRows.length} Confirmed`,
      subtitle: `${rows.length} total booking(s) in MongoDB (${cancelledRows.length} cancelled)`,
    },
    items,
    action: {
      type: 'OPEN_MY_BOOKINGS',
      label: 'View My Bookings & Status →',
    },
    reply: [
      `${user.name} — Live Booking Status (${pendingRows.length} Pending, ${confirmedRows.length} Confirmed, ${cancelledRows.length} Cancelled):`,
      '• Workflow: Bookings submitted via Schedule checkout are saved as PENDING and confirmed by the Owner Admin, who sends a confirmation email to your registered address.',
      ...orderedRows
        .slice(0, 6)
        .map(
          (r) =>
            `• #${r.id} ${r.arena_name} — ${formatNiceDate(r.date)} · ${r.slot} · ${formatINR(r.amount)} [${String(r.status).toUpperCase()}]`
        ),
    ].join('\n'),
  })
}

async function handleAdminFinancialOrLedger({ q, entities }) {
  const { matchedArenas, dateFilter, statusFilter, isPaymentQuery } = entities

  // 1. Admin Payment Breakdown
  if (isPaymentQuery && !matchedArenas && !dateFilter) {
    const aggPipeline = [
      { $match: { status: { $regex: /^confirmed$/i } } },
      {
        $group: {
          _id: { $ifNull: ['$paymentMethod', 'UPI'] },
          bookings: { $sum: 1 },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { amount: -1 } },
    ]
    const query = `Booking.distinct('paymentMethod'); Booking.aggregate(${formatMongoValue(
      aggPipeline
    )})`
    const [distinctRaw, confirmedAgg] = await Promise.all([
      Booking.distinct('paymentMethod'),
      Booking.aggregate(aggPipeline),
    ])

    const distinctMethods = Array.from(
      new Set([
        ...distinctRaw.map((m) => String(m || '').trim()).filter(Boolean),
        ...confirmedAgg.map((r) => String(r._id || '').trim()).filter(Boolean),
      ])
    )
    const totalCount = confirmedAgg.reduce((s, r) => s + Number(r.bookings || 0), 0)
    const totalAmt = confirmedAgg.reduce((s, r) => s + Number(r.amount || 0), 0)

    if (confirmedAgg.length === 0 && distinctMethods.length === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 payment records.',
      })
    }

    return buildResponse({
      query,
      summary: {
        title: 'Payment Methods & Confirmed Breakdown',
        subtitle: `${totalCount} confirmed booking(s) · ${formatINR(totalAmt)} · ${distinctMethods.length} distinct method(s) in DB`,
      },
      items: confirmedAgg.map((r) => ({
        type: 'revenue_arena',
        title: String(r._id || 'UPI'),
        subtitle: `${r.bookings} confirmed booking${r.bookings === 1 ? '' : 's'}`,
        amount: Number(r.amount || 0),
      })),
      reply: `Confirmed Bookings by Payment Method:\n${confirmedAgg
        .map(
          (r) =>
            `• ${r._id}: ${formatINR(r.amount)} (${r.bookings} confirmed booking${
              r.bookings === 1 ? '' : 's'
            })`
        )
        .join('\n')}`,
    })
  }

  // 2. Revenue Breakdown by Arena
  if (/\b(by\s+arena|breakdown|per\s+arena)\b/i.test(q)) {
    const pipeline = [
      { $match: { status: { $regex: /^confirmed$/i } } },
      {
        $group: {
          _id: '$arena_name',
          bookings: { $sum: 1 },
          revenue: { $sum: '$amount' },
        },
      },
      { $sort: { revenue: -1 } },
    ]
    const query = `Booking.aggregate(${formatMongoValue(pipeline)})`
    const rows = await Booking.aggregate(pipeline)

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 confirmed records (confirmed revenue: ₹0).',
      })
    }

    const totalRevenue = rows.reduce((s, r) => s + Number(r.revenue || 0), 0)
    return buildResponse({
      query,
      summary: {
        title: 'Confirmed Revenue by Arena',
        subtitle: `${rows.length} arena(s) · Total ${formatINR(totalRevenue)}`,
      },
      items: rows.map((r) => ({
        type: 'revenue_arena',
        title: r._id,
        subtitle: `${r.bookings} confirmed booking${r.bookings === 1 ? '' : 's'}`,
        amount: Number(r.revenue || 0),
      })),
      reply: `Confirmed Revenue Breakdown:\n${rows
        .map((r) => `• ${r._id}: ${formatINR(r.revenue)} (${r.bookings} confirmed)`)
        .join('\n')}`,
    })
  }

  // 3. Gross Revenue, Net Profit & Pending Summary
  if (/\b(revenue|earning|earnings|income|profit|net|margin)\b/i.test(q)) {
    const bPipe = [
      { $group: { _id: { $toLower: '$status' }, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]
    const ePipe = [
      { $group: { _id: null, totalExpenses: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]
    const query = `Booking.aggregate(${formatMongoValue(bPipe)}); Expense.aggregate(${formatMongoValue(
      ePipe
    )})`
    const [statusRows, expRows] = await Promise.all([
      Booking.aggregate(bPipe),
      Expense.aggregate(ePipe),
    ])

    const conf = statusRows.find((r) => r._id === 'confirmed')
    const pend = statusRows.find((r) => r._id === 'pending')
    const grossRevenue = Number(conf?.amount || 0)
    const confirmedCount = Number(conf?.count || 0)
    const pendingValue = Number(pend?.amount || 0)
    const pendingCount = Number(pend?.count || 0)
    const totalExpenses = Number(expRows[0]?.totalExpenses || 0)
    const expenseCount = Number(expRows[0]?.count || 0)
    const netProfit = grossRevenue - totalExpenses

    return buildResponse({
      query,
      summary: {
        title: 'Owner Financial Summary',
        subtitle: `${confirmedCount} Confirmed · ${pendingCount} Pending · ${expenseCount} Expenses`,
      },
      items: [
        {
          type: 'metric',
          label: 'Confirmed Gross Revenue',
          value: formatINR(grossRevenue),
          note: `${confirmedCount} confirmed booking(s)`,
          tone: 'emerald',
        },
        {
          type: 'metric',
          label: 'Pending Approval Value',
          value: formatINR(pendingValue),
          note: `${pendingCount} pending slot(s)`,
          tone: 'amber',
        },
        {
          type: 'metric',
          label: 'Total Expenses',
          value: formatINR(totalExpenses),
          note: `${expenseCount} expense record(s)`,
          tone: 'rose',
        },
        {
          type: 'metric',
          label: 'Net Profit',
          value: formatINR(netProfit),
          note: 'Confirmed Revenue − Expenses',
          tone: netProfit >= 0 ? 'emerald' : 'rose',
        },
      ],
      reply: [
        'Owner Financial Summary:',
        `• Confirmed Gross Revenue: ${formatINR(grossRevenue)} (${confirmedCount} confirmed)`,
        `• Pending Approval Value: ${formatINR(pendingValue)} (${pendingCount} pending)`,
        `• Total Expenses: ${formatINR(totalExpenses)} (${expenseCount} record(s))`,
        `• Net Profit: ${formatINR(netProfit)}`,
      ].join('\n'),
    })
  }

  // 4. Expenses
  if (/\b(expense|expenses|cost|costs|maintenance|wages|electricity|spend)\b/i.test(q)) {
    const expProj = { _id: 0, category: 1, amount: 1, date: 1 }
    const expPipe = [
      { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } },
    ]
    const query = `${formatMongoQuery('Expense', 'find', {}, expProj, {
      date: -1,
    })}; Expense.aggregate(${formatMongoValue(expPipe)})`

    const [rows, categoryAgg] = await Promise.all([
      Expense.find({}, expProj).sort({ date: -1, id: -1 }).lean(),
      Expense.aggregate(expPipe),
    ])

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The expenses collection currently has 0 records (total expenses: ₹0).',
      })
    }

    const grandTotal = rows.reduce((s, r) => s + Number(r.amount || 0), 0)
    return buildResponse({
      query,
      summary: {
        title: 'Operational Expenses',
        subtitle: `${rows.length} record(s) · Total ${formatINR(grandTotal)}`,
      },
      items: categoryAgg.map((c) => ({
        type: 'expense',
        title: c._id,
        subtitle: `${c.count} expense record(s)`,
        amount: Number(c.total || 0),
      })),
      reply: `Operational Expenses (Total ${formatINR(grandTotal)}):\n${categoryAgg
        .map((c) => `• ${c._id}: ${formatINR(c.total)} (${c.count} entry)`)
        .join('\n')}`,
    })
  }

  // 5. Registered Users Count
  if (/\b(user|users|player|players|member|members|customer|customers|account|accounts)\b/i.test(q)) {
    const query = formatMongoQuery('User', 'countDocuments', { role: 'user' })
    const playerCount = await User.countDocuments({ role: 'user' })
    return buildResponse({
      query,
      summary: {
        title: 'Registered Players',
        subtitle: `${playerCount} active player account(s)`,
      },
      reply: `There are currently ${playerCount} registered player account(s) in the users collection.`,
    })
  }

  // 6. Admin Bookings / Booked Slots with Contact Join
  const asksBookedSlots =
    /\b(booking|bookings|reservation|reservations|booked\s+slots?|pending|confirmed|cancelled|schedule)\b/i.test(
      q
    )
  if (asksBookedSlots) {
    const dbFilter = {}
    if (dateFilter) dbFilter.date = dateFilter.key
    if (matchedArenas?.length === 1) dbFilter.arena_id = matchedArenas[0].id
    else if (matchedArenas?.length > 1) {
      dbFilter.arena_id = { $in: matchedArenas.map((a) => a.id) }
    }
    const effectiveStatus =
      statusFilter || (/\bbooked\s+slots?\b/i.test(q) ? 'confirmed' : null)
    if (effectiveStatus) {
      dbFilter.status = new RegExp(`^${effectiveStatus}$`, 'i')
    }

    const bProj = {
      _id: 0,
      id: 1,
      user_id: 1,
      userPhone: 1,
      arena_name: 1,
      date: 1,
      slot: 1,
      amount: 1,
      status: 1,
    }
    const query = formatMongoQuery('Booking', 'find', dbFilter, bProj, {
      date: 1,
      slot: 1,
    })

    const [rows, users] = await Promise.all([
      Booking.find(dbFilter, bProj).sort({ id: -1 }).lean(),
      User.find({}, { _id: 0, id: 1, name: 1, phone: 1 }).lean(),
    ])

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 matching records.',
      })
    }

    const userById = new Map(users.map((u) => [u.id, u]))
    let conf = 0
    let pend = 0
    let canc = 0
    for (const r of rows) {
      const s = String(r.status || 'pending').toLowerCase()
      if (s === 'confirmed') conf += 1
      else if (s === 'cancelled') canc += 1
      else pend += 1
    }

    const displayRows = rows.slice(0, 10)
    const items = displayRows.map((r) => {
      const owner = userById.get(r.user_id)
      return {
        type: 'booking',
        id: r.id,
        arenaName: r.arena_name,
        date: formatNiceDate(r.date),
        rawDate: r.date,
        slot: r.slot,
        amount: Number(r.amount || 0),
        status: String(r.status || 'pending').toLowerCase(),
        userName: owner?.name || `Member #${r.user_id}`,
        userPhone: r.userPhone || owner?.phone || '',
      }
    })

    return buildResponse({
      query,
      summary: {
        title: effectiveStatus
          ? `${effectiveStatus.toUpperCase()} Bookings (${rows.length})`
          : `Club Bookings (${rows.length} Total)`,
        subtitle: `${conf} Confirmed · ${pend} Pending · ${canc} Cancelled${
          rows.length > displayRows.length ? ` · Showing ${displayRows.length}` : ''
        }`,
      },
      items,
      action:
        pend > 0
          ? { type: 'OPEN_ADMIN', label: 'Review Pending in Admin Portal →' }
          : null,
      reply: items
        .map(
          (b) =>
            `• #${b.id} ${b.arenaName} — ${b.date} · ${b.slot} · ${formatINR(b.amount)} [${b.status.toUpperCase()}] (${b.userName}${b.userPhone ? ` · ${b.userPhone}` : ''})`
        )
        .join('\n'),
    })
  }

  return null
}

async function handlePersonalPlayerQuery({ q, uid, userName, entities }) {
  const { matchedArenas, dateFilter, statusFilter, isPaymentQuery } = entities

  if (/\b(spend|spent|paid)\b/i.test(q) && !isPaymentQuery) {
    const matchFilter = { user_id: uid, status: { $not: /^cancelled$/i } }
    const pipeline = [
      { $match: matchFilter },
      { $group: { _id: null, count: { $sum: 1 }, totalSpent: { $sum: '$amount' } } },
    ]
    const query = `Booking.aggregate(${formatMongoValue(pipeline)})`
    const rows = await Booking.aggregate(pipeline)
    const count = Number(rows[0]?.count || 0)
    const totalSpent = Number(rows[0]?.totalSpent || 0)

    if (count === 0) {
      return buildResponse({
        query,
        reply:
          'The bookings collection currently has 0 active reservations under your account (total: ₹0).',
      })
    }

    return buildResponse({
      query,
      summary: {
        title: `${userName} — Spending Summary`,
        subtitle: `${count} active reservation(s)`,
      },
      items: [
        {
          type: 'metric',
          label: 'Total Active Spend',
          value: formatINR(totalSpent),
          note: `${count} active booking(s)`,
          tone: 'emerald',
        },
      ],
      reply: `${userName}, you have ${count} active booking(s) totaling ${formatINR(totalSpent)}.`,
    })
  }

  const filter = { user_id: uid }
  if (dateFilter) filter.date = dateFilter.key
  if (matchedArenas?.length === 1) filter.arena_id = matchedArenas[0].id
  else if (matchedArenas?.length > 1) {
    filter.arena_id = { $in: matchedArenas.map((a) => a.id) }
  }
  if (statusFilter) filter.status = new RegExp(`^${statusFilter}$`, 'i')

  const proj = {
    _id: 0,
    id: 1,
    arena_name: 1,
    date: 1,
    slot: 1,
    amount: 1,
    status: 1,
    paymentMethod: 1,
    paymentRef: 1,
    equipment: 1,
  }
  const query = formatMongoQuery('Booking', 'find', filter, proj, {
    date: 1,
    slot: 1,
  })
  const rows = await Booking.find(filter, proj).sort({ date: 1, slot: 1 }).lean()

  if (rows.length === 0) {
    return buildResponse({
      query,
      reply: 'The bookings collection currently has 0 reservations under your account.',
    })
  }

  let conf = 0
  let pend = 0
  let canc = 0
  for (const r of rows) {
    const s = String(r.status || 'pending').toLowerCase()
    if (s === 'confirmed') conf += 1
    else if (s === 'cancelled') canc += 1
    else pend += 1
  }

  const items = rows.map((r) => ({
    type: 'booking',
    id: r.id,
    arenaName: r.arena_name,
    date: formatNiceDate(r.date),
    rawDate: r.date,
    slot: isPaymentQuery
      ? `${r.slot} · ${r.paymentMethod || 'UPI'}${r.paymentRef ? ` (${r.paymentRef})` : ''}`
      : r.slot,
    amount: Number(r.amount || 0),
    status: String(r.status || 'pending').toLowerCase(),
  }))

  return buildResponse({
    query,
    summary: {
      title: isPaymentQuery
        ? `${userName} — Payment History (${rows.length})`
        : `${userName} — ${rows.length} Total Booking${rows.length === 1 ? '' : 's'}`,
      subtitle: `${conf} Confirmed · ${pend} Pending · ${canc} Cancelled`,
    },
    items,
    action: {
      type: 'OPEN_MY_BOOKINGS',
      label: 'View My Bookings & Status →',
    },
    reply: `${userName} — ${rows.length} Total Bookings (${conf} Confirmed · ${pend} Pending · ${canc} Cancelled):\n${items
      .map(
        (b) =>
          `• #${b.id} ${b.arenaName} — ${b.date} · ${b.slot} · ${formatINR(b.amount)} [${b.status.toUpperCase()}]`
      )
      .join('\n')}`,
  })
}

async function handleBookingWorkflowQuery({ liveArenas }) {
  const liveDays = getLiveScheduleDays()
  const dateKeys = liveDays.map((d) => d.key)
  const now = new Date()
  const nowIST = getNowIST(now)

  const eqProj = { _id: 0, id: 1, name: 1, price: 1, unit: 1 }
  const bookingProj = {
    _id: 0,
    arena_id: 1,
    date: 1,
    slot: 1,
    slots: 1,
    durationHours: 1,
  }
  const holdProj = { _id: 0, arenaId: 1, date: 1, slot: 1 }

  const [liveEquipment, lockedBookings, activeHolds, distinctPaymentRaw] =
    await Promise.all([
      Equipment.find({}, eqProj).sort({ id: 1 }).lean(),
      Booking.find(
        {
          date: { $in: dateKeys },
          status: { $regex: /^(pending|confirmed)$/i },
        },
        bookingProj
      ).lean(),
      SlotHold.find(
        {
          date: { $in: dateKeys },
          expiresAt: { $gt: now },
        },
        holdProj
      ).lean(),
      Booking.distinct('paymentMethod'),
    ])

  const occupiedKeys = new Set()
  for (const row of lockedBookings) {
    for (const h of extractBookingLockedHours(row)) {
      occupiedKeys.add(`${row.arena_id}__${row.date}__${h}`)
    }
  }
  for (const hold of activeHolds) {
    const startH = parseSlotStartHour(hold.slot)
    if (startH !== null) {
      occupiedKeys.add(`${hold.arenaId}__${hold.date}__${startH}`)
    }
  }

  let openSlotsCount = 0
  let totalCheckableSlots = 0
  for (const arena of liveArenas) {
    for (const day of liveDays) {
      for (const h of ALL_OPERATING_HOURS) {
        const slotRange = `${formatHourLabel(h)} - ${formatHourLabel(h + 1)}`
        if (isSlotExpired(day.key, slotRange, nowIST)) continue
        totalCheckableSlots += 1
        if (!occupiedKeys.has(`${arena.id}__${day.key}__${h}`)) {
          openSlotsCount += 1
        }
      }
    }
  }

  const arenaSummary =
    liveArenas.length > 0
      ? liveArenas
          .map(
            (a) =>
              `${a.name} (${a.sport} · ${formatINR(a.base_rate)}/hr, Peak ${formatINR(
                a.peak_rate
              )}/hr)`
          )
          .join(' | ')
      : '0 arenas configured in MongoDB'

  const equipmentSummary =
    liveEquipment.length > 0
      ? liveEquipment
          .map((e) => `${e.name} (${formatINR(e.price)})`)
          .join(', ')
      : 'No optional equipment add-ons configured in MongoDB right now'

  const dbPaymentMethods = (Array.isArray(distinctPaymentRaw) ? distinctPaymentRaw : [])
    .map((m) => String(m || '').trim())
    .filter(Boolean)
  const paymentOptionsText =
    dbPaymentMethods.length > 0
      ? Array.from(new Set([...dbPaymentMethods, 'Pay at Turf Counter'])).join(' / ')
      : 'UPI / QR, Credit / Debit Card, or Pay at Turf Counter'

  const windowSpan = `${liveDays[0]?.shortLabel} – ${
    liveDays[liveDays.length - 1]?.shortLabel
  }`

  const queryAudit = [
    "Arena.find({}, { _id: 0, id: 1, name: 1, sport: 1, base_rate: 1, peak_rate: 1 })",
    formatMongoQuery('Equipment', 'find', {}, eqProj, { id: 1 }),
    formatMongoQuery(
      'Booking',
      'find',
      { date: { $in: dateKeys }, status: { $in: ['pending', 'confirmed'] } },
      bookingProj
    ),
    formatMongoQuery(
      'SlotHold',
      'find',
      { date: { $in: dateKeys }, expiresAt: { $gt: now.toISOString() } },
      holdProj
    ),
  ].join('; ')

  const step1Note = arenaSummary
  const step2Note = `Rolling 5-day IST window (${windowSpan}, 06:00 AM – 10:00 PM). ${openSlotsCount} of ${totalCheckableSlots} slots currently open across all arenas (${lockedBookings.length} booking lock(s), ${activeHolds.length} active cart hold(s)).`
  const step3Note = equipmentSummary
  const step4Note = `Selected slots are locked for 5 minutes (SlotHold TTL). Complete checkout using ${paymentOptionsText} to generate an instant BK-XXXX pass in My Bookings & an email receipt.`

  return buildResponse({
    query: queryAudit,
    summary: {
      title: 'How to Book a Slot on ReserveArena',
      subtitle: `${liveArenas.length} Live Arenas · ${openSlotsCount} Open Slots (${windowSpan})`,
    },
    items: [
      {
        type: 'metric',
        label: '1. Choose an Arena',
        note: step1Note,
        value: `${liveArenas.length} Arenas`,
        tone: 'emerald',
      },
      {
        type: 'metric',
        label: '2. Pick an Open Date & Time Slot',
        note: step2Note,
        value: `${openSlotsCount} Open`,
        tone: openSlotsCount > 0 ? 'emerald' : 'amber',
      },
      {
        type: 'metric',
        label: '3. Add Optional Equipment',
        note: step3Note,
        value: `${liveEquipment.length} Add-ons`,
        tone: 'emerald',
      },
      {
        type: 'metric',
        label: '4. Checkout & Confirmation',
        note: step4Note,
        value: '5m Hold Lock',
        tone: 'amber',
      },
    ],
    action: {
      type: 'OPEN_SCHEDULE',
      arenaId: liveArenas[0]?.id || 1,
      sport: liveArenas[0]?.sport || 'Football',
      arenaName: liveArenas[0]?.name || 'Schedule',
      label: 'Open Live Schedule & Book →',
    },
    reply: [
      `How to Book a Turf or Court (${liveArenas.length} Live Arenas · ${openSlotsCount} Open Slots):`,
      `1. Choose an Arena — ${step1Note}`,
      `2. Pick an Open Date & Time Slot — ${step2Note}`,
      `3. Add Optional Equipment — ${step3Note}`,
      `4. Checkout & Confirmation — ${step4Note}`,
    ].join('\n'),
  })
}

export async function handleRbacChat({ message, userId }) {
  const parsedId = Number(userId)
  const user = Number.isFinite(parsedId)
    ? await User.findOne({ id: parsedId }).select('id name role -_id').lean()
    : null

  if (!user) {
    return buildResponse({
      reply: 'Access Denied: User account could not be verified in MongoDB.',
      query: 'BLOCKED_BY_RBAC_POLICY',
      blocked: true,
    })
  }

  const rawNormalized = String(message || '').trim()
  if (!rawNormalized) {
    return buildResponse({
      reply: NO_DB_MATCH_REPLY,
      query: 'NO_DB_MATCH',
    })
  }

  // Normalize typos before RBAC & entity extraction so typos never evade security or fail matching
  const q = normalizePromptTypos(rawNormalized)

  if (user.role !== 'admin' && BLOCKED_KEYWORDS_REGEX.test(q)) {
    return buildResponse({
      reply:
        "Access Denied: Financial metrics, operational expenses, and other players' private booking/account records are strictly restricted to the Owner Admin.",
      query: 'BLOCKED_BY_RBAC_POLICY',
      blocked: true,
    })
  }

  const uid = Number(user.id)

  const liveArenas = await Arena.find(
    {},
    { _id: 0, id: 1, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }
  )
    .sort({ id: 1 })
    .lean()

  const entities = extractEntities(q, liveArenas)

  // 1. Booking confirmation, pending status, or cancellation workflow questions
  const asksConfirmationOrCancel =
    /\b(confirm|confirmed|approve|approved|pending|cancel|cancellation|cancelled|status)\b/i.test(
      q
    ) &&
    !entities.timeFilter &&
    !/\b(revenue|profit|expenses|total\s+revenue|booked\s+slots?)\b/i.test(q) &&
    (/\b(how|can|why|what|is|are|my|booking|bookings|pending|cancel)\b/i.test(q))

  if (asksConfirmationOrCancel) {
    return handleBookingStatusOrConfirmQuery({ q, user, entities })
  }

  // 2. Admin-only financial / user count / club-wide bookings & payment breakdown
  if (user.role === 'admin') {
    const adminHandled = await handleAdminFinancialOrLedger({ q, entities })
    if (adminHandled) return adminHandled
  }

  // 3. Player personal bookings, spend, passes, or payment history
  const asksPersonal =
    /\b(my|mine)\b/i.test(q) &&
    /\b(booking|bookings|reservation|reservations|pass|passes|spend|spent|paid|total|status|history|payment|payments)\b/i.test(
      q
    )

  if (user.role !== 'admin' && asksPersonal) {
    return handlePersonalPlayerQuery({
      q,
      uid,
      userName: user.name,
      entities,
    })
  }

  // 3b. Booking & checkout workflow questions backed by live Arena, Equipment, Booking & SlotHold data
  const asksBookingWorkflow =
    !entities.matchedArenas &&
    !entities.timeFilter &&
    !entities.dateFilter &&
    !entities.hoursCount &&
    !/\b(my|mine)\b/i.test(q) &&
    (/\b(how\s+(?:do|can|to)|steps?|process|procedure|guide|workflow|way\s+to|instructions?)\b.*\b(book|booking|reserve|reservation|slot|slots|pay|payment|checkout|rent|turf|court|arena)\b/i.test(
      q
    ) ||
      /\b(book|booking|reserve|reservation|checkout)\b.*\b(process|steps?|procedure|guide|workflow|how)\b/i.test(
        q
      ))

  if (asksBookingWorkflow) {
    return handleBookingWorkflowQuery({ liveArenas })
  }

  // 4. Equipment add-ons (live MongoDB Equipment collection)
  if (EQUIPMENT_KEYWORDS_REGEX.test(q) && !entities.matchedArenas) {
    const eqProj = { _id: 0, id: 1, name: 1, category: 1, price: 1, unit: 1 }
    const query = formatMongoQuery('Equipment', 'find', {}, eqProj, { id: 1 })
    const rows = await Equipment.find({}, eqProj).sort({ id: 1 }).lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The equipment collection currently has 0 records.',
      })
    }

    return buildResponse({
      query,
      summary: {
        title: 'Equipment Add-Ons',
        subtitle: `${rows.length} live rental item(s) in MongoDB`,
      },
      items: rows.map((r) => ({
        type: 'equipment',
        id: r.id,
        title: r.name,
        price: Number(r.price || 0),
        unit: r.unit || 'per slot',
      })),
      reply: `Equipment Add-Ons (${rows.length}):\n${rows
        .map((r) => `• ${r.name} — ${formatINR(r.price)} / ${r.unit || 'slot'}`)
        .join('\n')}`,
    })
  }

  // 5. Standalone Payment Query (no sport/time/date entity)
  if (
    entities.isPaymentQuery &&
    !entities.matchedArenas &&
    !entities.timeFilter &&
    !entities.dateFilter
  ) {
    const myProj = { _id: 0, id: 1, arena_name: 1, paymentMethod: 1, status: 1 }
    const query = `Booking.distinct('paymentMethod'); ${formatMongoQuery(
      'Booking',
      'find',
      { user_id: uid },
      myProj,
      { id: -1 }
    )}`
    const [distinctRaw, myBookings] = await Promise.all([
      Booking.distinct('paymentMethod'),
      Booking.find({ user_id: uid }, myProj).sort({ id: -1 }).lean(),
    ])

    const dbMethods = distinctRaw
      .map((m) => String(m || '').trim())
      .filter(Boolean)
    const myUsed = Array.from(
      new Set(
        myBookings.map((b) => String(b.paymentMethod || '').trim()).filter(Boolean)
      )
    )

    const items = dbMethods.map((method) => ({
      type: 'metric',
      label: method,
      note: 'Recorded in live MongoDB Booking documents',
      value: 'Active in DB',
      tone: 'emerald',
    }))

    if (myBookings.length > 0) {
      items.push({
        type: 'metric',
        label: `${user.name}'s Recorded Payments`,
        note: `Used on your bookings: ${myUsed.join(', ')}`,
        value: `${myBookings.length} booking(s)`,
        tone: 'amber',
      })
    }

    return buildResponse({
      query,
      summary: {
        title: 'Live Booking Payment Methods',
        subtitle:
          dbMethods.length > 0
            ? `${dbMethods.length} distinct method(s) in MongoDB · ${myBookings.length} personal booking(s)`
            : '0 payment records in MongoDB yet',
      },
      items,
      reply:
        dbMethods.length > 0
          ? `Payment methods recorded in live MongoDB bookings: ${dbMethods.join(
              ', '
            )}. Your account (${user.name}) has ${myBookings.length} booking(s) using: ${
              myUsed.join(', ') || 'None'
            }.`
          : 'The bookings collection currently has 0 payment method records.',
    })
  }

  // 6. Arena Availability, Rates, Multi-Hour Quote & Booking/Payment CTA
  const hasArenaOrAvailabilityIntent =
    Boolean(entities.matchedArenas) ||
    Boolean(entities.timeFilter) ||
    Boolean(entities.dateFilter) ||
    Boolean(entities.hoursCount) ||
    /\b(arena|arenas|court|courts|turf|turfs|rate|rates|price|prices|pricing|sport|sports|slot|slots|available|availability|free|open|booked|book|reserve|play)\b/i.test(
      q
    )

  if (hasArenaOrAvailabilityIntent) {
    return queryArenaAvailabilityAndQuotes({ entities, q })
  }

  return buildResponse({
    query: 'NO_DB_MATCH',
    reply: NO_DB_MATCH_REPLY,
  })
}
