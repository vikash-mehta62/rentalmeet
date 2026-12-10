const { renderHtmlToPdfBuffer } = require('./htmlToPdf');
const { toBase64 } = require('./pdfImageHelper');

let cachedLogoB64 = null;
async function getLogoDataUrl() {
  if (cachedLogoB64) return cachedLogoB64;
  cachedLogoB64 = (await toBase64('/logo.png')) || (await toBase64('/android-chrome-192x192.png')) || '';
  return cachedLogoB64;
}

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const fmtCurrency = (val) => `Rs. ${Number(val || 0).toLocaleString('en-IN')}`;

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

const STAMP_SVG = (label = 'PAID') => `
  <svg width="68" height="68" viewBox="0 0 90 90" xmlns="http://www.w3.org/2000/svg" style="opacity:0.85;transform:rotate(-10deg);">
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
    line-height: 1.45;
  }
  .a4 {
    background: #ffffff;
    width: 100%;
    padding: 18px 22px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .mmt-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    padding-bottom: 14px;
    border-bottom: 2px solid #0f172a;
    gap: 16px;
  }
  .brand-logo-img { height: 36px; width: auto; display: block; object-fit: contain; }
  .brand-fallback { font-size: 18px; font-weight: 800; color: #0f172a; }
  .brand-sub { font-size: 10.5px; color: #64748b; margin-top: 4px; }
  .doc-meta { text-align: right; }
  .doc-type { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #0284c7; }
  .doc-id { font-size: 15px; font-weight: 800; color: #0f172a; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .doc-sub { font-size: 11px; color: #64748b; margin-top: 2px; }
  .status-strip {
    margin-top: 14px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-left: 4px solid #16a34a;
    border-radius: 4px;
    padding: 9px 14px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    font-size: 11.5px;
  }
  .status-strip.blue { border-left-color: #0284c7; }
  .status-strip.amber { border-left-color: #f59e0b; }
  .badge { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 10px; font-weight: 700; letter-spacing: 0.03em; text-transform: uppercase; }
  .badge-green { background: #dcfce7; color: #166534; }
  .badge-blue { background: #e0f2fe; color: #075985; }
  .badge-amber { background: #fef3c7; color: #92400e; }
  .sec-title { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; margin: 16px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #e2e8f0; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
  .info-card { border: 1px solid #e2e8f0; border-radius: 4px; padding: 11px 13px; font-size: 11.5px; }
  .info-card .label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; margin-bottom: 5px; }
  .info-card .val-lg { font-size: 13.5px; font-weight: 700; color: #0f172a; margin-bottom: 3px; }
  .kv-list { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: #334155; }
  .kv-row { display: flex; justify-content: space-between; gap: 10px; }
  .kv-row span:first-child { color: #64748b; flex-shrink: 0; }
  .kv-row span:last-child { font-weight: 600; color: #0f172a; text-align: right; word-break: break-word; }
  .itinerary-bar { margin-top: 10px; border: 1px solid #cbd5e1; border-radius: 4px; display: grid; grid-template-columns: repeat(4, 1fr); background: #ffffff; }
  .itin-cell { padding: 9px 11px; border-right: 1px solid #e2e8f0; }
  .itin-cell:last-child { border-right: none; }
  .itin-k { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700; }
  .itin-v { font-size: 12px; font-weight: 700; color: #0f172a; margin-top: 2px; }
  .itin-s { font-size: 10px; color: #475569; margin-top: 1px; }
  table.mmt-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 11.5px; font-variant-numeric: tabular-nums; }
  table.mmt-table th { background: #f8fafc; color: #475569; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 8px 10px; border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; text-align: left; }
  table.mmt-table td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
  .r { text-align: right !important; }
  .muted { font-size: 10px; color: #64748b; margin-top: 2px; }
  .fare-wrap { display: flex; justify-content: flex-end; margin-top: 12px; }
  .fare-box { width: 315px; border: 1px solid #e2e8f0; border-radius: 4px; overflow: hidden; font-size: 11.5px; font-variant-numeric: tabular-nums; }
  .fare-row { display: flex; justify-content: space-between; padding: 6px 12px; border-bottom: 1px solid #f1f5f9; color: #334155; }
  .fare-total { display: flex; justify-content: space-between; padding: 9px 12px; background: #f8fafc; border-top: 1.5px solid #0f172a; font-size: 13.5px; font-weight: 800; color: #0f172a; }
  .notes-box { margin-top: 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; padding: 10px 14px; font-size: 10.5px; color: #475569; }
  .notes-box strong { color: #0f172a; display: block; margin-bottom: 4px; }
  .notes-box ul { padding-left: 16px; }
  .notes-box li { margin-bottom: 2px; }
  .mmt-footer { margin-top: 20px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; font-size: 10px; color: #64748b; gap: 16px; }
  .sig-wrap { display: flex; align-items: flex-end; gap: 14px; text-align: center; }
  .sig-box { text-align: center; }
  .sig-label { border-top: 1px solid #94a3b8; padding-top: 3px; font-size: 9.5px; font-weight: 700; color: #334155; min-width: 125px; }
  .venue-strip { display: flex; gap: 14px; align-items: center; margin-bottom: 10px; }
  .venue-thumb { width: 118px; height: 70px; border-radius: 4px; object-fit: cover; border: 1px solid #cbd5e1; flex-shrink: 0; }
  .a5 { background: #ffffff; width: 540px; margin: 20px auto; padding: 30px 34px; border-radius: 8px; border: 2px solid #f59e0b; outline: 1px solid #fde68a; outline-offset: -8px; }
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

function footerBlock(stampLabel = 'PAID') {
  return `
    <div class="mmt-footer">
      <div>
        <strong>RentalMeet Official Document</strong><br/>
        Generated on ${esc(fmtDateTimeIST())} IST &bull; support@rentalmeet.com
      </div>
      <div class="sig-wrap">
        ${STAMP_SVG(stampLabel)}
        <div class="sig-box">
          ${SIG_SVG}
          <div class="sig-label">Authorised Signatory</div>
        </div>
      </div>
    </div>`;
}

async function generateMmtBookingInvoicePdf(booking = {}) {
  const logo = await getLogoDataUrl();
  const pb = booking.priceBreakdown || {};
  const isPaid = booking.paymentStatus === 'paid';
  const venuePhotoUrl = booking.venue?.images?.[0]?.url || booking.venue?.images?.[0] || '';
  const venuePhoto = venuePhotoUrl ? await toBase64(venuePhotoUrl) : '';
  const baseRent = Number(pb.basePrice ?? pb.baseAmount ?? booking.baseAmount ?? booking.totalAmount ?? 0);
  const amenitiesCost = Number(pb.amenitiesTotal ?? pb.amenitiesCost ?? 0);
  const cateringCost = Number(pb.cateringTotal ?? pb.cateringCost ?? 0);
  const discount = Number(pb.discount ?? pb.couponDiscount ?? booking.discountAmount ?? 0);
  const gross = baseRent + amenitiesCost + cateringCost;
  const taxable = Math.max(0, gross - discount);
  const cgst = Number(pb.venueCGST ?? ((pb.gst || 0) / 2));
  const sgst = Number(pb.venueSGST ?? ((pb.gst || 0) / 2));
  const total = Number(booking.totalAmount ?? booking.amount ?? (taxable + cgst + sgst));

  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Yuwaka EduTech Pvt. Ltd. • Booking Tax Invoice', 'TAX INVOICE', booking.bookingNumber || booking._id, `Issued: ${fmtDateIST(booking.createdAt || new Date())}`)}
      <div class="status-strip ${isPaid ? '' : 'amber'}">
        <div><strong>Booking Status:</strong> ${esc(String(booking.status || 'confirmed').toUpperCase())}</div>
        <span class="badge ${isPaid ? 'badge-green' : 'badge-amber'}">${esc(String(booking.paymentStatus || 'pending').toUpperCase())}</span>
      </div>
      <div class="sec-title">Venue &amp; Itinerary Details</div>
      <div class="info-card">
        <div class="venue-strip">
          ${venuePhoto ? `<img src="${venuePhoto}" alt="Venue" class="venue-thumb" />` : ''}
          <div>
            <div class="val-lg">${esc(booking.venue?.businessName || 'Venue')}</div>
            <div style="font-size:11px;color:#475569;">${esc(booking.venue?.location?.address || booking.venue?.location?.city || 'India')}</div>
            <div style="font-size:11px;color:#334155;margin-top:3px;"><strong>City:</strong> ${esc(booking.venue?.location?.city || 'N/A')} &bull; <strong>Parking:</strong> ${esc(booking.venue?.location?.parkingDetails?.carsCapacity || 0)} Cars</div>
          </div>
        </div>
        <div class="itinerary-bar">
          <div class="itin-cell"><div class="itin-k">Check-In Date</div><div class="itin-v">${esc(fmtDateIST(booking.bookingDate))}</div></div>
          <div class="itin-cell"><div class="itin-k">Booked Slot</div><div class="itin-v">${esc(booking.startTime || '09:00')} - ${esc(booking.endTime || '18:00')}</div></div>
          <div class="itin-cell"><div class="itin-k">Occasion &amp; Pax</div><div class="itin-v">${esc(booking.guestCount || booking.guests || 0)} Guests</div></div>
          <div class="itin-cell"><div class="itin-k">Tax / SAC Code</div><div class="itin-v">SAC: 997212</div><div class="itin-s">GST ${esc(pb.gstRate || 18)}%</div></div>
        </div>
      </div>
      <div class="sec-title">Billed To &amp; Supplier Details</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Customer / Guest Details</div>
          <div class="kv-list">
            <div class="kv-row"><span>Guest Name</span><span>${esc(booking.customerDetails?.name || booking.customer?.name || 'Guest')}</span></div>
            <div class="kv-row"><span>Phone</span><span>${esc(booking.customerDetails?.phone || booking.customer?.phone || 'N/A')}</span></div>
            <div class="kv-row"><span>Email</span><span>${esc(booking.customerDetails?.email || booking.customer?.email || 'N/A')}</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">Supplier (Venue Partner)</div>
          <div class="kv-list">
            <div class="kv-row"><span>Partner Name</span><span>${esc(booking.venue?.businessName || 'Venue Partner')}</span></div>
            <div class="kv-row"><span>City / State</span><span>${esc(booking.venue?.location?.city || '')}, ${esc(booking.venue?.location?.state || 'India')}</span></div>
            <div class="kv-row"><span>Payment Ref</span><span>${esc(booking.razorpayPaymentId || booking.paymentId || 'Online')}</span></div>
          </div>
        </div>
      </div>
      <div class="sec-title">Fare &amp; Tax Breakup</div>
      <table class="mmt-table">
        <thead><tr><th>Description</th><th>Qty / Type</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead>
        <tbody>
          <tr><td><strong>Venue Space Rental</strong><div class="muted">${esc(fmtDateIST(booking.bookingDate))} &bull; ${esc(booking.startTime || '')} - ${esc(booking.endTime || '')}</div></td><td>Booked Slot</td><td class="r">${esc(fmtCurrency(baseRent))}</td><td class="r"><strong>${esc(fmtCurrency(baseRent))}</strong></td></tr>
          ${amenitiesCost > 0 ? `<tr><td><strong>Selected Amenities</strong></td><td>Included/Paid</td><td class="r">${esc(fmtCurrency(amenitiesCost))}</td><td class="r"><strong>${esc(fmtCurrency(amenitiesCost))}</strong></td></tr>` : ''}
          ${cateringCost > 0 ? `<tr><td><strong>Catering Package</strong></td><td>${esc(booking.guestCount || 0)} Pax</td><td class="r">${esc(fmtCurrency(cateringCost))}</td><td class="r"><strong>${esc(fmtCurrency(cateringCost))}</strong></td></tr>` : ''}
        </tbody>
      </table>
      <div class="fare-wrap">
        <div class="fare-box">
          <div class="fare-row"><span>Gross Subtotal</span><span>${esc(fmtCurrency(gross))}</span></div>
          ${discount > 0 ? `<div class="fare-row"><span>Coupon Discount</span><span style="color:#15803d;">- ${esc(fmtCurrency(discount))}</span></div>` : ''}
          <div class="fare-row"><span>Taxable Amount</span><span>${esc(fmtCurrency(taxable))}</span></div>
          <div class="fare-row"><span>CGST</span><span>${esc(fmtCurrency(cgst))}</span></div>
          <div class="fare-row"><span>SGST</span><span>${esc(fmtCurrency(sgst))}</span></div>
          <div class="fare-total"><span>Total Venue Invoice</span><span style="color:#b45309;">${esc(fmtCurrency(total))}</span></div>
        </div>
      </div>
      <div class="notes-box">
        <strong>Important Booking Guidelines</strong>
        <ul>
          <li>Carry this confirmation voucher along with a valid government photo ID during venue check-in.</li>
          <li>RentalMeet Platform Convenience Fee is billed separately where applicable.</li>
        </ul>
      </div>
    </div>
    ${footerBlock(isPaid ? 'PAID' : 'DUE')}
  `);
  return renderHtmlToPdfBuffer(html);
}

