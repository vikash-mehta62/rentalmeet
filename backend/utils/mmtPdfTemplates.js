const { renderHtmlToPdfBuffer } = require('./htmlToPdf');
const { toBase64 } = require('./pdfImageHelper');

let cachedLogoB64 = null;
async function getLogoDataUrl() {
  if (cachedLogoB64) return cachedLogoB64;
  cachedLogoB64 = (await toBase64('/logo.png')) || (await toBase64('/android-chrome-192x192.png')) || '';
  return cachedLogoB64;
}

let cachedAuthSigB64 = null;
async function getAuthorizedSignatoryDataUrl() {
  if (cachedAuthSigB64) return cachedAuthSigB64;
  cachedAuthSigB64 = (await toBase64('/authorized-signatory.png')) || '';
  return cachedAuthSigB64;
}

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const fmtCurrency = (val) => `Rs. ${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtIntCurrency = (val) => `Rs. ${Number(val || 0).toLocaleString('en-IN')}`;

const fmtDateIST = (d) => {
  if (!d) return 'N/A';
  try {
    return new Date(d).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return String(d);
  }
};

const fmtDayIST = (d) => {
  if (!d) return '';
  try {
    return new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long' });
  } catch {
    return '';
  }
};

const fmtDateTimeIST = (d = new Date()) => {
  try {
    return new Date(d).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch {
    return new Date().toISOString();
  }
};

const SIG_SVG = `
  <svg width="132" height="38" viewBox="0 0 180 52" xmlns="http://www.w3.org/2000/svg" style="display:block;margin:0 auto;">
    <path d="M12 36 C24 12, 34 10, 30 34 C28 42, 42 18, 52 24 C56 26, 48 36, 58 34 C68 32, 74 20, 82 22 C88 24, 78 36, 90 32 C102 28, 108 16, 118 24 C122 28, 114 35, 128 31 C140 27, 152 22, 168 25" fill="none" stroke="#1e3a8a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M22 43 C65 39, 120 38, 162 41" fill="none" stroke="#1e3a8a" stroke-width="1.2" stroke-linecap="round" opacity="0.75"/>
  </svg>`;

const OWNER_SIG_SVG = `
  <svg width="128" height="36" viewBox="0 0 180 50" xmlns="http://www.w3.org/2000/svg" style="display:block;margin:0 auto;">
    <path d="M14 32 C22 10, 36 14, 34 34 C44 20, 56 20, 54 33 C64 22, 74 26, 80 31 C90 22, 102 18, 110 29 C118 35, 132 20, 148 26 C154 29, 160 27, 168 24" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M18 41 C70 39, 115 39, 164 40" fill="none" stroke="#0f172a" stroke-width="1" stroke-linecap="round" opacity="0.6"/>
  </svg>`;

const STAMP_SVG = (label = 'PAID') => `
  <svg width="64" height="64" viewBox="0 0 90 90" xmlns="http://www.w3.org/2000/svg" style="opacity:0.85;transform:rotate(-10deg);">
    <circle cx="45" cy="45" r="39" fill="none" stroke="#16a34a" stroke-width="2.2" stroke-dasharray="4 2"/>
    <circle cx="45" cy="45" r="31" fill="none" stroke="#16a34a" stroke-width="1.2"/>
    <text x="45" y="34" text-anchor="middle" font-size="8.5" font-weight="800" fill="#16a34a" font-family="sans-serif">RENTALMEET</text>
    <text x="45" y="49" text-anchor="middle" font-size="11" font-weight="900" fill="#15803d" font-family="sans-serif">${esc(label)}</text>
    <text x="45" y="61" text-anchor="middle" font-size="7.5" font-weight="700" fill="#16a34a" font-family="sans-serif">VERIFIED</text>
  </svg>`;

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    background: #ffffff;
    color: #1e293b;
    line-height: 1.42;
  }
  .a4 {
    background: #ffffff;
    width: 100%;
    min-height: 1010px;
    padding: 12px 16px 10px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .a5 {
    background: #ffffff;
    width: 540px;
    max-width: 100%;
    margin: 18px auto;
    padding: 28px 32px;
    border-radius: 8px;
    border: 2px solid #f59e0b;
    outline: 1px solid #fde68a;
    outline-offset: -8px;
  }
  .mmt-top { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 12px; border-bottom: 2px solid #0f172a; gap: 16px; }
  .brand-logo-img { height: 34px; width: auto; display: block; object-fit: contain; }
  .brand-fallback { font-size: 18px; font-weight: 800; color: #0f172a; }
  .brand-sub { font-size: 10px; color: #64748b; margin-top: 4px; }
  .doc-meta { text-align: right; }
  .doc-type { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #0284c7; }
  .doc-id { font-size: 14.5px; font-weight: 800; color: #0f172a; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .doc-sub { font-size: 10.5px; color: #64748b; margin-top: 2px; }
  .status-strip {
    margin-top: 12px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-left: 4px solid #16a34a;
    border-radius: 4px;
    padding: 8px 13px;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    font-size: 11px;
  }
  .status-strip.blue { border-left-color: #0284c7; }
  .status-strip.amber { border-left-color: #f59e0b; }
  .badge { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 9.5px; font-weight: 700; letter-spacing: 0.03em; text-transform: uppercase; }
  .badge-green { background: #dcfce7; color: #166534; }
  .badge-blue { background: #e0f2fe; color: #075985; }
  .badge-amber { background: #fef3c7; color: #92400e; }
  .sec-title { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; margin: 13px 0 7px; padding-bottom: 3px; border-bottom: 1px solid #e2e8f0; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }
  .info-card { border: 1px solid #e2e8f0; border-radius: 4px; padding: 9px 12px; font-size: 11px; }
  .info-card .label { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; margin-bottom: 4px; }
  .info-card .val-lg { font-size: 13px; font-weight: 700; color: #0f172a; margin-bottom: 2px; }
  .kv-list { display: flex; flex-direction: column; gap: 3px; font-size: 10.5px; color: #334155; }
  .kv-row { display: flex; justify-content: space-between; gap: 10px; }
  .kv-row span:first-child { color: #64748b; flex-shrink: 0; }
  .kv-row span:last-child { font-weight: 600; color: #0f172a; text-align: right; word-break: break-word; }
  .itinerary-bar { margin-top: 9px; border: 1px solid #cbd5e1; border-radius: 4px; display: grid; grid-template-columns: repeat(4, 1fr); background: #ffffff; }
  .itin-cell { padding: 8px 10px; border-right: 1px solid #e2e8f0; }
  .itin-cell:last-child { border-right: none; }
  .itin-k { font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700; }
  .itin-v { font-size: 11.5px; font-weight: 700; color: #0f172a; margin-top: 2px; }
  .itin-s { font-size: 9.5px; color: #475569; margin-top: 1px; }
  .venue-strip { display: flex; gap: 12px; align-items: center; margin-bottom: 8px; }
  .venue-thumb { width: 110px; height: 66px; border-radius: 4px; object-fit: cover; border: 1px solid #cbd5e1; flex-shrink: 0; }
  table.mmt-table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 11px; font-variant-numeric: tabular-nums; }
  table.mmt-table th { background: #f8fafc; color: #475569; font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 7px 9px; border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; text-align: left; }
  table.mmt-table td { padding: 7px 9px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
  .r { text-align: right !important; }
  .muted { font-size: 9.5px; color: #64748b; margin-top: 2px; }
  .fare-wrap { display: flex; justify-content: flex-end; margin-top: 10px; page-break-inside: avoid; }
  .fare-box { width: 310px; border: 1px solid #e2e8f0; border-radius: 4px; overflow: hidden; font-size: 11px; font-variant-numeric: tabular-nums; }
  .fare-row { display: flex; justify-content: space-between; padding: 5px 11px; border-bottom: 1px solid #f1f5f9; color: #334155; }
  .fare-total { display: flex; justify-content: space-between; padding: 8px 11px; background: #f8fafc; border-top: 1.5px solid #0f172a; font-size: 13px; font-weight: 800; color: #0f172a; }
  .notes-box { margin-top: 11px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; padding: 9px 12px; font-size: 10px; color: #475569; page-break-inside: avoid; }
  .notes-box strong { color: #0f172a; display: block; margin-bottom: 3px; }
  .notes-box ul { padding-left: 16px; }
  .notes-box li { margin-bottom: 2px; }
  .mmt-footer { margin-top: 14px; padding-top: 10px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; font-size: 9.5px; color: #64748b; gap: 14px; page-break-inside: avoid; }
  .sig-wrap { display: flex; align-items: flex-end; gap: 12px; text-align: center; }
  .sig-box { text-align: center; }
  .sig-img { max-height: 36px; max-width: 128px; display: block; margin: 0 auto 2px; object-fit: contain; }
  .sig-label { border-top: 1px solid #94a3b8; padding-top: 3px; font-size: 9px; font-weight: 700; color: #334155; min-width: 125px; }
`;

