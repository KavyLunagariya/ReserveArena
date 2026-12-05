import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import cors from 'cors'
import express from 'express'
import mongoose from 'mongoose'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
dotenv.config({ path: path.resolve(__dirname, '.env') })

import {
  ADMIN_EMAIL,
  Arena,
  Booking,
  Equipment,
  Expense,
  SlotHold,
  User,
  getNextPlayerId,
  getNextSequentialId,
  seedDatabase,
} from './models.js'
import { handleRbacChat } from './rbacChatbot.js'
import {
  getNowIST,
  getRollingScheduleDays,
  isSlotExpired,
} from './timeUtils.js'
import {
  bookingCancelledTemplate,
  bookingConfirmedTemplate,
  sendAdminNewBookingAlertEmail,
  sendEmail,
  sendPlayerBookingPendingEmail,
  verifyMailerOnStartup,
} from './mailer.js'

const app = express()
const PORT = Number(process.env.PORT) || 8000
const MONGODB_URI = process.env.MONGODB_URI

const OPENING_HOUR = 6 // 06:00 AM
const CLOSING_HOUR = 22 // 10:00 PM

app.use(
  cors({
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
  })
)
app.use(express.json())

function formatHourLabel(hour24) {
  const period = hour24 >= 12 ? 'PM' : 'AM'
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  return `${String(hour12).padStart(2, '0')}:00 ${period}`
}

function parseStartHour(rawSlot) {
  const str = String(rawSlot || '').trim()
  const firstPart = str.split('-')[0].trim()
  const match = /^(\d{1,2}):00\s*(AM|PM)$/i.exec(firstPart)
  if (!match) return null
  let hour = Number(match[1])
  const meridiem = match[2].toUpperCase()
  if (hour < 1 || hour > 12) return null
  if (meridiem === 'AM') {
    if (hour === 12) hour = 0
  } else if (hour !== 12) {
    hour += 12
  }
  return hour
}

function buildHourlySlotRange(hour24) {
  return `${formatHourLabel(hour24)} - ${formatHourLabel(hour24 + 1)}`
}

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
    phone: user.phone || '',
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

