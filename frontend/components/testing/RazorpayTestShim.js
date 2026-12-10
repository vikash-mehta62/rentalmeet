'use client'

const TEST_SECRET = 'rentalmeet-local-testing-only-hmac-secret'

async function signTestPayment(orderId, paymentId) {
  const encoder = new TextEncoder()
  const key = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(TEST_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await window.crypto.subtle.sign('HMAC', key, encoder.encode(`${orderId}|${paymentId}`))
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

class LocalRazorpayCheckout {
  constructor(options = {}) {
    this.options = options
    this.handlers = {}
  }

  on(eventName, callback) {
    this.handlers[eventName] = callback
  }

  open() {
    const orderId = this.options.order_id || `order_test_${Date.now()}`
    const paymentId = `pay_test_${orderId}`

    signTestPayment(orderId, paymentId)
      .then((signature) => {
        this.options.handler?.({
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: signature,
          razorpay_subscription_id: this.options.subscription_id
        })
      })
      .catch((error) => {
        this.handlers['payment.failed']?.({ error: { description: error.message } })
      })
  }
}

if (typeof window !== 'undefined' && process.env.NEXT_PUBLIC_PAYMENT_TEST_MODE === 'true') {
  window.Razorpay = LocalRazorpayCheckout
}

export default function RazorpayTestShim() {
  return null
}
