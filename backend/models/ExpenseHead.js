const mongoose = require('mongoose');

const expenseHeadSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    subHeads: [{ type: String, trim: true }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('ExpenseHead', expenseHeadSchema);
