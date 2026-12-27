const nodemailer = require('nodemailer');
require('dotenv').config();
const { FRONTEND_URL, PAYMENT_TIMEOUT_MINUTES } = require('./config');

// Create the "Courier" that knows how to log into your Gmail
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

// A reusable function to send emails
const sendOTPEmail = async (recipientEmail, otpCode) => {
    const mailOptions = {
        from: process.env.EMAIL_USER,
        to: recipientEmail,
        subject: 'Your Login OTP - Community Hall Booking',
        html: `
            <h2>Welcome to the Community Hall System</h2>
            <p>Your one-time password (OTP) is: <strong>${otpCode}</strong></p>
            <p>This code is valid for 10 minutes. Do not share it with anyone.</p>
        `
    };

    try {
        await transporter.sendMail(mailOptions);
        console.log(`Email successfully sent to ${recipientEmail}`);
        return true;
    } catch (error) {
        console.error("Error sending email:", error);
        return false;
    }
};

/* ------------------------------------------------------------------ */
/* Week 7: booking status alerts (approved / rejected / released)       */
/* ------------------------------------------------------------------ */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const METHOD_LABEL = { cash: 'cash', upi: 'UPI', card: 'card', other: 'another method' };
const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const longDate = (ymd) => {
    const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};
const time12 = (t) => {
    if (!t) return '';
    const [h, m] = String(t).split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

// booking: { id, hall_name, booking_date (YYYY-MM-DD), start_time, end_time, guests, total_amount, advance_amount, name }
// extra:   { reason, refund, balance, method }
function buildStatusEmail(kind, booking, extra = {}) {
    const b = booking;
    const name = esc(b.name || 'there');
    const details = [
        ['Booking', `#${b.id}`],
        ['Hall', esc(b.hall_name)],
        ['Date', esc(longDate(b.booking_date))],
        b.start_time ? ['Time', `${time12(b.start_time)} – ${time12(b.end_time)}`] : null,
        b.guests ? ['Guests', esc(b.guests)] : null,
    ].filter(Boolean);

    const content = {
        approved: {
            subject: `Booking approved - ${b.hall_name}`,
            color: '#6B8E4E',
            heading: 'Your booking is approved',
            lines: [
                `Good news, ${name}! Your request has been approved.`,
                'You can download your official booking permit from your dashboard (Upcoming Reservations). Please carry a copy to the venue.',
                b.total_amount > 0 ? `Balance payable at the venue: <strong>${rupees(b.total_amount - b.advance_amount)}</strong> (total ${rupees(b.total_amount)}, advance ${rupees(b.advance_amount)} already paid).` : '',
            ],
        },
        rejected: {
            subject: `Update on your booking request - ${b.hall_name}`,
            color: '#B91C1C',
            heading: 'Your booking request was not approved',
            lines: [
                `Hello ${name}, unfortunately we could not approve your request.`,
                extra.reason ? `Reason: <strong>${esc(extra.reason)}</strong>` : '',
                extra.refund ? `Your advance of <strong>${rupees(b.advance_amount)}</strong> will be refunded.` : '',
                'You are welcome to choose another date or hall.',
            ],
        },
        paid_in_full: {
            subject: `Payment received in full - ${b.hall_name}`,
            color: '#6B8E4E',
            heading: 'Full payment received',
            lines: [
                `Thank you, ${name}! We have received the balance of <strong>${rupees(extra.balance)}</strong> (${esc(METHOD_LABEL[extra.method] || 'paid at the venue')}) for your booking.`,
                `Your booking is now <strong>paid in full</strong>: total ${rupees(b.total_amount)}, made up of ${rupees(b.advance_amount)} paid online and ${rupees(extra.balance)} at the venue.`,
                'Your updated receipt is ready in your dashboard under Upcoming Reservations, where you can download it.',
            ],
        },
        expired: {
            subject: `Booking request cancelled - ${b.hall_name}`,
            color: '#D5851F',
            heading: 'Your request was released',
            lines: [
                `Hello ${name}, we did not receive the advance payment within ${PAYMENT_TIMEOUT_MINUTES} minutes, so your request was cancelled automatically and the date is open again.`,
                'If you still want this hall, you can send a new request at any time.',
            ],
        },
    }[kind];

    const rows = details.map(([k, v]) => `<tr><td style="padding:6px 0;color:#7A6A5C;width:90px">${k}</td><td style="padding:6px 0;font-weight:600;color:#5A3E2B">${v}</td></tr>`).join('');
    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;background:#FAF6EE;padding:24px">
        <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #E8DFD0">
          <div style="background:#5A3E2B;color:#fff;padding:20px 28px;font-size:22px;font-weight:bold">Gather<span style="color:#D5851F">Hall</span></div>
          <div style="padding:28px">
            <h2 style="margin:0 0 14px;color:${content.color};font-size:20px">${content.heading}</h2>
            ${content.lines.filter(Boolean).map((l) => `<p style="margin:0 0 12px;color:#5A3E2B;line-height:1.5">${l}</p>`).join('')}
            <table style="width:100%;border-collapse:collapse;margin:18px 0;border-top:1px solid #EFE7DA">${rows}</table>
            <a href="${esc(FRONTEND_URL)}/dashboard" style="display:inline-block;background:#D5851F;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:12px">Open my dashboard</a>
          </div>
          <div style="padding:14px 28px;background:#FAF6EE;color:#7A6A5C;font-size:12px">This is an automated message from GatherHall.</div>
        </div>
      </div>`;
    return { subject: content.subject, html };
}

// Fire-and-forget safe: never throws, returns true/false
const sendBookingStatusEmail = async (to, kind, booking, extra) => {
    if (!to) return false;
    try {
        const { subject, html } = buildStatusEmail(kind, booking, extra);
        await transporter.sendMail({ from: `"GatherHall" <${process.env.EMAIL_USER}>`, to, subject, html });
        console.log(`Status email (${kind}) sent to ${to}`);
        return true;
    } catch (error) {
        console.error(`Could not send ${kind} email to ${to}:`, error.message);
        return false;
    }
};

module.exports = { sendOTPEmail, sendBookingStatusEmail, buildStatusEmail };
