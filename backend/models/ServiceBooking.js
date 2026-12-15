const mongoose = require('mongoose');

const serviceBookingSchema = new mongoose.Schema({
  service:  { type: mongoose.Schema.Types.ObjectId, ref: 'VendorService', required: true },
  vendor:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // null if guest

  quotationNumber: { type: String }, // legacy
  bookingNumber:   { type: String },
  eventDate: { type: Date, required: true },

  // Customer snapshot
  customerInfo: {
    name:       String,
    email:      String,
    phone:      String,
    company:    String,
    gstNumber:  String,  // Customer GST number
    eventName:  String,
    notes:      String,
  },

  // Service snapshot (includes vendor details)
  serviceSnapshot: {
    title:       String,
    category:    String,
    companyName: String,
    city:        String,
    state:       String,
    gstNumber:   String,  // Vendor GST number
  },

  // Selected items
  items: [{
    name:     String,
    price:    Number,
    unit:     String,
    quantity: Number,
    amount:   Number,
  }],

  // Price breakdown
  pricing: {
    subtotal:             Number,
    serviceCGST:          Number,
    serviceSGST:          Number,
    cgstPct:              Number,
    sgstPct:              Number,
    platformFeeType:      { type: String, enum: ['percentage', 'fixed'], default: 'percentage' },
    platformFeeValue:     Number,
    platformFeePct:       Number,
    platformFee:          Number,
    platformFeeCGST:      Number,
    platformFeeSGST:      Number,
    platformFeeGST:       Number,
    platformFeeSlabLabel: String,
    vendorFeeType:        { type: String, enum: ['percentage', 'fixed'], default: 'percentage' },
    vendorFeeValue:       Number,
    vendorPlatformFee:    { type: Number, default: 0 },
    vendorPlatformFeeGST: { type: Number, default: 0 },
    vendorFeeSlabLabel:   String,
    total:                Number,
  },

  status: { type: String, enum: ['enquiry', 'pending', 'confirmed', 'cancelled', 'completed'], default: 'enquiry' },
  paymentStatus: { type: String, enum: ['pending', 'paid', 'failed', 'refunded'], default: 'pending' },
  paymentDetails: { razorpay_order_id: String, razorpay_payment_id: String, razorpay_signature: String, paidAt: Date },
  amount: Number,
  coupon: { 
    couponId: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon' }, 
    code: String, 
    discountAmount: Number,
    isVendorSponsored: { type: Boolean, default: false }
  },
  downloadedAt: Date,

  cancellationReason: String,
  cancelledBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  cancelledByRole: {
    type: String,
    enum: ['customer', 'owner', 'vendor', 'admin', 'system'],
    default: null
  },
  cancellationType: {
    type: String,
    enum: ['auto', 'manual'],
    default: 'manual'
  },
  reminder24hSent: {
    type: Boolean,
    default: false
  },
  confirmationDeadline: {
    type: Date
  },
  refundDetails: {
    refundId: String,
    refundAmount: Number,
    refundStatus: { type: String, enum: ['pending', 'processed', 'failed'] },
    refundedAt: Date,
    refundReason: String
  },
  // Wallet & Payout Settlement tracking
  walletStatus: {
    type: String,
    enum: ['pending', 'credited', 'withdrawn'],
    default: 'pending',
    index: true
  },
  walletCreditedAt: {
    type: Date
  },
  settlementStatus: {
    type: String,
    enum: ['unsettled', 'settled', 'failed'],
    default: 'unsettled',
    index: true
  },
  settlementDetails: {
    transactionId: String,   // Payout reference (Razorpay / Manual UTN)
    settledAt: Date,
    amount: Number,
    remarks: String,         // Success details or Failure reason
    settlementMethod: {
      type: String,
      enum: ['automatic', 'manual'],
      default: 'automatic'
    }
  },
}, { timestamps: true });

// Auto-generate separate booking and quotation numbers
serviceBookingSchema.pre('save', async function(next) {
  if (this.isNew) {
    try {
      const Counter = require('./Counter');
      const year = new Date().getFullYear();
      if (!this.bookingNumber) {
        const bookingSeq = await Counter.getNextSequence(`service_booking_order_${year}`);
        this.bookingNumber = `SVC-ORD-${year}-${String(bookingSeq).padStart(4, '0')}`;
      }
      if (!this.quotationNumber) {
        const quotationSeq = await Counter.getNextSequence(`service_booking_quote_${year}`);
        this.quotationNumber = `SVC-QTN-${year}-${String(quotationSeq).padStart(6, '0')}`;
      }
    } catch (e) {
      const year = new Date().getFullYear();
      if (!this.bookingNumber) this.bookingNumber = `SVC-ORD-${year}-${Date.now().toString().slice(-6)}`;
      if (!this.quotationNumber) this.quotationNumber = `SVC-QTN-${year}-${Date.now().toString().slice(-6)}`;
    }
  }
  next();
});

// Performance Indexes
serviceBookingSchema.index({ vendor: 1, createdAt: -1 }, { name: 'idx_svc_bookings_vendor_created' });
serviceBookingSchema.index({ customer: 1, createdAt: -1 }, { name: 'idx_svc_bookings_customer_created' });
serviceBookingSchema.index({ service: 1, status: 1, bookingDate: 1 }, { name: 'idx_svc_bookings_service_status_date' });
serviceBookingSchema.index({ status: 1, createdAt: -1 }, { name: 'idx_svc_bookings_status_created' });

module.exports = mongoose.model('ServiceBooking', serviceBookingSchema);
