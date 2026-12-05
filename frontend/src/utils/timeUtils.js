const IST_TIMEZONE = 'Asia/Kolkata'

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAY_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

function pad2(value) {
  return String(value).padStart(2, '0')
}

function getISTParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  const parts = {}
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value
    }
  }
  const year = Number(parts.year)
  const month = Number(parts.month)
  const day = Number(parts.day)
  const hour24 = Number(parts.hour) % 24
  const minute = Number(parts.minute)
  const second = Number(parts.second)
  return { year, month, day, hour24, minute, second }
}

export function formatHour12(hour24, minute = 0) {
  const normalized = ((Number(hour24) % 24) + 24) % 24
  const period = normalized >= 12 ? 'PM' : 'AM'
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12
  return `${pad2(hour12)}:${pad2(minute)} ${period}`
}

export function getNowIST(referenceDate = new Date()) {
  const { year, month, day, hour24, minute, second } = getISTParts(referenceDate)
  const dateStr = `${year}-${pad2(month)}-${pad2(day)}`
  return {
    dateStr,
    year,
    month,
    day,
    hour24,
    minute,
    second,
    formattedTime: formatHour12(hour24, minute),
    timezone: IST_TIMEZONE,
  }
}

export function formatDateLabelIST(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return ''
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return dateStr
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utcDate = new Date(Date.UTC(year, month - 1, day))
  const weekday = WEEKDAY_SHORT[utcDate.getUTCDay()]
  const monthName = MONTH_SHORT[month - 1] || ''
  return `${weekday}, ${day} ${monthName}`
}

export function getRollingScheduleDays(numDays = 5, referenceDate = new Date()) {
  const nowIST = getNowIST(referenceDate)
  const baseUtcMs = Date.UTC(nowIST.year, nowIST.month - 1, nowIST.day)
  const days = []

  for (let offset = 0; offset < numDays; offset += 1) {
    const dt = new Date(baseUtcMs + offset * 24 * 60 * 60 * 1000)
    const year = dt.getUTCFullYear()
    const month = dt.getUTCMonth() + 1
    const day = dt.getUTCDate()
    const dow = dt.getUTCDay()
    const dateStr = `${year}-${pad2(month)}-${pad2(day)}`
    const monthName = MONTH_SHORT[month - 1]
    const shortDate = `${day} ${monthName}`
    const weekdayShort = WEEKDAY_SHORT[dow]
    const weekdayFull = WEEKDAY_FULL[dow]
    const dayLabel = offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : weekdayShort
    const shortDay = offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : weekdayShort

    days.push({
      key: dateStr,
      dateStr,
      dayName: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : weekdayFull,
      weekdayShort,
      weekdayFull,
      dayLabel,
      shortDay,
      shortDate,
      dateLabel: shortDate,
      fullLabel:
        offset === 0
          ? `Today, ${shortDate}`
          : offset === 1
            ? `Tomorrow, ${shortDate}`
            : `${weekdayFull}, ${shortDate}`,
      isToday: offset === 0,
      isTomorrow: offset === 1,
    })
  }

  return days
}

export function parseSlotStartHour24(slotStr) {
  if (!slotStr || typeof slotStr !== 'string') return null
  const startPart = slotStr.split('-')[0].trim()
  const match12 = startPart.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i)
  if (match12) {
    let hour = Number(match12[1])
    const meridiem = match12[3].toUpperCase()
    if (hour < 1 || hour > 12) return null
    if (meridiem === 'AM') {
      hour = hour === 12 ? 0 : hour
    } else {
      hour = hour === 12 ? 12 : hour + 12
    }
    return hour
  }

  const match24 = startPart.match(/^(\d{1,2})(?::(\d{2}))?$/)
  if (match24) {
    const hour = Number(match24[1])
    if (hour >= 0 && hour <= 23) return hour
  }
  return null
}

export function isSlotExpired(dateStr, slotStr, refNow = getNowIST()) {
  if (!dateStr || typeof dateStr !== 'string') return true
  const cleanDate = dateStr.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return true

  const now = refNow?.dateStr ? refNow : getNowIST()
  if (cleanDate < now.dateStr) return true
  if (cleanDate > now.dateStr) return false

  const startHour24 = parseSlotStartHour24(slotStr)
  if (startHour24 === null) return false

  return startHour24 <= now.hour24
}

export function isBookingPast(dateStr, slotStr, durationHours = 1, refNow = getNowIST()) {
  if (!dateStr || typeof dateStr !== 'string') return false
  const cleanDate = dateStr.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return false

  const now = refNow?.dateStr ? refNow : getNowIST()
  if (cleanDate < now.dateStr) return true
  if (cleanDate > now.dateStr) return false

  const startHour24 = parseSlotStartHour24(slotStr)
  if (startHour24 === null) return false
  const endHour24 = startHour24 + Math.max(1, Number(durationHours) || 1)
  return endHour24 <= now.hour24
}

export function categorizeBookingTimeline(dateStr, slotStr, durationHours = 1, refNow = getNowIST()) {
  const now = refNow?.dateStr ? refNow : getNowIST()
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr).trim())) {
    return 'upcoming'
  }
  const cleanDate = String(dateStr).trim()
  if (cleanDate < now.dateStr) return 'past'
  if (cleanDate > now.dateStr) return 'upcoming'

  if (isBookingPast(cleanDate, slotStr, durationHours, now)) {
    return 'past'
  }
  return 'today_live'
}

export function getRemainingSeconds(expiresAt, serverAdjustedNowMs = Date.now()) {
  if (!expiresAt) return 0
  const targetMs = typeof expiresAt === 'number' ? expiresAt : Date.parse(expiresAt)
  if (Number.isNaN(targetMs)) return 0
  return Math.max(0, Math.ceil((targetMs - serverAdjustedNowMs) / 1000))
}

export function formatCountdownMMSS(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}
