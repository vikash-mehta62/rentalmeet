const nodemailer = require('nodemailer');
const { formatDateIST } = require('./istDate');

const smtpPort = Number(process.env.SMTP_PORT) || 465;
const smtpSecure = process.env.SMTP_SECURE !== undefined
  ? process.env.SMTP_SECURE === 'true'
  : smtpPort === 465;

const cleanHost = (process.env.SMTP_HOST || 'smtp.hostinger.com').trim();
const cleanUser = (process.env.SMTP_USER || '').trim();
const cleanPass = (process.env.SMTP_PASSWORD || '').trim();
const cleanFrom = (process.env.SMTP_FROM || cleanUser).trim();

const transporter = nodemailer.createTransport({
  host: cleanHost,
  port: smtpPort,
  secure: smtpSecure,
  auth: {
    user: cleanUser,
    pass: cleanPass
  },
  tls: {
    rejectUnauthorized: false
  }
});

exports.sendEmail = async (options) => {
  if (process.env.NODE_ENV === 'test') {
    return { accepted: [], response: 'Email suppressed in test mode' };
  }

  const senderEmail = cleanUser || cleanFrom;
  const mailOptions = {
    from: `"RentalMeet" <${senderEmail}>`,
    to: options.email,
    subject: options.subject,
    html: options.html,
    ...(Array.isArray(options.attachments) && options.attachments.length > 0
      ? { attachments: options.attachments }
      : {}),
    envelope: {
      from: senderEmail,
      to: options.email
    }
  };
  
  await transporter.sendMail(mailOptions);
};

exports.sendVenueSubmissionEmail = async (ownerEmail, venueName) => {
  const nextStepsHtml = `
    <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; margin: 20px 0;">
      <h3 style="color: #ea580c; margin-top: 0; margin-bottom: 12px; font-size: 16px; font-weight: 700; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Next Steps in Review Process</h3>
      <table style="width: 100%; border-collapse: collapse;">
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #f1f5f9; text-align: left;">
            <div style="font-weight: 600; color: #1e293b; font-size: 14px;">1. Document Verification</div>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px;">Our admin team will verify your uploaded documents and details.</div>
          </td>
          <td style="padding: 10px 0; border-bottom: 1px solid #f1f5f9; text-align: right; font-weight: 600; color: #ea580c; font-size: 14px; width: 100px; vertical-align: middle;">1-2 Days</td>
        </tr>
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #f1f5f9; text-align: left;">
            <div style="font-weight: 600; color: #1e293b; font-size: 14px;">2. Site Visit (if required)</div>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px;">A coordinator might contact you for physical venue verification.</div>
          </td>
          <td style="padding: 10px 0; border-bottom: 1px solid #f1f5f9; text-align: right; font-weight: 600; color: #ea580c; font-size: 14px; width: 100px; vertical-align: middle;">2-3 Days</td>
        </tr>
        <tr>
          <td style="padding: 10px 0; text-align: left;">
            <div style="font-weight: 600; color: #1e293b; font-size: 14px;">3. Listing Activation</div>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px;">Your venue goes live on RentalMeet and you can start accepting bookings!</div>
          </td>
          <td style="padding: 10px 0; text-align: right; font-weight: 600; color: #ea580c; font-size: 14px; width: 100px; vertical-align: middle;">3-5 Days</td>
        </tr>
      </table>
    </div>
  `;

  const html = getHtmlTemplate(
    'Venue Submission Received',
    'Venue Owner',
    `Thank you for registering <strong>${venueName}</strong> on RentalMeet. Your venue is currently under review. Our team will verify your documents and get back to you within 24-48 hours.`,
    null,
    nextStepsHtml
  );
  
  // Create DB Notification
  try {
    const User = require('../models/User');
    const owner = await User.findOne({ email: ownerEmail.toLowerCase().trim() });
    if (owner) {
      const Notification = require('../models/Notification');
      await Notification.create({
        userId: owner._id,
        type: 'general',
        title: 'Venue Registration Under Review',
        body: `Thank you for registering ${venueName}. Your venue is currently under review.`,
        data: { link: '/owner/dashboard' }
      });
      console.log(`[NOTIFICATION] Created submission notification for owner ${ownerEmail}`);
    }
  } catch (notifErr) {
    console.error('[NOTIFICATION] Failed to create submission notification:', notifErr.message);
  }

  // Send Email
  try {
    await this.sendEmail({
      email: ownerEmail,
      subject: 'Venue Submission Received - RentalMeet',
      html
    });
  } catch (emailErr) {
    console.error('[EMAIL] Failed to send submission email:', emailErr.message);
  }
};

exports.sendVenueApprovalEmail = async (ownerEmail, venueName) => {
  const ctaHtml = `
    <div style="text-align: center; margin: 30px 0;">
      <a href="https://rentalmeet.com/owner/dashboard" style="background: linear-gradient(135deg, #ea580c 0%, #f97316 100%); color: #ffffff; padding: 14px 30px; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 16px; display: inline-block; box-shadow: 0 4px 6px -1px rgba(234, 88, 12, 0.2);">Go to Owner Dashboard</a>
    </div>
  `;

  const html = getHtmlTemplate(
    '🎉 Venue Approved!',
    'Venue Owner',
    `Congratulations! Your venue <strong>${venueName}</strong> has been approved and is now live on RentalMeet. You can now start receiving bookings. Login to your dashboard to manage your venue.`,
    null,
    ctaHtml
  );
  
  // Create DB Notification
  try {
    const User = require('../models/User');
    const owner = await User.findOne({ email: ownerEmail.toLowerCase().trim() });
    if (owner) {
      const Notification = require('../models/Notification');
      await Notification.create({
        userId: owner._id,
        type: 'general',
        title: '🎉 Venue Approved!',
        body: `Congratulations! Your venue ${venueName} has been approved and is now live.`,
        data: { link: '/owner/dashboard' }
      });
      console.log(`[NOTIFICATION] Created approval notification for owner ${ownerEmail}`);
    }
  } catch (notifErr) {
    console.error('[NOTIFICATION] Failed to create approval notification:', notifErr.message);
  }

  // Send Email
  try {
    await this.sendEmail({
      email: ownerEmail,
      subject: 'Venue Approved - RentalMeet',
      html
    });
  } catch (emailErr) {
    console.error('[EMAIL] Failed to send approval email:', emailErr.message);
  }
};

exports.sendVenueRejectionEmail = async (ownerEmail, venueName, reason) => {
  const rejectionHtml = `
    <div style="background-color: #fef2f2; border: 1px solid #fee2e2; border-radius: 12px; padding: 20px; margin: 20px 0;">
      <h3 style="color: #dc2626; margin-top: 0; margin-bottom: 8px; font-size: 15px; font-weight: 700;">Reason for Rejection</h3>
      <p style="margin: 0; color: #991b1b; font-size: 14px; line-height: 1.5;">${reason}</p>
    </div>
  `;

  const html = getHtmlTemplate(
    'Venue Registration Update',
    'Venue Owner',
    `We regret to inform you that your venue <strong>${venueName}</strong> could not be approved at this time. You can resubmit your venue after addressing the issues mentioned below.`,
    null,
    rejectionHtml
  );
  
  // Create DB Notification
  try {
    const User = require('../models/User');
    const owner = await User.findOne({ email: ownerEmail.toLowerCase().trim() });
    if (owner) {
      const Notification = require('../models/Notification');
      await Notification.create({
        userId: owner._id,
        type: 'general',
        title: 'Venue Registration Update',
        body: `We regret to inform you that your venue ${venueName} could not be approved. Reason: ${reason}`,
        data: { link: '/owner/dashboard' }
      });
      console.log(`[NOTIFICATION] Created rejection notification for owner ${ownerEmail}`);
    }
  } catch (notifErr) {
    console.error('[NOTIFICATION] Failed to create rejection notification:', notifErr.message);
  }

  // Send Email
  try {
    await this.sendEmail({
      email: ownerEmail,
      subject: 'Venue Registration Update - RentalMeet',
      html
    });
  } catch (emailErr) {
    console.error('[EMAIL] Failed to send rejection email:', emailErr.message);
  }
};

const RENTALMEET_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.rentalmeetapp';
const RENTALMEET_APP_STORE_URL = 'https://apps.apple.com/in/app/rentalmeet/id6785021879';
const RENTALMEET_CUSTOMER_CARE = '98930-72872';

