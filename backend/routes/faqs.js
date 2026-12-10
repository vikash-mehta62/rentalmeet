const express = require('express');
const router = express.Router();
const FAQ = require('../models/FAQ');
const { protect, authorize, checkPermission } = require('../middleware/auth');
const memoryCache = require('../utils/cache');

// Public: get all active FAQs
router.get('/', async (req, res) => {
  try {
    const cacheKey = `public:faqs:${req.query.category || 'all'}`;
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
      return res.json(cached);
    }

    const filter = { isActive: true };
    if (req.query.category) filter.category = req.query.category;
    const faqs = await FAQ.find(filter).sort('order createdAt').lean();
    const payload = { success: true, faqs };
    memoryCache.set(cacheKey, payload, 300);
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json(payload);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: get all FAQs (including inactive)
router.get('/admin/all', protect, authorize('admin'), checkPermission('faqs'), async (req, res) => {
  try {
    const faqs = await FAQ.find().sort('order createdAt').lean();
    res.json({ success: true, faqs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: create FAQ
router.post('/', protect, authorize('admin'), checkPermission('faqs'), async (req, res) => {
  try {
    const { question, answer, category, order } = req.body;
    if (!question || !answer) return res.status(400).json({ success: false, message: 'Question and answer required' });
    const faq = await FAQ.create({ question, answer, category: category || 'general', order: order || 0 });
    memoryCache.delByPrefix('public:faqs:');
    res.status(201).json({ success: true, faq });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: update FAQ
router.put('/:id', protect, authorize('admin'), checkPermission('faqs'), async (req, res) => {
  try {
    const faq = await FAQ.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!faq) return res.status(404).json({ success: false, message: 'FAQ not found' });
    memoryCache.delByPrefix('public:faqs:');
    res.json({ success: true, faq });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: delete FAQ
router.delete('/:id', protect, authorize('admin'), checkPermission('faqs'), async (req, res) => {
  try {
    await FAQ.findByIdAndDelete(req.params.id);
    memoryCache.delByPrefix('public:faqs:');
    res.json({ success: true, message: 'FAQ deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
