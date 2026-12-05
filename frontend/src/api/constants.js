import { getRollingScheduleDays } from '../utils/timeUtils'

export const HERO_TURF_IMAGE =
  'https://images.unsplash.com/photo-1570498839593-e565b39455fc?auto=format&fit=crop&w=1400&q=80'

export function getScheduleDays(numDays = 5) {
  return getRollingScheduleDays(numDays)
}

export const SCHEDULE_DAYS = getRollingScheduleDays(5)

export const DURATION_OPTIONS = [1, 2, 3, 4]

export function formatHourLabel(hour24) {
  const period = hour24 >= 12 ? 'PM' : 'AM'
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  return `${String(hour12).padStart(2, '0')}:00 ${period}`
}

export const TIME_SLOTS = Array.from({ length: 16 }, (_, idx) => {
  const hour24 = 6 + idx // 06:00 AM (6) to 09:00 PM (21, ending 10:00 PM)
  const label = formatHourLabel(hour24)
  const endLabel = formatHourLabel(hour24 + 1)
  const isPeak = hour24 >= 19
  const period = hour24 < 12 ? 'Morning' : hour24 < 19 ? 'Afternoon' : 'Evening Peak'
  return {
    hour24,
    id: label,
    range: `${label} - ${endLabel}`,
    label,
    endLabel,
    period,
    isPeak,
  }
})