async function generateMmtVenueQuotationPdf(q = {}) {
  const logo = await getLogoDataUrl();
  const items = Array.isArray(q.items) && q.items.length ? q.items : [{ label: 'Venue Rental Estimate', detail: q.slotLabel || q.duration || 'Standard', amount: q.totalAmount || 0 }];
  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'Yuwaka EduTech Pvt. Ltd. • Official Price Estimate', 'QUOTATION', q.quotationNumber || 'RM-QTN', `Date: ${fmtDateIST(new Date())}`)}
      <div class="status-strip blue">
        <div><strong>Quotation Validity:</strong> 7 Days from issue date</div>
        <span class="badge badge-blue">ESTIMATE</span>
      </div>
      <div class="sec-title">Quotation For</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Customer</div>
          <div class="val-lg">${esc(q.customerName || 'Valued Customer')}</div>
          <div class="kv-list">
            <div class="kv-row"><span>Guests</span><span>${esc(q.guestCount || q.guests || 'N/A')}</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">Venue</div>
          <div class="val-lg">${esc(q.venueName || q.venue?.businessName || 'Venue')}</div>
          <div class="kv-list">
            <div class="kv-row"><span>Event Date</span><span>${esc(fmtDateIST(q.eventDate || q.bookingDate))}</span></div>
          </div>
        </div>
      </div>
      <div class="sec-title">Estimated Breakdown</div>
      <table class="mmt-table">
        <thead><tr><th>Item</th><th>Detail</th><th class="r">Amount</th></tr></thead>
        <tbody>
          ${items.map((it) => `<tr><td>${esc(it.label || it.name)}</td><td>${esc(it.detail || '-')}</td><td class="r">${esc(fmtCurrency(it.amount || 0))}</td></tr>`).join('')}
        </tbody>
      </table>
      <div class="fare-wrap">
        <div class="fare-box">
          <div class="fare-total"><span>Estimated Total</span><span>${esc(fmtCurrency(q.totalAmount || 0))}</span></div>
        </div>
      </div>
    </div>
    ${footerBlock('QUOTATION')}
  `);
  return renderHtmlToPdfBuffer(html);
}

async function generateMmtInvitationPdf(booking = {}) {
  const logo = await getLogoDataUrl();
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><style>${BASE_CSS}</style></head><body>
    <div class="a5">
      <div style="text-align:center;margin-bottom:14px;">
        ${logo ? `<img src="${logo}" alt="RentalMeet" style="height:34px;margin:0 auto 8px;" />` : ''}
        <div class="doc-type" style="color:#d97706;">YOU ARE CORDIALLY INVITED</div>
        <div style="font-size:22px;font-weight:800;color:#0f172a;margin-top:6px;">${esc(booking.eventTitle || booking.venue?.businessName || 'Special Celebration')}</div>
      </div>
      <div class="info-card" style="margin-top:12px;">
        <div class="kv-list">
          <div class="kv-row"><span>Hosted By</span><span>${esc(booking.customerDetails?.name || booking.customer?.name || 'Host')}</span></div>
          <div class="kv-row"><span>Venue</span><span>${esc(booking.venue?.businessName || 'Venue')}</span></div>
          <div class="kv-row"><span>Event Date</span><span>${esc(fmtDateIST(booking.bookingDate))}</span></div>
          <div class="kv-row"><span>Time</span><span>${esc(booking.startTime || '')} - ${esc(booking.endTime || '')}</span></div>
          <div class="kv-row"><span>Address</span><span>${esc(booking.venue?.location?.address || booking.venue?.location?.city || 'India')}</span></div>
          <div class="kv-row"><span>Booking Ref</span><span>${esc(booking.bookingNumber || booking._id)}</span></div>
        </div>
      </div>
    </div>
  </body></html>`;
  return renderHtmlToPdfBuffer(html);
}

