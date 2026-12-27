// Week 7: official PDF documents (PDFKit): booking permit and payment receipt.
// Note: PDFKit's built-in fonts have no rupee sign, so amounts are written as "Rs."
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

const LOGO = path.join(__dirname, '..', 'assets', 'logo-icon.png');
const C = { walnut: '#5A3E2B', sage: '#6B8E4E', amber: '#D5851F', cream: '#FAF6EE', line: '#E8DFD0', muted: '#7A6A5C' };

const money = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN')}`;
const parseYmd = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const longDate = (s) => parseYmd(s).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const time12 = (t) => {
  if (!t) return '';
  const [h, m] = String(t).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const METHOD = { cash: 'Cash', upi: 'UPI', card: 'Card', other: 'Other' };
const shortDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const balanceNote = (b) => `${METHOD[b.balance_method] || 'Received'}, ${shortDate(b.balance_received_at)}`;
const pad = (id) => String(id).padStart(6, '0');

const permitNumber = (b) => `GH-${parseYmd(b.booking_date).getFullYear()}-${pad(b.id)}`;
const receiptNumber = (b) => `GH-R-${pad(b.id)}`;

function render(spec) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: spec.title, Author: 'GatherHall', Subject: spec.refValue } });
  const W = doc.page.width;
  const inner = W - 100;

  // Header band
  doc.rect(0, 0, W, 110).fill(C.walnut);
  doc.save(); doc.fillOpacity(0.08).circle(W - 30, 10, 85).fill('#FFFFFF'); doc.restore();
  doc.roundedRect(50, 26, 90, 58, 10).fill('#FFFFFF');
  if (fs.existsSync(LOGO)) doc.image(LOGO, 56, 33, { fit: [78, 44] });
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(26).text('GatherHall', 156, 34, { lineBreak: false });
  doc.fillColor('#E9DFD3').font('Helvetica').fontSize(10).text('Community Hall Booking & Management', 156, 68, { lineBreak: false });

  // Title + status badge
  doc.fillColor(C.walnut).font('Helvetica-Bold').fontSize(24).text(spec.title, 50, 140, { lineBreak: false });
  doc.fillColor(C.muted).font('Helvetica').fontSize(11).text(spec.subtitle, 50, 172, { lineBreak: false });
  doc.roundedRect(W - 50 - 120, 140, 120, 28, 14).fill(spec.badge.color);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(11).text(spec.badge.text, W - 50 - 120, 149, { width: 120, align: 'center', lineBreak: false });

  // Reference number
  doc.fillColor(C.muted).font('Helvetica').fontSize(9).text(spec.refLabel.toUpperCase(), 50, 205, { lineBreak: false });
  doc.fillColor(C.amber).font('Helvetica-Bold').fontSize(15).text(spec.refValue, 50, 218, { lineBreak: false });

  // Details card
  const rowH = 32;
  let y = 250;
  const drawRows = (rows, { boldLast = false } = {}) => {
    const top = y;
    doc.roundedRect(50, top, inner, rows.length * rowH + 12, 12).fillAndStroke(C.cream, C.line);
    rows.forEach(([label, value], i) => {
      const ry = top + 6 + i * rowH;
      const strong = boldLast && i === rows.length - 1;
      doc.fillColor(C.muted).font('Helvetica').fontSize(8.5).text(String(label).toUpperCase(), 70, ry + 11, { width: 150, lineBreak: false });
      doc.fillColor(strong ? C.amber : C.walnut).font('Helvetica-Bold').fontSize(strong ? 13 : 11.5)
        .text(String(value), 230, ry + (strong ? 8 : 9), { width: inner - 200, lineBreak: false, ellipsis: true });
      if (i < rows.length - 1) doc.moveTo(70, ry + rowH).lineTo(50 + inner - 20, ry + rowH).lineWidth(0.5).strokeColor(C.line).stroke();
    });
    y = top + rows.length * rowH + 12;
  };
  drawRows(spec.details);

  if (spec.summary && spec.summary.length) {
    y += 22;
    doc.fillColor(C.walnut).font('Helvetica-Bold').fontSize(13).text(spec.summaryTitle, 50, y, { lineBreak: false });
    y += 22;
    drawRows(spec.summary, { boldLast: true });
  }

  // Notes
  y += 24;
  doc.fillColor(C.walnut).font('Helvetica-Bold').fontSize(11).text(spec.notesTitle, 50, y, { lineBreak: false });
  y += 18;
  spec.notes.forEach((n, i) => {
    doc.fillColor(C.muted).font('Helvetica').fontSize(9).text(`${i + 1}.  ${n}`, 50, y, { width: inner });
    y = doc.y + 4;
  });

  // Footer
  const fy = doc.page.height - 70;
  doc.moveTo(50, fy).lineTo(W - 50, fy).lineWidth(0.5).strokeColor(C.line).stroke();
  doc.fillColor(C.muted).font('Helvetica').fontSize(8)
    .text(`Generated on ${new Date().toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short' })}  |  ${spec.refValue}  |  This is a computer-generated document.`,
      50, fy + 10, { width: inner, align: 'center', lineBreak: false });
  doc.end();
  return doc;
}

