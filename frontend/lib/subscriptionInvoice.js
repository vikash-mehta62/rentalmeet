import jsPDF from 'jspdf';

/**
 * Generates and downloads a clean RentalMeet Subscription Tax Invoice PDF
 * matching the booking InvoiceDownload.js layout.
 */
export async function downloadSubscriptionInvoice(sub, ownerInfo = {}) {
  if (!sub) return;

  let settings = null;
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues/platform-settings/public`);
    const data = await res.json();
    if (data?.success) settings = data.settings;
  } catch {}

  const toBase64 = (url) =>
    new Promise((resolve) => {
      fetch(url)
        .then((r) => r.blob())
        .then((blob) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        })
        .catch(() => resolve(null));
    });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 14;
  const CW = W - M * 2;

  const fmtAmt = (n) =>
    'Rs.' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtD = (d) =>
    d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';

  const setFont = (style, size, color = [17, 24, 39]) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const rect = (x, y, w, h, fill, stroke) => {
    if (fill) doc.setFillColor(...fill);
    if (stroke) doc.setDrawColor(...stroke);
    doc.rect(x, y, w, h, fill && stroke ? 'FD' : fill ? 'F' : 'S');
  };
  const line = (x1, y1, x2, y2, color = [229, 231, 235], width = 0.3) => {
    doc.setDrawColor(...color);
    doc.setLineWidth(width);
    doc.line(x1, y1, x2, y2);
  };
  const right = (text, x, y) => doc.text(String(text), x, y, { align: 'right' });

  const rawSubRef = sub.subscriptionId || `SUB-${String(sub._id || '').slice(-8).toUpperCase()}`;
  const invoiceNo = /^SUB-INV-/i.test(rawSubRef)
    ? rawSubRef
    : (/^SUB-/i.test(rawSubRef) ? rawSubRef.replace(/^SUB-/i, 'SUB-INV-') : `SUB-INV-${rawSubRef}`);
  const owner = sub.owner && typeof sub.owner === 'object' ? sub.owner : ownerInfo;

  const baseAmt = Number(sub.amount || 0);
  const taxAmt = Number(sub.taxAmount ?? Math.round(baseAmt * 0.18));
  const totalAmt = Number(sub.totalAmount ?? baseAmt + taxAmt);
  const cgst = Math.round((taxAmt / 2) * 100) / 100;
  const sgst = Math.round((taxAmt - cgst) * 100) / 100;

  let y = 14;
  const logoB64 = await toBase64('/logo-pdf.jpg');
  if (logoB64) {
    doc.addImage(logoB64, 'JPEG', M, y, 62, 10.7);
  } else {
    setFont('bold', 16, [245, 158, 11]);
    doc.text('RentalMeet', M, y + 8);
  }

  const accentColor = [245, 158, 11];
  setFont('bold', 15, accentColor);
  right('SUBSCRIPTION INVOICE', W - M, y + 5);
  setFont('normal', 8, [107, 114, 128]);
  right('Invoice No: ' + invoiceNo, W - M, y + 10);
  right('Date: ' + fmtD(sub.startDate || sub.createdAt || new Date()), W - M, y + 14);

  const payBadge = String(
    sub.status === 'cancelled' ? 'CANCELLED' : sub.paymentStatus || 'free'
  ).toUpperCase();
  const badgeColors = {
    PAID: [[209, 250, 229], [6, 95, 70]],
    FREE: [[219, 234, 254], [30, 64, 175]],
    PENDING: [[254, 243, 199], [146, 64, 14]],
    CANCELLED: [[254, 226, 226], [153, 27, 27]],
  };
  const [bgC, txC] = badgeColors[payBadge] || badgeColors.PENDING;
  const badgeW = 22,
    badgeH = 5;
  const badgeX = W - M - badgeW;
  rect(badgeX, y + 17, badgeW, badgeH, bgC, bgC);
  setFont('bold', 7, txC);
  doc.text(payBadge, badgeX + badgeW / 2, y + 17 + 3.5, { align: 'center' });

  y += 26;
  line(M, y, W - M, y, accentColor, 1);
  y += 5;

  // Two-Column Cards: BILLED TO + SUPPLIER (PLATFORM)
  const cardW = (CW - 4) / 2;
  const cardH = 38;

  // Left card — BILLED TO
  rect(M, y, cardW, cardH, [255, 251, 235], [253, 230, 138]);
  setFont('bold', 7, [146, 64, 14]);
  doc.text('BILLED TO (VENUE OWNER)', M + 3, y + 5);
  line(M + 3, y + 6.5, M + cardW - 3, y + 6.5, [253, 230, 138], 0.3);

  let cy = y + 11;
  const kvLine = (label, val, yy) => {
    setFont('normal', 7.5, [107, 114, 128]);
    doc.text(label, M + 3, yy);
    setFont('bold', 7.5, [17, 24, 39]);
    doc.text(String(val || '-').slice(0, 38), M + 22, yy);
  };
  kvLine('Name', owner?.name || 'Venue Owner', cy); cy += 4.5;
  kvLine('Owner ID', owner?.userId || '-', cy); cy += 4.5;
  kvLine('Email', owner?.email || '-', cy); cy += 4.5;
  kvLine('Phone', owner?.phone || '-', cy); cy += 4.5;
  if (owner?.companyName) kvLine('Company', owner.companyName, cy);

  // Right card — SUPPLIER (PLATFORM)
  const rx = M + cardW + 4;
  rect(rx, y, cardW, cardH, [255, 251, 235], [253, 230, 138]);
  setFont('bold', 7, [146, 64, 14]);
  doc.text('SUPPLIER (PLATFORM)', rx + 3, y + 5);
  line(rx + 3, y + 6.5, rx + cardW - 3, y + 6.5, [253, 230, 138], 0.3);

  let ry = y + 11;
  const rkvLine = (label, val, yy) => {
    setFont('normal', 7.5, [107, 114, 128]);
    doc.text(label, rx + 3, yy);
    setFont('bold', 7.5, [17, 24, 39]);
    doc.text(String(val || '-').slice(0, 36), rx + 24, yy);
  };
  rkvLine('Platform', settings?.companyName || 'RentalMeet', ry); ry += 4.5;
  rkvLine('GSTIN', settings?.gstNumber || settings?.platformGSTIN || 'Registered', ry); ry += 4.5;
  rkvLine('SAC / HSN', '998314', ry); ry += 4.5;
  rkvLine('Billing Cycle', String(sub.billingCycle || 'monthly').toUpperCase(), ry); ry += 4.5;
  rkvLine(
    'Source',
    sub.source === 'admin'
      ? 'Admin Assigned'
      : sub.source === 'free'
      ? 'Complimentary'
      : 'Razorpay Online',
    ry
  );

  y += cardH + 7;

  // Table Header
  const cols = [CW * 0.44, CW * 0.22, CW * 0.16, CW * 0.18];
  const colX = [M, M + cols[0], M + cols[0] + cols[1], M + cols[0] + cols[1] + cols[2]];

  rect(M, y, CW, 7, accentColor, accentColor);
  setFont('bold', 7.5, [255, 255, 255]);
  doc.text('DESCRIPTION', colX[0] + 2, y + 4.8);
  doc.text('VALIDITY', colX[1] + 2, y + 4.8);
  right('BASE RATE', colX[3] - 2, y + 4.8);
  right('AMOUNT', colX[3] + cols[3] - 2, y + 4.8);
  y += 7;

  // Plan Row
  const planTitle = sub.planName || `${String(sub.plan || 'Pro').toUpperCase()} Subscription Plan`;
  const subTitle = sub.customVenuesCount
    ? `Custom Portfolio (${sub.customVenuesCount} Venues)`
    : `Cycle: ${String(sub.billingCycle || 'monthly').toUpperCase()}`;
  const validityText = `${fmtD(sub.startDate || sub.createdAt)} to ${sub.expiryDate ? fmtD(sub.expiryDate) : 'Lifetime'}`;

  rect(M, y, CW, 12, [255, 255, 255], [229, 231, 235]);
  setFont('bold', 8.5, [17, 24, 39]);
  doc.text(planTitle, colX[0] + 2, y + 4.5);
  setFont('normal', 7, [107, 114, 128]);
  doc.text(subTitle, colX[0] + 2, y + 9);
  setFont('normal', 8, [17, 24, 39]);
  doc.text(validityText, colX[1] + 2, y + 6.5);
  right(fmtAmt(baseAmt), colX[3] - 2, y + 6.5);
  setFont('bold', 8.5, [17, 24, 39]);
  right(fmtAmt(baseAmt), colX[3] + cols[3] - 2, y + 6.5);
  y += 16;

  // Totals Summary Box (matching InvoiceDownload.js)
  const totLines = [
    ['Taxable Value (Subtotal)', fmtAmt(baseAmt), null],
    ['CGST @ 9%', fmtAmt(cgst), null],
    ['SGST @ 9%', fmtAmt(sgst), null],
  ];
  const totH = totLines.length * 6 + 10;
  rect(M, y, CW, totH, [255, 251, 235], [253, 230, 138]);

  let ty = y + 5;
  totLines.forEach(([label, val, color]) => {
    setFont('normal', 8.5, color || [55, 65, 81]);
    doc.text(label, M + 4, ty);
    right(val, W - M - 4, ty);
    ty += 6;
  });
  line(M + 4, ty - 1, W - M - 4, ty - 1, [253, 230, 138], 0.5);
  setFont('bold', 10, accentColor);
  doc.text('SUBSCRIPTION INVOICE TOTAL', M + 4, ty + 4);
  right(fmtAmt(totalAmt), W - M - 4, ty + 4);
  y += totH + 8;

  // Transaction / Reference Note
  const payIdNote = sub.paymentDetails?.razorpay_payment_id;
  const ordIdNote = sub.paymentDetails?.razorpay_order_id || sub.razorpaySubscriptionId;
  if (payIdNote || ordIdNote || sub.adminNote || sub.cancelReason) {
    const noteLines = [payIdNote, ordIdNote, sub.adminNote, sub.cancelReason].filter(Boolean).length;
    rect(M, y, CW, Math.max(14, noteLines * 4.8 + 5), [249, 250, 251], [229, 231, 235]);
    let ny = y + 5;
    if (payIdNote) {
      setFont('normal', 7.5, [75, 85, 99]);
      doc.text(`Payment ID / Txn Ref: ${payIdNote}`, M + 3, ny);
      ny += 4.5;
    }
    if (ordIdNote) {
      setFont('normal', 7.5, [75, 85, 99]);
      doc.text(`Order / Subscription Ref: ${ordIdNote}`, M + 3, ny);
      ny += 4.5;
    }
    if (sub.adminNote) {
      setFont('normal', 7.5, [75, 85, 99]);
      doc.text(`Reference / Note: ${sub.adminNote}`, M + 3, ny);
      ny += 4.5;
    }
    if (sub.cancelReason) {
      setFont('bold', 7.5, [185, 28, 28]);
      doc.text(`Cancellation Reason: ${sub.cancelReason}`, M + 3, ny);
    }
    y += Math.max(18, noteLines * 4.8 + 9);
  }

  // Admin Platform Signature (if configured in Admin -> Platform Settings)
  const sigUrl = settings?.platformInvoiceSignature || settings?.gstInvoiceSignature || null;
  const sigB64 = sigUrl ? await toBase64(sigUrl) : null;
  const sigY = Math.min(248, Math.max(y + 4, 212));
  const sigW = 40, sigH = 14, sigX = W - M - sigW;
  if (sigB64) {
    const imgFormat = sigB64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    doc.addImage(sigB64, imgFormat, sigX, sigY, sigW, sigH);
  }
  line(sigX, sigY + sigH + 1, sigX + sigW, sigY + sigH + 1, [55, 65, 81], 0.3);
  setFont('bold', 7, [55, 65, 81]);
  doc.text('For RentalMeet (Authorized)', sigX + sigW / 2, sigY + sigH + 4.5, { align: 'center' });

  // Footer
  line(M, 274, W - M, 274, [229, 231, 235], 0.3);
  setFont('normal', 7.5, [107, 114, 128]);
  doc.text(
    'This is a computer-generated subscription tax invoice issued by RentalMeet.',
    W / 2,
    280,
    { align: 'center' }
  );

  doc.save(`RentalMeet-Subscription-Invoice-${invoiceNo}.pdf`);
}
