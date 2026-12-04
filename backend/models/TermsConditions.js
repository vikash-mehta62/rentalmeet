const mongoose = require('mongoose');

const termsConditionsSchema = new mongoose.Schema({
  bookingTerms: [{
    point: { type: String, required: true },
    order: { type: Number, required: true }
  }],
  cancellationPolicy: {
    type: String,
    default: 'Full refund if cancelled 48 hours before booking date, 50% refund if cancelled 24 hours before, no refund for same-day cancellations.'
  },
  paymentTerms: {
    type: String,
    default: 'Payment to be made after venue owner confirmation through RentalMeet platform.'
  },
  quotationValidity: {
    type: Number,
    default: 7
  },
  venueOnboardingTerms: {
    type: String,
    default: `RentalMeet Venue Owner Agreement

1. Commission Agreement
• I agree to pay RentalMeet platform service fee on all confirmed bookings
• Platform fee will be deducted before payout
• Payouts processed within 24-48 hours after event completion

2. Venue Standards
• Maintain venue as described in listing
• Provide all promised amenities and facilities
• Ensure venue is clean and ready before each booking

3. Booking Management
• Respond to booking requests within 2 hours
• Honor confirmed bookings
• Update calendar regularly

4. Legal Compliance
• Have all necessary permits and licenses
• Comply with fire safety and building regulations
• Maintain adequate insurance coverage`
  },
  vendorOnboardingTerms: {
    type: String,
    default: `RentalMeet Vendor Service Agreement

1. Platform Fee & Payouts
• I/We agree to pay RentalMeet platform fee as per the applicable policy on all confirmed bookings made through the platform.
• Platform fee will be deducted before payout. Payouts for services booked through the platform will follow standard billing cycles and wallet withdrawal rules.

2. Information Accuracy
• I confirm that all information provided during registration — including business details, portfolio, pricing, documents, and bank details — is accurate, truthful, and up to date.
• Providing false or misleading information may lead to immediate suspension or termination of my vendor account.

3. Service Quality Standards
• I will maintain the quality standards as represented in my portfolio and service listing.
• I will ensure that the services delivered match the description provided on the platform.

4. Booking Commitments
• I will respond to booking inquiries within 2 hours of receiving them.
• I will honor all confirmed bookings and provide services as promised to the customer.
• Cancellation of confirmed bookings without valid reason may result in penalties or account suspension.

5. Legal Compliance
• I have all necessary licenses, permits, and registrations required to operate my business legally.
• I will comply with all applicable local, state, and national laws and regulations.

6. Platform Role & Communications
• I understand that RentalMeet acts as a platform for lead generation and booking facilitation only.
• I agree to receive booking notifications, updates, and communications from RentalMeet via email, SMS, and WhatsApp.

7. Account Termination
• RentalMeet reserves the right to suspend or terminate a vendor account in case of policy violations, fraudulent activity, or repeated customer complaints.`
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, { timestamps: true });

module.exports = mongoose.model('TermsConditions', termsConditionsSchema);
