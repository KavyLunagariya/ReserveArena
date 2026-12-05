import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Flame,
  Loader2,
  Mail,
  Package,
  Phone,
  RotateCcw,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react'
import { categorizeBookingTimeline, getNowIST } from '../../utils/timeUtils'
import BookingFilterBar, {
  applyBookingFilters,
  DEFAULT_BOOKING_FILTERS,
  hasActiveBookingFilters,
} from '../BookingFilterBar'

function getStatusBadge(rawStatus) {
  const status = String(rawStatus || 'pending').toLowerCase()
  if (status === 'confirmed') {
    return {
      label: 'CONFIRMED',
      classes: 'bg-[#22C55E]/15 text-[#A3FF12] border-[#22C55E]/40',
    }
  }
  if (status === 'cancelled') {
    return {
      label: 'CANCELLED',
      classes: 'bg-rose-500/15 text-rose-300 border-rose-400/40',
    }
  }
  return {
    label: 'PENDING APPROVAL',
    classes: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
  }
}

export default function BookedSlotsList({
  bookings = [],
  onUpdateStatus,
  onViewAdminPortal,
}) {
  const [filters, setFilters] = useState(() => ({ ...DEFAULT_BOOKING_FILTERS }))
  const [copiedId, setCopiedId] = useState(null)
  const [updatingId, setUpdatingId] = useState(null)
  const [actionError, setActionError] = useState('')
  const [nowTickIST, setNowTickIST] = useState(() => getNowIST())

  useEffect(() => {
    const timer = setInterval(() => {
      setNowTickIST(getNowIST())
    }, 30000)
    return () => clearInterval(timer)
  }, [])

  const counts = useMemo(() => {
    const confirmed = bookings.filter(
      (b) => String(b.status || '').toLowerCase() === 'confirmed'
    ).length
    const pending = bookings.filter(
      (b) => String(b.status || '').toLowerCase() === 'pending'
    ).length
    return {
      confirmed,
      pending,
      all: bookings.length,
    }
  }, [bookings])

  const confirmedRevenue = useMemo(
    () =>
      bookings
        .filter((b) => String(b.status || '').toLowerCase() === 'confirmed')
        .reduce((sum, b) => sum + Number(b.totalPrice ?? b.amount ?? 0), 0),
    [bookings]
  )

  const filteredBookings = useMemo(
    () => applyBookingFilters(bookings, filters, nowTickIST),
    [bookings, filters, nowTickIST]
  )
  const filtersActive = hasActiveBookingFilters(filters)

  const handleCopyPhone = async (bookingKey, phone) => {
    if (!phone) return
    try {
      await navigator.clipboard.writeText(phone)
      setCopiedId(bookingKey)
      setTimeout(() => {
        setCopiedId((prev) => (prev === bookingKey ? null : prev))
      }, 1500)
    } catch {
      // Ignore clipboard failure
    }
  }

  const handleStatusChange = async (booking, nextStatus) => {
    if (!onUpdateStatus) return
    const targetId = booking._id || booking.id
    const actionKey = `${targetId}:${nextStatus}`
    setActionError('')
    setUpdatingId(actionKey)
    const result = await onUpdateStatus(targetId, nextStatus)
    setUpdatingId(null)
    if (result && result.ok === false && result.error) {
      setActionError(result.error)
    }
  }

  return (
    <section className="space-y-6">
      {/* Header Summary Card */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 bg-[#172F25] rounded-2xl border border-[#27493B] p-6 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A3FF12]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Owner Admin · Confirmed Slot Directory</span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#101820] border border-[#27493B] px-2.5 py-0.5 text-[11px] font-semibold text-white">
              <Clock className="w-3 h-3 text-[#22C55E]" />
              Facility Time (IST): {nowTickIST.formattedTime} · {nowTickIST.dateStr}
            </span>
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white mt-1">
            Booked Slots
          </h2>
          <p className="text-sm text-[#A7B0AA] mt-1">
            Confirmed player reservations across all arenas with complete contact, schedule, and
            payment details.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl bg-[#101820] border border-[#27493B] px-4 py-2.5 text-right">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#A7B0AA]">
              Confirmed Slots
            </div>
            <div className="text-lg font-bold text-white tabular-nums">
              {counts.confirmed}{' '}
              <span className="text-xs font-medium text-[#A3FF12]">
                (₹{confirmedRevenue.toLocaleString('en-IN')})
              </span>
            </div>
          </div>

          {onViewAdminPortal && (
            <button
              type="button"
              onClick={onViewAdminPortal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#22C55E] text-[#101820] text-sm font-semibold hover:bg-[#16A34A] transition-colors cursor-pointer"
            >
              <span>Open Admin Portal</span>
            </button>
          )}
        </div>
      </div>

      {/* Shared Day-Wise & Time-Wise Filter Bar */}
      <BookingFilterBar
        bookings={bookings}
        filters={filters}
        onChangeFilters={setFilters}
        totalCount={bookings.length}
        filteredCount={filteredBookings.length}
        showSearch
        showTimeline
        searchPlaceholder="Search by player, phone, email, or arena..."
        nowIST={nowTickIST}
      />

      {actionError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-sm text-rose-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Booked Slots Grid */}
      {filteredBookings.length === 0 ? (
        <div className="bg-[#172F25] rounded-2xl border border-[#27493B] p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#101820] border border-[#27493B] text-[#A7B0AA]">
            <CalendarCheck2 className="w-6 h-6" />
          </div>
          <h3 className="font-serif text-xl font-semibold text-white mt-4">
            No Matching Reservations
          </h3>
          <p className="text-sm text-[#A7B0AA] mt-1 max-w-md mx-auto">
            {filtersActive
              ? 'No bookings matched your selected day, time, status, or search filters.'
              : 'No reservations found in the directory yet.'}
          </p>
          {filtersActive && (
            <button
              type="button"
              onClick={() => setFilters({ ...DEFAULT_BOOKING_FILTERS })}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#22C55E] text-[#101820] text-xs font-semibold hover:bg-[#16A34A] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Filters</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredBookings.map((booking) => {
            const targetId = booking._id || booking.id
            const badge = getStatusBadge(booking.status)
            const normalizedStatus = String(booking.status || 'pending').toLowerCase()
            const amountPaid = booking.totalPrice ?? booking.amount ?? 0
            const equipmentList = Array.isArray(booking.equipment)
              ? booking.equipment
              : []
            const cleanTel = String(booking.userPhone || '').replace(/[^\d+]/g, '')
            const isConfirming = updatingId === `${targetId}:confirmed`
            const isCancelling = updatingId === `${targetId}:cancelled`
            const isBusy = isConfirming || isCancelling
            const timelineCat = categorizeBookingTimeline(
              booking.dateKey || booking.date,
              booking.timeSlot,
              booking.durationHours,
              nowTickIST
            )
            const isPastCompleted =
              timelineCat === 'past' && normalizedStatus !== 'cancelled'

            return (
              <article
                key={targetId}
                className={`bg-[#172F25] rounded-2xl border border-[#27493B] p-6 shadow-xs flex flex-col justify-between gap-4 hover:border-[#22C55E]/50 transition-colors ${
                  timelineCat === 'past' ? 'opacity-80' : ''
                }`}
              >
                <div>
                  {/* Booking ID & Status Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#A3FF12]">
                          {booking.displayId || `BK-${booking.id}`}
                        </span>
                        {booking.batchId && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#101820] text-[#A3FF12] border border-[#22C55E]/30">
                            {booking.batchId}
                          </span>
                        )}
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#101820] text-white border border-[#27493B]">
                          {booking.sport}
                        </span>
                      </div>
                      <h3 className="font-serif text-xl font-semibold text-white mt-1.5">
                        {booking.arenaName}
                      </h3>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide border ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                      {isPastCompleted && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide border border-[#27493B] bg-[#101820] text-[#A7B0AA]">
                          COMPLETED
                        </span>
                      )}
                      {timelineCat === 'today_live' && normalizedStatus !== 'cancelled' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide border border-[#A3FF12]/40 bg-[#A3FF12]/15 text-[#A3FF12]">
                          TODAY LIVE
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Player Personal Contact Details Card */}
                  <div className="mt-4 rounded-xl bg-[#101820] border border-[#27493B] p-3.5 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA]">
                      Player Contact Details
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                        <User className="w-4 h-4 text-[#22C55E]" />
                        <span>{booking.userName || `Member #${booking.userId}`}</span>
                        <span className="font-mono text-xs font-normal text-[#A7B0AA]">
                          #{booking.userId}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm pt-0.5">
                      {booking.userPhone ? (
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={cleanTel ? `tel:${cleanTel}` : undefined}
                            className="inline-flex items-center gap-1.5 font-mono font-medium text-white hover:text-[#A3FF12] transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5 text-[#22C55E]" />
                            <span>{booking.userPhone}</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyPhone(targetId, booking.userPhone)}
                            title="Copy phone number"
                            aria-label={`Copy phone number ${booking.userPhone}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#27493B] bg-[#172F25] text-[11px] font-medium text-[#A7B0AA] hover:border-[#22C55E] hover:text-white transition-colors cursor-pointer"
                          >
                            {copiedId === targetId ? (
                              <>
                                <Check className="w-3 h-3 text-[#22C55E]" />
                                <span className="text-[#A3FF12]">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#A7B0AA]/70">
                          <Phone className="w-3.5 h-3.5" />
                          <span>No phone saved</span>
                        </span>
                      )}

                      {booking.userEmail ? (
                        <a
                          href={`mailto:${booking.userEmail}`}
                          className="inline-flex items-center gap-1.5 text-[#A7B0AA] hover:text-[#A3FF12] transition-colors truncate"
                        >
                          <Mail className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                          <span className="truncate">{booking.userEmail}</span>
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#A7B0AA]/70">
                          <Mail className="w-3.5 h-3.5" />
                          <span>No email</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Date & Time Row */}
                  <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-[#101820] border border-[#27493B] px-3.5 py-2.5 text-xs sm:text-sm">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                      <CalendarCheck2 className="w-4 h-4 text-[#22C55E]" />
                      {booking.dateLabel}
                    </span>
                    <span className="text-[#27493B]">|</span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#A7B0AA]">
                      <Clock className="w-4 h-4 text-[#A7B0AA]" />
                      {booking.timeSlot}
                      {booking.durationHours > 1 && (
                        <span className="text-xs font-semibold text-[#A3FF12]">
                          ({booking.durationHours} hrs)
                        </span>
                      )}
                    </span>
                    {booking.isPeak && (
                      <span className="inline-flex items-center gap-1 ml-auto px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#A3FF12]/15 text-[#A3FF12]">
                        <Flame className="w-3 h-3 text-[#A3FF12]" />
                        Peak
                      </span>
                    )}
                  </div>

                  {/* Equipment Add-ons */}
                  <div className="mt-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A7B0AA] mb-1.5">
                      <Package className="w-3.5 h-3.5" />
                      <span>Equipment Add-ons</span>
                    </div>
                    {equipmentList.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {equipmentList.map((eq, idx) => {
                          const name = typeof eq === 'string' ? eq : eq?.name
                          const price = typeof eq === 'object' ? eq?.price : null
                          return (
                            <span
                              key={`${targetId}-eq-${eq?.id || name || idx}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#101820] border border-[#27493B] text-xs font-medium text-white"
                            >
                              {name}
                              {price ? (
                                <span className="text-[#A3FF12]">· ₹{price}</span>
                              ) : null}
                            </span>
                          )
                        })}
                      </div>
                    ) : (
                      <span className="text-xs text-[#A7B0AA]/70">No equipment add-ons</span>
                    )}
                  </div>
                </div>

                {/* Payment & Quick Action Footer */}
                <div className="pt-4 border-t border-[#27493B] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs text-[#A7B0AA]">
                      <CreditCard className="w-3.5 h-3.5 text-[#22C55E]" />
                      <span>{booking.paymentMethod || 'UPI'}</span>
                      {booking.paymentRef && (
                        <span className="font-mono text-[11px] text-[#A3FF12]">
                          · {booking.paymentRef}
                        </span>
                      )}
                    </div>
                    <div className="font-serif text-xl font-bold text-[#A3FF12] tabular-nums mt-0.5">
                      ₹{Number(amountPaid).toLocaleString('en-IN')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {normalizedStatus === 'pending' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(booking, 'confirmed')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#22C55E] text-[#101820] text-xs font-semibold hover:bg-[#16A34A] transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isConfirming ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Confirm Slot</span>
                      </button>
                    )}

                    {normalizedStatus !== 'cancelled' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(booking, 'cancelled')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-400/40 bg-rose-500/15 text-rose-300 text-xs font-semibold hover:bg-rose-500/25 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isCancelling ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>Cancel Slot</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