async function generateMmtEnquiryPdf(enquiry = {}) {
  const logo = await getLogoDataUrl();
  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'RentalMeet • Venue Enquiry Summary', 'ENQUIRY', enquiry._id || 'ENQ', `Date: ${fmtDateIST(enquiry.createdAt || new Date())}`)}
      <div class="status-strip amber">
        <div><strong>Enquiry Status:</strong> ${esc(String(enquiry.status || 'pending').toUpperCase())}</div>
        <span class="badge badge-amber">${esc(enquiry.status || 'PENDING')}</span>
      </div>
      <div class="sec-title">Customer &amp; Event Details</div>
      <div class="info-card">
        <div class="kv-list">
          <div class="kv-row"><span>Customer Name</span><span>${esc(enquiry.customerName || 'N/A')}</span></div>
          <div class="kv-row"><span>Phone / Email</span><span>${esc(enquiry.customerPhone || 'N/A')} | ${esc(enquiry.customerEmail || 'N/A')}</span></div>
          <div class="kv-row"><span>Venue</span><span>${esc(enquiry.venue?.businessName || enquiry.venueName || 'N/A')}</span></div>
          <div class="kv-row"><span>Event Date &amp; Duration</span><span>${esc(fmtDateIST(enquiry.bookingDate || enquiry.eventDate))} (${esc(enquiry.startTime || '')} ${esc(enquiry.duration || '')})</span></div>
          <div class="kv-row"><span>Guest Count</span><span>${esc(enquiry.guestCount || 'N/A')}</span></div>
          <div class="kv-row"><span>Message</span><span>${esc(enquiry.message || 'None')}</span></div>
        </div>
      </div>
    </div>
    ${footerBlock('ENQUIRY')}
  `);
  return renderHtmlToPdfBuffer(html);
}

async function generateMmtOfflineBookingPdf(booking = {}) {
  const logo = await getLogoDataUrl();
  const total = Number(booking.totalAmount || 0);
  const paid = Number(booking.paidAmount || 0);
  const due = Math.max(0, total - paid);
  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'RentalMeet • Offline Booking Receipt', 'OFFLINE RECEIPT', booking.bookingNumber || booking._id, `Issued: ${fmtDateIST(booking.createdAt || new Date())}`)}
      <div class="status-strip">
        <div><strong>Booking Status:</strong> ${esc(booking.bookingStatus || 'Confirmed')}</div>
        <span class="badge badge-green">${esc(booking.paymentStatus || 'RECORDED')}</span>
      </div>
      <div class="sec-title">Booking &amp; Payment Details</div>
      <div class="grid-2">
        <div class="info-card">
          <div class="label">Customer</div>
          <div class="val-lg">${esc(booking.customerName || 'N/A')}</div>
          <div class="kv-list">
            <div class="kv-row"><span>Phone</span><span>${esc(booking.customerPhone || 'N/A')}</span></div>
            <div class="kv-row"><span>Email</span><span>${esc(booking.customerEmail || 'N/A')}</span></div>
          </div>
        </div>
        <div class="info-card">
          <div class="label">Event</div>
          <div class="val-lg">${esc(booking.venue?.businessName || 'Venue')}</div>
          <div class="kv-list">
            <div class="kv-row"><span>Event Date</span><span>${esc(fmtDateIST(booking.eventDate))}</span></div>
            <div class="kv-row"><span>Slot</span><span>${esc(booking.startTime || '')} - ${esc(booking.endTime || '')}</span></div>
          </div>
        </div>
      </div>
      <div class="fare-wrap">
        <div class="fare-box">
          <div class="fare-row"><span>Total Amount</span><span>${esc(fmtCurrency(total))}</span></div>
          <div class="fare-row"><span>Paid Amount</span><span>${esc(fmtCurrency(paid))}</span></div>
          <div class="fare-total"><span>Balance Due</span><span>${esc(fmtCurrency(due))}</span></div>
        </div>
      </div>
    </div>
    ${footerBlock(due === 0 ? 'PAID' : 'PARTIAL')}
  `);
  return renderHtmlToPdfBuffer(html);
}