function serializeBooking(
  doc,
  userName = '',
  userPhone = '',
  userEmail = '',
  redactPrivate = false
) {
  let slots = Array.isArray(doc.slots) ? doc.slots.filter(Boolean) : []
  if (slots.length === 0 && doc.slot) {
    const parsedHour = parseStartHour(doc.slot)
    if (parsedHour !== null) {
      const dur = Math.max(1, Number(doc.durationHours || 1))
      slots = Array.from({ length: dur }, (_, idx) =>
        buildHourlySlotRange(parsedHour + idx)
      )
    } else {
      slots = [doc.slot]
    }
  }
  return {
    id: doc.id,
    _id: doc._id ? String(doc._id) : undefined,
    user_id: doc.user_id,
    userName: redactPrivate ? '' : userName || doc.userName || '',
    userPhone: redactPrivate ? '' : doc.userPhone || userPhone || '',
    userEmail: redactPrivate ? '' : userEmail || doc.userEmail || '',
    arena_id: doc.arena_id,
    arena_name: doc.arena_name,
    date: doc.date,
    slot: doc.slot,
    slots,
    durationHours: Number(doc.durationHours || slots.length || 1),
    batchId: doc.batchId || null,
    paymentMethod: redactPrivate ? '' : doc.paymentMethod || 'UPI',
    paymentRef: redactPrivate ? '' : doc.paymentRef || '',
    equipment: redactPrivate ? [] : Array.isArray(doc.equipment) ? doc.equipment : [],
    amount: redactPrivate ? 0 : doc.amount,
    totalAmount: redactPrivate ? 0 : doc.amount,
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

// Real-time IST facility clock & 5-day rolling schedule metadata
app.get('/api/schedule/meta', (_req, res) => {
  res.json({
    serverTimeIST: getNowIST(),
    rollingDays: getRollingScheduleDays(5),
  })
})

const HOLD_TTL_MS = 5 * 60 * 1000

function resolveHoldSlots({ rawSlot = '', slots = [], durationHours } = {}) {
  if (Array.isArray(slots) && slots.length > 0) {
    const normalized = []
    for (const s of slots) {
      const h = parseStartHour(s)
      if (h === null || h < OPENING_HOUR || h >= CLOSING_HOUR) return null
      normalized.push(buildHourlySlotRange(h))
    }
    return normalized
  }

  const trimmed = String(rawSlot || '').trim()
  if (!trimmed) return null

  const parts = trimmed.split('-').map((p) => p.trim())
  const startHour = parseStartHour(parts[0])
  if (startHour === null || startHour < OPENING_HOUR || startHour >= CLOSING_HOUR) {
    return null
  }

  let resolvedDuration = Number(durationHours)
  if (!Number.isInteger(resolvedDuration) || resolvedDuration < 1) {
    if (parts.length === 2) {
      const endHour = parseStartHour(parts[1])
      if (endHour !== null && endHour > startHour && endHour <= CLOSING_HOUR) {
        resolvedDuration = endHour - startHour
      }
    }
  }
  if (!Number.isInteger(resolvedDuration) || resolvedDuration < 1 || resolvedDuration > 4) {
    resolvedDuration = 1
  }
  if (startHour + resolvedDuration > CLOSING_HOUR) return null

  return Array.from({ length: resolvedDuration }, (_, idx) =>
    buildHourlySlotRange(startHour + idx)
  )
}

// GET /api/holds — all currently active (unexpired) cart slot holds
app.get('/api/holds', async (_req, res) => {
  try {
    const now = new Date()
    const holds = await SlotHold.find(
      { expiresAt: { $gt: now } },
      { _id: 0, __v: 0 }
    )
      .sort({ expiresAt: 1 })
      .lean()
    return res.json({
      holds,
      serverNow: now.toISOString(),
    })
  } catch {
    return res.status(500).json({ detail: 'Failed to load active slot holds.' })
  }
})

// POST /api/holds — create or refresh a 5-minute temporary lock on slot(s)
app.post('/api/holds', async (req, res) => {
  try {
    const arenaId = Number(req.body?.arenaId ?? req.body?.arena_id)
    const date = String(req.body?.date || '').trim()
    const userId = Number(req.body?.userId ?? req.body?.user_id)
    const requestedName = String(req.body?.userName || '').trim()

    if (!arenaId || !date || !userId) {
      return res.status(400).json({
        error: 'arenaId, date, and userId are required.',
        detail: 'arenaId, date, and userId are required.',
      })
    }

    const targetSlots = resolveHoldSlots({
      rawSlot: req.body?.slot ?? req.body?.startSlot ?? '',
      slots: req.body?.slots,
      durationHours: req.body?.durationHours,
    })

    if (!targetSlots || targetSlots.length === 0) {
      return res.status(400).json({
        error: 'Selected slot must fall within operating hours (06:00 AM - 10:00 PM).',
        detail: 'Selected slot must fall within operating hours (06:00 AM - 10:00 PM).',
      })
    }

    const nowIST = getNowIST()
    if (targetSlots.some((s) => isSlotExpired(date, s, nowIST))) {
      const msg = `Slot ${targetSlots[0]} on ${date} has already passed and can no longer be locked.`
      return res.status(400).json({ error: msg, detail: msg })
    }

    const [arena, userDoc] = await Promise.all([
      Arena.findOne({ id: arenaId }).lean(),
      User.findOne({ id: userId }, { _id: 0, id: 1, name: 1 }).lean(),
    ])

    const arenaName = String(req.body?.arenaName || arena?.name || `Arena #${arenaId}`).trim()
    const holderName = String(requestedName || userDoc?.name || `Player #${userId}`).trim()

    const legacyStartLabels = targetSlots.map((s) => s.split(' - ')[0].trim())
    const bookingConflict = await Booking.findOne({
      arena_id: arenaId,
      date,
      status: { $regex: /^(pending|confirmed)$/i },
      $or: [
        { slots: { $in: targetSlots } },
        { slot: { $in: [...targetSlots, ...legacyStartLabels] } },
      ],
    }).lean()

    if (bookingConflict) {
      const msg = 'This slot is already booked or pending approval.'
      return res.status(409).json({ error: msg, detail: msg })
    }

    const now = new Date()
    const holdConflict = await SlotHold.findOne({
      arenaId,
      date,
      slot: { $in: targetSlots },
      expiresAt: { $gt: now },
      holderUserId: { $ne: userId },
    }).lean()

    if (holdConflict) {
      const msg = `Slot ${holdConflict.slot} is temporarily held in another player's checkout.`
      return res.status(409).json({
        error: msg,
        detail: msg,
        lockedBy: holdConflict.holderName,
        expiresAt: holdConflict.expiresAt,
      })
    }

    // Purge any stale expired holds on these slots before upserting
    await SlotHold.deleteMany({
      arenaId,
      date,
      slot: { $in: targetSlots },
      expiresAt: { $lte: now },
    })

    const expiresAt = new Date(Date.now() + HOLD_TTL_MS)
    const upsertedHolds = []

    for (const slotRange of targetSlots) {
      const doc = await SlotHold.findOneAndUpdate(
        {
          arenaId,
          date,
          slot: slotRange,
          $or: [{ holderUserId: userId }, { expiresAt: { $lte: now } }],
        },
        {
          $set: {
            arenaId,
            arenaName,
            date,
            slot: slotRange,
            holderUserId: userId,
            holderName,
            expiresAt,
          },
          $setOnInsert: {
            createdAt: now,
          },
        },
        { upsert: true, new: true }
      ).lean()
      upsertedHolds.push(doc)
    }

    const serverNow = new Date().toISOString()
    return res.status(201).json({
      hold: upsertedHolds[0],
      holds: upsertedHolds,
      expiresAt: expiresAt.toISOString(),
      serverNow,
    })
  } catch (err) {
    if (err?.code === 11000) {
      const msg = 'This slot was just locked in another player checkout.'
      return res.status(409).json({ error: msg, detail: msg })
    }
    return res.status(500).json({ detail: 'Failed to lock slot hold.' })
  }
})

// DELETE /api/holds — release one or more held slots (when removed from cart)
app.delete('/api/holds', async (req, res) => {
  try {
    const payload = { ...(req.query || {}), ...(req.body || {}) }
    const arenaId = Number(payload.arenaId ?? payload.arena_id)
    const date = String(payload.date || '').trim()
    const userIdRaw = payload.userId ?? payload.user_id
    const userId = userIdRaw !== undefined && userIdRaw !== '' ? Number(userIdRaw) : null

    if (!arenaId || !date) {
      return res.status(400).json({ detail: 'arenaId and date are required.' })
    }

    const targetSlots = resolveHoldSlots({
      rawSlot: payload.slot ?? payload.startSlot ?? '',
      slots: payload.slots,
      durationHours: payload.durationHours,
    })

    const filter = { arenaId, date }
    if (targetSlots && targetSlots.length > 0) {
      filter.slot = { $in: targetSlots }
    }
    if (userId) {
      filter.holderUserId = userId
    }

    const result = await SlotHold.deleteMany(filter)
    return res.json({
      deletedCount: result.deletedCount || 0,
      serverNow: new Date().toISOString(),
    })
  } catch {
    return res.status(500).json({ detail: 'Failed to release slot hold.' })
  }
})

// DELETE /api/holds/user/:userId — clear all active holds for a user on cart clear / logout
app.delete('/api/holds/user/:userId', async (req, res) => {
  try {
    const userId = Number(req.params.userId)
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ detail: 'Valid numeric userId is required.' })
    }
    const result = await SlotHold.deleteMany({ holderUserId: userId })
    return res.json({
      deletedCount: result.deletedCount || 0,
      serverNow: new Date().toISOString(),
    })
  } catch {
    return res.status(500).json({ detail: 'Failed to clear user slot holds.' })
  }
})

