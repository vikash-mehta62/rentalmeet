const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema(
  {
    head: {
      type: String,
      required: true,
      trim: true
    },
    subHead: {
      type: String,
      trim: true,
      default: ''
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExpenseVendor',
      default: null
    },
    vendorName: {
      type: String,
      trim: true,
      default: ''
    },
    paymentMode: {
      type: String,
      enum: ['UPI', 'Bank Transfer', 'Cash', 'Card', 'Cheque', 'Other'],
      default: 'UPI'
    },
    invoiceNo: {
      type: String,
      trim: true,
      default: ''
    },
    referenceNo: {
      type: String,
      trim: true,
      default: ''
    },
    gstAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    tdsDeducted: {
      type: Number,
      default: 0,
      min: 0
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    remark: {
      type: String,
      trim: true,
      default: ''
    },
    expenseDate: {
      type: Date,
      default: Date.now
    },
    attachmentUrl: {
      type: String,
      trim: true,
      default: ''
    },
    approvalStatus: {
      type: String,
      enum: ['approved', 'pending', 'rejected'],
      default: 'approved',
      index: true
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    approvedAt: {
      type: Date,
      default: null
    },
    isRecurring: {
      type: Boolean,
      default: false
    },
    recurringFrequency: {
      type: String,
      enum: ['', 'monthly', 'quarterly', 'yearly'],
      default: ''
    },
    nextRunDate: {
      type: Date,
      default: null
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Expense', expenseSchema);
