import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import mongoose from 'mongoose'
import {
  ADMIN_EMAIL,
  Arena,
  Booking,
  Equipment,
  Expense,
  User,
  getNextPlayerId,
  getNextSequentialId,
  seedDatabase,
} from './models.js'
import { handleRbacChat } from './rbacChatbot.js'

const app = express()
const PORT = Number(process.env.PORT) || 8000
const MONGODB_URI = process.env.MONGODB_URI

app.use(
  cors({
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
  })
)
app.use(express.json())

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'RA'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    title: user.role === 'admin' ? 'Facility Owner' : 'Club Member',
    initials: getInitials(user.name),
  }
}

function serializeArena(doc) {
  return {
    id: doc.id,
    name: doc.name,
    sport: doc.sport,
    specs: Array.isArray(doc.specs) ? doc.specs : [],
    base_rate: doc.base_rate,
    peak_rate: doc.peak_rate,
    rating: doc.rating,
    image: doc.image,
  }
}

function serializeBooking(doc, userName = '') {
  return {
    id: doc.id,
    _id: doc._id ? String(doc._id) : undefined,
    user_id: doc.user_id,
    userName: userName || doc.userName || '',
    arena_id: doc.arena_id,
    arena_name: doc.arena_name,
    date: doc.date,
    slot: doc.slot,
    equipment: Array.isArray(doc.equipment) ? doc.equipment : [],
    amount: doc.amount,
    status: String(doc.status || 'pending').toLowerCase(),
  }
}

async function verifyAdminHeader(req, res) {
  const headerId = req.headers['user-id']
  const parsedId = Number(headerId)
  if (!headerId || Number.isNaN(parsedId)) {
    res.status(403).json({
      detail: 'Access Denied: Missing user-id header for Owner Admin verification.',
    })
    return null
  }
  const user = await User.findOne({ id: parsedId })
    .select('id name email role')
    .lean()
  if (!user || user.role !== 'admin') {
    res.status(403).json({
      detail: 'Access Denied: Only the Owner Admin can perform this action.',
    })
    return null
  }
  return user
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'ReserveArena Express + MongoDB Atlas API',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  })
})

// POST /api/auth/signup
app.post('/api/auth/signup', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim()
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase()
    const password = String(req.body?.password || '')

    if (!name) {
      return res.status(400).json({ detail: 'Full name is required.' })
    }
    if (!email || !email.includes('@')) {
      return res.status(400).json({ detail: 'A valid email address is required.' })
    }
    if (email === ADMIN_EMAIL) {
      return res.status(400).json({
        detail:
          'This email belongs to the single verified Arena Owner account and cannot be registered.',
      })
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ detail: 'Password must be at least 6 characters long.' })
    }

    const existing = await User.findOne({ email }).lean()
    if (existing) {
      return res.status(400).json({
        detail: 'An account with this email already exists. Please sign in instead.',
      })
    }

    const nextId = await getNextPlayerId()
    const created = await User.create({
      id: nextId,
      name,
      email,
      password,
      role: 'user',
    })

    return res.status(201).json(serializeUser(created))
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(400).json({
        detail: 'An account with this email already exists. Please sign in instead.',
      })
    }
    return res.status(500).json({ detail: 'Failed to create account.' })
  }
})

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase()
    const password = String(req.body?.password || '')

    if (!email || !password) {
      return res
        .status(400)
        .json({ detail: 'Please provide both email and password.' })
    }

    const user = await User.findOne({ email }).lean()
    if (!user || user.password !== password) {
      return res.status(401).json({ detail: 'Invalid email or password.' })
    }

    return res.json(serializeUser(user))
  } catch {
    return res.status(500).json({ detail: 'Failed to authenticate user.' })
  }
})

// GET /api/arenas
app.get('/api/arenas', async (_req, res) => {
  try {
    const [arenaRows, equipmentRows] = await Promise.all([
      Arena.find({}).sort({ id: 1 }).lean(),
      Equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 })
        .sort({ id: 1 })
        .lean(),
    ])
    return res.json({
      arenas: arenaRows.map(serializeArena),
      equipment: equipmentRows,
    })
  } catch {
    return res.status(500).json({ detail: 'Failed to load arenas.' })
  }
})