function wrapPage(innerHtml) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><style>${BASE_CSS}</style></head><body><div class="a4">${innerHtml}</div></body></html>`;
}

function topHeader(logoB64, subtitle, docType, docId, docMeta) {
  return `
    <div class="mmt-top">
      <div>
        ${logoB64 ? `<img src="${logoB64}" alt="RentalMeet" class="brand-logo-img" />` : `<div class="brand-fallback">RentalMeet</div>`}
        <div class="brand-sub">${esc(subtitle)}</div>
      </div>
      <div class="doc-meta">
        <div class="doc-type">${esc(docType)}</div>
        <div class="doc-id">${esc(docId)}</div>
        <div class="doc-sub">${esc(docMeta)}</div>
      </div>
    </div>`;
}

async function resolveSigHtml(sigUrl, fallbackSvg = SIG_SVG) {
  if (!sigUrl) return fallbackSvg;
  const b64 = await toBase64(sigUrl);
  return b64 ? `<img src="${b64}" alt="Signatory" class="sig-img" />` : fallbackSvg;
}

// Sheet 01 & 02: Venue Booking Invoice & Platform Fee Invoice
async function generateMmtBookingInvoicePdf(booking = {}, type = 'venue', settings = null) {
  const logo = await getLogoDataUrl();
  const pb = booking.priceBreakdown || {};
  const isPaid = booking.paymentStatus === 'paid';
  const venue = booking.venue || {};
  const customerName = booking.customerDetails?.name || booking.customer?.name || 'Guest';
  const customerPhone = booking.customerDetails?.phone || booking.customer?.phone || 'N/A';
  const customerEmail = booking.customerDetails?.email || booking.customer?.email || 'N/A';

  if (type === 'platform') {
    const pfFee = Number(pb.platformFee ?? booking.platformFee ?? 0);
    const pfCgst = Number(pb.platformFeeCGST ?? booking.platformInvoice?.cgst ?? ((pb.platformFeeGST || 0) / 2));
    const pfSgst = Number(pb.platformFeeSGST ?? booking.platformInvoice?.sgst ?? ((pb.platformFeeGST || 0) / 2));
    const pfTotal = Number(pb.platformFeeTotal ?? booking.platformInvoice?.total ?? (pfFee + pfCgst + pfSgst));
    const sigHtml = await resolveSigHtml(settings?.platformInvoiceSignature, SIG_SVG);
    const taxableBase = Number(pb.basePrice ?? booking.totalAmount ?? 0);
    const pfInvNo = booking.platformInvoice?.invoiceNumber || `PLT-INV-${booking.bookingNumber || booking._id}`;
    const pfRateLabel = pb.platformFeeType === 'fixed' ? 'Fixed' : `${pb.platformFeeRate ?? pb.platformFeePercentage ?? booking.platformInvoice?.platformFeeRate ?? settings?.platformFeeValue ?? 5}%`;
    const pfCgstRate = pb.platformFeeCGSTRate ?? booking.platformInvoice?.cgstRate ?? 9;
    const pfSgstRate = pb.platformFeeSGSTRate ?? booking.platformInvoice?.sgstRate ?? 9;

    const html = wrapPage(`
      <div>
        ${topHeader(logo, 'Platform Convenience & Facilitation Tax Invoice', 'Tax Invoice (Platform Fee)', pfInvNo, `Booking Ref: ${booking.bookingNumber || booking._id} • ${fmtDateIST(booking.createdAt || new Date())}`)}
        <div class="status-strip blue">
          <div><span class="badge badge-blue">${isPaid ? 'Paid Online' : esc(booking.paymentStatus || 'Pending')}</span> <span style="margin-left:8px;">Online portal booking facilitation &amp; gateway processing charges</span></div>
          <div><strong>SAC: 999799</strong></div>
        </div>
        <div class="sec-title">Billing &amp; Platform Supplier Details</div>
        <div class="grid-2">
          <div class="info-card">
            <div class="label">Billed To (Customer)</div>
            <div class="kv-list">
              <div class="kv-row"><span>Customer</span><span>${esc(customerName)}</span></div>
              <div class="kv-row"><span>Phone / Email</span><span>${esc(customerPhone)} &bull; ${esc(customerEmail)}</span></div>
              <div class="kv-row"><span>Booking Ref</span><span>${esc(booking.bookingNumber || booking._id)}</span></div>
            </div>
          </div>
          <div class="info-card">
            <div class="label">Supplier (Platform)</div>
            <div class="kv-list">
              <div class="kv-row"><span>Legal Name</span><span>Yuwaka Edutech Pvt Ltd</span></div>
              <div class="kv-row"><span>Brand</span><span>RentalMeet</span></div>
              <div class="kv-row"><span>GSTIN</span><span>${esc(settings?.platformGSTIN || '23AABCY6855D1ZC')}</span></div>
              <div class="kv-row"><span>Office</span><span>Bhubaneswar, Odisha</span></div>
            </div>
          </div>
        </div>
        <div class="sec-title">Platform Service Charges</div>
        <table class="mmt-table">
          <thead><tr><th>Service Description</th><th>Rate / Type</th><th class="r">Taxable Base</th><th class="r">Fee Amount</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>RentalMeet Platform Convenience Fee</strong><div class="muted">Facilitation for ${esc(venue.businessName || 'Venue')} on ${esc(fmtDateIST(booking.bookingDate || booking.eventDate))}</div></td>
              <td>${esc(pfRateLabel)}</td>
              <td class="r">${esc(fmtCurrency(taxableBase))}</td>
              <td class="r"><strong>${esc(fmtCurrency(pfFee))}</strong></td>
            </tr>
          </tbody>
        </table>
        <div class="fare-wrap">
          <div class="fare-box">
            <div class="fare-row"><span>Platform Convenience Fee</span><span>${esc(fmtCurrency(pfFee))}</span></div>
            <div class="fare-row"><span>CGST @ ${esc(pfCgstRate)}%</span><span>${esc(fmtCurrency(pfCgst))}</span></div>
            <div class="fare-row"><span>SGST @ ${esc(pfSgstRate)}%</span><span>${esc(fmtCurrency(pfSgst))}</span></div>
            <div class="fare-total"><span>Total Platform Fee Paid</span><span style="color:#0284c7;">${esc(fmtCurrency(pfTotal))}</span></div>
          </div>
        </div>
        <div class="notes-box">
          <strong>Tax Note</strong>
          <ul>
            <li>This invoice covers only the RentalMeet online platform facilitation fee. Venue rental and catering are billed separately in the Venue Invoice.</li>
          </ul>
        </div>
      </div>
      <div class="mmt-footer">
        <div>Yuwaka Edutech Pvt Ltd (RentalMeet) &bull; support@rentalmeet.com</div>
        <div class="sig-wrap">
          ${STAMP_SVG(isPaid ? 'PAID' : 'DUE')}
          <div class="sig-box">${sigHtml}<div class="sig-label">For RentalMeet (Authorized)</div></div>
        </div>
      </div>
    `);
    return renderHtmlToPdfBuffer(html);
  }

  // Sheet 01: Venue Booking Invoice
  const venuePhotoUrl = venue.images?.[0]?.url || venue.images?.[0] || '';
  const venuePhoto = venuePhotoUrl ? await toBase64(venuePhotoUrl) : '';
  const eventDt = booking.bookingDate || booking.eventDate;
  const slotLabel = { hourly: 'Hourly Slot', half_day: 'Half Day', full_day: 'Full Day' }[booking.bookingType] || booking.bookingType || booking.durationType || 'Event Slot';
  const baseRent = Number(pb.basePrice ?? pb.baseAmount ?? booking.baseAmount ?? booking.totalAmount ?? 0);
  const amenitiesCost = Number(pb.amenitiesTotal ?? pb.amenitiesCost ?? 0);
  const cateringCost = Number(pb.cateringTotal ?? pb.cateringCost ?? 0);
  const discount = Number(pb.discountAmount ?? pb.discount ?? pb.couponDiscount ?? booking.discountAmount ?? 0);
  const gross = baseRent + amenitiesCost + cateringCost;
  const taxable = Math.max(0, gross - discount);
  const cgst = Number(pb.venueCGST ?? booking.venueInvoice?.cgst ?? ((pb.gst || 0) / 2));
  const sgst = Number(pb.venueSGST ?? booking.venueInvoice?.sgst ?? ((pb.gst || 0) / 2));
  const cgstRate = pb.venueCGSTRate ?? booking.venueInvoice?.cgstRate ?? (pb.gstRate ? pb.gstRate / 2 : (taxable > 0 && cgst > 0 ? Number(((cgst / taxable) * 100).toFixed(2)) : 0));
  const sgstRate = pb.venueSGSTRate ?? booking.venueInvoice?.sgstRate ?? (pb.gstRate ? pb.gstRate / 2 : (taxable > 0 && sgst > 0 ? Number(((sgst / taxable) * 100).toFixed(2)) : 0));
  const gstPct = pb.gstRate ?? venue.taxSettings?.gstRate ?? (cgstRate + sgstRate);
  const venueTotal = Number(booking.venueInvoice?.total || (taxable > 0 ? taxable + cgst + sgst : (booking.totalAmount ?? booking.amount ?? 0)));
  const rawVenInv = booking.venueInvoice?.invoiceNumber;
  const venInvNo = rawVenInv
    ? (/^VEN-(?!INV-)/i.test(rawVenInv) ? rawVenInv.replace(/^VEN-/i, 'VEN-INV-') : rawVenInv)
    : `VEN-INV-${booking.bookingNumber || booking._id}`;
  const parkingCars = venue.location?.parkingDetails?.carsCapacity ?? venue.parkingCapacity ?? 0;
  const sigHtml = await resolveSigHtml(settings?.gstInvoiceSignature, OWNER_SIG_SVG);

  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Venue Booking Voucher & Tax Invoice', 'TAX INVOICE (VENUE RENTAL)', venInvNo, `Booking ID: ${booking.bookingNumber || booking._id} • Issued: ${fmtDateIST(booking.createdAt || new Date())}`)}
      <div class="status-strip ${isPaid ? '' : 'amber'}">
        <div><span class="badge ${isPaid ? 'badge-green' : 'badge-amber'}">Booking ${esc(booking.status || 'Confirmed')} &bull; ${esc(booking.paymentStatus || 'Pending')}</span> <span style="margin-left:8px;">Payment Mode: <strong>${esc(booking.paymentMethod || 'Razorpay Online')}</strong> &bull; Ref: ${esc(booking.razorpayPaymentId || booking.paymentId || booking.bookingNumber || 'Online')}</span></div>
        <div>Helpline: <strong>+91 98260 11000</strong></div>
      </div>
      <div class="sec-title">Venue &amp; Event Itinerary</div>
      <div class="info-card">
        <div class="venue-strip">
          ${venuePhoto ? `<img src="${venuePhoto}" alt="Venue Photo" class="venue-thumb" />` : ''}
          <div>
            <div class="val-lg">${esc(venue.businessName || 'RentalMeet Venue')}${booking.spaceName ? ` — ${esc(booking.spaceName)}` : ''}</div>
            <div style="font-size:10.5px;color:#475569;">${esc(venue.location?.address || venue.location?.city || 'India')}</div>
            <div style="font-size:10.5px;color:#334155;margin-top:2px;"><strong>Venue Manager:</strong> ${esc(venue.ownerInfo?.fullName || venue.owner?.name || 'Venue Desk')} (${esc(venue.ownerInfo?.mobile || venue.owner?.phone || 'N/A')}) &bull; <strong>Parking:</strong> ${esc(parkingCars)} Cars</div>
          </div>
        </div>
        <div class="itinerary-bar">
          <div class="itin-cell"><div class="itin-k">Check-In Date</div><div class="itin-v">${esc(fmtDateIST(eventDt))}</div><div class="itin-s">${esc(fmtDayIST(eventDt))}</div></div>
          <div class="itin-cell"><div class="itin-k">Booked Slot</div><div class="itin-v">${esc(booking.startTime || '09:00 AM')} &ndash; ${esc(booking.endTime || '06:00 PM')}</div><div class="itin-s">${esc(slotLabel)}</div></div>
          <div class="itin-cell"><div class="itin-k">Occasion &amp; Pax</div><div class="itin-v">${esc(booking.guestCount || booking.guests || 0)} Guests</div><div class="itin-s">${esc(booking.occasion || booking.eventType || 'Event Booking')}</div></div>
          <div class="itin-cell"><div class="itin-k">Tax / SAC Code</div><div class="itin-v">SAC: ${esc(venue.customGST?.hsnCode || venue.taxSettings?.sacCode || '997212')}</div><div class="itin-s">GST ${esc(gstPct)}%</div></div>
        </div>
      </div>
      <div class="sec-title">Billed To &amp; Supplier Details</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Customer / Guest Details</div>
          <div class="kv-list">
            <div class="kv-row"><span>Guest Name</span><span>${esc(customerName)}</span></div>
            <div class="kv-row"><span>Phone / Email</span><span>${esc(customerPhone)} &bull; ${esc(customerEmail)}</span></div>
            <div class="kv-row"><span>Payment Status</span><span>${esc(String(booking.paymentStatus || 'pending').toUpperCase())}</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">Supplier (Venue Partner)</div>
          <div class="kv-list">
            <div class="kv-row"><span>Partner Name</span><span>${esc(venue.businessName || 'Venue Partner')}</span></div>
            <div class="kv-row"><span>City / State</span><span>${esc(venue.location?.city || '')}, ${esc(venue.location?.state || 'India')}</span></div>
            <div class="kv-row"><span>Supplier GSTIN</span><span>${esc(venue.taxSettings?.gstin || venue.taxSettings?.gstNumber || venue.ownerInfo?.gstNumber || 'Unregistered')}</span></div>
          </div>
        </div>
      </div>
      <div class="sec-title">Fare &amp; Tax Breakup</div>
      <table class="mmt-table">
        <thead><tr><th>Description</th><th>Qty / Type</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead>
        <tbody>
          <tr><td><strong>Venue Space Rental${booking.spaceName ? ` — ${esc(booking.spaceName)}` : ''}</strong><div class="muted">${esc(fmtDateIST(eventDt))} &bull; ${esc(booking.startTime || '')} to ${esc(booking.endTime || '')}</div></td><td>${esc(slotLabel)}</td><td class="r">${esc(fmtCurrency(baseRent))}</td><td class="r"><strong>${esc(fmtCurrency(baseRent))}</strong></td></tr>
          ${amenitiesCost > 0 ? `<tr><td><strong>Selected Paid Amenities</strong></td><td>Amenities</td><td class="r">${esc(fmtCurrency(amenitiesCost))}</td><td class="r"><strong>${esc(fmtCurrency(amenitiesCost))}</strong></td></tr>` : ''}
          ${cateringCost > 0 ? `<tr><td><strong>Food &amp; Catering Package</strong></td><td>${esc(booking.guestCount || 0)} Pax</td><td class="r">${esc(fmtCurrency(cateringCost))}</td><td class="r"><strong>${esc(fmtCurrency(cateringCost))}</strong></td></tr>` : ''}
        </tbody>
      </table>
      <div class="fare-wrap">
        <div class="fare-box">
          <div class="fare-row"><span>Gross Subtotal</span><span>${esc(fmtCurrency(gross))}</span></div>
          ${discount > 0 ? `<div class="fare-row"><span>Coupon Discount${pb.couponCode ? ` (${esc(pb.couponCode)})` : ''}</span><span style="color:#15803d;">- ${esc(fmtCurrency(discount))}</span></div>` : ''}
          <div class="fare-row"><span>Taxable Amount</span><span>${esc(fmtCurrency(taxable))}</span></div>
          <div class="fare-row"><span>CGST @ ${esc(cgstRate)}%</span><span>${esc(fmtCurrency(cgst))}</span></div>
          <div class="fare-row"><span>SGST @ ${esc(sgstRate)}%</span><span>${esc(fmtCurrency(sgst))}</span></div>
          <div class="fare-total"><span>Total Venue Invoice</span><span style="color:#b45309;">${esc(fmtCurrency(venueTotal))}</span></div>
        </div>
      </div>
      <div class="notes-box">
        <strong>Important Booking Guidelines</strong>
        <ul>
          <li>Carry this confirmation voucher along with a valid government photo ID during venue check-in.</li>
          <li>RentalMeet Platform Convenience Fee is billed separately under Platform Invoice where applicable.</li>
        </ul>
      </div>
    </div>
    <div class="mmt-footer">
      <div>RentalMeet &bull; support@rentalmeet.com &bull; Generated ${esc(fmtDateIST(new Date()))}</div>
      <div class="sig-wrap">
        ${STAMP_SVG(isPaid ? 'PAID' : String(booking.paymentStatus || 'DUE').toUpperCase())}
        <div class="sig-box">${sigHtml}<div class="sig-label">Venue Authorized Signatory</div></div>
      </div>
    </div>
  `);
  return renderHtmlToPdfBuffer(html);
}

