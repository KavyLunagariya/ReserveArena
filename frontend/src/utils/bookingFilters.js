import {
  categorizeBookingTimeline,
  getNowIST,
  parseSlotStartHour24,
} from './timeUtils.js'

export const DEFAULT_BOOKING_FILTERS = {
  day: 'all',
  timeWindow: 'all',
  exactHour: 'all',
  status: 'all',
  arena: 'all',
  timeline: 'all',
  searchQuery: '',
}

export const DEFAULT_ARENA_OPTIONS = [
  'Green Football Turf',
  'Bright Blue Pickleball Court',
  'Indoor Box Cricket Net',
]

export const TIME_WINDOW_OPTIONS = [
  { id: 'all', label: 'All Times' },
  { id: 'morning', label: 'Morning (06 AM – 12 PM)' },
  { id: 'afternoon', label: 'Afternoon (12 PM – 05 PM)' },
  { id: 'evening', label: 'Evening / Peak (05 PM – 11 PM)' },
]

export function extractBookingStartHours(booking) {
  const hours = new Set()
  if (Array.isArray(booking?.slots) && booking.slots.length > 0) {
    booking.slots.forEach((s) => {
      const h = parseSlotStartHour24(s)
      if (h !== null) hours.add(h)
    })
  }
  if (hours.size === 0) {
    const startH = parseSlotStartHour24(booking?.timeSlot || booking?.slot)
    if (startH !== null) {
      const duration = Math.max(1, Number(booking?.durationHours) || 1)
      for (let i = 0; i < duration; i += 1) {
        hours.add(startH + i)
      }
    }
  }
  return Array.from(hours)
}

export function hasActiveBookingFilters(filters) {
  if (!filters) return false
  return (
    filters.day !== 'all' ||
    filters.timeWindow !== 'all' ||
    filters.exactHour !== 'all' ||
    filters.status !== 'all' ||
    filters.arena !== 'all' ||
    filters.timeline !== 'all' ||
    Boolean(String(filters.searchQuery || '').trim())
  )
}

export function applyBookingFilters(
  bookings = [],
  filters = DEFAULT_BOOKING_FILTERS,
  refNowIST
) {
  const nowIST = refNowIST?.dateStr ? refNowIST : getNowIST()
  const query = String(filters.searchQuery || '')
    .trim()
    .toLowerCase()

  return bookings.filter((booking) => {
    const dateKey = String(booking.dateKey || booking.date || '').trim()
    const normalizedStatus = String(booking.status || 'pending').toLowerCase()
    const arenaName = String(booking.arenaName || booking.arena_name || '').trim()

    if (filters.day && filters.day !== 'all' && dateKey !== filters.day) {
      return false
    }

    if (filters.status && filters.status !== 'all' && normalizedStatus !== filters.status) {
      return false
    }

    if (filters.arena && filters.arena !== 'all' && arenaName !== filters.arena) {
      return false
    }

    if (filters.timeline && filters.timeline !== 'all') {
      const cat = categorizeBookingTimeline(
        dateKey,
        booking.timeSlot || booking.slot,
        booking.durationHours,
        nowIST
      )
      if (cat !== filters.timeline) return false
    }

    if (
      (filters.timeWindow && filters.timeWindow !== 'all') ||
      (filters.exactHour && filters.exactHour !== 'all')
    ) {
      const coveredHours = extractBookingStartHours(booking)
      if (coveredHours.length === 0) return false

      if (filters.timeWindow === 'morning') {
        if (!coveredHours.some((h) => h >= 6 && h < 12)) return false
      } else if (filters.timeWindow === 'afternoon') {
        if (!coveredHours.some((h) => h >= 12 && h < 17)) return false
      } else if (filters.timeWindow === 'evening') {
        if (!coveredHours.some((h) => h >= 17 && h <= 22)) return false
      }

      if (filters.exactHour && filters.exactHour !== 'all') {
        const targetHour = Number(filters.exactHour)
        if (!coveredHours.includes(targetHour)) return false
      }
    }

    if (query) {
      const haystack = [
        booking.displayId,
        booking.batchId,
        booking.userName,
        booking.userPhone,
        booking.userEmail,
        arenaName,
        booking.sport,
        booking.dateLabel,
        dateKey,
        booking.timeSlot,
        booking.paymentMethod,
        booking.paymentRef,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(query)) return false
    }

    return true
  })
}
