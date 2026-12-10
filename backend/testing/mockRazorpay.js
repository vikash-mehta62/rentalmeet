'use strict';

const crypto = require('crypto');

const makeId = (prefix) => `${prefix}_test_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
const testOrders = new Map();
const testPayments = new Map();

const responseFor = (resource, method, args) => {
  const payload = args.find((value) => value && typeof value === 'object' && !Array.isArray(value)) || {};
  const first = args[0];

  if (resource === 'orders') {
    const id = method === 'fetch' ? first : makeId('order');
    const order = {
      id,
      entity: 'order',
      amount: Number(payload.amount || 0),
      amount_paid: 0,
      amount_due: Number(payload.amount || 0),
      currency: payload.currency || 'INR',
      receipt: payload.receipt,
      status: 'created',
      notes: payload.notes || {},
      created_at: Math.floor(Date.now() / 1000)
    };
    if (method === 'create') testOrders.set(id, order);
    return order;
  }

  if (resource === 'payments' && method === 'refund') {
    return {
      id: makeId('rfnd'),
      entity: 'refund',
      payment_id: first,
      amount: Number(payload.amount || 0),
      currency: 'INR',
      status: 'processed',
      notes: payload.notes || {},
      created_at: Math.floor(Date.now() / 1000)
    };
  }

  if (resource === 'payments' && method === 'transfer') {
    const transfer = payload.transfers?.[0] || {};
    return {
      id: makeId('trf'),
      entity: 'transfer',
      source: first,
      status: 'processed',
      items: [{ id: makeId('trf'), amount: transfer.amount || 0, currency: transfer.currency || 'INR', status: 'processed' }]
    };
  }

  if (resource === 'payments' && method === 'capture') {
    const payment = {
      id: first,
      entity: 'payment',
      amount: Number(args[1] || 0),
      currency: args[2] || 'INR',
      status: 'captured',
      captured: true
    };
    testPayments.set(String(first), payment);
    return payment;
  }

  if (resource === 'payments' && method === 'fetch') {
    const storedPayment = testPayments.get(String(first));
    if (storedPayment) return storedPayment;
    const orderId = String(first || '').startsWith('pay_test_') ? String(first).slice('pay_test_'.length) : '';
    const orderAmount = testOrders.get(orderId)?.amount || 0;
    return {
      id: first,
      entity: 'payment',
      amount: Number(args[1] || orderAmount || 0),
      currency: args[2] || 'INR',
      status: method === 'fetch' ? 'authorized' : 'captured',
      captured: method !== 'fetch'
    };
  }

  const prefix = resource.replace(/s$/, '') || 'resource';
  const id = ['fetch', 'edit', 'cancel', 'requestProductConfiguration'].includes(method)
    ? first
    : makeId(prefix);
  const status = method === 'cancel' ? 'cancelled' : method === 'requestProductConfiguration' ? 'under_review' : 'created';
  return { id, [`${prefix}_id`]: id, entity: prefix, status, ...payload };
};

const makeResource = (resource) => new Proxy({}, {
  get(_target, method) {
    if (typeof method !== 'string') return undefined;
    return async (...args) => responseFor(resource, method, args);
  }
});

class MockRazorpay {
  constructor() {
    return new Proxy(this, {
      get(target, property) {
        if (property in target) return target[property];
        if (typeof property === 'string') return makeResource(property);
        return undefined;
      }
    });
  }
}

module.exports = MockRazorpay;
