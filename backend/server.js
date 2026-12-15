process.env.TZ = 'Asia/Kolkata';

const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const swaggerUi = require('swagger-ui-express');
require('dotenv').config({
  path: process.env.NODE_ENV === 'test' ? path.join(__dirname, '.env.test') : undefined
});

const connectDB = require('./config/database');
const memoryCache = require('./utils/cache');

const app = express();
app.disable('x-powered-by');
app.set('etag', 'strong');

const parseTrustProxy = (value) => {
  if (value === undefined || value === null || value === '') return 1;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'false' || normalized === '0') return false;
  if (normalized === 'true') return 1;
  const numericValue = Number(normalized);
  if (Number.isInteger(numericValue) && numericValue >= 0) return numericValue;
  return value;
};

app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

const {
  startAutoCancelCron,
  startAutoDeleteCron,
  startSubscriptionReminderCron,
  startEventReminderCron
} = require('./utils/cronJobs');
const { calculateServiceConfirmationDeadline } = require('./utils/confirmationDeadline');
const { normalizeRefundAttempt } = require('./utils/refundHelper');
const { sendBookingNotifications } = require('./utils/bookingNotificationHelper');

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      mediaSrc: ["'self'", 'data:', 'blob:', 'https:'],
    },
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  // Prevent clickjacking
  frameguard: { action: 'deny' },
  // Force HTTPS in production
  hsts: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
}));