const getRentalMeetEmailFooterHtml = ({
  websiteUrl = process.env.FRONTEND_URL || 'https://rentalmeet.com',
  assetBaseUrl = 'https://rentalmeet.com'
} = {}) => {
  const cleanSite = String(websiteUrl || 'https://rentalmeet.com').replace(/\/+$/, '');
  const cleanAssets = String(assetBaseUrl || cleanSite).replace(/\/+$/, '');
  const year = new Date().getFullYear();

  const socialIcons = [
    { href: 'https://www.facebook.com/profile.php?id=61590777476743&sk=about', src: `${cleanAssets}/email-assets/icon-facebook.png`, alt: 'Facebook' },
    { href: 'https://x.com/RentalMeet', src: `${cleanAssets}/email-assets/icon-x.png`, alt: 'X' },
    { href: 'https://www.youtube.com/@RentalMeet', src: `${cleanAssets}/email-assets/icon-youtube.png`, alt: 'YouTube' },
    { href: 'https://www.linkedin.com/in/rentalmeet/', src: `${cleanAssets}/email-assets/icon-linkedin.png`, alt: 'LinkedIn' },
    { href: 'https://www.instagram.com/rentalmeet', src: `${cleanAssets}/email-assets/icon-instagram.png`, alt: 'Instagram' }
  ];

  return `
    <div style="margin-top: 22px; background-color: #f3f4f6; border-radius: 0 0 12px 12px; overflow: hidden; border: 1px solid #e5e7eb;">
      <div style="padding: 24px 18px 18px 18px; text-align: center;">
        <div style="font-size: 14px; font-weight: 600; color: #111827; line-height: 1.45; margin-bottom: 14px;">
          Download the RentalMeet App:
        </div>

        <!-- Store Badges -->
        <table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin: 0 auto 18px auto;">
          <tr>
            <td style="padding: 4px 5px;">
              <a href="${RENTALMEET_PLAY_STORE_URL}" target="_blank" style="text-decoration: none; display: inline-block;">
                <img src="${cleanAssets}/email-assets/badge-google-play.png" alt="Get it on Google Play" width="136" height="41" style="display: block; width: 136px; height: 41px; border: 0;" />
              </a>
            </td>
            <td style="padding: 4px 5px;">
              <a href="${RENTALMEET_APP_STORE_URL}" target="_blank" style="text-decoration: none; display: inline-block;">
                <img src="${cleanAssets}/email-assets/badge-app-store.png" alt="Download on the App Store" width="136" height="41" style="display: block; width: 136px; height: 41px; border: 0;" />
              </a>
            </td>
          </tr>
        </table>

        <!-- Social Icons -->
        <table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin: 0 auto 16px auto;">
          <tr>
            ${socialIcons
              .map(
                (s) => `
              <td style="padding: 0 5px;">
                <a href="${s.href}" target="_blank" style="text-decoration: none; display: inline-block;">
                  <img src="${s.src}" alt="${s.alt}" width="34" height="34" style="display: block; width: 34px; height: 34px; border: 0;" />
                </a>
              </td>`
              )
              .join('')}
          </tr>
        </table>

        <!-- Customer Care -->
        <div style="font-size: 13px; color: #1f2937; margin-bottom: 14px;">
          Customer Care: <a href="tel:+919893072872" style="color: #111827; font-weight: 700; text-decoration: underline;">${RENTALMEET_CUSTOMER_CARE}</a>
        </div>

        <!-- 3-Column Legal Links -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 420px; margin: 0 auto;">
          <tr>
            <td width="33%" align="center" style="padding: 4px 6px; border-right: 1px solid #9ca3af; font-size: 11px; line-height: 1.35;">
              <a href="${cleanSite}/terms" target="_blank" style="color: #374151; text-decoration: underline;">Terms &amp;<br/>Conditions</a>
            </td>
            <td width="34%" align="center" style="padding: 4px 6px; border-right: 1px solid #9ca3af; font-size: 11px; line-height: 1.35;">
              <a href="${cleanSite}/about" target="_blank" style="color: #374151; text-decoration: underline;">Copyright &amp;<br/>Disclaimer</a>
            </td>
            <td width="33%" align="center" style="padding: 4px 6px; font-size: 11px; line-height: 1.35;">
              <a href="${cleanSite}/privacy" target="_blank" style="color: #374151; text-decoration: underline;">Privacy<br/>Policy</a>
            </td>
          </tr>
        </table>
      </div>

      <!-- Safety & System Notice Box -->
      <div style="background-color: #ffffff; border-top: 1px solid #d1d5db; padding: 14px 18px; text-align: center;">
        <table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin: 0 auto 8px auto;">
          <tr>
            <td style="vertical-align: top; padding-right: 8px; padding-top: 2px;">
              <img src="${cleanAssets}/email-assets/icon-shield.png" alt="Verified" width="20" height="20" style="display: block; width: 20px; height: 20px; border: 0;" />
            </td>
            <td style="text-align: left; font-size: 12px; color: #1f2937; line-height: 1.45;">
              <strong>Stay safe with RentalMeet</strong> &mdash; official booking updates and invoices come only from verified <strong>@rentalmeet.com</strong> addresses.
            </td>
          </tr>
        </table>
        <div style="border-top: 1px solid #e5e7eb; padding-top: 8px; margin-top: 6px; font-size: 11.5px; color: #4b5563; line-height: 1.45;">
          Need help? Visit <a href="${cleanSite}/faqs" target="_blank" style="color: #ea580c; font-weight: 600; text-decoration: underline;">rentalmeet.com/faqs</a> or call Customer Care at <strong>${RENTALMEET_CUSTOMER_CARE}</strong>.
        </div>
      </div>

      <div style="background-color: #ffffff; border-top: 1px solid #e5e7eb; padding: 10px 16px; text-align: center; font-size: 11px; color: #4b5563;">
        Please do not reply. This is a system generated mail. &bull; &copy; ${year} RentalMeet. All rights reserved.
      </div>
      <div style="height: 4px; background: linear-gradient(90deg, #ea580c 0%, #f59e0b 100%);"></div>
    </div>
  `;
};

exports.getRentalMeetEmailFooterHtml = getRentalMeetEmailFooterHtml;

const getHtmlTemplate = (title, recipientName, messageText, bookingDetails = null, extraHtml = '') => {
  const year = new Date().getFullYear();
  let detailsHtml = '';

  if (bookingDetails && bookingDetails.length > 0) {
    detailsHtml = `
      <div style="background-color: #f8fafc; border: 1px solid #f1f5f9; border-radius: 12px; padding: 20px; margin: 20px 0;">
        <h3 style="color: #ea580c; margin-top: 0; margin-bottom: 15px; font-size: 16px; font-weight: 700; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">Booking Details</h3>
        <table style="width: 100%; border-collapse: collapse;">
          ${bookingDetails.map(detail => `
            <tr>
              <td style="padding: 8px 0; color: #64748b; font-size: 14px; width: 45%; border-bottom: 1px solid #f1f5f9; text-align: left;">${detail.label}</td>
              <td style="padding: 8px 0; color: #1e293b; font-size: 14px; font-weight: 600; text-align: right; border-bottom: 1px solid #f1f5f9; ${detail.style || ''}">${detail.value}</td>
            </tr>
          `).join('')}
        </table>
      </div>
    `;
  }

  return `
    <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff;">
      <!-- Header -->
      <div style="background: linear-gradient(135deg, #ea580c 0%, #f97316 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
        <h1 style="color: #ffffff; margin: 0; font-size: 26px; font-weight: 800; letter-spacing: 0.5px;">RentalMeet</h1>
      </div>
      
      <!-- Body -->
      <div style="padding: 30px; color: #334155; line-height: 1.6; text-align: left;">
        <h2 style="color: #1e293b; margin-top: 0; font-size: 20px; font-weight: 700; border-left: 4px solid #ea580c; padding-left: 10px; margin-bottom: 20px;">${title}</h2>
        <p style="font-size: 15px; margin-bottom: 15px;">Dear ${recipientName},</p>
        <p style="font-size: 15px; margin-bottom: 15px; color: #475569;">${messageText}</p>
        
        ${detailsHtml}
        ${extraHtml}
        
        <p style="font-size: 15px; margin-top: 25px; color: #64748b;">If you have any questions or require immediate assistance, please do not hesitate to contact our customer success team.</p>
      </div>
      
      <!-- Footer -->
      ${getRentalMeetEmailFooterHtml()}
    </div>
  `;
};