async function generateMmtServiceBookingPdf(booking = {}, isInvoice = false) {
  const logo = await getLogoDataUrl();
  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'RentalMeet • Vendor Service Document', isInvoice ? 'SERVICE INVOICE' : 'SERVICE BOOKING', booking.bookingNumber || booking._id, `Date: ${fmtDateIST(booking.createdAt || new Date())}`)}
      <div class="status-strip">
        <div><strong>Status:</strong> ${esc(String(booking.status || 'confirmed').toUpperCase())}</div>
        <span class="badge badge-green">${esc(String(booking.paymentStatus || 'paid').toUpperCase())}</span>
      </div>
      <div class="sec-title">Service &amp; Customer Summary</div>
      <div class="info-card">
        <div class="kv-list">
          <div class="kv-row"><span>Service Name</span><span>${esc(booking.service?.serviceName || booking.serviceName || 'Vendor Service')}</span></div>
          <div class="kv-row"><span>Category</span><span>${esc(booking.service?.category || 'Event Service')}</span></div>
          <div class="kv-row"><span>Customer</span><span>${esc(booking.customerDetails?.name || booking.customer?.name || 'Guest')} (${esc(booking.customerDetails?.phone || booking.customer?.phone || 'N/A')})</span></div>
          <div class="kv-row"><span>Event Date</span><span>${esc(fmtDateIST(booking.eventDate || booking.bookingDate))}</span></div>
          <div class="kv-row"><span>Total Amount</span><span>${esc(fmtCurrency(booking.totalAmount || booking.amount || 0))}</span></div>
        </div>
      </div>
    </div>
    ${footerBlock(isInvoice ? 'PAID' : 'CONFIRMED')}
  `);
  return renderHtmlToPdfBuffer(html);
}

async function generateMmtServiceQuotationPdf(q = {}) {
  const logo = await getLogoDataUrl();
  const html = wrapPage(`
    <div>
      ${topHeader(logo, 'RentalMeet • Vendor Service Quotation', 'SERVICE QUOTATION', q.quotationNumber || 'RM-SRV-QTN', `Date: ${fmtDateIST(new Date())}`)}
      <div class="sec-title">Quotation Summary</div>
      <div class="info-card">
        <div class="kv-list">
          <div class="kv-row"><span>Service Name</span><span>${esc(q.serviceName || 'Vendor Service')}</span></div>
          <div class="kv-row"><span>Category</span><span>${esc(q.category || 'Event Service')}</span></div>
          <div class="kv-row"><span>Vendor</span><span>${esc(q.vendorName || 'Partner')}</span></div>
          <div class="kv-row"><span>Customer</span><span>${esc(q.customerName || 'Valued Customer')}</span></div>
          <div class="kv-row"><span>Event Date</span><span>${esc(fmtDateIST(q.eventDate))}</span></div>
          <div class="kv-row"><span>Estimated Total</span><span>${esc(fmtCurrency(q.totalAmount || 0))}</span></div>
        </div>
      </div>
    </div>
    ${footerBlock('QUOTATION')}
  `);
  return renderHtmlToPdfBuffer(html);
}

module.exports = {
  generateMmtBookingInvoicePdf,
  generateMmtVenueQuotationPdf,
  generateMmtInvitationPdf,
  generateMmtEnquiryPdf,
  generateMmtOfflineBookingPdf,
  generateMmtServiceBookingPdf,
  generateMmtServiceQuotationPdf
};