// GET /api/bookings
app.get('/api/bookings', async (req, res) => {
  try {
    const userIdParam = req.query.user_id
    const filter = userIdParam !== undefined ? { user_id: Number(userIdParam) } : {}
    const [rows, users] = await Promise.all([
      Booking.find(filter).sort({ id: -1 }).lean(),
      User.find({}, { _id: 0, id: 1, name: 1 }).lean(),
    ])
    const nameByUserId = new Map(users.map((u) => [u.id, u.name]))
    return res.json(rows.map((b) => serializeBooking(b, nameByUserId.get(b.user_id) || '')))
  } catch {
    return res.status(500).json({ detail: 'Failed to load bookings.' })
  }
})

// POST /api/bookings (creates booking in 'pending' state awaiting admin approval)
app.post('/api/bookings', async (req, res) => {
  try {
    const userId = Number(req.body?.user_id ?? req.body?.userId)
    const arenaId = Number(req.body?.arena_id ?? req.body?.arenaId)
    const date = String(req.body?.date || '').trim()
    const slot = String(req.body?.slot || '').trim()
    const equipment = Array.isArray(req.body?.equipment) ? req.body.equipment : []

    if (!userId || !arenaId || !date || !slot) {
      return res
        .status(400)
        .json({ detail: 'user_id, arena_id, date, and slot are required.' })
    }

    const [user, arena] = await Promise.all([
      User.findOne({ id: userId }).lean(),
      Arena.findOne({ id: arenaId }).lean(),
    ])

    if (!user) {
      return res.status(404).json({ detail: 'User not found.' })
    }
    if (!arena) {
      return res.status(404).json({ detail: 'Arena not found.' })
    }

    const conflict = await Booking.findOne({
      arena_id: arenaId,
      date,
      slot,
      status: { $regex: /^(pending|confirmed)$/i },
    }).lean()

    if (conflict) {
      return res.status(409).json({
        detail: 'This time slot is already booked or awaiting admin approval',
      })
    }

    const isPeak = slot === '07:00 PM' || slot === '09:00 PM'
    const basePrice = isPeak ? arena.peak_rate : arena.base_rate
    const equipmentTotal = equipment.reduce(
      (sum, item) => sum + Math.max(0, Number(item?.price) || 0),
      0
    )
    const authoritativeAmount = basePrice + equipmentTotal
    const requestedAmount = Number(req.body?.amount)
    const amount =
      req.body?.amount !== undefined &&
      req.body?.amount !== null &&
      Number.isFinite(requestedAmount) &&
      requestedAmount >= basePrice
        ? requestedAmount
        : authoritativeAmount

    const nextId = await getNextSequentialId(Booking)
    const created = await Booking.create({
      id: nextId,
      user_id: userId,
      arena_id: arenaId,
      arena_name: arena.name,
      date,
      slot,
      equipment,
      amount,
      status: 'pending',
    })

    return res.status(201).json(serializeBooking(created, user.name))
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        detail: 'This time slot is already booked or awaiting admin approval',
      })
    }
    return res.status(500).json({ detail: 'Failed to create booking.' })
  }
})

// PATCH /api/admin/bookings/:id/status (Owner Admin confirms or cancels a booking)
app.patch('/api/admin/bookings/:id/status', async (req, res) => {
  try {
    const admin = await verifyAdminHeader(req, res)
    if (!admin) return

    const idParam = String(req.params.id || '').trim()
    const nextStatus = String(req.body?.status || '')
      .trim()
      .toLowerCase()

    if (!['confirmed', 'cancelled'].includes(nextStatus)) {
      return res.status(400).json({
        detail: "Status must be either 'confirmed' or 'cancelled'.",
      })
    }

    let updated = null
    if (/^[0-9a-fA-F]{24}$/.test(idParam) && mongoose.isValidObjectId(idParam)) {
      updated = await Booking.findByIdAndUpdate(
        idParam,
        { status: nextStatus },
        { new: true }
      ).lean()
    } else if (!Number.isNaN(Number(idParam))) {
      updated = await Booking.findOneAndUpdate(
        { id: Number(idParam) },
        { status: nextStatus },
        { new: true }
      ).lean()
    }

    if (!updated) {
      return res.status(404).json({ detail: 'Booking not found.' })
    }

    const bookingUser = await User.findOne({ id: updated.user_id })
      .select('name')
      .lean()

    return res.json(serializeBooking(updated, bookingUser?.name || ''))
  } catch {
    return res.status(500).json({ detail: 'Failed to update booking status.' })
  }
})

