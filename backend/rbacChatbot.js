import { Arena, Booking, Equipment, Expense, User } from './models.js'

const BLOCKED_KEYWORDS_REGEX =
  /\b(revenue|profit|profits|net|expense|expenses|cost|costs|income|earnings|salary|salaries|margin|user|users|member|members|player|players|customer|customers|email|emails|password|passwords|all\s+bookings|other\s+bookings|everyone(?:'s)?\s+bookings|who\s+booked|all\s+payments|everyone(?:'s)?\s+payments|club\s+payments|payment\s+breakdown|admin|admins|ledger|financial|financials)\b/i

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

const NO_DB_MATCH_REPLY =
  'I can only answer questions backed by live ReserveArena database collections (Arenas, Equipment, Slots, Bookings, and—for Owner Admin—Revenue & Expenses).'

function formatINR(value) {
  const num = Number(value || 0)
  const prefix = num < 0 ? '-' : ''
  return `${prefix}₹${Math.abs(num).toLocaleString('en-IN')}`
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

function buildResponse({
  reply,
  query,
  blocked = false,
  summary = null,
  items = null,
}) {
  return {
    reply,
    ...(summary ? { summary } : {}),
    ...(Array.isArray(items) ? { items } : {}),
    query_executed: query,
    sql_query: query,
    blocked,
  }
}

async function handleAdminQuery(q) {
  // 0. Payment options & live confirmed breakdown by paymentMethod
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

  // 8. Bookings & Booked Slots overview (with player contact details for Admin)
  if (/\b(booking|bookings|reservation|reservations|slot|slots|booked|schedule|pending|confirmed|cancelled)\b/.test(q)) {
    const query =
      'Booking.find({}, { _id: 0, id: 1, user_id: 1, userPhone: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }).sort({ id: -1 })'
    const [rows, users] = await Promise.all([
      Booking.find(
        {},
        {
          _id: 0,
          id: 1,
          user_id: 1,
          userPhone: 1,
          arena_name: 1,
          date: 1,
          slot: 1,
          amount: 1,
          status: 1,
        }
      )
        .sort({ id: -1 })
        .lean(),
      User.find({}, { _id: 0, id: 1, name: 1, phone: 1 }).lean(),
    ])

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 records.',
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
      : `All Club Bookings — ${rows.length} Total`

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

  // 0. Supported payment options & user's own payment records (strictly scoped to user_id)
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

  // 3. Slot Availability (pending + confirmed block slots; cancelled frees them; never leak user_id or amount)
  const asksPersonal =
    /\b(my|mine)\b/.test(q) &&
    /\b(booking|bookings|reservation|reservations|pass|passes|spend|spent|paid|total|status)\b/.test(q)

  if (!asksPersonal && /\b(slot|slots|available|availability|free|open|booked)\b/.test(q)) {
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

  // 5. Personal bookings (strictly scoped to user.id)
  if (/\b(booking|bookings|reservation|reservations|pass|passes|schedule|status|pending|confirmed|cancelled)\b/.test(q)) {
    const query = `Booking.find({ user_id: ${uid} }, { _id: 0, id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }).sort({ id: -1 })`
    const rows = await Booking.find(
      { user_id: uid },
      { _id: 0, id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }
    )
      .sort({ id: -1 })
      .lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 reservations under your account.',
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
