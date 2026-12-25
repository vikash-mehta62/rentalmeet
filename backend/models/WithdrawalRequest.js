const mongoose = require('mongoose');

const withdrawalRequestSchema = new mongoose.Schema(
  {
    requestNumber: {
      type: String,
      unique: true,
      index: true
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    role: {
      type: String,
      enum: ['owner', 'vendor'],
      default: 'owner',
      index: true
    },
    amount: {
      type: Number,
      required: true,
      min: 1
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'paid', 'rejected'],
      default: 'pending',
      index: true
    },
    bankSnapshot: {
      accountHolderName: { type: String, default: '' },
      accountNumber: { type: String, default: '' },
      ifsc: { type: String, default: '' },
      bankName: { type: String, default: '' },
      accountType: { type: String, enum: ['Savings', 'Current', ''], default: '' },
      branchName: { type: String, default: '' },
      upiId: { type: String, default: '' }
    },
    transactionRef: {
      type: String,
      default: ''
    },
    adminNote: {
      type: String,
      default: ''
    },
    rejectionReason: {
      type: String,
      default: ''
    },
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    processedAt: {
      type: Date,
      default: null
    },
    idempotencyKey: { type: String, default: '', index: true },
    payoutWorkflowStatus: {
      type: String,
      enum: ['created', 'provider_pending', 'disbursed', 'failed', 'manual_review'],
      default: 'created'
    },
    requiresSecondaryApproval: { type: Boolean, default: false },
    secondaryApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    secondaryApprovedAt: { type: Date, default: null },
    isOnHold: { type: Boolean, default: false },
    holdReason: { type: String, default: '' },
    offsetAmount: { type: Number, default: 0, min: 0 }
  },
  { timestamps: true }
);

withdrawalRequestSchema.pre('save', function (next) {
  if (!this.requestNumber) {
    const yr = new Date().getFullYear();
    this.requestNumber = `RM-WD-${yr}-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 90)}`;
  }
  next();
});

module.exports = mongoose.model('WithdrawalRequest', withdrawalRequestSchema);
