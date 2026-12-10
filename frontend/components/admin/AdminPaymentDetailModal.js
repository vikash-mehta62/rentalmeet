'use client';

import {
  CreditCard,
  X,
  Calendar,
  IndianRupee,
  User,
  Building2,
  Coins,
  History,
  Plus,
  RefreshCw,
  CheckCircle,
  XCircle,
  Clock,
  FileText,
  Sparkles,
  Briefcase
} from 'lucide-react';
import toast from 'react-hot-toast';
import InvoiceDownload from '@/components/booking/InvoiceDownload';
import ServiceInvoiceDownload from '@/components/service/ServiceInvoiceDownload';
import { downloadSubscriptionInvoice } from '@/lib/subscriptionInvoice';

export default function AdminPaymentDetailModal({
  selectedPayment,
  token,
  getPaymentStatusBadge,
  onClose,
  onRefresh,
  setSelectedPayment,
  ledgerAction,
  setLedgerAction,
  ledgerForm,
  setLedgerForm,
  ledgerSubmitting,
  handleLedgerSubmit
}) {
  if (!selectedPayment) return null;

  const isSub = selectedPayment.bookingType === 'subscription';
  const isService = selectedPayment.bookingType === 'service';
  const isVenue = !isSub && !isService;

  const handleDownloadSubInvoice = async () => {
    const toastId = toast.loading('Generating Subscription Tax Invoice...');
    try {
      await downloadSubscriptionInvoice(
        {
          _id: selectedPayment._id,
          subscriptionId: selectedPayment.subscriptionId || selectedPayment.bookingNumber,
          plan: selectedPayment.plan,
          planName: selectedPayment.planName || selectedPayment.venue?.businessName,
          billingCycle: selectedPayment.billingCycle || selectedPayment.venue?.location?.city || 'monthly',
          customVenuesCount: selectedPayment.customVenuesCount,
          amount: selectedPayment.subBaseAmount ?? selectedPayment.priceBreakdown?.basePrice ?? 0,
          taxAmount: selectedPayment.taxAmount ?? selectedPayment.priceBreakdown?.gst ?? 0,
          totalAmount: selectedPayment.totalAmount ?? selectedPayment.amount ?? 0,
          status: selectedPayment.status,
          startDate: selectedPayment.startDate || selectedPayment.createdAt,
          expiryDate: selectedPayment.expiryDate,
          paymentStatus: selectedPayment.paymentStatus,
          paymentDetails: selectedPayment.paymentDetails,
          source: selectedPayment.source,
          adminNote: selectedPayment.adminNote,
          cancelReason: selectedPayment.cancelReason,
          owner: selectedPayment.owner || selectedPayment.customer
        },
        selectedPayment.owner || selectedPayment.customer || {}
      );
      toast.success('Subscription invoice downloaded', { id: toastId });
    } catch (err) {
      toast.error('Failed to generate subscription invoice', { id: toastId });
    }
  };

  const payId = selectedPayment.paymentDetails?.razorpay_payment_id;
  const ordId = selectedPayment.paymentDetails?.razorpay_order_id || selectedPayment.razorpaySubscriptionId;

  const resolvedPlatformFee = isVenue
    ? Number(selectedPayment.priceBreakdown?.platformFeeTotal ?? selectedPayment.commission ?? 0)
    : isService
    ? Number((selectedPayment.pricing?.platformFee || 0) + (selectedPayment.pricing?.platformFeeGST || 0) || selectedPayment.commission || 0)
    : Number(selectedPayment.totalAmount ?? selectedPayment.amount ?? 0);

  const resolvedPayeeGets = isService
    ? Number(selectedPayment.vendorEarnings ?? selectedPayment.ownerEarnings ?? selectedPayment.paymentMeta?.vendorPayout ?? 0)
    : Number(selectedPayment.ownerEarnings ?? 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-gray-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-dark-800">
                {isSub ? 'Subscription Payment Details' : isService ? 'Vendor Service Payment Details' : 'Venue Payment Details'}
              </h2>
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                isSub ? 'bg-purple-100 text-purple-700' : isService ? 'bg-indigo-100 text-indigo-700' : 'bg-amber-100 text-amber-800'
              }`}>
                {isSub ? 'Subscription' : isService ? 'Vendor Service' : 'Venue Booking'}
              </span>
            </div>
            <p className="text-sm text-gray-600">
              {isSub ? 'Subscription Ref: ' : 'Reference: '}
              {selectedPayment.bookingNumber || `#${selectedPayment._id.slice(-8).toUpperCase()}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isSub && (
              <button
                type="button"
                onClick={handleDownloadSubInvoice}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                Subscription Tax Invoice PDF
              </button>
            )}
            {isService && (
              selectedPayment.status === 'completed' ? (
                <ServiceInvoiceDownload booking={selectedPayment} userRole="admin" />
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 text-[11px] font-semibold">
                  Invoice unlocked after completion
                </span>
              )
            )}
            {isVenue && (
              selectedPayment.status === 'completed' ? (
                <InvoiceDownload booking={selectedPayment} userRole="admin" />
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 text-[11px] font-semibold">
                  Invoice unlocked after completion
                </span>
              )
            )}
            <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6">
          {/* Top Status + Total */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div>
                <p className="text-sm text-gray-600 mb-1">Payment Status</p>
                {getPaymentStatusBadge(selectedPayment.paymentStatus)}
              </div>
              <div>
                <p className="text-sm text-gray-600 mb-1">{isSub ? 'Plan Status' : isService ? 'Service Status' : 'Booking Status'}</p>
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200 inline-block">
                  {selectedPayment.status || 'active'}
                </span>
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm text-gray-600 mb-1">Total Amount Paid</p>
              <p className="text-3xl font-bold text-primary-600">₹{Number(selectedPayment.amount || 0).toLocaleString('en-IN')}</p>
            </div>
          </div>

          {/* Payment & Order ID Details */}
          <div className="bg-gradient-to-r from-blue-50 to-purple-50 rounded-lg p-4 border border-blue-200">
            <h3 className="text-lg font-semibold mb-3 text-blue-900 flex items-center gap-2">
              <CreditCard className="w-5 h-5" />
              Payment &amp; Order Reference Details
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div className="bg-white rounded-lg p-3">
                <p className="text-gray-600 text-xs mb-1">Payment ID / Txn Reference</p>
                <p className="font-mono text-xs font-semibold text-gray-900 break-all select-all">
                  {payId || 'Pending / Not Recorded'}
                </p>
              </div>
              <div className="bg-white rounded-lg p-3">
                <p className="text-gray-600 text-xs mb-1">{isSub && selectedPayment.razorpaySubscriptionId ? 'Razorpay Subscription / Order ID' : 'Order Reference ID'}</p>
                <p className="font-mono text-xs font-semibold text-gray-900 break-all select-all">
                  {ordId || 'Pending / Not Recorded'}
                </p>
              </div>
              {selectedPayment.paymentDetails?.paidAt && (
                <div className="bg-white rounded-lg p-3 md:col-span-2">
                  <p className="text-gray-600 text-xs mb-1">Payment Date &amp; Time</p>
                  <p className="font-semibold text-gray-900">
                    {new Date(selectedPayment.paymentDetails.paidAt).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* SUBSCRIPTION SPECIFIC DETAILS */}
          {isSub && (
            <>
              <div className="bg-gradient-to-r from-purple-50 to-indigo-50 rounded-lg p-4 border border-purple-200 space-y-3">
                <h3 className="text-lg font-semibold text-purple-900 flex items-center gap-2">
                  <Sparkles className="w-5 h-5" />
                  Subscription Plan &amp; GST Breakdown
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="bg-white rounded-lg p-3">
                    <p className="text-xs text-gray-500">Plan Name</p>
                    <p className="font-bold text-gray-900 mt-0.5">{selectedPayment.planName || selectedPayment.plan}</p>
                    <p className="text-xs text-purple-600 capitalize mt-0.5">Cycle: {selectedPayment.billingCycle || 'monthly'}</p>
                  </div>
                  <div className="bg-white rounded-lg p-3">
                    <p className="text-xs text-gray-500">Validity Period</p>
                    <p className="font-semibold text-gray-900 mt-0.5">
                      {selectedPayment.startDate ? new Date(selectedPayment.startDate).toLocaleDateString('en-IN') : '-'}
                      {' → '}
                      {selectedPayment.expiryDate ? new Date(selectedPayment.expiryDate).toLocaleDateString('en-IN') : 'Lifetime'}
                    </p>
                  </div>
                  <div className="bg-white rounded-lg p-3">
                    <p className="text-xs text-gray-500">Payment Mode / Source</p>
                    <p className="font-bold text-gray-900 mt-0.5 capitalize">
                      {selectedPayment.source === 'admin' ? 'Admin Assigned' : selectedPayment.source === 'free' ? 'Complimentary' : 'Razorpay Online'}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center text-sm">
                    <span className="text-gray-700">Base Plan Amount (Excl. GST)</span>
                    <span className="font-bold text-gray-900">
                      ₹{Number(selectedPayment.subBaseAmount ?? selectedPayment.priceBreakdown?.basePrice ?? 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center text-sm">
                    <span className="text-gray-700">GST @ 18% (CGST 9% + SGST 9%)</span>
                    <span className="font-bold text-amber-700">
                      ₹{Number(selectedPayment.taxAmount ?? selectedPayment.priceBreakdown?.gst ?? 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center border-2 border-purple-300">
                    <span className="font-bold text-purple-950">Platform Revenue (100% — No Owner Payout)</span>
                    <span className="text-xl font-black text-purple-700">
                      ₹{Number(selectedPayment.totalAmount ?? selectedPayment.amount ?? 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                {selectedPayment.adminNote && (
                  <div className="bg-white rounded-lg p-3 text-xs text-gray-700 border border-purple-100">
                    <span className="font-bold text-gray-800">Admin Note: </span>
                    {selectedPayment.adminNote}
                  </div>
                )}
              </div>

              {/* Venue Owner Info */}
              <div className="bg-emerald-50 rounded-lg p-4 border border-emerald-200">
                <h3 className="text-lg font-semibold mb-3 text-emerald-900 flex items-center gap-2">
                  <User className="w-5 h-5" />
                  Billed To (Venue Owner)
                </h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-gray-600">Owner Name</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.owner?.name || selectedPayment.customer?.name || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Email</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.owner?.email || selectedPayment.customer?.email || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Phone</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.owner?.phone || selectedPayment.customer?.phone || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Owner ID / Company</p>
                    <p className="font-semibold text-gray-900">
                      {selectedPayment.owner?.userId || selectedPayment.customer?.userId || selectedPayment.owner?.companyName || '—'}
                    </p>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* VENUE OR SERVICE FINANCIAL BREAKDOWN */}
          {!isSub && (
            <>
              <div className="bg-gradient-to-r from-green-50 to-teal-50 rounded-lg p-4 border border-green-200 space-y-3">
                <h3 className="text-lg font-semibold text-green-900 flex items-center gap-2">
                  <IndianRupee className="w-5 h-5" />
                  Financial Breakdown
                </h3>
                <div className="space-y-3">
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center">
                    <span className="text-gray-700">Total Amount Paid</span>
                    <span className="text-xl font-bold text-primary-600">
                      ₹{Number(selectedPayment.amount || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center">
                    <span className="text-gray-700">Platform Fee (incl. GST)</span>
                    <span className="text-xl font-bold text-purple-600">
                      ₹{resolvedPlatformFee.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="bg-white rounded-lg p-3 flex justify-between items-center border-2 border-green-300">
                    <span className="text-lg font-semibold text-gray-900">
                      {isService ? 'Vendor Receives' : 'Owner Receives'}
                    </span>
                    <span className="text-2xl font-bold text-green-600">
                      ₹{resolvedPayeeGets.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                {/* Settlement Payout Details */}
                {selectedPayment.paymentStatus === 'paid' && selectedPayment.status === 'completed' && (
                  <div className="bg-gradient-to-r from-purple-50 to-indigo-50 rounded-lg p-4 border border-purple-200 space-y-3">
                    <h3 className="text-lg font-semibold text-purple-900 flex items-center gap-2">
                      <Coins className="w-5 h-5" />
                      Payout Settlement Details
                    </h3>

                    <div className="grid grid-cols-2 gap-4 text-sm bg-white rounded-lg p-3">
                      <div>
                        <p className="text-gray-500 text-xs">Settlement Status</p>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize inline-block mt-1 ${
                          selectedPayment.settlementStatus === 'settled' ? 'bg-green-100 text-green-700' :
                          selectedPayment.settlementStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                        }`}>
                          {selectedPayment.settlementStatus || 'unsettled'}
                        </span>
                      </div>
                      <div>
                        <p className="text-gray-500 text-xs">Payout Amount</p>
                        <p className="font-bold text-gray-900 mt-1">₹{resolvedPayeeGets.toLocaleString('en-IN')}</p>
                      </div>
                      {selectedPayment.settlementDetails?.transactionId && (
                        <div className="col-span-2">
                          <p className="text-gray-500 text-xs">Reference ID / Txn Hash</p>
                          <code className="text-xs font-mono bg-gray-50 px-1.5 py-0.5 rounded block mt-1 break-all select-all text-gray-800">
                            {selectedPayment.settlementDetails.transactionId}
                          </code>
                        </div>
                      )}
                      {selectedPayment.settlementDetails?.remarks && (
                        <div className="col-span-2">
                          <p className="text-gray-500 text-xs">Details / Remarks</p>
                          <p className="text-xs text-gray-700 mt-1 italic">{selectedPayment.settlementDetails.remarks}</p>
                        </div>
                      )}
                    </div>

                    {isVenue && (
                      <>
                        <div className="bg-white rounded-lg p-3 text-xs space-y-2 border border-gray-100">
                          <p className="font-bold text-gray-800">Linked Bank Account Details</p>
                          {selectedPayment.venue?.bankDetails ? (
                            <div className="grid grid-cols-2 gap-2 text-gray-600">
                              <p>Holder: <span className="font-semibold text-gray-800">{selectedPayment.venue.bankDetails.accountHolderName || '—'}</span></p>
                              <p>Bank: <span className="font-semibold text-gray-800">{selectedPayment.venue.bankDetails.bankName || '—'}</span></p>
                              <p>A/C No: <span className="font-semibold text-gray-800">
                                {selectedPayment.venue.bankDetails.accountNumber ? `••••••••${selectedPayment.venue.bankDetails.accountNumber.slice(-4)}` : '—'}
                              </span></p>
                              <p>IFSC: <span className="font-semibold text-gray-800">{selectedPayment.venue.bankDetails.ifscCode || '—'}</span></p>
                            </div>
                          ) : (
                            <p className="text-red-500 italic">No bank account linked to this venue.</p>
                          )}
                        </div>

                        {selectedPayment.settlementStatus !== 'settled' && (
                          <div className="flex gap-2 pt-2">
                            <button
                              onClick={async () => {
                                try {
                                  const loadingToast = toast.loading('Attempting automatic settlement...');
                                  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/bookings/${selectedPayment._id}/settle`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                                    body: JSON.stringify({ method: 'automatic' })
                                  });
                                  const rData = await res.json();
                                  toast.dismiss(loadingToast);
                                  if (rData.success) {
                                    toast.success('Payout automatic settlement completed successfully!');
                                    setSelectedPayment(rData.booking);
                                    onRefresh();
                                  } else {
                                    toast.error(rData.message || 'Settlement failed.');
                                    onRefresh();
                                  }
                                } catch {
                                  toast.error('Network error triggering settlement.');
                                }
                              }}
                              className="flex-1 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm"
                            >
                              Retry Auto-Payout
                            </button>
                            <button
                              onClick={() => {
                                const txn = prompt('Enter manual bank transaction reference/UTN ID:');
                                if (txn === null) return;
                                const remark = prompt('Enter manual settlement remarks (optional):', 'Settled manually after verification');
                                if (remark === null) return;
                                (async () => {
                                  try {
                                    const loadingToast = toast.loading('Recording manual settlement...');
                                    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/bookings/${selectedPayment._id}/settle`, {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                                      body: JSON.stringify({ method: 'manual', transactionId: txn, remarks: remark })
                                    });
                                    const rData = await res.json();
                                    toast.dismiss(loadingToast);
                                    if (rData.success) {
                                      toast.success('Booking payout marked settled successfully!');
                                      setSelectedPayment(rData.booking);
                                      onRefresh();
                                    } else {
                                      toast.error(rData.message || 'Action failed.');
                                    }
                                  } catch {
                                    toast.error('Network error.');
                                  }
                                })();
                              }}
                              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-bold transition-colors border border-gray-200"
                            >
                              Mark Settled Manually
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Customer Details */}
              <div className="bg-blue-50 rounded-lg p-4">
                <h3 className="text-lg font-semibold mb-3 text-blue-900 flex items-center gap-2">
                  <User className="w-5 h-5" />
                  Customer Information
                </h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-gray-600">Name</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.customer?.name || selectedPayment.customerInfo?.name || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Email</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.customer?.email || selectedPayment.customerInfo?.email || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Phone</p>
                    <p className="font-semibold text-gray-900">{selectedPayment.customerDetails?.phone || selectedPayment.customerInfo?.phone || selectedPayment.customer?.phone || 'N/A'}</p>
                  </div>
                  {selectedPayment.customerDetails?.guestCount && (
                    <div>
                      <p className="text-gray-600">Guest Count</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.customerDetails.guestCount} Guests</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Venue OR Vendor Service Information */}
              {isService ? (
                <div className="bg-indigo-50 rounded-lg p-4 border border-indigo-200">
                  <h3 className="text-lg font-semibold mb-3 text-indigo-900 flex items-center gap-2">
                    <Briefcase className="w-5 h-5" />
                    Vendor &amp; Service Information
                  </h3>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-gray-600">Service Title</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.service?.title || selectedPayment.serviceSnapshot?.title || 'Service'}</p>
                    </div>
                    <div>
                      <p className="text-gray-600">Category / City</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.service?.category || '—'} • {selectedPayment.service?.city || '—'}</p>
                    </div>
                    <div>
                      <p className="text-gray-600">Vendor Name</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.vendor?.name || '—'}</p>
                    </div>
                    <div>
                      <p className="text-gray-600">Vendor Contact</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.vendor?.phone || selectedPayment.vendor?.email || '—'}</p>
                    </div>
                  </div>
                  {Array.isArray(selectedPayment.items) && selectedPayment.items.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-indigo-200 text-xs space-y-1">
                      <p className="font-bold text-indigo-900">Booked Packages / Items:</p>
                      {selectedPayment.items.map((it, i) => (
                        <div key={i} className="flex justify-between bg-white px-3 py-1.5 rounded">
                          <span className="font-semibold text-gray-800">{it.name} × {it.quantity}</span>
                          <span className="font-bold text-indigo-700">₹{Number(it.amount || (it.price * it.quantity) || 0).toLocaleString('en-IN')}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-orange-50 rounded-lg p-4">
                  <h3 className="text-lg font-semibold mb-3 text-orange-900 flex items-center gap-2">
                    <Building2 className="w-5 h-5" />
                    Venue Information
                  </h3>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-gray-600">Venue Name</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.venue?.businessName}</p>
                      {(selectedPayment.priceBreakdown?.selectedSpace?.name || selectedPayment.selectedSpace?.name) && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 border border-purple-200 text-xs font-bold">
                          Area: {selectedPayment.priceBreakdown?.selectedSpace?.name || selectedPayment.selectedSpace?.name}
                          {(selectedPayment.priceBreakdown?.selectedSpace?.capacity || selectedPayment.selectedSpace?.capacity)
                            ? ` (${selectedPayment.priceBreakdown?.selectedSpace?.capacity || selectedPayment.selectedSpace?.capacity})`
                            : ''}
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="text-gray-600">Location</p>
                      <p className="font-semibold text-gray-900">
                        {selectedPayment.venue?.location?.city}, {selectedPayment.venue?.location?.area}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-600">Owner</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.venue?.owner?.name}</p>
                    </div>
                    <div>
                      <p className="text-gray-600">Owner Contact</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.venue?.owner?.phone}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Event / Booking Schedule */}
              <div>
                <h3 className="text-lg font-semibold mb-3">{isService ? 'Service Event Schedule' : 'Booking Information'}</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                  <div className="col-span-2 md:col-span-1 bg-yellow-50/50 p-3 rounded-lg border border-yellow-100">
                    <p className="text-gray-500 text-xs font-semibold">Event Date &amp; Time</p>
                    <p className="font-bold text-gray-900 mt-1 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-primary-500" />
                      {(selectedPayment.bookingDate || selectedPayment.eventDate)
                        ? new Date(selectedPayment.bookingDate || selectedPayment.eventDate).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric'
                          })
                        : '—'}
                    </p>
                    {selectedPayment.startTime && (
                      <p className="text-xs text-gray-600 mt-0.5 flex items-center gap-1 font-medium">
                        <Clock className="w-3.5 h-3.5 text-primary-500" />
                        {selectedPayment.startTime} - {selectedPayment.endTime}
                      </p>
                    )}
                  </div>
                  <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                    <p className="text-gray-500 text-xs font-semibold">Booked On</p>
                    <p className="font-bold text-gray-955 mt-1">
                      {new Date(selectedPayment.createdAt).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </p>
                  </div>
                  <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                    <p className="text-gray-500 text-xs font-semibold">Type</p>
                    <p className="font-bold text-gray-955 mt-1 capitalize">{selectedPayment.bookingType}</p>
                  </div>
                </div>
              </div>

              {/* Cancellation & Refund Details */}
              {selectedPayment.status === 'cancelled' && (
                <div className="bg-red-50 rounded-xl p-4 border border-red-200 text-xs">
                  <p className="font-bold text-red-800 mb-2 flex items-center gap-1.5">
                    <XCircle className="w-4 h-4 text-red-600" /> Cancellation &amp; Refund Details
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-gray-500 text-xs">Cancelled By</p>
                      <p className="font-semibold text-gray-900 capitalize">{selectedPayment.cancelledByRole || 'system'}</p>
                    </div>
                    <div>
                      <p className="text-gray-500 text-xs">Cancellation Reason</p>
                      <p className="font-semibold text-gray-900">{selectedPayment.cancellationReason || 'No reason provided'}</p>
                    </div>
                    {(selectedPayment.paymentStatus === 'refunded' || selectedPayment.refundDetails?.refundStatus) && (
                      <>
                        <div>
                          <p className="text-gray-500 text-xs">Refund Status</p>
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold capitalize mt-0.5 bg-purple-100 text-purple-700">
                            {selectedPayment.refundDetails?.refundStatus || 'processed'}
                          </span>
                        </div>
                        <div>
                          <p className="text-gray-500 text-xs">Refund Amount</p>
                          <p className="font-semibold text-gray-900">
                            ₹{(selectedPayment.refundDetails?.refundAmount || selectedPayment.amount || 0).toLocaleString('en-IN')}
                          </p>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Payment Ledger for Venues */}
              {isVenue && (() => {
                const ledger = selectedPayment.paymentLedger;
                const amountDue = ledger?.amountDue ?? selectedPayment.amount;
                const totalPaid = ledger?.totalPaid ?? 0;
                const refundDue = ledger?.refundDue ?? 0;
                const txns = ledger?.transactions || [];
                const adjustments = ledger?.adjustments || [];
                return (
                  <div className="border-2 border-gray-200 rounded-xl overflow-hidden">
                    <div className="bg-gray-50 px-5 py-3 flex items-center justify-between border-b border-gray-200">
                      <h3 className="font-bold text-gray-800 flex items-center gap-2"><History className="w-4 h-4" />Payment Ledger</h3>
                      <div className="flex gap-2">
                        <button onClick={() => setLedgerAction('payment')} className="px-3 py-1.5 bg-green-500 hover:bg-green-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1">
                          <Plus className="w-3.5 h-3.5" /> Record Payment
                        </button>
                        <button onClick={() => setLedgerAction('refund')} className="px-3 py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1">
                          <RefreshCw className="w-3.5 h-3.5" /> Record Refund
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-gray-200 bg-white">
                      <div className="p-4 text-center">
                        <p className="text-xs text-gray-500 mb-1">Total Amount</p>
                        <p className="text-xl font-black text-gray-900">₹{Number(selectedPayment.amount || 0).toLocaleString('en-IN')}</p>
                      </div>
                      <div className="p-4 text-center bg-green-50">
                        <p className="text-xs text-gray-500 mb-1">Total Paid</p>
                        <p className="text-xl font-black text-green-600">₹{totalPaid.toLocaleString('en-IN')}</p>
                      </div>
                      <div className={`p-4 text-center ${refundDue > 0 ? 'bg-blue-50' : amountDue > 0 ? 'bg-red-50' : 'bg-green-50'}`}>
                        <p className="text-xs text-gray-500 mb-1">{refundDue > 0 ? 'Refund Due' : amountDue > 0 ? 'Balance Due' : 'Balance Status'}</p>
                        <p className={`text-xl font-black ${refundDue > 0 ? 'text-blue-600' : amountDue > 0 ? 'text-red-600' : 'text-green-600'}`}>
                          {refundDue > 0 ? `₹${refundDue.toLocaleString('en-IN')}` : amountDue > 0 ? `₹${amountDue.toLocaleString('en-IN')}` : 'Fully Paid'}
                        </p>
                      </div>
                    </div>

                    {ledgerAction && (
                      <form onSubmit={handleLedgerSubmit} className="border-t border-gray-200 p-4 bg-white">
                        <p className="text-sm font-bold text-gray-800 mb-3">
                          {ledgerAction === 'payment' ? 'Record Manual Payment' : 'Record Refund'}
                        </p>
                        <div className="grid grid-cols-3 gap-3 mb-3">
                          <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Amount (₹) *</label>
                            <input type="number" required min="1" value={ledgerForm.amount} onChange={e => setLedgerForm({...ledgerForm, amount: e.target.value})}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder={`Due: ₹${amountDue}`} />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Txn Ref / UTR</label>
                            <input type="text" value={ledgerForm.txnId} onChange={e => setLedgerForm({...ledgerForm, txnId: e.target.value})}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="UTR / Cheque No." />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Note</label>
                            <input type="text" value={ledgerForm.note} onChange={e => setLedgerForm({...ledgerForm, note: e.target.value})}
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="Cash / NEFT / UPI..." />
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button type="submit" disabled={ledgerSubmitting}
                            className={`px-4 py-2 text-white rounded-lg text-sm font-semibold disabled:opacity-60 ${ledgerAction === 'payment' ? 'bg-green-500 hover:bg-green-600' : 'bg-blue-500 hover:bg-blue-600'}`}>
                            {ledgerSubmitting ? 'Saving...' : ledgerAction === 'payment' ? 'Save Payment' : 'Save Refund'}
                          </button>
                          <button type="button" onClick={() => setLedgerAction(null)} className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-semibold hover:bg-gray-50">Cancel</button>
                        </div>
                      </form>
                    )}

                    {(txns.length > 0 || adjustments.length > 0) && (
                      <div className="border-t border-gray-200 p-4 bg-white space-y-2">
                        {txns.filter(t => t.type !== 'adjustment' && !t.txnId?.startsWith('BOOKING-')).map((txn, i) => (
                          <div key={i} className={`flex items-start gap-3 text-xs p-3 rounded-lg border ${['payment','manual_payment'].includes(txn.type) ? 'bg-green-50 border-green-100' : 'bg-red-50 border-red-100'}`}>
                            <div className="flex-1">
                              <p className="font-bold text-gray-800">{txn.type === 'payment' ? 'Online Payment (Razorpay)' : txn.type === 'manual_payment' ? 'Manual Payment' : 'Refund'}</p>
                              {txn.txnId && <p className="text-gray-500 font-mono">{txn.txnId}</p>}
                              {txn.note && <p className="text-gray-600">{txn.note}</p>}
                            </div>
                            <p className={`font-black text-base ${['payment','manual_payment'].includes(txn.type) ? 'text-green-600' : 'text-red-600'}`}>
                              {['payment','manual_payment'].includes(txn.type) ? '+' : '-'}₹{Number(txn.amount || 0).toLocaleString('en-IN')}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
