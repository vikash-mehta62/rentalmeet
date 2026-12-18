const VenueType = require('../models/VenueType');
const memoryCache = require('../utils/cache');
const { normalizeKeywords, cascadeVenueTypeRename, syncAllVenuesWithMasterVenueTypes } = require('../utils/venueTypeHelper');

// @desc    Get all venue types
// @route   GET /api/venue-types
exports.getVenueTypes = async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const cached = memoryCache.get('public:venue-types');
    if (cached) {
      res.set('X-Cache', 'HIT');
      return res.json(cached);
    }

    const venueTypes = await VenueType.find({ isActive: true }).sort({ order: 1, name: 1 }).lean();
    const payload = {
      success: true,
      count: venueTypes.length,
      venueTypes
    };
    memoryCache.set('public:venue-types', payload, 300);
    res.set('X-Cache', 'MISS');
    res.json(payload);
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get all venue types (Admin - including inactive)
// @route   GET /api/venue-types/admin
exports.getAllVenueTypes = async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const venueTypes = await VenueType.find().sort({ order: 1, name: 1 }).lean();
    
    res.json({
      success: true,
      count: venueTypes.length,
      venueTypes
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Create venue type
// @route   POST /api/admin/venue-types
exports.createVenueType = async (req, res) => {
  try {
    const { name, code, description, icon, order, keywords } = req.body;
    
    // Validate code
    if (!code || code.length !== 2) {
      return res.status(400).json({
        success: false,
        message: 'Code must be exactly 2 characters'
      });
    }
    
    // Check if venue type already exists
    const existingType = await VenueType.findOne({ 
      $or: [
        { name: { $regex: new RegExp(`^${name}$`, 'i') } },
        { code: code.toUpperCase() }
      ]
    });
    
    if (existingType) {
      return res.status(400).json({
        success: false,
        message: existingType.code === code.toUpperCase() 
          ? 'Code already exists' 
          : 'Venue type name already exists'
      });
    }
    
    const parsedOrder = Number(order);
    const venueType = await VenueType.create({
      name,
      code: code.toUpperCase(),
      description,
      keywords: normalizeKeywords(keywords),
      icon: icon || '🏢',
      order: Number.isFinite(parsedOrder) ? parsedOrder : 0
    });
    memoryCache.del('public:venue-types');
    memoryCache.delByPrefix('venues:');
    
    res.status(201).json({
      success: true,
      message: 'Venue type created successfully',
      venueType
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update venue type
// @route   PUT /api/admin/venue-types/:id
exports.updateVenueType = async (req, res) => {
  try {
    const { name, code, description, icon, order, isActive, keywords } = req.body;
    
    // If code is being updated, validate it
    if (code && code.length !== 2) {
      return res.status(400).json({
        success: false,
        message: 'Code must be exactly 2 characters'
      });
    }

    const existingType = await VenueType.findById(req.params.id);
    if (!existingType) {
      return res.status(404).json({
        success: false,
        message: 'Venue type not found'
      });
    }
    const previousName = existingType.name;
    
    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (icon !== undefined) updateData.icon = icon;
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);
    if (order !== undefined && order !== null && order !== '') {
      const parsedOrder = Number(order);
      if (Number.isFinite(parsedOrder)) {
        updateData.order = parsedOrder;
      }
    }
    if (keywords !== undefined) {
      updateData.keywords = normalizeKeywords(keywords);
    }
    if (code) {
      updateData.code = code.toUpperCase();
    }
    
    const venueType = await VenueType.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    );

    const syncedVenues = await cascadeVenueTypeRename(venueType, previousName);

    memoryCache.del('public:venue-types');
    memoryCache.delByPrefix('venues:');
    
    res.json({
      success: true,
      message: syncedVenues > 0
        ? `Venue type updated and synced across ${syncedVenues} venue(s)`
        : 'Venue type updated successfully',
      syncedVenues,
      venueType
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Bulk reorder venue types sequence
// @route   PUT /api/venue-types/admin/reorder
exports.reorderVenueTypes = async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No sequence items provided'
      });
    }

    const bulkOps = [];
    for (const item of items) {
      const id = item?.id || item?._id;
      const parsedOrder = Number(item?.order);
      if (!id || !Number.isFinite(parsedOrder) || parsedOrder < 0) continue;
      bulkOps.push({
        updateOne: {
          filter: { _id: id },
          update: { $set: { order: Math.floor(parsedOrder) } }
        }
      });
    }

    if (bulkOps.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid sequence numbers to update'
      });
    }

    await VenueType.bulkWrite(bulkOps);
    memoryCache.del('public:venue-types');
    memoryCache.delByPrefix('venues:');

    const venueTypes = await VenueType.find().sort({ order: 1, name: 1 }).lean();
    res.json({
      success: true,
      message: 'Venue category order updated successfully',
      venueTypes
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Delete venue type
// @route   DELETE /api/venue-types/admin/:id
exports.deleteVenueType = async (req, res) => {
  try {
    const venueType = await VenueType.findByIdAndDelete(req.params.id);
    if (!venueType) {
      return res.status(404).json({
        success: false,
        message: 'Venue type not found'
      });
    }
    memoryCache.del('public:venue-types');
    memoryCache.delByPrefix('venues:');
    
    res.json({
      success: true,
      message: 'Venue type deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Seed default venue types
// @route   POST /api/admin/venue-types/seed
exports.seedVenueTypes = async (req, res) => {
  try {
    const defaultTypes = [
      { name: 'Meeting Hall', code: 'MH', description: 'Professional meeting halls for corporate events', icon: '🏢', order: 1 },
      { name: 'Farm House', code: 'FH', description: 'Spacious farmhouses for outdoor events', icon: '🏡', order: 2 },
      { name: 'Conference Hall', code: 'CH', description: 'Large spaces for conferences and seminars', icon: '🏛️', order: 3 },
      { name: 'Govt. Auditorium Hall', code: 'GA', description: 'Government auditoriums for official events', icon: '🏛️', order: 4 },
      { name: 'Hotel', code: 'HT', description: 'Hotel venues with premium facilities', icon: '🏨', order: 5 },
      { name: 'Private Auditorium Hall', code: 'PA', description: 'Private auditoriums for exclusive events', icon: '🎭', order: 6 },
      { name: 'Restaurant', code: 'RS', description: 'Restaurant spaces for dining events', icon: '🍽️', order: 7 },
      { name: 'School Auditorium Hall', code: 'SA', description: 'School auditoriums for educational events', icon: '🏫', order: 8 },
      { name: 'Function Hall', code: 'FN', description: 'Multi-purpose function halls', icon: '🎪', order: 9 },
      { name: 'College Auditorium Hall', code: 'CA', description: 'College auditoriums for academic events', icon: '🎓', order: 10 },
      { name: 'Open Lawn', code: 'OL', description: 'Open lawn spaces for outdoor gatherings', icon: '🌳', order: 11 },
      { name: 'Co-Work Space', code: 'CW', description: 'Flexible co-working spaces', icon: '💻', order: 12 },
      { name: 'Banquet Hall', code: 'BH', description: 'Elegant banquet halls for celebrations', icon: '🎉', order: 13 },
      { name: 'Guest House', code: 'GH', description: 'Guest houses with event facilities', icon: '🏠', order: 14 },
      { name: 'Training Center', code: 'TC', description: 'Equipped training centers for workshops', icon: '📚', order: 15 },
      { name: 'Marriage Garden', code: 'MG', description: 'Beautiful gardens for weddings', icon: '💒', order: 16 }
    ];
    
    const createdTypes = [];
    for (const type of defaultTypes) {
      const existing = await VenueType.findOne({ 
        $or: [
          { name: type.name },
          { code: type.code }
        ]
      });
      if (!existing) {
        const created = await VenueType.create(type);
        createdTypes.push(created);
      }
    }
    
    res.json({
      success: true,
      message: `${createdTypes.length} venue types seeded successfully`,
      venueTypes: createdTypes
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Sync all venue documents with current master VenueType names
// @route   POST /api/venue-types/admin/sync-venues
exports.syncVenueNames = async (req, res) => {
  try {
    const dryRun = String(req.query.dryRun || '').toLowerCase() === 'true';
    const result = await syncAllVenuesWithMasterVenueTypes({ dryRun });
    if (!dryRun) {
      memoryCache.del('public:venue-types');
      memoryCache.delByPrefix('venues:');
    }
    res.json({
      success: true,
      message: dryRun
        ? `Dry run: ${result.updatedCount} of ${result.totalChecked} venues need sync`
        : `Synced ${result.updatedCount} venue(s) with master venue types`,
      ...result
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
