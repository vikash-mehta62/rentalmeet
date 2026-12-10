'use strict';

// Safe, repeatable smoke E2E runner. It can only target the isolated test API
// and refuses to connect unless backend/.env.test names the test database.
const path = require('path');
const crypto = require('crypto');
const dotenv = require('../backend/node_modules/dotenv');
const mongoose = require('../backend/node_modules/mongoose');
const { assertTestDatabaseUri } = require('../backend/testing/testDatabaseGuard');

dotenv.config({ path: path.join(__dirname, '../backend/.env.test'), override: true });
const { databaseName } = assertTestDatabaseUri(process.env.MONGODB_URI);
const API = 'http://127.0.0.1:5001/api';
const TEST_PAYMENT_SECRET = 'rentalmeet-local-testing-only-hmac-secret';
const OTP = require('../backend/models/OtpVerification');

const stamp = Date.now();
const phoneFor = (offset) => `96${String((stamp + offset) % 100000000).padStart(8, '0')}`;
const emailFor = (role) => `e2e-${role}-${stamp}@test.invalid`;
const outcomes = [];

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => {
    if (/password|otp|token|signature|razorpay_payment_id/i.test(key)) return [key, '[REDACTED]'];
    return [key, redact(child)];
  }));
}

async function call(label, method, route, body, token) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  let data;
  try {
    const url = route === '/health' ? 'http://127.0.0.1:5001/health' : `${API}${route}`;
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    data = await response.json().catch(() => ({}));
  } catch (error) {
    const record = { label, method, route, payload: redact(body), error: error.message };
    outcomes.push(record);
    console.log(JSON.stringify(record));
    return { status: 0, data: {}, ok: false };
  }
  const record = {
    label,
    method,
    route,
    payload: redact(body),
    status: response.status,
    responseKeys: Object.keys(data || {}),
    success: data?.success,
    containsResetOtp: Object.prototype.hasOwnProperty.call(data || {}, 'otp'),
    returnedRole: data?.user?.role,
    message: data?.message,
    orderAmount: data?.order?.amount,
    orderCurrency: data?.order?.currency,
    providerPaymentStatus: data?.payment?.status,
    id: data?.booking?._id || data?.venue?._id || data?.service?._id || data?.user?.id,
    state: data?.booking?.status || data?.venue?.status || data?.service?.status || data?.profile?.status,
    bookingNumber: data?.booking?.bookingNumber,
    amount: data?.booking?.amount,
    paymentStatus: data?.booking?.paymentStatus,
    refundStatus: data?.booking?.refundDetails?.refundStatus,
    refundAmount: data?.booking?.refundDetails?.refundAmount,
    available: data?.available,
    conflictType: data?.conflictType,
    count: data?.count ?? data?.total,
    itemCount: Array.isArray(data?.venues) ? data.venues.length
      : Array.isArray(data?.services) ? data.services.length
      : Array.isArray(data?.faqs) ? data.faqs.length : undefined,
    errorCode: data?.code,
    extra: label === 'health' ? data : undefined
  };
  outcomes.push(record);
  console.log(JSON.stringify(record));
  return { status: response.status, data, ok: response.ok };
}

function must(condition, detail) {
  if (!condition) throw new Error(detail);
}

async function registerWithPhoneOtp(role, extra = {}) {
  const email = emailFor(role);
  const phone = phoneFor(role.length + Math.floor(Math.random() * 1000));
  const name = `E2E ${role} ${stamp}`;
  const sendBody = { name, phone, role };
  const sent = await call(`${role} send phone OTP`, 'POST', '/auth/send-phone-otp', sendBody);
  must(sent.status === 200 && sent.data.success, `${role} OTP send failed`);

  const savedOtp = await OTP.findOne({ phone }).select('+phoneOtp').lean();
  must(savedOtp?.phoneOtp, `${role} test OTP was not stored`);
  const verified = await call(`${role} verify phone OTP`, 'POST', '/auth/verify-phone-otp', { phone, otp: savedOtp.phoneOtp });
  must(verified.status === 200 && verified.data.success, `${role} OTP verification failed`);

  const payload = {
    name,
    email,
    phone,
    password: 'Test@1234',
    role,
    city: 'Noida',
    state: 'Uttar Pradesh',
    ...extra
  };
  const registered = await call(`${role} register`, 'POST', '/auth/register', payload);
  must(registered.status === 201 && registered.data.success, `${role} registration failed`);
  return { ...registered.data, email, phone, name };
}