// booking: { id, status, payment_status, booking_date, start_time, end_time, guests, total_amount,
//            advance_amount, payment_ref, hall_name, full_name, email }
function buildPermitPdf(b) {
  const balance = Math.max(0, Number(b.total_amount) - Number(b.advance_amount));
  return render({
    title: 'Booking Permit',
    subtitle: 'Official booking confirmation',
    badge: { text: 'APPROVED', color: C.sage },
    refLabel: 'Permit number',
    refValue: permitNumber(b),
    details: [
      ['Hall', b.hall_name],
      ['Event date', longDate(b.booking_date)],
      ['Time', b.start_time ? `${time12(b.start_time)} to ${time12(b.end_time)}` : '-'],
      ['Expected guests', b.guests || '-'],
      ['Booked by', b.full_name || b.email || '-'],
      ['Email', b.email || '-'],
      ['Booking ID', `#${b.id}`],
    ],
    summaryTitle: 'Payment summary',
    summary: Number(b.total_amount) > 0 ? [
      ['Total hall charges', money(b.total_amount)],
      ['Advance paid', money(b.advance_amount)],
      ...(b.balance_received_at && balance > 0 ? [['Balance received', `${money(balance)} (${balanceNote(b)})`]] : []),
      b.balance_received_at ? ['Amount due at venue', 'Nil (paid in full)'] : ['Balance payable at venue', money(balance)],
    ] : [],
    notesTitle: 'Conditions of use',
    notes: [
      'This permit is valid only for the hall, date and time shown above.',
      'Please show this permit (printed or on your phone) at the venue.',
      'The number of guests must not exceed the capacity of the hall.',
      'The balance amount is payable as per the hall management\'s instructions.',
    ],
  });
}

function buildReceiptPdf(b) {
  const balance = Math.max(0, Number(b.total_amount) - Number(b.advance_amount));
  const paidInFull = Boolean(b.balance_received_at) && b.payment_status === 'paid';
  const badge = paidInFull ? { text: 'PAID IN FULL', color: C.sage } : {
    paid: { text: 'PAID', color: C.sage },
    refund_pending: { text: 'REFUND DUE', color: C.amber },
    refunded: { text: 'REFUNDED', color: C.muted },
  }[b.payment_status] || { text: String(b.payment_status).toUpperCase(), color: C.muted };

  return render({
    title: 'Payment Receipt',
    subtitle: paidInFull ? 'Payment for a hall booking' : 'Advance payment for a hall booking',
    badge,
    refLabel: 'Receipt number',
    refValue: receiptNumber(b),
    details: [
      ['Hall', b.hall_name],
      ['Event date', longDate(b.booking_date)],
      ['Paid by', b.full_name || b.email || '-'],
      ['Email', b.email || '-'],
      ['Booking ID', `#${b.id}`],
      ['Booking status', String(b.status).charAt(0).toUpperCase() + String(b.status).slice(1)],
      ['Payment reference', b.payment_ref || '-'],
    ],
    summaryTitle: 'Amount',
    summary: paidInFull ? [
      ['Total hall charges', money(b.total_amount)],
      ['Advance paid (online)', money(b.advance_amount)],
      ['Balance received', balance > 0 ? `${money(balance)} (${balanceNote(b)})` : 'Nil'],
      ['Total paid', money(b.total_amount)],
    ] : [
      ['Total hall charges', money(b.total_amount)],
      ['Balance (payable later)', money(balance)],
      ['Advance amount (this receipt)', money(b.advance_amount)],
    ],
    notesTitle: 'Notes',
    notes: [
      paidInFull
        ? 'The advance was paid through the GatherHall checkout (demo mode: no real money is charged). The balance was received at the venue.'
        : 'Payment recorded through the GatherHall checkout (demo mode: no real money is charged).',
      'Please keep this receipt for your records.',
      b.payment_status === 'refund_pending' ? 'This booking was cancelled or rejected. A refund of the advance is being processed.' : null,
      b.payment_status === 'refunded' ? 'The advance for this booking has been refunded.' : null,
    ].filter(Boolean),
  });
}

module.exports = { buildPermitPdf, buildReceiptPdf, permitNumber, receiptNumber };
