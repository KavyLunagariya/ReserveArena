import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import nodemailer from 'nodemailer'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
dotenv.config({ path: path.resolve(__dirname, '.env') })

let cachedTransporter = null
let cachedKey = ''

function getSmtpConfig() {
  const smtpUser = String(process.env.SMTP_USER || '').trim()
  const smtpPass = String(process.env.SMTP_PASS || '').replace(/\s+/g, '')
  const adminEmail = String(
    process.env.ADMIN_EMAIL || smtpUser || 'admin@reservearena.com'
  ).trim()
  return { user: smtpUser, pass: smtpPass, adminEmail }
}

export function isSmtpConfigured() {
  const { user, pass } = getSmtpConfig()
  return Boolean(user && pass)
}

function getTransporter() {
  const { user, pass } = getSmtpConfig()
  const key = `${user}:${pass}`
  if (!cachedTransporter || cachedKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
    })
    cachedKey = key
  }
  return cachedTransporter
}

export async function verifyMailerOnStartup() {
  if (!isSmtpConfigured()) {
    console.warn('[Mailer Skipped] SMTP_USER or SMTP_PASS is not configured in backend/.env')
    return { success: false, error: 'SMTP credentials not configured' }
  }
  const { user } = getSmtpConfig()
  try {
    const transporter = getTransporter()
    await transporter.verify()
    console.log(`[Mailer Ready] Gmail SMTP verified for ${user}`)
    return { success: true, user }
  } catch (err) {
    console.error(`[Mailer Error] ${err?.message || err}`)
    return { success: false, error: err?.message || 'SMTP verification failed' }
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatINR(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`
}

function formatEquipmentList(equipment) {
  if (!Array.isArray(equipment) || equipment.length === 0) {
    return 'None'
  }
  return equipment
    .map((eq) =>
      typeof eq === 'string'
        ? eq
        : `${eq?.name || 'Item'}${eq?.price ? ` (${formatINR(eq.price)})` : ''}`
    )
    .join(', ')
}

function wrapEmailLayout({
  badgeText,
  badgeBg = '#C85A32',
  title,
  subtitle,
  bodyHtml,
  footerNote,
}) {
  const { user: smtpUser } = getSmtpConfig()
  const resolvedFooter =
    footerNote ||
    `ReserveArena · Sports Turf & Court Club${smtpUser ? ` · Admin (${smtpUser})` : ''}`
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#FAF9F6;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#112A24;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E7E5E4;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background-color:#112A24;padding:22px 26px;">
        <div style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:${badgeBg};color:#FFFFFF;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">
          ${escapeHtml(badgeText)}
        </div>
        <h1 style="margin:12px 0 4px;font-family:Georgia,serif;font-size:22px;line-height:1.25;color:#FFFFFF;">
          ${escapeHtml(title)}
        </h1>
        <p style="margin:0;font-size:13px;color:#D6D3D1;">
          ${escapeHtml(subtitle)}
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 26px;">
        ${bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="background-color:#FAF9F6;border-top:1px solid #E7E5E4;padding:14px 26px;font-size:12px;color:#78716C;">
        ${escapeHtml(resolvedFooter)}
      </td>
    </tr>
  </table>
</body>
</html>`
}

function buildSlotRowsHtml(bookings = []) {
  return bookings
    .map((b) => {
      const arena = escapeHtml(b.arena_name ?? b.arenaName ?? 'Arena')
      const date = escapeHtml(b.date ?? b.dateKey ?? '')
      const slot = escapeHtml(b.slot ?? b.timeSlot ?? '')
      const idLabel = escapeHtml(
        b.id ? `BK-${1040 + Number(b.id)}` : b.displayId || 'Booking'
      )
      const amt = formatINR(b.amount ?? b.totalPrice ?? 0)
      return `<tr>
        <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:13px;">
          <strong style="color:#112A24;">${arena}</strong><br />
          <span style="color:#78716C;font-size:12px;">${idLabel} · ${date} · ${slot}</span>
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:13px;font-weight:700;color:#112A24;white-space:nowrap;">
          ${amt}
        </td>
      </tr>`
    })
    .join('')
}

export async function sendEmail({ to, subject, html }) {
  const recipient = String(to || '').trim()
  if (!recipient) {
    return {
      success: false,
      emailSent: false,
      error: 'Recipient email address is missing.',
    }
  }

  if (!isSmtpConfigured()) {
    const msg = 'SMTP credentials are not configured in backend/.env'
    console.warn(`[Mailer Skipped] ${msg}`)
    return { success: false, emailSent: false, error: msg }
  }

  try {
    const { user, adminEmail } = getSmtpConfig()
    const transporter = getTransporter()
    const info = await transporter.sendMail({
      from: `"ReserveArena Admin" <${user}>`,
      replyTo: adminEmail || user,
      to: recipient,
      subject,
      html,
    })
    return {
      success: true,
      emailSent: true,
      messageId: info?.messageId || null,
      from: user,
      to: recipient,
      error: null,
    }
  } catch (err) {
    const errMsg = err?.message || String(err) || 'SMTP send failed'
    console.error(`[Mailer Error] Failed to send email to ${recipient}:`, err)
    return { success: false, emailSent: false, error: errMsg }
  }
}

export async function sendPlayerBookingPendingEmail({
  to,
  playerName,
  bookingRefId,
  bookings = [],
  equipment = [],
  paymentMethod = 'UPI',
  paymentRef = '',
  totalAmount = 0,
}) {
  const eqLabel = escapeHtml(formatEquipmentList(equipment))
  const html = wrapEmailLayout({
    badgeText: 'Pending Admin Approval',
    badgeBg: '#C85A32',
    title: 'Your Reservation Request Is Received',
    subtitle: `Hi ${playerName || 'Player'}, your slots are temporarily locked while the Owner Admin verifies payment.`,
    bodyHtml: `
      <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#44403C;">
        Reference ID: <strong style="color:#112A24;">${escapeHtml(bookingRefId)}</strong>
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF9F6;border:1px solid #E7E5E4;border-radius:12px;overflow:hidden;margin-bottom:16px;">
        ${buildSlotRowsHtml(bookings)}
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">
            Equipment Add-ons
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:12px;color:#112A24;">
            ${eqLabel}
          </td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">
            Payment Method &amp; Ref
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:12px;color:#112A24;">
            ${escapeHtml(paymentMethod)}${paymentRef ? ` · ${escapeHtml(paymentRef)}` : ''}
          </td>
        </tr>
        <tr>
          <td style="padding:12px;font-size:14px;font-weight:700;color:#112A24;">
            Total Amount
          </td>
          <td style="padding:12px;text-align:right;font-size:16px;font-weight:700;color:#C85A32;">
            ${formatINR(totalAmount)}
          </td>
        </tr>
      </table>
      <p style="margin:0;font-size:12px;color:#78716C;">
        You will receive a confirmation email as soon as the Owner Admin approves your booking.
      </p>
    `,
  })

  const result = await sendEmail({
    to,
    subject: `[ReserveArena] Booking Submitted (${bookingRefId}) — Pending Approval`,
    html,
  })

  if (result.emailSent) {
    const { user: smtpUser } = getSmtpConfig()
    console.log(`[Mailer] Pending receipt email sent from ${smtpUser} to ${to}`)
  }

  return result
}

export async function sendAdminNewBookingAlertEmail({
  to,
  playerName,
  playerPhone,
  playerEmail,
  bookingRefId,
  bookings = [],
  equipment = [],
  paymentMethod = 'UPI',
  paymentRef = '',
  totalAmount = 0,
}) {
  const { adminEmail } = getSmtpConfig()
  const recipient = to || adminEmail
  const eqLabel = escapeHtml(formatEquipmentList(equipment))

  const html = wrapEmailLayout({
    badgeText: 'New Pending Booking',
    badgeBg: '#C85A32',
    title: `Action Required: ${playerName || 'Player'} Requested a Slot`,
    subtitle: `Reference ${bookingRefId} · Review & Confirm in your Admin Portal`,
    bodyHtml: `
      <div style="background-color:#FAF9F6;border:1px solid #E7E5E4;border-radius:12px;padding:14px 16px;margin-bottom:16px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#78716C;margin-bottom:6px;">
          Player Contact Details
        </div>
        <div style="font-size:13px;color:#112A24;line-height:1.6;">
          <strong>Name:</strong> ${escapeHtml(playerName || 'Player')}<br />
          <strong>Phone:</strong> ${escapeHtml(playerPhone || 'Not provided')}<br />
          <strong>Email:</strong> ${escapeHtml(playerEmail || 'Not provided')}
        </div>
      </div>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF9F6;border:1px solid #E7E5E4;border-radius:12px;overflow:hidden;">
        ${buildSlotRowsHtml(bookings)}
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">
            Equipment
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:12px;color:#112A24;">
            ${eqLabel}
          </td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">
            Payment
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:12px;color:#112A24;">
            ${escapeHtml(paymentMethod)}${paymentRef ? ` · ${escapeHtml(paymentRef)}` : ''}
          </td>
        </tr>
        <tr>
          <td style="padding:12px;font-size:14px;font-weight:700;color:#112A24;">
            Total Booking Value
          </td>
          <td style="padding:12px;text-align:right;font-size:16px;font-weight:700;color:#C85A32;">
            ${formatINR(totalAmount)}
          </td>
        </tr>
      </table>
    `,
  })

  const result = await sendEmail({
    to: recipient,
    subject: `[Admin Alert] New Booking ${bookingRefId} from ${playerName || 'Player'} (${formatINR(totalAmount)})`,
    html,
  })

  if (result.emailSent) {
    const { user: smtpUser } = getSmtpConfig()
    console.log(`[Mailer] Admin alert email sent from ${smtpUser} to ${recipient}`)
  }

  return result
}

export function bookingConfirmedTemplate({
  playerName,
  bookingId,
  id,
  arenaName,
  arena_name,
  date,
  slot,
  timeSlot,
  equipment = [],
  paymentMethod = 'UPI',
  paymentRef = '',
  amount = 0,
}) {
  const numericId = bookingId ?? id
  const idLabel = numericId ? `BK-${1040 + Number(numericId)}` : 'Booking'
  const resolvedArena = arenaName || arena_name || 'ReserveArena Facility'
  const resolvedSlot = slot || timeSlot || ''
  const eqLabel = escapeHtml(formatEquipmentList(equipment))
  const { user: smtpUser } = getSmtpConfig()
  const adminLabel = smtpUser || 'admin@reservearena.com'

  return wrapEmailLayout({
    badgeText: 'Booking Confirmed',
    badgeBg: '#047857',
    title: 'Your Turf Booking is Confirmed!',
    subtitle: `Great news, ${playerName || 'Player'} — your reservation is locked and ready for play.`,
    footerNote: `Approved by ReserveArena Admin (${adminLabel}) · Open Daily 06:00 AM – 10:00 PM`,
    bodyHtml: `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF9F6;border:1px solid #E7E5E4;border-radius:12px;overflow:hidden;">
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Player Name</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:13px;font-weight:700;color:#112A24;">${escapeHtml(playerName || 'Player')}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Booking ID</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-family:monospace;font-size:13px;font-weight:700;color:#C85A32;">${escapeHtml(idLabel)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Arena Name</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:13px;font-weight:700;color:#112A24;">${escapeHtml(resolvedArena)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Date</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:13px;color:#112A24;">${escapeHtml(date)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Time Slot</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:13px;color:#112A24;">${escapeHtml(resolvedSlot)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Equipment Add-ons</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:12px;color:#112A24;">${eqLabel}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Payment Method &amp; Ref</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:12px;color:#112A24;">${escapeHtml(paymentMethod)}${paymentRef ? ` · ${escapeHtml(paymentRef)}` : ''}</td>
        </tr>
        <tr>
          <td style="padding:12px;font-size:14px;font-weight:700;color:#112A24;">Total Amount Paid</td>
          <td style="padding:12px;text-align:right;font-size:16px;font-weight:700;color:#047857;">${formatINR(amount)}</td>
        </tr>
      </table>
    `,
  })
}

export function bookingCancelledTemplate({
  playerName,
  bookingId,
  id,
  arenaName,
  arena_name,
  date,
  slot,
  timeSlot,
  equipment = [],
  paymentMethod = 'UPI',
  paymentRef = '',
  amount = 0,
}) {
  const numericId = bookingId ?? id
  const idLabel = numericId ? `BK-${1040 + Number(numericId)}` : 'Booking'
  const resolvedArena = arenaName || arena_name || 'ReserveArena Facility'
  const resolvedSlot = slot || timeSlot || ''
  const eqLabel = escapeHtml(formatEquipmentList(equipment))
  const { user: smtpUser } = getSmtpConfig()
  const adminLabel = smtpUser || 'admin@reservearena.com'

  return wrapEmailLayout({
    badgeText: 'Booking Cancelled',
    badgeBg: '#BE123C',
    title: `Your Turf Booking Was Cancelled (${idLabel})`,
    subtitle: `Hi ${playerName || 'Player'}, your reservation was cancelled and the time slot has been released back to the schedule.`,
    footerNote: `Updated by ReserveArena Admin (${adminLabel}) · Open Daily 06:00 AM – 10:00 PM`,
    bodyHtml: `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF9F6;border:1px solid #E7E5E4;border-radius:12px;overflow:hidden;">
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Player Name</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:13px;font-weight:700;color:#112A24;">${escapeHtml(playerName || 'Player')}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Booking ID</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-family:monospace;font-size:13px;font-weight:700;color:#BE123C;">${escapeHtml(idLabel)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Arena Name</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:13px;font-weight:700;color:#112A24;">${escapeHtml(resolvedArena)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Date</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:13px;color:#112A24;">${escapeHtml(date)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Time Slot</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:13px;color:#112A24;">${escapeHtml(resolvedSlot)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Equipment Add-ons</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:12px;color:#112A24;">${eqLabel}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;font-size:12px;color:#57534E;">Payment Method &amp; Ref</td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:right;font-size:12px;color:#112A24;">${escapeHtml(paymentMethod)}${paymentRef ? ` · ${escapeHtml(paymentRef)}` : ''}</td>
        </tr>
        <tr>
          <td style="padding:12px;font-size:14px;font-weight:700;color:#112A24;">Amount</td>
          <td style="padding:12px;text-align:right;font-size:16px;font-weight:700;color:#BE123C;">${formatINR(amount)}</td>
        </tr>
      </table>
    `,
  })
}

export async function sendPlayerStatusUpdateEmail(params) {
  const isConfirmed = String(params.status || '').toLowerCase() === 'confirmed'
  const idLabel = params.bookingId
    ? `BK-${1040 + Number(params.bookingId)}`
    : 'Booking'
  const html = isConfirmed
    ? bookingConfirmedTemplate(params)
    : bookingCancelledTemplate(params)

  const result = await sendEmail({
    to: params.to,
    subject: isConfirmed
      ? `Booking Confirmed: ${params.arenaName} (${params.date})`
      : `Booking Cancelled: ${params.arenaName} (${params.date})`,
    html,
  })

  if (result.emailSent) {
    const { user: smtpUser } = getSmtpConfig()
    console.log(
      `[Mailer] ${isConfirmed ? 'Confirmation' : 'Cancellation'} email sent from ${smtpUser} to ${params.to} (${idLabel})`
    )
  }

  return result
}
