const toPlain = (value) => {
  if (!value) return {};
  if (typeof value.toObject === 'function') {
    return value.toObject({ virtuals: false, versionKey: false });
  }
  return value;
};

const asArray = (value) => (Array.isArray(value) ? value : []);

const pick = (source, fields) => {
  const value = toPlain(source);
  const out = {};
  fields.forEach((field) => {
    if (value[field] !== undefined) out[field] = value[field];
  });
  return out;
};

const toId = (value) => {
  if (!value) return undefined;
  const plain = toPlain(value);
  return String(plain._id || value);
};

const serializeVendorPublic = (vendor) => {
  const value = toPlain(vendor);
  if (!value || !value._id) return undefined;
  return pick(value, ['_id', 'name', 'companyName', 'vendorCategory', 'city', 'state']);
};

const serializeVendorServicePublic = (service) => {
  const value = toPlain(service);

  return {
    _id: toId(value),
    vendor: serializeVendorPublic(value.vendor),
    title: value.title,
    slug: value.slug,
    category: value.category,
    companyName: value.companyName,
    brandName: value.brandName,
    experienceYears: value.experienceYears,
    description: value.description,
    specialization: asArray(value.specialization),
    tags: asArray(value.tags),
    state: value.state,
    city: value.city,
    serviceableAreas: asArray(value.serviceableAreas),
    website: value.website,
    instagram: value.instagram,
    facebook: value.facebook,
    startingPrice: value.startingPrice,
    minimumOrderPrice: value.minimumOrderPrice,
    packages: asArray(value.packages).map((pkg) => pick(pkg, [
      'sno',
      'name',
      'price',
      'unit',
      'minQty',
      'maxQty'
    ])),
    featuredImage: value.featuredImage,
    images: asArray(value.images),
    availability: asArray(value.availability).map((item) => pick(item, [
      'day',
      'isAvailable',
      'startTime',
      'endTime'
    ])),
    advanceBooking: value.advanceBooking,
    customAdvanceDays: value.customAdvanceDays,
    blockedDates: asArray(value.blockedDates).map((item) => pick(item, ['date'])),
    isBookable: value.isActive !== false
  };
};

module.exports = {
  serializeVendorServicePublic
};