// Sheet 03: Vendor Service Booking & Tax Invoice
async function generateMmtServiceBookingPdf(booking = {}, docType = false, settings = null) {
  const logo = await getLogoDataUrl();
  const isPaid = booking.paymentStatus === 'paid';
  const mode = docType === true ? 'service' : (docType === false ? 'booking' : String(docType || 'booking'));
  const sigHtml = await resolveSigHtml(mode === 'platform' ? settings?.platformInvoiceSignature : settings?.gstInvoiceSignature, SIG_SVG);
  const serviceName = booking.serviceSnapshot?.serviceName || booking.service?.serviceName || booking.serviceName || 'Event Service';
  const p = booking.pricing || booking.priceBreakdown || {};
  const subTotal = Number(p.subtotal ?? p.basePrice ?? p.baseAmount ?? booking.totalAmount ?? 0);
  const svcCgst = Number(p.serviceCGST ?? p.serviceCgst ?? 0);
  const svcSgst = Number(p.serviceSGST ?? p.serviceSgst ?? 0);
  const gst = Number(p.gst ?? p.gstAmount ?? (svcCgst + svcSgst));
  const pf = Number(p.platformFee ?? 0);
  const pfGst = Number(p.platformFeeGST ?? p.platformFeeGst ?? 0);
  const pfTotal = Number(p.platformFeeTotal ?? (pf + pfGst));
  const total = Number(p.total ?? booking.totalAmount ?? booking.amount ?? (subTotal + gst + pfTotal));
  const payId = booking.paymentDetails?.razorpay_payment_id || booking.razorpayPaymentId || booking.paymentId || 'Online';
  const custName = booking.customerInfo?.name || booking.customerDetails?.name || booking.customer?.name || 'Guest';
  const custPhone = booking.customerInfo?.phone || booking.customerDetails?.phone || booking.customer?.phone || 'N/A';
  const custEmail = booking.customerInfo?.email || booking.customerDetails?.email || booking.customer?.email || 'N/A';

  if (mode === 'platform') {
    const pfCgst = Number((pfGst / 2).toFixed(2));
    const html = wrapPage(`
      <div>
        ${topHeader(logo, 'Service Platform Facilitation Tax Invoice', 'PLATFORM INVOICE', `SVC-PLT-${booking.bookingNumber || booking._id}`, `Order Ref: ${booking.bookingNumber || booking._id} • ${fmtDateIST(booking.createdAt || new Date())}`)}
        <div class="status-strip blue">
          <div><span class="badge badge-blue">${isPaid ? 'Paid Online' : esc(booking.paymentStatus || 'Pending')}</span> <span style="margin-left:8px;">Payment ID: <strong>${esc(payId)}</strong></span></div>
          <div><strong>SAC: 999799</strong></div>
        </div>
        <div class="sec-title">Client &amp; Platform Details</div>
        <div class="grid-2">
          <div class="info-card">
            <div class="label">Billed To (Customer)</div>
            <div class="kv-list">
              <div class="kv-row"><span>Customer</span><span>${esc(custName)}</span></div>
              <div class="kv-row"><span>Phone / Email</span><span>${esc(custPhone)} &bull; ${esc(custEmail)}</span></div>
              <div class="kv-row"><span>Order Ref</span><span>${esc(booking.bookingNumber || booking._id)}</span></div>
            </div>
          </div>
          <div class="info-card">
            <div class="label">Supplier (Platform)</div>
            <div class="kv-list">
              <div class="kv-row"><span>Company</span><span>Yuwaka Edutech Pvt Ltd (RentalMeet)</span></div>
              <div class="kv-row"><span>GSTIN</span><span>${esc(settings?.platformGSTIN || '23AABCY6855D1ZC')}</span></div>
              <div class="kv-row"><span>Service</span><span>${esc(serviceName)}</span></div>
            </div>
          </div>
        </div>
        <div class="sec-title">Platform Convenience Fee Breakup</div>
        <table class="mmt-table">
          <thead><tr><th>Service Description</th><th>Rate</th><th class="r">Service Value</th><th class="r">Platform Fee</th></tr></thead>
          <tbody>
            <tr><td><strong>RentalMeet Service Facilitation Fee</strong><div class="muted">${esc(serviceName)} on ${esc(fmtDateIST(booking.eventDate || booking.bookingDate))}</div></td><td>${esc(p.platformFeePct ?? 5)}%</td><td class="r">${esc(fmtCurrency(subTotal))}</td><td class="r"><strong>${esc(fmtCurrency(pf))}</strong></td></tr>
          </tbody>
        </table>
        <div class="fare-wrap">
          <div class="fare-box">
            <div class="fare-row"><span>Platform Convenience Fee</span><span>${esc(fmtCurrency(pf))}</span></div>
            <div class="fare-row"><span>CGST @ ${esc(p.platformCgstPct ?? 9)}%</span><span>${esc(fmtCurrency(pfCgst))}</span></div>
            <div class="fare-row"><span>SGST @ ${esc(p.platformSgstPct ?? 9)}%</span><span>${esc(fmtCurrency(pfCgst))}</span></div>
            <div class="fare-total"><span>Total Platform Fee</span><span style="color:#0284c7;">${esc(fmtCurrency(pfTotal))}</span></div>
          </div>
        </div>
      </div>
      <div class="mmt-footer">
        <div>Yuwaka Edutech Pvt Ltd (RentalMeet) &bull; support@rentalmeet.com</div>
        <div class="sig-wrap">
          ${STAMP_SVG(isPaid ? 'PAID' : 'BOOKED')}
          <div class="sig-box">${sigHtml}<div class="sig-label">For RentalMeet (Authorized)</div></div>
        </div>
      </div>
    `);
    return renderHtmlToPdfBuffer(html);
  }

  const isInvoice = mode === 'service' || mode === 'invoice';
  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Event Services Booking Voucher & Tax Invoice', isInvoice ? 'TAX INVOICE (SERVICE VENDOR)' : 'SERVICE BOOKING VOUCHER', `SVC-${booking.bookingNumber || booking._id}`, `Order Ref: ${booking.bookingNumber || booking._id} • ${fmtDateIST(booking.createdAt || new Date())}`)}
      <div class="status-strip blue">
        <div><span class="badge badge-green">${esc(booking.status || 'Confirmed')} &bull; ${esc(booking.paymentStatus || 'Paid')}</span> <span style="margin-left:8px;">Payment ID: <strong>${esc(payId)}</strong></span></div>
        <div>Category: <strong>${esc(booking.serviceSnapshot?.category || booking.service?.category || 'Event Services')}</strong></div>
      </div>
      <div class="itinerary-bar">
        <div class="itin-cell"><div class="itin-k">Service Date</div><div class="itin-v">${esc(fmtDateIST(booking.eventDate || booking.bookingDate))}</div><div class="itin-s">${esc(booking.eventTime || booking.startTime || 'Scheduled')}</div></div>
        <div class="itin-cell"><div class="itin-k">Event City</div><div class="itin-v">${esc(booking.eventCity || booking.city || booking.serviceSnapshot?.city || 'India')}</div><div class="itin-s">${esc(booking.eventLocation || 'On-site')}</div></div>
        <div class="itin-cell"><div class="itin-k">Vendor GST Status</div><div class="itin-v">${gst > 0 ? 'Registered' : 'Unregistered'}</div><div class="itin-s">${gst > 0 ? 'GST Applied' : '0% Vendor Tax'}</div></div>
        <div class="itin-cell"><div class="itin-k">SAC Code</div><div class="itin-v">SAC: 998386</div><div class="itin-s">Event Services</div></div>
      </div>
      <div class="sec-title">Client &amp; Service Partner Details</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Booked By (Customer)</div>
          <div class="kv-list">
            <div class="kv-row"><span>Customer</span><span>${esc(custName)}</span></div>
            <div class="kv-row"><span>Phone</span><span>${esc(custPhone)}</span></div>
            <div class="kv-row"><span>Email</span><span>${esc(custEmail)}</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">Service Partner (Vendor)</div>
          <div class="kv-list">
            <div class="kv-row"><span>Service Title</span><span>${esc(serviceName)}</span></div>
            <div class="kv-row"><span>Category</span><span>${esc(booking.serviceSnapshot?.category || booking.service?.category || 'Event Services')}</span></div>
            <div class="kv-row"><span>Booking Ref</span><span>${esc(booking.bookingNumber || booking._id)}</span></div>
          </div>
        </div>
      </div>
      <div class="sec-title">Service Package Breakup</div>
      <table class="mmt-table">
        <thead><tr><th>Service / Package</th><th>Unit</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead>
        <tbody>
          <tr><td><strong>${esc(serviceName)}</strong><div class="muted">${esc(booking.packageName || booking.serviceSnapshot?.category || booking.service?.category || 'Selected Event Service')}</div></td><td>1 Event</td><td class="r">${esc(fmtCurrency(subTotal))}</td><td class="r"><strong>${esc(fmtCurrency(subTotal))}</strong></td></tr>
        </tbody>
      </table>
      <div class="fare-wrap">
        <div class="fare-box">
          <div class="fare-row"><span>Vendor Package Subtotal</span><span>${esc(fmtCurrency(subTotal))}</span></div>
          <div class="fare-row"><span>Vendor GST</span><span>${esc(fmtCurrency(gst))}</span></div>
          ${!isInvoice && pfTotal > 0 ? `<div class="fare-row"><span>Platform Convenience Fee</span><span>${esc(fmtCurrency(pfTotal))}</span></div>` : ''}
          <div class="fare-total"><span>${isInvoice ? 'Total Service Invoice' : 'Total Amount Paid'}</span><span style="color:#0284c7;">${esc(fmtCurrency(isInvoice ? (subTotal + gst) : total))}</span></div>
        </div>
      </div>
    </div>
    <div class="mmt-footer">
      <div>RentalMeet Event Services &bull; Supports both GST &amp; Non-GST Vendors</div>
      <div class="sig-wrap">
        ${STAMP_SVG(isPaid ? 'PAID' : 'BOOKED')}
        <div class="sig-box">${sigHtml}<div class="sig-label">For RentalMeet (Authorized)</div></div>
      </div>
    </div>
  `);
  return renderHtmlToPdfBuffer(html);
}

// Sheet 04: Subscription Invoice (MMT A4 Style)
async function generateMmtSubscriptionInvoicePdf({ subscription = {}, owner = {} }, settings = null) {
  const logo = await getLogoDataUrl();
  const sigHtml = await resolveSigHtml(settings?.platformInvoiceSignature, SIG_SVG);
  const sub = subscription;
  const total = Number(sub.amount || sub.price || 0);
  const base = Number(sub.baseAmount ?? (total / 1.18).toFixed(2));
  const gstDiff = Number((sub.gstAmount ?? (total - base)).toFixed(2));
  const cgst = Number((gstDiff / 2).toFixed(2));
  const sgst = cgst;
  const rawPlan = String(sub.plan || sub.planName || 'Pro').trim();
  const planName = /partner/i.test(rawPlan) ? rawPlan.toUpperCase() : `${rawPlan.toUpperCase()} PARTNER PLAN`;
  const rawSubInv = sub.invoiceNumber || sub.subscriptionId || sub._id;
  const subInvNo = /^SUB-INV-/i.test(String(rawSubInv))
    ? rawSubInv
    : (/^SUB-/i.test(String(rawSubInv)) ? String(rawSubInv).replace(/^SUB-/i, 'SUB-INV-') : `SUB-INV-${rawSubInv}`);
  const validEnd = sub.expiryDate || sub.endDate || sub.validUntil;

  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Partner Membership & Subscription Tax Invoice', 'Subscription Invoice', subInvNo, `Issued: ${fmtDateIST(sub.createdAt || new Date())} • SAC: 998314`)}
      <div class="status-strip amber">
        <div><span class="badge badge-green">Plan ${esc(sub.status || 'Active')} &bull; ${esc(sub.paymentStatus || 'Paid')}</span> <span style="margin-left:8px;">Cycle: <strong>${esc(sub.billingCycle || 'Annual')}</strong></span></div>
        <div>Payment ID: <strong>${esc(sub.razorpayPaymentId || sub.paymentId || sub._id)}</strong></div>
      </div>
      <div class="sec-title">Subscriber &amp; Order Details</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Billed To (Venue Owner)</div>
          <div class="kv-list">
            <div class="kv-row"><span>Owner Name</span><span>${esc(owner?.name || 'Partner')}</span></div>
            <div class="kv-row"><span>Phone / Email</span><span>${esc(owner?.phone || 'N/A')} &bull; ${esc(owner?.email || 'N/A')}</span></div>
            <div class="kv-row"><span>Plan</span><span>${esc(planName)}</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">Issued By &amp; Reference</div>
          <div class="kv-list">
            <div class="kv-row"><span>Company</span><span>Yuwaka Edutech Pvt Ltd (RentalMeet)</span></div>
            <div class="kv-row"><span>Company GSTIN</span><span>${esc(settings?.platformGSTIN || '23AABCY6855D1ZC')}</span></div>
            <div class="kv-row"><span>Order Ref</span><span>${esc(sub.razorpayOrderId || sub._id)}</span></div>
            <div class="kv-row"><span>Payment Mode</span><span>${esc(sub.paymentMethod || 'Razorpay Online')}</span></div>
          </div>
        </div>
      </div>
      <div class="sec-title">Subscription Plan Summary</div>
      <table class="mmt-table">
        <thead><tr><th>Plan Name &amp; Benefits</th><th>Validity Period</th><th class="r">Base Price</th><th class="r">Amount</th></tr></thead>
        <tbody>
          <tr>
            <td><strong>${esc(planName)} &mdash; ${esc(sub.billingCycle || 'Annual')}</strong><div class="muted">Trusted Partner Badge &bull; Priority Search Visibility &bull; Partner Certificate</div></td>
            <td>${esc(fmtDateIST(sub.startDate || sub.createdAt))} to ${esc(fmtDateIST(validEnd))}</td>
            <td class="r">${esc(fmtCurrency(base))}</td>
            <td class="r"><strong>${esc(fmtCurrency(base))}</strong></td>
          </tr>
        </tbody>
      </table>
      <div class="fare-wrap">
        <div class="fare-box">
          <div class="fare-row"><span>Taxable Plan Value</span><span>${esc(fmtCurrency(base))}</span></div>
          <div class="fare-row"><span>CGST @ 9%</span><span>${esc(fmtCurrency(cgst))}</span></div>
          <div class="fare-row"><span>SGST @ 9%</span><span>${esc(fmtCurrency(sgst))}</span></div>
          <div class="fare-total"><span>Total Paid</span><span style="color:#b45309;">${esc(fmtCurrency(total))}</span></div>
        </div>
      </div>
    </div>
    <div class="mmt-footer">
      <div>Yuwaka Edutech Pvt Ltd (RentalMeet) &bull; support@rentalmeet.com</div>
      <div class="sig-wrap">
        ${STAMP_SVG('PAID')}
        <div class="sig-box">${sigHtml}<div class="sig-label">For RentalMeet (Authorized)</div></div>
      </div>
    </div>
  `);
  return renderHtmlToPdfBuffer(html);
}

