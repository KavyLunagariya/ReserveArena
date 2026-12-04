import { Arena, Booking, Equipment, Expense, User } from './models.js'

const BLOCKED_KEYWORDS_REGEX =
  /\b(revenue|profit|profits|net|expense|expenses|cost|costs|income|earnings|salary|salaries|margin|user|users|member|members|player|players|customer|customers|email|emails|password|passwords|all\s+bookings|other\s+bookings|everyone(?:'s)?\s+bookings|who\s+booked|admin|admins|ledger|financial|financials)\b/i

const NO_DB_MATCH_REPLY =
  'I can only answer questions backed by live ReserveArena database collections (Arenas, Equipment, Slots, Bookings, and—for Owner Admin—Revenue & Expenses).'

function buildResponse({ reply, query, blocked = false }) {
  return {
    reply,
    query_executed: query,
    sql_query: query,
    blocked,
  }
}

async function handleAdminQuery(q) {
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
        reply: 'The bookings collection currently has 0 confirmed records, so confirmed arena revenue is ₹0.',
      })
    }

    const list = rows
      .map(
        (r) =>
          `${r._id}: ₹${Number(r.revenue).toLocaleString('en-IN')} (${r.bookings} confirmed booking${r.bookings === 1 ? '' : 's'})`
      )
      .join('; ')
    return buildResponse({
      query,
      reply: `Live confirmed revenue breakdown by arena: ${list}.`,
    })
  }

  // 2. Net Profit (Confirmed Revenue - Expenses, plus pending count)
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
    const pendingCount = Number(pendingRow?.count || 0)
    const totalExpenses = Number(expRows[0]?.totalExpenses || 0)
    const expenseCount = Number(expRows[0]?.count || 0)
    const netProfit = grossRevenue - totalExpenses

    return buildResponse({
      query,
      reply: `Live financial summary: Confirmed gross revenue is ₹${grossRevenue.toLocaleString('en-IN')} (${confirmedCount} confirmed, ${pendingCount} pending approval), total expenses are ₹${totalExpenses.toLocaleString('en-IN')} (${expenseCount} record(s)), and net profit is ${netProfit < 0 ? '-' : ''}₹${Math.abs(netProfit).toLocaleString('en-IN')}.`,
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
    const pendingCount = Number(pendingRow?.count || 0)

    if (confirmedCount === 0 && pendingCount === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 records (confirmed revenue: ₹0).',
      })
    }

    return buildResponse({
      query,
      reply: `Live confirmed gross revenue is ₹${grossRevenue.toLocaleString('en-IN')} across ${confirmedCount} confirmed booking(s) (${pendingCount} pending booking(s) excluded until confirmed).`,
    })
  }

  // 4. Expenses by category & total
  if (/\b(expense|expenses|cost|costs|maintenance|wages|electricity|spend)\b/.test(q)) {
    const query =
      'Expense.find({}, { _id: 0, category: 1, amount: 1, date: 1 }).sort({ date: -1 }); Expense.aggregate([{ $group: { _id: "$category", total: { $sum: "$amount" } } }])'
    const [rows, categoryAgg] = await Promise.all([
      Expense.find({}, { _id: 0, category: 1, amount: 1, date: 1 })
        .sort({ date: -1, id: -1 })
        .lean(),
      Expense.aggregate([
        { $group: { _id: '$category', total: { $sum: '$amount' } } },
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
    const breakdown = categoryAgg
      .map((c) => `${c._id}: ₹${Number(c.total).toLocaleString('en-IN')}`)
      .join('; ')
    return buildResponse({
      query,
      reply: `Total operational expenses: ₹${grandTotal.toLocaleString('en-IN')} across ${rows.length} record(s). By category: ${breakdown}.`,
    })
  }

  // 5. Registered Player Count (strictly no emails, passwords, _id, or __v)
  if (/\b(user|users|player|players|member|members|customer|customers|account|accounts)\b/.test(q)) {
    const query = "User.countDocuments({ role: 'user' })"
    const playerCount = await User.countDocuments({ role: 'user' })
    return buildResponse({
      query,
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

    const list = rows
      .map((r) => `${r.name} (₹${Number(r.price).toLocaleString('en-IN')})`)
      .join(', ')
    return buildResponse({
      query,
      reply: `Live equipment add-ons (${rows.length}): ${list}.`,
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

    const list = rows
      .map(
        (r) =>
          `${r.name} (${r.sport}: ₹${r.base_rate}/hr base, ₹${r.peak_rate}/hr peak, ★${r.rating})`
      )
      .join('; ')
    return buildResponse({
      query,
      reply: `Live arenas (${rows.length}): ${list}.`,
    })
  }

  // 8. Bookings & status overview (pending, confirmed, cancelled)
  if (/\b(booking|bookings|reservation|reservations|slot|slots|booked|schedule|pending|confirmed|cancelled)\b/.test(q)) {
    const query =
      'Booking.find({}, { _id: 0, id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }).sort({ date: 1, slot: 1 })'
    const rows = await Booking.find(
      {},
      { _id: 0, id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }
    )
      .sort({ date: 1, slot: 1 })
      .lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 records.',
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

    const preview = rows
      .slice(0, 5)
      .map(
        (r) =>
          `#${r.id} ${r.arena_name} on ${r.date} at ${r.slot} (₹${Number(r.amount).toLocaleString('en-IN')}, ${String(r.status).toUpperCase()})`
      )
      .join('; ')
    const extra = rows.length > 5 ? ` (showing 5 of ${rows.length})` : ''
    return buildResponse({
      query,
      reply: `Live bookings (${rows.length} total: ${confirmedCount} confirmed, ${pendingCount} pending, ${cancelledCount} cancelled)${extra}: ${preview}.`,
    })
  }

  return buildResponse({
    query: 'NO_DB_MATCH',
    reply: NO_DB_MATCH_REPLY,
  })
}

async function handlePlayerQuery(q, user) {
  const uid = Number(user.id)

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

    const list = rows
      .map((r) => `${r.name} (₹${Number(r.price).toLocaleString('en-IN')})`)
      .join(', ')
    return buildResponse({
      query,
      reply: `Optional equipment add-ons (${rows.length}): ${list}.`,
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

    const list = rows
      .map(
        (r) =>
          `${r.name} (${r.sport} — ₹${r.base_rate}/hr base, ₹${r.peak_rate}/hr peak, ★${r.rating})`
      )
      .join('; ')
    return buildResponse({
      query,
      reply: `Live ReserveArena facilities (${rows.length}): ${list}.`,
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
        reply: 'The bookings collection currently has 0 reserved slots, so all schedule slots are open.',
      })
    }

    const list = rows
      .map((r) => `${r.arena_name} on ${r.date} at ${r.slot} (${String(r.status).toUpperCase()})`)
      .join('; ')
    return buildResponse({
      query,
      reply: `Currently held time slots (${rows.length}): ${list}. All other weekly schedule slots are open.`,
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
        reply: 'The bookings collection currently has 0 active reservations under your account (total: ₹0).',
      })
    }

    return buildResponse({
      query,
      reply: `${user.name}, you have ${count} active booking(s) totaling ₹${totalSpent.toLocaleString('en-IN')}.`,
    })
  }

  // 5. Personal bookings (strictly scoped to user.id)
  if (/\b(booking|bookings|reservation|reservations|pass|passes|schedule|status|pending|confirmed|cancelled)\b/.test(q)) {
    const query = `Booking.find({ user_id: ${uid} }, { _id: 0, id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }).sort({ date: 1, slot: 1 })`
    const rows = await Booking.find(
      { user_id: uid },
      { _id: 0, id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }
    )
      .sort({ date: 1, slot: 1 })
      .lean()

    if (rows.length === 0) {
      return buildResponse({
        query,
        reply: 'The bookings collection currently has 0 reservations under your account.',
      })
    }

    const items = rows
      .map(
        (r) =>
          `#${r.id} ${r.arena_name} on ${r.date} at ${r.slot} (₹${Number(r.amount).toLocaleString('en-IN')}, ${String(r.status).toUpperCase()})`
      )
      .join('; ')
    return buildResponse({
      query,
      reply: `${user.name}, here are your ${rows.length} booking(s): ${items}.`,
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
