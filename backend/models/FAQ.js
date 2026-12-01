const mongoose = require('mongoose');

const faqSchema = new mongoose.Schema({
  question: { type: String, required: true, trim: true },
  answer:   { type: String, required: true, trim: true },
  category: {
    type: String,
    enum: ['venue_seekers', 'venue_owners', 'general'],
    default: 'general'
  },
  order:    { type: Number, default: 0 },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

faqSchema.index({ isActive: 1, category: 1, order: 1 }, { name: 'idx_faqs_active_cat_order' });

module.exports = mongoose.model('FAQ', faqSchema);