// Sheet 05 & 06: Offline Booking Slip & Payment Receipt
async function generateMmtOfflineBookingPdf(booking = {}, docType = 'slip', opts = {}) {
  const logo = await getLogoDataUrl();
  const total = Number(booking.totalAmount || 0);
  const paid = Number(booking.totalPaid ?? booking.paidAmount ?? booking.advanceAmount ?? booking.advancePaid ?? 0);
  const due = Number(booking.balanceDue ?? Math.max(0, total - paid));
  const venueName = booking.venueName || booking.venue?.businessName || 'Venue Partner';
  const bkId = booking.bookingId || booking.bookingNumber || booking._id;
  const paymentsList = Array.isArray(booking.payments) ? booking.payments : [];
  const matchedPay = (opts.receiptNumber || opts.paymentId)
    ? paymentsList.find((p) => (opts.receiptNumber && p.receiptNumber === opts.receiptNumber) || (opts.paymentId && String(p._id) === String(opts.paymentId)))
    : null;
  const lastPay = matchedPay || (paymentsList.length ? paymentsList[paymentsList.length - 1] : null);
  const payMode = lastPay?.paymentMode || booking.paymentMode || 'Cash / UPI';

  if (docType === 'receipt') {
    const html = wrapPage(`
      <div>
        ${topHeader(logo, 'Walk-in Booking Payment Receipt', 'Payment Receipt', lastPay?.receiptNumber || `REC-${bkId}`, `Booking Slip: ${bkId} • ${fmtDateIST(lastPay?.paymentDate || new Date())}`)}
        <div class="status-strip">
          <div><span class="badge badge-green">Received With Thanks</span> <span style="margin-left:8px;">From <strong>${esc(booking.customerName || 'Guest')} (${esc(booking.customerPhone || 'N/A')})</strong></span></div>
          <div>Mode: <strong>${esc(payMode)}</strong></div>
        </div>
        <div class="sec-title">Installment Ledger Summary</div>
        <table class="mmt-table">
          <thead><tr><th>Ledger Description</th><th class="r">Amount</th></tr></thead>
          <tbody>
            <tr><td>Total Agreed Booking Package (${esc(venueName)})</td><td class="r">${esc(fmtCurrency(total))}</td></tr>
            <tr><td><strong>Amount Received (Receipt #${esc(lastPay?.receiptNumber || `REC-${bkId}`)})</strong><div class="muted">Collected by Venue Desk &bull; ${esc(payMode)}</div></td><td class="r" style="color:#15803d;font-size:12.5px;"><strong>${esc(fmtCurrency(lastPay?.amount ?? paid))}</strong></td></tr>
            <tr><td><strong>Remaining Balance Due</strong></td><td class="r" style="color:#b91c1c;font-size:12.5px;"><strong>${esc(fmtCurrency(due))}</strong></td></tr>
          </tbody>
        </table>
      </div>
      <div class="mmt-footer">
        <div>${esc(venueName)} &bull; Recorded via RentalMeet</div>
        <div class="sig-wrap">
          ${STAMP_SVG(due === 0 ? 'PAID' : 'PARTIAL')}
          <div class="sig-box">${OWNER_SIG_SVG}<div class="sig-label">Authorized Collector Sign</div></div>
        </div>
      </div>
    `);
    return renderHtmlToPdfBuffer(html);
  }

  // Sheet 05: Offline Booking Slip
  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Walk-in & Direct Venue Booking Confirmation Slip', 'Offline Booking Slip', bkId, `Booked On: ${fmtDateIST(booking.createdAt || new Date())}`)}
      <div class="status-strip amber">
        <div><span class="badge badge-amber">${esc(booking.bookingStatus || 'Confirmed')} &bull; ${due > 0 ? 'Balance Pending' : 'Paid'}</span> <span style="margin-left:8px;">Venue: <strong>${esc(venueName)}</strong></span></div>
        <div><strong>Due: ${esc(fmtCurrency(due))}</strong></div>
      </div>
      <div class="itinerary-bar">
        <div class="itin-cell"><div class="itin-k">Guest Name</div><div class="itin-v">${esc(booking.customerName || 'N/A')}</div><div class="itin-s">${esc(booking.customerPhone || 'N/A')}</div></div>
        <div class="itin-cell"><div class="itin-k">Event Date</div><div class="itin-v">${esc(fmtDateIST(booking.eventDate || booking.bookingDate))}</div><div class="itin-s">${esc(booking.startTime || '')} &ndash; ${esc(booking.endTime || '')}</div></div>
        <div class="itin-cell"><div class="itin-k">Occasion &amp; Hall</div><div class="itin-v">${esc(booking.eventType || 'Walk-in Event')}</div><div class="itin-s">${esc(booking.hallName || venueName)}</div></div>
        <div class="itin-cell"><div class="itin-k">Guest Count</div><div class="itin-v">${esc(booking.guestCount || booking.guests || 0)} Guests</div><div class="itin-s">${esc(booking.paymentStatus || 'Recorded')}</div></div>
      </div>
      <div class="sec-title">Package &amp; Payment Ledger</div>
      <table class="mmt-table">
        <thead><tr><th>Particulars</th><th>Mode / Remarks</th><th class="r">Amount</th></tr></thead>
        <tbody>
          <tr><td><strong>Agreed Total Package Value</strong><div class="muted">${esc(booking.notes || 'Direct Desk Booking Package')}</div></td><td>Direct Desk Deal</td><td class="r"><strong>${esc(fmtCurrency(total))}</strong></td></tr>
          <tr><td><strong>Advance / Paid Amount</strong></td><td>${esc(payMode)}</td><td class="r" style="color:#15803d;"><strong>- ${esc(fmtCurrency(paid))}</strong></td></tr>
          <tr><td><strong>Pending Balance Payable</strong></td><td>Due before event</td><td class="r" style="color:#b91c1c;"><strong>${esc(fmtCurrency(due))}</strong></td></tr>
        </tbody>
      </table>
      <div class="notes-box">
        <strong>Walk-in Terms &amp; Conditions</strong>
        <ul>
          <li>Full balance payment of ${esc(fmtCurrency(due))} must be settled before guest entry / event setup begins.</li>
          <li>Recorded via RentalMeet Partner Desk for ${esc(venueName)}.</li>
        </ul>
      </div>
    </div>
    <div class="mmt-footer">
      <div class="sig-box"><div style="height:36px;"></div><div class="sig-label">Customer Signature</div></div>
      <div class="sig-box">${OWNER_SIG_SVG}<div class="sig-label">Venue Manager Sign &amp; Stamp</div></div>
    </div>
  `);
  return renderHtmlToPdfBuffer(html);
}

// Sheet 07: Quotation Estimate (Venue & Service)
async function generateMmtQuotationPdf(q = {}, isService = false) {
  const logo = await getLogoDataUrl();
  const total = Number(q.totalAmount || 0);
  const gstAmt = Number(q.gstAmount ?? q.gst ?? 0);
  const baseTotal = Number(q.baseAmount ?? q.basePrice ?? Math.max(0, total - gstAmt));
  const items = Array.isArray(q.items) && q.items.length
    ? q.items
    : [{ label: q.venueName || q.serviceName || 'Proposed Package', detail: q.slotLabel || q.duration || '', base: baseTotal, gst: gstAmt, amount: total }];

  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Provisional Cost Estimate & Price Quotation', isService ? 'Service Price Quotation' : 'Price Quotation', q.quotationNumber || 'QT-RM-2026', `Created: ${fmtDateIST(new Date())} • Valid 7 Days`)}
      <div class="status-strip amber">
        <div><span class="badge badge-amber">Estimate Only &bull; Non-Binding</span> <span style="margin-left:8px;">Slot is held only after online booking &amp; payment.</span></div>
        <div>Validity: <strong>7 Days</strong></div>
      </div>
      <div class="sec-title">Prepared For &amp; Proposed Space</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Client Details</div>
          <div class="kv-list">
            <div class="kv-row"><span>Client Name</span><span>${esc(q.customerName || 'Valued Customer')}</span></div>
            <div class="kv-row"><span>Phone / Email</span><span>${esc(q.customerPhone || 'N/A')} &bull; ${esc(q.customerEmail || 'N/A')}</span></div>
            <div class="kv-row"><span>Guests</span><span>${esc(q.guestCount || q.guests || 'N/A')} Guests</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">${isService ? 'Quoted Service & Vendor' : 'Quoted Venue'}</div>
          <div class="kv-list">
            ${isService ? `
              <div class="kv-row"><span>Service</span><span>${esc(q.serviceTitle || q.serviceName || q.venueName || 'Vendor Service')}</span></div>
              <div class="kv-row"><span>Vendor / Company</span><span>${esc(q.vendorCompany || q.companyName || q.vendorName || q.serviceName || 'RentalMeet Vendor')}</span></div>
              ${q.serviceCategory ? `<div class="kv-row"><span>Category</span><span>${esc(q.serviceCategory)}</span></div>` : ''}
            ` : `
              <div class="kv-row"><span>Name</span><span>${esc(q.venueName || q.serviceName || q.venue?.businessName || 'RentalMeet Partner')}</span></div>
            `}
            <div class="kv-row"><span>Proposed Date</span><span>${esc(fmtDateIST(q.eventDate || q.bookingDate))}</span></div>
            <div class="kv-row"><span>${isService ? 'Location' : 'Slot / City'}</span><span>${esc(q.slotLabel || q.city || 'India')}</span></div>
          </div>
        </div>
      </div>
      <div class="sec-title">Estimated Fare Breakup</div>
      <table class="mmt-table">
        <thead><tr><th>Estimate Component</th><th class="r">Base Cost</th><th class="r">GST</th><th class="r">Estimated Total</th></tr></thead>
        <tbody>
          ${items.map((it) => `<tr><td><strong>${esc(it.label || it.name)}</strong>${it.detail ? `<div class="muted">${esc(it.detail)}</div>` : ''}</td><td class="r">${esc(fmtCurrency(it.base ?? it.amount ?? 0))}</td><td class="r">${esc(fmtCurrency(it.gst || 0))}</td><td class="r"><strong>${esc(fmtCurrency(it.amount || 0))}</strong></td></tr>`).join('')}
        </tbody>
      </table>
      <div class="fare-wrap">
        <div class="fare-box">
          <div class="fare-row"><span>Estimated Base + Fees</span><span>${esc(fmtCurrency(baseTotal))}</span></div>
          <div class="fare-row"><span>Estimated Total GST</span><span>${esc(fmtCurrency(gstAmt))}</span></div>
          <div class="fare-total"><span>Estimated Grand Total</span><span style="color:#b45309;">${esc(fmtCurrency(total))}</span></div>
        </div>
      </div>
    </div>
    <div class="mmt-footer">
      <div>RentalMeet Quotations Desk &bull; bookings@rentalmeet.com</div>
      <div class="sig-box">${SIG_SVG}<div class="sig-label">For RentalMeet Concierge</div></div>
    </div>
  `);
  return renderHtmlToPdfBuffer(html);
}