// CORS — allow production origins always; allow localhost/tunnels only outside production
const isProd = process.env.NODE_ENV === 'production';
const allowedOrigins = [
  'https://rentalmeet.com',
  'https://www.rentalmeet.com',
  process.env.FRONTEND_URL,
  ...(isProd ? [] : [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:3002',
    'https://responses-certified-maternity-reuters.trycloudflare.com',
    'https://subconsciously-unsuppressible-precious.ngrok-free.dev',
  ]),
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, Postman)
    if (!origin) return callback(null, true);
    const cleanOrigin = origin.replace(/\/+$/, '');
    if (
      allowedOrigins.includes(cleanOrigin) ||
      allowedOrigins.includes(origin) ||
      (!isProd && (
        cleanOrigin.endsWith('.trycloudflare.com') ||
        cleanOrigin.endsWith('.ngrok-free.dev') ||
        cleanOrigin.endsWith('.ngrok.io')
      ))
    ) {
      return callback(null, true);
    }
    callback(new Error(`CORS: origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Range', 'x-client-platform'],
  exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length', 'Content-Disposition'],
}));

// Gzip / deflate response compression for all JSON & text payloads >= 1KB
app.use(compression({ threshold: 1024 }));

// Request timing logger — logs method, path, status, and response time
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    const color = ms < 200 ? '\x1b[32m' : ms < 1000 ? '\x1b[33m' : '\x1b[31m';
    console.log(`${color}[${new Date().toISOString()}] ${req.method} ${req.originalUrl} → ${res.statusCode} (${ms}ms)\x1b[0m`);
  });
  next();
});

// Body parsers — 50mb limit to allow high-resolution photo uploads across all onboarding/admin routes
app.use((req, res, next) => {
  if (req.originalUrl.startsWith('/api/payment/webhook/razorpay')) return next();
  express.json({ limit: '50mb' })(req, res, next);
});
app.use((req, res, next) => {
  if (req.originalUrl.startsWith('/api/payment/webhook/razorpay')) return next();
  express.urlencoded({ extended: true, limit: '50mb' })(req, res, next);
});

// NoSQL injection protection — strip $ operators from req.body, query, params
app.use((req, res, next) => {
  const sanitize = (obj) => {
    if (obj && typeof obj === 'object') {
      Object.keys(obj).forEach(key => {
        if (key.startsWith('$')) {
          delete obj[key];
        } else {
          sanitize(obj[key]);
        }
      });
    }
    return obj;
  };
  if (req.body) sanitize(req.body);
  if (req.query) sanitize(req.query);
  if (req.params) sanitize(req.params);
  next();
});

// Rate limiting — apply strictly to auth routes to prevent brute force
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === 'production' ? 1000 : 10000, // Generous in development
  message: { success: false, message: 'Too many requests, please try again later.' }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === 'production' ? 100 : 1000,
  message: { success: false, message: 'Too many authentication attempts, please try again after 15 minutes.' }
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgotpassword', authLimiter);
app.use('/api/', limiter);

//Swagger API Documentation only for developement not for Production
if (process.env.NODE_ENV !== 'production') {
  const swaggerOutput = require('./swagger-output.json');

  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerOutput, {
      explorer: true,
      swaggerOptions: {
        persistAuthorization: true,   // keeps JWT across page refreshes
        displayRequestDuration: true, // shows response time in UI
        filter: true,                 // enables tag/endpoint search bar
        tryItOutEnabled: true,        // "Try it out" open by default
      },
      customSiteTitle: 'Venue Booking API Docs',
    })
  );
  console.log(`Swagger UI  → http://localhost:${process.env.PORT || 5000}/api-docs`);
}

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/venues', require('./routes/venues'));
app.use('/api/venue-types', require('./routes/venueTypes'));
app.use('/api/owner', require('./routes/owner'));
app.use('/api/vendor', require('./routes/vendor'));
app.use('/api/ambassador', require('./routes/ambassador'));
app.use('/api/admin/email-marketing', require('./routes/emailMarketing'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/subscription', require('./routes/subscription'));
app.use('/api/media-profile', require('./routes/mediaProfile'));
app.use('/api/pdf', require('./routes/pdf'));
app.use('/api/cvp', require('./routes/cvp'));

// Public: get service platform settings (for quotation calculation)
app.get('/api/service-platform-settings', async (req, res) => {
  try {
    const cached = memoryCache.get('public:service-platform-settings');
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
      return res.json(cached);
    }

    const PlatformSettings = require('./models/PlatformSettings');
    const settings = await PlatformSettings.getSettings();
    const payload = {
      success: true,
      settings: {
        serviceCGST: settings.serviceCGST,
        serviceSGST: settings.serviceSGST,
        serviceHSN: settings.serviceHSN,
        servicePlatformFee: settings.servicePlatformFee,
        servicePlatformCGST: settings.servicePlatformCGST ?? settings.platformCGST,
        servicePlatformSGST: settings.servicePlatformSGST ?? settings.platformSGST,
        serviceCategoryRates: settings.serviceCategoryRates || [],
        serviceCostSlabsEnabled: settings.serviceCostSlabsEnabled !== false,
        serviceCostSlabs: settings.serviceCostSlabs?.length ? settings.serviceCostSlabs : PlatformSettings.DEFAULT_SERVICE_COST_SLABS,
        serviceVendorCostSlabsEnabled: settings.serviceVendorCostSlabsEnabled !== false,
        serviceVendorCostSlabs: settings.serviceVendorCostSlabs?.length ? settings.serviceVendorCostSlabs : PlatformSettings.DEFAULT_SERVICE_VENDOR_COST_SLABS,
        serviceCustomMultiplierRule: settings.serviceCustomMultiplierRule || { enabled: false },
        // keep legacy fields for backward compat
        platformCGST: settings.platformCGST,
        platformSGST: settings.platformSGST,
      }
    };
    memoryCache.set('public:service-platform-settings', payload, 120);
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
    res.json(payload);
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Public — service categories with vendor count & min price
app.get('/api/vendor-services/categories', async (req, res) => {
  try {
    const cached = memoryCache.get('services:categories');
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
      return res.json(cached);
    }

    const VendorService = require('./models/VendorService');
    const filter = { status: 'approved', isActive: true };
    const services = await VendorService.find(filter, 'category startingPrice featuredImage').lean();
    const aliasLookup = new Map();
    Object.entries(SERVICE_CATEGORY_ALIASES).forEach(([canonical, list]) => {
      list.forEach((a) => aliasLookup.set(a.toLowerCase(), canonical));
    });

    const map = {};
    services.forEach(svc => {
      const rawCat = svc.category || 'Other';
      const cat = aliasLookup.get(rawCat.toLowerCase()) || rawCat;
      if (!map[cat]) map[cat] = { category: cat, vendors: 0, minPrice: null, featuredImage: null };
      map[cat].vendors += 1;
      if (svc.startingPrice && (map[cat].minPrice === null || svc.startingPrice < map[cat].minPrice)) {
        map[cat].minPrice = svc.startingPrice;
      }
      if (!map[cat].featuredImage && svc.featuredImage) {
        map[cat].featuredImage = svc.featuredImage;
      }
    });
    const categories = Object.values(map).sort((a, b) => b.vendors - a.vendors);
    const payload = { success: true, categories };
    memoryCache.set('services:categories', payload, 120);
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
    res.json(payload);
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

const SERVICE_CATEGORY_ALIASES = {
  'Catering': ['Catering', 'Catering & Food'],
  'Makeup & Beauty': ['Makeup & Beauty'],
  'Photography': ['Photography', 'Photography & Video'],
  'Entertainment': ['Entertainment', 'Entertainment & Music'],
  'Decor & Floral': ['Decor & Floral', 'Decoration & Flowers'],
  'Security': ['Security', 'Security & Bouncer', 'Security Services'],
  'Celebrity': ['Celebrity', 'Celebrity / Artist'],
  'Logistics & Support': ['Logistics & Support', 'Logistic & Support']
};

// Public vendor services (no auth required)
const VENDOR_LIST_SELECT =
  'title slug category companyName experienceYears specialization city state startingPrice minimumOrderPrice featuredImage images isVerified profileCompletion isBookingStopped stopBookingReason vendor rating reviewCount createdAt';

app.get('/api/vendor-services', async (req, res) => {
  try {
    const cacheKey = `services:list:v2:${JSON.stringify(req.query)}`;
    const { category, city, search, limit = 20, page = 1, maxPrice, ids, grouped, sort = 'recommended' } = req.query;

    const { data: payload, cacheState } = await memoryCache.getOrSWR(
      cacheKey,
      async () => {
        const VendorService = require('./models/VendorService');
        const baseFilter = { status: 'approved', isActive: true };

        let sortObj = { isVerified: -1, isBookingStopped: 1, profileCompletion: -1, createdAt: -1 };
        if (sort === 'price_asc') sortObj = { startingPrice: 1, createdAt: -1 };
        else if (sort === 'price_desc') sortObj = { startingPrice: -1, createdAt: -1 };
        else if (sort === 'newest') sortObj = { isVerified: -1, createdAt: -1 };

        const sanitizePublicService = (svc) => {
          if (!svc) return svc;
          const computed = typeof svc.profileCompletion === 'number' && typeof svc.isVerified === 'boolean'
            ? { profileCompletion: svc.profileCompletion, isVerified: svc.isVerified }
            : (VendorService.calculateProfileCompletion
                ? VendorService.calculateProfileCompletion(svc)
                : { profileCompletion: svc.profileCompletion || 0, isVerified: Boolean(svc.isVerified) });
          const { bankDetails, ownerDocs, businessDocs, faqs, termsAccepted, ...safe } = svc;
          const hasPhotos = Boolean(safe.featuredImage) || (Array.isArray(safe.images) && safe.images.some(Boolean));
          const safeCompletion = !hasPhotos ? Math.min(65, Number(computed.profileCompletion || 0)) : computed.profileCompletion;
          const safeVerified = Boolean(hasPhotos && computed.isVerified);
          return {
            ...safe,
            images: Array.isArray(safe.images) ? safe.images.slice(0, 3) : safe.images,
            profileCompletion: safeCompletion,
            isVerified: safeVerified
          };
        };

        const Subscription = require('./models/Subscription');
        const { normalizePlanKey } = require('./config/subscriptionPlans');
        const { loadDbPlansMap, buildMergedPlanDetails } = require('./controllers/subscriptionController');
        const SERVICE_PLAN_BOOST = { yearly: 600, half_yearly: 400, quarterly: 250, monthly: 150, free: 0 };

        const enrichServicesWithSubs = async (list) => {
          if (!Array.isArray(list) || list.length === 0) return [];
          const svcIds = list.map((s) => s._id).filter(Boolean);
          const vIds = Array.from(new Set(list.map((s) => s.vendor?._id || s.vendor).filter(Boolean).map(String)));
          const now = new Date();
          const [subs, vendorPlansMap] = await Promise.all([
            Subscription.find({
              $or: [
                { service: { $in: svcIds } },
                { owner: { $in: vIds }, subscriberRole: 'vendor', service: null }
              ],
              status: 'active'
            }).select('owner service plan expiryDate').lean(),
            loadDbPlansMap('vendor')
          ]);

          const svcPlanMap = {};
          const unassignedVendorMap = {};
          subs.forEach((sub) => {
            if (sub.expiryDate && new Date(sub.expiryDate) <= now) return;
            const norm = normalizePlanKey(sub.plan);
            const score = SERVICE_PLAN_BOOST[norm] || 0;
            if (sub.service) {
              const k = String(sub.service);
              if (!svcPlanMap[k] || score > svcPlanMap[k].score) svcPlanMap[k] = { plan: norm, score };
            } else if (sub.owner) {
              const k = String(sub.owner);
              if (!unassignedVendorMap[k] || score > unassignedVendorMap[k].score) unassignedVendorMap[k] = { plan: norm, score };
            }
          });

          return list.map((svc) => {
            const clean = sanitizePublicService(svc);
            const sKey = String(svc._id);
            const vKey = String(svc.vendor?._id || svc.vendor || '');
            const planInfo = svcPlanMap[sKey] || (vKey ? unassignedVendorMap[vKey] : null) || { plan: 'free', score: 0 };
            const limits = buildMergedPlanDetails(planInfo.plan, vendorPlansMap, 'vendor').limits || {};
            return {
              ...clean,
              servicePlan: planInfo.plan,
              hasActiveSubscription: planInfo.plan !== 'free',
              isTrusted: Boolean(limits.trustedBadge),
              promoTier: limits.promoTier || 'none',
              searchBoost: Number(limits.searchBoost || 0),
              _subScore: planInfo.score
            };
          });
        };

        // Grouped showcase: single DB query bucketed into canonical categories (4 per category + hasMore)
        if (grouped === 'true') {
          const rawAllItems = await VendorService.find(baseFilter)
            .select(VENDOR_LIST_SELECT)
            .populate('vendor', 'name companyName')
            .sort(sortObj)
            .lean();
          const allItems = await enrichServicesWithSubs(rawAllItems);

          const aliasLookup = new Map();
          Object.entries(SERVICE_CATEGORY_ALIASES).forEach(([catId, aliases]) => {
            aliases.forEach((a) => aliasLookup.set(a, catId));
          });

          const buckets = new Map(Object.keys(SERVICE_CATEGORY_ALIASES).map((k) => [k, []]));
          for (const item of allItems) {
            const canonical = aliasLookup.get(item.category);
            if (!canonical) continue;
            buckets.get(canonical).push(item);
          }

          const groups = [];
          for (const [catId, list] of buckets.entries()) {
            if (list.length === 0) continue;
            list.sort((a, b) => {
              if (Boolean(b.hasActiveSubscription) !== Boolean(a.hasActiveSubscription)) return b.hasActiveSubscription ? 1 : -1;
              if ((b._subScore || 0) !== (a._subScore || 0)) return (b._subScore || 0) - (a._subScore || 0);
              if (Boolean(b.isVerified) !== Boolean(a.isVerified)) return b.isVerified ? 1 : -1;
              if (Boolean(a.isBookingStopped) !== Boolean(b.isBookingStopped)) return a.isBookingStopped ? 1 : -1;
              return (b.profileCompletion || 0) - (a.profileCompletion || 0);
            });
            groups.push({
              category: catId,
              services: list.slice(0, 4).map(({ _subScore, ...rest }) => rest),
              hasMore: list.length > 4
            });
          }

          return { success: true, grouped: groups };
        }

        const filter = { ...baseFilter };
        if (ids) {
          const idList = String(ids).split(',').map(s => s.trim()).filter(Boolean);
          const validMongoIds = idList.filter(id => id.match(/^[0-9a-fA-F]{24}$/));
          filter.$or = [
            { _id: { $in: validMongoIds } },
            { slug: { $in: idList } }
          ];
        }
        if (category) {
          const aliases = SERVICE_CATEGORY_ALIASES[category];
          filter.category = aliases ? { $in: aliases } : category;
        }
        if (city) filter.city = { $regex: city, $options: 'i' };
        if (maxPrice) filter.startingPrice = { $lte: parseInt(maxPrice) };
        if (search) filter.$or = [
          { title: { $regex: search, $options: 'i' } },
          { description: { $regex: search, $options: 'i' } },
          { tags: { $in: [new RegExp(search, 'i')] } },
          { companyName: { $regex: search, $options: 'i' } }
        ];
        const pageNum = Math.max(1, parseInt(page) || 1);
        const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
        const skip = (pageNum - 1) * limitNum;
        const [rawServices, total] = await Promise.all([
          VendorService.find(filter)
            .select(VENDOR_LIST_SELECT)
            .populate('vendor', 'name companyName')
            .sort(sortObj)
            .skip(skip)
            .limit(limitNum)
            .lean(),
          VendorService.countDocuments(filter)
        ]);
        let services = await enrichServicesWithSubs(rawServices);
        if (sort === 'recommended') {
          services.sort((a, b) => {
            if (Boolean(b.hasActiveSubscription) !== Boolean(a.hasActiveSubscription)) return b.hasActiveSubscription ? 1 : -1;
            if ((b._subScore || 0) !== (a._subScore || 0)) return (b._subScore || 0) - (a._subScore || 0);
            if (Boolean(b.isVerified) !== Boolean(a.isVerified)) return b.isVerified ? 1 : -1;
            if (Boolean(a.isBookingStopped) !== Boolean(b.isBookingStopped)) return a.isBookingStopped ? 1 : -1;
            return (b.profileCompletion || 0) - (a.profileCompletion || 0);
          });
        }
        services = services.map(({ _subScore, ...rest }) => rest);
        return { success: true, services, total, page: pageNum, pages: Math.ceil(total / limitNum) };
      },
      { freshTtl: 30, staleTtl: 120 }
    );

    res.set('X-Cache', cacheState);
    res.set('Cache-Control', 'private, no-cache, must-revalidate');
    res.json(payload);
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

const attachSingleServiceSub = async (safeSvc) => {
  try {
    const Subscription = require('./models/Subscription');
    const { normalizePlanKey } = require('./config/subscriptionPlans');
    const { loadDbPlansMap, buildMergedPlanDetails } = require('./controllers/subscriptionController');
    const now = new Date();
    const vendorId = safeSvc.vendor?._id || safeSvc.vendor;
    let sub = await Subscription.findOne({
      service: safeSvc._id,
      status: 'active',
      $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
    }).select('plan').sort('-createdAt').lean();
    if (!sub && vendorId) {
      sub = await Subscription.findOne({
        owner: vendorId,
        subscriberRole: 'vendor',
        service: null,
        status: 'active',
        $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
      }).select('plan').sort('-createdAt').lean();
    }
    const vendorPlansMap = await loadDbPlansMap('vendor');
    const planKey = normalizePlanKey(sub?.plan || 'free');
    const limits = buildMergedPlanDetails(planKey, vendorPlansMap, 'vendor').limits || {};
    return {
      ...safeSvc,
      servicePlan: planKey,
      hasActiveSubscription: planKey !== 'free',
      isTrusted: Boolean(limits.trustedBadge),
      promoTier: limits.promoTier || 'none'
    };
  } catch (_) {
    return { ...safeSvc, servicePlan: 'free', hasActiveSubscription: false, isTrusted: false, promoTier: 'none' };
  }
};

// Lookup by slug (must be before /:id to avoid collision)
app.get('/api/vendor-services/slug/:slug', async (req, res) => {
  try {
    const VendorService = require('./models/VendorService');
    const raw = await VendorService.findOne({ slug: req.params.slug, status: 'approved' })
      .populate('vendor', 'name companyName vendorCategory city state gstNumber')
      .lean();
    if (!raw) return res.status(404).json({ success: false, message: 'Not found' });
    const computed = VendorService.calculateProfileCompletion ? VendorService.calculateProfileCompletion(raw) : { profileCompletion: raw.profileCompletion || 0, isVerified: Boolean(raw.isVerified) };
    const { bankDetails, ownerDocs, businessDocs, ...safe } = raw;
    const enriched = await attachSingleServiceSub({ ...safe, ...computed });
    res.json({ success: true, service: enriched });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

app.get('/api/vendor-services/:id', async (req, res) => {
  try {
    const VendorService = require('./models/VendorService');
    const raw = await VendorService.findOne({ _id: req.params.id, status: 'approved' })
      .populate('vendor', 'name companyName vendorCategory city state gstNumber')
      .lean();
    if (!raw) return res.status(404).json({ success: false, message: 'Not found' });
    const computed = VendorService.calculateProfileCompletion ? VendorService.calculateProfileCompletion(raw) : { profileCompletion: raw.profileCompletion || 0, isVerified: Boolean(raw.isVerified) };
    const { bankDetails, ownerDocs, businessDocs, ...safe } = raw;
    const enriched = await attachSingleServiceSub({ ...safe, ...computed });
    res.json({ success: true, service: enriched });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// POST service booking (public — no auth required, guest allowed)
app.post('/api/service-bookings', async (req, res) => {
  try {
    const ServiceBooking = require('./models/ServiceBooking');
    const VendorService  = require('./models/VendorService');
    const Coupon = require('./models/Coupon');
    const crypto = require('crypto');
    const {
      serviceId: rawServiceId, eventDate, customerInfo, items, pricing, couponCode,
      status, paymentStatus, paymentDetails, amount
    } = req.body;

    // Resolve slug → ObjectId if a slug was accidentally passed
    const serviceId = await resolveServiceId(rawServiceId);
    if (!serviceId) return res.status(404).json({ success: false, message: 'Service not found' });

    const svc = await VendorService.findById(serviceId);
    if (!svc) return res.status(404).json({ success: false, message: 'Service not found' });

    if (svc.isBookingStopped) {
      return res.status(400).json({
        success: false,
        message: 'Online bookings are currently paused for this service. Please contact support or check back later.'
      });
    }

    const authUser = await getOptionalAuthenticatedUser(req);
    const PlatformSettings = require('./models/PlatformSettings');
    const User = require('./models/User');
    const [platformSettings, vendorUser] = await Promise.all([
      PlatformSettings.getSettings(),
      User.findById(svc.vendor).select('gstNumber companyName businessInfo')
    ]);

    // Authoritative server-side pricing computation matching VendorService packages & PlatformSettings
    const pkgByName = new Map(
      (svc.packages || [])
        .filter((p) => p?.name)
        .map((p) => [String(p.name).trim().toLowerCase(), p])
    );
    const sanitizedItems = (Array.isArray(items) ? items : []).map((it) => {
      const qty = Math.max(0, Number(it?.quantity || 0));
      const matchedPkg = pkgByName.get(String(it?.name || '').trim().toLowerCase());
      const unitPrice = matchedPkg ? Number(matchedPkg.price || 0) : Math.max(0, Number(it?.price || 0));
      return {
        ...it,
        price: unitPrice,
        quantity: qty,
        amount: Math.round(unitPrice * qty)
      };
    });
    const subtotal = sanitizedItems.reduce((sum, it) => sum + it.amount, 0) || Math.max(0, Number(pricing?.subtotal || 0));

    if (svc.minimumOrderPrice && subtotal > 0 && subtotal < svc.minimumOrderPrice) {
      return res.status(400).json({
        success: false,
        message: `Minimum order amount for this service is ₹${svc.minimumOrderPrice.toLocaleString('en-IN')}`
      });
    }

    const vendorGST = (svc.businessDocs?.gst || vendorUser?.gstNumber || vendorUser?.businessInfo?.gstNumber || svc.gstNumber || '').trim().toUpperCase();
    const vendorHasGST = Boolean(vendorGST || svc.hasGST || vendorUser?.businessInfo?.hasGST);
    const { calculateServicePricing } = require('./utils/servicePricing');
    const calc = calculateServicePricing({
      subtotal,
      service: svc,
      vendorHasGST,
      platformSettings
    });
    const safeCgstPct = calc.safeCgstPct;
    const safeSgstPct = calc.safeSgstPct;
    const safeServiceCGST = calc.safeServiceCGST;
    const safeServiceSGST = calc.safeServiceSGST;
    const platformFeePct = calc.platformFeePct;
    const platformCgstPct = calc.platformCgstPct;
    const platformSgstPct = calc.platformSgstPct;
    const serverPlatformFee = calc.platformFee;
    const serverPlatformFeeCGST = calc.platformFeeCGST;
    const serverPlatformFeeSGST = calc.platformFeeSGST;
    const serverPlatformFeeGST = calc.platformFeeGST;
    const serverTotal = calc.serverTotal;
    const vendorFeeCalc = calc.vendorFee || {};

    // Coupon validation
    let appliedCoupon = null;
    let discountAmount = 0;
    let finalTotal = serverTotal;

    if (couponCode) {
      let coupon = await Coupon.findOne({ code: couponCode.toUpperCase().trim(), service: serviceId, isActive: true });
      if (!coupon) coupon = await Coupon.findOne({ code: couponCode.toUpperCase().trim(), service: null, venue: null, isActive: true });
      if (coupon) {
        const now = new Date();
        const valid = (!coupon.expiryDate || now <= new Date(coupon.expiryDate)) &&
          (coupon.maxUses === null || coupon.usedCount < coupon.maxUses) &&
          (serverTotal >= coupon.minBookingAmount);
        if (valid) {
          if (coupon.discountType === 'percentage') {
            discountAmount = (serverTotal * coupon.discountValue) / 100;
            if (coupon.maxDiscount) discountAmount = Math.min(discountAmount, coupon.maxDiscount);
          } else {
            discountAmount = Math.min(coupon.discountValue, serverTotal);
          }
          discountAmount = Math.round(discountAmount);
          finalTotal = Math.max(1, serverTotal - discountAmount);
          appliedCoupon = coupon;
        }
      }
    }

    let verifiedPaymentDetails = null;
    let fetchedServicePayment = null;
    if (paymentDetails?.razorpay_order_id && paymentDetails?.razorpay_payment_id && paymentDetails?.razorpay_signature) {
      const sign = `${paymentDetails.razorpay_order_id}|${paymentDetails.razorpay_payment_id}`;
      const expectedSign = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(sign.toString())
        .digest('hex');

      if (paymentDetails.razorpay_signature !== expectedSign) {
        return res.status(400).json({ success: false, message: 'Invalid payment signature' });
      }

      try {
        const Razorpay = require('razorpay');
        const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
        fetchedServicePayment = await razorpay.payments.fetch(paymentDetails.razorpay_payment_id);
        if (fetchedServicePayment.status === 'authorized' && !fetchedServicePayment.captured) {
          await razorpay.payments.capture(paymentDetails.razorpay_payment_id, fetchedServicePayment.amount, 'INR');
          fetchedServicePayment.captured = true;
        }
        if (fetchedServicePayment.status === 'failed' || fetchedServicePayment.status === 'refunded') {
          return res.status(400).json({ success: false, message: 'Payment is not valid for booking confirmation' });
        }
        if (Number.isFinite(Number(fetchedServicePayment.amount)) && Math.round(Number(fetchedServicePayment.amount)) + 100 < Math.round(finalTotal * 100)) {
          if (fetchedServicePayment.captured) {
            await razorpay.payments.refund(paymentDetails.razorpay_payment_id, {
              amount: Math.round(Number(fetchedServicePayment.amount)),
              speed: 'normal',
              notes: { reason: 'Service payment amount mismatch' }
            }).catch(() => {});
          }
          return res.status(400).json({ success: false, message: 'Payment amount verification failed: paid amount does not match booking total' });
        }
      } catch (svcPayErr) {
        console.warn('[ServiceBooking] Payment fetch/capture check:', svcPayErr.error?.description || svcPayErr.message);
      }

      verifiedPaymentDetails = {
        razorpay_order_id: paymentDetails.razorpay_order_id,
        razorpay_payment_id: paymentDetails.razorpay_payment_id,
        razorpay_signature: paymentDetails.razorpay_signature,
        paidAt: new Date()
      };
    }

    const isPaidBooking = Boolean(verifiedPaymentDetails);
    const confirmationHours = svc.confirmationHours || 3;
    const confirmationDeadline = isPaidBooking
      ? calculateServiceConfirmationDeadline(svc, confirmationHours)
      : undefined;

    const booking = await ServiceBooking.create({
      service: serviceId,
      vendor:  svc.vendor,
      customer: authUser?._id,
      eventDate: new Date(eventDate),
      customerInfo: {
        ...customerInfo,
        gstNumber: customerInfo?.gstNumber || authUser?.gstNumber || '',  // Save customer GST
      },
      serviceSnapshot: { 
        title: svc.title, 
        category: svc.category, 
        companyName: svc.companyName, 
        city: svc.city, 
        state: svc.state,
        gstNumber: vendorGST,
        hasGST: vendorHasGST
      },
      items: sanitizedItems,
      pricing: {
        subtotal,
        cgstPct:             safeCgstPct,
        sgstPct:             safeSgstPct,
        serviceCGST:         safeServiceCGST,
        serviceCgst:         safeServiceCGST,
        serviceSGST:         safeServiceSGST,
        serviceSgst:         safeServiceSGST,
        platformFeeType:     calc.feeType,
        platformFeeValue:    calc.feeValue,
        platformFeePct,
        platformFee:         serverPlatformFee,
        platformCgstPct,
        platformSgstPct,
        platformFeeCGST:     serverPlatformFeeCGST,
        platformFeeSGST:     serverPlatformFeeSGST,
        platformFeeGST:      serverPlatformFeeGST,
        platformFeeGst:      serverPlatformFeeGST,
        platformFeeSlabLabel: calc.slabLabel,
        vendorFeeType:       vendorFeeCalc.feeType || 'percentage',
        vendorFeeValue:      Number(vendorFeeCalc.feeValue || 0),
        vendorPlatformFee:   Number(vendorFeeCalc.vendorPlatformFee || 0),
        vendorPlatformFeeGST: Number(vendorFeeCalc.vendorPlatformFeeGST || 0),
        vendorFeeSlabLabel:  vendorFeeCalc.slabLabel || '',
        discount:            discountAmount,
        total:               finalTotal
      },
      coupon: appliedCoupon ? { 
        couponId: appliedCoupon._id, 
        code: appliedCoupon.code, 
        discountAmount,
        isVendorSponsored: !!(appliedCoupon.service || appliedCoupon.serviceVendor)
      } : undefined,
      amount: isPaidBooking ? finalTotal : undefined,
      status: isPaidBooking ? 'pending' : (status || 'enquiry'),
      paymentStatus: isPaidBooking ? 'paid' : (paymentStatus || 'pending'),
      paymentDetails: isPaidBooking ? verifiedPaymentDetails : undefined,
      confirmationDeadline
    });
    console.log('[ServiceBooking] Created:', booking.bookingNumber, '| pricing:', JSON.stringify(booking.pricing));

    // Bump enquiry count + coupon usage
    await VendorService.findByIdAndUpdate(serviceId, { $inc: { totalEnquiries: 1 } });
    if (appliedCoupon) {
      appliedCoupon.usedCount += 1;
      appliedCoupon.usages.push({ discountAmount, usedAt: new Date() });
      await appliedCoupon.save();
    }

    if (verifiedPaymentDetails?.razorpay_order_id) {
      const PaymentAttempt = require('./models/PaymentAttempt');
      await PaymentAttempt.updateMany(
        { razorpayOrderId: verifiedPaymentDetails.razorpay_order_id },
        {
          $set: {
            status: 'paid',
            razorpayPaymentId: verifiedPaymentDetails.razorpay_payment_id || '',
            createdRecordId: String(booking._id)
          }
        }
      ).catch(() => {});
    }

    try {
      await sendBookingNotifications(booking, isPaidBooking ? 'created' : 'enquiry', { bookingType: 'service' });
    } catch (notifyErr) {
      console.error('[ServiceBooking] Failed to send creation notifications:', notifyErr.message);
    }

    res.status(201).json({ success: true, booking, bookingNumber: booking.bookingNumber, quotationNumber: booking.quotationNumber || booking.bookingNumber, discountAmount, finalTotal });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Helper: resolve serviceId which may be a MongoDB ObjectId OR a slug
async function resolveServiceId(serviceId) {
  if (!serviceId) return null;
  const VendorService = require('./models/VendorService');
  const isObjectId = /^[a-f\d]{24}$/i.test(serviceId);
  if (isObjectId) return serviceId; // already an ObjectId string
  const svc = await VendorService.findOne({ slug: serviceId }).select('_id');
  return svc ? svc._id.toString() : null;
}

async function getOptionalAuthenticatedUser(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return null;

  try {
    const jwt = require('jsonwebtoken');
    const User = require('./models/User');
    const decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
    return await User.findById(decoded.id).select('name email phone role gstNumber companyName');
  } catch (error) {
    console.warn('[ServiceBooking] Ignoring invalid optional auth token:', error.message);
    return null;
  }
}

// GET/POST service coupons (public)
app.get('/api/service-coupons', async (req, res) => {
  try {
    const Coupon = require('./models/Coupon');
    const { serviceId: rawServiceId } = req.query;
    if (!rawServiceId) return res.status(400).json({ success: false, message: 'serviceId is required' });

    // Resolve slug → ObjectId if needed
    const serviceId = await resolveServiceId(rawServiceId);

    const now = new Date();
    const coupons = await Coupon.find({
      isActive: true,
      $or: [{ service: serviceId }, { service: null, venue: null }],
      $and: [
        { $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] },
        { $or: [{ maxUses: null }, { $expr: { $lt: ['$usedCount', '$maxUses'] } }] }
      ]
    })
      .select('code discountType discountValue maxDiscount minBookingAmount')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({ success: true, coupons });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

app.post('/api/service-coupons/validate', async (req, res) => {
  try {
    const Coupon = require('./models/Coupon');
    const { code, serviceId: rawServiceId, bookingAmount } = req.body;

    // Resolve slug → ObjectId if needed
    const serviceId = await resolveServiceId(rawServiceId);

    let coupon = await Coupon.findOne({ code: code.toUpperCase().trim(), service: serviceId, isActive: true });
    if (!coupon) coupon = await Coupon.findOne({ code: code.toUpperCase().trim(), service: null, venue: null, isActive: true });
    if (!coupon) return res.status(404).json({ success: false, message: 'Invalid coupon code' });
    const now = new Date();
    if (coupon.expiryDate && now > new Date(coupon.expiryDate)) return res.status(400).json({ success: false, message: 'Coupon expired' });
    if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) return res.status(400).json({ success: false, message: 'Coupon limit reached' });
    if (bookingAmount < coupon.minBookingAmount) return res.status(400).json({ success: false, message: `Min booking ₹${coupon.minBookingAmount} required` });
    let discountAmount = coupon.discountType === 'percentage'
      ? Math.min((bookingAmount * coupon.discountValue) / 100, coupon.maxDiscount || Infinity)
      : Math.min(coupon.discountValue, bookingAmount);
    discountAmount = Math.round(discountAmount);
    res.json({
      success: true,
      coupon: {
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        maxDiscount: coupon.maxDiscount || null,
        minBookingAmount: coupon.minBookingAmount || 0
      },
      discountAmount
    });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// GET customer's own service bookings (by email match since guest allowed)
app.get('/api/customer/service-bookings', async (req, res) => {
  try {
    const ServiceBooking = require('./models/ServiceBooking');
    const { protect } = require('./middleware/auth');
    // inline auth check
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ success: false, message: 'Not authorized' });
    const jwt = require('jsonwebtoken');
    const decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
    const User = require('./models/User');
    const user = await User.findById(decoded.id).select('email phone');
    if (!user) return res.status(401).json({ success: false, message: 'Not authorized' });

    const bookings = await ServiceBooking.find({
      $or: [
        { customer: user._id },
        { 'customerInfo.email': user.email }
      ]
    }).populate('service', 'title category featuredImage city state')
      .populate('vendor', 'name companyName')
      .sort('-createdAt');

    res.json({ success: true, bookings });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.patch('/api/service-bookings/:id/downloaded', async (req, res) => {
  try {
    const ServiceBooking = require('./models/ServiceBooking');
    const ServiceQuotationDownload = require('./models/ServiceQuotationDownload');
    const { action = 'download' } = req.body;

    const booking = await ServiceBooking.findById(req.params.id)
      .populate('service', 'title category companyName city state')
      .populate('vendor', 'name');

    if (!booking) return res.status(404).json({ success: false, message: 'Not found' });

    // Light ownership check — verify caller knows the booking email (guest) or is authenticated owner
    const callerEmail = req.body.callerEmail || '';
    const jwt = require('jsonwebtoken');
    const authHeader = req.headers.authorization;
    let isAuthorized = false;

    if (authHeader) {
      try {
        const decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
        const User = require('./models/User');
        const user = await User.findById(decoded.id).select('email role');
        if (user && (user.role === 'admin' || user.email === booking.customerInfo?.email)) {
          isAuthorized = true;
        }
      } catch {}
    }
    // Guest: must provide matching email
    if (!isAuthorized && callerEmail && callerEmail.toLowerCase() === booking.customerInfo?.email?.toLowerCase()) {
      isAuthorized = true;
    }
    if (!isAuthorized) return res.status(403).json({ success: false, message: 'Not authorized' });

    // Update downloadedAt on booking
    booking.downloadedAt = new Date();
    await booking.save();

    // Store in ServiceQuotationDownload
    await ServiceQuotationDownload.create({
      serviceBooking: booking._id,
      service:  booking.service?._id,
      vendor:   booking.vendor?._id,
      quotationNumber: booking.quotationNumber || booking.bookingNumber,
      action,
      totalAmount: booking.pricing?.total,
      serviceSnapshot: booking.serviceSnapshot,
      customerSnapshot: {
        name:      booking.customerInfo?.name,
        email:     booking.customerInfo?.email,
        phone:     booking.customerInfo?.phone,
        company:   booking.customerInfo?.company,
        eventName: booking.customerInfo?.eventName,
      },
      eventDate: booking.eventDate,
      priceSnapshot: {
        subtotal:      booking.pricing?.subtotal,
        serviceCGST:   booking.pricing?.serviceCGST,
        serviceSGST:   booking.pricing?.serviceSGST,
        platformFee:   booking.pricing?.platformFee,
        platformFeeGST: booking.pricing?.platformFeeGST,
        discount:      booking.pricing?.discount || 0,
        couponCode:    booking.coupon?.code,
        total:         booking.pricing?.total,
      },
    });

    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// PUT /api/service-bookings/:id/confirm (vendor/admin only)
app.put('/api/service-bookings/:id/confirm', require('./middleware/auth').protect, async (req, res) => {
  try {
    const ServiceBooking = require('./models/ServiceBooking');
    const VendorService = require('./models/VendorService');
    const booking = await ServiceBooking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    // Authorization: only the service vendor (or vendor_staff) or admin can confirm
    const effectiveVendorId = req.user.role === 'vendor_staff' ? String(req.user.staffOwner || '') : req.user.id;
    const isVendor = (req.user.role === 'vendor' || req.user.role === 'vendor_staff') && effectiveVendorId === booking.vendor?.toString();
    const isAdmin = req.user.role === 'admin' || req.user.role === 'subadmin';
    if (!isVendor && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized to confirm this booking' });
    }

    if (booking.status !== 'pending') {
      return res.status(400).json({ success: false, message: `Booking cannot be confirmed in its current state (status: ${booking.status})` });
    }

    if (isVendor) {
      try {
        const {
          getEffectiveEntitySubscription,
          getIstMonthBounds
        } = require('./controllers/subscriptionController');
        const subInfo = await getEffectiveEntitySubscription({
          userId: booking.vendor,
          role: 'vendor',
          serviceId: booking.service
        });
        const monthlyLimit = subInfo.details?.limits?.monthlyOnlineBookings ?? 3;
        if (monthlyLimit !== Infinity && typeof monthlyLimit === 'number' && monthlyLimit < 99999) {
          const { monthStart, monthEnd } = getIstMonthBounds();
          const countThisMonth = await ServiceBooking.countDocuments({
            service: booking.service,
            status: { $in: ['confirmed', 'completed'] },
            createdAt: { $gte: monthStart, $lt: monthEnd }
          });
          if (countThisMonth >= monthlyLimit) {
            return res.status(403).json({
              success: false,
              limitReached: true,
              requiresUpgrade: true,
              message: `Monthly online booking limit (${monthlyLimit}/month) reached for this service under ${subInfo.details?.name || 'Free Plan'}. Upgrade service subscription for Unlimited online bookings.`
            });
          }
        }
      } catch (subErr) {
        console.error('[ServiceBooking] Subscription quota check error:', subErr.message);
      }
    }

    booking.status = 'confirmed';
    await booking.save();

    // Increment vendor service booking count
    await VendorService.findByIdAndUpdate(booking.service, { $inc: { totalBookings: 1 } });

    try {
      await sendBookingNotifications(booking, 'confirmed', { bookingType: 'service' });
    } catch (notifyErr) {
      console.error('[ServiceBooking] Failed to send confirmed notifications:', notifyErr.message);
    }

    res.json({ success: true, message: 'Booking confirmed successfully', booking });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// PUT /api/service-bookings/:id/complete (vendor/admin only)
app.put('/api/service-bookings/:id/complete', require('./middleware/auth').protect, async (req, res) => {
  try {
    const ServiceBooking = require('./models/ServiceBooking');
    const booking = await ServiceBooking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    // Authorization: only the service vendor or admin can complete
    const isVendor = req.user.id === booking.vendor?.toString();
    const isAdmin = req.user.role === 'admin';
    if (!isVendor && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized to complete this booking' });
    }

    if (booking.status !== 'confirmed') {
      return res.status(400).json({ success: false, message: `Booking can only be marked completed after confirmation (current status: ${booking.status})` });
    }

    // Date/time validation for completing service bookings
    if (booking.eventDate) {
      const eventDate = new Date(booking.eventDate);
      const now = new Date();
      
      // Check if current time is after event date
      if (now <= eventDate) {
        return res.status(400).json({
          success: false,
          message: 'Booking can only be completed after the event date'
        });
      }
    }

    booking.status = 'completed';
    await booking.save();

    // Trigger Automatic Settlement for Service
    try {
      const { settleBooking } = require('./utils/settlementHelper');
      settleBooking(booking._id, 'service').catch(err => {
        console.error(`[SETTLEMENT] Automatic service settlement hook failed for completed route ${booking.bookingNumber}:`, err);
      });
    } catch (settleErr) {
      console.error(`[SETTLEMENT] Failed to initialize service settlement trigger in complete route for ${booking.bookingNumber}:`, settleErr);
    }

    try {
      await sendBookingNotifications(booking, 'completed', { bookingType: 'service' });
    } catch (notifyErr) {
      console.error('[ServiceBooking] Failed to send completed notifications:', notifyErr.message);
    }

    res.json({ success: true, message: 'Booking marked as completed successfully', booking });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// PUT /api/service-bookings/:id/cancel (customer/vendor/admin cancellation with auto-refund)
app.put('/api/service-bookings/:id/cancel', require('./middleware/auth').protect, async (req, res) => {
  try {
    const ServiceBooking = require('./models/ServiceBooking');
    const Razorpay = require('razorpay');
    const { reason } = req.body;

    const booking = await ServiceBooking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    if (!['pending', 'confirmed'].includes(booking.status)) {
      return res.status(400).json({ success: false, message: 'Booking cannot be cancelled in its current state' });
    }

    // Authorization check: "customer or jiski serivce hai wo hi cancel kar sakta hai bas"
    const isCustomer = req.user.id === booking.customer?.toString() || req.user.email?.toLowerCase() === booking.customerInfo?.email?.toLowerCase();
    const isVendor = req.user.id === booking.vendor?.toString();
    const isAdmin = req.user.role === 'admin';

    if (!isCustomer && !isVendor && !isAdmin) {
      return res.status(403).json({ success: false, message: 'You are not authorized to cancel this booking' });
    }

    const role = req.user.role;

    // Refund policy
    const eventDateTime = new Date(booking.eventDate);
    const now = new Date();
    const hoursUntilEvent = (eventDateTime - now) / (1000 * 60 * 60);

    let refundAmount = 0;
    let refundEligible = false;
    let refundPolicy = '';

    if (isCustomer && !isAdmin) {
      const totalPaid = booking.amount || booking.pricing?.total || 0;
      if (hoursUntilEvent >= 48) {
        refundEligible = true;
        refundAmount = totalPaid;
        refundPolicy = 'Full refund (cancelled 48+ hours before event)';
      } else if (hoursUntilEvent >= 24) {
        refundEligible = true;
        refundAmount = Math.round(totalPaid * 0.5);
        refundPolicy = '50% refund (cancelled 24–48 hours before event)';
      } else {
        refundEligible = false;
        refundAmount = 0;
        refundPolicy = 'No refund (cancelled less than 24 hours before event)';
      }
    } else {
      // Vendor or Admin cancel -> 100% refund
      refundEligible = true;
      refundAmount = booking.amount || booking.pricing?.total || 0;
      refundPolicy = `Full refund (cancelled by ${role === 'vendor' ? 'service provider' : 'admin'})`;
    }

    // Process Razorpay refund
    let refundResult = { success: false, reason: 'No refund applicable' };

    if (refundEligible && booking.paymentStatus === 'paid' && refundAmount > 0) {
      if (!booking.paymentDetails?.razorpay_payment_id) {
        refundResult = { success: false, reason: 'No Razorpay payment ID stored on booking' };
      } else {
        try {
          const razorpay = new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID,
            key_secret: process.env.RAZORPAY_KEY_SECRET
          });

          const refund = await razorpay.payments.refund(
            booking.paymentDetails.razorpay_payment_id,
            {
              amount: Math.round(refundAmount * 100),
              speed: 'normal',
              notes: { bookingNumber: booking.bookingNumber, reason: reason || refundPolicy }
            }
          );
          refundResult = { success: true, ...normalizeRefundAttempt(refund, refundPolicy) };
        } catch (err) {
          console.error(`[SVC-CANCEL] Refund error:`, err);
          refundResult = { success: false, reason: err.error?.description || err.message };
        }
      }
    }

    booking.status = 'cancelled';
    booking.cancellationReason = reason || refundPolicy;
    booking.cancelledBy = req.user.id;
    booking.cancelledByRole = isAdmin ? 'admin' : (isVendor ? 'vendor' : 'customer');
    booking.cancellationType = 'manual';
    booking.refundDetails = {
      refundAmount,
      refundStatus: !refundEligible || booking.paymentStatus !== 'paid'
        ? 'pending'
        : refundResult.success ? refundResult.refundStatus : 'failed',
      refundId: refundResult.refundId || null,
      refundedAt: refundResult.success ? refundResult.refundedAt : null,
      refundReason: refundPolicy
    };

    if (refundResult.success && refundResult.refundStatus === 'processed') {
      booking.paymentStatus = 'refunded';
    }

    await booking.save();

    try {
      await sendBookingNotifications(booking, 'cancelled', { bookingType: 'service' });
    } catch (notifyErr) {
      console.error('[ServiceBooking] Failed to send cancelled notifications:', notifyErr.message);
    }

    res.json({
      success: true,
      message: 'Booking cancelled successfully',
      refundEligible,
      refundAmount,
      refundPolicy,
      refundProcessed: refundResult.refundStatus === 'processed',
      refundInitiated: refundResult.success,
      refundFailReason: !refundResult.success ? refundResult.reason : undefined,
      booking
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

app.use('/api/bookings', require('./routes/bookings'));
app.use('/api/offline-bookings', require('./routes/offlineBookings'));
app.use('/api/upload', require('./routes/upload'));
app.use('/api/payment', require('./routes/payment'));
app.use(['/api/terms', '/api/terms-conditions'], require('./routes/terms'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/venues', require('./routes/venueReviews'));
app.use('/api/notifications', require('./routes/notifications'));

// Public coupon validation
const { validateCoupon } = require('./controllers/couponController');
app.post('/api/coupons/validate', require('./middleware/auth').protect, validateCoupon);

// Public hero slides route
const { getActiveHeroSlides, getPublicContactSettings } = require('./controllers/adminController');
app.get('/api/hero-slides', getActiveHeroSlides);
app.get('/api/contact-settings', getPublicContactSettings);

// FAQ routes
app.use('/api/faqs', require('./routes/faqs'));

// Blog routes
app.use('/api/blogs', require('./routes/blog'));

// Chatbot routes
app.use('/api/chatbot', require('./routes/chatbot'));
app.use('/api/auth-images', require('./routes/authImages'));
app.use('/api/popup', require('./routes/popup'));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date() });
});

if (process.env.NODE_ENV === 'test') {
  app.get('/__test/storage/:id', (req, res) => {
    const { getTestUpload } = require('./config/storage');
    const upload = getTestUpload(req.params.id);
    if (!upload) return res.status(404).end();
    res.set('Cache-Control', 'no-store').type(upload.contentType).send(upload.buffer);
  });
}

// Global error handler — never leak stack traces in production
app.use((err, req, res, next) => {
  const isDev = process.env.NODE_ENV !== 'production';
  if (isDev) console.error(err.stack);
  else console.error(`[ERROR] ${req.method} ${req.originalUrl} → ${err.message}`);

  // Don't expose internal error details in production
  res.status(err.status || 500).json({
    success: false,
    message: isDev ? err.message : 'Something went wrong. Please try again.',
    ...(isDev && { stack: err.stack })
  });
});

const PORT = process.env.PORT || 5000;

const getSecretDiagnostics = (value) => {
  if (!value) {
    return { configured: false, length: 0 };
  }

  const crypto = require('crypto');
  const firstCharCode = value.charCodeAt(0);
  const lastCharCode = value.charCodeAt(value.length - 1);

  return {
    configured: true,
    length: value.length,
    sha256Prefix: crypto.createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 12),
    hasEdgeWhitespace: value.trim() !== value,
    startsWithQuote: firstCharCode === 34 || firstCharCode === 39,
    endsWithQuote: lastCharCode === 34 || lastCharCode === 39,
    firstCharCode,
    lastCharCode
  };
};

const logRazorpayWebhookConfig = () => {
  console.log('[RAZORPAY_CONFIG]', JSON.stringify({
    keyIdPrefix: process.env.RAZORPAY_KEY_ID ? process.env.RAZORPAY_KEY_ID.slice(0, 8) : null,
    webhookSecret: getSecretDiagnostics(process.env.RAZORPAY_WEBHOOK_SECRET)
  }));
};

const startServer = async () => {
  try {
    await connectDB();
    if (process.env.NODE_ENV === 'test') {
      console.log('[TEST] Background cron jobs disabled');
    } else {
      startAutoCancelCron();
      startAutoDeleteCron();
      startSubscriptionReminderCron();
      startEventReminderCron();
    }

    const onListening = () => {
      console.log(`🚀 Server running on port ${PORT}`);
      logRazorpayWebhookConfig();

      // Pre-warm public venues & vendor pools quietly so first page load hits cache (<5ms)
      setTimeout(() => {
        const http = require('http');
        const warmUrls = [
          `http://127.0.0.1:${PORT}/api/venues?limit=24&sort=recommended`,
          `http://127.0.0.1:${PORT}/api/venues?page=1&limit=16&sort=recommended`,
          `http://127.0.0.1:${PORT}/api/vendor-services?grouped=true`,
          `http://127.0.0.1:${PORT}/api/vendor-services?limit=16`
        ];
        warmUrls.forEach((u) => {
          http.get(u, (r) => r.resume()).on('error', () => {});
        });
      }, 1500).unref();
    };

    if (process.env.NODE_ENV === 'test') {
      app.listen(PORT, '127.0.0.1', onListening);
    } else {
      app.listen(PORT, onListening);
    }
  } catch (error) {
    console.error('❌ Server startup failed:', error.message);
    process.exit(1);
  }
};

startServer();
