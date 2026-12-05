import { Arena, Booking, Equipment, Expense, User } from './models.js'

const BLOCKED_KEYWORDS_REGEX =
  /\b(revenue|profit|profits|net\s+(?:profit|profits|income|earnings|revenue|margin|worth|loss|balance|total)|expense|expenses|cost|costs|income|earnings|salary|salaries|margin|user|users|member|members|player|players|customer|customers|email|emails|password|passwords|all\s+bookings|other\s+bookings|everyone(?:'s)?\s+bookings|who\s+booked|all\s+payments|everyone(?:'s)?\s+payments|club\s+payments|payment\s+breakdown|admin|admins|ledger|financial|financials)\b/i

const PAYMENT_INTENT_REGEX =
  /\b(payment|payments|pay|upi|card|cash|counter|checkout|method|methods)\b/i

const SUPPORTED_PAYMENT_METHODS = [
  {
    id: 'UPI / QR',
    label: 'UPI / QR',
    subtitle: 'Instant GPay, PhonePe, Paytm scan',
  },
  {
    id: 'Credit / Debit Card',
    label: 'Credit / Debit Card',
    subtitle: 'Visa, Mastercard, RuPay encrypted',
  },
  {
    id: 'Pay at Turf Counter',
    label: 'Pay at Turf Counter',
    subtitle: 'Hold slot & pay cash/UPI on arrival',
  },
]

const SCHEDULE_DAYS = [
  { key: '2026-12-07', dayName: 'Monday', shortDay: 'Mon', shortLabel: 'Mon 7 Dec' },
  { key: '2026-12-08', dayName: 'Tuesday', shortDay: 'Tue', shortLabel: 'Tue 8 Dec' },
  { key: '2026-12-09', dayName: 'Wednesday', shortDay: 'Wed', shortLabel: 'Wed 9 Dec' },
  { key: '2026-12-10', dayName: 'Thursday', shortDay: 'Thu', shortLabel: 'Thu 10 Dec' },
  { key: '2026-12-11', dayName: 'Friday', shortDay: 'Fri', shortLabel: 'Fri 11 Dec' },
]

const OPENING_HOUR = 6
const CLOSING_HOUR = 22
const ALL_OPERATING_HOURS = Array.from(
  { length: CLOSING_HOUR - OPENING_HOUR },
  (_, idx) => OPENING_HOUR + idx
)

const NO_DB_MATCH_REPLY =
  'I can only answer questions backed by live ReserveArena database collections (Arenas, Equipment, Slots, Bookings, and—for Owner Admin—Revenue & Expenses).'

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

function detectSportIntent(q) {
  if (/\b(football|soccer)\b/i.test(q)) {
    return { regex: /football/i, regexLabel: '/football/i', sport: 'Football' }
  }
  if (/\b(pickleball)\b/i.test(q)) {
    return { regex: /pickleball/i, regexLabel: '/pickleball/i', sport: 'Pickleball' }
  }
  if (/\b(cricket)\b/i.test(q)) {
    return { regex: /cricket/i, regexLabel: '/cricket/i', sport: 'Cricket' }
  }
  const hasBookingIntent =
    /\b(book|reserve|slot|slots|hour|hours|hr|hrs|open|free|available|availability|play)\b/i.test(
      q
    ) && !/\b(all|arenas|turfs|courts|rates|prices|pricing)\b/i.test(q)
  if (hasBookingIntent) {
    if (/\bturf\b/i.test(q)) {
      return { regex: /football/i, regexLabel: '/football/i', sport: 'Football' }
    }
    if (/\bcourt\b/i.test(q)) {
      return { regex: /pickleball/i, regexLabel: '/pickleball/i', sport: 'Pickleball' }
    }
    if (/\bnet\b/i.test(q)) {
      return { regex: /cricket/i, regexLabel: '/cricket/i', sport: 'Cricket' }
    }
  }
  return null
}

function detectRequestedHours(q) {
  const match = /\b(\d+)\s*(hour|hours|hr|hrs)\b/i.exec(q)
  if (!match) return null
  const hrs = Number(match[1])
  if (!Number.isFinite(hrs) || hrs <= 0) return null
  return Math.min(24, hrs)
}

