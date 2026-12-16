'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import {
  Plus, Wallet, Download, Trash2, Settings, Pencil, IndianRupee, TrendingUp,
  CheckCircle, CreditCard, AlertCircle, Users, Search, Receipt, BarChart3, Building2, Calendar
} from 'lucide-react';
import DatePicker from 'react-datepicker';
import toast from 'react-hot-toast';
import 'react-datepicker/dist/react-datepicker.css';

const fmtRs = (n) => `₹${(n || 0).toLocaleString('en-IN')}`;

export default function AdminExpensesPage() {
  const { token } = useAuthStore();
  const [activeTab, setActiveTab] = useState('expenses');

  // Shared date filter
  const [dateMode, setDateMode] = useState('financial');
  const [selectedFY, setSelectedFY] = useState('');
  const [startDate, setStartDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  const [financialYears, setFinancialYears] = useState([]);

  // Expenses state (Head -> Sub-Head -> Vendor Ledger)
  const [loadingExp, setLoadingExp] = useState(true);
  const [savingExp, setSavingExp] = useState(false);
  const [expenses, setExpenses] = useState([]);
  const [expSummary, setExpSummary] = useState({ totalExpenditure: 0, totalGstInput: 0, totalTds: 0, totalRecords: 0, byHead: [], byVendor: [] });
  const [expSubTab, setExpSubTab] = useState('entries'); // 'entries' | 'vendors' | 'breakdown'
  const [expSearch, setExpSearch] = useState('');
  const [expHeadFilter, setExpHeadFilter] = useState('all');
  const [expSubHeadFilter, setExpSubHeadFilter] = useState('all');
  const [expVendorFilter, setExpVendorFilter] = useState('all');
  const [expModeFilter, setExpModeFilter] = useState('all');
  const [expDateFrom, setExpDateFrom] = useState('');
  const [expDateTo, setExpDateTo] = useState('');
  const [showCustomAddHead, setShowCustomAddHead] = useState(false);
  const [showCustomAddSubHead, setShowCustomAddSubHead] = useState(false);
  const [showCustomEditHead, setShowCustomEditHead] = useState(false);
  const [showCustomEditSubHead, setShowCustomEditSubHead] = useState(false);
  const [showAddExp, setShowAddExp] = useState(false);
  const [heads, setHeads] = useState([]);
  const [showHeadsModal, setShowHeadsModal] = useState(false);
  const [newHeadName, setNewHeadName] = useState('');
  const [newHeadSubHeads, setNewHeadSubHeads] = useState('');
  const [editingHeadSubs, setEditingHeadSubs] = useState({ id: null, text: '' });
  const [headSaving, setHeadSaving] = useState(false);
  const [expForm, setExpForm] = useState({
    head: '', subHead: '', vendorId: '', vendorName: '', paymentMode: 'UPI',
    invoiceNo: '', referenceNo: '', gstAmount: '', tdsDeducted: '', amount: '',
    remark: '', expenseDate: new Date().toISOString().slice(0, 10)
  });
  const [editingExp, setEditingExp] = useState(null);

  // Expense Vendors (Payees) Master state
  const [expenseVendors, setExpenseVendors] = useState([]);
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [editingVendor, setEditingVendor] = useState(null);
  const [vendorSaving, setVendorSaving] = useState(false);
  const [vendorForm, setVendorForm] = useState({
    name: '', phone: '', email: '', defaultHead: '', defaultSubHead: '',
    gstin: '', pan: '', paymentDetails: '', notes: ''
  });

  // Liabilities state
  const [loadingLib, setLoadingLib] = useState(true);
  const [savingLib, setSavingLib] = useState(false);
  const [liabilities, setLiabilities] = useState([]);
  const [libSummary, setLibSummary] = useState({ totalAmount: 0, totalPaid: 0, totalPending: 0, totalRecords: 0, directAmount: 0 });
  const [libTypeFilter, setLibTypeFilter] = useState('all');
  const [libStatusFilter, setLibStatusFilter] = useState('all');
  const [showAddLib, setShowAddLib] = useState(false);
  const [libForm, setLibForm] = useState({ title: '', totalAmount: '', paidAmount: '', payByDate: '', remark: '' });
  const [editingLib, setEditingLib] = useState(null);
  const [payLiabilityModal, setPayLiabilityModal] = useState(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payTxnRef, setPayTxnRef] = useState('');
  const [payRemark, setPayRemark] = useState('');
  const [paySaving, setPaySaving] = useState(false);

  // Revenue state
  const [loadingRev, setLoadingRev] = useState(true);
  const [revStats, setRevStats] = useState({ totalRevenue: 0 });
  const [revSubSummary, setRevSubSummary] = useState({ count: 0, baseAmount: 0, gstAmount: 0, totalRevenue: 0 });
  const [revSubscriptions, setRevSubscriptions] = useState([]);
  const [revExpSummary, setRevExpSummary] = useState({ totalExpenditure: 0, totalRecords: 0 });
  const [revLibSummary, setRevLibSummary] = useState({ totalAmount: 0, totalPaid: 0, totalPending: 0, directAmount: 0 });

  // Pagination states for revenue
  const [payments, setPayments] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  useEffect(() => {
    const years = [];
    const now = new Date();
    const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    for (let i = 0; i < 10; i++) {
      const s = fyStart - i, e = s + 1;
      years.push({ label: `FY ${s}-${e}`, value: `${s}-${e}`, fyYear: s });
    }
    setFinancialYears(years);
    setSelectedFY(years[0].value);
  }, []);

  useEffect(() => { if (token) fetchHeads(); }, [token]);

  useEffect(() => {
    if (token && (selectedFY || (startDate && endDate) || dateMode === 'financial')) {
      fetchExpenses();
      fetchExpenseVendors();
      fetchLiabilities();
      fetchRevenue();
    }
  }, [token, selectedFY, startDate, endDate, dateMode, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedFY, startDate, endDate, dateMode]);

  const getParams = () => {
    if (dateMode === 'financial' && selectedFY) {
      const fy = financialYears.find(f => f.value === selectedFY);
      if (!fy) return '';
      return `?dateFilter=fy&fyYear=${fy.fyYear}`;
    }
    if (dateMode === 'custom' && startDate && endDate)
      return `?dateFilter=custom&from=${startDate.toISOString().slice(0,10)}&to=${endDate.toISOString().slice(0,10)}`;
    return '';
  };

  const fetchExpenses = async () => {
    setLoadingExp(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expenses${getParams()}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) { setExpenses(data.expenses || []); setExpSummary(data.summary || {}); }
    } catch { toast.error('Failed to load expenses'); }
    finally { setLoadingExp(false); }
  };

  const fetchLiabilities = async () => {
    setLoadingLib(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/liabilities${getParams()}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) { setLiabilities(data.liabilities || []); setLibSummary(data.summary || {}); }
    } catch { toast.error('Failed to load liabilities'); }
    finally { setLoadingLib(false); }
  };

  const fetchRevenue = async () => {
    setLoadingRev(true);
    try {
      const p = getParams();
      
      const payQuery = new URLSearchParams(p);
      payQuery.append('status', 'paid');
      payQuery.append('page', currentPage);
      payQuery.append('limit', '10');

      const [payRes, expRes, libRes, subRes] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/payments?${payQuery.toString()}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expenses${p}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/liabilities${p}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/subscriptions/revenue-summary${p}`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const [payData, expData, libData, subData] = await Promise.all([payRes.json(), expRes.json(), libRes.json(), subRes.json()]);
      if (payData.success) {
        setRevStats(payData.stats || { totalRevenue: 0 });
        setPayments(payData.payments || []);
        setTotalPages(payData.totalPages || 1);
        setTotalRecords(payData.total || 0);
      }
      if (expData.success) setRevExpSummary(expData.summary || {});
      if (libData.success) setRevLibSummary(libData.summary || {});
      if (subData.success) {
        setRevSubSummary(subData.summary || { count: 0, baseAmount: 0, gstAmount: 0, totalRevenue: 0 });
        setRevSubscriptions(subData.subscriptions || []);
      }
    } catch { toast.error('Failed to load revenue'); }
    finally { setLoadingRev(false); }
  };

  const fetchHeads = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expense-heads`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) setHeads(data.heads || []);
    } catch {}
  };

  const fetchExpenseVendors = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expense-vendors${getParams()}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) setExpenseVendors(data.vendors || []);
    } catch {}
  };

  const handleSaveVendor = async (e) => {
    e.preventDefault();
    if (!vendorForm.name.trim()) return toast.error('Vendor name is required');
    setVendorSaving(true);
    try {
      const url = editingVendor
        ? `${process.env.NEXT_PUBLIC_API_URL}/admin/expense-vendors/${editingVendor._id}`
        : `${process.env.NEXT_PUBLIC_API_URL}/admin/expense-vendors`;
      const res = await fetch(url, {
        method: editingVendor ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(vendorForm),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(editingVendor ? 'Vendor updated' : 'Vendor saved!');
        setShowVendorModal(false);
        setEditingVendor(null);
        setVendorForm({ name: '', phone: '', email: '', defaultHead: '', defaultSubHead: '', gstin: '', pan: '', paymentDetails: '', notes: '' });
        fetchExpenseVendors();
      } else {
        toast.error(data.message || 'Failed to save vendor');
      }
    } catch { toast.error('Failed to save vendor'); }
    finally { setVendorSaving(false); }
  };

  const handleDeleteVendor = async (id) => {
    if (!confirm('Delete this vendor? Existing expense entries will stay intact.')) return;
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expense-vendors/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    fetchExpenseVendors();
  };

  const handleAddHead = async () => {
    if (!newHeadName.trim()) return toast.error('Head name required');
    setHeadSaving(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expense-heads`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: newHeadName.trim(), subHeads: newHeadSubHeads })
      });
      const data = await res.json();
      if (data.success) { toast.success('Head added'); setNewHeadName(''); setNewHeadSubHeads(''); fetchHeads(); }
      else toast.error(data.message);
    } catch { toast.error('Failed'); }
    finally { setHeadSaving(false); }
  };

  const handleSaveHeadSubHeads = async (id, subHeadsText) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expense-heads/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ subHeads: subHeadsText })
      });
      const data = await res.json();
      if (data.success) { toast.success('Sub-heads updated'); setEditingHeadSubs({ id: null, text: '' }); fetchHeads(); }
      else toast.error(data.message);
    } catch { toast.error('Failed'); }
  };

  const handleDeleteHead = async (id) => {
    if (!confirm('Delete this head?')) return;
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expense-heads/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    fetchHeads();
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!expForm.head || !expForm.head.trim()) return toast.error('Expense head is required');
    const amountNum = Number(expForm.amount);
    if (Number.isNaN(amountNum) || amountNum < 0) return toast.error('Valid amount required');
    setSavingExp(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expenses`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          head: expForm.head,
          subHead: expForm.subHead.trim(),
          vendorId: expForm.vendorId || null,
          vendorName: expForm.vendorName.trim(),
          paymentMode: expForm.paymentMode,
          invoiceNo: expForm.invoiceNo.trim(),
          referenceNo: expForm.referenceNo.trim(),
          gstAmount: Number(expForm.gstAmount || 0),
          tdsDeducted: Number(expForm.tdsDeducted || 0),
          amount: amountNum,
          remark: expForm.remark.trim(),
          expenseDate: expForm.expenseDate
        })
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Expense added');
        setExpForm({ head: '', subHead: '', vendorId: '', vendorName: '', paymentMode: 'UPI', invoiceNo: '', referenceNo: '', gstAmount: '', tdsDeducted: '', amount: '', remark: '', expenseDate: new Date().toISOString().slice(0, 10) });
        setShowAddExp(false);
        fetchExpenses();
        fetchExpenseVendors();
        fetchHeads();
      } else toast.error(data.message);
    } catch { toast.error('Failed'); }
    finally { setSavingExp(false); }
  };

  const handleEditExpense = async (e) => {
    e.preventDefault();
    if (!editingExp.head || !editingExp.head.trim()) return toast.error('Expense head is required');
    const amountNum = Number(editingExp.amount);
    if (Number.isNaN(amountNum) || amountNum < 0) return toast.error('Valid amount required');
    setSavingExp(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expenses/${editingExp._id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          head: editingExp.head,
          subHead: editingExp.subHead || '',
          vendorId: editingExp.vendorId || null,
          vendorName: editingExp.vendorName || '',
          paymentMode: editingExp.paymentMode || 'UPI',
          invoiceNo: editingExp.invoiceNo || '',
          referenceNo: editingExp.referenceNo || '',
          gstAmount: Number(editingExp.gstAmount || 0),
          tdsDeducted: Number(editingExp.tdsDeducted || 0),
          amount: amountNum,
          remark: editingExp.remark || '',
          expenseDate: editingExp.expenseDate
        })
      });
      const data = await res.json();
      if (data.success) { toast.success('Expense updated'); setEditingExp(null); fetchExpenses(); fetchExpenseVendors(); fetchHeads(); }
      else toast.error(data.message);
    } catch { toast.error('Failed'); }
    finally { setSavingExp(false); }
  };

  const handleDeleteExpense = async (id) => {
    if (!confirm('Delete this expense?')) return;
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/expenses/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    fetchExpenses();
    fetchExpenseVendors();
  };

  const handleAddLiability = async (e) => {
    e.preventDefault();
    if (!libForm.title.trim()) return toast.error('Title is required');
    if (!libForm.totalAmount || Number(libForm.totalAmount) < 0) return toast.error('Valid total amount required');
    setSavingLib(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/liabilities`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ title: libForm.title.trim(), totalAmount: Number(libForm.totalAmount), paidAmount: Number(libForm.paidAmount || 0), payByDate: libForm.payByDate || null, remark: libForm.remark.trim() })
      });
      const data = await res.json();
      if (data.success) { toast.success('Liability added'); setLibForm({ title: '', totalAmount: '', paidAmount: '', payByDate: '', remark: '' }); setShowAddLib(false); fetchLiabilities(); }
      else toast.error(data.message);
    } catch { toast.error('Failed'); }
    finally { setSavingLib(false); }
  };

  const handleEditLiability = async (e) => {
    e.preventDefault();
    if (!editingLib.title?.trim()) return toast.error('Title is required');
    if (!editingLib.totalAmount || Number(editingLib.totalAmount) < 0) return toast.error('Valid total amount required');
    const paid = Number(editingLib.paidAmount || 0);
    if (paid > Number(editingLib.totalAmount)) return toast.error('Paid amount cannot exceed total');
    setSavingLib(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/liabilities/${editingLib._id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ title: editingLib.title, totalAmount: Number(editingLib.totalAmount), paidAmount: paid, payByDate: editingLib.payByDate || null, remark: editingLib.remark })
      });
      const data = await res.json();
      if (data.success) { toast.success('Liability updated'); setEditingLib(null); fetchLiabilities(); }
      else toast.error(data.message);
    } catch { toast.error('Failed'); }
    finally { setSavingLib(false); }
  };

  const handleRecordLiabilityPayment = async (e) => {
    e.preventDefault();
    if (!payLiabilityModal) return;
    const sourceType = payLiabilityModal.sourceType || 'manual';

    // Handle Settlement items directly from Liabilities tab
    if (sourceType !== 'manual') {
      setPaySaving(true);
      try {
        let url = '';
        let method = 'PUT';
        let payload = {};
        if (sourceType === 'ambassador_payout') {
          url = `${process.env.NEXT_PUBLIC_API_URL}/admin/ambassador-payouts/${payLiabilityModal.sourceId}/status`;
          payload = { status: 'completed', transactionReference: payTxnRef.trim() || `MANUAL-${Date.now()}`, notes: payRemark.trim() || 'Settled via Finance Liabilities' };
        } else if (sourceType === 'withdrawal_request') {
          url = `${process.env.NEXT_PUBLIC_API_URL}/admin/withdrawals/${payLiabilityModal.sourceId}`;
          payload = { status: 'paid', transactionRef: payTxnRef.trim() || `MANUAL-${Date.now()}`, adminNote: payRemark.trim() || 'Paid via Finance Liabilities' };
        } else if (sourceType === 'venue_settlement') {
          url = `${process.env.NEXT_PUBLIC_API_URL}/admin/bookings/${payLiabilityModal.sourceId}/settle`;
          method = 'POST';
          payload = { method: 'manual', transactionId: payTxnRef.trim() || `MANUAL-${Date.now()}`, remarks: payRemark.trim() || 'Settled via Finance Liabilities' };
        } else if (sourceType === 'service_settlement') {
          url = `${process.env.NEXT_PUBLIC_API_URL}/admin/service-bookings/${payLiabilityModal.sourceId}/settle`;
          method = 'POST';
          payload = { method: 'manual', transactionId: payTxnRef.trim() || `MANUAL-${Date.now()}`, remarks: payRemark.trim() || 'Settled via Finance Liabilities' };
        } else if (sourceType === 'cvp_settlement') {
          url = `${process.env.NEXT_PUBLIC_API_URL}/cvp/admin/payouts/${payLiabilityModal.sourceId}/settle`;
          method = 'POST';
          payload = { transactionRef: payTxnRef.trim() || `UTR-${Date.now()}` };
        }
        const res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (data.success) {
          toast.success('Settlement marked as Paid!');
          setPayLiabilityModal(null);
          setPayAmountInput('');
          setPayTxnRef('');
          setPayRemark('');
          fetchLiabilities();
          fetchRevenue();
        } else {
          toast.error(data.message || 'Failed to mark settlement as paid');
        }
      } catch {
        toast.error('Failed to process settlement');
      } finally {
        setPaySaving(false);
      }
      return;
    }

    const addAmt = Number(payAmountInput);
    if (!addAmt || addAmt <= 0) return toast.error('Please enter a valid payment amount');
    const existingPaid = Number(payLiabilityModal.paidAmount || 0);
    const newPaid = existingPaid + addAmt;
    if (newPaid > payLiabilityModal.totalAmount) {
      return toast.error(`Total paid (₹${newPaid.toLocaleString('en-IN')}) cannot exceed total liability (₹${payLiabilityModal.totalAmount.toLocaleString('en-IN')})`);
    }
    setPaySaving(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/liabilities/${payLiabilityModal._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ paidAmount: newPaid })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Payment of ₹${addAmt.toLocaleString('en-IN')} recorded!`);
        setPayLiabilityModal(null);
        setPayAmountInput('');
        fetchLiabilities();
      } else {
        toast.error(data.message || 'Failed to record payment');
      }
    } catch {
      toast.error('Failed to record payment');
    } finally {
      setPaySaving(false);
    }
  };

  const handleDeleteLiability = async (id) => {
    if (!confirm('Delete this liability?')) return;
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/liabilities/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    fetchLiabilities();
  };

  const filteredLiabilities = useMemo(() => {
    return liabilities.filter((l) => {
      if (libTypeFilter !== 'all' && (l.sourceType || 'manual') !== libTypeFilter) return false;
      const pending = (l.totalAmount || 0) - (l.paidAmount || 0);
      if (libStatusFilter === 'pending' && pending <= 0) return false;
      if (libStatusFilter === 'paid' && pending > 0) return false;
      return true;
    });
  }, [liabilities, libTypeFilter, libStatusFilter]);

  const filteredLibSummary = useMemo(() => {
    const totalAmount = filteredLiabilities.reduce((s, l) => s + (l.totalAmount || 0), 0);
    const totalPaid = filteredLiabilities.reduce((s, l) => s + (l.paidAmount || 0), 0);
    return {
      totalAmount: Math.round(totalAmount * 100) / 100,
      totalPaid: Math.round(totalPaid * 100) / 100,
      totalPending: Math.round((totalAmount - totalPaid) * 100) / 100,
    };
  }, [filteredLiabilities]);

  const filteredExpenses = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return expenses.filter((e) => {
      if (expHeadFilter !== 'all' && e.head !== expHeadFilter) return false;
      if (expSubHeadFilter !== 'all' && (e.subHead || '') !== expSubHeadFilter) return false;
      if (expVendorFilter !== 'all' && String(e.vendor?._id || '') !== expVendorFilter) return false;
      if (expModeFilter !== 'all' && (e.paymentMode || 'UPI') !== expModeFilter) return false;
      if (expDateFrom || expDateTo) {
        const d = new Date(e.expenseDate || e.createdAt);
        if (expDateFrom) {
          const s = new Date(expDateFrom);
          s.setHours(0, 0, 0, 0);
          if (d < s) return false;
        }
        if (expDateTo) {
          const end = new Date(expDateTo);
          end.setHours(23, 59, 59, 999);
          if (d > end) return false;
        }
      }
      if (q) {
        const hay = [e.head, e.subHead, e.vendor?.name, e.vendorName, e.invoiceNo, e.referenceNo, e.remark]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, expSearch, expHeadFilter, expSubHeadFilter, expVendorFilter, expModeFilter, expDateFrom, expDateTo]);

  const filteredExpStats = useMemo(() => {
    const total = filteredExpenses.reduce((s, e) => s + (e.amount || 0), 0);
    const gst = filteredExpenses.reduce((s, e) => s + (e.gstAmount || 0), 0);
    const now = new Date();
    const thisMonthTotal = filteredExpenses
      .filter((e) => {
        const d = new Date(e.expenseDate || e.createdAt);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      })
      .reduce((s, e) => s + (e.amount || 0), 0);
    const avgEntry = filteredExpenses.length > 0 ? Math.round(total / filteredExpenses.length) : 0;
    return { total, gst, count: filteredExpenses.length, thisMonthTotal, avgEntry };
  }, [filteredExpenses]);

  const selectedAddHeadObj = useMemo(
    () => heads.find((h) => h.name.toLowerCase() === (expForm.head || '').trim().toLowerCase()) || null,
    [heads, expForm.head]
  );

  const selectedEditHeadObj = useMemo(
    () => heads.find((h) => h.name.toLowerCase() === (editingExp?.head || '').trim().toLowerCase()) || null,
    [heads, editingExp?.head]
  );

  const revenue = useMemo(() => {
    const bookingRevenue = revStats.totalPlatformRevenue || 0;
    const subscriptionRevenue = revSubSummary.totalRevenue || 0;
    const payment = bookingRevenue + subscriptionRevenue;
    const expenditure = revExpSummary.totalExpenditure || 0;
    const liab = revLibSummary.directAmount !== undefined ? revLibSummary.directAmount : (revLibSummary.totalAmount || 0);
    return {
      bookingRevenue,
      subscriptionRevenue,
      payment,
      expenditure,
      liab,
      grossProfit: payment - expenditure - liab,
    };
  }, [revStats, revSubSummary, revExpSummary, revLibSummary]);

  const handleExportCSV = async () => {
    const period = dateMode === 'financial' ? selectedFY : `${startDate?.toLocaleDateString('en-IN') || 'All'} to ${endDate?.toLocaleDateString('en-IN') || 'All'}`;
    let rows, filename;
    if (activeTab === 'expenses') {
      rows = [
        ['#','Date','Head','Sub Head','Vendor / Payee','Payment Mode','Bill / Invoice #','GST Paid','Amount','Added By','Remark'],
        ...filteredExpenses.map((x,i) => [
          i+1,
          new Date(x.expenseDate||x.createdAt).toLocaleDateString('en-IN'),
          x.head||'',
          x.subHead||'',
          x.vendor?.name||x.vendorName||'Direct',
          x.paymentMode||'UPI',
          x.invoiceNo||'',
          x.gstAmount||0,
          x.amount||0,
          x.createdBy?.name||'',
          x.remark||''
        ])
      ];
      filename = `Expenses_${period.replace(/\s/g,'_')}.csv`;
    } else if (activeTab === 'liabilities') {
      rows = [['#','Type','Title','Status','Total','Paid','Pending','Pay By','Remark'], ...filteredLiabilities.map((l,i) => {
        const pending = (l.totalAmount||0)-(l.paidAmount||0);
        return [i+1, l.sourceCategory||'Manual & GST', l.title||'', pending<=0?'Paid':'Pending', l.totalAmount||0, l.paidAmount||0, pending, l.payByDate?new Date(l.payByDate).toLocaleDateString('en-IN'):'', l.remark||''];
      })];
      filename = `Liabilities_${period.replace(/\s/g,'_')}.csv`;
    } else {
      try {
        const p = getParams();
        const payQuery = new URLSearchParams(p);
        payQuery.append('status', 'paid');
        payQuery.append('export', 'true');

        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/payments?${payQuery.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (!data.success) {
          toast.error('Failed to fetch transaction details for export');
          return;
        }
        
        const allPaidPayments = data.payments || [];
        rows = [
          ['RentalMeet Revenue & Platform Fee Report'],
          ['Period:', period],
          ['Generated:', new Date().toLocaleString('en-IN')],
          [],
          ['Summary Metrics'],
          ['Booking Platform Fee (Excl. GST)', revStats.totalPlatformFee || 0],
          ['Booking Platform GST', revStats.totalPlatformGST || 0],
          ['Booking Platform Revenue (Incl. GST)', revenue.bookingRevenue],
          ['Subscription Revenue (Incl. GST)', revenue.subscriptionRevenue],
          ['Total Platform Revenue', revenue.payment],
          ['Total Expenditure', revenue.expenditure],
          ['Platform Liabilities (Manual + Ambassador)', revenue.liab],
          ['Gross Profit', revenue.grossProfit],
          [],
          ['Detailed Revenue Statement (All Bookings)'],
          [
            'S.No',
            'Type', 
            'Booking No', 
            'Booking Date', 
            'Customer Name', 
            'Customer Email', 
            'Venue/Service Name',
            'Location',
            'Total Booking Amount (Customer Paid)', 
            'Platform Fee (Excl. GST)', 
            'Platform GST', 
            'Total Platform Fee (Incl. GST)'
          ]
        ];

        allPaidPayments.forEach((item, index) => {
          const isVenue = item.bookingType === 'venue';
          const pb = item.priceBreakdown || {};
          const pi = item.platformInvoice || {};
          const pricing = item.pricing || {};
          
          const platformFee = isVenue 
            ? (pb.platformFee || pi.platformFee || 0)
            : (pricing.platformFee || 0);
          
          const platformGST = isVenue 
            ? (pb.platformFeeGST || (pi.cgst + pi.sgst) || 0)
            : (pricing.platformFeeGST || 0);
          
          const platformFeeTotal = isVenue 
            ? (pb.platformFeeTotal || pi.total || 0)
            : (platformFee + platformGST);

          const customerName = item.customer?.name || item.customerInfo?.name || 'N/A';
          const customerEmail = item.customer?.email || item.customerInfo?.email || 'N/A';
          
          const businessName = isVenue 
            ? (item.venue?.businessName || 'N/A')
            : (item.service?.title || item.serviceSnapshot?.title || 'N/A');
          
          const location = isVenue 
            ? (item.venue?.location?.city || 'N/A')
            : (item.service?.city || item.serviceSnapshot?.city || 'N/A');
          
          rows.push([
            index + 1,
            isVenue ? 'Venue' : 'Service',
            item.bookingNumber || 'N/A',
            item.bookingDate || item.eventDate ? new Date(item.bookingDate || item.eventDate).toLocaleDateString('en-IN') : 'N/A',
            customerName,
            customerEmail,
            businessName,
            location,
            item.amount || 0,
            platformFee,
            platformGST,
            platformFeeTotal
          ]);
        });
        
        filename = `Revenue_Statement_${period.replace(/\s/g,'_')}.csv`;
      } catch (error) {
        toast.error('Export failed');
        return;
      }
    }
    const csv = rows.map(r => r.map(c => `"${c??''}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' })); a.download = filename; a.click();
    toast.success('CSV downloaded');
  };

  const inp = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500';

  return (
    <AdminLayout title="Finance" subtitle="Expenses, Liabilities & Revenue">
      <PermissionGuard permission="expenses">

        {/* Filter Bar */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-5 flex flex-wrap items-center gap-3">
          <div className="flex gap-2">
            {['financial','custom'].map(m => (
              <button key={m} onClick={() => setDateMode(m)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${dateMode === m ? 'bg-primary-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                {m === 'financial' ? 'Financial Year' : 'Custom Range'}
              </button>
            ))}
          </div>
          {dateMode === 'financial' && (
            <select value={selectedFY} onChange={e => setSelectedFY(e.target.value)} className="px-4 py-2 border border-gray-300 rounded-lg text-sm bg-white">
              {financialYears.map(fy => <option key={fy.value} value={fy.value}>{fy.label}</option>)}
            </select>
          )}
          {dateMode === 'custom' && (
            <div className="flex items-center gap-2">
              <DatePicker selected={startDate} onChange={setStartDate} maxDate={endDate || new Date()} dateFormat="dd/MM/yyyy" placeholderText="From" className="px-3 py-2 border border-gray-300 rounded-lg text-sm w-32" />
              <span className="text-gray-400">—</span>
              <DatePicker selected={endDate} onChange={setEndDate} minDate={startDate} maxDate={new Date()} dateFormat="dd/MM/yyyy" placeholderText="To" className="px-3 py-2 border border-gray-300 rounded-lg text-sm w-32" />
            </div>
          )}
          <button onClick={handleExportCSV}
            className="flex items-center gap-2 px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg text-sm font-semibold">
            <Download className="w-4 h-4" /> CSV
          </button>
          <div className="ml-auto flex gap-2">
            {activeTab === 'expenses' && (
              <>
                <button
                  onClick={() => {
                    setEditingVendor(null);
                    setVendorForm({ name: '', phone: '', email: '', defaultHead: '', defaultSubHead: '', gstin: '', pan: '', paymentDetails: '', notes: '' });
                    setShowVendorModal(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                >
                  <Users className="h-4 w-4" /> + Add Vendor
                </button>
                <button onClick={() => setShowHeadsModal(true)} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer">
                  <Settings className="h-4 w-4" /> Heads &amp; Sub-Heads
                </button>
                <button onClick={() => setShowAddExp(true)} className="inline-flex items-center gap-2 rounded-lg bg-primary-500 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600 cursor-pointer">
                  <Plus className="h-4 w-4" /> Add Expense
                </button>
              </>
            )}
            {activeTab === 'liabilities' && (
              <button onClick={() => setShowAddLib(true)} className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600">
                <Plus className="h-4 w-4" /> Add Liability
              </button>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-5 bg-gray-100 rounded-xl p-1 w-fit">
          {[['expenses','Expenses'],['liabilities','Liabilities'],['revenue','Revenue']].map(([key, label]) => (
            <button key={key} onClick={() => setActiveTab(key)}
              className={`px-6 py-2 rounded-lg text-sm font-semibold transition-colors ${activeTab === key ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}>
              {label}
            </button>
          ))}
        </div>

        {/* EXPENSES TAB (Head -> Sub-Head -> Vendor Ledger) */}
        {activeTab === 'expenses' && (
          loadingExp ? <div className="flex items-center justify-center py-20"><div className="h-10 w-10 animate-spin rounded-full border-4 border-primary-500 border-t-transparent" /></div> : (
            <div className="space-y-5">
              {/* 4 Easy-to-Understand Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-rose-100 bg-rose-50 p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-rose-600">Total Expenditure</p>
                    <p className="mt-1 text-2xl font-black text-rose-700">{fmtRs(filteredExpStats.total)}</p>
                    <p className="mt-1 text-xs text-rose-600">{filteredExpStats.count} entries • Avg {fmtRs(filteredExpStats.avgEntry)}</p>
                  </div>
                  <Wallet className="h-7 w-7 text-rose-300" />
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">This Month Spend</p>
                    <p className="mt-1 text-2xl font-black text-emerald-800">{fmtRs(filteredExpStats.thisMonthTotal)}</p>
                    <p className="mt-1 text-xs text-emerald-700">{heads.length} active heads</p>
                  </div>
                  <Calendar className="h-7 w-7 text-emerald-300" />
                </div>
                <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">GST Input (ITC Paid)</p>
                    <p className="mt-1 text-2xl font-black text-indigo-700">{fmtRs(filteredExpStats.gst)}</p>
                    <p className="mt-1 text-xs text-indigo-600">Saved Vendors: {expenseVendors.length}</p>
                  </div>
                  <Receipt className="h-7 w-7 text-indigo-300" />
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Top Category &amp; Vendor</p>
                    <p className="mt-1 text-sm font-extrabold text-amber-900 truncate">
                      {expSummary.topHead ? `${expSummary.topHead.head} (${fmtRs(expSummary.topHead.amount)})` : 'No expenses yet'}
                    </p>
                    <p className="mt-1 text-xs text-amber-700 truncate">
                      Top Payee: {expSummary.topVendor ? `${expSummary.topVendor.name} (${fmtRs(expSummary.topVendor.amount)})` : '—'}
                    </p>
                  </div>
                  <BarChart3 className="h-7 w-7 text-amber-300 shrink-0" />
                </div>
              </div>

              {/* Sub-Views & Easy Search / Filter Strip */}
              <div className="bg-white rounded-xl border border-gray-200 p-3.5 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1.5 bg-gray-100 p-1 rounded-lg">
                  {[
                    ['entries', `All Expenses (${filteredExpenses.length})`],
                    ['vendors', `Vendor Ledger (${expenseVendors.length})`],
                    ['breakdown', 'Category Summary'],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setExpSubTab(k)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        expSubTab === k ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                  </div>
                </div>

                {expSubTab === 'entries' && (
                  <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-gray-100">
                    <div className="relative flex-1 min-w-[220px]">
                      <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={expSearch}
                        onChange={(e) => setExpSearch(e.target.value)}
                        placeholder="Search vendor, bill #, remark..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-gray-200 text-xs outline-none focus:border-primary-500"
                      />
                    </div>
                    <select
                      value={expHeadFilter}
                      onChange={(e) => { setExpHeadFilter(e.target.value); setExpSubHeadFilter('all'); }}
                      className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white font-semibold text-gray-700"
                    >
                      <option value="all">All Heads</option>
                      {Array.from(new Set([...heads.map((h) => h.name), ...expenses.map((e) => e.head).filter(Boolean)])).map((hName) => (
                        <option key={hName} value={hName}>{hName}</option>
                      ))}
                    </select>
                    <select
                      value={expSubHeadFilter}
                      onChange={(e) => setExpSubHeadFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white font-semibold text-gray-700"
                    >
                      <option value="all">All Sub-Heads</option>
                      {Array.from(new Set(expenses.filter(e => expHeadFilter === 'all' || e.head === expHeadFilter).map((e) => e.subHead).filter(Boolean))).sort().map((sh) => (
                        <option key={sh} value={sh}>{sh}</option>
                      ))}
                    </select>
                    <select
                      value={expVendorFilter}
                      onChange={(e) => setExpVendorFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white font-semibold text-gray-700"
                    >
                      <option value="all">All Vendors</option>
                      {expenseVendors.map((v) => (
                        <option key={v._id} value={v._id}>{v.name}</option>
                      ))}
                    </select>
                    <select
                      value={expModeFilter}
                      onChange={(e) => setExpModeFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white font-semibold text-gray-700"
                    >
                      <option value="all">All Modes</option>
                      {['UPI', 'Bank Transfer', 'Cash', 'Card', 'Cheque'].map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                    <input type="date" value={expDateFrom} onChange={(e) => setExpDateFrom(e.target.value)} className="px-2 py-1.5 rounded-lg border border-gray-200 text-xs bg-white" title="From Date" />
                    <input type="date" value={expDateTo} onChange={(e) => setExpDateTo(e.target.value)} className="px-2 py-1.5 rounded-lg border border-gray-200 text-xs bg-white" title="To Date" />
                    {(expSearch || expHeadFilter !== 'all' || expSubHeadFilter !== 'all' || expVendorFilter !== 'all' || expModeFilter !== 'all' || expDateFrom || expDateTo) && (
                      <button
                        type="button"
                        onClick={() => { setExpSearch(''); setExpHeadFilter('all'); setExpSubHeadFilter('all'); setExpVendorFilter('all'); setExpModeFilter('all'); setExpDateFrom(''); setExpDateTo(''); }}
                        className="text-xs font-semibold text-red-500 hover:underline px-1.5 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* SUB-VIEW 1: ALL EXPENSE ENTRIES */}
              {expSubTab === 'entries' && (
                <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-600">
                      <th className="px-4 py-3 text-left">Sr. No.</th>
                      <th className="px-4 py-3 text-left">Date</th>
                      <th className="px-4 py-3 text-left">Head / Sub-Head</th>
                      <th className="px-4 py-3 text-left">Vendor / Payee</th>
                      <th className="px-4 py-3 text-left">Mode &amp; Bill #</th>
                      <th className="px-4 py-3 text-right">GST</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3 text-left">Remark</th>
                      <th className="px-4 py-3 text-center">Actions</th>
                    </tr></thead>
                    <tbody>
                      {filteredExpenses.length === 0
                        ? <tr><td colSpan={9} className="px-4 py-8 text-center text-gray-400">No expenses found</td></tr>
                        : filteredExpenses.map((item, i) => (
                          <tr key={item._id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                            <td className="px-4 py-3 text-xs text-gray-400">{i+1}</td>
                            <td className="px-4 py-3 text-xs text-gray-700 whitespace-nowrap">{new Date(item.expenseDate||item.createdAt).toLocaleDateString('en-IN')}</td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-gray-800">{item.head}</div>
                              {item.subHead && <div className="text-xs text-gray-500">↳ {item.subHead}</div>}
                            </td>
                            <td className="px-4 py-3">
                              {(item.vendor?.name || item.vendorName) ? (
                                <div>
                                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-xs font-semibold">
                                    {item.vendor?.name || item.vendorName}
                                  </span>
                                  {item.vendor?.gstin && <div className="text-[10px] text-gray-400 mt-0.5">GSTIN: {item.vendor.gstin}</div>}
                                </div>
                              ) : <span className="text-xs text-gray-400">Direct</span>}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 font-semibold">{item.paymentMode || 'UPI'}</span>
                              {item.invoiceNo && <div className="text-[11px] text-gray-500 mt-0.5">Bill: {item.invoiceNo}</div>}
                            </td>
                            <td className="px-4 py-3 text-right text-xs text-gray-500">{item.gstAmount > 0 ? fmtRs(item.gstAmount) : '—'}</td>
                            <td className="px-4 py-3 text-right font-bold text-rose-600 whitespace-nowrap">{fmtRs(item.amount)}</td>
                            <td className="px-4 py-3 text-xs text-gray-600 max-w-[180px] truncate" title={item.remark || ''}>{item.remark||'—'}</td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  onClick={() => setEditingExp({
                                    ...item,
                                    vendorId: item.vendor?._id || '',
                                    vendorName: item.vendor?.name || item.vendorName || '',
                                    expenseDate: new Date(item.expenseDate||item.createdAt).toISOString().slice(0,10)
                                  })}
                                  className="p-1 text-blue-400 hover:text-blue-600"
                                  title="Edit"
                                ><Pencil className="w-4 h-4" /></button>
                                <button onClick={() => handleDeleteExpense(item._id)} className="p-1 text-red-400 hover:text-red-600" title="Delete"><Trash2 className="w-4 h-4" /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* SUB-VIEW 2: SAVED VENDOR / PAYEE LEDGER */}
              {expSubTab === 'vendors' && (
                <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-600">
                      <th className="px-4 py-3 text-left">Vendor / Payee</th>
                      <th className="px-4 py-3 text-left">Default Head → Sub-Head</th>
                      <th className="px-4 py-3 text-left">GSTIN / Payment</th>
                      <th className="px-4 py-3 text-center">Bills</th>
                      <th className="px-4 py-3 text-right">This Period</th>
                      <th className="px-4 py-3 text-right">All-Time Total</th>
                      <th className="px-4 py-3 text-center">Actions</th>
                    </tr></thead>
                    <tbody>
                      {expenseVendors.length === 0 ? (
                        <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No vendors saved yet. Click <strong>+ Add Vendor</strong> to add suppliers, landlords, or service payees once and track every rupee spent on them.</td></tr>
                      ) : expenseVendors.map((v) => (
                        <tr key={v._id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                          <td className="px-4 py-3">
                            <div className="font-bold text-gray-900">{v.name}</div>
                            <div className="text-xs text-gray-500">{[v.phone, v.email].filter(Boolean).join(' · ') || 'No contact'}</div>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="font-semibold text-gray-800">{v.defaultHead || '—'}</span>
                            {v.defaultSubHead && <span className="text-gray-500"> → {v.defaultSubHead}</span>}
                          </td>
                          <td className="px-4 py-3 text-xs text-gray-600">
                            {v.gstin && <div className="font-mono">{v.gstin}</div>}
                            <div>{v.paymentDetails || '—'}</div>
                          </td>
                          <td className="px-4 py-3 text-center text-xs font-bold text-gray-700">{v.periodBills} ({v.billsCount} all)</td>
                          <td className="px-4 py-3 text-right font-bold text-rose-600">{fmtRs(v.periodSpent)}</td>
                          <td className="px-4 py-3 text-right font-bold text-gray-900">{fmtRs(v.totalSpent)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => {
                                  setExpForm({
                                    head: v.defaultHead || '',
                                    subHead: v.defaultSubHead || '',
                                    vendorId: v._id,
                                    vendorName: v.name,
                                    paymentMode: 'UPI',
                                    invoiceNo: '', referenceNo: '', gstAmount: '', tdsDeducted: '', amount: '',
                                    remark: '',
                                    expenseDate: new Date().toISOString().slice(0, 10)
                                  });
                                  setShowAddExp(true);
                                }}
                                className="px-2 py-1 rounded bg-primary-50 text-primary-700 hover:bg-primary-100 text-[11px] font-bold cursor-pointer"
                              >
                                + Bill
                              </button>
                              <button
                                onClick={() => { setExpVendorFilter(v._id); setExpSubTab('entries'); }}
                                className="px-2 py-1 rounded bg-gray-100 text-gray-700 hover:bg-gray-200 text-[11px] font-bold cursor-pointer"
                              >
                                View
                              </button>
                              <button
                                onClick={() => { setEditingVendor(v); setVendorForm({ name: v.name, phone: v.phone||'', email: v.email||'', defaultHead: v.defaultHead||'', defaultSubHead: v.defaultSubHead||'', gstin: v.gstin||'', pan: v.pan||'', paymentDetails: v.paymentDetails||'', notes: v.notes||'' }); setShowVendorModal(true); }}
                                className="p-1 text-blue-400 hover:text-blue-600"
                                title="Edit Vendor"
                              ><Pencil className="w-3.5 h-3.5" /></button>
                              <button onClick={() => handleDeleteVendor(v._id)} className="p-1 text-red-400 hover:text-red-600" title="Delete Vendor"><Trash2 className="w-3.5 h-3.5" /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* SUB-VIEW 3: VISUAL HEAD-WISE SPEND BREAKDOWN */}
              {expSubTab === 'breakdown' && (
                <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
                  <h3 className="text-sm font-bold text-gray-800">Category-wise Spend Share</h3>
                  {!(expSummary.byHead?.length) ? (
                    <p className="text-xs text-gray-400 py-6 text-center">No expenses in this period</p>
                  ) : expSummary.byHead.map((h) => {
                    const pct = expSummary.totalExpenditure > 0 ? Math.round((h.amount / expSummary.totalExpenditure) * 100) : 0;
                    return (
                      <div key={h.head} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-gray-800">{h.head} <span className="text-gray-400 font-normal">({h.count} bills)</span></span>
                          <span className="text-rose-600 font-bold">{fmtRs(h.amount)} <span className="text-gray-400 font-normal">({pct}%)</span></span>
                        </div>
                        <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full bg-rose-500 rounded-full transition-all" style={{ width: `${Math.max(2, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )
        )}

        {/* LIABILITIES TAB */}
        {activeTab === 'liabilities' && (
          loadingLib ? <div className="flex items-center justify-center py-20"><div className="h-10 w-10 animate-spin rounded-full border-4 border-orange-500 border-t-transparent" /></div> : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl border border-orange-100 bg-orange-50 p-4"><p className="text-xs font-semibold uppercase text-orange-600">Total Liabilities</p><p className="text-2xl font-black text-orange-700 mt-1">{fmtRs(filteredLibSummary.totalAmount)}</p></div>
                <div className="rounded-xl border border-green-100 bg-green-50 p-4"><p className="text-xs font-semibold uppercase text-green-600">Total Paid</p><p className="text-2xl font-black text-green-700 mt-1">{fmtRs(filteredLibSummary.totalPaid)}</p></div>
                <div className="rounded-xl border border-red-100 bg-red-50 p-4"><p className="text-xs font-semibold uppercase text-red-600">Pending</p><p className="text-2xl font-black text-red-700 mt-1">{fmtRs(filteredLibSummary.totalPending)}</p></div>
              </div>

              {/* Settlement Type & Status Filters */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-gray-200 p-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['all', 'All Liabilities'],
                    ['ambassador_payout', 'Ambassador Settlements'],
                    ['venue_settlement', 'Venue Settlements'],
                    ['service_settlement', 'Vendor Settlements'],
                    ['cvp_settlement', 'CVP Settlements'],
                    ['withdrawal_request', 'Withdrawals'],
                    ['manual', 'Manual & GST'],
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setLibTypeFilter(k)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        libTypeFilter === k ? 'bg-orange-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  {[['all', 'All'], ['pending', 'Pending'], ['paid', 'Paid']].map(([st, label]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setLibStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        libStatusFilter === st ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-600">
                    <th className="px-4 py-3 text-left">Sr. No.</th><th className="px-4 py-3 text-left">Type</th><th className="px-4 py-3 text-left">Title</th><th className="px-4 py-3 text-center">Status</th><th className="px-4 py-3 text-right">Total</th><th className="px-4 py-3 text-right">Paid</th><th className="px-4 py-3 text-right">Pending</th><th className="px-4 py-3 text-left">Pay By</th><th className="px-4 py-3 text-left">Remark</th><th className="px-4 py-3 text-center">Actions</th>
                  </tr></thead>
                  <tbody>
                    {filteredLiabilities.length === 0
                      ? <tr><td colSpan={10} className="px-4 py-8 text-center text-gray-400">No liabilities found</td></tr>
                      : filteredLiabilities.map((l, i) => {
                          const pending = (l.totalAmount||0) - (l.paidAmount||0);
                          const isManual = (l.sourceType || 'manual') === 'manual';
                          const isOverdue = isManual && l.payByDate && new Date(l.payByDate) < new Date() && pending > 0;
                          return (
                            <tr key={l._id} className={`border-b border-gray-100 last:border-0 hover:bg-gray-50 ${isOverdue ? 'bg-red-50' : ''}`}>
                              <td className="px-4 py-3 text-xs text-gray-400">{i+1}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                                  l.sourceType === 'ambassador_payout' ? 'bg-purple-100 text-purple-700'
                                  : l.sourceType === 'venue_settlement' ? 'bg-blue-100 text-blue-700'
                                  : l.sourceType === 'cvp_settlement' ? 'bg-amber-100 text-amber-800'
                                  : l.sourceType === 'service_settlement' || l.sourceType === 'withdrawal_request' ? 'bg-indigo-100 text-indigo-700'
                                  : 'bg-gray-100 text-gray-700'
                                }`}>
                                  {l.sourceCategory || 'Manual & GST'}
                                </span>
                              </td>
                              <td className="px-4 py-3 font-semibold text-gray-800">
                                {l.title}
                              </td>
                              <td className="px-4 py-3 text-center">
                                {pending <= 0 ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-700">Paid</span>
                                ) : isOverdue ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">Overdue</span>
                                ) : l.paidAmount > 0 ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-700">Partially Paid</span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">Pending</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-gray-800">{fmtRs(l.totalAmount)}</td>
                              <td className="px-4 py-3 text-right text-green-600 font-semibold">{fmtRs(l.paidAmount)}</td>
                              <td className="px-4 py-3 text-right font-bold text-red-600">{fmtRs(pending)}</td>
                              <td className="px-4 py-3 text-gray-600">{l.payByDate ? new Date(l.payByDate).toLocaleDateString('en-IN') : '—'}</td>
                              <td className="px-4 py-3 text-gray-600 max-w-xs">{l.remark||'—'}</td>
                              <td className="px-4 py-3 text-center">
                                <div className="flex items-center justify-center gap-2">
                                  {pending > 0 && (
                                    <button
                                      onClick={() => { setPayLiabilityModal(l); setPayAmountInput(String(pending)); setPayTxnRef(''); setPayRemark(''); }}
                                      title="Mark Paid"
                                      className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition-colors cursor-pointer"
                                    >
                                      <CreditCard className="w-3.5 h-3.5" /> Pay
                                    </button>
                                  )}
                                  {isManual && (
                                    <>
                                      <button onClick={() => setEditingLib({ ...l, payByDate: l.payByDate ? new Date(l.payByDate).toISOString().slice(0,10) : '' })} className="p-1 text-blue-400 hover:text-blue-600" title="Edit"><Pencil className="w-4 h-4" /></button>
                                      <button onClick={() => handleDeleteLiability(l._id)} className="p-1 text-red-400 hover:text-red-600" title="Delete"><Trash2 className="w-4 h-4" /></button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}

        {/* REVENUE TAB */}
        {activeTab === 'revenue' && (
          loadingRev ? <div className="flex items-center justify-center py-20"><div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent" /></div> : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-rose-100 bg-rose-50 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="text-xs font-semibold uppercase tracking-wide text-rose-600">Expenditure</p><p className="mt-2 text-3xl font-black text-rose-700">{fmtRs(revenue.expenditure)}</p><p className="mt-1 text-xs text-rose-500">Entries: {revExpSummary.totalRecords || 0}</p></div>
                    <div className="rounded-lg bg-white/70 p-2"><Wallet className="h-5 w-5 text-rose-400" /></div>
                  </div>
                </div>
                <div className="rounded-xl border border-orange-100 bg-orange-50 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="text-xs font-semibold uppercase tracking-wide text-orange-600">Liabilities</p><p className="mt-2 text-3xl font-black text-orange-700">{fmtRs(revenue.liab)}</p><p className="mt-1 text-xs text-orange-500">Paid: {fmtRs(revLibSummary.totalPaid)} · Pending: {fmtRs(revLibSummary.totalPending)}</p></div>
                    <div className="rounded-lg bg-white/70 p-2"><Wallet className="h-5 w-5 text-orange-400" /></div>
                  </div>
                </div>
                <div className="rounded-xl border border-blue-100 bg-blue-50 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Platform Revenue</p>
                      <p className="mt-2 text-3xl font-black text-blue-700">{fmtRs(revenue.payment)}</p>
                      <p className="mt-1 text-xs text-blue-500">
                        Bookings: {fmtRs(revenue.bookingRevenue)} · Subscriptions: {fmtRs(revenue.subscriptionRevenue)} ({revSubSummary.count || 0})
                      </p>
                    </div>
                    <div className="rounded-lg bg-white/70 p-2"><IndianRupee className="h-5 w-5 text-blue-400" /></div>
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Gross Profit</p><p className={`mt-2 text-3xl font-black ${revenue.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{fmtRs(revenue.grossProfit)}</p><p className="mt-1 text-xs text-emerald-500">Revenue − Expenditure − Liabilities</p></div>
                    <div className="rounded-lg bg-white/70 p-2"><TrendingUp className="h-5 w-5 text-emerald-400" /></div>
                  </div>
                </div>
              </div>

              {/* Platform Fee & GST Statement Table */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden mt-6">
                <div className="p-5 border-b border-gray-100 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-gray-950 text-lg">Platform Fee & GST Statement</h3>
                    <p className="text-xs text-gray-500 mt-1">Detailed list of bookings with platform fee breakdown</p>
                  </div>
                  <span className="px-3 py-1 bg-primary-50 text-primary-700 text-xs font-bold rounded-full">
                    {totalRecords} Bookings
                  </span>
                </div>
                
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead className="bg-gray-50 border-b border-gray-100 text-gray-600 font-semibold text-xs uppercase tracking-wide">
                      <tr>
                        <th className="px-6 py-4">Sr. No.</th>
                        <th className="px-6 py-4">Type</th>
                        <th className="px-6 py-4">Booking No</th>
                        <th className="px-6 py-4">Date</th>
                        <th className="px-6 py-4">Customer</th>
                        <th className="px-6 py-4">Venue/Service</th>
                        <th className="px-6 py-4 text-right">Booking Amount</th>
                        <th className="px-6 py-4 text-right">Platform Fee</th>
                        <th className="px-6 py-4 text-right">Platform GST</th>
                        <th className="px-6 py-4 text-right">Total Fee (Incl. GST)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-gray-700 font-medium">
                      {payments.length === 0 ? (
                        <tr>
                          <td colSpan="10" className="px-6 py-12 text-center text-gray-400 font-normal">
                            No paid bookings found in this period
                          </td>
                        </tr>
                      ) : (
                        payments.map((p, index) => {
                          const isVenue = p.bookingType === 'venue';
                          const pb = p.priceBreakdown || {};
                          const pi = p.platformInvoice || {};
                          const pricing = p.pricing || {};
                          
                          // Platform fee calculation based on type
                          const platformFee = isVenue 
                            ? (pb.platformFee || pi.platformFee || 0)
                            : (pricing.platformFee || 0);
                          
                          const platformGST = isVenue 
                            ? (pb.platformFeeGST || (pi.cgst + pi.sgst) || 0)
                            : (pricing.platformFeeGST || 0);
                          
                          const platformFeeTotal = isVenue 
                            ? (pb.platformFeeTotal || pi.total || 0)
                            : (platformFee + platformGST);

                          // Customer info
                          const customerName = p.customer?.name || p.customerInfo?.name || 'N/A';
                          const customerEmail = p.customer?.email || p.customerInfo?.email || 'N/A';
                          
                          // Venue/Service info
                          const businessName = isVenue 
                            ? (p.venue?.businessName || 'N/A')
                            : (p.service?.title || p.serviceSnapshot?.title || 'N/A');
                          
                          const location = isVenue 
                            ? (p.venue?.location?.city || 'N/A')
                            : (p.service?.city || p.serviceSnapshot?.city || 'N/A');
                          
                          return (
                            <tr key={p._id} className="hover:bg-gray-50/50 transition-colors">
                              <td className="px-6 py-4 text-gray-400 text-xs">
                                {(currentPage - 1) * 10 + index + 1}
                              </td>
                              <td className="px-6 py-4">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                                  isVenue 
                                    ? 'bg-blue-100 text-blue-700' 
                                    : 'bg-purple-100 text-purple-700'
                                }`}>
                                  {isVenue ? 'Venue' : 'Service'}
                                </span>
                              </td>
                              <td className="px-6 py-4 font-mono text-xs text-gray-900">
                                {p.bookingNumber || 'N/A'}
                              </td>
                              <td className="px-6 py-4 text-xs">
                                {p.bookingDate || p.eventDate 
                                  ? new Date(p.bookingDate || p.eventDate).toLocaleDateString('en-IN') 
                                  : 'N/A'}
                              </td>
                              <td className="px-6 py-4">
                                <div className="max-w-[150px] truncate">
                                  <p className="text-gray-900 text-xs truncate font-semibold">{customerName}</p>
                                  <p className="text-gray-400 text-[10px] truncate">{customerEmail}</p>
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <div className="max-w-[150px] truncate">
                                  <p className="text-gray-900 text-xs truncate font-semibold">{businessName}</p>
                                  <p className="text-gray-400 text-[10px] truncate">{location}</p>
                                </div>
                              </td>
                              <td className="px-6 py-4 text-right text-gray-500 text-xs">
                                {fmtRs(p.amount)}
                              </td>
                              <td className="px-6 py-4 text-right text-xs">
                                {fmtRs(platformFee)}
                              </td>
                              <td className="px-6 py-4 text-right text-gray-500 text-xs">
                                {fmtRs(platformGST)}
                              </td>
                              <td className="px-6 py-4 text-right text-primary-600 font-bold text-xs">
                                {fmtRs(platformFeeTotal)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls */}
                {totalPages > 1 && (
                  <div className="p-4 border-t border-gray-100 flex items-center justify-between flex-wrap gap-3">
                    <span className="text-xs text-gray-500">
                      Showing Page {currentPage} of {totalPages} ({totalRecords} total records)
                    </span>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                        disabled={currentPage === 1}
                        className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold hover:bg-gray-50 disabled:opacity-50 transition-colors"
                      >
                        Previous
                      </button>
                      <button
                        onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                        disabled={currentPage === totalPages}
                        className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold hover:bg-gray-50 disabled:opacity-50 transition-colors"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Subscription Revenue Breakdown Table */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden mt-6">
                <div className="p-5 border-b border-gray-100 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-gray-950 text-lg">Subscription Plan Revenue</h3>
                    <p className="text-xs text-gray-500 mt-1">Paid owner &amp; partner subscription plans in this period</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-full">
                      Total: {fmtRs(revSubSummary.totalRevenue || 0)}
                    </span>
                    <span className="px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-full">
                      {revSubSummary.count || 0} Plans
                    </span>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead className="bg-gray-50 border-b border-gray-100 text-gray-600 font-semibold text-xs uppercase tracking-wide">
                      <tr>
                        <th className="px-6 py-3">Sr. No.</th>
                        <th className="px-6 py-3">Date</th>
                        <th className="px-6 py-3">Owner</th>
                        <th className="px-6 py-3">Plan</th>
                        <th className="px-6 py-3">Billing Cycle</th>
                        <th className="px-6 py-3 text-right">Base Amount</th>
                        <th className="px-6 py-3 text-right">GST</th>
                        <th className="px-6 py-3 text-right">Total Paid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-gray-700 font-medium">
                      {revSubscriptions.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-6 py-8 text-center text-gray-400 font-normal">
                            No paid subscriptions in this period
                          </td>
                        </tr>
                      ) : (
                        revSubscriptions.map((s, idx) => (
                          <tr key={s._id} className="hover:bg-gray-50/50">
                            <td className="px-6 py-3 text-xs text-gray-400">{idx + 1}</td>
                            <td className="px-6 py-3 text-xs">{s.createdAt ? new Date(s.createdAt).toLocaleDateString('en-IN') : 'N/A'}</td>
                            <td className="px-6 py-3 text-xs">
                              <div className="font-semibold text-gray-900">{s.owner?.name || 'Owner'}</div>
                              <div className="text-[10px] text-gray-400">{s.owner?.email || ''}</div>
                            </td>
                            <td className="px-6 py-3 text-xs font-bold uppercase text-indigo-700">{s.plan || 'Pro'}</td>
                            <td className="px-6 py-3 text-xs capitalize">{s.billingCycle || 'monthly'}</td>
                            <td className="px-6 py-3 text-right text-xs">{fmtRs(s.amount || 0)}</td>
                            <td className="px-6 py-3 text-right text-xs text-gray-500">{fmtRs(s.taxAmount || 0)}</td>
                            <td className="px-6 py-3 text-right text-xs font-bold text-emerald-600">{fmtRs(s.totalAmount ?? s.amount ?? 0)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )
        )}

        {/* ── MODALS ── */}

        {/* Add Expense (Vendor -> Head -> Sub-Head Guided Flow) */}
        {showAddExp && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-y-auto">
            <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl my-auto">
              <div className="mb-4 flex items-center justify-between"><h2 className="text-base font-bold text-gray-800">Add Expense</h2><button onClick={() => setShowAddExp(false)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button></div>
              <form onSubmit={handleAddExpense} className="space-y-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-gray-700">1. Vendor / Payee (Optional)</label>
                    <button
                      type="button"
                      onClick={() => { setShowAddExp(false); setEditingVendor(null); setShowVendorModal(true); }}
                      className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                    >+ New Vendor</button>
                  </div>
                  <select
                    value={expForm.vendorId}
                    onChange={(e) => {
                      const vid = e.target.value;
                      const vObj = expenseVendors.find((v) => v._id === vid);
                      setExpForm((p) => ({
                        ...p,
                        vendorId: vid,
                        vendorName: vObj ? vObj.name : '',
                        head: vObj?.defaultHead || p.head,
                        subHead: vObj?.defaultSubHead || p.subHead,
                      }));
                    }}
                    className={`${inp} bg-white`}
                  >
                    <option value="">Direct Expense (No saved vendor)</option>
                    {expenseVendors.map((v) => (
                      <option key={v._id} value={v._id}>{v.name}{v.defaultHead ? ` — ${v.defaultHead}` : ''}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">2. Expense Head <span className="text-red-500">*</span></label>
                  <div className="flex gap-2">
                    <select
                      value={showCustomAddHead ? '__custom__' : expForm.head}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') {
                          setShowCustomAddHead(true);
                          setExpForm((p) => ({ ...p, head: '', subHead: '' }));
                        } else {
                          setShowCustomAddHead(false);
                          setShowCustomAddSubHead(false);
                          setExpForm((p) => ({ ...p, head: val, subHead: '' }));
                        }
                      }}
                      className={`flex-1 ${inp} bg-white`}
                    >
                      <option value="">Select Expense Head</option>
                      {heads.map((h) => (
                        <option key={h._id} value={h.name}>{h.name}</option>
                      ))}
                      <option value="__custom__">+ Type Custom Head...</option>
                    </select>
                    <button type="button" onClick={() => { setShowAddExp(false); setShowHeadsModal(true); }} className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-600 hover:bg-gray-50 whitespace-nowrap">+ Heads</button>
                  </div>
                  {showCustomAddHead && (
                    <input
                      type="text"
                      placeholder="Enter new expense head (e.g. Office & Admin)"
                      value={expForm.head}
                      onChange={(e) => setExpForm((p) => ({ ...p, head: e.target.value }))}
                      className={`mt-2 ${inp} bg-white`}
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">3. Sub-Head / Category</label>
                  {(selectedAddHeadObj?.subHeads || []).length > 0 && !showCustomAddSubHead ? (
                    <select
                      value={expForm.subHead}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom_sub__') {
                          setShowCustomAddSubHead(true);
                          setExpForm((p) => ({ ...p, subHead: '' }));
                        } else {
                          setExpForm((p) => ({ ...p, subHead: val }));
                        }
                      }}
                      className={`${inp} bg-white`}
                    >
                      <option value="">Select Sub-Head (optional)</option>
                      {(selectedAddHeadObj?.subHeads || []).map((sh) => (
                        <option key={sh} value={sh}>{sh}</option>
                      ))}
                      <option value="__custom_sub__">+ Type Custom Sub-Head...</option>
                    </select>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Pick or type sub-head (e.g. Rent, Electricity)"
                        value={expForm.subHead}
                        onChange={(e) => setExpForm((p) => ({ ...p, subHead: e.target.value }))}
                        className={`flex-1 ${inp}`}
                      />
                      {(selectedAddHeadObj?.subHeads || []).length > 0 && (
                        <button type="button" onClick={() => setShowCustomAddSubHead(false)} className="px-2.5 py-2 border border-gray-300 rounded-lg text-xs text-gray-600">List</button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block text-xs font-semibold text-gray-700 mb-1">Amount Paid (₹) <span className="text-red-500">*</span></label><input type="number" min="0" placeholder="0.00" value={expForm.amount} onChange={e => setExpForm(p => ({ ...p, amount: e.target.value }))} className={inp} /></div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Date</label><input type="date" value={expForm.expenseDate} onChange={e => setExpForm(p => ({ ...p, expenseDate: e.target.value }))} className={inp} /></div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Mode</label>
                    <select value={expForm.paymentMode} onChange={(e) => setExpForm((p) => ({ ...p, paymentMode: e.target.value }))} className={`${inp} bg-white`}>
                      {['UPI', 'Bank Transfer', 'Cash', 'Card', 'Cheque'].map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Bill / Invoice #</label><input type="text" placeholder="INV-01" value={expForm.invoiceNo} onChange={e => setExpForm(p => ({ ...p, invoiceNo: e.target.value }))} className={inp} /></div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">GST Paid (₹)</label><input type="number" min="0" placeholder="0" value={expForm.gstAmount} onChange={e => setExpForm(p => ({ ...p, gstAmount: e.target.value }))} className={inp} /></div>
                </div>

                <div><label className="block text-xs font-semibold text-gray-600 mb-1">Remark</label><textarea placeholder="Remark (optional)" value={expForm.remark} onChange={e => setExpForm(p => ({ ...p, remark: e.target.value }))} rows={2} className={inp} /></div>
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={savingExp} className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-primary-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-60"><Plus className="h-4 w-4" />{savingExp ? 'Saving...' : 'Save Expense'}</button>
                  <button type="button" onClick={() => setShowAddExp(false)} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">Cancel</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Expense */}
        {editingExp && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-y-auto">
            <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl my-auto">
              <div className="mb-4 flex items-center justify-between"><h2 className="text-base font-bold text-gray-800">Edit Expense</h2><button onClick={() => setEditingExp(null)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button></div>
              <form onSubmit={handleEditExpense} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Vendor / Payee</label>
                  <select
                    value={editingExp.vendorId || ''}
                    onChange={(e) => {
                      const vid = e.target.value;
                      const vObj = expenseVendors.find((v) => v._id === vid);
                      setEditingExp((p) => ({ ...p, vendorId: vid, vendorName: vObj ? vObj.name : '' }));
                    }}
                    className={`${inp} bg-white`}
                  >
                    <option value="">Direct Expense (No saved vendor)</option>
                    {expenseVendors.map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Expense Head <span className="text-red-500">*</span></label>
                  <select
                    value={showCustomEditHead ? '__custom__' : (heads.some(h => h.name === editingExp.head) ? editingExp.head : '__custom__')}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') {
                        setShowCustomEditHead(true);
                        setEditingExp((p) => ({ ...p, head: '', subHead: '' }));
                      } else {
                        setShowCustomEditHead(false);
                        setShowCustomEditSubHead(false);
                        setEditingExp((p) => ({ ...p, head: val, subHead: '' }));
                      }
                    }}
                    className={`w-full ${inp} bg-white`}
                  >
                    <option value="">Select Expense Head</option>
                    {heads.map((h) => <option key={h._id} value={h.name}>{h.name}</option>)}
                    <option value="__custom__">+ Type Custom Head...</option>
                  </select>
                  {(showCustomEditHead || (editingExp.head && !heads.some(h => h.name === editingExp.head))) && (
                    <input
                      type="text"
                      value={editingExp.head}
                      onChange={(e) => setEditingExp((p) => ({ ...p, head: e.target.value }))}
                      placeholder="Enter custom expense head"
                      className={`mt-2 w-full ${inp} bg-white`}
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Sub-Head / Category</label>
                  {(selectedEditHeadObj?.subHeads || []).length > 0 && !showCustomEditSubHead ? (
                    <select
                      value={editingExp.subHead || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom_sub__') {
                          setShowCustomEditSubHead(true);
                          setEditingExp((p) => ({ ...p, subHead: '' }));
                        } else {
                          setEditingExp((p) => ({ ...p, subHead: val }));
                        }
                      }}
                      className={`w-full ${inp} bg-white`}
                    >
                      <option value="">Select Sub-Head (optional)</option>
                      {(selectedEditHeadObj?.subHeads || []).map((sh) => <option key={sh} value={sh}>{sh}</option>)}
                      <option value="__custom_sub__">+ Type Custom Sub-Head...</option>
                    </select>
                  ) : (
                    <div className="flex gap-2">
                      <input type="text" value={editingExp.subHead || ''} onChange={(e) => setEditingExp((p) => ({ ...p, subHead: e.target.value }))} className={`flex-1 ${inp}`} />
                      {(selectedEditHeadObj?.subHeads || []).length > 0 && (
                        <button type="button" onClick={() => setShowCustomEditSubHead(false)} className="px-2.5 py-2 border border-gray-300 rounded-lg text-xs text-gray-600">List</button>
                      )}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block text-xs font-semibold text-gray-700 mb-1">Amount Paid (₹) <span className="text-red-500">*</span></label><input type="number" min="0" value={editingExp.amount} onChange={e => setEditingExp(p => ({ ...p, amount: e.target.value }))} className={inp} /></div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Date</label><input type="date" value={editingExp.expenseDate} onChange={e => setEditingExp(p => ({ ...p, expenseDate: e.target.value }))} className={inp} /></div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Mode</label>
                    <select value={editingExp.paymentMode || 'UPI'} onChange={(e) => setEditingExp((p) => ({ ...p, paymentMode: e.target.value }))} className={`${inp} bg-white`}>
                      {['UPI', 'Bank Transfer', 'Cash', 'Card', 'Cheque'].map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Bill #</label><input type="text" value={editingExp.invoiceNo||''} onChange={e => setEditingExp(p => ({ ...p, invoiceNo: e.target.value }))} className={inp} /></div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">GST Paid (₹)</label><input type="number" min="0" value={editingExp.gstAmount||0} onChange={e => setEditingExp(p => ({ ...p, gstAmount: e.target.value }))} className={inp} /></div>
                </div>
                <div><label className="block text-xs font-semibold text-gray-600 mb-1">Remark</label><textarea value={editingExp.remark||''} onChange={e => setEditingExp(p => ({ ...p, remark: e.target.value }))} rows={2} className={inp} /></div>
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={savingExp} className="flex-1 py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-lg font-bold text-sm disabled:opacity-60">{savingExp ? 'Saving...' : 'Save Changes'}</button>
                  <button type="button" onClick={() => setEditingExp(null)} className="flex-1 py-2.5 border border-gray-300 text-gray-700 rounded-lg font-bold text-sm hover:bg-gray-50">Cancel</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Add Liability */}
        {showAddLib && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
              <div className="mb-5 flex items-center justify-between"><h2 className="text-base font-bold text-gray-800">Add Liability</h2><button onClick={() => setShowAddLib(false)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button></div>
              <form onSubmit={handleAddLiability} className="space-y-4">
                <div><label className="block text-xs font-semibold text-gray-600 mb-1">Title <span className="text-red-500">*</span></label><input type="text" placeholder="e.g. Bank Loan EMI" value={libForm.title} onChange={e => setLibForm(p => ({ ...p, title: e.target.value }))} className={inp} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Total Amount <span className="text-red-500">*</span></label><input type="number" placeholder="0" value={libForm.totalAmount} onChange={e => setLibForm(p => ({ ...p, totalAmount: e.target.value }))} className={inp} /></div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Paid Amount</label><input type="number" placeholder="0" value={libForm.paidAmount} onChange={e => setLibForm(p => ({ ...p, paidAmount: e.target.value }))} className={inp} /></div>
                </div>
                <div><label className="block text-xs font-semibold text-gray-600 mb-1">Pay By Date</label><input type="date" value={libForm.payByDate} onChange={e => setLibForm(p => ({ ...p, payByDate: e.target.value }))} className={inp} /></div>
                <div><label className="block text-xs font-semibold text-gray-600 mb-1">Remark</label><textarea placeholder="Remark (optional)" value={libForm.remark} onChange={e => setLibForm(p => ({ ...p, remark: e.target.value }))} rows={2} className={inp} /></div>
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={savingLib} className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60"><Plus className="h-4 w-4" />{savingLib ? 'Saving...' : 'Add Liability'}</button>
                  <button type="button" onClick={() => setShowAddLib(false)} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">Cancel</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Record Liability Payment Modal */}
        {payLiabilityModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-gray-900">Record Payment</h2>
                  <p className="text-xs text-gray-500 mt-0.5">{payLiabilityModal.title}</p>
                </div>
                <button onClick={() => setPayLiabilityModal(null)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button>
              </div>

              <div className="bg-gray-50 rounded-xl p-3 border border-gray-200 mb-4 space-y-1.5 text-xs">
                <div className="flex justify-between text-gray-600"><span>Total Liability:</span><span className="font-bold text-gray-900">{fmtRs(payLiabilityModal.totalAmount)}</span></div>
                <div className="flex justify-between text-gray-600"><span>Already Paid:</span><span className="font-semibold text-green-600">{fmtRs(payLiabilityModal.paidAmount)}</span></div>
                <div className="flex justify-between text-gray-900 font-bold border-t border-gray-200 pt-1">
                  <span>Remaining Pending:</span>
                  <span className="text-red-600">{fmtRs(payLiabilityModal.totalAmount - payLiabilityModal.paidAmount)}</span>
                </div>
              </div>

              <form onSubmit={handleRecordLiabilityPayment} className="space-y-4">
                {(payLiabilityModal.sourceType || 'manual') === 'manual' ? (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Payment Amount to Pay Now (₹) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={payLiabilityModal.totalAmount - payLiabilityModal.paidAmount}
                      placeholder="Enter amount"
                      value={payAmountInput}
                      onChange={e => setPayAmountInput(e.target.value)}
                      className={inp}
                      autoFocus
                    />
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setPayAmountInput(String(payLiabilityModal.totalAmount - payLiabilityModal.paidAmount))}
                        className="text-[11px] px-2.5 py-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg"
                      >
                        Pay Full Pending ({fmtRs(payLiabilityModal.totalAmount - payLiabilityModal.paidAmount)})
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Transaction Reference / UTR
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. UTR1234567890 (optional)"
                        value={payTxnRef}
                        onChange={e => setPayTxnRef(e.target.value)}
                        className={inp}
                        autoFocus
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Settlement Remarks
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Paid via NEFT / UPI"
                        value={payRemark}
                        onChange={e => setPayRemark(e.target.value)}
                        className={inp}
                      />
                    </div>
                  </>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={paySaving || ((payLiabilityModal.sourceType || 'manual') === 'manual' && !payAmountInput)}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <CreditCard className="w-4 h-4" />
                    {paySaving ? 'Recording...' : (payLiabilityModal.sourceType || 'manual') === 'manual' ? 'Confirm Payment' : 'Mark Settlement Paid'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayLiabilityModal(null)}
                    className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Liability */}
        {editingLib && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
              <div className="mb-5 flex items-center justify-between"><h2 className="text-base font-bold text-gray-800">Edit Liability</h2><button onClick={() => setEditingLib(null)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button></div>
              <form onSubmit={handleEditLiability} className="space-y-4">
                <div><label className="block text-xs font-semibold text-gray-600 mb-1">Title <span className="text-red-500">*</span></label><input type="text" value={editingLib.title||''} onChange={e => setEditingLib(p => ({ ...p, title: e.target.value }))} className={inp} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Total Amount <span className="text-red-500">*</span></label><input type="number" value={editingLib.totalAmount||''} onChange={e => setEditingLib(p => ({ ...p, totalAmount: e.target.value }))} className={inp} /></div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Paid Amount</label><input type="number" value={editingLib.paidAmount||''} onChange={e => setEditingLib(p => ({ ...p, paidAmount: e.target.value }))} className={inp} /></div>
                </div>
                <div><label className="block text-xs font-semibold text-gray-600 mb-1">Pay By Date</label><input type="date" value={editingLib.payByDate||''} onChange={e => setEditingLib(p => ({ ...p, payByDate: e.target.value }))} className={inp} /></div>
                <div><label className="block text-xs font-semibold text-gray-600 mb-1">Remark</label><textarea value={editingLib.remark||''} onChange={e => setEditingLib(p => ({ ...p, remark: e.target.value }))} rows={2} className={inp} /></div>
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={savingLib} className="flex-1 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-bold text-sm disabled:opacity-60">{savingLib ? 'Saving...' : 'Save Changes'}</button>
                  <button type="button" onClick={() => setEditingLib(null)} className="flex-1 py-2.5 border border-gray-300 text-gray-700 rounded-lg font-bold text-sm hover:bg-gray-50">Cancel</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Add / Edit Vendor (Payee) Modal */}
        {showVendorModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-y-auto">
            <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl my-auto">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-800">{editingVendor ? 'Edit Expense Vendor' : 'Add Expense Vendor / Payee'}</h2>
                <button onClick={() => setShowVendorModal(false)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button>
              </div>
              <form onSubmit={handleSaveVendor} className="space-y-3.5">
                <div><label className="block text-xs font-semibold text-gray-700 mb-1">Vendor / Supplier Name <span className="text-red-500">*</span></label><input type="text" placeholder="e.g. Ramesh Electricals, Jio Fiber, AWS" value={vendorForm.name} onChange={e => setVendorForm(p => ({ ...p, name: e.target.value }))} className={inp} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Phone</label><input type="text" placeholder="9876543210" value={vendorForm.phone} onChange={e => setVendorForm(p => ({ ...p, phone: e.target.value }))} className={inp} /></div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Email</label><input type="email" placeholder="vendor@example.com" value={vendorForm.email} onChange={e => setVendorForm(p => ({ ...p, email: e.target.value }))} className={inp} /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Default Head</label>
                    <input type="text" list="vendor-heads-list" placeholder="e.g. Office & Admin" value={vendorForm.defaultHead} onChange={e => setVendorForm(p => ({ ...p, defaultHead: e.target.value }))} className={inp} />
                    <datalist id="vendor-heads-list">{heads.map(h => <option key={h._id} value={h.name}>{h.name}</option>)}</datalist>
                  </div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">Default Sub-Head</label><input type="text" placeholder="e.g. Internet / Rent" value={vendorForm.defaultSubHead} onChange={e => setVendorForm(p => ({ ...p, defaultSubHead: e.target.value }))} className={inp} /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">GSTIN (Optional)</label><input type="text" placeholder="23AAAAA0000A1Z5" value={vendorForm.gstin} onChange={e => setVendorForm(p => ({ ...p, gstin: e.target.value.toUpperCase() }))} className={inp} /></div>
                  <div><label className="block text-xs font-semibold text-gray-600 mb-1">UPI / Bank Account</label><input type="text" placeholder="vendor@upi or Acct" value={vendorForm.paymentDetails} onChange={e => setVendorForm(p => ({ ...p, paymentDetails: e.target.value }))} className={inp} /></div>
                </div>
                <div className="flex gap-2 pt-2">
                  <button type="submit" disabled={vendorSaving} className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-sm disabled:opacity-60">{vendorSaving ? 'Saving...' : 'Save Vendor'}</button>
                  <button type="button" onClick={() => setShowVendorModal(false)} className="px-4 py-2.5 border border-gray-300 text-gray-700 rounded-lg font-semibold text-sm hover:bg-gray-50">Cancel</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Manage Heads & Sub-Heads */}
        {showHeadsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
              <div className="mb-4 flex items-center justify-between"><h2 className="text-base font-bold text-gray-800">Manage Expense Heads &amp; Sub-Heads</h2><button onClick={() => setShowHeadsModal(false)} className="text-gray-400 hover:text-gray-600 text-xl font-bold">×</button></div>
              <div className="space-y-2 mb-4 bg-gray-50 p-3 rounded-lg border border-gray-100">
                <input type="text" placeholder="Head Name (e.g. Office & Admin) *" value={newHeadName} onChange={e => setNewHeadName(e.target.value)} className={`${inp} bg-white`} />
                <div className="flex gap-2">
                  <input type="text" placeholder="Sub-Heads comma separated (e.g. Rent, Electricity, Tea)" value={newHeadSubHeads} onChange={e => setNewHeadSubHeads(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAddHead()} className={`flex-1 ${inp} bg-white`} />
                  <button onClick={handleAddHead} disabled={headSaving} className="px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-sm font-semibold disabled:opacity-50">{headSaving ? '...' : 'Add'}</button>
                </div>
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {heads.length === 0 ? <p className="text-sm text-gray-400 text-center py-4">No heads yet</p>
                  : heads.map(h => (
                    <div key={h._id} className="p-3 rounded-lg bg-gray-50 border border-gray-100 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-gray-800">{h.name}</span>
                        <div className="flex items-center gap-2">
                          <button onClick={() => setEditingHeadSubs({ id: h._id, text: (h.subHeads || []).join(', ') })} className="text-xs font-semibold text-blue-600 hover:underline">Edit Sub-Heads</button>
                          <button onClick={() => handleDeleteHead(h._id)} className="p-1 text-red-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                      {editingHeadSubs.id === h._id ? (
                        <div className="flex gap-2">
                          <input type="text" value={editingHeadSubs.text} onChange={(e) => setEditingHeadSubs((p) => ({ ...p, text: e.target.value }))} placeholder="Comma-separated sub-heads" className={`flex-1 ${inp} bg-white text-xs`} />
                          <button onClick={() => handleSaveHeadSubHeads(h._id, editingHeadSubs.text)} className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs font-bold">Save</button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {(h.subHeads || []).length === 0 ? <span className="text-[11px] text-gray-400">No sub-heads yet</span> : h.subHeads.map((sh) => (
                            <span key={sh} className="px-2 py-0.5 rounded bg-white border border-gray-200 text-[11px] text-gray-600">{sh}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
              </div>
              <button onClick={() => setShowHeadsModal(false)} className="mt-5 w-full py-2.5 border border-gray-300 text-gray-700 rounded-lg font-semibold text-sm hover:bg-gray-50">Close</button>
            </div>
          </div>
        )}

      </PermissionGuard>
    </AdminLayout>
  );
}
