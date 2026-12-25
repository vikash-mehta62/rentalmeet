const mongoose = require('mongoose');

const expenseBudgetSchema = new mongoose.Schema(
  {
    monthKey: {
      type: String,
      required: true, // e.g., "2026-12"
      index: true
    },
    head: {
      type: String,
      required: true,
      trim: true
    },
    budgetAmount: {
      type: Number,
      required: true,
      min: 0
    },
    notes: {
      type: String,
      default: ''
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  { timestamps: true }
);

expenseBudgetSchema.index({ monthKey: 1, head: 1 }, { unique: true });

module.exports = mongoose.model('ExpenseBudget', expenseBudgetSchema);
