import { IndianRupee, Receipt, TrendingUp, CalendarCheck2, Clock } from 'lucide-react'

const formatINR = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value)

export default function RevenueStats({ bookings = [], expenses = [] }) {
  const confirmedBookings = bookings.filter(
    (b) => String(b.status || '').toLowerCase() === 'confirmed'
  )
  const pendingBookings = bookings.filter(
    (b) => String(b.status || '').toLowerCase() === 'pending'
  )

  const grossRevenue = confirmedBookings.reduce(
    (sum, booking) => sum + Number(booking.totalPrice ?? booking.amount ?? 0),
    0
  )
  const totalExpenses = expenses.reduce(
    (sum, expense) => sum + Number(expense.amount || 0),
    0
  )
  const netProfit = grossRevenue - totalExpenses
  const isProfitPositive = netProfit >= 0

  return (
    <section aria-labelledby="financial-overview-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="financial-overview-heading"
          className="text-xl font-bold tracking-tight text-white"
        >
          Financial Overview
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-3.5 py-1 text-xs font-medium text-amber-300">
            <Clock className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>
              <strong className="font-semibold tabular-nums">{pendingBookings.length}</strong>{' '}
              Pending Approval
            </span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#22C55E]/35 bg-[#172F25] px-3.5 py-1 text-xs font-medium text-white">
            <CalendarCheck2 className="h-3.5 w-3.5 text-[#22C55E]" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-[#A3FF12] tabular-nums">{confirmedBookings.length}</strong>{' '}
              Confirmed Bookings
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Card 1: Confirmed Gross Revenue */}
        <article className="rounded-xl border border-[#27493B] bg-[#172F25] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]">
              Confirmed Gross Revenue
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#22C55E]/30 bg-[#101820] text-[#22C55E]">
              <IndianRupee className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-[#A3FF12] tabular-nums">
            {formatINR(grossRevenue)}
          </p>
          <p className="mt-2 text-xs text-[#A7B0AA]">
            {confirmedBookings.length} confirmed &middot; {pendingBookings.length} pending exclusion
          </p>
        </article>

        {/* Card 2: Total Expenses */}
        <article className="rounded-xl border border-[#27493B] bg-[#172F25] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]">
              Total Expenses
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#27493B] bg-[#101820] text-[#A7B0AA]">
              <Receipt className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-white tabular-nums">
            {formatINR(totalExpenses)}
          </p>
          <p className="mt-2 text-xs text-[#A7B0AA]">
            {expenses.length} recorded operational ledger entries
          </p>
        </article>

        {/* Card 3: Net Profit */}
        <article className="rounded-xl border border-[#27493B] bg-[#172F25] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]">
              Net Profit
            </span>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
                isProfitPositive
                  ? 'border-[#22C55E]/40 bg-[#101820] text-[#22C55E]'
                  : 'border-rose-400/40 bg-rose-500/15 text-rose-300'
              }`}
            >
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p
            className={`mt-3 text-3xl font-bold tracking-tight tabular-nums ${
              isProfitPositive ? 'text-[#22C55E]' : 'text-rose-300'
            }`}
          >
            {netProfit < 0 ? `-${formatINR(Math.abs(netProfit))}` : formatINR(netProfit)}
          </p>
          <p className="mt-2 text-xs text-[#A7B0AA]">
            {isProfitPositive ? 'Operating in net surplus' : 'Expenses exceed confirmed revenue'}
          </p>
        </article>
      </div>
    </section>
  )
}
