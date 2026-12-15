const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect, authorize } = require('../middleware/auth');
const User = require('../models/User');
const { EmailMarketingContact, EmailCampaignLog } = require('../models/EmailMarketing');
const { sendEmail } = require('../utils/emailService');

const uploadAttachments = multer({
  storage: multer.memoryStorage(),
  limits: { files: 5, fileSize: 10 * 1024 * 1024 }
});

const parseJsonArrayField = (val) => {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const ALLOWED_ROLES = ['customer', 'owner', 'vendor', 'ambassador', 'employee', 'subadmin'];

const requireEmailMarketingPerm = (req, res, next) => {
  if (req.user?.role === 'admin') return next();
  if (req.user?.role === 'subadmin') {
    const perms = req.user.permissions || {};
    const hasEmailPerm = typeof perms.emailMarketing === 'boolean' ? perms.emailMarketing : perms.notifications === true;
    if (hasEmailPerm) return next();
  }
  return res.status(403).json({ success: false, message: "You don't have permission to access email marketing" });
};

router.use(protect, authorize('admin', 'subadmin'), requireEmailMarketingPerm);

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());

const parseCsvLines = (csvText = '') => {
  const lines = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitRow = (line) => {
    const cells = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  const firstCells = splitRow(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCells.some((c) => c.includes('email'));
  const startIdx = hasHeader ? 1 : 0;

  let emailIdx = hasHeader ? firstCells.findIndex((c) => c.includes('email')) : 1;
  let nameIdx = hasHeader ? firstCells.findIndex((c) => c.includes('name')) : 0;
  let phoneIdx = hasHeader ? firstCells.findIndex((c) => c.includes('phone') || c.includes('mobile')) : 2;
  let roleIdx = hasHeader ? firstCells.findIndex((c) => c.includes('role') || c.includes('type')) : 3;
  let cityIdx = hasHeader ? firstCells.findIndex((c) => c.includes('city')) : 4;
  let tagIdx = hasHeader ? firstCells.findIndex((c) => c.includes('tag')) : 5;

  if (emailIdx < 0) emailIdx = 0;

  const parsed = [];
  for (let i = startIdx; i < lines.length; i += 1) {
    const row = splitRow(lines[i]);
    const email = String(row[emailIdx] || '').trim().toLowerCase();
    if (!isValidEmail(email)) continue;
    parsed.push({
      name: nameIdx >= 0 ? String(row[nameIdx] || '').trim() : '',
      email,
      phone: phoneIdx >= 0 ? String(row[phoneIdx] || '').trim() : '',
      roleLabel: roleIdx >= 0 && row[roleIdx] ? String(row[roleIdx]).trim() : 'external',
      city: cityIdx >= 0 ? String(row[cityIdx] || '').trim() : '',
      tag: tagIdx >= 0 && row[tagIdx] ? String(row[tagIdx]).trim() : 'csv-import'
    });
  }
  return parsed;
};

// GET /api/admin/email-marketing/audience-summary
router.get('/audience-summary', async (req, res) => {
  try {
    const [roleCounts, externalCount, subscribedExternalCount] = await Promise.all([
      User.aggregate([
        { $match: { isDeleted: { $ne: true }, role: { $in: ALLOWED_ROLES }, email: { $exists: true, $ne: '' } } },
        { $group: { _id: '$role', count: { $sum: 1 }, activeCount: { $sum: { $cond: [{ $ne: ['$isActive', false] }, 1, 0] } } } }
      ]),
      EmailMarketingContact.countDocuments(),
      EmailMarketingContact.countDocuments({ isSubscribed: true })
    ]);

    const roles = {};
    ALLOWED_ROLES.forEach((r) => { roles[r] = { total: 0, active: 0 }; });
    roleCounts.forEach((item) => {
      roles[item._id] = { total: item.count, active: item.activeCount };
    });

    res.json({
      success: true,
      roles,
      external: { total: externalCount, subscribed: subscribedExternalCount }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/admin/email-marketing/users?roles=customer,owner&search=
router.get('/users', async (req, res) => {
  try {
    const { roles, search = '', activeOnly = 'true', limit = 200 } = req.query;
    const roleList = roles
      ? String(roles).split(',').map((r) => r.trim()).filter((r) => ALLOWED_ROLES.includes(r))
      : ALLOWED_ROLES;

    const query = {
      isDeleted: { $ne: true },
      role: { $in: roleList.length > 0 ? roleList : ALLOWED_ROLES },
      email: { $exists: true, $ne: '' }
    };
    if (activeOnly === 'true') query.isActive = { $ne: false };
    if (search.trim()) {
      const q = search.trim();
      query.$or = [
        { name: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { city: { $regex: q, $options: 'i' } }
      ];
    }

    const users = await User.find(query)
      .select('name email role phone city isActive')
      .sort('-createdAt')
      .limit(Math.min(500, parseInt(limit, 10) || 200))
      .lean();

    res.json({ success: true, count: users.length, users });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/admin/email-marketing/sample-csv
router.get('/sample-csv', (req, res) => {
  const sample = [
    'name,email,phone,role,city,tag',
    'Rahul Sharma,rahul.sharma@example.com,9876543210,customer,Indore,corporate-lead',
    'Priya Verma,priya.hotels@example.com,9826012345,owner,Bhopal,venue-partner',
    'Karan Caterers,karan.events@example.com,9981122334,vendor,Mumbai,catering-prospect'
  ].join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="rentalmeet-email-contacts-sample.csv"');
  res.send(sample);
});

// GET /api/admin/email-marketing/contacts
router.get('/contacts', async (req, res) => {
  try {
    const { search = '', tag = 'all' } = req.query;
    const query = {};
    if (tag && tag !== 'all') query.tag = tag;
    if (search.trim()) {
      const q = search.trim();
      query.$or = [
        { name: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { city: { $regex: q, $options: 'i' } },
        { tag: { $regex: q, $options: 'i' } }
      ];
    }
    const contacts = await EmailMarketingContact.find(query).sort('-createdAt').lean();
    res.json({ success: true, count: contacts.length, contacts });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/admin/email-marketing/contacts (Add manually one by one)
router.post('/contacts', async (req, res) => {
  try {
    const { name = '', email, phone = '', roleLabel = 'external', city = '', tag = 'manual' } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ success: false, message: 'Valid email address is required' });
    }

    const existing = await EmailMarketingContact.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(400).json({ success: false, message: 'This email already exists in your marketing list' });
    }

    const contact = await EmailMarketingContact.create({
      name: String(name || '').trim(),
      email: normalizedEmail,
      phone: String(phone || '').trim(),
      roleLabel: String(roleLabel || 'external').trim(),
      city: String(city || '').trim(),
      tag: String(tag || 'manual').trim(),
      source: 'manual',
      addedBy: req.user._id
    });

    res.status(201).json({ success: true, contact, message: 'Contact added successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/admin/email-marketing/contacts/import-csv
router.post('/contacts/import-csv', async (req, res) => {
  try {
    const { csvText, rows } = req.body;
    let parsed = Array.isArray(rows) ? rows : parseCsvLines(csvText);

    parsed = parsed
      .map((r) => ({
        name: String(r.name || '').trim(),
        email: String(r.email || '').trim().toLowerCase(),
        phone: String(r.phone || '').trim(),
        roleLabel: String(r.roleLabel || r.role || 'external').trim(),
        city: String(r.city || '').trim(),
        tag: String(r.tag || 'csv-import').trim()
      }))
      .filter((r) => isValidEmail(r.email));

    if (parsed.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid email rows found in CSV' });
    }

    const uniqueByEmail = new Map();
    parsed.forEach((row) => uniqueByEmail.set(row.email, row));
    const uniqueRows = Array.from(uniqueByEmail.values());

    const existingEmails = new Set(
      (await EmailMarketingContact.find({ email: { $in: uniqueRows.map((r) => r.email) } }).select('email').lean())
        .map((c) => c.email)
    );

    const toInsert = uniqueRows
      .filter((r) => !existingEmails.has(r.email))
      .map((r) => ({ ...r, source: 'csv', addedBy: req.user._id }));

    if (toInsert.length > 0) {
      await EmailMarketingContact.insertMany(toInsert, { ordered: false });
    }

    res.json({
      success: true,
      insertedCount: toInsert.length,
      skippedDuplicates: uniqueRows.length - toInsert.length,
      message: `Imported ${toInsert.length} contact(s) (${uniqueRows.length - toInsert.length} duplicates skipped)`
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/admin/email-marketing/contacts/:id
router.delete('/contacts/:id', async (req, res) => {
  try {
    const deleted = await EmailMarketingContact.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, message: 'Contact not found' });
    res.json({ success: true, message: 'Contact removed' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/admin/email-marketing/send
router.post('/send', uploadAttachments.array('attachments', 5), async (req, res) => {
  try {
    const rawBody = req.body || {};
    const subject = rawBody.subject;
    const htmlBody = rawBody.htmlBody;
    const roles = parseJsonArrayField(rawBody.roles);
    const selectedUserIds = parseJsonArrayField(rawBody.selectedUserIds);
    const includeAllExternal = rawBody.includeAllExternal === true || rawBody.includeAllExternal === 'true';
    const selectedExternalIds = parseJsonArrayField(rawBody.selectedExternalIds);
    const manualEmails = parseJsonArrayField(rawBody.manualEmails);
    const activeUsersOnly = rawBody.activeUsersOnly === undefined
      ? true
      : (rawBody.activeUsersOnly === true || rawBody.activeUsersOnly === 'true');

    const mailAttachments = Array.isArray(req.files) && req.files.length > 0
      ? req.files.map((f) => ({
          filename: f.originalname,
          content: f.buffer,
          contentType: f.mimetype || 'application/octet-stream'
        }))
      : [];
    const attachmentNames = mailAttachments.map((a) => a.filename);

    if (!String(subject || '').trim() || !String(htmlBody || '').trim()) {
      return res.status(400).json({ success: false, message: 'Email subject and content are required' });
    }

    const recipientMap = new Map(); // email -> { email, name }

    // 1. Existing registered users (role-wise or explicitly selected IDs)
    const cleanRoles = Array.isArray(roles) ? roles.filter((r) => ALLOWED_ROLES.includes(r)) : [];
    if (cleanRoles.length > 0 || (Array.isArray(selectedUserIds) && selectedUserIds.length > 0)) {
      const userQuery = { isDeleted: { $ne: true }, email: { $exists: true, $ne: '' } };
      if (activeUsersOnly) userQuery.isActive = { $ne: false };
      if (Array.isArray(selectedUserIds) && selectedUserIds.length > 0) {
        userQuery._id = { $in: selectedUserIds };
      } else {
        userQuery.role = { $in: cleanRoles };
      }
      const matchedUsers = await User.find(userQuery).select('name email').lean();
      matchedUsers.forEach((u) => {
        const em = String(u.email || '').trim().toLowerCase();
        if (isValidEmail(em) && !recipientMap.has(em)) {
          recipientMap.set(em, { email: em, name: u.name || 'Partner' });
        }
      });
    }

    // 2. External CSV / Manual contacts
    if (includeAllExternal || (Array.isArray(selectedExternalIds) && selectedExternalIds.length > 0)) {
      const extQuery = { isSubscribed: true };
      if (!includeAllExternal && selectedExternalIds.length > 0) {
        extQuery._id = { $in: selectedExternalIds };
      }
      const matchedExt = await EmailMarketingContact.find(extQuery).select('name email').lean();
      matchedExt.forEach((c) => {
        const em = String(c.email || '').trim().toLowerCase();
        if (isValidEmail(em) && !recipientMap.has(em)) {
          recipientMap.set(em, { email: em, name: c.name || 'Friend' });
        }
      });
    }

    // 3. One-off ad-hoc emails typed directly
    if (Array.isArray(manualEmails)) {
      manualEmails.forEach((entry) => {
        const em = String(typeof entry === 'string' ? entry : entry?.email || '').trim().toLowerCase();
        const nm = typeof entry === 'object' ? String(entry?.name || '').trim() : '';
        if (isValidEmail(em) && !recipientMap.has(em)) {
          recipientMap.set(em, { email: em, name: nm || 'Friend' });
        }
      });
    }

    const recipients = Array.from(recipientMap.values());
    if (recipients.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid recipients selected for this campaign' });
    }

    let sentCount = 0;
    let failedCount = 0;
    const rawHtml = String(htmlBody).trim();

    for (const r of recipients) {
      try {
        const personalized = rawHtml.replace(/\{\{\s*name\s*\}\}/gi, r.name || 'Friend');
        const wrappedHtml = `
          <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 640px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
            <div style="background: linear-gradient(135deg, #f59e0b, #ea580c); padding: 20px 24px; color: #ffffff;">
              <h2 style="margin: 0; font-size: 20px; font-weight: 800;">RentalMeet</h2>
            </div>
            <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
              ${personalized}
            </div>
            <div style="background: #f8fafc; padding: 14px 24px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0;">
              Sent via RentalMeet Email Marketing • booking@rentalmeet.com
            </div>
          </div>`;
        await sendEmail({
          email: r.email,
          subject: String(subject).trim(),
          html: wrappedHtml,
          attachments: mailAttachments
        });
        sentCount += 1;
      } catch (err) {
        failedCount += 1;
        console.error(`[EMAIL MARKETING] Failed for ${r.email}:`, err.message);
      }
    }

    const log = await EmailCampaignLog.create({
      subject: String(subject).trim(),
      htmlBody: rawHtml,
      targetType: cleanRoles.length > 0 && (includeAllExternal || selectedExternalIds.length > 0)
        ? 'mixed'
        : cleanRoles.length > 0
        ? 'existing_roles'
        : 'external_contacts',
      targetRoles: cleanRoles,
      includedExternal: Boolean(includeAllExternal || selectedExternalIds.length > 0),
      totalRecipients: recipients.length,
      sentCount,
      failedCount,
      sampleRecipients: recipients.slice(0, 10).map((r) => r.email),
      attachmentNames,
      sentBy: req.user._id
    });

    res.json({
      success: true,
      campaign: log,
      totalRecipients: recipients.length,
      sentCount,
      failedCount,
      message: `Campaign processed: ${sentCount} sent, ${failedCount} failed (of ${recipients.length})`
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/admin/email-marketing/campaigns
router.get('/campaigns', async (req, res) => {
  try {
    const campaigns = await EmailCampaignLog.find()
      .populate('sentBy', 'name email')
      .sort('-createdAt')
      .limit(100)
      .lean();
    res.json({ success: true, count: campaigns.length, campaigns });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
