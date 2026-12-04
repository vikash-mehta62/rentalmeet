const VenueType = require('../models/VenueType');
const Venue = require('../models/Venue');

/**
 * Normalize keywords input (comma/newline string or array) into a clean unique string array.
 */
const normalizeKeywords = (input) => {
  if (!input) return [];
  const rawList = Array.isArray(input)
    ? input
    : String(input).split(/[,\n]+/);

  const seen = new Set();
  const result = [];
  for (const item of rawList) {
    const cleaned = String(item || '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
};

/**
 * Resolve incoming venueType names and/or venueTypeIds against VenueType collection.
 * Returns { venueType: [String], venueTypeIds: [ObjectId] } keeping exact canonical order.
 */
const resolveVenueTypes = async ({ venueType, venueTypeIds } = {}) => {
  const inputIds = Array.isArray(venueTypeIds) ? venueTypeIds.filter(Boolean) : [];
  const inputNames = Array.isArray(venueType)
    ? venueType.map(n => String(n || '').trim()).filter(Boolean)
    : (typeof venueType === 'string' && venueType.trim() ? [venueType.trim()] : []);

  if (inputIds.length === 0 && inputNames.length === 0) {
    return null;
  }

  const allTypes = await VenueType.find({}).lean();
  const byId = new Map(allTypes.map(t => [String(t._id), t]));
  const byNameLower = new Map(allTypes.map(t => [String(t.name || '').trim().toLowerCase(), t]));

  const resolvedNames = [];
  const resolvedIds = [];
  const seenNames = new Set();
  const seenIds = new Set();

  for (const id of inputIds) {
    const match = byId.get(String(id));
    if (match) {
      const idStr = String(match._id);
      if (!seenIds.has(idStr)) {
        seenIds.add(idStr);
        resolvedIds.push(match._id);
      }
      const lower = match.name.toLowerCase();
      if (!seenNames.has(lower)) {
        seenNames.add(lower);
        resolvedNames.push(match.name);
      }
    }
  }

  for (const name of inputNames) {
    const match = byNameLower.get(name.toLowerCase());
    if (match) {
      const idStr = String(match._id);
      if (!seenIds.has(idStr)) {
        seenIds.add(idStr);
        resolvedIds.push(match._id);
      }
      const lower = match.name.toLowerCase();
      if (!seenNames.has(lower)) {
        seenNames.add(lower);
        resolvedNames.push(match.name);
      }
    } else {
      const lower = name.toLowerCase();
      if (!seenNames.has(lower)) {
        seenNames.add(lower);
        resolvedNames.push(name);
      }
    }
  }

  return {
    venueType: resolvedNames,
    venueTypeIds: resolvedIds
  };
};

/**
 * Fetch aggregated hidden SEO keywords from matching VenueType docs for a venue.
 */
const getVenueSeoKeywords = async (venue = {}) => {
  const ids = Array.isArray(venue.venueTypeIds) ? venue.venueTypeIds.filter(Boolean) : [];
  const names = Array.isArray(venue.venueType) ? venue.venueType.filter(Boolean) : [];
  if (ids.length === 0 && names.length === 0) return [];

  const orClauses = [];
  if (ids.length > 0) orClauses.push({ _id: { $in: ids } });
  if (names.length > 0) {
    orClauses.push({
      name: {
        $in: names.map(n => new RegExp(`^${String(n).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'))
      }
    });
  }

  const matchedTypes = await VenueType.find({ $or: orClauses }).select('keywords name').lean();
  const seen = new Set();
  const keywords = [];
  for (const vt of matchedTypes) {
    for (const kw of (vt.keywords || [])) {
      const clean = String(kw || '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        keywords.push(clean);
      }
    }
  }
  return keywords;
};

/**
 * Cascade a VenueType rename across existing Venue documents so old string names do not stick.
 */
const cascadeVenueTypeRename = async (venueTypeDoc, previousName) => {
  if (!venueTypeDoc?._id || !venueTypeDoc?.name) return 0;
  const newName = venueTypeDoc.name.trim();
  const oldName = String(previousName || '').trim();

  const escapedOld = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const query = oldName
    ? {
        $or: [
          { venueTypeIds: venueTypeDoc._id },
          { venueType: { $regex: new RegExp(`^${escapedOld}$`, 'i') } }
        ]
      }
    : { venueTypeIds: venueTypeDoc._id };

  const venues = await Venue.find(query).select('venueType venueTypeIds');
  let updatedCount = 0;

  for (const v of venues) {
    const existingNames = Array.isArray(v.venueType) ? v.venueType : [];
    const existingIds = Array.isArray(v.venueTypeIds) ? v.venueTypeIds.map(String) : [];
    let changed = false;

    const updatedNames = [];
    const seen = new Set();
    for (const name of existingNames) {
      const isMatch = oldName && String(name).trim().toLowerCase() === oldName.toLowerCase();
      const target = isMatch ? newName : String(name).trim();
      if (isMatch) changed = true;
      const key = target.toLowerCase();
      if (target && !seen.has(key)) {
        seen.add(key);
        updatedNames.push(target);
      }
    }

    if (!existingIds.includes(String(venueTypeDoc._id))) {
      v.venueTypeIds = [...(v.venueTypeIds || []), venueTypeDoc._id];
      changed = true;
    }

    if (changed) {
      v.venueType = updatedNames;
      await Venue.updateOne(
        { _id: v._id },
        { $set: { venueType: v.venueType, venueTypeIds: v.venueTypeIds } }
      );
      updatedCount += 1;
    }
  }

  return updatedCount;
};

module.exports = {
  normalizeKeywords,
  resolveVenueTypes,
  getVenueSeoKeywords,
  cascadeVenueTypeRename
};
