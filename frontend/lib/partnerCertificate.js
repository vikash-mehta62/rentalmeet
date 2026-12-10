import jsPDF from 'jspdf';

/**
 * Generates and downloads the official "Trusted by RentalMeet" Partner Certificate
 * dynamically in the browser from saved subscription, owner, and venue data.
 * Standard print & wall-framing format: A4 Landscape (297mm x 210mm / 11.69" x 8.27").
 * Zero PDF storage required on backend/S3.
 */
export async function downloadPartnerCertificate(sub, ownerInfo = {}, venues = [], singleVenue = null) {
  if (!sub || sub.plan === 'starter') return;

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

  // A4 Landscape: 297mm width x 210mm height (standard wall & desk frame)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = 297;
  const H = 210;

  const fmtD = (d) =>
    d
      ? new Date(d).toLocaleDateString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'Lifetime';

  const owner = sub.owner && typeof sub.owner === 'object' ? sub.owner : ownerInfo;
  const ownerName = owner?.name || ownerInfo?.name || 'Venue Partner';

  const normalizedVenues = Array.isArray(venues) ? venues : (venues ? [venues] : []);
  const targetVenue = singleVenue || (normalizedVenues.length === 1 ? normalizedVenues[0] : null);
  const validVenues = normalizedVenues.filter((v) => v && v.businessName);
  const primaryVenue = targetVenue || validVenues[0];
  const venueDisplay = targetVenue
    ? (targetVenue.businessName || `${ownerName} (Partner Hospitality)`)
    : primaryVenue
      ? validVenues.length > 1
        ? `${primaryVenue.businessName} (+${validVenues.length - 1} More)`
        : primaryVenue.businessName
      : `${ownerName} (Partner Hospitality)`;

  const vCity = primaryVenue?.location?.city || primaryVenue?.city;
  const vState = primaryVenue?.location?.state || primaryVenue?.state;
  const locationDisplay = [vCity, vState].filter(Boolean).join(', ') || 'Verified India Partner';
  const rawSubRef = sub.subscriptionId || `SUB-${String(sub._id || '').slice(-8).toUpperCase()}`;
  const certNo = `RM-CERT-${String(rawSubRef).replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase()}`;
  const venueCodeSuffix = targetVenue?.venueId ? `-${String(targetVenue.venueId).replace(/[^A-Z0-9-]/gi, '')}` : '';
  const planTitle = String(sub.planName || sub.details?.name || sub.plan || 'Pro Partner')
    .replace(/\s*\(.+?\)\s*/g, ' ')
    .trim();

  // 1. Cream parchment background
  doc.setFillColor(255, 253, 247);
  doc.rect(0, 0, W, H, 'F');

  // Subtle corner watermarks / diagonal gold bands
  doc.setFillColor(254, 243, 199);
  doc.triangle(0, 0, 42, 0, 0, 42, 'F');
  doc.triangle(W, H, W - 42, H, W, H - 42, 'F');

  // 2. Luxury Double Frame Borders
  // Outer Midnight Navy accent
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.2);
  doc.rect(7, 7, W - 14, H - 14);

  // Inner Rich Gold thick border
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(2.4);
  doc.rect(10.5, 10.5, W - 21, H - 21);

  // Hairline inner gold rule
  doc.setDrawColor(180, 83, 9);
  doc.setLineWidth(0.35);
  doc.rect(13.5, 13.5, W - 27, H - 27);

  // Corner gold squares
  const corners = [
    [9, 9],
    [W - 14, 9],
    [9, H - 14],
    [W - 14, H - 14]
  ];
  corners.forEach(([cx, cy]) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(cx, cy, 5, 5, 'F');
    doc.setDrawColor(245, 158, 11);
    doc.setLineWidth(0.4);
    doc.rect(cx + 1, cy + 1, 3, 3);
  });

  // 3. Top Header (Brand Logo + Official Seal Pill)
  const logoB64 = await toBase64('/logo-pdf.jpg');
  if (logoB64) {
    doc.addImage(logoB64, 'JPEG', 22, 20, 56, 9.7);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(15, 23, 42);
    doc.text('RentalMeet', 22, 27);
  }

  // Right status pill
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(W - 86, 20, 64, 9.5, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(251, 191, 36);
  doc.text('TRUSTED PARTNER • ACTIVE', W - 54, 26, { align: 'center' });

  // 4. Center Title Section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(180, 83, 9);
  doc.text('R E N T A L M E E T   O F F I C I A L   A C C R E D I T A T I O N', W / 2, 42, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(30);
  doc.setTextColor(15, 23, 42);
  doc.text('CERTIFICATE OF TRUST', W / 2, 55, { align: 'center' });

  // Decorative divider line with diamond
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.7);
  doc.line(78, 60, W / 2 - 5, 60);
  doc.line(W / 2 + 5, 60, W - 78, 60);
  doc.setFillColor(217, 119, 6);
  doc.circle(W / 2, 60, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(71, 85, 105);
  doc.text('THIS CERTIFICATE IS PROUDLY PRESENTED TO', W / 2, 70, { align: 'center' });

  // 5. Recipient Venue & Owner Name
  doc.setFont('times', 'bold');
  doc.setFontSize(23);
  doc.setTextColor(180, 83, 9);
  doc.text(venueDisplay, W / 2, 83, { align: 'center', maxWidth: 230 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`Owned & Operated by ${ownerName}  •  ${locationDisplay}`, W / 2, 92, { align: 'center' });

  // Accreditation Copy
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'is hereby recognized as an Official "Trusted by RentalMeet" Verified Venue Partner for upholding verified hospitality standards, transparent digital bookings, and active partner standing on the RentalMeet platform.',
    W / 2,
    104,
    { align: 'center', maxWidth: 215 }
  );

  // 6. Metadata Box Strip
  const boxY = 122;
  const boxW = 68;
  const gap = 8;
  const startX = (W - (boxW * 3 + gap * 2)) / 2;
  const cards = [
    ['CERTIFICATE NO.', certNo],
    ['VALIDITY PERIOD', `${fmtD(sub.startDate || sub.createdAt)} – ${fmtD(sub.expiryDate)}`],
    ['VERIFIED TIER', `${planTitle.toUpperCase()}`]
  ];
  cards.forEach(([lbl, val], idx) => {
    const cx = startX + idx * (boxW + gap);
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.setLineWidth(0.4);
    doc.roundedRect(cx, boxY, boxW, 17, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(146, 64, 14);
    doc.text(lbl, cx + boxW / 2, boxY + 5.8, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(String(val), cx + boxW / 2, boxY + 12.2, { align: 'center', maxWidth: boxW - 4 });
  });

  // 7. Bottom Footer Row: QR / Verify Info | Vector Gold Seal | Admin Signature
  // Left Verification Block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Verify Partner Standing', 24, 164);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Subscription Ref: ${rawSubRef}`, 24, 169.5);
  doc.text(
    targetVenue?.venueId
      ? `Venue ID: ${targetVenue.venueId}  •  Issued On: ${fmtD(sub.startDate || sub.createdAt || new Date())}`
      : `Issued On: ${fmtD(sub.startDate || sub.createdAt || new Date())}`,
    24,
    174.5
  );
  doc.text('Valid only while subscription remains Active on rentalmeet.com', 24, 179.5);

  // Center Gold Sunburst Trusted Seal
  const sealX = W / 2;
  const sealY = 169;
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(1.2);
  doc.circle(sealX, sealY, 17, 'FD');

  doc.setFillColor(245, 158, 11);
  doc.circle(sealX, sealY, 14, 'F');

  doc.setFillColor(15, 23, 42);
  doc.circle(sealX, sealY, 11.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(251, 191, 36);
  doc.text('TRUSTED BY', sealX, sealY - 2.6, { align: 'center' });
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text('RENTALMEET', sealX, sealY + 1.5, { align: 'center' });
  doc.setFontSize(5.8);
  doc.setTextColor(253, 230, 138);
  doc.text('VERIFIED PARTNER', sealX, sealY + 5.3, { align: 'center' });

  // Right Admin Platform Signature
  const sigUrl = settings?.platformInvoiceSignature || settings?.gstInvoiceSignature || null;
  const sigB64 = sigUrl ? await toBase64(sigUrl) : null;
  const sigW = 46;
  const sigH = 15;
  const sigX = W - 24 - sigW;
  const sigY = 156;
  if (sigB64) {
    const imgFormat = sigB64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    doc.addImage(sigB64, imgFormat, sigX, sigY, sigW, sigH);
  }
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.4);
  doc.line(sigX, sigY + sigH + 1.5, sigX + sigW, sigY + sigH + 1.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('For RentalMeet', sigX + sigW / 2, sigY + sigH + 6, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('Authorized Signatory', sigX + sigW / 2, sigY + sigH + 10, { align: 'center' });

  doc.save(`RentalMeet-Trusted-Partner-Certificate${venueCodeSuffix}-${certNo}.pdf`);
}