// POST /api/auth/signup
app.post('/api/auth/signup', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim()
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase()
    const password = String(req.body?.password || '')
    const phone = String(req.body?.phone || '').trim()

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
      phone,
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

// GET /api/bookings (returns all active slot locks across users; redacts other players' private contact/payment info for non-admins)
app.get('/api/bookings', async (req, res) => {
  try {
    const userIdParam = req.query.user_id
    const filter = userIdParam !== undefined ? { user_id: Number(userIdParam) } : {}
    const callerId = Number(req.headers['user-id'])
    const caller = Number.isFinite(callerId)
      ? await User.findOne({ id: callerId }).select('id role').lean()
      : null
    const isAdminCaller = caller?.role === 'admin'

    const [rows, users] = await Promise.all([
      Booking.find(filter).sort({ id: -1 }).lean(),
      User.find({}, { _id: 0, id: 1, name: 1, phone: 1, email: 1 }).lean(),
    ])
    const userById = new Map(users.map((u) => [u.id, u]))
    return res.json(
      rows.map((b) => {
        const owner = userById.get(b.user_id)
        const canViewDetails = isAdminCaller || (caller && caller.id === b.user_id)
        return serializeBooking(
          b,
          owner?.name || '',
          owner?.phone || '',
          owner?.email || '',
          !canViewDetails
        )
      })
    )
  } catch {
    return res.status(500).json({ detail: 'Failed to load bookings.' })
  }
})

// POST /api/bookings (supports continuous 1h-4h multi-slot booking in 'pending' state)
app.post('/api/bookings', async (req, res) => {
  try {
    const userId = Number(req.body?.user_id ?? req.body?.userId)
    const arenaId = Number(req.body?.arena_id ?? req.body?.arenaId)
    const date = String(req.body?.date || '').trim()
    const rawStartSlot = String(
      req.body?.startSlot ?? req.body?.slot ?? ''
    ).trim()
    const durationHours = Number(req.body?.durationHours ?? 1)
    const requestedEquipment = Array.isArray(req.body?.equipment)
      ? req.body.equipment
      : []

    if (!userId || !arenaId || !date || !rawStartSlot) {
      return res.status(400).json({
        detail: 'userId, arenaId, date, and startSlot are required.',
      })
    }

    if (
      !Number.isInteger(durationHours) ||
      durationHours < 1 ||
      durationHours > 4
    ) {
      return res.status(400).json({
        detail: 'durationHours must be an integer between 1 and 4.',
      })
    }

    const startHour = parseStartHour(rawStartSlot)
    if (
      startHour === null ||
      startHour < OPENING_HOUR ||
      startHour + durationHours > CLOSING_HOUR
    ) {
      return res.status(400).json({
        detail:
          'Selected start time and duration must fall within operating hours (06:00 AM - 10:00 PM).',
      })
    }

    const requestedSlots = Array.from({ length: durationHours }, (_, idx) =>
      buildHourlySlotRange(startHour + idx)
    )
    const legacyStartLabels = Array.from({ length: durationHours }, (_, idx) =>
      formatHourLabel(startHour + idx)
    )
    const displaySlotRange = `${formatHourLabel(startHour)} - ${formatHourLabel(
      startHour + durationHours
    )}`

    const nowIST = getNowIST()
    if (requestedSlots.some((slotRange) => isSlotExpired(date, slotRange, nowIST))) {
      const msg = `Slot ${displaySlotRange} on ${date} has already passed and can no longer be booked.`
      return res.status(400).json({ error: msg, detail: msg })
    }

    const [initialUser, arena, dbEquipment] = await Promise.all([
      Number.isFinite(userId) ? User.findOne({ id: userId }).lean() : Promise.resolve(null),
      Arena.findOne({ id: arenaId }).lean(),
      Equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 }).lean(),
    ])

    let user = initialUser
    if (!user && req.body?.userEmail) {
      user = await User.findOne({
        email: String(req.body.userEmail).trim().toLowerCase(),
      }).lean()
    }

    if (!user) {
      return res.status(404).json({ detail: 'User not found.' })
    }
    if (!arena) {
      return res.status(404).json({ detail: 'Arena not found.' })
    }

    // Check overlap against both multi-slot arrays and legacy single-slot records
    const conflict = await Booking.findOne({
      arena_id: arenaId,
      date,
      status: { $regex: /^(pending|confirmed)$/i },
      $or: [
        { slots: { $in: requestedSlots } },
        { slot: { $in: [...requestedSlots, ...legacyStartLabels] } },
      ],
    }).lean()

    if (conflict) {
      return res.status(409).json({
        detail:
          'One or more hours in your selected duration are already booked or pending approval',
      })
    }

    const nowForHold = new Date()
    const activeHoldConflict = await SlotHold.findOne({
      arenaId,
      date,
      slot: { $in: requestedSlots },
      expiresAt: { $gt: nowForHold },
      holderUserId: { $ne: userId },
    }).lean()

    if (activeHoldConflict) {
      const msg = `Slot ${activeHoldConflict.slot} is currently held in another player's checkout until ${new Date(
        activeHoldConflict.expiresAt
      ).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })} IST.`
      return res.status(409).json({ error: msg, detail: msg })
    }

    // Authoritative pricing from live MongoDB Arena and Equipment documents
    const equipById = new Map(dbEquipment.map((e) => [e.id, e]))
    const equipByName = new Map(
      dbEquipment.map((e) => [e.name.toLowerCase(), e])
    )
    const verifiedEquipment = []
    let equipmentTotal = 0
    for (const item of requestedEquipment) {
      const matched =
        (item?.id !== undefined && equipById.get(Number(item.id))) ||
        (item?.name && equipByName.get(String(item.name).toLowerCase()))
      if (matched) {
        verifiedEquipment.push({
          id: matched.id,
          name: matched.name,
          price: matched.price,
        })
        equipmentTotal += Number(matched.price)
      }
    }

    const isPeakStart = startHour >= 19
    const hourlyRate = isPeakStart ? arena.peak_rate : arena.base_rate
    const totalAmount = hourlyRate * durationHours + equipmentTotal

    const userPhone = String(req.body?.userPhone || user.phone || '').trim()
    const paymentMethod = String(req.body?.paymentMethod || 'UPI').trim()
    const paymentRef = String(req.body?.paymentRef || `PAY-${Date.now()}`).trim()

    if (userPhone && userPhone !== user.phone) {
      await User.updateOne({ id: user.id }, { phone: userPhone }).catch(() => {})
    }

    const recipientEmail = String(user.email || req.body?.userEmail || '')
      .trim()
      .toLowerCase()

    const nextId = await getNextSequentialId(Booking)
    const created = await Booking.create({
      id: nextId,
      user_id: userId,
      userPhone,
      userEmail: recipientEmail,
      arena_id: arenaId,
      arena_name: arena.name,
      date,
      slot: displaySlotRange,
      slots: requestedSlots,
      durationHours,
      paymentMethod,
      paymentRef,
      equipment: verifiedEquipment,
      amount: totalAmount,
      status: 'pending',
    })

    // Convert any temporary slot holds owned by the buyer into this confirmed booking record
    await SlotHold.deleteMany({
      arenaId,
      date,
      slot: { $in: requestedSlots },
      holderUserId: userId,
    }).catch(() => {})

    const bookingRefId = `BK-${1040 + created.id}`

    let playerMailResult = {
      success: false,
      emailSent: false,
      error: recipientEmail ? null : 'No email on player account',
    }
    if (recipientEmail) {
      playerMailResult = await Promise.race([
        sendPlayerBookingPendingEmail({
          to: recipientEmail,
          playerName: user.name,
          bookingRefId,
          bookings: [created],
          equipment: verifiedEquipment,
          paymentMethod,
          paymentRef,
          totalAmount,
        }),
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                success: false,
                emailSent: false,
                error: 'SMTP send timed out after 8s',
              }),
            8000
          )
        ),
      ])
    }

    void sendAdminNewBookingAlertEmail({
      playerName: user.name,
      playerPhone: userPhone,
      playerEmail: recipientEmail,
      bookingRefId,
      bookings: [created],
      equipment: verifiedEquipment,
      paymentMethod,
      paymentRef,
      totalAmount,
    })

    return res.status(201).json({
      ...serializeBooking(created, user.name, userPhone, recipientEmail),
      emailSent: Boolean(playerMailResult?.success),
      recipientEmail,
      emailError: playerMailResult?.error || null,
    })
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        detail:
          'One or more hours in your selected duration are already booked or pending approval',
      })
    }
    return res.status(500).json({ detail: 'Failed to create booking.' })
  }
})

