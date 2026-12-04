import { GoogleGenAI } from '@google/genai'
import { Arena, Booking, Equipment, Expense, User } from './models.js'

const BLOCKED_KEYWORDS_REGEX =
  /\b(revenue|profit|profits|expense|expenses|earnings|income|salary|salaries|all\s+users|passwords?|other\s+bookings|who\s+booked|other\s+users|other\s+players|financials?|ledger)\b/i

async function formatWithGeminiIfConfigured(message, queryString, rows, userName) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim()
  if (!apiKey || apiKey === 'your_api_key_here') return null

  try {
    const ai = new GoogleGenAI({ apiKey })
    const prompt = [
      "You are ReserveArena's concise sports club assistant.",
      `User name: ${userName}`,
      `User question: ${message}`,
      `MongoDB query executed: ${queryString}`,
      `Database result: ${JSON.stringify(rows)}`,
      'Write a clear 1-3 sentence answer grounded strictly in the database result. Use ₹ for Indian Rupees.',
    ].join('\n')

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    })
    return response?.text?.trim() || null
  } catch {
    return null
  }
}

async function runMongoRbacQuery(message, user) {
  const q = (message || '').toLowerCase()

  if (user.role === 'admin') {
    if (/\b(by\s+arena|breakdown|per\s+arena)\b/.test(q)) {
      const queryString =
        "db.bookings.aggregate([{ $match: { status: 'Confirmed' } }, { $group: { _id: '$arena_name', bookings: { $sum: 1 }, revenue: { $sum: '$amount' } } }, { $sort: { revenue: -1 } }])"
      const rows = await Booking.aggregate([
        { $match: { status: 'Confirmed' } },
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
        return { sql_query: queryString, data: [], reply: 'No confirmed bookings found yet.' }
      }
      const list = rows
        .map(
          (r) =>
            `${r._id}: ₹${Number(r.revenue).toLocaleString('en-IN')} (${r.bookings} booking${r.bookings === 1 ? '' : 's'})`
        )
        .join('; ')
      return {
        sql_query: queryString,
        data: rows,
        reply: `Revenue breakdown by arena: ${list}.`,
      }
    }

    if (/\b(profit|net|margin)\b/.test(q)) {
      const queryString =
        "db.bookings.aggregate([{ $match: { status: 'Confirmed' } }, { $group: { _id: null, total_revenue: { $sum: '$amount' } } }]); db.expenses.aggregate([{ $group: { _id: null, total_expenses: { $sum: '$amount' } } }])"
      const [revRows, expRows] = await Promise.all([
        Booking.aggregate([
          { $match: { status: 'Confirmed' } },
          { $group: { _id: null, total_revenue: { $sum: '$amount' } } },
        ]),
        Expense.aggregate([
          { $group: { _id: null, total_expenses: { $sum: '$amount' } } },
        ]),
      ])
      const totalRevenue = Number(revRows[0]?.total_revenue || 0)
      const totalExpenses = Number(expRows[0]?.total_expenses || 0)
      const netProfit = totalRevenue - totalExpenses
      return {
        sql_query: queryString,
        data: { totalRevenue, totalExpenses, netProfit },
        reply: `Financial summary: Gross revenue is ₹${totalRevenue.toLocaleString('en-IN')}, total operational expenses are ₹${totalExpenses.toLocaleString('en-IN')}, and net profit is ₹${netProfit.toLocaleString('en-IN')}.`,
      }
    }

    if (/\b(revenue|earning|income)\b/.test(q)) {
      const queryString =
        "db.bookings.aggregate([{ $match: { status: 'Confirmed' } }, { $group: { _id: null, total_revenue: { $sum: '$amount' }, total_bookings: { $sum: 1 } } }])"
      const rows = await Booking.aggregate([
        { $match: { status: 'Confirmed' } },
        {
          $group: {
            _id: null,
            total_revenue: { $sum: '$amount' },
            total_bookings: { $sum: 1 },
          },
        },
      ])
      const totalRevenue = Number(rows[0]?.total_revenue || 0)
      const totalBookings = Number(rows[0]?.total_bookings || 0)
      return {
        sql_query: queryString,
        data: rows,
        reply: `Gross confirmed booking revenue is ₹${totalRevenue.toLocaleString('en-IN')} across ${totalBookings} booking(s).`,
      }
    }

    if (/\b(expense|expenses|cost|maintenance|wages|electricity|spend)\b/.test(q)) {
      const queryString =
        'db.expenses.find({}, { _id: 0, id: 1, category: 1, amount: 1, date: 1 }).sort({ date: -1 })'
      const rows = await Expense.find(
        {},
        { _id: 0, id: 1, category: 1, amount: 1, date: 1 }
      )
        .sort({ date: -1, id: -1 })
        .lean()
      if (rows.length === 0) {
        return {
          sql_query: queryString,
          data: [],
          reply: 'No operational expenses are currently logged.',
        }
      }
      const total = rows.reduce((sum, r) => sum + Number(r.amount || 0), 0)
      const breakdown = rows
        .map((r) => `${r.category} (₹${Number(r.amount).toLocaleString('en-IN')} on ${r.date})`)
        .join('; ')
      return {
        sql_query: queryString,
        data: rows,
        reply: `Total operational expenses: ₹${total.toLocaleString('en-IN')}. Breakdown: ${breakdown}.`,
      }
    }

    if (/\b(user|users|player|players|member|members)\b/.test(q)) {
      const queryString =
        'db.users.find({}, { _id: 0, id: 1, name: 1, email: 1, role: 1 }).sort({ id: 1 })'
      const rows = await User.find(
        {},
        { _id: 0, id: 1, name: 1, email: 1, role: 1 }
      )
        .sort({ id: 1 })
        .lean()
      const list = rows.map((r) => `${r.name} (${r.email} — ${r.role})`).join(', ')
      return {
        sql_query: queryString,
        data: rows,
        reply: `Registered ReserveArena accounts (${rows.length}): ${list}.`,
      }
    }

    if (/\b(arena|arenas|court|turf|rate|rates|price)\b/.test(q)) {
      const queryString =
        'db.arenas.find({}, { _id: 0, id: 1, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }).sort({ id: 1 })'
      const rows = await Arena.find(
        {},
        { _id: 0, id: 1, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }
      )
        .sort({ id: 1 })
        .lean()
      const list = rows
        .map(
          (r) =>
            `${r.name} (${r.sport}: ₹${r.base_rate}/hr base, ₹${r.peak_rate}/hr peak)`
        )
        .join('; ')
      return { sql_query: queryString, data: rows, reply: `Active arenas: ${list}.` }
    }

    if (/\b(equipment|gear|rental|addon)\b/.test(q)) {
      const queryString =
        'db.equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 }).sort({ id: 1 })'
      const rows = await Equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 })
        .sort({ id: 1 })
        .lean()
      const list = rows.map((r) => `${r.name} (₹${r.price})`).join(', ')
      return {
        sql_query: queryString,
        data: rows,
        reply: `Available equipment add-ons: ${list}.`,
      }
    }

    const queryString =
      'db.bookings.find({}, { _id: 0, id: 1, user_id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }).sort({ date: 1, slot: 1 })'
    const rows = await Booking.find(
      {},
      { _id: 0, id: 1, user_id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }
    )
      .sort({ date: 1, slot: 1 })
      .lean()
    if (rows.length === 0) {
      return {
        sql_query: queryString,
        data: [],
        reply: 'There are currently no bookings in the database.',
      }
    }
    const total = rows.reduce((sum, r) => sum + Number(r.amount || 0), 0)
    const preview = rows
      .slice(0, 5)
      .map(
        (r) =>
          `#${r.id} ${r.arena_name} on ${r.date} at ${r.slot} (₹${Number(r.amount).toLocaleString('en-IN')})`
      )
      .join('; ')
    const extra = rows.length > 5 ? ` (showing 5 of ${rows.length})` : ''
    return {
      sql_query: queryString,
      data: rows,
      reply: `Confirmed bookings: ${rows.length} totaling ₹${total.toLocaleString('en-IN')}${extra}: ${preview}.`,
    }
  }

  // Standard Player ('user') scoped queries
  if (/\b(equipment|gear|paddle|bib|kit|ball|rental)\b/.test(q)) {
    const queryString =
      'db.equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 }).sort({ id: 1 })'
    const rows = await Equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 })
      .sort({ id: 1 })
      .lean()
    const list = rows.map((r) => `${r.name} (₹${r.price})`).join(', ')
    return {
      sql_query: queryString,
      data: rows,
      reply: `Optional equipment rentals available: ${list}.`,
    }
  }

  if (/\b(arena|arenas|court|turf|rate|rates|price|football|pickleball|cricket)\b/.test(q)) {
    const queryString =
      'db.arenas.find({}, { _id: 0, id: 1, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }).sort({ id: 1 })'
    const rows = await Arena.find(
      {},
      { _id: 0, id: 1, name: 1, sport: 1, base_rate: 1, peak_rate: 1, rating: 1 }
    )
      .sort({ id: 1 })
      .lean()
    const list = rows
      .map(
        (r) =>
          `${r.name} (${r.sport} — ₹${r.base_rate}/hr base, ₹${r.peak_rate}/hr peak, ★${r.rating})`
      )
      .join('; ')
    return {
      sql_query: queryString,
      data: rows,
      reply: `Here are our sports arenas: ${list}.`,
    }
  }

  if (/\b(available|availability|free|open|booked\s+slots?|slots?)\b/.test(q)) {
    const queryString =
      "db.bookings.find({ status: 'Confirmed' }, { _id: 0, arena_name: 1, date: 1, slot: 1, status: 1 }).sort({ date: 1, slot: 1 })"
    const rows = await Booking.find(
      { status: 'Confirmed' },
      { _id: 0, arena_name: 1, date: 1, slot: 1, status: 1 }
    )
      .sort({ date: 1, slot: 1 })
      .lean()
    if (rows.length === 0) {
      return {
        sql_query: queryString,
        data: [],
        reply: 'All time slots across all three arenas are currently open this week.',
      }
    }
    const list = rows.map((r) => `${r.arena_name} on ${r.date} at ${r.slot}`).join('; ')
    return {
      sql_query: queryString,
      data: rows,
      reply: `Currently reserved time slots: ${list}. All other slots in the 5-day schedule are open.`,
    }
  }

  if (/\b(spend|spent|total|paid)\b/.test(q)) {
    const uid = Number(user.id)
    const queryString = `db.bookings.aggregate([{ $match: { user_id: ${uid} } }, { $group: { _id: '$user_id', booking_count: { $sum: 1 }, total_spent: { $sum: '$amount' } } }])`
    const rows = await Booking.aggregate([
      { $match: { user_id: uid } },
      {
        $group: {
          _id: '$user_id',
          booking_count: { $sum: 1 },
          total_spent: { $sum: '$amount' },
        },
      },
    ])
    const count = Number(rows[0]?.booking_count || 0)
    const spent = Number(rows[0]?.total_spent || 0)
    return {
      sql_query: queryString,
      data: rows,
      reply: `${user.name}, you have ${count} booking(s) totaling ₹${spent.toLocaleString('en-IN')}.`,
    }
  }

  const uid = Number(user.id)
  const queryString = `db.bookings.find({ user_id: ${uid} }, { _id: 0, id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }).sort({ date: 1, slot: 1 })`
  const rows = await Booking.find(
    { user_id: uid },
    { _id: 0, id: 1, arena_name: 1, date: 1, slot: 1, amount: 1, status: 1 }
  )
    .sort({ date: 1, slot: 1 })
    .lean()
  if (rows.length === 0) {
    return {
      sql_query: queryString,
      data: [],
      reply: `Hi ${user.name}, you don't have any bookings yet. Pick an open slot on the schedule to reserve a court!`,
    }
  }
  const items = rows
    .map(
      (r) =>
        `#${r.id} ${r.arena_name} on ${r.date} at ${r.slot} (₹${Number(r.amount).toLocaleString('en-IN')}, ${r.status})`
    )
    .join('; ')
  return {
    sql_query: queryString,
    data: rows,
    reply: `Hi ${user.name}, here are your ${rows.length} booking(s): ${items}.`,
  }
}

export async function handleRbacChat({ message, userId }) {
  const user = await User.findOne({ id: Number(userId) })
    .select('id name role')
    .lean()

  if (!user) {
    return {
      reply: 'Access Denied: User account not found in the database.',
      sql_query: 'BLOCKED_BY_RBAC_POLICY',
      blocked: true,
    }
  }

  if (user.role !== 'admin' && BLOCKED_KEYWORDS_REGEX.test(message || '')) {
    return {
      reply:
        'Access Denied: Financial metrics, operational expenses, and global user records are restricted to the Owner Admin.',
      sql_query: 'BLOCKED_BY_RBAC_POLICY',
      blocked: true,
    }
  }

  const result = await runMongoRbacQuery(message, user)
  const geminiReply = await formatWithGeminiIfConfigured(
    message,
    result.sql_query,
    result.data,
    user.name
  )

  return {
    reply: geminiReply || result.reply,
    sql_query: result.sql_query,
    blocked: false,
  }
}
