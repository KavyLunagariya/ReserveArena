import { Lock, ArrowLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import RevenueStats from '../components/admin/RevenueStats';
import ExpenseForm from '../components/admin/ExpenseForm';
import AllBookingsTable from '../components/admin/AllBookingsTable';

export default function AdminPage({
  bookings = [],
  expenses = [],
  onAddExpense,
  onUpdateBookingStatus,
  onBackToBooking,
}) {
  const { currentUser } = useAuth()

  if (currentUser?.role !== 'admin') {
    return (
      <main className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-[#27493B] bg-[#172F25] p-10 text-center shadow-2xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-rose-400/40 bg-rose-500/15 text-rose-300">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
            Restricted Access — Owner Admin Only
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#A7B0AA]">
            You are currently signed in as <strong className="text-white">{currentUser?.name}</strong> (
            <code className="rounded border border-[#27493B] bg-[#101820] px-1.5 py-0.5 font-mono text-xs text-[#A3FF12]">
              role: {currentUser?.role}
            </code>
            ). Financial totals, expense ledgers, and club-wide customer bookings are restricted to
            the verified Owner Admin account.
          </p>
          {onBackToBooking && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onBackToBooking}
                className="inline-flex items-center gap-2 rounded-lg bg-[#22C55E] px-5 py-2.5 text-sm font-semibold text-[#101820] transition-colors hover:bg-[#16A34A] cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Return to Arenas</span>
              </button>
            </div>
          )}
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Editorial Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#27493B] pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#A3FF12]">
            ReserveArena Operations Console
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">
            Club Revenue &amp; Financial Ledger
          </h1>
          <p className="mt-1.5 text-sm text-[#A7B0AA]">
            Monitor live booking revenue, log operational expenses to MongoDB, and audit all club reservations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-lg border border-[#27493B] bg-[#172F25] px-4 py-2 text-xs text-[#A7B0AA]">
            Signed in as{' '}
            <strong className="text-white">
              {currentUser?.name || 'Arena Owner'}
            </strong>{' '}
            &middot;{' '}
            <span className="font-mono font-semibold text-[#A3FF12]">ADMIN</span>
          </div>
          {onBackToBooking && (
            <button
              type="button"
              onClick={onBackToBooking}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#22C55E] px-3.5 py-2 text-xs font-semibold text-[#101820] transition-colors hover:bg-[#16A34A] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Customer View</span>
            </button>
          )}
        </div>
      </header>

      <RevenueStats bookings={bookings} expenses={expenses} />

      <ExpenseForm expenses={expenses} onAddExpense={onAddExpense} />

      <AllBookingsTable
        bookings={bookings}
        onUpdateBookingStatus={onUpdateBookingStatus}
      />
    </main>
  );
}