// Sheet 08: Enquiry Summary
async function generateMmtEnquiryPdf(enquiry = {}) {
  const logo = await getLogoDataUrl();
  const cd = enquiry.customerDetails || {};
  const bd = enquiry.bookingDetails || {};
  const enqRef = enquiry.enquiryNumber || `ENQ-${enquiry._id || 'REF'}`;
  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Customer Event Enquiry Summary', 'Enquiry Record', enqRef, `Submitted: ${fmtDateIST(enquiry.createdAt || new Date())}`)}
      <div class="status-strip blue">
        <div><span class="badge badge-blue">Status: ${esc(enquiry.status || 'Under Review')}</span> <span style="margin-left:8px;">Shared with Venue Partner &amp; RentalMeet Concierge</span></div>
        <div>Target City: <strong>${esc(enquiry.venue?.location?.city || enquiry.city || 'India')}</strong></div>
      </div>
      <div class="sec-title">Enquirer &amp; Event Details</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Contact Info</div>
          <div class="kv-list">
            <div class="kv-row"><span>Name</span><span>${esc(cd.name || enquiry.customerName || enquiry.name || 'N/A')}</span></div>
            <div class="kv-row"><span>Phone</span><span>${esc(cd.phone || enquiry.customerPhone || enquiry.phone || 'N/A')}</span></div>
            <div class="kv-row"><span>Email</span><span>${esc(cd.email || enquiry.customerEmail || enquiry.email || 'N/A')}</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">Venue &amp; Event</div>
          <div class="kv-list">
            <div class="kv-row"><span>Venue</span><span>${esc(enquiry.venue?.businessName || enquiry.venueName || 'N/A')}</span></div>
            <div class="kv-row"><span>Preferred Date</span><span>${esc(fmtDateIST(bd.bookingDate || bd.date || enquiry.bookingDate || enquiry.eventDate))} (${esc(bd.duration || enquiry.duration || enquiry.startTime || 'Slot')})</span></div>
            <div class="kv-row"><span>Guests</span><span>${esc(bd.guestCount || enquiry.guestCount || 'N/A')} Pax</span></div>
          </div>
        </div>
      </div>
      <div class="sec-title">Special Requirements / Message</div>
      <div class="info-card" style="line-height:1.65;color:#334155;">
        ${esc(enquiry.specialRequirements || enquiry.message || 'No special message provided.')}
      </div>
    </div>
    <div class="mmt-footer">
      <div>RentalMeet Enquiry Concierge &bull; support@rentalmeet.com</div>
      <div>Ref: ${esc(enqRef)}</div>
    </div>
  `);
  return renderHtmlToPdfBuffer(html);
}

// Sheet 09: Admin Venue Dossier (MMT A4 Style)
async function generateMmtVenueDossierPdf(venue = {}) {
  const logo = await getLogoDataUrl();
  const coverUrl = venue.images?.[0]?.url || venue.images?.[0] || '';
  const coverPhoto = coverUrl ? await toBase64(coverUrl) : '';
  const areas = Array.isArray(venue.pricing?.customPricing?.packages) ? venue.pricing.customPricing.packages : [];
  const acct = venue.bankDetails?.accountNumber && !String(venue.bankDetails.accountNumber).startsWith('U2FsdGVk')
    ? venue.bankDetails.accountNumber
    : 'Encrypted';

  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Official Venue Verification & Compliance Dossier', 'Venue Dossier', `SKU: ${venue.sku || venue._id}`, `Verified Record • ${fmtDateIST(venue.createdAt || new Date())}`)}
      <div class="status-strip">
        <div><span class="badge ${venue.status === 'approved' ? 'badge-green' : 'badge-amber'}">${esc(venue.status || 'pending')} &bull; ${venue.isBookingStopped ? 'Bookings Stopped' : 'Bookings Allowed'}</span> <span style="margin-left:8px;">Food Type: <strong>${esc(venue.foodType || 'Veg')}</strong></span></div>
        <div>Rating: <strong>${esc(Number(venue.rating || 0).toFixed(1))} / 5.0</strong></div>
      </div>
      <div class="sec-title">Property Overview</div>
      <div class="info-card venue-strip" style="margin-bottom:0;">
        ${coverPhoto ? `<img src="${coverPhoto}" alt="Venue Cover" class="venue-thumb" style="width:140px;height:82px;" />` : ''}
        <div class="kv-list" style="flex:1;">
          <div class="val-lg">${esc(venue.businessName)}</div>
          <div><strong>Address:</strong> ${esc(venue.location?.address || '')}, ${esc(venue.location?.city || '')}, ${esc(venue.location?.state || '')}</div>
          <div><strong>Owner:</strong> ${esc(venue.ownerInfo?.fullName || venue.owner?.name || 'N/A')} (${esc(venue.ownerInfo?.mobile || venue.owner?.phone || 'N/A')} &bull; ${esc(venue.ownerInfo?.email || venue.owner?.email || 'N/A')})</div>
          <div><strong>Capacity:</strong> ${esc(venue.guestCapacity || venue.capacity || 'N/A')} &bull; <strong>Parking:</strong> ${esc(venue.location?.parkingDetails?.carsCapacity ?? venue.parkingCapacity ?? 0)} Cars</div>
        </div>
      </div>
      <div class="sec-title">Bookable Areas &amp; Published Tariffs</div>
      <table class="mmt-table">
        <thead><tr><th>Area / Plan</th><th>Capacity</th><th class="r">Hourly</th><th class="r">Half Day</th><th class="r">Full Day</th></tr></thead>
        <tbody>
          ${areas.length > 0
            ? areas.map((sp) => `<tr><td><strong>${esc(sp.name)}</strong></td><td>${esc(sp.capacity || '-')}</td><td class="r">${esc(fmtIntCurrency(sp.hourlyRate))}</td><td class="r">${esc(fmtIntCurrency(sp.halfDayRate))}</td><td class="r">${esc(fmtIntCurrency(sp.fullDayRate))}</td></tr>`).join('')
            : `<tr><td><strong>Only Rent (Standard)</strong></td><td>${esc(venue.capacity || '-')} Pax</td><td class="r">${esc(fmtIntCurrency(venue.pricing?.onlyRent?.hourly?.rate || venue.pricing?.perHour?.weekday))}</td><td class="r">${esc(fmtIntCurrency(venue.pricing?.onlyRent?.halfDay?.rate || venue.pricing?.halfDay?.weekday))}</td><td class="r">${esc(fmtIntCurrency(venue.pricing?.onlyRent?.fullDay?.rate || venue.pricing?.fullDay?.weekday))}</td></tr>`
          }
        </tbody>
      </table>
      <div class="sec-title">KYC, Tax &amp; Settlement Bank Verification</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Tax &amp; Documents</div>
          <div class="kv-list">
            <div class="kv-row"><span>GSTIN</span><span>${esc(venue.taxSettings?.gstin || venue.ownerInfo?.gstNumber || 'Unregistered')}</span></div>
            <div class="kv-row"><span>PAN Status</span><span>${esc(venue.documents?.idProof?.panNumber || 'Not Provided')}</span></div>
            <div class="kv-row"><span>Business Proof</span><span>${esc(venue.documents?.businessProof?.type || 'Pending')}</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">Payout Settlement Bank</div>
          <div class="kv-list">
            <div class="kv-row"><span>Bank Name</span><span>${esc(venue.bankDetails?.bankName || 'N/A')} (${esc(venue.bankDetails?.accountType || 'Current')})</span></div>
            <div class="kv-row"><span>Account No</span><span>${esc(acct)}</span></div>
            <div class="kv-row"><span>IFSC Code</span><span>${esc(venue.bankDetails?.ifscCode || 'N/A')}</span></div>
          </div>
        </div>
      </div>
    </div>
    <div class="mmt-footer">
      <div>RentalMeet Admin Compliance &bull; Internal Record</div>
      <div class="sig-box">${SIG_SVG}<div class="sig-label">Approved By Admin Desk</div></div>
    </div>
  `);
  return renderHtmlToPdfBuffer(html);
}

