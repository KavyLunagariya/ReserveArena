import { GoogleGenAI } from '@google/genai'
import db from './database.js'

const BLOCKED_KEYWORDS_REGEX =
  /\b(revenue|profit|profits|expense|expenses|earnings|income|salary|salaries|all\s+users|passwords?|other\s+bookings|who\s+booked|other\s+users|other\s+players|financials?|ledger)\b/i

const FORBIDDEN_SQL_REGEX =
  /\b(drop|delete|update|insert|alter|create|replace|truncate|pragma|attach|detach|password)\b/i

function stripSqlFences(rawSql) {
  return rawSql
    .trim()
    .replace(/^```(?:sql)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
    .replace(/;+$/, '')
}

function isSafeSelectSql(sql, verifiedRole, userId) {
  if (!sql || sql.includes(';')) return false
  if (!/^\s*select\b/i.test(sql)) return false
  if (FORBIDDEN_SQL_REGEX.test(sql)) return false

  if (verifiedRole !== 'admin') {
    if (/\b(expenses|users)\b/i.test(sql)) {
      return false
    }
    if (/\bbookings\b/i.test(sql)) {
      const uidRegex = new RegExp(`\\buser_id\\s*=\\s*${Number(userId)}\\b`, 'i')
      if (!uidRegex.test(sql)) {
        return false
      }
    }
  }
  return true
}

function runFallbackQuery(message, user) {
  const q = (message || '').toLowerCase()

  if (user.role === 'admin') {
    if (/\b(profit|net|margin)\b/.test(q)) {
      const sql =
        "SELECT (SELECT COALESCE(SUM(amount), 0) FROM bookings WHERE status = 'Confirmed') AS total_revenue, (SELECT COALESCE(SUM(amount), 0) FROM expenses) AS total_expenses"
      const row = db.prepare(sql).get()
      const totalRevenue = Number(row?.total_revenue || 0)
      const totalExpenses = Number(row?.total_expenses || 0)
      const netProfit = totalRevenue - totalExpenses
      return {
        sql_query: sql,
        reply: `Financial summary: Gross revenue is ₹${totalRevenue.toLocaleString('en-IN')}, total operational expenses are ₹${totalExpenses.toLocaleString('en-IN')}, and net profit is ₹${netProfit.toLocaleString('en-IN')}.`,
      }
    }

    if (/\b(revenue|earning|income)\b/.test(q)) {
      const sql =
        "SELECT COALESCE(SUM(amount), 0) AS total_revenue, COUNT(*) AS total_bookings FROM bookings WHERE status = 'Confirmed'"
      const row = db.prepare(sql).get()
      const totalRevenue = Number(row?.total_revenue || 0)
      const totalBookings = Number(row?.total_bookings || 0)
      return {
        sql_query: sql,
        reply: `Gross confirmed booking revenue is ₹${totalRevenue.toLocaleString('en-IN')} across ${totalBookings} booking(s).`,
      }
    }

    if (/\b(expense|cost|maintenance|wages|electricity|spend)\b/.test(q)) {
      const sql = 'SELECT id, category, amount, date FROM expenses ORDER BY date DESC'
      const rows = db.prepare(sql).all()
      if (rows.length === 0) {
        return { sql_query: sql, reply: 'No operational expenses are currently logged.' }
      }
      const total = rows.reduce((sum, r) => sum + Number(r.amount), 0)
      const breakdown = rows
        .map((r) => `${r.category} (₹${Number(r.amount).toLocaleString('en-IN')} on ${r.date})`)
        .join('; ')
      return {
        sql_query: sql,
        reply: `Total operational expenses: ₹${total.toLocaleString('en-IN')}. Breakdown: ${breakdown}.`,
      }
    }

    if (/\b(user|users|player|players|member|members)\b/.test(q)) {
      const sql = 'SELECT id, name, email, role FROM users ORDER BY id ASC'
      const rows = db.prepare(sql).all()
      const list = rows.map((r) => `${r.name} (${r.email} — ${r.role})`).join(', ')
      return {
        sql_query: sql,
        reply: `Registered ReserveArena accounts (${rows.length}): ${list}.`,
      }
    }

    if (/\b(arena|arenas|court|turf|rate|rates|price)\b/.test(q)) {
      const sql =
        'SELECT id, name, sport, base_rate, peak_rate, rating FROM arenas ORDER BY id ASC'
      const rows = db.prepare(sql).all()
      const list = rows
        .map(
          (r) =>
            `${r.name} (${r.sport}: ₹${r.base_rate}/hr base, ₹${r.peak_rate}/hr peak)`
        )
        .join('; ')
      return { sql_query: sql, reply: `Active arenas: ${list}.` }
    }

    if (/\b(equipment|gear|rental|addon)\b/.test(q)) {
      const sql = 'SELECT id, name, price FROM equipment ORDER BY id ASC'
      const rows = db.prepare(sql).all()
      const list = rows.map((r) => `${r.name} (₹${r.price})`).join(', ')
      return { sql_query: sql, reply: `Available equipment add-ons: ${list}.` }
    }

    const sql =
      'SELECT id, user_id, arena_name, date, slot, amount, status FROM bookings ORDER BY date ASC, slot ASC'
    const rows = db.prepare(sql).all()
    if (rows.length === 0) {
      return { sql_query: sql, reply: 'There are currently no bookings in the database.' }
    }
    const total = rows.reduce((sum, r) => sum + Number(r.amount), 0)
    const preview = rows
      .slice(0, 5)
      .map(
        (r) =>
          `#${r.id} ${r.arena_name} on ${r.date} at ${r.slot} (₹${Number(r.amount).toLocaleString('en-IN')})`
      )
      .join('; ')
    const extra = rows.length > 5 ? ` (showing 5 of ${rows.length})` : ''
    return {
      sql_query: sql,
      reply: `Total bookings: ${rows.length} totaling ₹${total.toLocaleString('en-IN')}${extra}: ${preview}.`,
    }
  }

  // Standard Player ('user') scoped queries
  if (/\b(equipment|gear|paddle|bib|kit|ball|rental)\b/.test(q)) {
    const sql = 'SELECT id, name, price FROM equipment ORDER BY id ASC'
    const rows = db.prepare(sql).all()
    const list = rows.map((r) => `${r.name} (₹${r.price})`).join(', ')
    return {
      sql_query: sql,
      reply: `Optional equipment rentals available: ${list}.`,
    }
  }

  if (/\b(arena|arenas|court|turf|rate|rates|price|football|pickleball|cricket)\b/.test(q)) {
    const sql =
      'SELECT id, name, sport, base_rate, peak_rate, rating FROM arenas ORDER BY id ASC'
    const rows = db.prepare(sql).all()
    const list = rows
      .map(
        (r) =>
          `${r.name} (${r.sport} — ₹${r.base_rate}/hr base, ₹${r.peak_rate}/hr peak, ★${r.rating})`
      )
      .join('; ')
    return {
      sql_query: sql,
      reply: `Here are our sports arenas: ${list}.`,
    }
  }

  if (/\b(available|availability|free|open|booked\s+slots?|slots?)\b/.test(q)) {
    const sql =
      "SELECT arena_name, date, slot, status FROM bookings WHERE status = 'Confirmed' ORDER BY date ASC, slot ASC"
    const rows = db.prepare(sql).all()
    if (rows.length === 0) {
      return {
        sql_query: sql,
        reply: 'All time slots across all three arenas are currently open this week.',
      }
    }
    const list = rows.map((r) => `${r.arena_name} on ${r.date} at ${r.slot}`).join('; ')
    return {
      sql_query: sql,
      reply: `Currently reserved time slots: ${list}. All other slots in the 5-day schedule are open.`,
    }
  }

  if (/\b(spend|spent|total|paid)\b/.test(q)) {
    const sql = `SELECT COUNT(*) AS booking_count, COALESCE(SUM(amount), 0) AS total_spent FROM bookings WHERE user_id = ${Number(user.id)}`
    const row = db.prepare(sql).get()
    return {
      sql_query: sql,
      reply: `${user.name}, you have ${row.booking_count} booking(s) totaling ₹${Number(row.total_spent).toLocaleString('en-IN')}.`,
    }
  }

  const sql = `SELECT id, arena_name, date, slot, amount, status FROM bookings WHERE user_id = ${Number(user.id)} ORDER BY date ASC, slot ASC`
  const rows = db.prepare(sql).all()
  if (rows.length === 0) {
    return {
      sql_query: sql,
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
    sql_query: sql,
    reply: `Hi ${user.name}, here are your ${rows.length} booking(s): ${items}.`,
  }
}