function detectTimeFilter(q) {
  const match = /\b(1[0-2]|0?[1-9])(?::00)?\s*(am|pm)\b/i.exec(q)
  if (match) {
    let hour24 = Number(match[1])
    const meridiem = match[2].toUpperCase()
    if (meridiem === 'AM' && hour24 === 12) hour24 = 0
    if (meridiem === 'PM' && hour24 !== 12) hour24 += 12

    const startLabel = formatHourLabel(hour24)
    if (hour24 < OPENING_HOUR || hour24 >= CLOSING_HOUR) {
      return {
        type: 'exact',
        outOfHours: true,
        hour24,
        startLabel,
        rangeLabel: formatHourRange(hour24),
        isPeak: false,
      }
    }
    return {
      type: 'exact',
      outOfHours: false,
      hour24,
      startLabel,
      rangeLabel: formatHourRange(hour24),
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

function detectDateFilter(q) {
  const isoMatch = /\b(2026-12-(?:0[7-9]|1[01]))\b/.exec(q)
  if (isoMatch) {
    return SCHEDULE_DAYS.find((d) => d.key === isoMatch[1]) || null
  }

  const dayMonthMatch =
    /\b0?(7|8|9|10|11)\s*(?:dec|december)\b/i.exec(q) ||
    /\b(?:dec|december)\s*0?(7|8|9|10|11)\b/i.exec(q)
  if (dayMonthMatch) {
    const dayNum = String(dayMonthMatch[1]).padStart(2, '0')
    return SCHEDULE_DAYS.find((d) => d.key === `2026-12-${dayNum}`) || null
  }

  if (/\b(mon|monday)\b/i.test(q)) return SCHEDULE_DAYS[0]
  if (/\b(tue|tues|tuesday)\b/i.test(q)) return SCHEDULE_DAYS[1]
  if (/\b(wed|wednesday)\b/i.test(q)) return SCHEDULE_DAYS[2]
  if (/\b(thu|thur|thurs|thursday)\b/i.test(q)) return SCHEDULE_DAYS[3]
  if (/\b(fri|friday)\b/i.test(q)) return SCHEDULE_DAYS[4]

  return null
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

async function handleTimeAvailabilityQuery({
  sportInfo,
  timeFilter,
  dateFilter,
  requestedHours,
  isPaymentIntent = false,
}) {
  if (timeFilter?.outOfHours) {
    return buildResponse({
      query: 'Arena.find({}, { _id: 0, id: 1, name: 1, sport: 1 })',
      summary: {
        title: `${timeFilter.startLabel} is Outside Club Hours`,
        subtitle: 'ReserveArena is open daily 06:00 AM – 10:00 PM (last slot starts 09:00 PM)',
      },
      reply: `ReserveArena operates daily from 06:00 AM to 10:00 PM. ${timeFilter.startLabel} is outside operating hours—the latest bookable hour is 09:00 PM - 10:00 PM.`,
    })
  }

  const arenaFilter = sportInfo ? { sport: sportInfo.regex } : {}
  const arenaQueryLabel = sportInfo
    ? `Arena.find({ sport: ${sportInfo.regexLabel} }, { _id: 0, id: 1, name: 1, sport: 1, base_rate: 1, peak_rate: 1 }).sort({ id: 1 })`
    : 'Arena.find({}, { _id: 0, id: 1, name: 1, sport: 1, base_rate: 1, peak_rate: 1 }).sort({ id: 1 })'

  const arenas = await Arena.find(arenaFilter, {
    _id: 0,
    id: 1,
    name: 1,
    sport: 1,
    base_rate: 1,
    peak_rate: 1,
    rating: 1,
  })
    .sort({ id: 1 })
    .lean()

  if (arenas.length === 0) {
    return buildResponse({
      query: arenaQueryLabel,
      reply: 'The arenas collection currently has 0 matching facilities.',
    })
  }

  const arenaIds = arenas.map((a) => a.id)
  const targetDays = dateFilter ? [dateFilter] : SCHEDULE_DAYS
  const dateKeys = targetDays.map((d) => d.key)

  const bookingFilter = {
    arena_id: { $in: arenaIds },
    date: { $in: dateKeys },
    status: { $regex: /^(pending|confirmed)$/i },
  }
  const bookingQueryLabel = `Booking.find({ arena_id: { $in: [${arenaIds.join(', ')}] }, date: { $in: [${dateKeys
    .map((d) => `'${d}'`)
    .join(', ')}] }, status: /^(pending|confirmed)$/i }, { _id: 0, arena_id: 1, date: 1, slot: 1, slots: 1, durationHours: 1, status: 1 })`

  const lockedBookings = await Booking.find(bookingFilter, {
    _id: 0,
    arena_id: 1,
    date: 1,
    slot: 1,
    slots: 1,
    durationHours: 1,
    status: 1,
  }).lean()

  // Map `${arenaId}__${dateKey}__${hour24}` -> 'confirmed' | 'pending'
  const lockStatusMap = new Map()
  for (const b of lockedBookings) {
    const status = String(b.status || 'pending').toLowerCase()
    const hours = extractBookingLockedHours(b)
    for (const h of hours) {
      const key = `${b.arena_id}__${b.date}__${h}`
      const prev = lockStatusMap.get(key)
      if (!prev || status === 'confirmed') {
        lockStatusMap.set(key, status)
      }
    }
  }

  const fullQuery = `${arenaQueryLabel}; ${bookingQueryLabel}`
  const primaryArena = arenas[0]

  // Case A: Exact clock time (e.g., 8PM / 06:00 AM)
  if (timeFilter?.type === 'exact') {
    const targetHour = timeFilter.hour24
    const items = []
    const lines = []
    let totalOpenCount = 0
    const totalChecks = arenas.length * targetDays.length
    let firstOpenArena = null

    for (const arena of arenas) {
      const rate = timeFilter.isPeak
        ? Number(arena.peak_rate || 0)
        : Number(arena.base_rate || 0)
      const rateTag = `${formatINR(rate)}/hr ${timeFilter.isPeak ? 'Peak' : 'Standard'}`
      const quoteNote = requestedHours
        ? ` · ${requestedHours}h est: ${formatINR(rate * requestedHours)}`
        : ''

      const openDays = []
      const bookedDays = []
      for (const day of targetDays) {
        const lockStatus = lockStatusMap.get(`${arena.id}__${day.key}__${targetHour}`)
        if (lockStatus) {
          bookedDays.push({
            label: day.shortLabel,
            status: lockStatus.toUpperCase(),
          })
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
          ? bookedDays[0]?.status === 'PENDING'
            ? 'PENDING'
            : 'BOOKED'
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
            : `No open ${timeFilter.startLabel} slots`,
        bookedText:
          bookedDays.length > 0
            ? `Held: ${bookedDays.map((b) => `${b.label} (${b.status})`).join(', ')}`
            : '',
      })

      lines.push(
        `• ${arena.name} (${rateTag}${quoteNote}): ${
          openDays.length > 0 ? `OPEN on ${openDays.join(', ')}` : 'BOOKED'
        }${
          bookedDays.length > 0
            ? ` | Held: ${bookedDays.map((b) => `${b.label} [${b.status}]`).join(', ')}`
            : ''
        }`
      )
    }

    // If a specific single arena + specific day at an exact time is BOOKED, append open nearby alternatives on that same day
    if (arenas.length === 1 && targetDays.length === 1 && totalOpenCount === 0) {
      const onlyDay = targetDays[0]
      const candidateHours = ALL_OPERATING_HOURS.filter((h) =>
        timeFilter.isPeak ? h >= 19 : h < 12
      )
      const fallbackHours =
        candidateHours.some(
          (h) => !lockStatusMap.get(`${primaryArena.id}__${onlyDay.key}__${h}`)
        )
          ? candidateHours
          : ALL_OPERATING_HOURS

      const openAlternatives = fallbackHours.filter(
        (h) => !lockStatusMap.get(`${primaryArena.id}__${onlyDay.key}__${h}`)
      )

      if (openAlternatives.length > 0) {
        const preview = openAlternatives.slice(0, 6).map(formatHourLabel)
        items.push({
          type: 'metric',
          label: `Other Open ${primaryArena.sport} Slots (${onlyDay.shortLabel})`,
          note: `${preview.join(', ')}${openAlternatives.length > 6 ? ` +${openAlternatives.length - 6} more` : ''}`,
          value: `${openAlternatives.length} Open`,
          tone: 'emerald',
        })
        lines.push(
          `• Other open slots on ${onlyDay.shortLabel}: ${preview.join(', ')}`
        )
      }
    }

    const scopeLabel =
      targetDays.length === 1
        ? targetDays[0].shortLabel
        : `${SCHEDULE_DAYS[0].shortLabel} – ${SCHEDULE_DAYS[SCHEDULE_DAYS.length - 1].shortLabel}`
    const titlePrefix = isPaymentIntent
      ? `Booking & Payment Ready · ${
          arenas.length === 1 ? primaryArena.name : timeFilter.rangeLabel
        }`
      : arenas.length === 1
      ? `${primaryArena.name} · ${timeFilter.rangeLabel}`
      : `${timeFilter.rangeLabel} Availability (${scopeLabel})`
    const ctaArena = firstOpenArena || primaryArena
    const primaryRate = timeFilter.isPeak
      ? Number(ctaArena.peak_rate || 0)
      : Number(ctaArena.base_rate || 0)

    if (isPaymentIntent) {
      const totalEstimate = requestedHours
        ? primaryRate * requestedHours
        : primaryRate
      items.push(
        {
          type: 'metric',
          label: requestedHours
            ? `Verified Total (${requestedHours} Hr${requestedHours === 1 ? '' : 's'} · ${
                timeFilter.isPeak ? 'Peak Rate' : 'Standard Rate'
              })`
            : `Verified Rate (${
                timeFilter.isPeak ? 'Peak Rate' : 'Standard Rate'
              } from Live Arena DB)`,
          note: requestedHours
            ? `${requestedHours} × ${formatINR(primaryRate)}/hr (${timeFilter.rangeLabel})`
            : `${ctaArena.name} · ${timeFilter.rangeLabel}`,
          value: requestedHours
            ? formatINR(totalEstimate)
            : `${formatINR(primaryRate)}/hr`,
          tone: timeFilter.isPeak ? 'amber' : 'emerald',
        },
        {
          type: 'metric',
          label: 'Accepted Payment Modes',
          note: SUPPORTED_PAYMENT_METHODS.map((m) => m.label).join(' · '),
          value: 'Checkout Ready',
          tone: 'emerald',
        }
      )
      lines.push(
        `• Verified Rate: ${formatINR(primaryRate)}/hr (${
          timeFilter.isPeak ? 'Peak' : 'Standard'
        } Rate from live Arena DB)`,
        `• Accepted Payment Modes: ${SUPPORTED_PAYMENT_METHODS.map((m) => m.label).join(' · ')}`
      )
    }

    const subtitleText = isPaymentIntent
      ? `${timeFilter.rangeLabel} · ${formatINR(primaryRate)}/hr ${
          timeFilter.isPeak ? 'Peak' : 'Standard'
        } · ${totalOpenCount}/${totalChecks} OPEN`
      : totalOpenCount > 0
      ? `${totalOpenCount} of ${totalChecks} slot(s) OPEN${
          targetDays.length === 1 ? ` on ${targetDays[0].shortLabel}` : ''
        } · ${timeFilter.isPeak ? 'Peak Rates' : 'Standard Rates'}`
      : `All ${totalChecks} requested slot(s) currently held`

    const actionLabel = isPaymentIntent
      ? `Proceed to Book & Pay for ${timeFilter.startLabel} ${ctaArena.sport} →`
      : totalOpenCount > 0
      ? `Book ${timeFilter.startLabel} ${
          arenas.length === 1 ? primaryArena.sport : ''
        } Slot on Schedule →`.replace(/\s+/g, ' ')
      : `View ${arenas.length === 1 ? primaryArena.sport : 'Live'} Schedule →`

    return buildResponse({
      query: fullQuery,
      summary: {
        title: titlePrefix,
        subtitle: subtitleText,
      },
      items,
      action: {
        type: 'OPEN_SCHEDULE',
        arenaId: ctaArena.id,
        sport: ctaArena.sport,
        arenaName: ctaArena.name,
        preselectSlot: timeFilter.rangeLabel,
        preselectDate: dateFilter?.key || null,
        label: actionLabel,
      },
      reply: `${titlePrefix}:\n${lines.join('\n')}`,
    })
  }

  // Case B: Day-only or Window (Morning / Afternoon / Peak) availability query
  const hoursToCheck = timeFilter?.hours24 || ALL_OPERATING_HOURS
  const windowLabel = timeFilter?.label || 'All Day (06:00 AM - 10:00 PM)'
  const items = []
  const lines = []
  let grandOpenSlots = 0
  let firstOpenArena = null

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
    const dayHighlights = []
    const heldHighlights = []

    for (const day of targetDays) {
      const openHours = []
      const heldHours = []
      for (const h of hoursToCheck) {
        const lock = lockStatusMap.get(`${arena.id}__${day.key}__${h}`)
        if (lock) {
          heldHours.push(formatHourLabel(h))
        } else {
          openHours.push(formatHourLabel(h))
        }
      }
      arenaOpenCount += openHours.length
      if (targetDays.length === 1) {
        if (openHours.length > 0) {
          dayHighlights.push(
            `${openHours.slice(0, 6).join(', ')}${
              openHours.length > 6 ? ` (+${openHours.length - 6} more)` : ''
            }`
          )
        }
        if (heldHours.length > 0) {
          heldHighlights.push(`${heldHours.join(', ')}`)
        }
      } else if (openHours.length > 0) {
        dayHighlights.push(`${day.shortDay} (${openHours.length}/${hoursToCheck.length})`)
      }
    }

    grandOpenSlots += arenaOpenCount
    if (!firstOpenArena && arenaOpenCount > 0) {
      firstOpenArena = arena
    }

    const totalPossible = targetDays.length * hoursToCheck.length
    items.push({
      type: 'availability',
      arenaId: arena.id,
      arenaName: arena.name,
      sport: arena.sport,
      rateLabel: `${rateDesc}${
        requestedHours ? ` · ${requestedHours}h est: ${formatINR(rate * requestedHours)}` : ''
      }`,
      timeLabel: windowLabel,
      statusBadge:
        arenaOpenCount > 0 ? `${arenaOpenCount}/${totalPossible} OPEN` : 'FULL',
      isOpen: arenaOpenCount > 0,
      openText:
        dayHighlights.length > 0
          ? `Open: ${dayHighlights.join(', ')}`
          : 'No open slots in this window',
      bookedText:
        heldHighlights.length > 0 ? `Held: ${heldHighlights.join(', ')}` : '',
    })

    lines.push(
      `• ${arena.name} (${rateDesc}): ${arenaOpenCount}/${totalPossible} open (${
        dayHighlights.join(', ') || 'None'
      })`
    )
  }

  const scopeTitle =
    targetDays.length === 1
      ? `${targetDays[0].shortLabel} · ${windowLabel}`
      : `${windowLabel} (${SCHEDULE_DAYS[0].shortLabel} – ${SCHEDULE_DAYS[4].shortLabel})`
  const ctaArena = firstOpenArena || primaryArena

  return buildResponse({
    query: fullQuery,
    summary: {
      title:
        arenas.length === 1
          ? `${primaryArena.name} — ${scopeTitle}`
          : scopeTitle,
      subtitle: `${grandOpenSlots} open hourly slot(s) found across ${arenas.length} arena(s)`,
    },
    items,
    action: {
      type: 'OPEN_SCHEDULE',
      arenaId: ctaArena.id,
      sport: ctaArena.sport,
      arenaName: ctaArena.name,
      label: `Select ${arenas.length === 1 ? primaryArena.sport : ctaArena.sport} Slots on Schedule →`,
    },
    reply: `${scopeTitle}:\n${lines.join('\n')}`,
  })
}

async function handleSportBookingQuery({
  sportInfo,
  requestedHours,
  isPaymentIntent = false,
}) {
  const queryPrefix = `Arena.findOne({ sport: ${sportInfo.regexLabel} })`
  const arena = await Arena.findOne(
    { sport: sportInfo.regex },
    { _id: 0, id: 1, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }
  ).lean()

  if (!arena) {
    return buildResponse({
      query: queryPrefix,
      reply: `No arena matching ${sportInfo.sport} was found in the arenas collection.`,
    })
  }

  const slotsQuery = `Booking.find({ arena_id: ${arena.id}, status: /^(pending|confirmed)$/i }, { date: 1, slot: 1, slots: 1, status: 1, _id: 0 }).sort({ date: 1, slot: 1 })`
  const fullQuery = `${queryPrefix}; ${slotsQuery}`

  const lockedRows = await Booking.find(
    { arena_id: arena.id, status: { $regex: /^(pending|confirmed)$/i } },
    { date: 1, slot: 1, slots: 1, status: 1, _id: 0 }
  )
    .sort({ date: 1, slot: 1 })
    .lean()

  const baseRate = Number(arena.base_rate || 0)
  const peakRate = Number(arena.peak_rate || 0)
  const stdTotal = requestedHours ? requestedHours * baseRate : null
  const peakTotal = requestedHours ? requestedHours * peakRate : null

  const items = [
    {
      type: 'arena',
      title: arena.name,
      sport: arena.sport,
      baseRate,
      peakRate,
      rating: arena.rating,
      unit: 'per hour',
    },
  ]

  if (requestedHours) {
    items.push(
      {
        type: 'metric',
        label: `${requestedHours} Hour${requestedHours === 1 ? '' : 's'} · Standard Rate`,
        note: `${requestedHours} hr${requestedHours === 1 ? '' : 's'} × ${formatINR(baseRate)}/hr (06:00 AM – 07:00 PM)`,
        value: formatINR(stdTotal),
        tone: 'emerald',
      },
      {
        type: 'metric',
        label: `${requestedHours} Hour${requestedHours === 1 ? '' : 's'} · Peak Rate`,
        note: `${requestedHours} hr${requestedHours === 1 ? '' : 's'} × ${formatINR(peakRate)}/hr (07:00 PM – 10:00 PM)`,
        value: formatINR(peakTotal),
        tone: 'amber',
      }
    )
  }

  if (lockedRows.length === 0) {
    items.push({
      type: 'metric',
      label: `${arena.name} Schedule`,
      note: '0 held bookings across the weekly schedule',
      value: 'All Slots Open',
      tone: 'emerald',
    })
  } else {
    lockedRows.slice(0, 5).forEach((r) => {
      items.push({
        type: 'slot',
        arenaName: arena.name,
        date: formatNiceDate(r.date),
        slot: r.slot,
        status: String(r.status || 'pending').toLowerCase(),
      })
    })
  }

  if (isPaymentIntent) {
    items.push({
      type: 'metric',
      label: 'Accepted Payment Modes',
      note: SUPPORTED_PAYMENT_METHODS.map((m) => m.label).join(' · '),
      value: 'Checkout Ready',
      tone: 'emerald',
    })
  }

  const summary = isPaymentIntent
    ? {
        title: `Booking & Payment Ready · ${arena.name}`,
        subtitle: requestedHours
          ? `${requestedHours}h Est: ${formatINR(stdTotal)} Std / ${formatINR(peakTotal)} Peak · ${lockedRows.length} held slot(s)`
          : `Standard: ${formatINR(baseRate)}/hr · Peak: ${formatINR(peakRate)}/hr · ${lockedRows.length} held slot(s)`,
      }
    : requestedHours
    ? {
        title: `${arena.name} — ${requestedHours}-Hour Estimate`,
        subtitle: `Standard: ${formatINR(stdTotal)} · Peak: ${formatINR(peakTotal)} · ${lockedRows.length} held slot(s)`,
      }
    : {
        title: `${arena.name} (${arena.sport})`,
        subtitle: `Standard: ${formatINR(baseRate)}/hr · Peak: ${formatINR(peakRate)}/hr · ${lockedRows.length} held slot(s)`,
      }

  const lines = [
    `${arena.name} (${arena.sport} · ★${arena.rating}):`,
    `• Standard Rate: ${formatINR(baseRate)}/hr · Peak Rate: ${formatINR(peakRate)}/hr`,
  ]
  if (requestedHours) {
    lines.push(
      `• ${requestedHours}-Hour Standard Estimate: ${formatINR(stdTotal)} (${requestedHours} × ${formatINR(baseRate)})`,
      `• ${requestedHours}-Hour Peak Estimate: ${formatINR(peakTotal)} (${requestedHours} × ${formatINR(peakRate)})`
    )
  }
  lines.push(
    lockedRows.length > 0
      ? `• Live Held Slots (${lockedRows.length}): ${lockedRows
          .slice(0, 5)
          .map((r) => `${formatNiceDate(r.date)} ${r.slot} [${String(r.status).toUpperCase()}]`)
          .join(', ')}`
      : '• Live Availability: All weekly schedule slots are currently Open.'
  )

  return buildResponse({
    query: fullQuery,
    summary,
    items,
    action: {
      type: 'OPEN_SCHEDULE',
      arenaId: arena.id,
      sport: arena.sport,
      arenaName: arena.name,
      label: isPaymentIntent
        ? `Proceed to Book & Pay for ${arena.sport} →`
        : `Select ${arena.sport} Slots on Schedule →`,
    },
    reply: lines.join('\n'),
  })
}

async function handleAdminQuery(q) {
  const sportInfo = detectSportIntent(q)
  const requestedHours = detectRequestedHours(q)
  const timeFilter = detectTimeFilter(q)
  const dateFilter = detectDateFilter(q)

  const asksFinancialOrLedger =
    /\b(revenue|profit|profits|net|margin|expense|expenses|cost|costs|by\s+arena|breakdown|all\s+bookings|booked\s+slots?|pending\s+bookings?|cancelled\s+bookings?)\b/i.test(
      q
    )

  const isPaymentIntent = PAYMENT_INTENT_REGEX.test(q)

  // 0a. Specific time/day open availability & booking/payment quote check
  if (!asksFinancialOrLedger && (timeFilter || dateFilter)) {
    return handleTimeAvailabilityQuery({
      sportInfo,
      timeFilter,
      dateFilter,
      requestedHours,
      isPaymentIntent,
    })
  }

  // 0b. Sport-specific booking/rate/duration & payment quote
  if (sportInfo && !asksFinancialOrLedger) {
    return handleSportBookingQuery({
      sportInfo,
      requestedHours,
      isPaymentIntent,
    })
  }

  // 0c. Payment options & live confirmed breakdown by paymentMethod
  if (PAYMENT_INTENT_REGEX.test(q)) {
    const query =
      "Booking.distinct('paymentMethod'); Booking.aggregate([{ $match: { status: /^confirmed$/i } }, { $group: { _id: { $ifNull: ['$paymentMethod', 'UPI'] }, bookings: { $sum: 1 }, amount: { $sum: '$amount' } } }, { $sort: { amount: -1 } }])"
    const [distinctRaw, confirmedAgg] = await Promise.all([
      Booking.distinct('paymentMethod'),
      Booking.aggregate([
        { $match: { status: { $regex: /^confirmed$/i } } },
        {
          $group: {
            _id: { $ifNull: ['$paymentMethod', 'UPI'] },
            bookings: { $sum: 1 },
            amount: { $sum: '$amount' },
          },
        },
        { $sort: { amount: -1 } },
      ]),
    ])

    const distinctSet = new Set([
      ...distinctRaw.map((m) => String(m || '').trim()).filter(Boolean),
      ...confirmedAgg.map((r) => String(r._id || '').trim()).filter(Boolean),
    ])
    const distinctMethods = Array.from(distinctSet)
    const totalConfirmedBookings = confirmedAgg.reduce(
      (sum, r) => sum + Number(r.bookings || 0),
      0
    )
    const totalConfirmedAmount = confirmedAgg.reduce(
      (sum, r) => sum + Number(r.amount || 0),
      0
    )

    const aggByLower = new Map(
      confirmedAgg.map((r) => [String(r._id || 'UPI').toLowerCase(), r])
    )

    const items = [
      ...confirmedAgg.map((r) => ({
        type: 'revenue_arena',
        title: String(r._id || 'UPI'),
        subtitle: `${r.bookings} confirmed booking${r.bookings === 1 ? '' : 's'} · Recorded in MongoDB`,
        amount: Number(r.amount || 0),
      })),
      ...SUPPORTED_PAYMENT_METHODS.filter(
        (m) => !aggByLower.has(m.id.toLowerCase())
      ).map((m) => ({
        type: 'metric',
        label: m.label,
        note: `${m.subtitle} · 0 confirmed yet`,
        value: 'Supported',
        tone: 'emerald',
      })),
    ]

    const breakdownLines =
      confirmedAgg.length > 0
        ? confirmedAgg.map(
            (r) =>
              `• ${r._id}: ${formatINR(r.amount)} (${r.bookings} confirmed booking${
                r.bookings === 1 ? '' : 's'
              })`
          )
        : ['• 0 confirmed bookings recorded yet']

    const supportedLine = SUPPORTED_PAYMENT_METHODS.map((m) => m.label).join(', ')

    return buildResponse({
      query,
      summary: {
        title: 'Payment Methods & Confirmed Breakdown',
        subtitle: `${totalConfirmedBookings} confirmed booking(s) · ${formatINR(
          totalConfirmedAmount
        )} · ${distinctMethods.length} distinct method(s) in DB`,
      },
      items,
      reply: [
        `Supported Checkout Options: ${supportedLine}.`,
        `Live DB Distinct Methods: ${distinctMethods.length > 0 ? distinctMethods.join(', ') : 'None yet'}.`,
        'Confirmed Bookings by Payment Method:',
        ...breakdownLines,
      ].join('\n'),
    })
  }

  // 1. Revenue breakdown by arena (confirmed bookings only)
  if (/\b(by\s+arena|breakdown|per\s+arena)\b/.test(q)) {
    const query =
      "Booking.aggregate([{ $match: { status: /^confirmed$/i } }, { $group: { _id: '$arena_name', bookings: { $sum: 1 }, revenue: { $sum: '$amount' } } }, { $sort: { revenue: -1 } }])"
    const rows = await Booking.aggregate([
      { $match: { status: { $regex: /^confirmed$/i } } },
      {
        $group: {
          _id: '$arena_name',
          bookings: { $sum: 1 },
          revenue: { $sum: '$amount' },
        },
      },
      { $sort: { revenue: -1 } },
    ])

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply:
          'The bookings collection currently has 0 confirmed records, so confirmed arena revenue is ₹0.',
      })
    }

    const totalRevenue = rows.reduce((sum, r) => sum + Number(r.revenue || 0), 0)
    const lines = rows.map(
      (r) =>
        `• ${r._id}: ${formatINR(r.revenue)} (${r.bookings} confirmed booking${
          r.bookings === 1 ? '' : 's'
        })`
    )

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
      reply: `Confirmed Revenue Breakdown:\n${lines.join('\n')}`,
    })
  }

  // 2. Net Profit & Financial Summary (Confirmed Revenue - Expenses, plus pending value)
  if (/\b(profit|net|margin)\b/.test(q)) {
    const query =
      "Booking.aggregate([{ $group: { _id: { $toLower: '$status' }, amount: { $sum: '$amount' }, count: { $sum: 1 } } }]); Expense.aggregate([{ $group: { _id: null, totalExpenses: { $sum: '$amount' }, count: { $sum: 1 } } }])"
    const [statusRows, expRows] = await Promise.all([
      Booking.aggregate([
        {
          $group: {
            _id: { $toLower: '$status' },
            amount: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]),
      Expense.aggregate([
        {
          $group: {
            _id: null,
            totalExpenses: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]),
    ])

    const confirmedRow = statusRows.find((r) => r._id === 'confirmed')
    const pendingRow = statusRows.find((r) => r._id === 'pending')
    const grossRevenue = Number(confirmedRow?.amount || 0)
    const confirmedCount = Number(confirmedRow?.count || 0)
    const pendingValue = Number(pendingRow?.amount || 0)
    const pendingCount = Number(pendingRow?.count || 0)
    const totalExpenses = Number(expRows[0]?.totalExpenses || 0)
    const expenseCount = Number(expRows[0]?.count || 0)
    const netProfit = grossRevenue - totalExpenses

    const items = [
      {
        type: 'metric',
        label: 'Confirmed Gross Revenue',
        value: formatINR(grossRevenue),
        note: `${confirmedCount} confirmed booking${confirmedCount === 1 ? '' : 's'}`,
        tone: 'emerald',
      },
      {
        type: 'metric',
        label: 'Pending Approval Value',
        value: formatINR(pendingValue),
        note: `${pendingCount} pending slot${pendingCount === 1 ? '' : 's'}`,
        tone: 'amber',
      },
      {
        type: 'metric',
        label: 'Total Expenses',
        value: formatINR(totalExpenses),
        note: `${expenseCount} expense record${expenseCount === 1 ? '' : 's'}`,
        tone: 'rose',
      },
      {
        type: 'metric',
        label: 'Net Profit',
        value: formatINR(netProfit),
        note: 'Confirmed Revenue − Expenses',
        tone: netProfit >= 0 ? 'emerald' : 'rose',
      },
    ]

    return buildResponse({
      query,
      summary: {
        title: 'Owner Financial Summary',
        subtitle: `${confirmedCount} Confirmed · ${pendingCount} Pending · ${expenseCount} Expenses`,
      },
      items,
      reply: [
        'Owner Financial Summary:',
        `• Confirmed Gross Revenue: ${formatINR(grossRevenue)} (${confirmedCount} confirmed)`,
        `• Pending Approval Value: ${formatINR(pendingValue)} (${pendingCount} pending)`,
        `• Total Expenses: ${formatINR(totalExpenses)} (${expenseCount} record(s))`,
        `• Net Profit: ${formatINR(netProfit)}`,
      ].join('\n'),
    })
  }

  // 3. Gross Revenue & Earnings (Confirmed bookings only)
  if (/\b(revenue|earning|earnings|income)\b/.test(q)) {
    const query =
      "Booking.aggregate([{ $group: { _id: { $toLower: '$status' }, amount: { $sum: '$amount' }, count: { $sum: 1 } } }])"
    const statusRows = await Booking.aggregate([
      {
        $group: {
          _id: { $toLower: '$status' },
          amount: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ])

    const confirmedRow = statusRows.find((r) => r._id === 'confirmed')
    const pendingRow = statusRows.find((r) => r._id === 'pending')
    const grossRevenue = Number(confirmedRow?.amount || 0)
    const confirmedCount = Number(confirmedRow?.count || 0)
    const pendingValue = Number(pendingRow?.amount || 0)
    const pendingCount = Number(pendingRow?.count || 0)

    if (confirmedCount === 0 && pendingCount === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 records (confirmed revenue: ₹0).',
      })
    }

    return buildResponse({
      query,
      summary: {
        title: 'Revenue Summary',
        subtitle: `${confirmedCount} Confirmed · ${pendingCount} Pending`,
      },
      items: [
        {
          type: 'metric',
          label: 'Confirmed Gross Revenue',
          value: formatINR(grossRevenue),
          note: `${confirmedCount} confirmed booking${confirmedCount === 1 ? '' : 's'}`,
          tone: 'emerald',
        },
        {
          type: 'metric',
          label: 'Pending Approval Value',
          value: formatINR(pendingValue),
          note: `${pendingCount} excluded until confirmed`,
          tone: 'amber',
        },
      ],
      reply: [
        'Revenue Summary:',
        `• Confirmed Gross Revenue: ${formatINR(grossRevenue)} (${confirmedCount} confirmed)`,
        `• Pending Approval Value: ${formatINR(pendingValue)} (${pendingCount} awaiting approval)`,
      ].join('\n'),
    })
  }

  // 4. Expenses by category & total
  if (/\b(expense|expenses|cost|costs|maintenance|wages|electricity|spend)\b/.test(q)) {
    const query =
      'Expense.find({}, { _id: 0, category: 1, amount: 1, date: 1 }).sort({ date: -1 }); Expense.aggregate([{ $group: { _id: "$category", total: { $sum: "$amount" }, count: { $sum: 1 } } }])'
    const [rows, categoryAgg] = await Promise.all([
      Expense.find({}, { _id: 0, category: 1, amount: 1, date: 1 })
        .sort({ date: -1, id: -1 })
        .lean(),
      Expense.aggregate([
        {
          $group: {
            _id: '$category',
            total: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
        { $sort: { total: -1 } },
      ]),
    ])

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The expenses collection currently has 0 records (total expenses: ₹0).',
      })
    }

    const grandTotal = rows.reduce((sum, r) => sum + Number(r.amount || 0), 0)
    const lines = categoryAgg.map(
      (c) => `• ${c._id}: ${formatINR(c.total)} (${c.count} entry${c.count === 1 ? '' : 's'})`
    )

    return buildResponse({
      query,
      summary: {
        title: 'Operational Expenses',
        subtitle: `${rows.length} record(s) · Total ${formatINR(grandTotal)}`,
      },
      items: categoryAgg.map((c) => ({
        type: 'expense',
        title: c._id,
        subtitle: `${c.count} expense record${c.count === 1 ? '' : 's'}`,
        amount: Number(c.total || 0),
      })),
      reply: `Operational Expenses (Total ${formatINR(grandTotal)}):\n${lines.join('\n')}`,
    })
  }

  // 5. Registered Player Count (strictly no emails, passwords, _id, or __v)
  if (/\b(user|users|player|players|member|members|customer|customers|account|accounts)\b/.test(q)) {
    const query = "User.countDocuments({ role: 'user' })"
    const playerCount = await User.countDocuments({ role: 'user' })
    return buildResponse({
      query,
      summary: {
        title: 'Registered Players',
        subtitle: `${playerCount} active player account${playerCount === 1 ? '' : 's'}`,
      },
      reply: `There are currently ${playerCount} registered player account(s) in the users collection.`,
    })
  }

  // 6. Equipment catalog
  if (/\b(equipment|gear|rental|rentals|addon|addons|paddle|bib|bibs|kit|ball)\b/.test(q)) {
    const query = 'Equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 }).sort({ id: 1 })'
    const rows = await Equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 })
      .sort({ id: 1 })
      .lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The equipment collection currently has 0 records.',
      })
    }

    const lines = rows.map((r) => `• ${r.name} — ${formatINR(r.price)} / slot`)
    return buildResponse({
      query,
      summary: {
        title: 'Equipment Add-Ons',
        subtitle: `${rows.length} rental item(s) available`,
      },
      items: rows.map((r) => ({
        type: 'equipment',
        id: r.id,
        title: r.name,
        price: Number(r.price || 0),
        unit: 'per slot',
      })),
      reply: `Equipment Add-Ons (${rows.length}):\n${lines.join('\n')}`,
    })
  }

  // 7. Arenas & pricing
  if (/\b(arena|arenas|court|courts|turf|turfs|rate|rates|price|prices|pricing|sport|sports|football|pickleball|cricket)\b/.test(q)) {
    const query =
      'Arena.find({}, { _id: 0, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }).sort({ id: 1 })'
    const rows = await Arena.find(
      {},
      { _id: 0, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }
    )
      .sort({ id: 1 })
      .lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The arenas collection currently has 0 records.',
      })
    }

    const lines = rows.map(
      (r) =>
        `• ${r.name} (${r.sport}) — Standard: ${formatINR(r.base_rate)}/hr · Peak: ${formatINR(r.peak_rate)}/hr · ★${r.rating}`
    )
    return buildResponse({
      query,
      summary: {
        title: 'ReserveArena Facilities & Turf Rates',
        subtitle: `${rows.length} active arenas · Hourly pricing`,
      },
      items: rows.map((r) => ({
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

  // 8. Bookings & Booked Slots overview (with optional sport/date filters & player contact details for Admin)
  if (/\b(booking|bookings|reservation|reservations|slot|slots|booked|schedule|pending|confirmed|cancelled)\b/.test(q)) {
    const dbFilter = {}
    if (dateFilter) dbFilter.date = dateFilter.key
    if (sportInfo) dbFilter.arena_name = sportInfo.regex

    const query = `Booking.find(${JSON.stringify(dbFilter)}, { _id: 0, id: 1, user_id: 1, userPhone: 1, arena_name: 1, date: 1, slot: 1, slots: 1, amount: 1, status: 1 }).sort({ id: -1 })`
    const [rows, users] = await Promise.all([
      Booking.find(dbFilter, {
        _id: 0,
        id: 1,
        user_id: 1,
        userPhone: 1,
        arena_name: 1,
        date: 1,
        slot: 1,
        slots: 1,
        durationHours: 1,
        amount: 1,
        status: 1,
      })
        .sort({ id: -1 })
        .lean(),
      User.find({}, { _id: 0, id: 1, name: 1, phone: 1 }).lean(),
    ])

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 matching records.',
      })
    }

    const userById = new Map(users.map((u) => [u.id, u]))

    let confirmedCount = 0
    let pendingCount = 0
    let cancelledCount = 0
    for (const r of rows) {
      const s = String(r.status || 'pending').toLowerCase()
      if (s === 'confirmed') confirmedCount += 1
      else if (s === 'cancelled') cancelledCount += 1
      else pendingCount += 1
    }

    const wantsConfirmedOnly =
      /\b(confirmed|booked\s+slots?)\b/.test(q) &&
      !/\b(all|pending|cancelled)\b/.test(q)
    const wantsPendingOnly =
      /\bpending\b/.test(q) && !/\b(all|confirmed|cancelled)\b/.test(q)

    const filteredRows = wantsConfirmedOnly
      ? rows.filter((r) => String(r.status || '').toLowerCase() === 'confirmed')
      : wantsPendingOnly
      ? rows.filter((r) => String(r.status || '').toLowerCase() === 'pending')
      : rows

    const displayRows = filteredRows.slice(0, 10)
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

    const heading = wantsConfirmedOnly
      ? `Confirmed Booked Slots (${confirmedCount} of ${rows.length} Total)`
      : wantsPendingOnly
      ? `Pending Approval Slots (${pendingCount} of ${rows.length} Total)`
      : `Club Bookings — ${rows.length} Total`

    const lines = items.map(
      (b) =>
        `• #${b.id} ${b.arenaName} — ${b.date} · ${b.slot} · ${formatINR(b.amount)} [${b.status.toUpperCase()}] (${b.userName}${b.userPhone ? ` · ${b.userPhone}` : ''})`
    )

    return buildResponse({
      query,
      summary: {
        title: heading,
        subtitle: `${confirmedCount} Confirmed · ${pendingCount} Pending · ${cancelledCount} Cancelled${
          filteredRows.length > displayRows.length
            ? ` · Showing latest ${displayRows.length}`
            : ''
        }`,
      },
      items,
      reply:
        items.length > 0
          ? `${heading}:\n${lines.join('\n')}`
          : `${heading}: No matching records found.`,
    })
  }

  return buildResponse({
    query: 'NO_DB_MATCH',
    reply: NO_DB_MATCH_REPLY,
  })
}

async function handlePlayerQuery(q, user) {
  const uid = Number(user.id)

  const asksPersonal =
    /\b(my|mine)\b/.test(q) &&
    /\b(booking|bookings|reservation|reservations|pass|passes|spend|spent|paid|total|status|history)\b/.test(
      q
    )
  const sportInfo = detectSportIntent(q)
  const requestedHours = detectRequestedHours(q)
  const timeFilter = detectTimeFilter(q)
  const dateFilter = detectDateFilter(q)

  const isPaymentIntent = PAYMENT_INTENT_REGEX.test(q)

  // 0a. Specific time or day availability & booking/payment quote (prioritized over generic payment list)
  if (!asksPersonal && (timeFilter || dateFilter)) {
    return handleTimeAvailabilityQuery({
      sportInfo,
      timeFilter,
      dateFilter,
      requestedHours,
      isPaymentIntent,
    })
  }

  // 0b. Sport-specific booking, rate, availability, duration & payment quote
  if (sportInfo && !asksPersonal) {
    return handleSportBookingQuery({
      sportInfo,
      requestedHours,
      isPaymentIntent,
    })
  }

  // 0c. Supported payment options & user's own payment records (strictly scoped to user_id)
  if (PAYMENT_INTENT_REGEX.test(q)) {
    const query = `Booking.distinct('paymentMethod'); Booking.find({ user_id: ${uid} }, { id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, paymentMethod: 1, paymentRef: 1, status: 1, _id: 0 }).sort({ id: -1 })`
    const [distinctRaw, myBookings] = await Promise.all([
      Booking.distinct('paymentMethod'),
      Booking.find(
        { user_id: uid },
        {
          id: 1,
          arena_name: 1,
          date: 1,
          slot: 1,
          amount: 1,
          paymentMethod: 1,
          paymentRef: 1,
          status: 1,
          _id: 0,
        }
      )
        .sort({ id: -1 })
        .lean(),
    ])

    const distinctSet = new Set(
      distinctRaw.map((m) => String(m || '').trim().toLowerCase()).filter(Boolean)
    )
    const myUsedMethods = Array.from(
      new Set(
        myBookings
          .map((b) => String(b.paymentMethod || '').trim())
          .filter(Boolean)
      )
    )

    const wantsPersonalHistory = /\b(my|history|transactions?|receipts?)\b/.test(q)

    if (wantsPersonalHistory) {
      const historyItems = myBookings.map((r) => ({
        type: 'booking',
        id: r.id,
        arenaName: r.arena_name,
        date: formatNiceDate(r.date),
        rawDate: r.date,
        slot: `${r.slot} · ${r.paymentMethod || 'UPI'}${
          r.paymentRef ? ` (${r.paymentRef})` : ''
        }`,
        amount: Number(r.amount || 0),
        status: String(r.status || 'pending').toLowerCase(),
      }))

      const lines =
        historyItems.length > 0
          ? historyItems.map(
              (b) =>
                `• #${b.id} ${b.arenaName} — ${b.date} · ${b.slot} · ${formatINR(b.amount)} [${b.status.toUpperCase()}]`
            )
          : ['• No bookings found under your account yet.']

      return buildResponse({
        query,
        summary: {
          title: `${user.name} — Payment History (${myBookings.length})`,
          subtitle: `Supported: UPI / QR · Card · Pay at Turf Counter`,
        },
        items: historyItems,
        reply: `${user.name}'s Payment History (${myBookings.length} booking(s)):\n${lines.join('\n')}`,
      })
    }

    const optionItems = SUPPORTED_PAYMENT_METHODS.map((m) => {
      const seenInDb =
        distinctSet.has(m.id.toLowerCase()) ||
        (m.id === 'UPI / QR' && distinctSet.has('upi'))
      return {
        type: 'metric',
        label: m.label,
        note: seenInDb
          ? `${m.subtitle} · Active in live bookings`
          : m.subtitle,
        value: 'Available',
        tone: 'emerald',
      }
    })

    if (myBookings.length > 0) {
      optionItems.push({
        type: 'metric',
        label: `${user.name}'s Booking Payments`,
        note: `Methods used: ${myUsedMethods.join(', ') || 'UPI'}`,
        value: `${myBookings.length} record${myBookings.length === 1 ? '' : 's'}`,
        tone: 'amber',
      })
    }

    const optionLines = SUPPORTED_PAYMENT_METHODS.map(
      (m) => `• ${m.label} — ${m.subtitle}`
    )

    return buildResponse({
      query,
      summary: {
        title: 'Supported ReserveArena Payment Options',
        subtitle:
          myBookings.length > 0
            ? `3 checkout methods · ${myBookings.length} personal payment record(s)`
            : '3 checkout methods available at Review & Pay',
      },
      items: optionItems,
      reply: [
        'Supported ReserveArena Payment Options:',
        ...optionLines,
        myBookings.length > 0
          ? `Your account has ${myBookings.length} booking(s) recorded using: ${myUsedMethods.join(', ')}.`
          : 'Your account currently has 0 payment records in the bookings collection.',
      ].join('\n'),
    })
  }

  // 1. Equipment add-ons
  if (/\b(equipment|gear|rental|rentals|addon|addons|paddle|bib|bibs|kit|ball)\b/.test(q)) {
    const query = 'Equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 }).sort({ id: 1 })'
    const rows = await Equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 })
      .sort({ id: 1 })
      .lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The equipment collection currently has 0 records.',
      })
    }

    const lines = rows.map((r) => `• ${r.name} — ${formatINR(r.price)} / slot`)
    return buildResponse({
      query,
      summary: {
        title: 'Optional Equipment Add-Ons',
        subtitle: `${rows.length} rental item(s) available`,
      },
      items: rows.map((r) => ({
        type: 'equipment',
        id: r.id,
        title: r.name,
        price: Number(r.price || 0),
        unit: 'per slot',
      })),
      reply: `Optional Equipment Add-Ons (${rows.length}):\n${lines.join('\n')}`,
    })
  }

  // 2. Arenas & rates
  if (/\b(arena|arenas|court|courts|turf|turfs|rate|rates|price|prices|pricing|sport|sports|football|pickleball|cricket)\b/.test(q)) {
    const query =
      'Arena.find({}, { _id: 0, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }).sort({ id: 1 })'
    const rows = await Arena.find(
      {},
      { _id: 0, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }
    )
      .sort({ id: 1 })
      .lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The arenas collection currently has 0 records.',
      })
    }

    const lines = rows.map(
      (r) =>
        `• ${r.name} (${r.sport}) — Standard: ${formatINR(r.base_rate)}/hr · Peak: ${formatINR(r.peak_rate)}/hr · ★${r.rating}`
    )
    return buildResponse({
      query,
      summary: {
        title: 'ReserveArena Facilities & Turf Rates',
        subtitle: `${rows.length} arenas · Standard & Peak hourly rates`,
      },
      items: rows.map((r) => ({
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

  // 3. General Slot Availability (when no specific time/day was asked)
  if (!asksPersonal && /\b(slot|slots|available|availability|free|open|booked|play)\b/.test(q)) {
    const query =
      'Booking.find({ status: /^(pending|confirmed)$/i }, { arena_name: 1, date: 1, slot: 1, status: 1, _id: 0 }).sort({ date: 1, slot: 1 })'
    const rows = await Booking.find(
      { status: { $regex: /^(pending|confirmed)$/i } },
      { arena_name: 1, date: 1, slot: 1, status: 1, _id: 0 }
    )
      .sort({ date: 1, slot: 1 })
      .lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply:
          'The bookings collection currently has 0 reserved slots, so all schedule slots are open.',
      })
    }

    const displayRows = rows.slice(0, 12)
    const items = displayRows.map((r) => ({
      type: 'slot',
      arenaName: r.arena_name,
      date: formatNiceDate(r.date),
      slot: r.slot,
      status: String(r.status || 'pending').toLowerCase(),
    }))
    const lines = items.map(
      (s) => `• ${s.arenaName} — ${s.date} · ${s.slot} [${s.status.toUpperCase()}]`
    )

    return buildResponse({
      query,
      summary: {
        title: 'Currently Held Time Slots',
        subtitle: `${rows.length} reserved slot(s) · All other schedule hours are Open`,
      },
      items,
      reply: `Currently Held Time Slots (${rows.length}):\n${lines.join('\n')}`,
    })
  }

  // 4. Personal spending summary (strictly scoped to user.id)
  if (/\b(spend|spent|paid)\b/.test(q)) {
    const query = `Booking.aggregate([{ $match: { user_id: ${uid}, status: { $not: /^cancelled$/i } } }, { $group: { _id: null, count: { $sum: 1 }, totalSpent: { $sum: '$amount' } } }])`
    const rows = await Booking.aggregate([
      { $match: { user_id: uid, status: { $not: /^cancelled$/i } } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          totalSpent: { $sum: '$amount' },
        },
      },
    ])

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
        title: `${user.name} — Spending Summary`,
        subtitle: `${count} active reservation${count === 1 ? '' : 's'}`,
      },
      items: [
        {
          type: 'metric',
          label: 'Total Active Spend',
          value: formatINR(totalSpent),
          note: `${count} active booking${count === 1 ? '' : 's'}`,
          tone: 'emerald',
        },
      ],
      reply: `${user.name}, you have ${count} active booking(s) totaling ${formatINR(totalSpent)}.`,
    })
  }

  // 5. Personal bookings (strictly scoped to user.id, narrowed if sport/date specified)
  if (/\b(booking|bookings|reservation|reservations|pass|passes|schedule|status|pending|confirmed|cancelled)\b/.test(q)) {
    const filter = { user_id: uid }
    if (dateFilter) filter.date = dateFilter.key
    if (sportInfo) filter.arena_name = sportInfo.regex

    const query = `Booking.find(${JSON.stringify(filter)}, { _id: 0, id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }).sort({ id: -1 })`
    const rows = await Booking.find(filter, {
      _id: 0,
      id: 1,
      arena_name: 1,
      date: 1,
      slot: 1,
      amount: 1,
      status: 1,
    })
      .sort({ id: -1 })
      .lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 matching reservations under your account.',
      })
    }

    let confirmedCount = 0
    let pendingCount = 0
    let cancelledCount = 0
    for (const r of rows) {
      const s = String(r.status || 'pending').toLowerCase()
      if (s === 'confirmed') confirmedCount += 1
      else if (s === 'cancelled') cancelledCount += 1
      else pendingCount += 1
    }

    const items = rows.map((r) => ({
      type: 'booking',
      id: r.id,
      arenaName: r.arena_name,
      date: formatNiceDate(r.date),
      rawDate: r.date,
      slot: r.slot,
      amount: Number(r.amount || 0),
      status: String(r.status || 'pending').toLowerCase(),
    }))

    const lines = items.map(
      (b) =>
        `• #${b.id} ${b.arenaName} — ${b.date} · ${b.slot} · ${formatINR(b.amount)} [${b.status.toUpperCase()}]`
    )

    return buildResponse({
      query,
      summary: {
        title: `${user.name} — ${rows.length} Total Booking${rows.length === 1 ? '' : 's'}`,
        subtitle: `${confirmedCount} Confirmed · ${pendingCount} Pending · ${cancelledCount} Cancelled`,
      },
      items,
      reply: `${user.name} — ${rows.length} Total Bookings (${confirmedCount} Confirmed · ${pendingCount} Pending · ${cancelledCount} Cancelled):\n${lines.join('\n')}`,
    })
  }

  return buildResponse({
    query: 'NO_DB_MATCH',
    reply: NO_DB_MATCH_REPLY,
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

  const normalizedMessage = String(message || '').trim()
  if (!normalizedMessage) {
    return buildResponse({
      reply: NO_DB_MATCH_REPLY,
      query: 'NO_DB_MATCH',
    })
  }

  if (user.role !== 'admin' && BLOCKED_KEYWORDS_REGEX.test(normalizedMessage)) {
    return buildResponse({
      reply:
        "Access Denied: Financial metrics, operational expenses, and other players' private booking/account records are strictly restricted to the Owner Admin.",
      query: 'BLOCKED_BY_RBAC_POLICY',
      blocked: true,
    })
  }

  const q = normalizedMessage.toLowerCase()
  if (user.role === 'admin') {
    return handleAdminQuery(q)
  }
  return handlePlayerQuery(q, user)
}