// Sheet 10: Ambassador Profile
async function generateMmtAmbassadorProfilePdf(profile = {}, stats = {}) {
  const logo = await getLogoDataUrl();
  const pi = profile.personalInfo || {};
  const ad = profile.addressDetails || {};
  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Field Ambassador Partner Profile Dossier', 'Partner Record', profile.ambassadorId || profile._id || 'RM-AMB', `Verified Partner • ${fmtDateIST(profile.createdAt || new Date())}`)}
      <div class="status-strip">
        <div><span class="badge badge-green">${esc(profile.applicationStatus || profile.status || 'Active Partner')}</span> <span style="margin-left:8px;">Cluster: <strong>${esc(ad.city || profile.city || '')}, ${esc(ad.state || profile.state || 'India')}</strong></span></div>
        <div>Commission Status: <strong>Eligible</strong></div>
      </div>
      <div class="sec-title">Personal &amp; Settlement Details</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Ambassador Info</div>
          <div class="kv-list">
            <div class="kv-row"><span>Full Name</span><span>${esc(pi.fullName || profile.user?.name || 'Partner')}</span></div>
            <div class="kv-row"><span>Mobile / WhatsApp</span><span>${esc(pi.mobileNumber || profile.user?.phone || 'N/A')}</span></div>
            <div class="kv-row"><span>Email</span><span>${esc(pi.email || profile.user?.email || 'N/A')}</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">KYC &amp; Payout Account</div>
          <div class="kv-list">
            <div class="kv-row"><span>PAN Number</span><span>${esc(profile.kycDetails?.panNumber || 'N/A')}</span></div>
            <div class="kv-row"><span>UPI ID</span><span>${esc(profile.bankDetails?.upiId || 'N/A')}</span></div>
            <div class="kv-row"><span>Bank IFSC</span><span>${esc(profile.bankDetails?.ifscCode || 'N/A')}</span></div>
          </div>
        </div>
      </div>
      <div class="sec-title">Onboarding &amp; Commission Summary</div>
      <div class="grid-3">
        <div class="info-card"><div class="label">Referred Venues</div><div class="val-lg">${esc(stats.totalVenues ?? profile.totalVenuesSubmitted ?? profile.totalVenuesOnboarded ?? 0)} Properties</div></div>
        <div class="info-card"><div class="label">Live Approved</div><div class="val-lg" style="color:#15803d;">${esc(stats.approvedVenues ?? profile.totalVenuesApproved ?? profile.approvedVenues ?? 0)} Venues</div></div>
        <div class="info-card"><div class="label">Total Commission</div><div class="val-lg" style="color:#b45309;">${esc(fmtCurrency(stats.totalEarnings ?? profile.totalEarnings ?? 0))}</div></div>
      </div>
    </div>
    <div class="mmt-footer">
      <div>RentalMeet Ambassador Program &bull; Confidential</div>
      <div class="sig-box">${SIG_SVG}<div class="sig-label">Partner Ops Signatory</div></div>
    </div>
  `);
  return renderHtmlToPdfBuffer(html);
}

// Sheet 11: Invitation Card (A5)
async function generateMmtInvitationPdf(booking = {}) {
  const logo = await getLogoDataUrl();
  const venue = booking.venue || {};
  const photoUrl = venue.images?.[0]?.url || venue.images?.[0] || '';
  const venuePhoto = photoUrl ? await toBase64(photoUrl) : '';
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><style>${BASE_CSS}</style></head><body>
    <div class="a5" style="text-align:center;">
      ${logo ? `<img src="${logo}" alt="RentalMeet" style="height:24px;margin:0 auto 10px;display:block;object-fit:contain;" />` : ''}
      <div style="font-size:10px;font-weight:700;letter-spacing:0.18em;color:#b45309;text-transform:uppercase;">You Are Cordially Invited</div>
      <div style="font-size:21px;font-weight:800;color:#0f172a;margin-top:6px;">${esc(booking.eventTitle || venue.businessName || 'Special Event')}</div>
      <div style="font-size:11.5px;color:#64748b;margin-top:3px;">Hosted by ${esc(booking.customerDetails?.name || booking.customer?.name || 'Host')}</div>
      ${venuePhoto ? `<img src="${venuePhoto}" alt="Venue Photo" style="width:100%;height:150px;object-fit:cover;border-radius:6px;margin:16px 0;border:1px solid #e2e8f0;" />` : '<div style="height:16px;"></div>'}
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:6px;padding:14px;font-size:12px;line-height:1.7;color:#1e293b;">
        <div><strong>Date:</strong> ${esc(fmtDayIST(booking.bookingDate || booking.eventDate))}, ${esc(fmtDateIST(booking.bookingDate || booking.eventDate))}</div>
        <div><strong>Time:</strong> ${esc(booking.startTime || '')} &ndash; ${esc(booking.endTime || '')}</div>
        <div><strong>Venue:</strong> ${esc(venue.businessName || 'Venue')}${venue.location?.address ? `, ${esc(venue.location.address)}` : ''}${venue.location?.city ? `, ${esc(venue.location.city)}` : ''}</div>
      </div>
      <div style="margin-top:16px;font-size:10px;color:#64748b;">
        Booking Ref: ${esc(booking.bookingNumber || booking._id)} &bull; Powered by RentalMeet
      </div>
    </div>
  </body></html>`;
  return renderHtmlToPdfBuffer(html);
}