async function formatRowsWithGemini(ai, message, sql, rows, userName) {
  try {
    const prompt = [
      "You are ReserveArena's concise sports club assistant.",
      `User name: ${userName}`,
      `User question: ${message}`,
      `SQL executed: ${sql}`,
      `SQL result rows: ${JSON.stringify(rows)}`,
      'Write a clear 1-3 sentence natural-language answer grounded strictly in the SQL result rows. Use ₹ for Indian Rupees.',
    ].join('\n')

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    })
    if (response?.text) {
      return response.text.trim()
    }
  } catch {
    // Fall back to deterministic formatter below
  }

  if (!rows || rows.length === 0) {
    return 'No matching records were found.'
  }
  if (rows.length === 1 && Object.keys(rows[0]).length <= 3) {
    const summary = Object.entries(rows[0])
      .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
      .join(', ')
    return `Result — ${summary}.`
  }
  const preview = rows
    .slice(0, 5)
    .map((row) =>
      Object.entries(row)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ')
    )
    .join('; ')
  return `Found ${rows.length} result(s): ${preview}.`
}

export async function handleRbacChat({ message, userId }) {
  const user = db
    .prepare('SELECT id, name, role FROM users WHERE id = ?')
    .get(Number(userId))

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

  const apiKey = (process.env.GEMINI_API_KEY || '').trim()
  const hasGeminiKey = Boolean(apiKey && apiKey !== 'your_api_key_here')

  if (hasGeminiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey })
      const schemaScope =
        user.role === 'admin'
          ? [
            'Available SQLite tables:',
            '- users(id, name, email, role)  [NEVER select password]',
            '- arenas(id, name, sport, specs, base_rate, peak_rate, rating)',
            '- equipment(id, name, price)',
            '- bookings(id, user_id, arena_id, arena_name, date, slot, equipment, amount, status)',
            '- expenses(id, category, amount, date)',
          ].join('\n')
          : [
            'Available SQLite tables:',
            '- arenas(id, name, sport, specs, base_rate, peak_rate, rating)',
            '- equipment(id, name, price)',
            '- bookings(id, user_id, arena_id, arena_name, date, slot, equipment, amount, status)',
            `MANDATORY RBAC RULE: Any query on bookings MUST filter with WHERE user_id = ${Number(user.id)}.`,
            'FORBIDDEN: Never query expenses or users tables.',
          ].join('\n')

      const sqlPrompt = [
        'Generate exactly ONE read-only SQLite SELECT query to answer the user question.',
        'Return ONLY the raw SQL query with no markdown fences and no explanation.',
        '',
        schemaScope,
        '',
        `User question: ${message}`,
      ].join('\n')

      const genResp = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: sqlPrompt,
      })

      const candidateSql = stripSqlFences(genResp?.text || '')
      if (isSafeSelectSql(candidateSql, user.role, user.id)) {
        const rows = db.prepare(candidateSql).all()
        const reply = await formatRowsWithGemini(
          ai,
          message,
          candidateSql,
          rows,
          user.name
        )
        return {
          reply,
          sql_query: candidateSql,
          blocked: false,
        }
      }
    } catch {
      // Fall back cleanly to deterministic SQLite query engine
    }
  }

  const fallback = runFallbackQuery(message, user)
  return {
    reply: fallback.reply,
    sql_query: fallback.sql_query,
    blocked: false,
  }
}

