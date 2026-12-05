import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Timer,
  Trash2,
} from 'lucide-react'
import {
  DURATION_OPTIONS,
  formatHourLabel,
  TIME_SLOTS,
} from '../../api/constants'
import { useAuth } from '../../context/AuthContext'
import {
  formatCountdownMMSS,
  getNowIST,
  getRemainingSeconds,
  getRollingScheduleDays,
  isSlotExpired,
} from '../../utils/timeUtils'
import BookingSummary from './BookingSummary'
import EquipmentAddon from './EquipmentAddon'
import PaymentModal from './PaymentModal'

export default function SlotPicker({
  arenas,
  equipmentList = [],
  selectedArenaId,
  onSelectArena,
  highlightedSlotRange = '',
  bookings,
  holds = [],
  serverClockOffsetMs = 0,
  lastSyncIST = '',
  selectedSlots = [],
  onToggleSlot,
  onRemoveSlot,
  onClearSlots,
  onConfirmBatchBooking,
  onViewMyBookings,
}) {
  const { currentUser, updateUserPhone } = useAuth()
  const [durationHours, setDurationHours] = useState(1)
  const [selectedEquipmentIds, setSelectedEquipmentIds] = useState([])
  const [lastBatchConfirmed, setLastBatchConfirmed] = useState(null)
  const [bookingError, setBookingError] = useState('')
  const [isBooking, setIsBooking] = useState(false)
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false)
  const [modalError, setModalError] = useState('')
  const [nowTickIST, setNowTickIST] = useState(() => getNowIST())
  const [tickNowMs, setTickNowMs] = useState(() => Date.now())

  useEffect(() => {
    const hasActiveCountdowns = holds.length > 0 || selectedSlots.length > 0
    const intervalMs = hasActiveCountdowns ? 1000 : 30000
    const timer = setInterval(() => {
      setTickNowMs(Date.now())
      setNowTickIST(getNowIST())
    }, intervalMs)
    return () => clearInterval(timer)
  }, [holds.length, selectedSlots.length])

  const serverAdjustedNowMs = tickNowMs + serverClockOffsetMs

  const rollingDays = useMemo(
    () => getRollingScheduleDays(5),
    [nowTickIST.dateStr]
  )

  const selectedArena = useMemo(
    () => arenas.find((a) => a.id === selectedArenaId) || arenas[0],
    [arenas, selectedArenaId]
  )

  // Map every individual hourly slot range for active DB bookings (pending / confirmed)
  const arenaBookingsMap = useMemo(() => {
    const map = new Map()
    bookings.forEach((b) => {
      const normalizedStatus = String(b.status || '').toLowerCase()
      if (
        b.arenaId === selectedArena?.id &&
        (normalizedStatus === 'pending' || normalizedStatus === 'confirmed')
      ) {
        const coveredSlots =
          Array.isArray(b.slots) && b.slots.length > 0 ? b.slots : [b.timeSlot]
        coveredSlots.forEach((slotRange) => {
          map.set(`${b.dateKey}__${slotRange}`, {
            ...b,
            status: normalizedStatus,
          })
        })
      }
    })
    return map
  }, [bookings, selectedArena])

  // Map every individual hourly slot covered by the player's current multi-slot cart
  const selectedCartMap = useMemo(() => {
    const map = new Map()
    selectedSlots.forEach((item) => {
      const covered =
        Array.isArray(item.slots) && item.slots.length > 0 ? item.slots : [item.slot]
      covered.forEach((slotRange, idx) => {
        map.set(`${item.arenaId}__${item.date}__${slotRange}`, {
          item,
          isStart: idx === 0,
          hourNumber: idx + 1,
        })
      })
    })
    return map
  }, [selectedSlots])

  // Map every active 5-minute temporary cart hold for the selected arena
  const arenaHoldsMap = useMemo(() => {
    const map = new Map()
    holds.forEach((hold) => {
      if (Number(hold.arenaId) !== Number(selectedArena?.id)) return
      const expiresAtMs = Date.parse(hold.expiresAt)
      if (Number.isNaN(expiresAtMs) || expiresAtMs <= serverAdjustedNowMs) return
      map.set(`${hold.date}__${hold.slot}`, {
        ...hold,
        expiresAtMs,
        isMine: Number(hold.holderUserId) === Number(currentUser?.id),
      })
    })
    return map
  }, [currentUser?.id, holds, selectedArena?.id, serverAdjustedNowMs])

  const selectedCountByArena = useMemo(() => {
    const counts = new Map()
    selectedSlots.forEach((item) => {
      counts.set(item.arenaId, (counts.get(item.arenaId) || 0) + 1)
    })
    return counts
  }, [selectedSlots])

  const canFitDuration = useCallback(
    (arenaId, dateKey, startHourIndex, dur) => {
      if (startHourIndex < 0 || startHourIndex + dur > TIME_SLOTS.length) {
        return false
      }
      for (let offset = 0; offset < dur; offset += 1) {
        const slotObj = TIME_SLOTS[startHourIndex + offset]
        if (isSlotExpired(dateKey, slotObj.range, nowTickIST)) {
          return false
        }
        if (arenaBookingsMap.has(`${dateKey}__${slotObj.range}`)) {
          return false
        }
        if (selectedCartMap.has(`${arenaId}__${dateKey}__${slotObj.range}`)) {
          return false
        }
        const holdEntry = arenaHoldsMap.get(`${dateKey}__${slotObj.range}`)
        if (holdEntry && !holdEntry.isMine) {
          return false
        }
      }
      return true
    },
    [arenaBookingsMap, arenaHoldsMap, nowTickIST, selectedCartMap]
  )

  const handleToggleEquipment = (eqId) => {
    setSelectedEquipmentIds((prev) =>
      prev.includes(eqId) ? prev.filter((id) => id !== eqId) : [...prev, eqId]
    )
  }

  const handleArenaSwitch = (arenaId) => {
    onSelectArena(arenaId)
    setBookingError('')
  }

  const selectedEquipment = useMemo(
    () => equipmentList.filter((item) => selectedEquipmentIds.includes(item.id)),
    [equipmentList, selectedEquipmentIds]
  )

  const handleCellClick = async (day, slotObj, slotIndex) => {
    if (!selectedArena) return
    setLastBatchConfirmed(null)
    setBookingError('')

    const cartLookup = selectedCartMap.get(
      `${selectedArena.id}__${day.key}__${slotObj.range}`
    )
    if (cartLookup) {
      // Toggle off the selected cart item containing this slot
      onRemoveSlot(cartLookup.item.key)
      return
    }

    if (isSlotExpired(day.key, slotObj.range, nowTickIST)) {
      setBookingError(`Slot ${slotObj.range} on ${day.fullLabel} has already passed.`)
      return
    }

    if (!canFitDuration(selectedArena.id, day.key, slotIndex, durationHours)) {
      return
    }

    const coveredSlots = Array.from({ length: durationHours }, (_, idx) =>
      TIME_SLOTS[slotIndex + idx].range
    )
    const endLabel = formatHourLabel(slotObj.hour24 + durationHours)
    const displayRange = `${slotObj.label} - ${endLabel}`
    const hourlyRate = slotObj.isPeak
      ? selectedArena.peakRate
      : selectedArena.baseRate
    const itemPrice = hourlyRate * durationHours

    const toggleResult = await onToggleSlot({
      key: `${selectedArena.id}__${day.key}__${slotObj.range}__${durationHours}h`,
      arenaId: selectedArena.id,
      arenaName: selectedArena.name,
      sport: selectedArena.sport,
      date: day.key,
      dayLabel: day.fullLabel,
      slot: displayRange,
      startSlot: slotObj.label,
      slots: coveredSlots,
      durationHours,
      isPeak: slotObj.isPeak,
      price: itemPrice,
    })
    if (toggleResult && toggleResult.ok === false && toggleResult.error) {
      setBookingError(toggleResult.error)
    }
  }

  const handleOpenPaymentModal = () => {
    if (selectedSlots.length === 0 || isBooking) return
    setBookingError('')
    setModalError('')
    setIsPaymentModalOpen(true)
  }

  const handleConfirmAll = async ({ userPhone, paymentMethod, paymentRef }) => {
    if (selectedSlots.length === 0 || isBooking) return
    setBookingError('')
    setModalError('')
    setIsBooking(true)

    const result = await onConfirmBatchBooking({
      userPhone,
      paymentMethod,
      paymentRef,
      items: selectedSlots.map((item) => ({
        arenaId: item.arenaId,
        arenaName: item.arenaName,
        date: item.date,
        startSlot: item.startSlot,
        slot: item.slot,
        durationHours: item.durationHours,
      })),
      equipment: selectedEquipment.map((eq) => ({
        id: eq.id,
        name: eq.name,
        price: eq.price,
      })),
    })

    setIsBooking(false)

    if (result?.ok) {
      updateUserPhone?.(userPhone)
      setIsPaymentModalOpen(false)
      setLastBatchConfirmed({
        batchId: result.batchId,
        bookings: result.bookings || [],
        totalAmount: result.totalAmount || 0,
      })
      onClearSlots()
      setSelectedEquipmentIds([])
    } else {
      const msg = result?.error || 'Unable to confirm batch reservation.'
      setModalError(msg)
      setBookingError(msg)
    }
  }

  if (!selectedArena) return null

  return (
    <section
      id="schedule-section"
      className="bg-[#172F25] rounded-2xl border border-[#27493B] shadow-xs overflow-hidden"
    >
      {/* Header & Arena Selector Strip */}
      <div className="border-b border-[#27493B] bg-[#101820]/60 px-5 sm:px-8 py-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A3FF12]">
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  Live Rolling Schedule · {rollingDays[0]?.dateLabel} –{' '}
                  {rollingDays[rollingDays.length - 1]?.dateLabel} · 06:00 AM – 10:00 PM
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#101820] border border-[#27493B] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                <Clock className="w-3 h-3 text-[#22C55E]" />
                Facility Time (IST): {nowTickIST.formattedTime} · {rollingDays[0]?.dateLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#A3FF12]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#A3FF12] animate-pulse" />
                Live Sync (15s){lastSyncIST ? ` · ${lastSyncIST}` : ''}
              </span>
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white mt-1">
              Select One or More Time Slots
            </h2>
            <p className="text-sm text-[#A7B0AA] mt-1">
              Click any open cells across the live 5-day rolling schedule (and across arenas) to build your cart, then pay in one checkout.
            </p>
          </div>

          {/* Arena Pills */}
          <div className="flex flex-wrap gap-2">
            {arenas.map((arena) => {
              const active = arena.id === selectedArena.id
              const cartCount = selectedCountByArena.get(arena.id) || 0
              return (
                <button
                  key={arena.id}
                  type="button"
                  onClick={() => handleArenaSwitch(arena.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#22C55E] text-[#101820] border-[#22C55E] shadow-xs'
                      : 'bg-[#101820] text-[#A7B0AA] border-[#27493B] hover:border-[#22C55E]/60 hover:text-white'
                  }`}
                >
                  <span>{arena.name}</span>
                  {cartCount > 0 && (
                    <span
                      className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold ${
                        active
                          ? 'bg-[#101820] text-[#A3FF12]'
                          : 'bg-[#22C55E] text-[#101820]'
                      }`}
                    >
                      {cartCount}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Duration Pill Bar + Cart Status Bar + Legend */}
        <div className="mt-5 pt-4 border-t border-[#27493B] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white">
                <Timer className="w-4 h-4 text-[#A3FF12]" />
                <span>Duration per click:</span>
              </span>
              <div
                role="group"
                aria-label="Booking duration"
                className="inline-flex items-center gap-1 rounded-xl bg-[#101820] border border-[#27493B] p-1"
              >
                {DURATION_OPTIONS.map((opt) => {
                  const isActive = durationHours === opt
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setDurationHours(opt)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#22C55E] text-[#101820] shadow-xs'
                          : 'text-[#A7B0AA] hover:text-white hover:bg-[#172F25]'
                      }`}
                    >
                      {opt} {opt === 1 ? 'Hr' : 'Hrs'}
                    </button>
                  )
                })}
              </div>
            </div>

            {selectedSlots.length > 0 && (
              <div className="inline-flex items-center gap-2.5 rounded-xl bg-[#101820] border border-[#22C55E]/40 text-white px-3 py-1.5 text-xs font-semibold">
                <span className="text-[#A3FF12]">
                  {selectedSlots.length} {selectedSlots.length === 1 ? 'slot' : 'slots'} in cart
                </span>
                <button
                  type="button"
                  onClick={onClearSlots}
                  className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 text-rose-300 px-2 py-0.5 text-[11px] hover:bg-rose-500/30 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear All</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#A7B0AA]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-[#27493B] bg-[#101820] inline-block" />
              Standard (₹{selectedArena.baseRate.toLocaleString('en-IN')}/hr)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-[#A3FF12]/45 bg-[#A3FF12]/15 inline-block" />
              Peak 7–10 PM (₹{selectedArena.peakRate.toLocaleString('en-IN')}/hr)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-[#22C55E] inline-block" />
              Selected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-amber-400/50 bg-amber-500/20 inline-block" />
              Pending / Held
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-[#27493B] bg-[#101820]/60 inline-block" />
              Booked
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-[#27493B]/60 bg-[#101820]/30 inline-block" />
              Expired / Closed
            </span>
          </div>
        </div>
      </div>

      <div className="p-5 sm:p-8 space-y-6">
        {/* Error Alert */}
        {bookingError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-xs sm:text-sm font-medium text-rose-200"
          >
            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{bookingError}</span>
          </div>
        )}

        {/* Batch Confirmation Banner */}
        {lastBatchConfirmed && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#101820] border border-[#22C55E]/40 px-4 py-3.5 text-white">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#A3FF12] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold">
                  {lastBatchConfirmed.bookings.length}{' '}
                  {lastBatchConfirmed.bookings.length === 1 ? 'Slot' : 'Slots'} Submitted — Pending
                  Admin Approval ({lastBatchConfirmed.batchId})
                </p>
                <p className="text-xs text-[#A7B0AA] mt-0.5">
                  Grand Total ₹{lastBatchConfirmed.totalAmount.toLocaleString('en-IN')} under{' '}
                  {currentUser?.name || 'Player'}. All selected slots are now reserved on the schedule.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onViewMyBookings}
              className="shrink-0 px-3.5 py-2 rounded-lg bg-[#22C55E] text-[#101820] text-xs font-semibold hover:bg-[#16A34A] transition-colors cursor-pointer"
            >
              View My Bookings
            </button>
          </div>
        )}

        {/* 5-Day Schedule Matrix (16 Continuous Hourly Rows: 06:00 AM - 10:00 PM) */}
        <div className="overflow-x-auto pb-1">
          <div className="min-w-[700px]">
            <div className="grid grid-cols-6 gap-2 mb-2.5">
              <div className="flex items-end pb-2 pl-2 text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]">
                Hourly Slot
              </div>
              {rollingDays.map((day) => (
                <div
                  key={day.key}
                  className={`rounded-xl border px-3 py-2 text-center ${
                    day.isToday
                      ? 'bg-[#22C55E]/15 border-[#22C55E]/50'
                      : 'bg-[#101820] border-[#27493B]'
                  }`}
                >
                  <div
                    className={`text-xs font-semibold uppercase tracking-wider ${
                      day.isToday ? 'text-[#A3FF12]' : 'text-[#A7B0AA]'
                    }`}
                  >
                    {day.shortDay}
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">
                    {day.dateLabel}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              {TIME_SLOTS.map((slot, slotIndex) => (
                <div
                  key={slot.id}
                  id={`slot-row-${slot.hour24}`}
                  data-slot-range={slot.range}
                  className={`grid grid-cols-6 gap-2 items-stretch rounded-xl transition-all ${
                    highlightedSlotRange === slot.range
                      ? 'ring-2 ring-[#A3FF12] ring-offset-2 ring-offset-[#172F25] bg-[#22C55E]/10 p-1 -m-1'
                      : ''
                  }`}
                >
                  {/* Time Label Column */}
                  <div
                    className={`flex flex-col justify-center rounded-xl px-3 py-2 border ${
                      slot.isPeak
                        ? 'bg-[#101820] border-[#A3FF12]/35'
                        : 'bg-[#101820] border-[#27493B]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Clock className="w-3.5 h-3.5 text-[#A7B0AA] shrink-0" />
                      <span>{slot.range}</span>
                    </div>
                    <span
                      className={`text-[10px] font-medium mt-0.5 inline-flex items-center gap-1 ${
                        slot.isPeak ? 'text-[#A3FF12]' : 'text-[#A7B0AA]'
                      }`}
                    >
                      {slot.isPeak && <Flame className="w-3 h-3" />}
                      {slot.isPeak ? 'Peak Hour' : slot.period}
                    </span>
                  </div>

                  {/* 5 Day Cells */}
                  {rollingDays.map((day) => {
                    const cellKey = `${day.key}__${slot.range}`
                    const existingBooking = arenaBookingsMap.get(cellKey)
                    const isBooked = Boolean(existingBooking)
                    const isPendingSlot = existingBooking?.status === 'pending'
                    const isExpired = isSlotExpired(day.key, slot.range, nowTickIST)

                    const cartEntry = selectedCartMap.get(
                      `${selectedArena.id}__${day.key}__${slot.range}`
                    )
                    const isSelected = Boolean(cartEntry)
                    const holdEntry = arenaHoldsMap.get(cellKey)
                    const isHeldByOther = Boolean(holdEntry && !holdEntry.isMine)
                    const holdExpiresAt =
                      cartEntry?.item?.expiresAt || holdEntry?.expiresAt
                    const holdCountdownText = holdExpiresAt
                      ? formatCountdownMMSS(
                          getRemainingSeconds(holdExpiresAt, serverAdjustedNowMs)
                        )
                      : ''
                    const canAddBlock =
                      !isBooked &&
                      !isExpired &&
                      !isHeldByOther &&
                      !isSelected &&
                      canFitDuration(selectedArena.id, day.key, slotIndex, durationHours)

                    const slotRate = slot.isPeak
                      ? selectedArena.peakRate
                      : selectedArena.baseRate
                    const cellDisabled =
                      isBooked ||
                      isExpired ||
                      isHeldByOther ||
                      (!isSelected && !canAddBlock)

                    return (
                      <button
                        key={`${day.key}-${slot.id}`}
                        type="button"
                        disabled={cellDisabled}
                        aria-pressed={isSelected}
                        title={
                          isBooked
                            ? `Already ${isPendingSlot ? 'pending approval' : 'booked'}`
                            : isExpired
                            ? 'Time has passed — slot closed'
                            : isHeldByOther
                            ? "Temporarily locked in another player's checkout"
                            : isSelected
                            ? `Click to remove ${cartEntry.item.slot} from checkout`
                            : !canAddBlock
                            ? `Cannot fit a ${durationHours}-hour block starting here`
                            : `Add ${durationHours}h starting ${slot.label} to checkout`
                        }
                        onClick={() => handleCellClick(day, slot, slotIndex)}
                        className={`relative flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition-all ${
                          isPendingSlot
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-300 cursor-not-allowed'
                            : isBooked
                            ? 'bg-[#101820]/70 border-[#27493B] text-[#A7B0AA]/50 cursor-not-allowed'
                            : isExpired
                            ? 'bg-[#101820]/35 border-[#27493B]/60 text-[#A7B0AA]/40 cursor-not-allowed opacity-70'
                            : isHeldByOther
                            ? 'bg-amber-500/15 border-amber-400/50 text-amber-300 cursor-not-allowed'
                            : isSelected
                            ? 'bg-[#22C55E] border-[#A3FF12] text-[#101820] shadow-sm cursor-pointer scale-[1.01]'
                            : !canAddBlock
                            ? 'bg-[#101820]/40 border-[#27493B]/60 text-[#A7B0AA]/40 cursor-not-allowed'
                            : slot.isPeak
                            ? 'bg-[#101820] border-[#A3FF12]/40 text-white hover:border-[#A3FF12] hover:bg-[#1E3B2F] cursor-pointer'
                            : 'bg-[#101820] border-[#27493B] text-white hover:border-[#22C55E] hover:bg-[#1E3B2F] cursor-pointer'
                        }`}
                      >
                        {isBooked ? (
                          <>
                            <span className="text-[11px] font-medium line-through">
                              {slot.label}
                            </span>
                            <span
                              className={`text-[10px] font-semibold uppercase tracking-wide mt-0.5 ${
                                isPendingSlot ? 'text-amber-300' : 'text-[#A7B0AA]/60'
                              }`}
                            >
                              {isPendingSlot ? 'PENDING' : 'BOOKED'}
                            </span>
                          </>
                        ) : isExpired ? (
                          <>
                            <span className="text-[11px] font-medium line-through">
                              {slot.label}
                            </span>
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#A7B0AA]/50 mt-0.5">
                              CLOSED
                            </span>
                          </>
                        ) : isHeldByOther ? (
                          <>
                            <span className="text-[10px] font-bold uppercase tracking-wide text-amber-300">
                              HELD BY PLAYER
                            </span>
                            <span className="text-[10px] font-mono font-semibold text-[#A3FF12] mt-0.5 tabular-nums">
                              {holdCountdownText}
                            </span>
                          </>
                        ) : isSelected ? (
                          <>
                            <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#101820]">
                              <Check className="w-3.5 h-3.5 text-[#101820]" />
                              <span>₹{slotRate.toLocaleString('en-IN')}</span>
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-wide text-[#101820] mt-0.5 tabular-nums">
                              {holdCountdownText
                                ? `IN YOUR CART · ${holdCountdownText}`
                                : cartEntry.item.durationHours > 1
                                ? `SELECTED (${cartEntry.hourNumber}/${cartEntry.item.durationHours})`
                                : 'IN YOUR CART'}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-xs sm:text-sm font-bold text-white">
                              ₹{slotRate.toLocaleString('en-IN')}
                            </span>
                            <span
                              className={`text-[10px] font-semibold mt-0.5 ${
                                !canAddBlock
                                  ? 'text-[#A7B0AA]/40'
                                  : slot.isPeak
                                  ? 'text-[#A3FF12]'
                                  : 'text-[#22C55E]'
                              }`}
                            >
                              {!canAddBlock
                                ? `Needs ${durationHours}h`
                                : slot.isPeak
                                ? 'Peak'
                                : 'Open'}
                            </span>
                          </>
                        )}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Equipment Add-ons + Unified Multi-Slot Checkout Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-7">
            <EquipmentAddon
              equipmentList={equipmentList}
              selectedIds={selectedEquipmentIds}
              onToggle={handleToggleEquipment}
            />
          </div>

          <div className="lg:col-span-5">
            <BookingSummary
              selectedSlots={selectedSlots}
              selectedEquipment={selectedEquipment}
              currentUser={currentUser}
              serverAdjustedNowMs={serverAdjustedNowMs}
              isBooking={isBooking}
              onRemoveSlot={onRemoveSlot}
              onClearSlots={() => onClearSlots(false)}
              onConfirmAll={handleOpenPaymentModal}
            />
          </div>
        </div>
      </div>

      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => !isBooking && setIsPaymentModalOpen(false)}
        selectedSlots={selectedSlots}
        onRemoveSlot={onRemoveSlot}
        selectedEquipment={selectedEquipment}
        equipmentList={equipmentList}
        currentUser={currentUser}
        onConfirmBooking={handleConfirmAll}
        isSubmitting={isBooking}
        errorMessage={modalError}
      />
    </section>
  )
}