// POST /api/bookings/batch (atomic multi-day, multi-slot batch reservation)
app.post('/api/bookings/batch', async (req, res) => {
  const batchId = `BATCH-${Date.now()}`
  try {
    const userId = Number(req.body?.userId ?? req.body?.user_id)
    const items = Array.isArray(req.body?.items) ? req.body.items : []
    const requestedEquipment = Array.isArray(req.body?.equipment)
      ? req.body.equipment
      : []

    if (!userId || items.length === 0) {
      return res.status(400).json({
        detail: 'userId and at least one booking slot item are required.',
      })
    }

    const [initialUser, allArenas, dbEquipment] = await Promise.all([
      Number.isFinite(userId) ? User.findOne({ id: userId }).lean() : Promise.resolve(null),
      Arena.find({}).lean(),
      Equipment.find({}, { _id: 0, id: 1, name: 1, price: 1 }).lean(),
    ])

    let user = initialUser
    if (!user && req.body?.userEmail) {
      user = await User.findOne({
        email: String(req.body.userEmail).trim().toLowerCase(),
      }).lean()
    }

    if (!user) {
      return res.status(404).json({ detail: 'User not found.' })
    }

    const arenaById = new Map(allArenas.map((a) => [a.id, a]))
    const equipById = new Map(dbEquipment.map((e) => [e.id, e]))
    const equipByName = new Map(
      dbEquipment.map((e) => [e.name.toLowerCase(), e])
    )

    const verifiedEquipment = []
    let equipmentTotal = 0
    for (const eq of requestedEquipment) {
      const matched =
        (eq?.id !== undefined && equipById.get(Number(eq.id))) ||
        (eq?.name && equipByName.get(String(eq.name).toLowerCase()))
      if (matched) {
        verifiedEquipment.push({
          id: matched.id,
          name: matched.name,
          price: matched.price,
        })
        equipmentTotal += Number(matched.price)
      }
    }

    // 1. Validate every item and check for intra-batch or DB slot conflicts before inserting anything
    const preparedItems = []
    const seenKeys = new Set()
    const batchNowIST = getNowIST()

    for (const item of items) {
      const arenaId = Number(item?.arenaId ?? item?.arena_id)
      const date = String(item?.date || '').trim()
      const rawStartSlot = String(
        item?.startSlot ?? item?.slot ?? ''
      ).trim()
      const durationHours = Number(item?.durationHours ?? 1)

      if (!arenaId || !date || !rawStartSlot) {
        return res.status(400).json({
          detail: 'Each batch item must include arenaId, date, and slot.',
        })
      }

      if (
        !Number.isInteger(durationHours) ||
        durationHours < 1 ||
        durationHours > 4
      ) {
        return res.status(400).json({
          detail: 'durationHours must be an integer between 1 and 4.',
        })
      }

      const arena = arenaById.get(arenaId)
      if (!arena) {
        return res.status(404).json({ detail: `Arena #${arenaId} not found.` })
      }

      const startHour = parseStartHour(rawStartSlot)
      if (
        startHour === null ||
        startHour < OPENING_HOUR ||
        startHour + durationHours > CLOSING_HOUR
      ) {
        return res.status(400).json({
          detail: `Selected slot (${rawStartSlot}) exceeds operating hours (06:00 AM - 10:00 PM).`,
        })
      }

      const requestedSlots = Array.from({ length: durationHours }, (_, idx) =>
        buildHourlySlotRange(startHour + idx)
      )
      const legacyStartLabels = Array.from({ length: durationHours }, (_, idx) =>
        formatHourLabel(startHour + idx)
      )
      const displaySlotRange = `${formatHourLabel(startHour)} - ${formatHourLabel(
        startHour + durationHours
      )}`

      if (
        requestedSlots.some((slotRange) =>
          isSlotExpired(date, slotRange, batchNowIST)
        )
      ) {
        const msg = `Slot ${displaySlotRange} on ${date} has already passed and can no longer be booked.`
        return res.status(400).json({ error: msg, detail: msg })
      }

      for (const hourRange of requestedSlots) {
        const intraKey = `${arenaId}__${date}__${hourRange}`
        if (seenKeys.has(intraKey)) {
          return res.status(409).json({
            detail: `Duplicate slot in cart: ${arena.name} on ${date} (${hourRange}).`,
          })
        }
        seenKeys.add(intraKey)
      }

      const conflict = await Booking.findOne({
        arena_id: arenaId,
        date,
        status: { $regex: /^(pending|confirmed)$/i },
        $or: [
          { slots: { $in: requestedSlots } },
          { slot: { $in: [...requestedSlots, ...legacyStartLabels] } },
        ],
      }).lean()

      if (conflict) {
        return res.status(409).json({
          detail: `Slot conflict: ${arena.name} on ${date} (${displaySlotRange}) is already booked or pending approval.`,
        })
      }

      const activeHoldConflict = await SlotHold.findOne({
        arenaId,
        date,
        slot: { $in: requestedSlots },
        expiresAt: { $gt: new Date() },
        holderUserId: { $ne: userId },
      }).lean()

      if (activeHoldConflict) {
        const msg = `Slot hold conflict: ${arena.name} on ${date} (${activeHoldConflict.slot}) is currently locked in another player's checkout.`
        return res.status(409).json({ error: msg, detail: msg })
      }

      const isPeakStart = startHour >= 19
      const hourlyRate = isPeakStart ? arena.peak_rate : arena.base_rate
      const courtPrice = hourlyRate * durationHours

      preparedItems.push({
        arena,
        date,
        displaySlotRange,
        requestedSlots,
        durationHours,
        courtPrice,
      })
    }

    const userPhone = String(req.body?.userPhone || user.phone || '').trim()
    const paymentMethod = String(req.body?.paymentMethod || 'UPI').trim()
    const paymentRef = String(req.body?.paymentRef || `PAY-${Date.now()}`).trim()

    if (userPhone && userPhone !== user.phone) {
      await User.updateOne({ id: user.id }, { phone: userPhone }).catch(() => {})
    }

    const recipientEmail = String(user.email || req.body?.userEmail || '')
      .trim()
      .toLowerCase()

    // 2. Build documents with sequential IDs and shared batchId
    let nextId = await getNextSequentialId(Booking)
    const docsToInsert = preparedItems.map((entry, idx) => ({
      id: nextId + idx,
      user_id: userId,
      userPhone,
      userEmail: recipientEmail,
      arena_id: entry.arena.id,
      arena_name: entry.arena.name,
      date: entry.date,
      slot: entry.displaySlotRange,
      slots: entry.requestedSlots,
      durationHours: entry.durationHours,
      batchId,
      paymentMethod,
      paymentRef,
      equipment: idx === 0 ? verifiedEquipment : [],
      amount: entry.courtPrice + (idx === 0 ? equipmentTotal : 0),
      status: 'pending',
    }))

    const createdDocs = await Booking.insertMany(docsToInsert, { ordered: true })

    // Release buyer's temporary SlotHold records now that bookings exist in MongoDB
    const holdCleanupOr = preparedItems.map((entry) => ({
      arenaId: entry.arena.id,
      date: entry.date,
      slot: { $in: entry.requestedSlots },
    }))
    if (holdCleanupOr.length > 0) {
      await SlotHold.deleteMany({
        holderUserId: userId,
        $or: holdCleanupOr,
      }).catch(() => {})
    }
    const totalAmount = createdDocs.reduce(
      (sum, doc) => sum + Number(doc.amount || 0),
      0
    )

    let playerMailResult = {
      success: false,
      emailSent: false,
      error: recipientEmail ? null : 'No email on player account',
    }
    if (recipientEmail) {
      playerMailResult = await Promise.race([
        sendPlayerBookingPendingEmail({
          to: recipientEmail,
          playerName: user.name,
          bookingRefId: batchId,
          bookings: createdDocs,
          equipment: verifiedEquipment,
          paymentMethod,
          paymentRef,
          totalAmount,
        }),
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                success: false,
                emailSent: false,
                error: 'SMTP send timed out after 8s',
              }),
            8000
          )
        ),
      ])
    }

    void sendAdminNewBookingAlertEmail({
      playerName: user.name,
      playerPhone: userPhone,
      playerEmail: recipientEmail,
      bookingRefId: batchId,
      bookings: createdDocs,
      equipment: verifiedEquipment,
      paymentMethod,
      paymentRef,
      totalAmount,
    })

    return res.status(201).json({
      batchId,
      paymentMethod,
      paymentRef,
      totalAmount,
      emailSent: Boolean(playerMailResult?.success),
      recipientEmail,
      emailError: playerMailResult?.error || null,
      bookings: createdDocs.map((doc) =>
        serializeBooking(doc, user.name, userPhone, recipientEmail)
      ),
    })
  } catch (err) {
    await Booking.deleteMany({ batchId }).catch(() => {})
    if (err?.code === 11000) {
      return res.status(409).json({
        detail:
          'One or more slots in your cart were just booked by another player. Please refresh and try again.',
      })
    }
    return res.status(500).json({ detail: 'Failed to create batch booking.' })
  }
})

