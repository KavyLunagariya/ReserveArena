import { useState } from 'react';
import { PlusCircle, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';

const formatINR = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value);

const formatDate = (value) => {
  if (!value) return '—';
  return String(value).slice(0, 10);
};

export default function ExpenseForm({ expenses = [], onAddExpense }) {
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedCategory = category.trim();
    const numericAmount = Number(amount);

    if (!trimmedCategory) {
      setErrorMessage('Please enter an operational expense category.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setErrorMessage('Please enter a valid expense amount greater than ₹0.');
      return;
    }
    if (!date) {
      setErrorMessage('Please select the expense date.');
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const result = await onAddExpense?.({
        category: trimmedCategory,
        amount: Math.round(numericAmount),
        date,
      });

      if (result && result.ok === false) {
        setErrorMessage(result.error || 'Failed to save expense to MongoDB.');
        return;
      }

      setCategory('');
      setAmount('');
      setStatusMessage(
        `Saved "${trimmedCategory}" (${formatINR(Math.round(numericAmount))}) to MongoDB`
      );
      setTimeout(() => setStatusMessage(''), 4000);
    } catch {
      setErrorMessage('Failed to save expense to the server. Please verify the backend is running.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalExpenses = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  return (
    <section
      aria-labelledby="expense-ledger-heading"
      className="rounded-xl border border-[#27493B] bg-[#172F25] p-6 shadow-2xs"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#27493B] pb-4">
        <div>
          <h2 id="expense-ledger-heading" className="text-xl font-bold tracking-tight text-white">
            Operational Expenses
          </h2>
          <p className="mt-1 text-sm text-[#A7B0AA]">
            Record facility overhead, maintenance, and staff payouts directly into MongoDB.
          </p>
        </div>
        <span className="text-xs font-medium text-[#A3FF12] tabular-nums">
          {expenses.length} entries &middot; Total {formatINR(totalExpenses)}
        </span>
      </div>

      {/* Expense Entry Form */}
      <form
        noValidate
        onSubmit={handleSubmit}
        aria-labelledby="expense-ledger-heading"
        className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end"
      >
        <div className="sm:col-span-5">
          <label
            htmlFor="expense-category"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]"
          >
            Category <span aria-hidden="true" className="text-[#A3FF12]">*</span>
          </label>
          <input
            id="expense-category"
            name="category"
            type="text"
            required
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              if (errorMessage) setErrorMessage('');
            }}
            placeholder="e.g., Net Repair & Chalking"
            className="w-full rounded-lg border border-[#27493B] bg-[#101820] px-3.5 py-2.5 text-sm text-white placeholder:text-[#A7B0AA]/60 focus:border-[#22C55E] focus:ring-2 focus:ring-[#A3FF12]/20 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-3">
          <label
            htmlFor="expense-amount"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]"
          >
            Amount (₹) <span aria-hidden="true" className="text-[#A3FF12]">*</span>
          </label>
          <input
            id="expense-amount"
            name="amount"
            type="number"
            min="1"
            step="1"
            required
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              if (errorMessage) setErrorMessage('');
            }}
            placeholder="1500"
            className="w-full rounded-lg border border-[#27493B] bg-[#101820] px-3.5 py-2.5 text-sm text-white tabular-nums placeholder:text-[#A7B0AA]/60 focus:border-[#22C55E] focus:ring-2 focus:ring-[#A3FF12]/20 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="expense-date"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]"
          >
            Date <span aria-hidden="true" className="text-[#A3FF12]">*</span>
          </label>
          <input
            id="expense-date"
            name="date"
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              if (errorMessage) setErrorMessage('');
            }}
            className="w-full rounded-lg border border-[#27493B] bg-[#101820] px-3 py-2.5 text-sm text-white tabular-nums focus:border-[#22C55E] focus:ring-2 focus:ring-[#A3FF12]/20 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#22C55E] px-4 py-2.5 text-sm font-semibold text-[#101820] transition-colors hover:bg-[#16A34A] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A3FF12] cursor-pointer"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isSubmitting ? 'Saving...' : 'Log Expense'}</span>
          </button>
        </div>
      </form>

      {errorMessage && (
        <p role="alert" className="mt-3 flex items-center gap-1.5 text-xs font-medium text-rose-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 inline-flex items-center gap-2 rounded-md border border-[#22C55E]/40 bg-[#22C55E]/15 px-3 py-1.5 text-xs font-medium text-[#A3FF12]"
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Itemized Expense History Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="expense-history-caption"
        className="mt-6 overflow-x-auto rounded-lg border border-[#27493B]"
      >
        <table className="w-full min-w-[540px] border-collapse text-left text-sm">
          <caption id="expense-history-caption" className="sr-only">
            Itemized operational expense history
          </caption>
          <thead className="border-b border-[#27493B] bg-[#101820] text-xs font-semibold uppercase tracking-wider text-[#A7B0AA]">
            <tr>
              <th scope="col" className="px-4 py-3">Entry ID</th>
              <th scope="col" className="px-4 py-3">Category</th>
              <th scope="col" className="px-4 py-3">Date</th>
              <th scope="col" className="px-4 py-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#27493B] bg-[#172F25]">
            {expenses.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-sm text-[#A7B0AA]">
                  No operational expenses loaded yet.
                </td>
              </tr>
            ) : (
              expenses.map((expense, index) => {
                const entryId = expense._id || expense.id || `EXP-${index + 1}`;
                return (
                  <tr key={entryId} className="transition-colors hover:bg-[#101820]/50">
                    <td className="px-4 py-3 font-mono text-xs text-[#A3FF12]">
                      {typeof entryId === 'number' ? `EXP-${100 + entryId}` : String(entryId)}
                    </td>
                    <td className="px-4 py-3 font-medium text-white">{expense.category}</td>
                    <td className="px-4 py-3 text-[#A7B0AA] tabular-nums">
                      {formatDate(expense.date)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-white tabular-nums">
                      {formatINR(expense.amount)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {expenses.length > 0 && (
            <tfoot className="border-t border-[#27493B] bg-[#101820] text-xs font-semibold text-white">
              <tr>
                <td colSpan={3} className="px-4 py-3 text-right uppercase tracking-wider text-[#A7B0AA]">
                  Total Recorded Expenses
                </td>
                <td className="px-4 py-3 text-right text-sm font-bold text-[#A3FF12] tabular-nums">
                  {formatINR(totalExpenses)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