// Sheet 12: Official Verified Partner Certificate (A4 Landscape - OYO-Style Stylish Accreditation, No Validity)
async function generateMmtPartnerCertificatePdf({ subscription = null, owner = {}, venue = null, venues = [], entityType = 'venue' } = {}) {
  const [logo, authSig] = await Promise.all([getLogoDataUrl(), getAuthorizedSignatoryDataUrl()]);
  const isService = entityType === 'service' || subscription?.subscriberRole === 'vendor' || Boolean(subscription?.service);

  const normalized = Array.isArray(venues) ? venues : (venues ? [venues] : []);
  const target = venue || (normalized.length === 1 ? normalized[0] : normalized[0]) || {};
  const ownerObj = (subscription?.owner && typeof subscription.owner === 'object') ? subscription.owner : (owner || {});
  const ownerName = ownerObj?.companyName || ownerObj?.name || (isService ? 'Service Partner' : 'Venue Partner');
  const displayName = target?.businessName || target?.title || target?.companyName || `${ownerName} (${isService ? 'Service Partner' : 'Partner Hospitality'})`;
  const city = target?.location?.city || target?.city || '';
  const state = target?.location?.state || target?.state || '';
  const locationDisplay = [city, state].filter(Boolean).join(', ') || 'Verified India Partner';
  const partnerCode = target?.venueId || target?.sku || target?.slug || String(target?._id || subscription?._id || 'RM-PARTNER').slice(-8).toUpperCase();
  const rawSeed = String(target?._id || subscription?._id || partnerCode).replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase();
  const certNo = `RM-VER-${rawSeed}`;
  const categoryLabel = Array.isArray(target?.venueType) && target.venueType.length
    ? target.venueType.slice(0, 2).join(' · ')
    : (target?.category || (isService ? 'Event Service' : 'Hospitality Venue'));
  const issuedOn = fmtDateIST(target?.verifiedAt || target?.createdAt || subscription?.startDate || subscription?.createdAt || new Date());

  const sealSvg = `
    <svg width="96" height="96" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f59e0b"/>
          <stop offset="50%" stop-color="#d97706"/>
          <stop offset="100%" stop-color="#b45309"/>
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="54" fill="#fffbeb" stroke="url(#goldGrad)" stroke-width="2.5" stroke-dasharray="5 2.5"/>
      <circle cx="60" cy="60" r="46" fill="url(#goldGrad)"/>
      <circle cx="60" cy="60" r="39" fill="#0f172a" stroke="#fde68a" stroke-width="1.2"/>
      <text x="60" y="45" text-anchor="middle" font-size="8" font-weight="800" fill="#fbbf24" letter-spacing="1.2" font-family="sans-serif">VERIFIED BY</text>
      <text x="60" y="63" text-anchor="middle" font-size="13.5" font-weight="900" fill="#ffffff" letter-spacing="0.8" font-family="sans-serif">RENTALMEET</text>
      <path d="M40 72 L50 72 M70 72 L80 72" stroke="#fbbf24" stroke-width="1.2"/>
      <text x="60" y="79" text-anchor="middle" font-size="7" font-weight="700" fill="#fde68a" letter-spacing="1" font-family="sans-serif">OFFICIAL PARTNER</text>
    </svg>`;

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" />
    <style>
      @page { size: A4 landscape; margin: 0; }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        background: #fffdf8;
        color: #0f172a;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .cert-sheet {
        position: relative;
        width: 297mm;
        height: 209.5mm;
        padding: 11mm;
        overflow: hidden;
        background: radial-gradient(circle at 50% 42%, #ffffff 0%, #fffdf6 60%, #fef7e6 100%);
        display: flex;
      }
      .corner-band-tl {
        position: absolute; top: 0; left: 0; width: 0; height: 0;
        border-top: 78px solid #fef3c7; border-right: 78px solid transparent;
      }
      .corner-band-br {
        position: absolute; bottom: 0; right: 0; width: 0; height: 0;
        border-bottom: 78px solid #fef3c7; border-left: 78px solid transparent;
      }
      .frame-outer {
        position: relative;
        z-index: 2;
        width: 100%;
        height: 100%;
        border: 2.5px solid #0f172a;
        padding: 5px;
        display: flex;
      }
      .frame-gold {
        width: 100%;
        height: 100%;
        border: 4px solid #d97706;
        padding: 4px;
        display: flex;
        position: relative;
      }
      .frame-inner {
        width: 100%;
        height: 100%;
        border: 1px solid #f59e0b;
        padding: 20px 34px 18px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        position: relative;
        background: rgba(255, 255, 255, 0.72);
      }
      .corner-ornament {
        position: absolute; width: 18px; height: 18px; background: #0f172a; border: 2px solid #f59e0b; z-index: 5;
      }
      .co-tl { top: -3px; left: -3px; }
      .co-tr { top: -3px; right: -3px; }
      .co-bl { bottom: -3px; left: -3px; }
      .co-br { bottom: -3px; right: -3px; }
      .top-bar {
        display: flex; justify-content: space-between; align-items: center;
      }
      .logo-img { height: 38px; width: auto; object-fit: contain; }
      .verified-pill {
        background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
        color: #fbbf24;
        border: 1.5px solid #d97706;
        padding: 7px 18px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 800;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
      }
      .verified-dot {
        width: 8px; height: 8px; border-radius: 50%; background: #10b981; display: inline-block;
      }
      .center-stage {
        text-align: center;
        padding: 4px 20px;
      }
      .eyebrow {
        font-size: 10.5px; font-weight: 800; letter-spacing: 0.34em; color: #b45309; text-transform: uppercase; margin-bottom: 6px;
      }
      .title-main {
        font-family: Georgia, "Times New Roman", serif;
        font-size: 38px; font-weight: 800; letter-spacing: 0.06em; color: #0f172a; line-height: 1.1;
      }
      .title-rule {
        width: 260px; margin: 10px auto 12px; display: flex; align-items: center; justify-content: center; gap: 10px;
      }
      .title-rule span.line { flex: 1; height: 1.5px; background: linear-gradient(90deg, transparent, #d97706, transparent); }
      .title-rule span.gem { width: 8px; height: 8px; background: #d97706; transform: rotate(45deg); }
      .presented-to {
        font-size: 11px; font-weight: 700; letter-spacing: 0.18em; color: #64748b; text-transform: uppercase; margin-bottom: 8px;
      }
      .recipient-name {
        font-family: Georgia, "Times New Roman", serif;
        font-size: 31px; font-weight: 800; color: #b45309; line-height: 1.2; margin-bottom: 6px;
      }
      .recipient-sub {
        font-size: 13px; font-weight: 700; color: #1e293b; margin-bottom: 12px;
      }
      .accreditation-text {
        font-size: 12px; color: #475569; max-width: 720px; margin: 0 auto; line-height: 1.65;
      }
      .meta-strip {
        display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; max-width: 760px; margin: 16px auto 4px;
      }
      .meta-card {
        background: linear-gradient(180deg, #fffbeb 0%, #fef3c7 100%);
        border: 1px solid #fcd34d;
        border-radius: 8px;
        padding: 10px 12px;
        text-align: center;
      }
      .meta-lbl {
        font-size: 8.5px; font-weight: 800; letter-spacing: 0.12em; color: #92400e; text-transform: uppercase; margin-bottom: 4px;
      }
      .meta-val {
        font-size: 12px; font-weight: 800; color: #0f172a;
      }
      .footer-row {
        display: flex; justify-content: space-between; align-items: flex-end; padding-top: 6px;
      }
      .verify-block {
        width: 250px; font-size: 10px; color: #64748b; line-height: 1.55;
      }
      .verify-title {
        font-size: 11px; font-weight: 800; color: #0f172a; margin-bottom: 3px;
      }
      .seal-wrap {
        display: flex; align-items: center; justify-content: center;
      }
      .sig-block {
        width: 250px; text-align: center; display: flex; flex-direction: column; align-items: center;
      }
      .sig-img {
        height: 48px; width: auto; max-width: 170px; object-fit: contain; margin-bottom: 2px;
      }
      .sig-line {
        width: 190px; border-top: 1.5px solid #334155; padding-top: 5px;
      }
      .sig-org {
        font-size: 11px; font-weight: 800; color: #0f172a;
      }
      .sig-role {
        font-size: 9.5px; color: #64748b;
      }
    </style></head>
    <body>
      <div class="cert-sheet">
        <div class="corner-band-tl"></div>
        <div class="corner-band-br"></div>
        <div class="frame-outer">
          <div class="frame-gold">
            <div class="corner-ornament co-tl"></div>
            <div class="corner-ornament co-tr"></div>
            <div class="corner-ornament co-bl"></div>
            <div class="corner-ornament co-br"></div>
            <div class="frame-inner">
              <div class="top-bar">
                <div>
                  ${logo ? `<img src="${logo}" class="logo-img" alt="RentalMeet" />` : `<div style="font-size:22px;font-weight:900;color:#0f172a;">RentalMeet</div>`}
                </div>
                <div class="verified-pill"><span class="verified-dot"></span> VERIFIED BY RENTALMEET</div>
              </div>

              <div class="center-stage">
                <div class="eyebrow">RentalMeet Official Accreditation</div>
                <div class="title-main">CERTIFICATE OF VERIFICATION</div>
                <div class="title-rule"><span class="line"></span><span class="gem"></span><span class="line"></span></div>
                <div class="presented-to">This Certificate Is Proudly Presented To</div>
                <div class="recipient-name">${esc(displayName)}</div>
                <div class="recipient-sub">${isService ? 'Partnered with' : 'Owned &amp; Operated by'} ${esc(ownerName)} &bull; ${esc(locationDisplay)}</div>
                <div class="accreditation-text">
                  is hereby recognized as an Official <strong>&ldquo;Verified by RentalMeet&rdquo;</strong> ${isService ? 'Service Partner' : 'Venue Partner'} for successfully fulfilling RentalMeet&rsquo;s quality verification standards, authentic partner documentation, transparent pricing, and commitment to exceptional customer experiences.
                </div>

                <div class="meta-strip">
                  <div class="meta-card">
                    <div class="meta-lbl">Certificate No.</div>
                    <div class="meta-val">${esc(certNo)}</div>
                  </div>
                  <div class="meta-card">
                    <div class="meta-lbl">${isService ? 'Service Category' : 'Venue Category'}</div>
                    <div class="meta-val">${esc(categoryLabel)}</div>
                  </div>
                  <div class="meta-card">
                    <div class="meta-lbl">Accreditation Status</div>
                    <div class="meta-val" style="color:#047857;">VERIFIED PARTNER</div>
                  </div>
                </div>
              </div>

              <div class="footer-row">
                <div class="verify-block">
                  <div class="verify-title">Official Accreditation</div>
                  <div>Partner Ref: <strong>${esc(partnerCode)}</strong></div>
                  <div>Verified On: ${esc(issuedOn)}</div>
                  <div>Accredited on <strong>rentalmeet.com</strong></div>
                </div>

                <div class="seal-wrap">${sealSvg}</div>

                <div class="sig-block">
                  ${authSig ? `<img src="${authSig}" class="sig-img" alt="Authorized Signature" />` : SIG_SVG}
                  <div class="sig-line">
                    <div class="sig-org">For RentalMeet</div>
                    <div class="sig-role">Authorized Signatory</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </body></html>`;

  return renderHtmlToPdfBuffer(html, {
    landscape: true,
    margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' }
  });
}

module.exports = {
  generateMmtVenueDossierPdf,
  generateMmtPartnerCertificatePdf,
  generateMmtSubscriptionInvoicePdf,
  generateMmtBookingInvoicePdf,
  generateMmtVenueQuotationPdf: (q) => generateMmtQuotationPdf(q, false),
  generateMmtServiceQuotationPdf: (q) => generateMmtQuotationPdf(q, true),
  generateMmtInvitationPdf,
  generateMmtEnquiryPdf,
  generateMmtOfflineBookingPdf,
  generateMmtServiceBookingPdf,
  generateMmtAmbassadorProfilePdf
};
