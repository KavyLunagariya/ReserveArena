import mongoose from 'mongoose'

export const ADMIN_EMAIL = 'admin@reservearena.com'

const userSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    phone: { type: String, default: '', trim: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user', required: true },
  },
  { timestamps: true }
)

const arenaSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    sport: { type: String, required: true, trim: true },
    specs: { type: [String], default: [] },
    base_rate: { type: Number, required: true },
    peak_rate: { type: Number, required: true },
    rating: { type: String, default: '4.8' },
    image: { type: String, required: true },
  },
  { timestamps: true }
)

const equipmentSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true },
  },
  { timestamps: true }
)

const bookingSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    user_id: { type: Number, required: true, index: true },
    userPhone: { type: String, default: '', trim: true },
    userEmail: { type: String, default: '', lowercase: true, trim: true },
    arena_id: { type: Number, required: true, index: true },
    arena_name: { type: String, required: true },
    date: { type: String, required: true },
    slot: { type: String, required: true },
    slots: { type: [String], default: [] },
    durationHours: { type: Number, default: 1 },
    batchId: { type: String, default: null, index: true },
    paymentMethod: { type: String, default: 'UPI', trim: true },
    paymentRef: { type: String, default: '', trim: true },
    equipment: {
      type: [
        new mongoose.Schema(
          {
            id: Number,
            name: String,
            price: Number,
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    amount: { type: Number, required: true },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'cancelled'],
      default: 'pending',
      trim: true,
    },
  },
  { timestamps: true }
)

bookingSchema.pre('validate', function normalizeStatus() {
  if (this.status) {
    this.status = String(this.status).trim().toLowerCase()
  }
})

// Multikey partial unique index preventing any individual hourly slot overlap
// across active (pending or confirmed) bookings on the same arena and date.
bookingSchema.index(
  { arena_id: 1, date: 1, slots: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'confirmed'] } },
  }
)

const expenseSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    category: { type: String, required: true, trim: true },
    amount: { type: Number, required: true },
    date: { type: String, required: true },
  },
  { timestamps: true }
)

const slotHoldSchema = new mongoose.Schema({
  arenaId: { type: Number, required: true, index: true },
  arenaName: { type: String, default: '', trim: true },
  date: { type: String, required: true, index: true },
  slot: { type: String, required: true, trim: true },
  holderUserId: { type: Number, required: true, index: true },
  holderName: { type: String, default: 'Player', trim: true },
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
})

// Automatic MongoDB TTL cleanup + deterministic uniqueness per active slot
slotHoldSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
slotHoldSchema.index({ arenaId: 1, date: 1, slot: 1 }, { unique: true })

export const User = mongoose.models.User || mongoose.model('User', userSchema)
export const Arena = mongoose.models.Arena || mongoose.model('Arena', arenaSchema)
export const Equipment =
  mongoose.models.Equipment || mongoose.model('Equipment', equipmentSchema)
export const Booking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema)
export const Expense = mongoose.models.Expense || mongoose.model('Expense', expenseSchema)
export const SlotHold =
  mongoose.models.SlotHold || mongoose.model('SlotHold', slotHoldSchema)

export async function getNextPlayerId() {
  const last = await User.findOne({ id: { $lt: 999 } })
    .sort({ id: -1 })
    .lean()
  return (last?.id || 2) + 1
}

export async function getNextSequentialId(Model) {
  const last = await Model.findOne().sort({ id: -1 }).lean()
  return (last?.id || 0) + 1
}

export async function ensureBookingIndexes() {
  try {
    const indexes = await Booking.collection.indexes()
    const legacyIdx = indexes.find(
      (idx) => idx.name === 'arena_id_1_date_1_slot_1'
    )
    if (legacyIdx) {
      await Booking.collection.dropIndex('arena_id_1_date_1_slot_1')
    }
    await Booking.syncIndexes()
    await SlotHold.syncIndexes()
  } catch {
    // Collection may not exist yet; createIndexes will run on first insert
  }
}

export async function seedDatabase() {
  await ensureBookingIndexes()

  // 1. Ensure both Demo Player (kavy@reservearena.com) and Owner Admin (admin@reservearena.com) exist
  const [hasDemoPlayer, hasAdminUser] = await Promise.all([
    User.findOne({ email: 'kavy@reservearena.com' }).select('_id').lean(),
    User.findOne({ email: ADMIN_EMAIL }).select('_id').lean(),
  ])

  if (!hasDemoPlayer) {
    const id1Taken = await User.findOne({ id: 1 }).select('_id').lean()
    const playerId = id1Taken ? await getNextPlayerId() : 1
    await User.create({
      id: playerId,
      name: 'Kavy',
      email: 'kavy@reservearena.com',
      password: 'user123',
      phone: '+91 98765 43210',
      role: 'user',
    })
  }

  if (!hasAdminUser) {
    const id999Taken = await User.findOne({ id: 999 }).select('_id').lean()
    const adminId = id999Taken ? (await getNextSequentialId(User)) : 999
    await User.create({
      id: adminId,
      name: 'Arena Owner',
      email: ADMIN_EMAIL,
      password: 'admin123',
      phone: '+91 98000 00001',
      role: 'admin',
    })
  }

  // 2. Seed Arenas (3 core facilities)
  if ((await Arena.countDocuments()) === 0) {
    await Arena.insertMany([
      {
        id: 1,
        name: 'Green Football Turf',
        sport: 'Football',
        specs: ['5-a-side', 'FIFA Grade', 'Floodlights'],
        base_rate: 1200,
        peak_rate: 1800,
        rating: '4.9',
        image:
          'https://images.unsplash.com/photo-1522947961977-67fe74257c16?auto=format&fit=crop&w=1200&q=80',
      },
      {
        id: 2,
        name: 'Bright Blue Pickleball Court',
        sport: 'Pickleball',
        specs: ['Outdoor', 'Fenced', 'Equipment rental'],
        base_rate: 600,
        peak_rate: 900,
        rating: '4.8',
        image:
          'https://images.unsplash.com/photo-1786626900713-b1b2121cbd64?auto=format&fit=crop&w=1200&q=80',
      },
      {
        id: 3,
        name: 'Indoor Box Cricket Net',
        sport: 'Cricket',
        specs: ['Indoor', 'Jumbo box', 'Bowling machine'],
        base_rate: 1500,
        peak_rate: 2100,
        rating: '4.9',
        image:
          'https://images.unsplash.com/photo-1771909713995-d793a0c93660?auto=format&fit=crop&w=1200&q=80',
      },
    ])
  }

  // 3. Seed Equipment (4 rental items)
  if ((await Equipment.countDocuments()) === 0) {
    await Equipment.insertMany([
      { id: 1, name: 'Pro Match Football', price: 150 },
      { id: 2, name: 'Pickleball Paddle Set', price: 200 },
      { id: 3, name: 'Cricket Kit & Stumps', price: 300 },
      { id: 4, name: 'Team Bibs', price: 100 },
    ])
  }
}