exports.sendBookingEmail = async (booking, eventType) => {
  try {
    const isServiceBooking = !booking.venue && (booking.service || booking.serviceSnapshot || booking.vendor || booking.customerInfo);
    const providerLabel = isServiceBooking ? 'Service Vendor' : 'Venue Owner';
    const itemLabel = isServiceBooking ? 'Service Name' : 'Venue Name';
    const itemType = isServiceBooking ? 'service' : 'venue';
    const reviewerLabel = isServiceBooking ? 'service vendor' : 'venue owner';

    const customerEmail = booking.customer?.email || booking.customerDetails?.email || booking.customerInfo?.email;
    const providerEmail = isServiceBooking ? booking.vendor?.email : booking.venue?.owner?.email;
    const customerName = booking.customer?.name || booking.customerDetails?.name || booking.customerInfo?.name || 'Customer';
    const businessName = isServiceBooking
      ? (booking.service?.title || booking.serviceSnapshot?.title || booking.title || 'Service')
      : (booking.venue?.businessName || 'Venue');
    const bookingNo = booking.bookingNumber || booking.quotationNumber || booking._id?.toString()?.slice(-8)?.toUpperCase() || 'N/A';
    const bookingDate = booking.bookingDate || booking.eventDate;
    const bookingDateStr = bookingDate ? formatDateIST(bookingDate) : 'N/A';
    const serviceTime = String(booking.customerInfo?.notes || '').match(/Preferred Time:\s*([^|]+)/i)?.[1]?.trim();
    const timeSlot = isServiceBooking ? (serviceTime || 'N/A') : `${booking.startTime || 'N/A'} - ${booking.endTime || 'N/A'}`;
    const amount = Number(booking.amount ?? booking.pricing?.total ?? 0);
    const amountStr = `₹${amount.toLocaleString('en-IN')}`;
    const serviceVendorEarnings = Math.max(
      Number(booking.pricing?.total ?? booking.amount ?? 0) -
      Number(booking.pricing?.platformFee ?? 0) -
      Number(booking.pricing?.platformFeeGST ?? 0),
      0
    );
    const providerEarnings = isServiceBooking
      ? Number(booking.settlementDetails?.amount ?? serviceVendorEarnings)
      : Number(booking.ownerEarnings || 0);
    const providerEarningsStr = `₹${providerEarnings.toLocaleString('en-IN')}`;

    if (!customerEmail && !providerEmail) {
      console.warn(`[EMAIL] No customer or ${isServiceBooking ? 'vendor' : 'owner'} email found for booking:`, bookingNo);
      return;
    }

    const bookingDetails = [
      { label: 'Booking Number', value: `#${bookingNo}` },
      { label: itemLabel, value: businessName },
      { label: 'Date', value: bookingDateStr },
      { label: 'Time Slot', value: timeSlot }
    ];

    const customerDetails = [
      ...bookingDetails,
      { label: 'Total Amount', value: amountStr, style: 'color: #10b981; font-weight: 700;' }
    ];

    const providerDetails = [
      { label: 'Booking Number', value: `#${bookingNo}` },
      { label: 'Customer Name', value: customerName },
      { label: 'Date', value: bookingDateStr },
      { label: 'Time Slot', value: timeSlot },
      { label: 'Your Earnings', value: providerEarningsStr, style: 'color: #ea580c; font-weight: 700;' }
    ];

    let subject = '';
    let customerHtml = '';
    let providerHtml = '';
    let customerTitle = '';
    let customerMsg = '';
    let providerTitle = '';
    let providerMsg = '';
    let typeStr = 'general';

    switch (eventType) {
      case 'enquiry':
        subject = `New Service Enquiry #${bookingNo} - RentalMeet`;
        customerTitle = 'Service Enquiry Received';
        customerMsg = `Your enquiry for ${businessName} has been received. Enquiry No: #${bookingNo}`;
        providerTitle = 'New Service Enquiry';
        providerMsg = `You have received a new service enquiry for ${businessName}. Enquiry No: #${bookingNo}`;
        typeStr = 'booking_created';
        customerHtml = getHtmlTemplate(
          customerTitle,
          customerName,
          `Your enquiry for <strong>${businessName}</strong> has been received. The service vendor can review the enquiry and contact you for the next step.`,
          customerDetails
        );
        providerHtml = getHtmlTemplate(
          providerTitle,
          providerLabel,
          `You have received a new enquiry for your service <strong>${businessName}</strong>. Please review the customer details in your vendor dashboard.`,
          providerDetails
        );
        break;

      case 'created':
        subject = `New Booking Request #${bookingNo} - RentalMeet`;
        customerTitle = 'Booking Request Received';
        customerMsg = `Your booking request for ${businessName} has been received and is pending ${reviewerLabel} confirmation. Booking No: #${bookingNo}`;
        providerTitle = 'New Booking Request';
        providerMsg = `You have received a new booking request for ${businessName}. Booking No: #${bookingNo}`;
        typeStr = 'booking_created';
        customerHtml = getHtmlTemplate(
          customerTitle,
          customerName,
          `Your booking request for <strong>${businessName}</strong> has been received and is pending ${reviewerLabel} confirmation. We will notify you once it is reviewed.`,
          customerDetails
        );
        providerHtml = getHtmlTemplate(
          'New Booking Request Received',
          providerLabel,
          `You have received a new booking request for your ${itemType} <strong>${businessName}</strong>. Please log in to your dashboard to review this booking before the deadline.`,
          providerDetails
        );
        break;

      case 'confirmed':
        subject = `Booking Confirmed #${bookingNo} - RentalMeet`;
        customerTitle = 'Booking Confirmed 🎉';
        customerMsg = `Great news! Your booking request for ${businessName} has been confirmed. Booking No: #${bookingNo}`;
        providerTitle = 'Booking Confirmed Successfully';
        providerMsg = `You have successfully confirmed booking #${bookingNo} for ${businessName}.`;
        typeStr = 'booking_confirmed';
        customerHtml = getHtmlTemplate(
          customerTitle,
          customerName,
          `Great news! Your booking request for <strong>${businessName}</strong> has been confirmed.`,
          customerDetails
        );
        providerHtml = getHtmlTemplate(
          providerTitle,
          providerLabel,
          `You have successfully confirmed the booking <strong>#${bookingNo}</strong> for <strong>${businessName}</strong>.`,
          providerDetails
        );
        break;

      case 'completed':
        subject = `Booking Completed #${bookingNo} - RentalMeet`;
        customerTitle = 'Booking Completed';
        customerMsg = `Your booking #${bookingNo} for ${businessName} has been marked as completed.`;
        providerTitle = 'Booking Completed';
        providerMsg = `The booking #${bookingNo} for ${businessName} has been completed.`;
        typeStr = 'booking_completed';
        customerHtml = getHtmlTemplate(
          customerTitle,
          customerName,
          `Your booking <strong>#${bookingNo}</strong> for <strong>${businessName}</strong> has been marked as completed. Thank you for choosing RentalMeet.`,
          bookingDetails
        );
        providerHtml = getHtmlTemplate(
          providerTitle,
          providerLabel,
          `The booking <strong>#${bookingNo}</strong> for <strong>${businessName}</strong> has been marked as completed. Settlement will be processed as configured.`,
          providerDetails
        );
        break;

      case 'cancelled': {
        subject = `Booking Cancelled #${bookingNo} - RentalMeet`;
        const reasonStr = booking.cancellationReason || 'No reason specified';
        const refundText = booking.refundDetails?.refundAmount > 0
          ? `<br><br><span style="color: #10b981; font-weight: 600;">A refund of ₹${Number(booking.refundDetails.refundAmount || 0).toLocaleString('en-IN')} has been initiated to your original payment method.</span>`
          : '';
        customerTitle = 'Booking Cancelled';
        customerMsg = `Your booking for ${businessName} has been cancelled. Booking No: #${bookingNo}`;
        providerTitle = 'Booking Cancelled';
        providerMsg = `The booking #${bookingNo} for ${businessName} has been cancelled.`;
        typeStr = 'booking_cancelled';
        customerHtml = getHtmlTemplate(
          customerTitle,
          customerName,
          `We regret to inform you that your booking <strong>#${bookingNo}</strong> for <strong>${businessName}</strong> has been cancelled.<br><br><strong>Reason for cancellation:</strong> ${reasonStr}${refundText}`,
          bookingDetails
        );
        providerHtml = getHtmlTemplate(
          providerTitle,
          providerLabel,
          `The booking <strong>#${bookingNo}</strong> for your ${itemType} <strong>${businessName}</strong> has been cancelled.<br><br><strong>Reason for cancellation:</strong> ${reasonStr}`,
          bookingDetails
        );
        break;
      }

      case 'modified':
        subject = `Booking Modified #${bookingNo} - RentalMeet`;
        customerTitle = 'Booking Modified';
        customerMsg = `Your booking #${bookingNo} for ${businessName} has been updated.`;
        providerTitle = 'Booking Modified';
        providerMsg = `The booking #${bookingNo} for ${businessName} has been updated.`;
        typeStr = 'booking_modified';
        customerHtml = getHtmlTemplate(
          customerTitle,
          customerName,
          `Your booking <strong>#${bookingNo}</strong> for <strong>${businessName}</strong> has been updated.`,
          customerDetails
        );
        providerHtml = getHtmlTemplate(
          providerTitle,
          providerLabel,
          `The booking <strong>#${bookingNo}</strong> for <strong>${businessName}</strong> has been updated. Please review the latest details in your dashboard.`,
          providerDetails
        );
        break;

      case 'approve_soon':
        subject = `Booking Confirmation Deadline Extended #${bookingNo} - RentalMeet`;
        customerTitle = 'Confirmation Deadline Extended';
        customerMsg = `The confirmation window for booking #${bookingNo} has been extended by the ${reviewerLabel}.`;
        providerTitle = 'Confirmation Deadline Extended';
        providerMsg = `You extended the confirmation window for booking #${bookingNo}.`;
        typeStr = 'booking_approve_soon';
        customerHtml = getHtmlTemplate(
          customerTitle,
          customerName,
          `The ${reviewerLabel} needs more time. The confirmation window for your booking <strong>#${bookingNo}</strong> has been extended.`,
          customerDetails
        );
        providerHtml = getHtmlTemplate(
          providerTitle,
          providerLabel,
          `You extended the confirmation window for booking <strong>#${bookingNo}</strong> for <strong>${businessName}</strong>.`,
          providerDetails
        );
        break;

      default:
        return;
    }

    try {
      const Notification = require('../models/Notification');
      const notificationsToCreate = [];
      const custId = booking.customer?._id || booking.customer;
      const providerId = isServiceBooking
        ? (booking.vendor?._id || booking.vendor)
        : (booking.venue?.owner?._id || booking.venue?.owner);
      const customerLink = isServiceBooking ? '/customer/service-bookings' : '/customer/bookings';
      const providerLink = isServiceBooking ? '/vendor/bookings' : '/owner/bookings';

      if (custId) {
        notificationsToCreate.push({
          userId: custId,
          type: typeStr,
          title: customerTitle,
          body: customerMsg,
          data: { link: customerLink, bookingId: booking._id, bookingNumber: bookingNo }
        });
      }

      if (providerId) {
        notificationsToCreate.push({
          userId: providerId,
          type: typeStr,
          title: providerTitle,
          body: providerMsg,
          data: { link: providerLink, bookingId: booking._id, bookingNumber: bookingNo }
        });
      }

      if (notificationsToCreate.length > 0) {
        await Notification.insertMany(notificationsToCreate);
        console.log(`[NOTIFICATION] Created ${notificationsToCreate.length} DB notifications for booking #${bookingNo}`);
      }
    } catch (notifErr) {
      console.error('[NOTIFICATION] Failed to create DB notifications:', notifErr.message);
    }

    try {
      const emailPromises = [];
      if (customerEmail && customerHtml) {
        emailPromises.push(exports.sendEmail({ email: customerEmail, subject, html: customerHtml }));
      }
      if (providerEmail && providerHtml) {
        emailPromises.push(exports.sendEmail({ email: providerEmail, subject, html: providerHtml }));
      }

      if (emailPromises.length > 0) {
        await Promise.all(emailPromises);
        console.log(`[EMAIL] Sent ${eventType} booking notification emails for #${bookingNo}`);
      }
    } catch (emailErr) {
      console.error(`[EMAIL] Email delivery failed for booking #${bookingNo}:`, emailErr.message);
    }
  } catch (error) {
    console.error(`[EMAIL] Error in sendBookingEmail:`, error.message);
  }
};

exports.sendOtpVerificationEmail = async (email, name, otp) => {
  const otpHtml = `
    <div style="text-align: center; margin: 30px 0;">
      <div style="font-size: 28px; font-weight: 700; letter-spacing: 6px; background-color: #fff7ed; border: 1px solid #fed7aa; border-radius: 10px; padding: 14px 18px; display: inline-block; color: #ea580c; text-align: center; font-family: 'Segoe UI', Arial, sans-serif;">
        ${otp}
      </div>
      <p style="margin: 16px 0 0; color: #64748b; font-size: 13px;">This OTP is valid for 10 minutes. If you did not request this, please ignore this email.</p>
    </div>
  `;

  const html = getHtmlTemplate(
    'Verify Your RentalMeet Account',
    name || 'Customer',
    'Thank you for registering on RentalMeet. Use the OTP below to verify your email address.',
    null,
    otpHtml
  );

  await this.sendEmail({
    email,
    subject: 'RentalMeet Email Verification OTP',
    html
  });
};