async function main() {
  console.log(JSON.stringify({ label: 'target', database: databaseName, api: API }));
  const health = await call('health', 'GET', '/health');
  must(health.status === 200, 'test API health check failed');

  await mongoose.connect(process.env.MONGODB_URI);
  const roles = {};
  for (const [role, email] of [
    ['admin', 'qa-admin@test.com'],
    ['customer', 'qa-customer@test.com'],
    ['owner', 'owner1@test.com'],
    ['vendor', 'vendor1@test.com']
  ]) {
    const login = await call(`${role} seeded login`, 'POST', '/auth/login', { email, password: 'Test@1234', role });
    must(login.status === 200 && login.data.success && login.data.user?.role === role, `${role} login failed`);
    roles[role] = login.data.token;
    await call(`${role} current user`, 'GET', '/auth/me', undefined, roles[role]);
  }

  await call('wrong role login behavior', 'POST', '/auth/login', {
    email: 'vendor1@test.com', password: 'Test@1234', role: 'owner'
  });
  await call('public venues', 'GET', '/venues?limit=5&page=1');
  await call('public vendor services', 'GET', '/vendor-services?limit=5&page=1');
  await call('public venue types', 'GET', '/venue-types');
  await call('public FAQs', 'GET', '/faqs');
  await call('admin dashboard stats', 'GET', '/admin/stats', undefined, roles.admin);
  await call('owner dashboard', 'GET', '/owner/dashboard', undefined, roles.owner);
  await call('vendor stats', 'GET', '/vendor/stats', undefined, roles.vendor);
  const forbidden = await call('customer role guard', 'GET', '/admin/venues?limit=1', undefined, roles.customer);
  must(forbidden.status === 403, 'customer unexpectedly accessed admin venue endpoint');
  const supportedTerms = await call('backend current terms route', 'GET', '/terms');
  must(supportedTerms.status === 200 && supportedTerms.data.success, 'backend /terms route failed');
  const missingTerms = await call('frontend terms route mismatch', 'GET', '/terms-conditions/active');
  must(missingTerms.status === 404, 'booking page terms endpoint unexpectedly exists');
  const missingOwnerRefundRetry = await call('frontend owner refund retry route mismatch', 'POST', '/owner/bookings/000000000000000000000000/retry-refund', {}, roles.owner);
  must(missingOwnerRefundRetry.status === 404, 'owner refund retry route unexpectedly exists');
  const adminRefundRetry = await call('admin refund retry route exists', 'POST', '/admin/bookings/000000000000000000000000/retry-refund', {}, roles.admin);
  must(adminRefundRetry.status === 404 && /booking not found/i.test(adminRefundRetry.data.message || ''), 'admin refund retry route was not reached');

  // Full owner onboarding with a venue; all provider calls remain stubbed.
  const owner = await registerWithPhoneOtp('owner', {
    venueData: {
      businessName: `E2E Venue ${stamp}`,
      venueType: ['Banquet Hall'],
      capacity: '100-150',
      areaSqft: 2000,
      description: 'Isolated E2E test venue',
      location: {
        address: '100 Test Road', landmark: '', state: 'Uttar Pradesh', city: 'Noida',
        area: 'Sector 1', pincode: '201301', googleMapLink: '',
        parkingDetails: { type: 'None', carsCapacity: 0, twoWheelerCapacity: 0, carCharges: 0, twoWheelerCharges: 0 }
      },
      pricing: {
        enabledOptions: { perHour: true, halfDay: false, fullDay: false },
        perHour: { weekday: 1500, weekend: 1800 },
        extraHourRate: { weekday: 500, weekend: 600 }
      }
    }
  });
  must(owner.venue?._id, 'owner registration did not create the attached venue');
  const ownerToken = owner.token;
  const venueId = String(owner.venue._id);
  const schedule = {
    enabled: true,
    openingTime: '00:00',
    closingTime: '23:59'
  };
  await call('owner venue schedule update', 'PUT', `/owner/venues/${venueId}`, {
    availability: {
      openingTime: '00:00', closingTime: '23:59', onlineBookingSchedule: schedule,
      availableDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      advanceBookingRule: 'Same day allowed', confirmationHours: 3
    }
  }, ownerToken);
  const approvedVenue = await call('admin approve test venue', 'PUT', `/admin/venues/${venueId}/approve`, { reason: 'Isolated E2E test approval' }, roles.admin);
  must(approvedVenue.status === 200 && approvedVenue.data.venue?.status === 'approved', 'test venue approval failed');
  await call('public venue detail', 'GET', `/venues/sku/${encodeURIComponent(owner.venue.sku)}`);

  // New customer signup plus test-only upload storage, then a paid venue booking.
  const customer = await registerWithPhoneOtp('customer');
  const customerToken = customer.token;
  const forgotPassword = await call('customer forgot password', 'POST', '/auth/forgot-password', { email: customer.email });
  must(forgotPassword.status === 200 && forgotPassword.data.success && forgotPassword.data.otp, 'forgot-password did not return the test reset OTP');
  const resetPassword = await call('customer reset password', 'POST', '/auth/reset-password', {
    email: customer.email, otp: forgotPassword.data.otp, newPassword: 'ResetTest@1234'
  });
  must(resetPassword.status === 200 && resetPassword.data.success, 'password reset failed');
  const resetLogin = await call('customer login after reset', 'POST', '/auth/login', {
    email: customer.email, password: 'ResetTest@1234', role: 'customer'
  });
  must(resetLogin.status === 200 && resetLogin.data.success, 'login with reset password failed');
  const restorePassword = await call('customer restore test password', 'PUT', '/auth/change-password', {
    currentPassword: 'ResetTest@1234', newPassword: 'Test@1234'
  }, resetLogin.data.token);
  must(restorePassword.status === 200 && restorePassword.data.success, 'could not restore test account password');

  const form = new FormData();
  const fakePng = new Blob([Buffer.from('89504e470d0a1a0a00000000', 'hex')], { type: 'image/png' });
  form.append('idProof', fakePng, 'e2e-id.png');
  form.append('selfie', fakePng, 'e2e-selfie.png');
  form.append('idProofType', 'test-document');
  const kycResponse = await fetch(`${API}/auth/kyc-upload`, { method: 'POST', headers: { Authorization: `Bearer ${customerToken}` }, body: form });
  const kycData = await kycResponse.json().catch(() => ({}));
  const kycRecord = {
    label: 'customer KYC upload', method: 'POST', route: '/auth/kyc-upload',
    payload: { files: ['idProof', 'selfie'], idProofType: 'test-document' },
    status: kycResponse.status, responseKeys: Object.keys(kycData),
    success: kycData.success, message: kycData.message,
    storedIdProof: Boolean(kycData.user?.kyc?.idProof), storedSelfie: Boolean(kycData.user?.kyc?.selfie)
  };
  outcomes.push(kycRecord);
  console.log(JSON.stringify(kycRecord));
  must(kycResponse.status === 200 && kycData.success, 'customer KYC upload failed');

  const Venue = require('../backend/models/Venue');
  const PlatformSettings = require('../backend/models/PlatformSettings');
  const { calculateVenueBookingPrice } = require('../backend/utils/venuePricing');
  const venueDoc = await Venue.findById(venueId);
  const bookingDate = '2027-01-15';
  const bookingInput = {
    venue: venueId, bookingDate, endDate: bookingDate, startTime: '12:00', endTime: '13:00',
    bookingType: 'hourly', selectedAmenities: {},
    customerDetails: { name: customer.name, email: customer.email, phone: customer.phone, guestCount: 2, eventType: 'E2E test' }
  };
  const serverPrice = calculateVenueBookingPrice({
    venue: venueDoc,
    settings: await PlatformSettings.getSettings(),
    bookingDate,
    startTime: bookingInput.startTime,
    endTime: bookingInput.endTime,
    bookingType: 'hourly',
    selectedAmenities: {},
    guestCount: 2
  });
  bookingInput.amount = serverPrice.total;
  bookingInput.priceBreakdown = { ...serverPrice, total: serverPrice.total };
  const order = await call('venue payment order', 'POST', '/payment/create-order', {
    amount: serverPrice.total,
    bookingType: 'venue',
    targetTitle: owner.venue.businessName,
    targetId: venueId,
    bookingPayload: bookingInput
  }, customerToken);
  must(order.status === 200 && order.data.order?.id, 'venue payment order failed');
  const venuePaymentId = `pay_test_${order.data.order.id}`;
  const venueSignature = crypto.createHmac('sha256', TEST_PAYMENT_SECRET)
    .update(`${order.data.order.id}|${venuePaymentId}`).digest('hex');
  const booking = await call('paid venue booking', 'POST', '/bookings', {
    ...bookingInput,
    paymentDetails: {
      razorpay_order_id: order.data.order.id,
      razorpay_payment_id: venuePaymentId,
      razorpay_signature: venueSignature
    }
  }, customerToken);
  must(booking.status === 201 && booking.data.success, 'paid venue booking failed');
  const bookingId = String(booking.data.booking?._id || '');
  await call('customer booking read-back', 'GET', `/bookings/${bookingId}`, undefined, customerToken);
  const overlap = await call('duplicate slot conflict', 'POST', '/payment/create-order', {
    amount: serverPrice.total, bookingType: 'venue', targetId: venueId, targetTitle: owner.venue.businessName,
    bookingPayload: bookingInput
  }, customerToken);
  must(overlap.status === 409, 'duplicate venue slot was not rejected');
  const cancelledVenueBooking = await call('venue booking cancel and refund', 'PUT', `/bookings/${bookingId}/cancel`, {
    reason: 'Isolated E2E test cancellation'
  }, customerToken);
  must(cancelledVenueBooking.status === 200 && cancelledVenueBooking.data.booking?.status === 'cancelled', 'venue booking cancellation failed');

  const offlineDate = '2027-01-22';
  const offlineAvailability = await call('offline booking availability', 'POST', '/offline-bookings/check-availability', {
    venueId, eventDate: offlineDate, eventSlot: 'Full Day'
  }, ownerToken);
  must(offlineAvailability.status === 200 && offlineAvailability.data.available, 'offline slot was not available');
  const offlinePayload = {
    venue: venueId,
    hallName: 'Main Hall',
    customerPhone: customer.phone,
    customerName: customer.name,
    customerEmail: customer.email,
    eventDate: offlineDate,
    eventSlot: 'Full Day',
    eventType: 'Wedding',
    guestCount: 50,
    totalAmount: 10000,
    advanceAmount: 3000,
    paymentMode: 'Cash',
    bookingStatus: 'Confirmed',
    notes: 'Isolated E2E offline booking'
  };
  const offlineBooking = await call('offline booking create', 'POST', '/offline-bookings', offlinePayload, ownerToken);
  must(offlineBooking.status === 201 && offlineBooking.data.booking?._id, 'offline booking create failed');
  const offlineId = String(offlineBooking.data.booking._id);
  const offlineReadback = await call('offline booking read-back', 'GET', `/offline-bookings/${offlineId}`, undefined, ownerToken);
  must(offlineReadback.status === 200 && offlineReadback.data.success, 'offline booking read-back failed');
  const offlineConflict = await call('offline duplicate slot conflict', 'POST', '/offline-bookings/check-availability', {
    venueId, eventDate: offlineDate, eventSlot: 'Full Day'
  }, ownerToken);
  must(offlineConflict.status === 200 && offlineConflict.data.success && offlineConflict.data.available === false, 'offline duplicate slot was not rejected');
  const offlinePayment = await call('offline booking record payment', 'POST', `/offline-bookings/${offlineId}/payments`, {
    amount: 2000, paymentMode: 'UPI', transactionReference: `E2E-${stamp}`
  }, ownerToken);
  must(offlinePayment.status === 200 && offlinePayment.data.success, 'offline payment record failed');
  const offlineCancel = await call('offline booking cancel', 'POST', `/offline-bookings/${offlineId}/cancel`, {
    reason: 'Isolated E2E test cancellation'
  }, ownerToken);
  must(offlineCancel.status === 200 && offlineCancel.data.success, 'offline booking cancellation failed');

  // Full vendor onboarding and service booking on the test-only payment flow.
  const vendor = await registerWithPhoneOtp('vendor', { accountType: 'company', vendorCategory: 'Event Management' });
  const vendorToken = vendor.token;
  await call('vendor profile initial read', 'GET', '/vendor/profile', undefined, vendorToken);
  await call('vendor profile update', 'PUT', '/vendor/profile', {
    basicInfo: { fullName: vendor.name },
    businessInfo: { companyName: `E2E Services ${stamp}`, gstNumber: '', panNumber: '' },
    address: { city: 'Noida', state: 'Uttar Pradesh', pincode: '201301' },
    termsAccepted: true,
    onboardingStep: 8
  }, vendorToken);
  await call('vendor profile submit', 'POST', '/vendor/profile/submit', {}, vendorToken);
  const service = await call('vendor service create', 'POST', '/vendor/services', {
    title: `E2E Catering ${stamp}`,
    category: 'Catering',
    companyName: `E2E Services ${stamp}`,
    city: 'Noida', state: 'Uttar Pradesh', area: 'Sector 1', pincode: '201301',
    description: 'Isolated end-to-end vendor service', startingPrice: 2500, minimumOrderPrice: 2500,
    packages: [{ sno: 1, name: 'Test package', price: 2500, unit: 'Per Event', minQty: 1 }],
    termsAccepted: true
  }, vendorToken);
  must(service.status === 201 && service.data.service?._id, 'vendor service creation failed');
  const serviceId = String(service.data.service._id);
  await call('vendor service submit', 'POST', `/vendor/services/${serviceId}/submit`, {}, vendorToken);
  const serviceApproval = await call('admin approve test service', 'PUT', `/admin/vendor-services/${serviceId}/approve`, {}, roles.admin);
  must(serviceApproval.status === 200 && serviceApproval.data.service?.status === 'approved', 'service approval failed');
  await call('public service detail', 'GET', `/vendor-services/${serviceId}`);

  const serviceOrder = await call('service payment order', 'POST', '/payment/create-order', {
    amount: 2500, bookingType: 'service', targetTitle: service.data.service.title, targetId: serviceId
  }, customerToken);
  must(serviceOrder.status === 200 && serviceOrder.data.order?.id, 'service payment order failed');
  const servicePaymentId = `pay_test_${serviceOrder.data.order.id}`;
  const serviceSignature = crypto.createHmac('sha256', TEST_PAYMENT_SECRET)
    .update(`${serviceOrder.data.order.id}|${servicePaymentId}`).digest('hex');
  await call('service payment verify', 'POST', '/payment/verify', {
    razorpay_order_id: serviceOrder.data.order.id,
    razorpay_payment_id: servicePaymentId,
    razorpay_signature: serviceSignature,
    bookingType: 'service'
  }, customerToken);
  const serviceBooking = await call('paid service booking', 'POST', '/service-bookings', {
    serviceId,
    eventDate: '2027-01-15T12:00:00.000Z',
    customerInfo: { name: customer.name, email: customer.email, phone: customer.phone, eventType: 'E2E test' },
    items: [{ name: 'Test package', quantity: 1, price: 2500 }],
    pricing: { subtotal: 2500, total: 2500, serviceCGST: 0, serviceSGST: 0, platformFeeGST: 0 },
    amount: 2500,
    paymentDetails: {
      razorpay_order_id: serviceOrder.data.order.id,
      razorpay_payment_id: servicePaymentId,
      razorpay_signature: serviceSignature
    }
  }, customerToken);
  must(serviceBooking.status === 201 && serviceBooking.data.success, 'paid service booking failed');
  const serviceConfirmation = await call('vendor booking confirm', 'PUT', `/service-bookings/${serviceBooking.data.booking._id}/confirm`, {}, vendorToken);
  must(serviceConfirmation.status === 200 && serviceConfirmation.data.booking?.status === 'confirmed', 'service booking confirmation failed');
  const cancelledServiceBooking = await call('service booking cancel and refund', 'PUT', `/service-bookings/${serviceBooking.data.booking._id}/cancel`, {
    reason: 'Isolated E2E test cancellation'
  }, customerToken);
  must(cancelledServiceBooking.status === 200 && cancelledServiceBooking.data.booking?.status === 'cancelled', 'service booking cancellation failed');

  const summary = outcomes.map(({ label, method, route, status, success, message, responseKeys, count, itemCount, errorCode, storedIdProof, storedSelfie, state, bookingNumber, amount, paymentStatus, refundStatus, refundAmount, available, conflictType, returnedRole, orderAmount, orderCurrency, providerPaymentStatus }) => ({
    label, method, route, status, success, message, responseKeys, count, itemCount, errorCode, storedIdProof, storedSelfie, state, bookingNumber, amount, paymentStatus, refundStatus, refundAmount, available, conflictType, returnedRole, orderAmount, orderCurrency, providerPaymentStatus
  }));
  console.log(JSON.stringify({ label: 'summary', total: summary.length, passedHttp: summary.filter(x => x.status >= 200 && x.status < 400).length, results: summary }));
}

main()
  .catch((error) => {
    console.error(JSON.stringify({ label: 'fatal', message: error.message }));
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });
