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

const LEGACY_CANONICAL_NAME_MAP = {
  'play zone': 'turf & club',
  'play zones': 'turf & club',
  'marriage garden': 'wedding venue',
  'banquet halls': 'banquet hall',
  'auditoriums': 'auditorium',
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
    const lowerInput = name.toLowerCase();
    const mappedCanon = LEGACY_CANONICAL_NAME_MAP[lowerInput];
    const match = byNameLower.get(lowerInput) || (mappedCanon ? byNameLower.get(mappedCanon) : null);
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
    } else if (!seenNames.has(lowerInput)) {
      seenNames.add(lowerInput);
      resolvedNames.push(name);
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
 * Build synced { venueType, venueTypeIds, changed } for a single Venue document
 * against master VenueType docs (and optional renamed target doc + previousName).
 */
const buildSyncedVenueTypesForDoc = (venue, allTypes = [], { targetTypeDoc = null, previousName = '' } = {}) => {
  const byId = new Map(allTypes.map(t => [String(t._id), t]));
  const byNameLower = new Map(allTypes.map(t => [String(t.name || '').trim().toLowerCase(), t]));

  const existingNames = Array.isArray(venue.venueType)
    ? venue.venueType.flatMap(n => String(n || '').split(',')).map(s => s.trim()).filter(Boolean)
    : (typeof venue.venueType === 'string' && venue.venueType.trim() ? venue.venueType.split(',').map(s => s.trim()).filter(Boolean) : []);
  const existingIds = (Array.isArray(venue.venueTypeIds) ? venue.venueTypeIds : [])
    .map(id => String(id))
    .filter(Boolean);

  const oldLower = String(previousName || '').trim().toLowerCase();
  const targetIdStr = targetTypeDoc?._id ? String(targetTypeDoc._id) : '';
  const hasTargetId = targetIdStr && existingIds.includes(targetIdStr);

  const updatedNames = [];
  const updatedIds = [];
  const seenNames = new Set();
  const seenIds = new Set();

  const addType = (name, id) => {
    const cleanName = String(name || '').trim();
    if (cleanName && !seenNames.has(cleanName.toLowerCase())) {
      seenNames.add(cleanName.toLowerCase());
      updatedNames.push(cleanName);
    }
    if (id && !seenIds.has(String(id))) {
      seenIds.add(String(id));
      updatedIds.push(id);
    }
  };

  if (existingNames.length > 0 && existingNames.length === existingIds.length && existingIds.every(id => byId.has(id))) {
    // 1-to-1 ordered match with master VenueType._id -> always resolve exact current master name in same order
    for (let i = 0; i < existingIds.length; i++) {
      const vt = byId.get(existingIds[i]);
      addType(vt.name, vt._id);
    }
  } else {
    for (const rawName of existingNames) {
      const lower = rawName.toLowerCase();
      const canonicalFromLegacy = LEGACY_CANONICAL_NAME_MAP[lower];

      if (targetTypeDoc && oldLower && lower === oldLower) {
        addType(targetTypeDoc.name, targetTypeDoc._id);
      } else if (byNameLower.has(lower)) {
        const vt = byNameLower.get(lower);
        addType(vt.name, vt._id);
      } else if (canonicalFromLegacy && byNameLower.has(canonicalFromLegacy)) {
        const vt = byNameLower.get(canonicalFromLegacy);
        addType(vt.name, vt._id);
      } else if (hasTargetId && targetTypeDoc && !byNameLower.has(lower)) {
        // Stale orphan string on a venue explicitly linked to targetTypeDoc._id
        addType(targetTypeDoc.name, targetTypeDoc._id);
      } else {
        addType(rawName, null);
      }
    }

    for (const idStr of existingIds) {
      const vt = byId.get(idStr);
      if (vt) addType(vt.name, vt._id);
    }
  }

  const namesChanged =
    updatedNames.length !== existingNames.length ||
    updatedNames.some((n, idx) => n !== existingNames[idx]);
  const idsChanged =
    updatedIds.length !== existingIds.length ||
    updatedIds.some((id, idx) => String(id) !== existingIds[idx]);

  return {
    venueType: updatedNames,
    venueTypeIds: updatedIds,
    changed: namesChanged || idsChanged
  };
};

/**
 * Cascade a VenueType rename (or stale sync) across all matching Venue documents.
 */
const cascadeVenueTypeRename = async (venueTypeDoc, previousName) => {
  if (!venueTypeDoc?._id || !venueTypeDoc?.name) return 0;
  const oldName = String(previousName || '').trim();
  const escapedOld = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const allTypes = await VenueType.find({}).select('_id name').lean();
  const query = oldName
    ? {
        $or: [
          { venueTypeIds: venueTypeDoc._id },
          { venueType: { $regex: new RegExp(`^${escapedOld}$`, 'i') } }
        ]
      }
    : { venueTypeIds: venueTypeDoc._id };

  const venues = await Venue.find(query).select('venueType venueTypeIds').lean();
  const ops = [];

  for (const v of venues) {
    const synced = buildSyncedVenueTypesForDoc(v, allTypes, {
      targetTypeDoc: venueTypeDoc,
      previousName: oldName
    });
    if (synced.changed) {
      ops.push({
        updateOne: {
          filter: { _id: v._id },
          update: { $set: { venueType: synced.venueType, venueTypeIds: synced.venueTypeIds } }
        }
      });
    }
  }

  if (ops.length > 0) {
    await Venue.bulkWrite(ops);
  }
  return ops.length;
};

/**
 * Sync ALL Venue documents' venueType strings & venueTypeIds with current VenueType master names.
 */
const syncAllVenuesWithMasterVenueTypes = async ({ dryRun = false } = {}) => {
  const allTypes = await VenueType.find({}).select('_id name').lean();
  const venues = await Venue.find({}).select('_id businessName venueType venueTypeIds').lean();
  const ops = [];
  const changes = [];

  for (const v of venues) {
    const synced = buildSyncedVenueTypesForDoc(v, allTypes);
    if (synced.changed) {
      changes.push({
        _id: String(v._id),
        businessName: v.businessName,
        before: v.venueType,
        after: synced.venueType
      });
      ops.push({
        updateOne: {
          filter: { _id: v._id },
          update: { $set: { venueType: synced.venueType, venueTypeIds: synced.venueTypeIds } }
        }
      });
    }
  }

  if (!dryRun && ops.length > 0) {
    await Venue.bulkWrite(ops);
  }

  return {
    totalChecked: venues.length,
    updatedCount: ops.length,
    dryRun,
    samples: changes.slice(0, 15)
  };
};

const VENUE_TYPE_FILTER_ALIASES = {
  'turf & club': 'turf\\s*&\\s*club|play\\s*zones?|turf|sports?\\s*club',
  'turf and club': 'turf\\s*(?:&|and)\\s*club|play\\s*zones?|turf',
  'play zone': 'play\\s*zones?|turf\\s*&\\s*club|turf',
  'play zones': 'play\\s*zones?|turf\\s*&\\s*club|turf',
  'turf': 'turf|play\\s*zones?',
  'wedding venue': 'wedding\\s*venues?|marriage\\s*gardens?',
  'wedding venues': 'wedding\\s*venues?|marriage\\s*gardens?',
  'marriage garden': 'marriage\\s*gardens?|wedding\\s*venues?',
  'banquet hall': 'banquet\\s*halls?',
  'banquet halls': 'banquet\\s*halls?',
  'auditorium': 'auditoriums?',
  'auditoriums': 'auditoriums?',
  'co-work space': 'co-?work\\s*space',
  'cowork space': 'co-?work\\s*space',
};

const escapeRegex = (s = '') => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Build a case-insensitive MongoDB regex condition for venueType that seamlessly maps
 * renamed/UI categories (e.g., "Turf & Club" -> "Play Zone", "Wedding Venue" -> "Marriage Garden").
 */
const buildVenueTypeQueryRegex = (venueTypeInput) => {
  const clean = String(venueTypeInput || '').trim();
  if (!clean) return null;
  const aliasPattern = VENUE_TYPE_FILTER_ALIASES[clean.toLowerCase()];
  return { $regex: aliasPattern || escapeRegex(clean), $options: 'i' };
};

/**
 * Future-proof filter condition matching both text regex/aliases AND live VenueType._id
 * via venueTypeIds so any future Admin rename continues returning all matching venues.
 */
const buildVenueTypeFilterCondition = async (venueTypeInput) => {
  const rx = buildVenueTypeQueryRegex(venueTypeInput);
  if (!rx) return null;
  try {
    const clean = String(venueTypeInput || '').trim();
    const vtDoc = await VenueType.findOne({ name: new RegExp(`^${escapeRegex(clean)}$`, 'i') })
      .select('_id')
      .lean();
    if (vtDoc?._id) {
      return {
        $or: [
          { venueType: rx },
          { venueTypeIds: vtDoc._id },
        ],
      };
    }
  } catch {}
  return { venueType: rx };
};

module.exports = {
  normalizeKeywords,
  resolveVenueTypes,
  getVenueSeoKeywords,
  cascadeVenueTypeRename,
  syncAllVenuesWithMasterVenueTypes,
  buildVenueTypeQueryRegex,
  buildVenueTypeFilterCondition
};
