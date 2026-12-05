import assert from 'node:assert/strict'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import mongoose from 'mongoose'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
dotenv.config({ path: path.resolve(__dirname, '.env') })

import { Booking, SlotHold, User } from './models.js'
import { getRollingScheduleDays, parseSlotStartHour24 } from './timeUtils.js'

const BASE_URL = 'http://localhost:8000/api'

async function main() {
  console.log('--- ReserveArena Multi-User Hold Lock & Sync Verification ---')

  await mongoose.connect(process.env.MONGODB_URI, {
    writeConcern: { w: 'majority' },
  })

  // Ensure we have 2 distinct player users for multi-user lock conflict verification
  const players = await User.find({ role: 'user' }).sort({ id: 1 }).limit(2).lean()
  assert.ok(players.length >= 2, 'Need at least 2 player accounts in MongoDB')
  const playerA = players[0]
  const playerB = players[1]
  console.log('Player A:', playerA.id, playerA.name, '| Player B:', playerB.id, playerB.name)

  // Pick a guaranteed open future slot (Day + 4 on Arena 2 or Arena 3)
  const rollingDays = getRollingScheduleDays(5)
  const testDate = rollingDays[4].dateStr
  const testArenaId = 2
  const testArenaName = 'Bright Blue Pickleball Court'

  const existingBookings = await Booking.find({
    arena_id: testArenaId,
    date: testDate,
    status: { $regex: /^(pending|confirmed)$/i },
  }).lean()
  const takenHours = new Set(existingBookings.map((b) => parseSlotStartHour24(b.slot)))
  let candidateHour = 7
  while (takenHours.has(candidateHour) && candidateHour < 21) {
    candidateHour += 1
  }
  const pad2 = (n) => String(n).padStart(2, '0')
  const fmt = (h) => `${pad2(h > 12 ? h - 12 : h)}:00 ${h >= 12 ? 'PM' : 'AM'}`
  const testSlot = `${fmt(candidateHour)} - ${fmt(candidateHour + 1)}`
  console.log('Testing slot:', testArenaName, testDate, testSlot)

  // Clean up any leftover test hold on this slot before starting
  await SlotHold.deleteMany(
    { arenaId: testArenaId, date: testDate, slot: testSlot },
    { writeConcern: { w: 'majority' } }
  )

  // Step 1: Player A locks the slot via POST /api/holds (5 min TTL)
  const holdARes = await fetch(`${BASE_URL}/holds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      arenaId: testArenaId,
      arenaName: testArenaName,
      date: testDate,
      slot: testSlot,
      userId: playerA.id,
      userName: playerA.name,
    }),
  })
  assert.equal(holdARes.status, 201, 'Player A POST /api/holds should succeed with 201')
  const holdAJson = await holdARes.json()
  assert.ok(holdAJson.expiresAt, 'Hold response must return expiresAt')
  const ttlMinutes = (Date.parse(holdAJson.expiresAt) - Date.parse(holdAJson.serverNow)) / 60000
  assert.ok(ttlMinutes > 4.5 && ttlMinutes <= 5.1, `Expected ~5 min TTL, got ${ttlMinutes}`)
  console.log(`1. Player A locked slot (${ttlMinutes.toFixed(2)}m TTL) PASSED.`)

  // Verify GET /api/holds surfaces Player A's lock
  const getHoldsRes = await fetch(`${BASE_URL}/holds`)
  assert.equal(getHoldsRes.status, 200)
  const getHoldsJson = await getHoldsRes.json()
  assert.ok(
    getHoldsJson.holds.some(
      (h) =>
        Number(h.arenaId) === testArenaId &&
        h.date === testDate &&
        h.slot === testSlot &&
        Number(h.holderUserId) === Number(playerA.id)
    ),
    'GET /api/holds must include Player A hold'
  )

  // Step 2: Player B attempting POST /api/holds or POST /api/bookings receives 409 Conflict
  const holdBConflict = await fetch(`${BASE_URL}/holds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      arenaId: testArenaId,
      arenaName: testArenaName,
      date: testDate,
      slot: testSlot,
      userId: playerB.id,
      userName: playerB.name,
    }),
  })
  assert.equal(
    holdBConflict.status,
    409,
    `Player B POST /api/holds must return 409 Conflict, got ${holdBConflict.status}`
  )

  const bookBConflict = await fetch(`${BASE_URL}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: playerB.id,
      userEmail: playerB.email,
      arenaId: testArenaId,
      date: testDate,
      startSlot: testSlot.split(' - ')[0],
      durationHours: 1,
      equipment: [],
      paymentMethod: 'UPI',
      paymentRef: 'TEST-HOLD-CONFLICT',
    }),
  })
  assert.equal(
    bookBConflict.status,
    409,
    `Player B POST /api/bookings must return 409 Conflict, got ${bookBConflict.status}`
  )
  console.log('2. Player B 409 Conflict on held slot (hold + booking) PASSED.')

  // Step 3: Player A completes POST /api/bookings -> creates booking & removes SlotHold
  const bookARes = await fetch(`${BASE_URL}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: playerA.id,
      userEmail: playerA.email,
      arenaId: testArenaId,
      date: testDate,
      startSlot: testSlot.split(' - ')[0],
      durationHours: 1,
      equipment: [],
      paymentMethod: 'UPI',
      paymentRef: 'TEST-HOLD-CONVERT',
    }),
  })
  assert.equal(bookARes.status, 201, 'Player A checkout should succeed with 201')
  const createdBooking = await bookARes.json()
  assert.ok(createdBooking?.id, 'Expected created booking id')

  const remainingHoldAfterBook = await SlotHold.findOne({
    arenaId: testArenaId,
    date: testDate,
    slot: testSlot,
  }).lean()
  assert.equal(
    remainingHoldAfterBook,
    null,
    'SlotHold must be deleted immediately when booking saves'
  )

  // Clean up test booking so MongoDB stays pristine for Step 4
  await Booking.deleteOne(
    { id: createdBooking.id },
    { writeConcern: { w: 'majority' } }
  )
  console.log('3. Player A checkout conversion & SlotHold auto-deletion PASSED.')

  // Step 4: Player A locks slot again, releases via DELETE /api/holds, then Player B locks freely
  const relockRes = await fetch(`${BASE_URL}/holds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      arenaId: testArenaId,
      arenaName: testArenaName,
      date: testDate,
      slot: testSlot,
      userId: playerA.id,
      userName: playerA.name,
    }),
  })
  assert.equal(relockRes.status, 201)

  const deleteRes = await fetch(`${BASE_URL}/holds`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      arenaId: testArenaId,
      date: testDate,
      slot: testSlot,
      userId: playerA.id,
    }),
  })
  assert.equal(deleteRes.status, 200)
  const deleteJson = await deleteRes.json()
  assert.equal(deleteJson.deletedCount, 1, 'Expected 1 hold released on DELETE /api/holds')

  const holdBAfterRelease = await fetch(`${BASE_URL}/holds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      arenaId: testArenaId,
      arenaName: testArenaName,
      date: testDate,
      slot: testSlot,
      userId: playerB.id,
      userName: playerB.name,
    }),
  })
  assert.equal(
    holdBAfterRelease.status,
    201,
    `Player B should now acquire hold (201) after Player A release, got ${holdBAfterRelease.status}`
  )

  // Clean up Player B hold via DELETE /api/holds/user/:userId
  const clearUserRes = await fetch(`${BASE_URL}/holds/user/${playerB.id}`, {
    method: 'DELETE',
  })
  assert.equal(clearUserRes.status, 200)
  console.log('4. DELETE /api/holds release & Player B re-acquisition PASSED.')

  await mongoose.disconnect()
  console.log('ALL MULTI-USER SLOT HOLD & SYNC VERIFICATIONS PASSED!')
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