exports.sendPasswordResetEmail = async (email, name, otp) => {
  const otpHtml = `
    <div style="text-align: center; margin: 30px 0;">
      <div style="font-size: 28px; font-weight: 700; letter-spacing: 6px; background-color: #fff7ed; border: 1px solid #fed7aa; border-radius: 10px; padding: 14px 18px; display: inline-block; color: #9a3412; text-align: center; font-family: 'Segoe UI', Arial, sans-serif;">
        ${otp}
      </div>
      <p style="margin: 16px 0 0; color: #64748b; font-size: 13px;">This OTP is valid for 10 minutes. If you did not request this, please ignore this email.</p>
    </div>
  `;

  const html = getHtmlTemplate(
    'Reset Your RentalMeet Password',
    name || 'User',
    'We received a request to reset your password. Use the OTP below to proceed with the password reset.',
    null,
    otpHtml
  );

  await this.sendEmail({
    email,
    subject: 'RentalMeet Password Reset OTP',
    html
  });
};

exports.sendVenueOwnerWelcomeCredentialsEmail = async ({
  ownerEmail,
  ownerName,
  venueName,
  ambassadorName,
  ambassadorPhone,
  loginEmail,
  temporaryPassword,
  isNewAccount
}) => {
  const baseUrl = process.env.FRONTEND_URL || 'https://rentalmeet.com';
  const loginUrl = `${baseUrl}/login?role=owner`;
  const websiteUrl = baseUrl;
  const playStoreUrl = 'https://play.google.com/store/apps/details?id=com.rentalmeetapp';
  const appStoreUrl = 'https://apps.apple.com/in/app/rentalmeet/id6785021879';
  const year = new Date().getFullYear();

  const bannerUrl = process.env.EMAIL_BANNER_URL || 'https://rentalmeet.s3.ap-south-1.amazonaws.com/public/email-assets/1791308539809-4f38d355-141f-4a7e-b655-5130dca67d65.png';

  const passwordDisplay = temporaryPassword || 'आपका मौजूदा पासवर्ड';

  const html = `
<!DOCTYPE html>
<html lang="hi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>बधाई हो! आपका वेन्यू अब RentalMeet पर लाइव है!</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans Devanagari', 'Mangal', Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 25px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 640px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.07); border: 1px solid #e2e8f0;">
          
          <!-- Brand Header Banner Image -->
          <tr>
            <td style="padding: 0; background-color: #ffffff; text-align: center; border-radius: 16px 16px 0 0; overflow: hidden;">
              <a href="${websiteUrl}" target="_blank" style="display: block; text-decoration: none;">
                <img 
                  src="${bannerUrl}" 
                  alt="RentalMeet - Book Your Premium Meeting Venues..! Find. Compare. Book." 
                  width="640" 
                  style="width: 100%; max-width: 640px; height: auto; display: block; border: 0; outline: none; margin: 0 auto;"
                />
              </a>
              <div style="background-color: #fff7ed; padding: 10px 18px; border-bottom: 1px solid #fed7aa; color: #ea580c; font-size: 13.5px; font-weight: 800; letter-spacing: 0.5px; text-align: center;">
                🎉 वेन्यू लाइव सूचना • Venue Owner Portal
              </div>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 32px 28px 24px 28px; text-align: left;">

              <h2 style="margin: 0 0 16px 0; font-size: 22px; font-weight: 800; color: #0f172a; line-height: 1.4;">
                🎉 बधाई हो! आपका वेन्यू अब RentalMeet पर लाइव है!
              </h2>

              <p style="margin: 0 0 14px 0; font-size: 16px; font-weight: 700; color: #ea580c;">
                प्रिय ${ownerName || 'Venue Owner'},
              </p>

              <p style="margin: 0 0 16px 0; font-size: 15px; color: #334155; line-height: 1.7;">
                हमें आपको यह बताते हुए बेहद खुशी हो रही है कि आपका शानदार वेन्यू <strong style="color: #0f172a; font-size: 16px;">"${venueName || 'Venue'}"</strong> अब <strong style="color: #ea580c;">RentalMeet</strong> प्लेटफॉर्म पर ग्राहकों को जानकारी (information) सुविधा देने की दृष्टि से लाइव कर दिया गया है।
              </p>

              <p style="margin: 0 0 24px 0; font-size: 15px; color: #334155; line-height: 1.7;">
                यदि आप अपने वेन्यू की विजिबिलिटी को और अधिक बढ़ाना चाहते हैं और सीधे <strong>RentalMeet</strong> के माध्यम से <strong>ऑनलाइन बुकिंग (Online Bookings)</strong> प्राप्त करना चाहते हैं, जिससे आपके वेन्यू की आय में ओर अधिक बढ़ोतरी हो, तो आज ही <strong>RentalMeet</strong> पर लॉगिन करके अपने वेन्यू की प्रोफाइल (Venue Profile) को कंप्लीट करें। प्रोफाइल कंप्लीट होने के बाद आपका वेन्यू <strong style="background-color: #dcfce7; color: #15803d; padding: 2px 8px; border-radius: 6px; border: 1px solid #86efac; font-size: 14px;">"Verified Category"</strong> में आ जाएगा।
              </p>

              <!-- RentalMeet Benefits Box -->
              <div style="background: linear-gradient(145deg, #f0fdf4 0%, #eafaf1 100%); border: 1.5px solid #86efac; border-radius: 14px; padding: 20px 22px; margin: 0 0 28px 0;">
                <div style="font-size: 16px; font-weight: 800; color: #166534; margin-bottom: 14px;">
                  ⭐ RentalMeet से जुड़ने के फायदे (सब कुछ बिल्कुल FREE):
                </div>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="padding: 6px 0; vertical-align: top; width: 20px; font-size: 15px; color: #16a34a;">•</td>
                    <td style="padding: 6px 0; font-size: 14px; color: #1f2937; line-height: 1.6;">
                      <strong style="color: #166534;">100% निशुल्क प्रोफाइल:</strong> आप अपनी वेन्यू प्रोफाइल को बिल्कुल फ्री (Free) में कंप्लीट कर सकते हैं।
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; vertical-align: top; width: 20px; font-size: 15px; color: #16a34a;">•</td>
                    <td style="padding: 6px 0; font-size: 14px; color: #1f2937; line-height: 1.6;">
                      <strong style="color: #166534;">कोई कमीशन नहीं:</strong> RentalMeet के माध्यम से होने वाली वेन्यू बुकिंग पर आपसे <strong style="color: #ea580c;">₹0 (कोई भी कमीशन)</strong> नहीं लिया जाएगा।
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; vertical-align: top; width: 20px; font-size: 15px; color: #16a34a;">•</td>
                    <td style="padding: 6px 0; font-size: 14px; color: #1f2937; line-height: 1.6;">
                      <strong style="color: #166534;">कोई मासिक सब्सक्रिप्शन नहीं:</strong> इस प्लेटफॉर्म का उपयोग करने के लिए आपको कोई भी मंथली सब्सक्रिप्शन या हिडन चार्ज नहीं देना है।
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; vertical-align: top; width: 20px; font-size: 15px; color: #16a34a;">•</td>
                    <td style="padding: 6px 0; font-size: 14px; color: #1f2937; line-height: 1.6;">
                      <strong style="color: #166534;">समर्पित डैशबोर्ड (Dedicated Dashboard):</strong> आपके वेन्यू को मैनेज करने के लिए एक <strong>एडवांस्ड डैशबोर्ड</strong> मिलेगा। जिससे कि आप आसानी से अपनी बुकिंग्स (Bookings), ग्राहक (Customers), वेन्यू डिटेल्स (Photos, Pricing, Amenities etc) और अपनी कमाई (Revenue) को ट्रैक और मैनेज कर सकते हैं।
                    </td>
                  </tr>
                </table>
              </div>

              <!-- Complete Profile & Credentials Intro -->
              <h3 style="margin: 0 0 8px 0; font-size: 17px; font-weight: 800; color: #0f172a;">
                🎯 अपनी प्रोफाइल अभी कंप्लीट करें:
              </h3>
              <p style="margin: 0 0 18px 0; font-size: 14px; color: #475569; line-height: 1.6;">
                इसके लिए आप <strong>RentalMeet</strong> वेबसाइट पर विजिट करें या <strong>Google Play Store / App Store</strong> से <strong>RentalMeet App</strong> डाउनलोड करें और नीचे दिए गए लॉगिन क्रेडेंशियल के माध्यम से अपने Venue Dashboard में लॉगिन करें:
              </p>

              <!-- Credentials Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background: linear-gradient(145deg, #fffbeb 0%, #fef3c7 100%); border: 2px solid #f59e0b; border-radius: 14px; margin: 0 0 20px 0; overflow: hidden; box-shadow: 0 2px 10px rgba(245, 158, 11, 0.12);">
                <tr>
                  <td style="padding: 22px 24px;">
                    <div style="font-size: 15px; font-weight: 800; color: #92400e; margin-bottom: 14px;">
                      🔐 आपके लॉगिन क्रेडेंशियल (Login Credentials)
                    </div>

                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size: 14px;">
                      <tr>
                        <td style="padding: 8px 0; color: #78350f; font-weight: 700; width: 140px; vertical-align: middle;">
                          • लॉगिन पोर्टल:
                        </td>
                        <td style="padding: 8px 0;">
                          <a href="${loginUrl}" target="_blank" style="color: #ea580c; font-weight: 800; font-size: 15px; text-decoration: underline;">
                            rentalmeet.com
                          </a>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; color: #78350f; font-weight: 700; vertical-align: middle;">
                          • लॉगिन ईमेल ID:
                        </td>
                        <td style="padding: 8px 0;">
                          <span style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; font-size: 15px; font-weight: 800; color: #0f172a; background-color: #ffffff; padding: 5px 12px; border-radius: 6px; border: 1px solid #fcd34d; display: inline-block;">
                            ${loginEmail}
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; color: #78350f; font-weight: 700; vertical-align: middle;">
                          • पासवर्ड:
                        </td>
                        <td style="padding: 8px 0;">
                          <span style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; font-size: 16px; font-weight: 900; color: #b45309; background-color: #ffffff; padding: 5px 14px; border-radius: 6px; border: 1.5px dashed #f59e0b; letter-spacing: 1px; display: inline-block;">
                            ${passwordDisplay}
                          </span>
                        </td>
                      </tr>
                    </table>

                    <!-- Note: Email only -->
                    <div style="margin-top: 16px; padding: 10px 14px; background-color: #ffffff; border-radius: 8px; border-left: 4px solid #ea580c;">
                      <p style="margin: 0; font-size: 12.5px; color: #9a3412; line-height: 1.5; font-weight: 600;">
                        ⚠️ (नोट: सुरक्षा कारणों से कृपया हमेशा अपनी रजिस्टर्ड ईमेल आईडी से ही साइन-इन करें। लॉगिन के लिए मोबाइल नंबर मान्य नहीं है।)
                      </p>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Main Login Action Button -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin: 20px 0 24px 0;">
                <tr>
                  <td align="center">
                    <a href="${loginUrl}" target="_blank" style="display: inline-block; background: linear-gradient(135deg, #ea580c 0%, #f97316 100%); color: #ffffff; font-weight: 800; font-size: 16px; padding: 14px 38px; border-radius: 12px; text-decoration: none; box-shadow: 0 4px 14px rgba(234, 88, 12, 0.35);">
                      🔑 लॉगिन करें और प्रोफाइल पूरी करें &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Support Assistance -->
              <div style="background-color: #f1f5f9; border-radius: 10px; padding: 14px 18px; margin: 0 0 22px 0;">
                <p style="margin: 0; font-size: 14px; color: #334155; line-height: 1.6;">
                  📞 <strong>यदि आपको वेन्यू प्रोफाइल कंप्लीट करने में कोई समस्या आती है</strong>, तो कृप्या आप हमारी ऑनबोर्डिंग टीम से Customer Care <strong><a href="tel:+919893072872" style="color: #ea580c; text-decoration: none; font-weight: 700;">98930-72872</a></strong> पर संपर्क कर सकते हैं।
                </p>
              </div>

              <!-- Motivational Tagline -->
              <div style="text-align: center; font-weight: 800; color: #ea580c; font-size: 15px; margin: 18px 0 24px 0; padding: 10px; background-color: #fff7ed; border-radius: 8px;">
                ✨ आज ही बिना किसी खर्च के आपके वेन्यू को वेरीफाइड करें और आपकी कमाई बढ़ाएं! ✨
              </div>

              <!-- Sign-off -->
              <p style="margin: 0 0 20px 0; font-size: 14.5px; color: #334155; line-height: 1.6;">
                धन्यवाद एवं शुभकामनाएँ,<br/>
                <strong style="color: #0f172a; font-size: 15px;">टीम RentalMeet</strong>
              </p>

            </td>
          </tr>

          <!-- Disclaimer Section -->
          <tr>
            <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px 24px 0 24px; text-align: left;">
              <div style="font-size: 12.5px; font-weight: 800; color: #64748b; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.5px;">
                📌 डिस्क्लेमर (Disclaimer):
              </div>
              <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.6; font-style: italic;">
                कृपया ध्यान दें कि RentalMeet पर आपके वेन्यू से संबंधित शुरुआती जानकारी और फोटोग्राफ सार्वजनिक रूप से उपलब्ध माध्यमों (जैसे गूगल) से केवल ग्राहकों को सूचना देने के उद्देश्य (Information Purpose) से लिए गए हैं। यदि आप इस जानकारी में कोई बदलाव करना चाहते हैं, इसे अपडेट करना चाहते हैं या प्लेटफॉर्म से हटाना चाहते हैं, तो कृपया ऊपर दिए गए क्रेडेंशियल से लॉगिन करके अपनी प्रोफाइल को अपडेट या डिलीट कर सकते है या हमारी सपोर्ट टीम से संपर्क करें।
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 0;">
              ${getRentalMeetEmailFooterHtml({ websiteUrl })}
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;

  try {
    await exports.sendEmail({
      email: ownerEmail,
      subject: `🎉 बधाई हो! आपका वेन्यू अब RentalMeet पर लाइव है!`,
      html
    });
    console.log(`[EMAIL] Sent Owner welcome & credentials email in Hindi to ${ownerEmail}`);
    return { success: true };
  } catch (err) {
    console.error(`[EMAIL] Failed to send owner credentials email to ${ownerEmail}:`, err.message);
    throw err;
  }
};

exports.sendVendorWelcomeCredentialsEmail = async ({
  vendorEmail,
  vendorName,
  serviceTitle,
  category,
  companyName,
  adminName,
  adminPhone,
  loginEmail,
  temporaryPassword,
  isNewAccount
}) => {
  const baseUrl = process.env.FRONTEND_URL || 'https://rentalmeet.com';
  const loginUrl = `${baseUrl}/login?role=vendor`;
  const websiteUrl = baseUrl;
  const playStoreUrl = 'https://play.google.com/store/apps/details?id=com.rentalmeetapp';
  const appStoreUrl = 'https://apps.apple.com/in/app/rentalmeet/id6785021879';
  const year = new Date().getFullYear();

  const bannerUrl = process.env.EMAIL_BANNER_URL || 'https://rentalmeet.s3.ap-south-1.amazonaws.com/public/email-assets/1791308539809-4f38d355-141f-4a7e-b655-5130dca67d65.png';

  const passwordDisplay = temporaryPassword || 'आपका मौजूदा पासवर्ड';

  const html = `
<!DOCTYPE html>
<html lang="hi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>बधाई हो! आपकी सर्विस अब RentalMeet पर लाइव है!</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans Devanagari', 'Mangal', Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 25px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 640px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.07); border: 1px solid #e2e8f0;">
          
          <!-- Brand Header Banner Image -->
          <tr>
            <td style="padding: 0; background-color: #ffffff; text-align: center; border-radius: 16px 16px 0 0; overflow: hidden;">
              <a href="${websiteUrl}" target="_blank" style="display: block; text-decoration: none;">
                <img 
                  src="${bannerUrl}" 
                  alt="RentalMeet - Book Your Premium Meeting Venues & Vendor Services" 
                  width="640" 
                  style="width: 100%; max-width: 640px; height: auto; display: block; border: 0; outline: none; margin: 0 auto;"
                />
              </a>
              <div style="background-color: #fff7ed; padding: 10px 18px; border-bottom: 1px solid #fed7aa; color: #ea580c; font-size: 13.5px; font-weight: 800; letter-spacing: 0.5px; text-align: center;">
                🎉 सर्विस लाइव सूचना • Vendor Partner Portal
              </div>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 32px 28px 24px 28px; text-align: left;">

              <h2 style="margin: 0 0 16px 0; font-size: 22px; font-weight: 800; color: #0f172a; line-height: 1.4;">
                🎉 बधाई हो! आपकी सर्विस अब RentalMeet पर लाइव है!
              </h2>

              <p style="margin: 0 0 14px 0; font-size: 16px; font-weight: 700; color: #ea580c;">
                प्रिय ${vendorName || companyName || 'वेंडर पार्टनर'},
              </p>

              <p style="margin: 0 0 16px 0; font-size: 15px; color: #334155; line-height: 1.7;">
                हमें आपको यह बताते हुए बेहद खुशी हो रही है कि आपकी सर्विस <strong style="color: #0f172a; font-size: 16px;">"${serviceTitle || 'वेंडर सर्विस'}"</strong> (${category || 'सर्विस'}) अब <strong style="color: #ea580c;">RentalMeet</strong> प्लेटफॉर्म पर लाइव और वेरीफाई कर दी गई है।
              </p>

              <p style="margin: 0 0 24px 0; font-size: 15px; color: #334155; line-height: 1.7;">
                यदि आप अपने बिजनेस की पहुंच को और अधिक बढ़ाना चाहते हैं और सीधे <strong>RentalMeet</strong> के माध्यम से ग्राहकों से <strong>ऑनलाइन बुकिंग व इन्क्वायरी (Online Orders & Bookings)</strong> प्राप्त करना चाहते हैं, जिससे आपके काम और आय में वृद्धि हो, तो आज ही <strong>RentalMeet</strong> पर लॉगिन करके अपने वेंडर डैशबोर्ड को मैनेज करें।
              </p>

              <!-- RentalMeet Benefits Box -->
              <div style="background: linear-gradient(145deg, #f0fdf4 0%, #eafaf1 100%); border: 1.5px solid #86efac; border-radius: 14px; padding: 20px 22px; margin: 0 0 28px 0;">
                <div style="font-size: 16px; font-weight: 800; color: #166534; margin-bottom: 14px;">
                  ⭐ RentalMeet वेंडर पार्टनर बनने के फायदे (सब कुछ बिल्कुल FREE):
                </div>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="padding: 6px 0; font-size: 14px; color: #1e293b;">
                      ✅ <strong>डायरेक्ट कस्टमर बुकिंग्स:</strong> बिना किसी ब्रोकर या बिचौलिए के सीधे क्लाइंट्स से जुड़ें।
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; font-size: 14px; color: #1e293b;">
                      ✅ <strong>24x7 ऑनलाइन उपस्थिति:</strong> आपकी सर्विस हमेशा ग्राहकों को दिखेगी।
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; font-size: 14px; color: #1e293b;">
                      ✅ <strong>जीरो रजिस्ट्रेशन चार्ज:</strong> वेंडर प्रोफाइल लिस्टिंग बिल्कुल फ्री है।
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; font-size: 14px; color: #1e293b;">
                      ✅ <strong>आसान डैशबोर्ड:</strong> बुकिंग और इन्क्वायरी एक जगह से ट्रैक करें।
                    </td>
                  </tr>
                </table>
              </div>

              <!-- Credentials Card Header -->
              <h3 style="margin: 0 0 8px 0; font-size: 18px; font-weight: 800; color: #0f172a;">
                🎯 अपने वेंडर डैशबोर्ड में लॉगिन करें:
              </h3>
              <p style="margin: 0 0 18px 0; font-size: 14px; color: #475569; line-height: 1.6;">
                नीचे दिए गए लॉगिन क्रेडेंशियल के माध्यम से <strong>RentalMeet</strong> पर लॉगिन करके अपने सर्विस डैशबोर्ड को एक्सेस करें:
              </p>

              <!-- Credentials Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background: linear-gradient(145deg, #fffbeb 0%, #fef3c7 100%); border: 2px solid #f59e0b; border-radius: 14px; margin: 0 0 20px 0; overflow: hidden; box-shadow: 0 2px 10px rgba(245, 158, 11, 0.12);">
                <tr>
                  <td style="padding: 22px 24px;">
                    <div style="font-size: 15px; font-weight: 800; color: #92400e; margin-bottom: 14px;">
                      🔐 आपके लॉगिन क्रेडेंशियल (Login Credentials)
                    </div>

                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size: 14px;">
                      <tr>
                        <td style="padding: 8px 0; color: #78350f; font-weight: 700; width: 140px; vertical-align: middle;">
                          • लॉगिन पोर्टल:
                        </td>
                        <td style="padding: 8px 0;">
                          <a href="${loginUrl}" target="_blank" style="color: #ea580c; font-weight: 800; font-size: 15px; text-decoration: underline;">
                            rentalmeet.com/login
                          </a>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; color: #78350f; font-weight: 700; vertical-align: middle;">
                          • लॉगिन ईमेल ID:
                        </td>
                        <td style="padding: 8px 0;">
                          <span style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; font-size: 15px; font-weight: 800; color: #0f172a; background-color: #ffffff; padding: 5px 12px; border-radius: 6px; border: 1px solid #fcd34d; display: inline-block;">
                            ${loginEmail}
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; color: #78350f; font-weight: 700; vertical-align: middle;">
                          • पासवर्ड:
                        </td>
                        <td style="padding: 8px 0;">
                          <span style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; font-size: 16px; font-weight: 900; color: #b45309; background-color: #ffffff; padding: 5px 14px; border-radius: 6px; border: 1.5px dashed #f59e0b; letter-spacing: 1px; display: inline-block;">
                            ${passwordDisplay}
                          </span>
                        </td>
                      </tr>
                    </table>

                    <!-- Note: Email only -->
                    <div style="margin-top: 16px; padding: 10px 14px; background-color: #ffffff; border-radius: 8px; border-left: 4px solid #ea580c;">
                      <p style="margin: 0; font-size: 12.5px; color: #9a3412; line-height: 1.5; font-weight: 600;">
                        ⚠️ (नोट: सुरक्षा कारणों से कृपया हमेशा अपनी रजिस्टर्ड ईमेल आईडी और इस पासवर्ड से लॉगिन करें। लॉगिन करने के बाद आप सेटिंग्स में जाकर अपना पासवर्ड कभी भी बदल सकते हैं।)
                      </p>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Main Login Action Button -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin: 20px 0 24px 0;">
                <tr>
                  <td align="center">
                    <a href="${loginUrl}" target="_blank" style="display: inline-block; background: linear-gradient(135deg, #ea580c 0%, #f97316 100%); color: #ffffff; font-weight: 800; font-size: 16px; padding: 14px 38px; border-radius: 12px; text-decoration: none; box-shadow: 0 4px 14px rgba(234, 88, 12, 0.35);">
                      🔑 लॉगिन करें और वेंडर डैशबोर्ड देखें &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Support Assistance -->
              <div style="background-color: #f1f5f9; border-radius: 10px; padding: 14px 18px; margin: 0 0 22px 0;">
                <p style="margin: 0; font-size: 14px; color: #334155; line-height: 1.6;">
                  📞 <strong>यदि आपको वेंडर प्रोफाइल या लॉगिन में कोई समस्या आती है</strong>, तो कृप्या आप हमारी सपोर्ट टीम से Customer Care <strong><a href="tel:+919893072872" style="color: #ea580c; text-decoration: none; font-weight: 700;">98930-72872</a></strong> पर संपर्क कर सकते हैं।
                </p>
              </div>

              <!-- Motivational Tagline -->
              <div style="text-align: center; font-weight: 800; color: #ea580c; font-size: 15px; margin: 18px 0 24px 0; padding: 10px; background-color: #fff7ed; border-radius: 8px;">
                ✨ RentalMeet के साथ जुड़कर अपने बिजनेस को नई ऊंचाइयों पर ले जाएं! ✨
              </div>

              <!-- Sign-off -->
              <p style="margin: 0 0 20px 0; font-size: 14.5px; color: #334155; line-height: 1.6;">
                धन्यवाद एवं शुभकामनाएँ,<br/>
                <strong style="color: #0f172a; font-size: 15px;">टीम RentalMeet</strong>
              </p>

            </td>
          </tr>

          <!-- Disclaimer Section -->
          <tr>
            <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px 24px 0 24px; text-align: left;">
              <div style="font-size: 12.5px; font-weight: 800; color: #64748b; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.5px;">
                📌 डिस्क्लेमर (Disclaimer):
              </div>
              <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.6; font-style: italic;">
                कृपया ध्यान दें कि RentalMeet पर आपकी सर्विस से संबंधित जानकारी एडमिन टीम द्वारा ऑनबोर्डिंग के समय दर्ज की गई है। यदि आप इस जानकारी में कोई बदलाव करना चाहते हैं या अपडेट करना चाहते हैं, तो कृपया ऊपर दिए गए क्रेडेंशियल से लॉगिन करके अपनी प्रोफाइल को कभी भी अपडेट कर सकते हैं या हमारी सपोर्ट टीम से संपर्क करें।
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 0;">
              ${getRentalMeetEmailFooterHtml({ websiteUrl })}
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;

  try {
    await exports.sendEmail({
      email: vendorEmail,
      subject: `🎉 बधाई हो! आपकी सर्विस "${serviceTitle || 'सर्विस'}" अब RentalMeet पर लाइव है!`,
      html
    });
    console.log(`[EMAIL] Sent Vendor welcome & credentials email to ${vendorEmail}`);
    return { success: true };
  } catch (err) {
    console.error(`[EMAIL] Failed to send vendor credentials email to ${vendorEmail}:`, err.message);
    throw err;
  }
};

// ============================================================================
// SUBSCRIPTION, SETTLEMENT, WITHDRAWAL, AMBASSADOR & REMINDER EMAILS
// ============================================================================

const safeFrontendBaseUrl = () => (process.env.FRONTEND_URL || 'https://rentalmeet.com').replace(/\/+$/, '');

exports.sendSubscriptionActivationEmail = async ({
  ownerEmail,
  ownerName,
  subscription,
  planName,
  venueNames = []
}) => {
  if (!ownerEmail || !subscription) return;
  try {
    const baseUrl = safeFrontendBaseUrl();
    const rawRef = subscription.subscriptionId || `SUB-${String(subscription._id || '').slice(-8).toUpperCase()}`;
    const invoiceNo = /^SUB-INV-/i.test(rawRef)
      ? rawRef
      : (/^SUB-/i.test(rawRef) ? rawRef.replace(/^SUB-/i, 'SUB-INV-') : `SUB-INV-${rawRef}`);
    const resolvedPlan = planName || String(subscription.plan || 'Pro').toUpperCase();
    const startStr = subscription.startDate ? formatDateIST(subscription.startDate) : 'Today';
    const expStr = subscription.expiryDate ? formatDateIST(subscription.expiryDate) : 'Lifetime';
    const baseAmt = Number(subscription.amount || 0);
    const gstAmt = Number(subscription.taxAmount ?? Math.round(baseAmt * 0.18));
    const totalAmt = Number(subscription.totalAmount ?? baseAmt + gstAmt);
    const venuesLine = venueNames.length > 0 ? venueNames.slice(0, 3).join(', ') : 'Your Listed Venues';

    const ctaHtml = `
      <div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:16px;margin:18px 0;text-align:center;">
        <div style="font-size:12px;font-weight:800;color:#92400E;text-transform:uppercase;letter-spacing:0.6px;">Trusted by RentalMeet Badge Unlocked</div>
        <div style="font-size:13px;color:#78350F;margin-top:6px;">Your Official A4 <strong>Trusted Partner Certificate</strong> (for display &amp; framing) and Tax Invoice are ready to download anytime.</div>
      </div>
      <div style="text-align:center;margin:24px 0;">
        <a href="${baseUrl}/owner/subscription?download=certificate" style="display:inline-block;background:linear-gradient(135deg,#D97706,#F59E0B);color:#FFFFFF;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:800;font-size:14px;margin:4px;">🏆 Download Trusted Certificate</a>
        <a href="${baseUrl}/owner/subscription" style="display:inline-block;background:#0F172A;color:#FFFFFF;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:700;font-size:14px;margin:4px;">View Tax Invoice</a>
      </div>`;

    const details = [
      { label: 'Subscription Invoice No.', value: invoiceNo },
      { label: 'Plan & Billing Cycle', value: `${resolvedPlan} (${subscription.billingCycle || 'monthly'})` },
      { label: 'Covered Venues', value: venuesLine },
      { label: 'Taxable Base (SAC 998314)', value: `₹${baseAmt.toLocaleString('en-IN')}` },
      { label: 'GST (18%)', value: `₹${gstAmt.toLocaleString('en-IN')}` },
      { label: 'Total Paid', value: `₹${totalAmt.toLocaleString('en-IN')}`, style: 'color:#15803D;font-weight:800;' },
      { label: 'Validity Period', value: `${startStr} – ${expStr}` }
    ];

    const html = getHtmlTemplate(
      'Subscription Activated — Trusted Partner',
      ownerName || 'Venue Owner',
      `Your <strong>${resolvedPlan}</strong> subscription on RentalMeet is now active! Your venues now carry the priority <strong>Trusted</strong> badge along with unlimited booking benefits.`,
      details,
      ctaHtml
    );

    await exports.sendEmail({
      email: ownerEmail,
      subject: `Subscription Activated (${resolvedPlan}) — Invoice ${invoiceNo} - RentalMeet`,
      html
    });
  } catch (err) {
    console.error('[EMAIL] Subscription activation email failed:', err.message);
  }
};

exports.sendSubscriptionExpiryReminderEmail = async ({
  ownerEmail,
  ownerName,
  subscription,
  daysLeft
}) => {
  if (!ownerEmail || !subscription) return;
  try {
    const baseUrl = safeFrontendBaseUrl();
    const expStr = subscription.expiryDate ? formatDateIST(subscription.expiryDate) : 'Soon';
    const isExpired = Number(daysLeft) <= 0;
    const planLabel = String(subscription.plan || 'Pro').toUpperCase();
    const urgencyText = isExpired
      ? `Your <strong>${planLabel}</strong> plan expired on <strong>${expStr}</strong>. Your account has reverted to the Free Starter tier (3 bookings/month) and the <strong>Trusted</strong> badge is paused until renewal.`
      : `Your <strong>${planLabel}</strong> subscription will expire in <strong>${daysLeft} day${daysLeft === 1 ? '' : 's'}</strong> (on <strong>${expStr}</strong>). Renew now to retain priority search ranking, unlimited bookings, and your Trusted Partner status.`;

    const ctaHtml = `
      <div style="text-align:center;margin:24px 0;">
        <a href="${baseUrl}/owner/subscription" style="display:inline-block;background:linear-gradient(135deg,#EA580C,#F97316);color:#FFFFFF;padding:13px 28px;border-radius:10px;text-decoration:none;font-weight:800;font-size:15px;">Renew Subscription Now →</a>
      </div>`;

    const html = getHtmlTemplate(
      isExpired ? 'Subscription Expired — Renew Now' : `Subscription Expiring in ${daysLeft} Day${daysLeft === 1 ? '' : 's'}`,
      ownerName || 'Venue Owner',
      urgencyText,
      [
        { label: 'Subscription ID', value: subscription.subscriptionId || 'N/A' },
        { label: 'Plan Tier', value: planLabel },
        { label: 'Expiry Date', value: expStr, style: 'color:#DC2626;font-weight:700;' },
        { label: 'AutoPay Status', value: subscription.autoRenew ? 'Enabled' : 'Manual Renewal' }
      ],
      ctaHtml
    );

    await exports.sendEmail({
      email: ownerEmail,
      subject: isExpired
        ? `Action Required: Your RentalMeet ${planLabel} Plan Has Expired`
        : `Reminder: Your RentalMeet ${planLabel} Plan Expires in ${daysLeft} Day${daysLeft === 1 ? '' : 's'}`,
      html
    });
  } catch (err) {
    console.error('[EMAIL] Subscription reminder email failed:', err.message);
  }
};

exports.sendSubscriptionAutopayCancelledEmail = async ({ ownerEmail, ownerName, subscription }) => {
  if (!ownerEmail || !subscription) return;
  try {
    const expStr = subscription.expiryDate ? new Date(subscription.expiryDate).toLocaleDateString('en-IN') : 'Billing Cycle End';
    const html = getHtmlTemplate(
      'AutoPay Mandate Cancelled',
      ownerName || 'Venue Owner',
      `Your automatic renewal mandate for <strong>${String(subscription.plan || '').toUpperCase()}</strong> has been disabled. You will not be charged automatically, and your active benefits remain valid until <strong>${expStr}</strong>.`,
      [
        { label: 'Subscription ID', value: subscription.subscriptionId || 'N/A' },
        { label: 'Active Until', value: expStr },
        { label: 'AutoPay Status', value: 'Cancelled' }
      ]
    );
    await exports.sendEmail({
      email: ownerEmail,
      subject: `AutoPay Cancelled (${subscription.subscriptionId || 'Plan'}) - RentalMeet`,
      html
    });
  } catch (err) {
    console.error('[EMAIL] AutoPay cancel email failed:', err.message);
  }
};

exports.sendWithdrawalStatusEmail = async ({ userEmail, userName, role = 'owner', withdrawal, eventType }) => {
  if (!userEmail || !withdrawal) return;
  try {
    const amtStr = `₹${Number(withdrawal.amount || 0).toLocaleString('en-IN')}`;
    const dest = withdrawal.bankSnapshot?.accountNumber
      ? `A/C ****${String(withdrawal.bankSnapshot.accountNumber).slice(-4)}`
      : (withdrawal.bankSnapshot?.upiId || 'Registered Account');

    const map = {
      requested: {
        title: 'Withdrawal Request Submitted',
        subject: `Withdrawal Request Received (${withdrawal.requestNumber}) - RentalMeet`,
        msg: `We have received your wallet withdrawal request of <strong>${amtStr}</strong>. Our finance team will review and process it shortly.`
      },
      approved: {
        title: 'Withdrawal Approved',
        subject: `Withdrawal Approved (${withdrawal.requestNumber}) - RentalMeet`,
        msg: `Your withdrawal request <strong>${withdrawal.requestNumber}</strong> for <strong>${amtStr}</strong> has been approved and queued for payout transfer.`
      },
      paid: {
        title: 'Withdrawal Paid / Settled',
        subject: `Payout Sent: ${amtStr} (${withdrawal.requestNumber}) - RentalMeet`,
        msg: `Great news! Your withdrawal request <strong>${withdrawal.requestNumber}</strong> of <strong>${amtStr}</strong> has been paid to your bank/UPI account.`
      },
      rejected: {
        title: 'Withdrawal Request Rejected',
        subject: `Withdrawal Rejected (${withdrawal.requestNumber}) - RentalMeet`,
        msg: `Your withdrawal request <strong>${withdrawal.requestNumber}</strong> for <strong>${amtStr}</strong> could not be processed and the amount has been restored to your withdrawable wallet balance.<br><br><strong>Reason:</strong> ${withdrawal.rejectionReason || 'Please verify your bank/UPI details and resubmit.'}`
      }
    };
    const cfg = map[eventType] || map.requested;

    const details = [
      { label: 'Request Number', value: withdrawal.requestNumber || 'N/A' },
      { label: 'Role', value: role === 'vendor' ? 'Service Vendor' : 'Venue Owner' },
      { label: 'Amount', value: amtStr, style: 'color:#15803D;font-weight:800;' },
      { label: 'Destination', value: dest },
      ...(withdrawal.transactionRef ? [{ label: 'UTR / Transaction Ref', value: withdrawal.transactionRef }] : [])
    ];

    await exports.sendEmail({
      email: userEmail,
      subject: cfg.subject,
      html: getHtmlTemplate(cfg.title, userName || 'Partner', cfg.msg, details)
    });
  } catch (err) {
    console.error('[EMAIL] Withdrawal status email failed:', err.message);
  }
};

exports.sendBookingSettlementEmail = async ({
  email,
  recipientName,
  roleLabel = 'Partner',
  booking,
  bookingType = 'venue',
  settlementAmount = 0,
  transactionId = '',
  status = 'settled',
  remarks = ''
}) => {
  if (!email || !booking) return;
  try {
    const isSuccess = status === 'settled';
    const amtStr = `₹${Number(settlementAmount || 0).toLocaleString('en-IN')}`;
    const bookingNo = booking.bookingNumber || 'N/A';

    const html = getHtmlTemplate(
      isSuccess ? 'Booking Payout Settled' : 'Booking Settlement Attention Needed',
      recipientName || roleLabel,
      isSuccess
        ? `Your payout settlement of <strong>${amtStr}</strong> for ${bookingType} booking <strong>#${bookingNo}</strong> has been processed.`
        : `Automatic settlement for ${bookingType} booking <strong>#${bookingNo}</strong> could not be completed. Please verify your bank details in your dashboard.<br><br><strong>Note:</strong> ${remarks || 'Incomplete bank details'}`,
      [
        { label: 'Booking Number', value: `#${bookingNo}` },
        { label: 'Payout Amount', value: amtStr, style: `color:${isSuccess ? '#15803D' : '#DC2626'};font-weight:800;` },
        { label: 'Settlement Status', value: isSuccess ? 'Settled' : 'Action Required' },
        ...(transactionId ? [{ label: 'Transaction Ref / UTR', value: transactionId }] : [])
      ]
    );

    await exports.sendEmail({
      email,
      subject: isSuccess
        ? `Settlement Processed: ${amtStr} for #${bookingNo} - RentalMeet`
        : `Settlement Failed for #${bookingNo} - RentalMeet`,
      html
    });
  } catch (err) {
    console.error('[EMAIL] Booking settlement email failed:', err.message);
  }
};

exports.sendAmbassadorStatusEmail = async ({ email, name, ambassadorId, status, level, badge, reason, isActive }) => {
  if (!email) return;
  try {
    const isBlocked = isActive === false;
    const isApproved = !isBlocked && status === 'approved';
    const title = isBlocked
      ? 'Ambassador Account Deactivated'
      : isApproved
      ? '🎉 Ambassador Application Approved!'
      : 'Ambassador Application Update';
    const msg = isBlocked
      ? `Your RentalMeet Ambassador account (${ambassadorId || ''}) has been deactivated.<br><br><strong>Reason:</strong> ${reason || 'Please contact partner support.'}`
      : isApproved
      ? `Congratulations! Your application to become a <strong>RentalMeet Venue Ambassador</strong> has been approved. Start onboarding venues and earning instant rewards + 25% booking profit share!`
      : `Your Ambassador application could not be approved at this time.<br><br><strong>Reason:</strong> ${reason || 'Incomplete details provided.'}`;

    const details = [
      ...(ambassadorId ? [{ label: 'Ambassador ID', value: ambassadorId }] : []),
      { label: 'Status', value: isBlocked ? 'Deactivated' : String(status || 'updated').toUpperCase() },
      ...(level ? [{ label: 'Tier / Level', value: level }] : []),
      ...(badge ? [{ label: 'Badge', value: badge }] : [])
    ];

    await exports.sendEmail({
      email,
      subject: `${title} - RentalMeet`,
      html: getHtmlTemplate(title, name || 'Ambassador Partner', msg, details)
    });
  } catch (err) {
    console.error('[EMAIL] Ambassador status email failed:', err.message);
  }
};

exports.sendAmbassadorStreakUnlockEmail = async ({ email, name, rewardType, bonusAmount, expiryDate }) => {
  if (!email) return;
  try {
    const expStr = expiryDate ? new Date(expiryDate).toLocaleDateString('en-IN') : '1 Year';
    const isProgram1 = rewardType === 'program_1_unlocked';
    const streakName = isProgram1
      ? 'Royalty Program 1 — 100 Venues Milestone'
      : (rewardType === 'monthly_champion' ? '30-Day Monthly Champion' : '7-Day Power Streak');
    const summaryText = isProgram1
      ? `Congratulations! You have achieved <strong>100 approved venues within 1 month</strong> under <strong>Royalty Program 1</strong>. You now earn <strong>25% of RentalMeet's platform fee</strong> on bookings at your listed venues for 1 full year from each venue's listing date!`
      : `Congratulations! You completed the <strong>${streakName}</strong> challenge. A bonus of <strong>₹${Number(bonusAmount || 0).toLocaleString('en-IN')}</strong> has been credited to your wallet and <strong>25% Booking Profit Share</strong> is now unlocked for 1 full year!`;
    const rows = isProgram1
      ? [
          { label: 'Program', value: 'Royalty Program 1 (100 Venues / Month)' },
          { label: 'Commission Unlocked', value: '25% of Platform Fee (1 Year / Venue)', style: 'color:#15803D;font-weight:800;' }
        ]
      : [
          { label: 'Milestone', value: streakName },
          { label: 'Cash Bonus Credited', value: `₹${Number(bonusAmount || 0).toLocaleString('en-IN')}`, style: 'color:#15803D;font-weight:800;' },
          { label: '25% Profit Share Valid Until', value: expStr }
        ];
    const html = getHtmlTemplate(
      `🏆 ${streakName} Unlocked!`,
      name || 'Ambassador Partner',
      summaryText,
      rows
    );

    await exports.sendEmail({
      email,
      subject: isProgram1 ? `🏆 25% Booking Commission Unlocked (Royalty Program 1) - RentalMeet` : `🏆 ${streakName} Bonus & 25% Royalty Unlocked! - RentalMeet`,
      html
    });
  } catch (err) {
    console.error('[EMAIL] Ambassador streak unlock email failed:', err.message);
  }
};

exports.sendAmbassadorPayoutStatusEmail = async ({ email, name, payout, eventType }) => {
  if (!email || !payout) return;
  try {
    const amtStr = `₹${Number(payout.amount || 0).toLocaleString('en-IN')}`;
    const map = {
      requested: {
        title: 'Ambassador Payout Request Submitted',
        subject: `Payout Request Received (${payout.payoutNumber}) - RentalMeet`,
        msg: `We have received your Ambassador wallet payout request <strong>${payout.payoutNumber}</strong> for <strong>${amtStr}</strong>.`
      },
      completed: {
        title: 'Ambassador Payout Paid',
        subject: `Ambassador Payout Sent: ${amtStr} (${payout.payoutNumber}) - RentalMeet`,
        msg: `Your payout request <strong>${payout.payoutNumber}</strong> for <strong>${amtStr}</strong> has been transferred via ${payout.payoutMethod || 'UPI'}.`
      },
      rejected: {
        title: 'Ambassador Payout Rejected (Wallet Refunded)',
        subject: `Payout Rejected (${payout.payoutNumber}) - RentalMeet`,
        msg: `Your payout request <strong>${payout.payoutNumber}</strong> for <strong>${amtStr}</strong> was rejected and credited back to your Ambassador wallet balance.<br><br><strong>Reason:</strong> ${payout.rejectionReason || 'Verification failed'}`
      }
    };
    const cfg = map[eventType] || map.requested;
    const details = [
      { label: 'Payout Number', value: payout.payoutNumber || 'N/A' },
      { label: 'Amount', value: amtStr, style: 'color:#15803D;font-weight:800;' },
      { label: 'Method', value: payout.payoutMethod || 'UPI' },
      ...(payout.transactionReference ? [{ label: 'UTR Reference', value: payout.transactionReference }] : [])
    ];
    await exports.sendEmail({ email, subject: cfg.subject, html: getHtmlTemplate(cfg.title, name || 'Ambassador', cfg.msg, details) });
  } catch (err) {
    console.error('[EMAIL] Ambassador payout email failed:', err.message);
  }
};

exports.sendServiceModerationEmail = async ({ vendorEmail, vendorName, serviceTitle, status, reason }) => {
  if (!vendorEmail) return;
  try {
    const isApproved = status === 'approved';
    const title = isApproved ? '🎉 Vendor Service Approved & Live!' : 'Vendor Service Status Update';
    const msg = isApproved
      ? `Congratulations! Your service <strong>${serviceTitle || 'Service'}</strong> has been approved and is now live for online bookings and enquiries on RentalMeet.`
      : `Your service <strong>${serviceTitle || 'Service'}</strong> status was updated to <strong>${String(status || '').toUpperCase()}</strong>.${reason ? `<br><br><strong>Reason:</strong> ${reason}` : ''}`;

    await exports.sendEmail({
      email: vendorEmail,
      subject: `${title} - RentalMeet`,
      html: getHtmlTemplate(title, vendorName || 'Vendor Partner', msg, [
        { label: 'Service', value: serviceTitle || 'Vendor Service' },
        { label: 'Status', value: String(status || '').toUpperCase() }
      ])
    });
  } catch (err) {
    console.error('[EMAIL] Service moderation email failed:', err.message);
  }
};

exports.sendOfflineBookingEmail = async ({ booking, venueName, eventType = 'created', paymentRecord = null }) => {
  const to = booking?.customerEmail;
  if (!to || !booking) return;
  try {
    const dateStr = booking.eventDate ? formatDateIST(booking.eventDate) : 'N/A';
    const paidAmt = (booking.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0) || Number(booking.advanceAmount || 0);
    const totalAmt = Number(booking.totalAmount || 0);
    const balanceDue = Math.max(0, totalAmt - paidAmt);

    const titles = {
      created: 'Venue Booking Confirmation & Receipt',
      payment: 'Payment Receipt Recorded',
      cancelled: 'Venue Booking Cancelled'
    };
    const msgs = {
      created: `Your venue booking at <strong>${venueName || booking.venueName || 'Venue'}</strong> has been recorded.`,
      payment: `Thank you! A payment of <strong>₹${Number(paymentRecord?.amount || 0).toLocaleString('en-IN')}</strong> (${paymentRecord?.paymentMode || 'Cash'}) has been recorded for your booking.`,
      cancelled: `Your offline booking <strong>#${booking.bookingId}</strong> at <strong>${venueName || booking.venueName || 'Venue'}</strong> has been cancelled.<br><br><strong>Reason:</strong> ${booking.cancellationReason || 'Cancelled by venue'}`
    };

    const details = [
      { label: 'Booking ID', value: booking.bookingId || 'N/A' },
      { label: 'Venue', value: venueName || booking.venueName || 'Venue' },
      { label: 'Event Date & Slot', value: `${dateStr} (${booking.eventSlot || 'Full Day'})` },
      { label: 'Total Booking Value', value: `₹${totalAmt.toLocaleString('en-IN')}` },
      { label: 'Total Paid', value: `₹${paidAmt.toLocaleString('en-IN')}`, style: 'color:#15803D;font-weight:700;' },
      ...(eventType !== 'cancelled' ? [{ label: 'Remaining Balance', value: `₹${balanceDue.toLocaleString('en-IN')}` }] : [])
    ];

    await exports.sendEmail({
      email: to,
      subject: `${titles[eventType] || titles.created} (#${booking.bookingId}) - RentalMeet`,
      html: getHtmlTemplate(titles[eventType] || titles.created, booking.customerName || 'Customer', msgs[eventType] || msgs.created, details)
    });
  } catch (err) {
    console.error('[EMAIL] Offline booking email failed:', err.message);
  }
};

exports.sendUpcomingEventReminderEmail = async ({ booking, bookingType = 'venue' }) => {
  if (!booking) return;
  try {
    const isSvc = bookingType === 'service';
    const customerEmail = booking.customer?.email || booking.customerDetails?.email || booking.customerInfo?.email;
    const providerEmail = isSvc ? booking.vendor?.email : booking.venue?.owner?.email;
    const bookingNo = booking.bookingNumber || 'N/A';
    const itemName = isSvc ? (booking.service?.title || booking.serviceSnapshot?.title || 'Service') : (booking.venue?.businessName || 'Venue');
    const dt = booking.bookingDate || booking.eventDate;
    const dateStr = dt ? new Date(dt).toLocaleDateString('en-IN') : 'Tomorrow';
    const slotStr = isSvc ? 'Scheduled Event Day' : `${booking.startTime || ''} - ${booking.endTime || ''}`;

    const promises = [];
    if (customerEmail) {
      promises.push(exports.sendEmail({
        email: customerEmail,
        subject: `Reminder: Your Event Tomorrow at ${itemName} (#${bookingNo}) - RentalMeet`,
        html: getHtmlTemplate(
          '⏰ Upcoming Event Reminder (24 Hours)',
          booking.customer?.name || booking.customerDetails?.name || 'Customer',
          `This is a friendly reminder that your booking <strong>#${bookingNo}</strong> for <strong>${itemName}</strong> is scheduled for tomorrow!`,
          [
            { label: 'Booking Number', value: `#${bookingNo}` },
            { label: isSvc ? 'Service' : 'Venue', value: itemName },
            { label: 'Event Date', value: dateStr },
            { label: 'Slot', value: slotStr }
          ]
        )
      }));
    }
    if (providerEmail) {
      promises.push(exports.sendEmail({
        email: providerEmail,
        subject: `Partner Reminder: Booking #${bookingNo} Tomorrow - RentalMeet`,
        html: getHtmlTemplate(
          '⏰ Upcoming Booking Tomorrow',
          isSvc ? 'Service Vendor' : 'Venue Owner',
          `Reminder: You have a confirmed booking <strong>#${bookingNo}</strong> for <strong>${itemName}</strong> scheduled for tomorrow. Please ensure everything is ready.`,
          [
            { label: 'Booking Number', value: `#${bookingNo}` },
            { label: 'Customer', value: booking.customer?.name || booking.customerDetails?.name || booking.customerInfo?.name || 'Guest' },
            { label: 'Event Date', value: dateStr },
            { label: 'Slot', value: slotStr }
          ]
        )
      }));
    }
    if (promises.length > 0) await Promise.all(promises);
  } catch (err) {
    console.error('[EMAIL] Upcoming event reminder email failed:', err.message);
  }
};
