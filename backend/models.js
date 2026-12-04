import mongoose from 'mongoose'

export const ADMIN_EMAIL = 'admin@reservearena.com'

const userSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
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
    arena_id: { type: Number, required: true, index: true },
    arena_name: { type: String, required: true },
    date: { type: String, required: true },
    slot: { type: String, required: true },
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
    status: { type: String, default: 'Confirmed' },
  },
  { timestamps: true }
)

// Prevent double-booking of the same arena, date, and slot
bookingSchema.index({ arena_id: 1, date: 1, slot: 1 }, { unique: true })

const expenseSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    category: { type: String, required: true, trim: true },
    amount: { type: Number, required: true },
    date: { type: String, required: true },
  },
  { timestamps: true }
)

export const User = mongoose.models.User || mongoose.model('User', userSchema)
export const Arena = mongoose.models.Arena || mongoose.model('Arena', arenaSchema)
export const Equipment =
  mongoose.models.Equipment || mongoose.model('Equipment', equipmentSchema)
export const Booking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema)
export const Expense = mongoose.models.Expense || mongoose.model('Expense', expenseSchema)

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

export async function seedDatabase() {
  // 1. Seed Users (1 single Owner Admin id=999 + 2 sample players)
  if ((await User.countDocuments()) === 0) {
    await User.insertMany([
      {
        id: 1,
        name: 'Kavy',
        email: 'kavy@reservearena.com',
        password: 'user123',
        role: 'user',
      },
      {
        id: 2,
        name: 'Rohan Mehta',
        email: 'rohan@reservearena.com',
        password: 'user123',
        role: 'user',
      },
      {
        id: 999,
        name: 'Arena Owner',
        email: ADMIN_EMAIL,
        password: 'admin123',
        role: 'admin',
      },
    ])
  }

  // 2. Seed Arenas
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

  // 3. Seed Equipment
  if ((await Equipment.countDocuments()) === 0) {
    await Equipment.insertMany([
      { id: 1, name: 'Pro Match Football', price: 150 },
      { id: 2, name: 'Pickleball Paddle Set', price: 200 },
      { id: 3, name: 'Cricket Kit & Stumps', price: 300 },
      { id: 4, name: 'Team Bibs', price: 100 },
    ])
  }

  // 4. Seed 3 Confirmed Bookings
  if ((await Booking.countDocuments()) === 0) {
    await Booking.insertMany([
      {
        id: 1,
        user_id: 1,
        arena_id: 1,
        arena_name: 'Green Football Turf',
        date: '2026-12-07',
        slot: '07:00 PM',
        equipment: [
          { id: 1, name: 'Pro Match Football', price: 150 },
          { id: 4, name: 'Team Bibs', price: 100 },
        ],
        amount: 2050,
        status: 'Confirmed',
      },
      {
        id: 2,
        user_id: 1,
        arena_id: 2,
        arena_name: 'Bright Blue Pickleball Court',
        date: '2026-12-09',
        slot: '08:00 AM',
        equipment: [{ id: 2, name: 'Pickleball Paddle Set', price: 200 }],
        amount: 800,
        status: 'Confirmed',
      },
      {
        id: 3,
        user_id: 2,
        arena_id: 3,
        arena_name: 'Indoor Box Cricket Net',
        date: '2026-12-08',
        slot: '07:00 PM',
        equipment: [{ id: 3, name: 'Cricket Kit & Stumps', price: 300 }],
        amount: 2400,
        status: 'Confirmed',
      },
    ])
  }

  // 5. Seed 3 Operational Expenses
  if ((await Expense.countDocuments()) === 0) {
    await Expense.insertMany([
      { id: 1, category: 'Floodlight Electricity', amount: 4500, date: '2026-12-01' },
      { id: 2, category: 'Synthetic Turf Maintenance', amount: 3200, date: '2026-12-02' },
      { id: 3, category: 'Ground Staff Wages', amount: 6000, date: '2026-12-03' },
    ])
  }
}
