import assert from 'node:assert/strict'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import mongoose from 'mongoose'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
dotenv.config({ path: path.resolve(__dirname, '.env') })

import { Booking, User } from './models.js'
import {
  getNowIST,
  getRollingScheduleDays,
  isSlotExpired,
  parseSlotStartHour24,
} from './timeUtils.js'

const BASE_URL = 'http://localhost:8000/api'

async function main() {
  console.log('--- ReserveArena Real-Time IST Schedule Verification ---')

  // 1. Verify getNowIST() and getRollingScheduleDays(5)
  const nowIST = getNowIST()
  console.log('Current IST:', nowIST)
  assert.match(nowIST.dateStr, /^\d{4}-\d{2}-\d{2}$/, 'IST dateStr must be YYYY-MM-DD')
  assert.equal(nowIST.timezone, 'Asia/Kolkata')

  const rollingDays = getRollingScheduleDays(5)
  assert.equal(rollingDays.length, 5, 'Rolling schedule must contain 5 days')
  assert.equal(rollingDays[0].dateStr, nowIST.dateStr, 'First rolling day must be Today in IST')
  assert.equal(rollingDays[0].dayLabel, 'Today')
  assert.equal(rollingDays[1].dayLabel, 'Tomorrow')
  console.log(
    'Rolling 5 Days:',
    rollingDays.map((d) => `${d.dayLabel} (${d.dateStr})`).join(' | ')
  )

  // 2. Verify parseSlotStartHour24 and isSlotExpired logic
  assert.equal(parseSlotStartHour24('06:00 AM - 07:00 AM'), 6)
  assert.equal(parseSlotStartHour24('12:00 PM - 01:00 PM'), 12)
  assert.equal(parseSlotStartHour24('08:00 PM - 09:00 PM'), 20)
  assert.equal(parseSlotStartHour24('11:00 PM'), 23)

  const refMidday = { dateStr: '2026-12-05', hour24: 11, minute: 30 }
  assert.equal(
    isSlotExpired('2026-12-04', '09:00 PM - 10:00 PM', refMidday),
    true,
    'Yesterday slot must be expired'
  )
  assert.equal(
    isSlotExpired('2026-12-05', '10:00 AM - 11:00 AM', refMidday),
    true,
    'Earlier slot today (10 AM when IST is 11:30 AM) must be expired'
  )
  assert.equal(
    isSlotExpired('2026-12-05', '11:00 AM - 12:00 PM', refMidday),
    true,
    'Ongoing slot today (11 AM start when IST hour is 11) must be expired'
  )
  assert.equal(
    isSlotExpired('2026-12-05', '08:00 PM - 09:00 PM', refMidday),
    false,
    'Future slot today (8 PM when IST is 11:30 AM) must NOT be expired'
  )
  assert.equal(
    isSlotExpired('2026-12-06', '06:00 AM - 07:00 AM', refMidday),
    false,
    'Tomorrow 6 AM slot must NOT be expired'
  )
  console.log('isSlotExpired() unit assertions PASSED.')

  // 3. Verify GET /api/schedule/meta
  const metaRes = await fetch(`${BASE_URL}/schedule/meta`)
  assert.equal(metaRes.status, 200, 'GET /api/schedule/meta must return 200')
  const metaJson = await metaRes.json()
  assert.equal(metaJson.serverTimeIST.dateStr, nowIST.dateStr)
  assert.equal(metaJson.rollingDays.length, 5)
  console.log('GET /api/schedule/meta PASSED.')

  // 4. Connect directly to MongoDB to find a valid player & clean up test booking afterwards
  await mongoose.connect(process.env.MONGODB_URI, {
    writeConcern: { w: 'majority' },
  })
  await Booking.deleteMany({ paymentRef: 'TEST-RT-CLEANUP' })
  const player =
    (await User.findOne({ email: 'kavylunagariya01@gmail.com' }).lean()) ||
    (await User.findOne({ role: 'player' }).lean())
  assert.ok(player, 'Need at least one player account in MongoDB for API tests')

  // 5. Verify POST /api/bookings rejects an expired slot with HTTP 400
  const expiredRes = await fetch(`${BASE_URL}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: player.id,
      userEmail: player.email,
      arenaId: 1,
      date: nowIST.dateStr,
      startSlot: '06:00 AM - 07:00 AM',
      durationHours: 1,
      equipment: [],
      paymentMethod: 'UPI',
      paymentRef: 'TEST-EXP-001',
    }),
  })
  const expiredBody = await expiredRes.json()
  if (nowIST.hour24 >= 6) {
    assert.equal(
      expiredRes.status,
      400,
      `Expected HTTP 400 for elapsed 6 AM slot on ${nowIST.dateStr}, got ${expiredRes.status}`
    )
    assert.match(expiredBody.error || expiredBody.detail, /already passed/i)
    console.log('POST /api/bookings elapsed slot -> HTTP 400 PASSED:', expiredBody.error)
  }

  // Yesterday must ALWAYS return 400 regardless of hour
  const yesterdayDt = new Date(
    Date.UTC(nowIST.year, nowIST.month - 1, nowIST.day - 1)
  )
  const yesterdayStr = yesterdayDt.toISOString().slice(0, 10)
  const pastDayRes = await fetch(`${BASE_URL}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: player.id,
      userEmail: player.email,
      arenaId: 1,
      date: yesterdayStr,
      startSlot: '08:00 PM - 09:00 PM',
      durationHours: 1,
      equipment: [],
      paymentMethod: 'UPI',
      paymentRef: 'TEST-YEST-001',
    }),
  })
  assert.equal(pastDayRes.status, 400, 'Yesterday booking must return HTTP 400')
  console.log('POST /api/bookings yesterday slot -> HTTP 400 PASSED.')

  // 6. Verify POST /api/bookings accepts a genuine upcoming slot (Day + 4 at 06:00 AM or free hour), then delete it
  const futureDate = rollingDays[4].dateStr
  const existingFuture = await Booking.find({
    arena_id: 2,
    date: futureDate,
    status: { $regex: /^(pending|confirmed)$/i },
  }).lean()
  const takenHours = new Set(existingFuture.map((b) => parseSlotStartHour24(b.slot)))
  let candidateHour = 6
  while (takenHours.has(candidateHour) && candidateHour < 21) {
    candidateHour += 1
  }
  const candidateLabel = `${String(candidateHour > 12 ? candidateHour - 12 : candidateHour).padStart(2, '0')}:00 ${candidateHour >= 12 ? 'PM' : 'AM'}`

  const validRes = await fetch(`${BASE_URL}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: player.id,
      userEmail: player.email,
      arenaId: 2,
      date: futureDate,
      startSlot: candidateLabel,
      durationHours: 1,
      equipment: [],
      paymentMethod: 'UPI',
      paymentRef: 'TEST-RT-CLEANUP',
    }),
  })
  assert.equal(
    validRes.status,
    201,
    `Expected HTTP 201 for future open slot ${candidateLabel} on ${futureDate}, got ${validRes.status}`
  )
  const validCreated = await validRes.json()
  assert.ok(validCreated?.id, 'Created booking must return numeric id')
  await Booking.deleteOne(
    { id: validCreated.id },
    { writeConcern: { w: 'majority' } }
  )
  console.log(
    `POST /api/bookings upcoming open slot (${futureDate} ${candidateLabel}) -> HTTP 201 PASSED (cleaned up booking #${validCreated.id}).`
  )

  // 7. Verify Arena Assistant chatbot uses live IST dates for "today" and rejects elapsed hours
  const chatTodayRes = await fetch(`${BASE_URL}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'user-id': String(player.id) },
    body: JSON.stringify({ message: 'is football available today at 8pm?' }),
  })
  assert.equal(chatTodayRes.status, 200)
  const chatTodayJson = await chatTodayRes.json()
  console.log('Chatbot ("today at 8pm") reply summary:', chatTodayJson.summary)
  assert.ok(
    chatTodayJson.reply.includes('Today') ||
      chatTodayJson.items?.some((it) => String(it.openText || '').includes('Today')),
    'Chatbot must reference live Today IST date'
  )

  const chatExpiredRes = await fetch(`${BASE_URL}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'user-id': String(player.id) },
    body: JSON.stringify({ message: 'check football availability today at 6am' }),
  })
  assert.equal(chatExpiredRes.status, 200)
  const chatExpiredJson = await chatExpiredRes.json()
  console.log('Chatbot ("today at 6am") reply summary:', chatExpiredJson.summary)
  if (nowIST.hour24 >= 6) {
    assert.ok(
      !String(chatExpiredJson.items?.[0]?.openText || '').includes('Open: Today'),
      'Elapsed 6am slot today must NOT be reported as OPEN'
    )
  }

  await mongoose.disconnect()
  console.log('ALL REAL-TIME IST SCHEDULE VERIFICATIONS PASSED!')
}

main().catch(async (err) => {
  console.error('VERIFICATION FAILED:', err)
  try {
    await mongoose.disconnect()
  } catch {
    // ignore
  }
  process.exit(1)
})
