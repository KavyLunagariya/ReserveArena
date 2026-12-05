import { useMemo, useState } from 'react'
import {
  CalendarCheck2,
  Clock,
  CreditCard,
  Flame,
  Package,
  Phone,
  PlusCircle,
  RotateCcw,
  Ticket,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import BookingFilterBar, {
  applyBookingFilters,
  DEFAULT_BOOKING_FILTERS,
  hasActiveBookingFilters,
} from '../BookingFilterBar'

export default function MyBookingsList({ bookings, onBookNew }) {
  const { currentUser } = useAuth()
  const [filters, setFilters] = useState(() => ({ ...DEFAULT_BOOKING_FILTERS }))

  const personalBookings = useMemo(
    () =>
      bookings.filter(
        (booking) => String(booking.userId) === String(currentUser?.id ?? '')
      ),
    [bookings, currentUser?.id]
  )

  const filteredBookings = useMemo(
    () => applyBookingFilters(personalBookings, filters),
    [personalBookings, filters]
  )

  const filteredTotal = useMemo(
    () =>
      filteredBookings
        .filter((booking) => String(booking.status || '').toLowerCase() !== 'cancelled')
        .reduce((sum, booking) => sum + Number(booking.totalPrice || 0), 0),
    [filteredBookings]
  )

  const filtersActive = hasActiveBookingFilters(filters)

  const getStatusBadge = (rawStatus) => {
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

  return (
    <section className="space-y-6">
      {/* Header Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-[#172F25] rounded-2xl border border-[#27493B] p-6 shadow-xs">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A3FF12]">
            <Ticket className="w-3.5 h-3.5" />
            <span>Member Reservations · {currentUser?.name || 'Member'}</span>
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white mt-1">
            My Bookings &amp; Passes
          </h2>
          <p className="text-sm text-[#A7B0AA] mt-1">
            All active turf and court passes registered under your club profile.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="rounded-xl bg-[#101820] border border-[#27493B] px-4 py-2.5 text-right">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#A7B0AA]">
              Passes Summary
            </div>
            <div className="text-sm sm:text-base font-bold text-white tabular-nums">
              Showing {filteredBookings.length} of {personalBookings.length} passes{' '}
              <span className="text-xs font-semibold text-[#A3FF12]">
                · ₹{filteredTotal.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onBookNew}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#22C55E] text-[#101820] text-sm font-semibold hover:bg-[#16A34A] transition-colors shadow-xs cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>New Booking</span>
          </button>
        </div>
      </div>

      {/* Shared Day-Wise & Time-Wise Filter Bar */}
      <BookingFilterBar
        bookings={personalBookings}
        filters={filters}
        onChangeFilters={setFilters}
        totalCount={personalBookings.length}
        filteredCount={filteredBookings.length}
      />

      {/* Reservations List */}
      {personalBookings.length === 0 ? (
        <div className="bg-[#172F25] rounded-2xl border border-[#27493B] p-10 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#101820] border border-[#22C55E]/35 text-[#22C55E]">
            <CalendarCheck2 className="w-6 h-6" />
          </div>
          <h3 className="font-serif text-xl font-semibold text-white mt-4">
            No bookings for {currentUser?.name || 'Member'} yet
          </h3>
          <p className="text-sm text-[#A7B0AA] max-w-md mx-auto mt-1.5">
            Switch to the Schedule tab or click below to pick a court and time slot for this week.
          </p>
          <button
            type="button"
            onClick={onBookNew}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#22C55E] text-[#101820] text-sm font-semibold hover:bg-[#16A34A] transition-colors cursor-pointer"
          >
            Browse Arenas &amp; Slots
          </button>
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="bg-[#172F25] rounded-2xl border border-[#27493B] p-10 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#101820] border border-[#22C55E]/35 text-[#A3FF12]">
            <CalendarCheck2 className="w-6 h-6" />
          </div>
          <h3 className="font-serif text-xl font-semibold text-white mt-4">
            No bookings match your selected day/time filter
          </h3>
          <p className="text-sm text-[#A7B0AA] max-w-md mx-auto mt-1.5">
            Try switching the day, time window, status, or arena filters above to see your passes.
          </p>
          {filtersActive && (
            <button
              type="button"
              onClick={() => setFilters({ ...DEFAULT_BOOKING_FILTERS })}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#22C55E] text-[#101820] text-sm font-semibold hover:bg-[#16A34A] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Clear Filters</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBookings.map((booking) => (
            <article
              key={booking.id}
              className="flex flex-col justify-between bg-[#172F25] rounded-2xl border border-[#27493B] p-5 sm:p-6 shadow-xs hover:border-[#22C55E]/50 transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-[#A3FF12]">
                        {booking.displayId || booking.id}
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

                  {(() => {
                    const badge = getStatusBadge(booking.status)
                    return (
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide border ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                    )
                  })()}
                </div>

                {/* Date & Time Row */}
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[#101820] border border-[#27493B] px-3.5 py-2.5 text-xs sm:text-sm">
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

                {/* Contact & Payment Reference Row */}
                {(booking.userPhone || booking.paymentMethod || booking.paymentRef) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-[#101820]/70 border border-[#27493B] px-3.5 py-2 text-xs text-[#A7B0AA]">
                    {booking.userPhone && (
                      <span className="inline-flex items-center gap-1.5 font-medium text-white">
                        <Phone className="w-3.5 h-3.5 text-[#22C55E]" />
                        {booking.userPhone}
                      </span>
                    )}
                    {(booking.paymentMethod || booking.paymentRef) && (
                      <span className="inline-flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-[#A7B0AA]" />
                        <span>{booking.paymentMethod || 'Counter'}</span>
                        {booking.paymentRef && (
                          <span className="font-mono text-[11px] text-[#A3FF12]">
                            · {booking.paymentRef}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                )}

                {/* Equipment Add-ons */}
                <div className="mt-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#A7B0AA] mb-2">
                    <Package className="w-3.5 h-3.5" />
                    <span>Equipment Rentals</span>
                  </div>
                  {booking.equipment && booking.equipment.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {booking.equipment.map((eq) => (
                        <span
                          key={eq.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#101820] text-[#A7B0AA] border border-[#27493B]"
                        >
                          {eq.name} (+₹{eq.price})
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#A7B0AA]/70">No equipment add-ons selected</p>
                  )}
                </div>
              </div>

              {/* Price Footer */}
              <div className="mt-5 pt-4 border-t border-[#27493B] flex items-center justify-between">
                <div className="text-xs text-[#A7B0AA]">
                  Court ({booking.durationHours || 1}h): ₹{booking.basePrice.toLocaleString('en-IN')}
                </div>
                <div className="text-right">
                  <span className="text-xs text-[#A7B0AA] mr-2">Total Paid</span>
                  <span className="font-serif text-xl font-bold text-[#A3FF12]">
                    ₹{booking.totalPrice.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