// GET /api/admin/stats (Live revenue from confirmed bookings only + pending/expenses/profit)
app.get('/api/admin/stats', async (req, res) => {
  try {
    const admin = await verifyAdminHeader(req, res)
    if (!admin) return

    const [bookingAgg, expenseAgg] = await Promise.all([
      Booking.aggregate([
        {
          $group: {
            _id: { $toLower: '$status' },
            count: { $sum: 1 },
            amount: { $sum: '$amount' },
          },
        },
      ]),
      Expense.aggregate([
        {
          $group: {
            _id: null,
            totalExpenses: { $sum: '$amount' },
            expenseCount: { $sum: 1 },
          },
        },
      ]),
    ])

    let grossRevenue = 0
    let confirmedCount = 0
    let pendingCount = 0
    let cancelledCount = 0

    for (const row of bookingAgg) {
      if (row._id === 'confirmed') {
        grossRevenue = Number(row.amount || 0)
        confirmedCount = Number(row.count || 0)
      } else if (row._id === 'pending') {
        pendingCount = Number(row.count || 0)
      } else if (row._id === 'cancelled') {
        cancelledCount = Number(row.count || 0)
      }
    }

    const totalExpenses = Number(expenseAgg[0]?.totalExpenses || 0)
    const expenseCount = Number(expenseAgg[0]?.expenseCount || 0)

    return res.json({
      grossRevenue,
      confirmedCount,
      pendingCount,
      cancelledCount,
      totalExpenses,
      expenseCount,
      netProfit: grossRevenue - totalExpenses,
    })
  } catch {
    return res.status(500).json({ detail: 'Failed to compute admin statistics.' })
  }
})

// GET /api/admin/expenses
app.get('/api/admin/expenses', async (req, res) => {
  try {
    const admin = await verifyAdminHeader(req, res)
    if (!admin) return

    const rows = await Expense.find({}, { _id: 0, id: 1, category: 1, amount: 1, date: 1 })
      .sort({ date: -1, id: -1 })
      .lean()
    return res.json(rows)
  } catch {
    return res.status(500).json({ detail: 'Failed to load expenses.' })
  }
})

// POST /api/admin/expenses
app.post('/api/admin/expenses', async (req, res) => {
  try {
    const admin = await verifyAdminHeader(req, res)
    if (!admin) return

    const category = String(req.body?.category || '').trim()
    const amount = Number(req.body?.amount)
    const date = String(req.body?.date || '').trim()

    if (!category || !date || Number.isNaN(amount) || amount <= 0) {
      return res
        .status(400)
        .json({ detail: 'Valid category, positive amount, and date are required.' })
    }

    const nextId = await getNextSequentialId(Expense)
    const created = await Expense.create({
      id: nextId,
      category,
      amount,
      date,
    })

    return res.status(201).json({
      id: created.id,
      category: created.category,
      amount: created.amount,
      date: created.date,
    })
  } catch {
    return res.status(500).json({ detail: 'Failed to create expense.' })
  }
})

// POST /api/chat
app.post('/api/chat', async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim()
    const userId = req.body?.user_id ?? req.body?.userId ?? req.headers['user-id']

    if (!message) {
      return res.status(400).json({ detail: 'Message is required.' })
    }

    const result = await handleRbacChat({
      message,
      userId: Number(userId),
    })
    return res.json(result)
  } catch {
    return res.status(500).json({ detail: 'Chatbot query failed.' })
  }
})

async function startServer() {
  if (!MONGODB_URI) {
    console.error('MONGODB_URI is missing in backend/.env')
    process.exit(1)
  }

  try {
    await mongoose.connect(MONGODB_URI, { w: 'majority' })
    console.log('Connected to MongoDB Atlas successfully')
    await seedDatabase()
    app.listen(PORT, () => {
      console.log(`ReserveArena Express API listening on http://localhost:${PORT}`)
    })
  } catch (err) {
    console.error('MongoDB Atlas connection failed:', err.message)
    process.exit(1)
  }
}

startServer()