// PATCH /api/admin/bookings/batch/:batchId/status (Owner Admin confirms or cancels a whole batch)
app.patch('/api/admin/bookings/batch/:batchId/status', async (req, res) => {
  try {
    const admin = await verifyAdminHeader(req, res)
    if (!admin) return

    const batchId = String(req.params.batchId || '').trim()
    const nextStatus = String(req.body?.status || '')
      .trim()
      .toLowerCase()

    if (!batchId) {
      return res.status(400).json({ detail: 'batchId is required.' })
    }
    if (!['confirmed', 'cancelled'].includes(nextStatus)) {
      return res.status(400).json({
        detail: "Status must be either 'confirmed' or 'cancelled'.",
      })
    }

    const result = await Booking.updateMany({ batchId }, { status: nextStatus })
    if (result.matchedCount === 0) {
      return res.status(404).json({ detail: 'Batch booking not found.' })
    }

    const [updatedDocs, users] = await Promise.all([
      Booking.find({ batchId }).sort({ id: 1 }).lean(),
      User.find({}, { _id: 0, id: 1, name: 1, phone: 1, email: 1 }).lean(),
    ])
    const userById = new Map(users.map((u) => [u.id, u]))

    return res.json({
      batchId,
      status: nextStatus,
      updatedCount: updatedDocs.length,
      bookings: updatedDocs.map((doc) => {
        const owner = userById.get(doc.user_id)
        return serializeBooking(
          doc,
          owner?.name || '',
          owner?.phone || '',
          owner?.email || ''
        )
      }),
    })
  } catch {
    return res.status(500).json({ detail: 'Failed to update batch booking status.' })
  }
})

// PATCH /api/admin/bookings/:id/status (Owner Admin confirms or cancels a booking)
app.patch('/api/admin/bookings/:id/status', async (req, res) => {
  try {
    const admin = await verifyAdminHeader(req, res)
    if (!admin) return

    const idParam = String(req.params.id || '').trim()
    const normalizedStatus = String(req.body?.status || '')
      .toLowerCase()
      .trim()

    if (!['confirmed', 'cancelled'].includes(normalizedStatus)) {
      return res.status(400).json({
        detail: "Status must be either 'confirmed' or 'cancelled'.",
      })
    }

    let updated = null
    const bkMatch = /^BK-(\d+)$/i.exec(idParam)
    if (/^[0-9a-fA-F]{24}$/.test(idParam) && mongoose.isValidObjectId(idParam)) {
      updated = await Booking.findByIdAndUpdate(
        idParam,
        { status: normalizedStatus },
        { returnDocument: 'after' }
      ).lean()
    } else if (bkMatch) {
      const derivedId = Number(bkMatch[1]) - 1040
      updated = await Booking.findOneAndUpdate(
        { id: derivedId },
        { status: normalizedStatus },
        { returnDocument: 'after' }
      ).lean()
    } else if (!Number.isNaN(Number(idParam))) {
      updated = await Booking.findOneAndUpdate(
        { id: Number(idParam) },
        { status: normalizedStatus },
        { returnDocument: 'after' }
      ).lean()
    }

    if (!updated) {
      return res.status(404).json({ detail: 'Booking not found.' })
    }

    let bookingUser = await User.findOne({ id: updated.user_id })
      .select('name phone email')
      .lean()
    if (!bookingUser && updated.userName) {
      bookingUser = await User.findOne({ name: updated.userName })
        .select('name phone email')
        .lean()
    }

    const playerName = bookingUser?.name || updated.userName || 'Player'
    const playerPhone = bookingUser?.phone || updated.userPhone || ''
    const playerEmail = String(
      updated.userEmail || bookingUser?.email || ''
    )
      .trim()
      .toLowerCase()

    if (playerEmail && !updated.userEmail) {
      await Booking.updateOne(
        { _id: updated._id },
        { userEmail: playerEmail }
      ).catch(() => {})
    }

    console.log(
      `[Admin Status Update] Booking ${updated.id} -> ${normalizedStatus} | Resolved playerEmail: ${playerEmail || 'NONE'}`
    )

    let emailResult = {
      success: false,
      emailSent: false,
      error: 'No player email on booking',
    }
    if (playerEmail && playerEmail.includes('@')) {
      const templateParams = {
        playerName,
        bookingId: updated.id,
        arenaName: updated.arena_name,
        date: updated.date,
        slot: updated.slot,
        equipment: updated.equipment,
        paymentMethod: updated.paymentMethod,
        paymentRef: updated.paymentRef,
        amount: updated.amount,
      }
      const subject =
        normalizedStatus === 'confirmed'
          ? `Booking Confirmed: ${updated.arena_name} (${updated.date})`
          : `Booking Cancelled: ${updated.arena_name} (${updated.date})`
      const html =
        normalizedStatus === 'confirmed'
          ? bookingConfirmedTemplate(templateParams)
          : bookingCancelledTemplate(templateParams)

      emailResult = await Promise.race([
        sendEmail({
          to: playerEmail,
          subject,
          html,
        }),
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                success: false,
                emailSent: false,
                error: 'SMTP send timed out after 8s',
              }),
            8000
          )
        ),
      ])

      if (emailResult?.success) {
        console.log(
          `[Mailer] ${normalizedStatus === 'confirmed' ? 'Confirmation' : 'Cancellation'} email sent to ${playerEmail} (BK-${1040 + updated.id})`
        )
      }
    }

    const serializedBooking = serializeBooking(
      updated,
      playerName,
      playerPhone,
      playerEmail
    )

    return res.json({
      ...serializedBooking,
      booking: serializedBooking,
      emailSent: Boolean(emailResult?.success),
      recipientEmail: playerEmail,
      emailError: emailResult?.error || null,
    })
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
    await verifyMailerOnStartup()
    app.listen(PORT, () => {
      console.log(`ReserveArena Express API listening on http://localhost:${PORT}`)
    })
  } catch (err) {
    console.error('MongoDB Atlas connection failed:', err.message)
    process.exit(1)
  }
}

startServer()
