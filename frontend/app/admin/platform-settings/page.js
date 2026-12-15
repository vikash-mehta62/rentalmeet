'use client';

import { useState, useEffect } from 'react';
import { useAuthStore } from '@/lib/store';
import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import { Percent, Save, Settings as SettingsIcon, Calculator, Upload, X, Building2, Briefcase, Plus, Trash2, Layers, IndianRupee } from 'lucide-react';
import toast from 'react-hot-toast';
import { serviceCategories } from '@/data/serviceData';
import InvoiceDownload from '@/components/booking/InvoiceDownload';

const DEFAULT_VENUE_COST_SLABS = [
  { label: 'Up to ₹10,000', minCost: 0, maxCost: 10000, feeType: 'percentage', feeValue: 5, cgst: 9, sgst: 9 },
  { label: '₹10,001 – ₹20,000', minCost: 10001, maxCost: 20000, feeType: 'percentage', feeValue: 5, cgst: 9, sgst: 9 },
  { label: '₹20,001 – ₹30,000', minCost: 20001, maxCost: 30000, feeType: 'percentage', feeValue: 5, cgst: 9, sgst: 9 },
  { label: '₹30,001 – ₹50,000', minCost: 30001, maxCost: 50000, feeType: 'percentage', feeValue: 5, cgst: 9, sgst: 9 },
  { label: '₹50,001 – ₹1,00,000', minCost: 50001, maxCost: 100000, feeType: 'percentage', feeValue: 5, cgst: 9, sgst: 9 },
  { label: 'Above ₹1,00,000', minCost: 100001, maxCost: null, feeType: 'percentage', feeValue: 5, cgst: 9, sgst: 9 }
];

const DEFAULT_VENUE_OWNER_COST_SLABS = [
  { label: 'Up to ₹10,000', minCost: 0, maxCost: 10000, feeType: 'percentage', feeValue: 0, cgst: 9, sgst: 9 },
  { label: '₹10,001 – ₹20,000', minCost: 10001, maxCost: 20000, feeType: 'percentage', feeValue: 0, cgst: 9, sgst: 9 },
  { label: '₹20,001 – ₹30,000', minCost: 20001, maxCost: 30000, feeType: 'percentage', feeValue: 0, cgst: 9, sgst: 9 },
  { label: '₹30,001 – ₹50,000', minCost: 30001, maxCost: 50000, feeType: 'percentage', feeValue: 0, cgst: 9, sgst: 9 },
  { label: '₹50,001 – ₹1,00,000', minCost: 50001, maxCost: 100000, feeType: 'percentage', feeValue: 0, cgst: 9, sgst: 9 },
  { label: 'Above ₹1,00,000', minCost: 100001, maxCost: null, feeType: 'percentage', feeValue: 0, cgst: 9, sgst: 9 }
];

const DEFAULT_VENUE = {
  venueCGST: 9,
  venueSGST: 9,
  venueHSN: '9973',
  platformFeeType: 'percentage',
  platformFeeValue: 5,
  platformFeePercentage: 5,
  platformCGST: 9,
  platformSGST: 9
};

const DEFAULT_SVC = {
  serviceCGST: 9,
  serviceSGST: 9,
  serviceHSN: '',
  servicePlatformFee: 5,
  servicePlatformCGST: 9,
  servicePlatformSGST: 9,
  serviceCategoryRates: []
};

function computeSlabsPreview({
  amt,
  gstC,
  gstS,
  costSlabsEnabled,
  costSlabs,
  fallbackFeeType,
  fallbackFeeValue,
  fallbackCgst,
  fallbackSgst,
  multiplierRule,
  deductionSlabsEnabled,
  deductionSlabs
}) {
  const cgst = amt * (gstC || 0) / 100;
  const sgst = amt * (gstS || 0) / 100;

  const sortedSlabs = [...(costSlabs || [])]
    .filter(s => s && s.isActive !== false)
    .sort((a, b) => Number(a.minCost || 0) - Number(b.minCost || 0));
  const matchingSlab = (costSlabsEnabled
    ? sortedSlabs.find(slab => {
        const min = Number(slab.minCost || 0);
        const max = slab.maxCost !== null && slab.maxCost !== undefined && slab.maxCost !== '' && Number(slab.maxCost) > 0 ? Number(slab.maxCost) : Infinity;
        return amt >= min && amt <= max;
      })
    : null) || {
    feeType: fallbackFeeType,
    feeValue: fallbackFeeValue,
    cgst: fallbackCgst,
    sgst: fallbackSgst,
    label: costSlabsEnabled ? 'Default Global' : 'Cost Slabs Inactive (Global Fallback)'
  };

  const basePFee = matchingSlab.feeType === 'fixed'
    ? (matchingSlab.feeValue || 0)
    : amt * (matchingSlab.feeValue || 0) / 100;
  let extraPFee = 0;
  if (costSlabsEnabled && multiplierRule?.enabled && amt > Number(multiplierRule.thresholdAmount || 0) && Number(multiplierRule.stepAmount || 0) > 0) {
    const excess = amt - Number(multiplierRule.thresholdAmount || 0);
    const steps = Math.ceil(excess / Number(multiplierRule.stepAmount || 1000));
    extraPFee = steps * Number(multiplierRule.feePerStep || 0) * Number(multiplierRule.multiplier || 1);
    if (multiplierRule.maxCap && Number(multiplierRule.maxCap) > 0) {
      extraPFee = Math.min(extraPFee, Number(multiplierRule.maxCap));
    }
  }
  const pFee = basePFee + extraPFee;
  const pCgst = pFee * (matchingSlab.cgst || 0) / 100;
  const pSgst = pFee * (matchingSlab.sgst || 0) / 100;

  const sortedDedSlabs = [...(deductionSlabs || [])]
    .filter(s => s && s.isActive !== false)
    .sort((a, b) => Number(a.minCost || 0) - Number(b.minCost || 0));
  const matchingDedSlab = (deductionSlabsEnabled
    ? sortedDedSlabs.find(slab => {
        const min = Number(slab.minCost || 0);
        const max = slab.maxCost !== null && slab.maxCost !== undefined && slab.maxCost !== '' && Number(slab.maxCost) > 0 ? Number(slab.maxCost) : Infinity;
        return amt >= min && amt <= max;
      })
    : null) || { label: deductionSlabsEnabled ? 'None' : 'Inactive', feeType: 'percentage', feeValue: 0, cgst: 9, sgst: 9 };

  const partnerFee = matchingDedSlab.feeType === 'fixed'
    ? Number(matchingDedSlab.feeValue || 0)
    : amt * Number(matchingDedSlab.feeValue || 0) / 100;
  const partnerCgst = partnerFee > 0 ? partnerFee * Number(matchingDedSlab.cgst || 0) / 100 : 0;
  const partnerSgst = partnerFee > 0 ? partnerFee * Number(matchingDedSlab.sgst || 0) / 100 : 0;
  const partnerFeeTotal = partnerFee + partnerCgst + partnerSgst;
  const netPartnerWallet = Math.max(0, (amt + cgst + sgst) - partnerFeeTotal);

  return {
    amt,
    cgst,
    sgst,
    baseTotal: amt + cgst + sgst,
    venueTotal: amt + cgst + sgst,
    slabLabel: matchingSlab.label,
    feeType: matchingSlab.feeType,
    feeValue: matchingSlab.feeValue,
    cgstRate: matchingSlab.cgst,
    sgstRate: matchingSlab.sgst,
    pFee,
    pCgst,
    pSgst,
    pTotal: pFee + pCgst + pSgst,
    total: amt + cgst + sgst + pFee + pCgst + pSgst,
    ownerSlabLabel: matchingDedSlab.label,
    ownerFeeType: matchingDedSlab.feeType,
    ownerFeeValue: matchingDedSlab.feeValue,
    ownerCgstRate: matchingDedSlab.cgst,
    ownerSgstRate: matchingDedSlab.sgst,
    ownerFee: partnerFee,
    ownerCgst: partnerCgst,
    ownerSgst: partnerSgst,
    ownerFeeTotal: partnerFeeTotal,
    netOwnerWallet: netPartnerWallet
  };
}

function CostSlabEditorCard({
  title,
  subtitle,
  icon: Icon = Layers,
  accent = 'primary',
  enabled,
  onToggleEnabled,
  slabs,
  onUpdateSlab,
  onAddSlab,
  onRemoveSlab,
  addLabel = 'Add Custom Slab',
  feeColLabel = 'Platform Fee',
  inactiveNotice,
  children
}) {
  const isEmerald = accent === 'emerald';
  const isPurple = accent === 'purple';
  const badgeCls = isEmerald ? 'bg-emerald-100 text-emerald-800' : isPurple ? 'bg-purple-100 text-purple-800' : 'bg-primary-100 text-primary-800';
  const btnCls = isEmerald ? 'bg-emerald-600 hover:bg-emerald-700' : isPurple ? 'bg-purple-600 hover:bg-purple-700' : 'bg-primary-600 hover:bg-primary-700';
  const headRowCls = isEmerald ? 'bg-emerald-50/70 text-emerald-900 border-emerald-100' : isPurple ? 'bg-purple-50/70 text-purple-900 border-purple-100' : 'bg-gray-50 text-gray-700';

  return (
    <div className={`bg-white rounded-xl border shadow-sm p-6 transition-opacity ${enabled ? (isEmerald ? 'border-emerald-200' : isPurple ? 'border-purple-200' : 'border-gray-100') : 'border-gray-200 bg-gray-50/40'}`}>
      <div className="flex items-center justify-between mb-4 border-b pb-3 flex-wrap gap-3">
        <div>
          <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
            <Icon className={`w-5 h-5 ${isEmerald ? 'text-emerald-600' : isPurple ? 'text-purple-600' : 'text-primary-600'}`} />
            {title}
          </h3>
          <p className="text-xs text-gray-500 mt-1">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onToggleEnabled}
            role="switch"
            aria-checked={enabled}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
              enabled ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' : 'bg-gray-100 text-gray-600 border-gray-300 hover:bg-gray-200'
            }`}
          >
            <span className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${enabled ? 'bg-emerald-500 justify-end' : 'bg-gray-400 justify-start'}`}>
              <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
            </span>
            {enabled ? 'Active' : 'Inactive'}
          </button>
          <span className={`px-3 py-1 text-xs font-bold rounded-full ${badgeCls}`}>
            {slabs.filter(s => s.isActive !== false).length}/{slabs.length} Slabs Active
          </span>
          <button
            type="button"
            onClick={onAddSlab}
            className={`inline-flex items-center gap-1 px-3 py-1.5 text-white text-xs font-bold rounded-xl shadow-xs ${btnCls}`}
          >
            <Plus className="w-3.5 h-3.5" /> {addLabel}
          </button>
        </div>
      </div>

      {!enabled && inactiveNotice && (
        <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
          {inactiveNotice}
        </div>
      )}

      <div className={`overflow-x-auto transition-opacity ${enabled ? 'opacity-100' : 'opacity-60'}`}>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className={`font-bold uppercase text-[11px] border-b ${headRowCls}`}>
              <th className="py-3 px-2">#</th>
              <th className="py-3 px-2">Label</th>
              <th className="py-3 px-2">Min Cost (₹)</th>
              <th className="py-3 px-2">Max Cost (₹)</th>
              <th className="py-3 px-2 text-center">Fee Type</th>
              <th className="py-3 px-2 text-center">{feeColLabel}</th>
              <th className="py-3 px-2 text-center">CGST %</th>
              <th className="py-3 px-2 text-center">SGST %</th>
              <th className="py-3 px-2 text-center">Status</th>
              <th className="py-3 px-2 text-center">Del</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {slabs.map((slab, i) => (
              <tr key={i} className={`hover:bg-gray-50/80 transition-colors ${slab.isActive === false ? 'opacity-50 bg-gray-50/60' : ''}`}>
                <td className="py-2.5 px-2 font-bold text-gray-500">{i + 1}</td>
                <td className="py-2.5 px-2">
                  <input
                    type="text"
                    value={slab.label || ''}
                    onChange={e => onUpdateSlab(i, 'label', e.target.value)}
                    className="w-36 px-2 py-1.5 text-xs font-semibold border border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                    placeholder="Slab label"
                  />
                </td>
                <td className="py-2.5 px-2">
                  <input
                    type="number"
                    min="0"
                    value={slab.minCost ?? 0}
                    onChange={e => onUpdateSlab(i, 'minCost', parseFloat(e.target.value) || 0)}
                    className="w-24 px-2 py-1.5 text-xs font-bold border border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                  />
                </td>
                <td className="py-2.5 px-2">
                  <input
                    type="number"
                    min="0"
                    placeholder="No Limit"
                    value={slab.maxCost ?? ''}
                    onChange={e => onUpdateSlab(i, 'maxCost', e.target.value === '' ? null : (parseFloat(e.target.value) || 0))}
                    className="w-24 px-2 py-1.5 text-xs font-bold border border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                  />
                </td>
                <td className="py-2.5 px-2 text-center">
                  <select
                    value={slab.feeType}
                    onChange={e => onUpdateSlab(i, 'feeType', e.target.value)}
                    className="px-2 py-1.5 text-xs font-semibold border border-gray-300 rounded-lg bg-white outline-none focus:ring-1 focus:ring-primary-500"
                  >
                    <option value="percentage">% Percent</option>
                    <option value="fixed">₹ Fixed</option>
                  </select>
                </td>
                <td className="py-2.5 px-2 text-center">
                  <div className="relative inline-block w-20">
                    <input
                      type="number"
                      min="0"
                      step={slab.feeType === 'fixed' ? '1' : '0.1'}
                      value={slab.feeValue}
                      onChange={e => onUpdateSlab(i, 'feeValue', parseFloat(e.target.value) || 0)}
                      className="w-full px-2 py-1.5 text-center font-bold text-xs border-2 border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                    />
                    <span className="absolute right-1.5 top-2 text-[10px] font-bold text-gray-400 pointer-events-none">
                      {slab.feeType === 'fixed' ? '₹' : '%'}
                    </span>
                  </div>
                </td>
                <td className="py-2.5 px-2 text-center">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={slab.cgst}
                    onChange={e => onUpdateSlab(i, 'cgst', parseFloat(e.target.value) || 0)}
                    className="w-14 px-2 py-1.5 text-center font-bold text-xs border-2 border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                  />
                </td>
                <td className="py-2.5 px-2 text-center">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={slab.sgst}
                    onChange={e => onUpdateSlab(i, 'sgst', parseFloat(e.target.value) || 0)}
                    className="w-14 px-2 py-1.5 text-center font-bold text-xs border-2 border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                  />
                </td>
                <td className="py-2.5 px-2 text-center">
                  <button
                    type="button"
                    onClick={() => onUpdateSlab(i, 'isActive', slab.isActive === false)}
                    className={`px-2 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                      slab.isActive !== false ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' : 'bg-gray-100 text-gray-500 border-gray-300 hover:bg-gray-200'
                    }`}
                  >
                    {slab.isActive !== false ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="py-2.5 px-2 text-center">
                  <button
                    type="button"
                    onClick={() => onRemoveSlab(i)}
                    className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                    title="Delete Slab"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {children}
    </div>
  );
}

export default function PlatformSettings() {
  const { token } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('venues'); // 'venues' | 'services'
  const [settings, setSettings] = useState({ ...DEFAULT_VENUE, ...DEFAULT_SVC });
  const [venue, setVenue] = useState(DEFAULT_VENUE);
  const [venueCostSlabsEnabled, setVenueCostSlabsEnabled] = useState(true);
  const [venueOwnerCostSlabsEnabled, setVenueOwnerCostSlabsEnabled] = useState(true);
  const [venueCostSlabs, setVenueCostSlabs] = useState(DEFAULT_VENUE_COST_SLABS);
  const [venueOwnerCostSlabs, setVenueOwnerCostSlabs] = useState(DEFAULT_VENUE_OWNER_COST_SLABS);
  const [multiplierRule, setMultiplierRule] = useState({
    enabled: false,
    thresholdAmount: 100000,
    stepAmount: 1000,
    feePerStep: 50,
    multiplier: 1,
    maxCap: ''
  });
  const [svc, setSvc] = useState(DEFAULT_SVC);
  const [serviceCostSlabsEnabled, setServiceCostSlabsEnabled] = useState(true);
  const [serviceVendorCostSlabsEnabled, setServiceVendorCostSlabsEnabled] = useState(true);
  const [serviceCostSlabs, setServiceCostSlabs] = useState(DEFAULT_VENUE_COST_SLABS);
  const [serviceVendorCostSlabs, setServiceVendorCostSlabs] = useState(DEFAULT_VENUE_OWNER_COST_SLABS);
  const [serviceMultiplierRule, setServiceMultiplierRule] = useState({
    enabled: false,
    thresholdAmount: 100000,
    stepAmount: 1000,
    feePerStep: 50,
    multiplier: 1,
    maxCap: ''
  });
  const [testServiceAmount, setTestServiceAmount] = useState(15000);
  const [gstSignatureFile, setGstSignatureFile] = useState(null);
  const [platformSignatureFile, setPlatformSignatureFile] = useState(null);
  const [gstSignaturePreview, setGstSignaturePreview] = useState(null);
  const [platformSignaturePreview, setPlatformSignaturePreview] = useState(null);
  const [saving, setSaving] = useState(false);

  // Live calculator amount
  const [testBookingAmount, setTestBookingAmount] = useState(15000);

  useEffect(() => {
    if (token) fetchSettings();
  }, [token]);

  const fetchSettings = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/platform-settings`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setSettings(data.settings);
        setVenue({
          venueCGST: data.settings.venueCGST ?? 9,
          venueSGST: data.settings.venueSGST ?? 9,
          venueHSN: data.settings.venueHSN ?? '9973',
          platformFeeType: data.settings.platformFeeType ?? 'percentage',
          platformFeeValue: data.settings.platformFeeValue ?? data.settings.platformFeePercentage ?? 5,
          platformFeePercentage: data.settings.platformFeeType === 'fixed' ? 0 : (data.settings.platformFeePercentage ?? data.settings.platformFeeValue ?? 5),
          platformCGST: data.settings.platformCGST ?? 9,
          platformSGST: data.settings.platformSGST ?? 9,
        });
        setVenueCostSlabsEnabled(data.settings.venueCostSlabsEnabled !== false);
        setVenueOwnerCostSlabsEnabled(data.settings.venueOwnerCostSlabsEnabled !== false);
        if (Array.isArray(data.settings.venueCostSlabs) && data.settings.venueCostSlabs.length > 0) {
          setVenueCostSlabs(data.settings.venueCostSlabs.map(s => ({ ...s, isActive: s.isActive !== false })));
        } else {
          setVenueCostSlabs(DEFAULT_VENUE_COST_SLABS.map(s => ({ ...s, isActive: true })));
        }
        if (Array.isArray(data.settings.venueOwnerCostSlabs) && data.settings.venueOwnerCostSlabs.length > 0) {
          setVenueOwnerCostSlabs(data.settings.venueOwnerCostSlabs.map(s => ({ ...s, isActive: s.isActive !== false })));
        } else {
          setVenueOwnerCostSlabs(DEFAULT_VENUE_OWNER_COST_SLABS.map(s => ({ ...s, isActive: true })));
        }
        if (data.settings.venueCustomMultiplierRule) {
          setMultiplierRule({
            enabled: Boolean(data.settings.venueCustomMultiplierRule.enabled),
            thresholdAmount: data.settings.venueCustomMultiplierRule.thresholdAmount ?? 100000,
            stepAmount: data.settings.venueCustomMultiplierRule.stepAmount ?? 1000,
            feePerStep: data.settings.venueCustomMultiplierRule.feePerStep ?? 50,
            multiplier: data.settings.venueCustomMultiplierRule.multiplier ?? 1,
            maxCap: data.settings.venueCustomMultiplierRule.maxCap ?? ''
          });
        }
        setSvc({
          serviceCGST: data.settings.serviceCGST ?? 9,
          serviceSGST: data.settings.serviceSGST ?? 9,
          serviceHSN: data.settings.serviceHSN ?? '',
          servicePlatformFee: data.settings.servicePlatformFee ?? 5,
          servicePlatformCGST: data.settings.servicePlatformCGST ?? data.settings.platformCGST ?? 9,
          servicePlatformSGST: data.settings.servicePlatformSGST ?? data.settings.platformSGST ?? 9,
          serviceCategoryRates: data.settings.serviceCategoryRates ?? [],
        });
        setServiceCostSlabsEnabled(data.settings.serviceCostSlabsEnabled !== false);
        setServiceVendorCostSlabsEnabled(data.settings.serviceVendorCostSlabsEnabled !== false);
        if (Array.isArray(data.settings.serviceCostSlabs) && data.settings.serviceCostSlabs.length > 0) {
          setServiceCostSlabs(data.settings.serviceCostSlabs.map(s => ({ ...s, isActive: s.isActive !== false })));
        } else {
          setServiceCostSlabs(DEFAULT_VENUE_COST_SLABS.map(s => ({ ...s, isActive: true })));
        }
        if (Array.isArray(data.settings.serviceVendorCostSlabs) && data.settings.serviceVendorCostSlabs.length > 0) {
          setServiceVendorCostSlabs(data.settings.serviceVendorCostSlabs.map(s => ({ ...s, isActive: s.isActive !== false })));
        } else {
          setServiceVendorCostSlabs(DEFAULT_VENUE_OWNER_COST_SLABS.map(s => ({ ...s, isActive: true })));
        }
        if (data.settings.serviceCustomMultiplierRule) {
          setServiceMultiplierRule({
            enabled: Boolean(data.settings.serviceCustomMultiplierRule.enabled),
            thresholdAmount: data.settings.serviceCustomMultiplierRule.thresholdAmount ?? 100000,
            stepAmount: data.settings.serviceCustomMultiplierRule.stepAmount ?? 1000,
            feePerStep: data.settings.serviceCustomMultiplierRule.feePerStep ?? 50,
            multiplier: data.settings.serviceCustomMultiplierRule.multiplier ?? 1,
            maxCap: data.settings.serviceCustomMultiplierRule.maxCap ?? ''
          });
        }
      }
    } catch {
      toast.error('Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  const updateSlabIn = (setter) => (index, field, value) => {
    setter(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const addSlabIn = (setter, defaultFee = 5) => () => {
    setter(prev => {
      const last = prev[prev.length - 1];
      const nextMin = last && last.maxCost ? Number(last.maxCost) + 1 : 1000;
      return [
        ...prev,
        {
          label: `Custom Slab (₹${nextMin.toLocaleString('en-IN')}+)`,
          minCost: nextMin,
          maxCost: nextMin + 100000,
          feeType: 'percentage',
          feeValue: defaultFee,
          cgst: 9,
          sgst: 9,
          isActive: true
        }
      ];
    });
  };

  const removeSlabIn = (list, setter) => (index) => {
    if (list.length <= 1) {
      toast.error('At least one slab is required');
      return;
    }
    setter(prev => prev.filter((_, i) => i !== index));
  };

  const updateSlab = updateSlabIn(setVenueCostSlabs);
  const addCustomSlab = addSlabIn(setVenueCostSlabs, 5);
  const removeSlab = removeSlabIn(venueCostSlabs, setVenueCostSlabs);

  const updateOwnerSlab = updateSlabIn(setVenueOwnerCostSlabs);
  const addCustomOwnerSlab = addSlabIn(setVenueOwnerCostSlabs, 0);
  const removeOwnerSlab = removeSlabIn(venueOwnerCostSlabs, setVenueOwnerCostSlabs);

  const updateServiceSlab = updateSlabIn(setServiceCostSlabs);
  const addCustomServiceSlab = addSlabIn(setServiceCostSlabs, 5);
  const removeServiceSlab = removeSlabIn(serviceCostSlabs, setServiceCostSlabs);

  const updateServiceVendorSlab = updateSlabIn(setServiceVendorCostSlabs);
  const addCustomServiceVendorSlab = addSlabIn(setServiceVendorCostSlabs, 0);
  const removeServiceVendorSlab = removeSlabIn(serviceVendorCostSlabs, setServiceVendorCostSlabs);

  const normalizeSlabsPayload = (slabs) => slabs.map(s => ({
    ...s,
    minCost: Number(s.minCost) || 0,
    maxCost: s.maxCost !== null && s.maxCost !== undefined && s.maxCost !== '' && Number(s.maxCost) > 0 ? Number(s.maxCost) : null,
    isActive: s.isActive !== false
  }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const formData = new FormData();
      // Venue fields
      Object.entries(venue).forEach(([k, v]) => formData.append(k, v));
      // Venue cost slabs (Customer + Venue Owner Deduction) & custom multiplier rule
      formData.append('venueCostSlabsEnabled', venueCostSlabsEnabled ? 'true' : 'false');
      formData.append('venueOwnerCostSlabsEnabled', venueOwnerCostSlabsEnabled ? 'true' : 'false');
      formData.append('venueCostSlabs', JSON.stringify(normalizeSlabsPayload(venueCostSlabs)));
      formData.append('venueOwnerCostSlabs', JSON.stringify(normalizeSlabsPayload(venueOwnerCostSlabs)));
      formData.append('venueCustomMultiplierRule', JSON.stringify({
        enabled: Boolean(multiplierRule.enabled),
        thresholdAmount: Number(multiplierRule.thresholdAmount) || 100000,
        stepAmount: Math.max(1, Number(multiplierRule.stepAmount) || 1000),
        feePerStep: Number(multiplierRule.feePerStep) || 0,
        multiplier: Number(multiplierRule.multiplier) || 1,
        maxCap: multiplierRule.maxCap !== '' && multiplierRule.maxCap !== null && Number(multiplierRule.maxCap) > 0 ? Number(multiplierRule.maxCap) : null
      }));

      // Service fields
      formData.append('serviceCGST', svc.serviceCGST);
      formData.append('serviceSGST', svc.serviceSGST);
      formData.append('serviceHSN', svc.serviceHSN);
      formData.append('servicePlatformFee', svc.servicePlatformFee);
      formData.append('servicePlatformCGST', svc.servicePlatformCGST);
      formData.append('servicePlatformSGST', svc.servicePlatformSGST);
      formData.append('serviceCategoryRates', JSON.stringify(svc.serviceCategoryRates));
      formData.append('serviceCostSlabsEnabled', serviceCostSlabsEnabled ? 'true' : 'false');
      formData.append('serviceVendorCostSlabsEnabled', serviceVendorCostSlabsEnabled ? 'true' : 'false');
      formData.append('serviceCostSlabs', JSON.stringify(normalizeSlabsPayload(serviceCostSlabs)));
      formData.append('serviceVendorCostSlabs', JSON.stringify(normalizeSlabsPayload(serviceVendorCostSlabs)));
      formData.append('serviceCustomMultiplierRule', JSON.stringify({
        enabled: Boolean(serviceMultiplierRule.enabled),
        thresholdAmount: Number(serviceMultiplierRule.thresholdAmount) || 100000,
        stepAmount: Math.max(1, Number(serviceMultiplierRule.stepAmount) || 1000),
        feePerStep: Number(serviceMultiplierRule.feePerStep) || 0,
        multiplier: Number(serviceMultiplierRule.multiplier) || 1,
        maxCap: serviceMultiplierRule.maxCap !== '' && serviceMultiplierRule.maxCap !== null && Number(serviceMultiplierRule.maxCap) > 0 ? Number(serviceMultiplierRule.maxCap) : null
      }));
      if (gstSignatureFile) formData.append('gstInvoiceSignature', gstSignatureFile);
      if (platformSignatureFile) formData.append('platformInvoiceSignature', platformSignatureFile);

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/platform-settings`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Platform fee settings saved successfully!');
        setGstSignatureFile(null);
        setPlatformSignatureFile(null);
        setGstSignaturePreview(null);
        setPlatformSignaturePreview(null);
        fetchSettings();
      } else {
        toast.error(data.message || 'Failed to save settings');
      }
    } catch {
      toast.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  // Category rate helpers
  const getCatRate = (catId) => svc.serviceCategoryRates.find(r => r.category === catId);
  const setCatRate = (catId, field, value) => {
    setSvc(p => {
      const rates = [...p.serviceCategoryRates];
      const idx = rates.findIndex(r => r.category === catId);
      if (idx >= 0) rates[idx] = { ...rates[idx], [field]: value };
      else rates.push({ category: catId, cgst: p.serviceCGST, sgst: p.serviceSGST, platformFee: p.servicePlatformFee, hsn: '', [field]: value });
      return { ...p, serviceCategoryRates: rates };
    });
  };
  const removeCatRate = (catId) => setSvc(p => ({ ...p, serviceCategoryRates: p.serviceCategoryRates.filter(r => r.category !== catId) }));
  const addCatRate = (catId) => {
    if (getCatRate(catId)) return;
    setSvc(p => ({ ...p, serviceCategoryRates: [...p.serviceCategoryRates, { category: catId, cgst: p.serviceCGST, sgst: p.serviceSGST, platformFee: p.servicePlatformFee, hsn: '' }] }));
  };

  // Preview calc using dynamic slabs
  const calcVenue = (amt = testBookingAmount) => {
    const cgst = amt * (venue.venueCGST || 0) / 100;
    const sgst = amt * (venue.venueSGST || 0) / 100;

    // Find matching slab (sorted by minCost, only when slabs system is active and slab is active)
    const sortedSlabs = [...venueCostSlabs]
      .filter(s => s && s.isActive !== false)
      .sort((a, b) => Number(a.minCost || 0) - Number(b.minCost || 0));
    const matchingSlab = (venueCostSlabsEnabled
      ? sortedSlabs.find(slab => {
          const min = Number(slab.minCost || 0);
          const max = slab.maxCost !== null && slab.maxCost !== undefined && slab.maxCost !== '' && Number(slab.maxCost) > 0 ? Number(slab.maxCost) : Infinity;
          return amt >= min && amt <= max;
        })
      : null) || {
      feeType: venue.platformFeeType,
      feeValue: venue.platformFeeValue,
      cgst: venue.platformCGST,
      sgst: venue.platformSGST,
      label: venueCostSlabsEnabled ? 'Default Global' : 'Cost Slabs Inactive (Global Fallback)'
    };

    const basePFee = matchingSlab.feeType === 'fixed'
      ? (matchingSlab.feeValue || 0)
      : amt * (matchingSlab.feeValue || 0) / 100;
    let extraPFee = 0;
    if (multiplierRule.enabled && amt > Number(multiplierRule.thresholdAmount || 0) && Number(multiplierRule.stepAmount || 0) > 0) {
      const excess = amt - Number(multiplierRule.thresholdAmount || 0);
      const steps = Math.ceil(excess / Number(multiplierRule.stepAmount || 1000));
      extraPFee = steps * Number(multiplierRule.feePerStep || 0) * Number(multiplierRule.multiplier || 1);
      if (multiplierRule.maxCap && Number(multiplierRule.maxCap) > 0) {
        extraPFee = Math.min(extraPFee, Number(multiplierRule.maxCap));
      }
    }
    const pFee = basePFee + extraPFee;
    const pCgst = pFee * (matchingSlab.cgst || 0) / 100;
    const pSgst = pFee * (matchingSlab.sgst || 0) / 100;

    // Venue Owner Wallet Deduction Slab match (only when owner slabs system & slab are active)
    const sortedOwnerSlabs = [...venueOwnerCostSlabs]
      .filter(s => s && s.isActive !== false)
      .sort((a, b) => Number(a.minCost || 0) - Number(b.minCost || 0));
    const matchingOwnerSlab = (venueOwnerCostSlabsEnabled
      ? sortedOwnerSlabs.find(slab => {
          const min = Number(slab.minCost || 0);
          const max = slab.maxCost !== null && slab.maxCost !== undefined && slab.maxCost !== '' && Number(slab.maxCost) > 0 ? Number(slab.maxCost) : Infinity;
          return amt >= min && amt <= max;
        })
      : null) || { label: venueOwnerCostSlabsEnabled ? 'None' : 'Inactive', feeType: 'percentage', feeValue: 0, cgst: 9, sgst: 9 };

    const ownerFee = matchingOwnerSlab.feeType === 'fixed'
      ? Number(matchingOwnerSlab.feeValue || 0)
      : amt * Number(matchingOwnerSlab.feeValue || 0) / 100;
    const ownerCgst = ownerFee > 0 ? ownerFee * Number(matchingOwnerSlab.cgst || 0) / 100 : 0;
    const ownerSgst = ownerFee > 0 ? ownerFee * Number(matchingOwnerSlab.sgst || 0) / 100 : 0;
    const ownerFeeTotal = ownerFee + ownerCgst + ownerSgst;
    const netOwnerWallet = Math.max(0, (amt + cgst + sgst) - ownerFeeTotal);

    return {
      amt,
      cgst,
      sgst,
      venueTotal: amt + cgst + sgst,
      slabLabel: matchingSlab.label,
      feeType: matchingSlab.feeType,
      feeValue: matchingSlab.feeValue,
      cgstRate: matchingSlab.cgst,
      sgstRate: matchingSlab.sgst,
      pFee,
      pCgst,
      pSgst,
      pTotal: pFee + pCgst + pSgst,
      total: amt + cgst + sgst + pFee + pCgst + pSgst,
      ownerSlabLabel: matchingOwnerSlab.label,
      ownerFeeType: matchingOwnerSlab.feeType,
      ownerFeeValue: matchingOwnerSlab.feeValue,
      ownerCgstRate: matchingOwnerSlab.cgst,
      ownerSgstRate: matchingOwnerSlab.sgst,
      ownerFee,
      ownerCgst,
      ownerSgst,
      ownerFeeTotal,
      netOwnerWallet
    };
  };

  const calcSvc = (amt = testServiceAmount, catId = '') => {
    const rate = getCatRate(catId);
    return computeSlabsPreview({
      amt,
      gstC: rate?.cgst ?? svc.serviceCGST,
      gstS: rate?.sgst ?? svc.serviceSGST,
      costSlabsEnabled: serviceCostSlabsEnabled,
      costSlabs: serviceCostSlabs,
      fallbackFeeType: 'percentage',
      fallbackFeeValue: rate?.platformFee ?? svc.servicePlatformFee,
      fallbackCgst: rate?.platformCGST ?? svc.servicePlatformCGST,
      fallbackSgst: rate?.platformSGST ?? svc.servicePlatformSGST,
      multiplierRule: serviceMultiplierRule,
      deductionSlabsEnabled: serviceVendorCostSlabsEnabled,
      deductionSlabs: serviceVendorCostSlabs
    });
  };

  const ve = calcVenue(testBookingAmount);
  const se = calcSvc(testServiceAmount);

  const inp = 'w-full px-3 py-2 text-center font-bold border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none';

  if (loading) {
    return (
      <AdminLayout title="Platform Fee" subtitle="Loading...">
        <div className="flex items-center justify-center py-12">
          <div className="w-12 h-12 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout title="Platform Fee" subtitle="Manage Venue Cost Slabs & Vendor Service Platform Fees">
      <PermissionGuard permission="platformSettings">

        {/* Tabs */}
        <div className="flex border-b border-gray-200 mb-6 bg-white rounded-t-xl overflow-hidden shadow-sm">
          <button
            onClick={() => setTab('venues')}
            className={`flex items-center gap-2 px-6 py-4 text-sm font-semibold transition-colors ${tab === 'venues' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-gray-600 hover:bg-gray-50'}`}
          >
            <Building2 className="w-4 h-4" /> Venues (Cost Slabs System)
          </button>
          <button
            onClick={() => setTab('services')}
            className={`flex items-center gap-2 px-6 py-4 text-sm font-semibold transition-colors ${tab === 'services' ? 'text-purple-600 border-b-2 border-purple-600 bg-purple-50' : 'text-gray-600 hover:bg-gray-50'}`}
          >
            <Briefcase className="w-4 h-4" /> Vendor Services
          </button>
        </div>

        {/* ── VENUES TAB (COST SLABS SYSTEM) ── */}
        {tab === 'venues' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-6">

              {/* 1. Category / Cost-wise Platform Fee System */}
              <div className={`bg-white rounded-xl border shadow-sm p-6 transition-opacity ${venueCostSlabsEnabled ? 'border-gray-100' : 'border-gray-200 bg-gray-50/40'}`}>
                <div className="flex items-center justify-between mb-4 border-b pb-3 flex-wrap gap-3">
                  <div>
                    <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                      <Layers className="w-5 h-5 text-primary-600" />
                      Platform Fee — Category-wise / Cost-slab System
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      Custom range (e.g. ₹1,000 – ₹10,00,000), Fee Type, CGST/SGST aur naye slabs add/edit karein.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setVenueCostSlabsEnabled(prev => !prev)}
                      role="switch"
                      aria-checked={venueCostSlabsEnabled}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                        venueCostSlabsEnabled
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-gray-100 text-gray-600 border-gray-300 hover:bg-gray-200'
                      }`}
                    >
                      <span className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${venueCostSlabsEnabled ? 'bg-emerald-500 justify-end' : 'bg-gray-400 justify-start'}`}>
                        <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
                      </span>
                      {venueCostSlabsEnabled ? 'Active' : 'Inactive'}
                    </button>
                    <span className="px-3 py-1 bg-primary-100 text-primary-800 text-xs font-bold rounded-full">
                      {venueCostSlabs.filter(s => s.isActive !== false).length}/{venueCostSlabs.length} Slabs Active
                    </span>
                    <button
                      type="button"
                      onClick={addCustomSlab}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-xs font-bold rounded-xl shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Custom Slab
                    </button>
                  </div>
                </div>

                {!venueCostSlabsEnabled && (
                  <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
                    Cost-slab System abhi <strong>Inactive</strong> hai — bookings par neeche diya gaya Global Platform Fee Fallback apply hoga.
                  </div>
                )}

                <div className={`overflow-x-auto transition-opacity ${venueCostSlabsEnabled ? 'opacity-100' : 'opacity-60'}`}>
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-gray-50 text-gray-700 font-bold uppercase text-[11px] border-b">
                        <th className="py-3 px-2">#</th>
                        <th className="py-3 px-2">Label</th>
                        <th className="py-3 px-2">Min Cost (₹)</th>
                        <th className="py-3 px-2">Max Cost (₹)</th>
                        <th className="py-3 px-2 text-center">Fee Type</th>
                        <th className="py-3 px-2 text-center">Platform Fee</th>
                        <th className="py-3 px-2 text-center">CGST %</th>
                        <th className="py-3 px-2 text-center">SGST %</th>
                        <th className="py-3 px-2 text-center">Status</th>
                        <th className="py-3 px-2 text-center">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {venueCostSlabs.map((slab, i) => (
                        <tr key={i} className={`hover:bg-gray-50/80 transition-colors ${slab.isActive === false ? 'opacity-50 bg-gray-50/60' : ''}`}>
                          <td className="py-2.5 px-2 font-bold text-gray-500">{i + 1}</td>
                          <td className="py-2.5 px-2">
                            <input
                              type="text"
                              value={slab.label || ''}
                              onChange={e => updateSlab(i, 'label', e.target.value)}
                              className="w-36 px-2 py-1.5 text-xs font-semibold border border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                              placeholder="Slab label"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="number"
                              min="0"
                              value={slab.minCost ?? 0}
                              onChange={e => updateSlab(i, 'minCost', parseFloat(e.target.value) || 0)}
                              className="w-24 px-2 py-1.5 text-xs font-bold border border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="number"
                              min="0"
                              placeholder="No Limit"
                              value={slab.maxCost ?? ''}
                              onChange={e => updateSlab(i, 'maxCost', e.target.value === '' ? null : (parseFloat(e.target.value) || 0))}
                              className="w-24 px-2 py-1.5 text-xs font-bold border border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <select
                              value={slab.feeType}
                              onChange={e => updateSlab(i, 'feeType', e.target.value)}
                              className="px-2 py-1.5 text-xs font-semibold border border-gray-300 rounded-lg bg-white outline-none focus:ring-1 focus:ring-primary-500"
                            >
                              <option value="percentage">% Percent</option>
                              <option value="fixed">₹ Fixed</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <div className="relative inline-block w-20">
                              <input
                                type="number"
                                min="0"
                                step={slab.feeType === 'fixed' ? '1' : '0.1'}
                                value={slab.feeValue}
                                onChange={e => updateSlab(i, 'feeValue', parseFloat(e.target.value) || 0)}
                                className="w-full px-2 py-1.5 text-center font-bold text-xs border-2 border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                              />
                              <span className="absolute right-1.5 top-2 text-[10px] font-bold text-gray-400 pointer-events-none">
                                {slab.feeType === 'fixed' ? '₹' : '%'}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              value={slab.cgst}
                              onChange={e => updateSlab(i, 'cgst', parseFloat(e.target.value) || 0)}
                              className="w-14 px-2 py-1.5 text-center font-bold text-xs border-2 border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              value={slab.sgst}
                              onChange={e => updateSlab(i, 'sgst', parseFloat(e.target.value) || 0)}
                              className="w-14 px-2 py-1.5 text-center font-bold text-xs border-2 border-gray-200 rounded-lg focus:border-primary-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => updateSlab(i, 'isActive', slab.isActive === false)}
                              className={`px-2 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                                slab.isActive !== false
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-gray-100 text-gray-500 border-gray-300 hover:bg-gray-200'
                              }`}
                              title={slab.isActive !== false ? 'Click to deactivate slab' : 'Click to activate slab'}
                            >
                              {slab.isActive !== false ? 'Active' : 'Inactive'}
                            </button>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeSlab(i)}
                              className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                              title="Delete Slab"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Custom Multiplier Rule above threshold */}
                <div className="mt-5 p-4 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-amber-900">
                        Custom Multiplier Rule (Threshold ke upar har step par extra fee)
                      </h4>
                      <p className="text-[11px] text-amber-700">
                        Jaise ₹1,00,000 ya ₹10,00,000 ke baad har ₹{Number(multiplierRule.stepAmount || 1000).toLocaleString('en-IN')} par extra ₹{(Number(multiplierRule.feePerStep || 0) * Number(multiplierRule.multiplier || 1)).toLocaleString('en-IN')} add ho.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={multiplierRule.enabled}
                        onChange={e => setMultiplierRule(p => ({ ...p, enabled: e.target.checked }))}
                        className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                      />
                      <span>Enable Multiplier Rule</span>
                    </label>
                  </div>

                  {multiplierRule.enabled && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-amber-200/80 text-xs">
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Threshold (₹)</label>
                        <input
                          type="number"
                          min="0"
                          value={multiplierRule.thresholdAmount}
                          onChange={e => setMultiplierRule(p => ({ ...p, thresholdAmount: Number(e.target.value) || 0 }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Every Step (₹)</label>
                        <input
                          type="number"
                          min="1"
                          value={multiplierRule.stepAmount}
                          onChange={e => setMultiplierRule(p => ({ ...p, stepAmount: Math.max(1, Number(e.target.value) || 1) }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Fee / Step (₹)</label>
                        <input
                          type="number"
                          min="0"
                          value={multiplierRule.feePerStep}
                          onChange={e => setMultiplierRule(p => ({ ...p, feePerStep: Number(e.target.value) || 0 }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Multiplier (x)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={multiplierRule.multiplier}
                          onChange={e => setMultiplierRule(p => ({ ...p, multiplier: Number(e.target.value) || 0 }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Max Extra Cap (₹)</label>
                        <input
                          type="number"
                          min="0"
                          placeholder="No Cap"
                          value={multiplierRule.maxCap}
                          onChange={e => setMultiplierRule(p => ({ ...p, maxCap: e.target.value }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-start gap-2">
                  <span className="font-bold">ℹ️ Note:</span>
                  <span>
                    The booking subtotal automatically falls into its matching cost slab. If a venue has configured a custom platform fee override in venue settings, that override takes precedence.
                  </span>
                </div>
              </div>

              {/* 1b. Venue Owner Platform Fee — Wallet Deduction Slabs */}
              <div className={`bg-white rounded-xl border shadow-sm p-6 transition-opacity ${venueOwnerCostSlabsEnabled ? 'border-emerald-200' : 'border-gray-200 bg-gray-50/40'}`}>
                <div className="flex items-center justify-between mb-4 border-b border-emerald-100 pb-3 flex-wrap gap-2">
                  <div>
                    <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                      <IndianRupee className="w-5 h-5 text-emerald-600" />
                      Venue Owner Platform Fee — Wallet Deduction Slabs
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      Booking ke subtotal par ye fee lagti hai aur jab amount venue owner ke wallet me jata hai tab deduct hoke credit hota hai. Owner dashboard par bhi yahi slabs show hongi.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setVenueOwnerCostSlabsEnabled(prev => !prev)}
                      role="switch"
                      aria-checked={venueOwnerCostSlabsEnabled}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                        venueOwnerCostSlabsEnabled
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-gray-100 text-gray-600 border-gray-300 hover:bg-gray-200'
                      }`}
                    >
                      <span className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${venueOwnerCostSlabsEnabled ? 'bg-emerald-500 justify-end' : 'bg-gray-400 justify-start'}`}>
                        <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
                      </span>
                      {venueOwnerCostSlabsEnabled ? 'Active' : 'Inactive'}
                    </button>
                    <span className="px-3 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full">
                      {venueOwnerCostSlabs.filter(s => s.isActive !== false).length}/{venueOwnerCostSlabs.length} Venue Slabs
                    </span>
                    <button
                      type="button"
                      onClick={addCustomOwnerSlab}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Venue Slab
                    </button>
                  </div>
                </div>

                <div className={`overflow-x-auto transition-opacity ${venueOwnerCostSlabsEnabled ? 'opacity-100' : 'opacity-60'}`}>
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-emerald-50/70 text-emerald-900 font-bold uppercase text-[11px] border-b border-emerald-100">
                        <th className="py-3 px-2">#</th>
                        <th className="py-3 px-2">Label</th>
                        <th className="py-3 px-2">Min Cost (₹)</th>
                        <th className="py-3 px-2">Max Cost (₹)</th>
                        <th className="py-3 px-2 text-center">Fee Type</th>
                        <th className="py-3 px-2 text-center">Venue Fee</th>
                        <th className="py-3 px-2 text-center">CGST %</th>
                        <th className="py-3 px-2 text-center">SGST %</th>
                        <th className="py-3 px-2 text-center">Status</th>
                        <th className="py-3 px-2 text-center">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {venueOwnerCostSlabs.map((slab, i) => (
                        <tr key={i} className={`hover:bg-emerald-50/30 transition-colors ${slab.isActive === false ? 'opacity-50 bg-gray-50/60' : ''}`}>
                          <td className="py-2.5 px-2 font-bold text-gray-500">{i + 1}</td>
                          <td className="py-2.5 px-2">
                            <input
                              type="text"
                              value={slab.label || ''}
                              onChange={e => updateOwnerSlab(i, 'label', e.target.value)}
                              className="w-36 px-2 py-1.5 text-xs font-semibold border border-gray-200 rounded-lg focus:border-emerald-500 outline-none"
                              placeholder="Slab label"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="number"
                              min="0"
                              value={slab.minCost ?? 0}
                              onChange={e => updateOwnerSlab(i, 'minCost', parseFloat(e.target.value) || 0)}
                              className="w-24 px-2 py-1.5 text-xs font-bold border border-gray-200 rounded-lg focus:border-emerald-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="number"
                              min="0"
                              placeholder="No Limit"
                              value={slab.maxCost ?? ''}
                              onChange={e => updateOwnerSlab(i, 'maxCost', e.target.value === '' ? null : (parseFloat(e.target.value) || 0))}
                              className="w-24 px-2 py-1.5 text-xs font-bold border border-gray-200 rounded-lg focus:border-emerald-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <select
                              value={slab.feeType}
                              onChange={e => updateOwnerSlab(i, 'feeType', e.target.value)}
                              className="px-2 py-1.5 text-xs font-semibold border border-gray-300 rounded-lg bg-white outline-none focus:ring-1 focus:ring-emerald-500"
                            >
                              <option value="percentage">% Percent</option>
                              <option value="fixed">₹ Fixed</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <div className="relative inline-block w-20">
                              <input
                                type="number"
                                min="0"
                                step={slab.feeType === 'fixed' ? '1' : '0.1'}
                                value={slab.feeValue}
                                onChange={e => updateOwnerSlab(i, 'feeValue', parseFloat(e.target.value) || 0)}
                                className="w-full px-2 py-1.5 text-center font-bold text-xs border-2 border-gray-200 rounded-lg focus:border-emerald-500 outline-none"
                              />
                              <span className="absolute right-1.5 top-2 text-[10px] font-bold text-gray-400 pointer-events-none">
                                {slab.feeType === 'fixed' ? '₹' : '%'}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              value={slab.cgst}
                              onChange={e => updateOwnerSlab(i, 'cgst', parseFloat(e.target.value) || 0)}
                              className="w-14 px-2 py-1.5 text-center font-bold text-xs border-2 border-gray-200 rounded-lg focus:border-emerald-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              value={slab.sgst}
                              onChange={e => updateOwnerSlab(i, 'sgst', parseFloat(e.target.value) || 0)}
                              className="w-14 px-2 py-1.5 text-center font-bold text-xs border-2 border-gray-200 rounded-lg focus:border-emerald-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => updateOwnerSlab(i, 'isActive', slab.isActive === false)}
                              className={`px-2 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                                slab.isActive !== false
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-gray-100 text-gray-500 border-gray-300 hover:bg-gray-200'
                              }`}
                              title={slab.isActive !== false ? 'Click to deactivate slab' : 'Click to activate slab'}
                            >
                              {slab.isActive !== false ? 'Active' : 'Inactive'}
                            </button>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeOwnerSlab(i)}
                              className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                              title="Delete Venue Slab"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-start gap-2">
                  <span className="font-bold">💡 Note:</span>
                  <span>
                    Customer invoice par ye charge nahi judega. Booking confirm/complete hone par ye fee subtotal ke hisaab se matching slab se venue owner ke payout (`ownerEarnings` / wallet) me se deduct hoti hai. `0` rakhne par koi deduction nahi hoga.
                  </span>
                </div>
              </div>

              {/* 2. Global Fallback & Venue GST Settings */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
                <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
                  <span className="text-lg">⚙️</span> Default Venue GST & Global Platform Fee Fallback
                </h3>
                <p className="text-xs text-gray-500 mb-4">
                  These rates are applied if a venue is registered for GST, and for bookings where no slab matches.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Venue GST (Applies ONLY if Venue has GSTIN) */}
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">Venue GST Rates (Venue Invoice)</h4>
                    <p className="text-[11px] text-gray-500 mb-3">Only applied if venue owner has GST number in profile.</p>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">CGST %</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={venue.venueCGST}
                          onChange={e => setVenue(p => ({ ...p, venueCGST: parseFloat(e.target.value) || 0 }))}
                          className={inp}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">SGST %</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={venue.venueSGST}
                          onChange={e => setVenue(p => ({ ...p, venueSGST: parseFloat(e.target.value) || 0 }))}
                          className={inp}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">HSN Code</label>
                        <input
                          type="text"
                          value={venue.venueHSN}
                          onChange={e => setVenue(p => ({ ...p, venueHSN: e.target.value }))}
                          placeholder="9973"
                          className="w-full px-2 py-2 border-2 border-gray-300 rounded-lg text-xs font-bold focus:ring-2 focus:ring-primary-500 outline-none text-center"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Global Fallback Platform Fee */}
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">Global Platform Fee (Fallback)</h4>
                    <p className="text-[11px] text-gray-500 mb-3">Used when booking cost is outside configured slabs.</p>
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">Fee Type</label>
                        <select
                          value={venue.platformFeeType}
                          onChange={e => setVenue(p => ({ ...p, platformFeeType: e.target.value }))}
                          className="w-full px-2 py-2 text-xs font-bold border-2 border-gray-300 rounded-lg outline-none bg-white"
                        >
                          <option value="percentage">% Percentage</option>
                          <option value="fixed">₹ Fixed</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">Fee Value</label>
                        <input
                          type="number"
                          min="0"
                          step={venue.platformFeeType === 'fixed' ? '1' : '0.1'}
                          value={venue.platformFeeValue}
                          onChange={e => setVenue(p => ({ ...p, platformFeeValue: parseFloat(e.target.value) || 0 }))}
                          className={inp}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-gray-500 mb-0.5">CGST on Fee %</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={venue.platformCGST}
                          onChange={e => setVenue(p => ({ ...p, platformCGST: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-2 py-1 text-center font-bold text-xs border border-gray-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-gray-500 mb-0.5">SGST on Fee %</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={venue.platformSGST}
                          onChange={e => setVenue(p => ({ ...p, platformSGST: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-2 py-1 text-center font-bold text-xs border border-gray-300 rounded"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Invoice Signatures */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
                <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <span className="text-lg">✍️</span> Invoice Signatures
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { label: 'GST/Venue Invoice Signature', file: gstSignatureFile, preview: gstSignaturePreview, existing: settings.gstInvoiceSignature, setFile: setGstSignatureFile, setPreview: setGstSignaturePreview },
                    { label: 'Platform Invoice Signature', file: platformSignatureFile, preview: platformSignaturePreview, existing: settings.platformInvoiceSignature, setFile: setPlatformSignatureFile, setPreview: setPlatformSignaturePreview },
                  ].map(({ label, file, preview, existing, setFile, setPreview }) => (
                    <div key={label} className="p-3 border border-gray-200 rounded-xl">
                      <label className="block text-xs font-semibold text-gray-700 mb-2">{label}</label>
                      <div className="flex items-center gap-3">
                        <label className="flex-1 cursor-pointer border-2 border-dashed border-gray-300 rounded-xl p-3 hover:border-primary-400 transition-colors text-center text-xs text-gray-500">
                          <Upload className="w-4 h-4 mx-auto mb-1 text-gray-400" />
                          <span className="truncate block">{file ? file.name : 'Choose image'}</span>
                          <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files[0]; if (f) { setFile(f); setPreview(URL.createObjectURL(f)); } }} />
                        </label>
                        {(preview || existing) && (
                          <div className="relative flex-shrink-0">
                            <img src={preview || existing} alt="" className="w-20 h-14 object-contain border border-gray-200 rounded bg-white" />
                            {preview && (
                              <button onClick={() => { setFile(null); setPreview(null); }} className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-red-500 text-white rounded-full flex items-center justify-center">
                                <X className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Save Button */}
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full flex items-center justify-center gap-2 py-3.5 bg-primary-500 hover:bg-primary-600 text-white rounded-xl font-bold shadow-md hover:shadow-lg transition-all disabled:opacity-50"
              >
                <Save className="w-5 h-5" />
                {saving ? 'Saving Settings...' : 'Save All Platform Fee Settings'}
              </button>
            </div>

            {/* Right Column: Live Slab Calculator & Preview */}
            <div className="lg:col-span-4 space-y-5">
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 sticky top-20">
                <div className="flex items-center justify-between mb-3 border-b pb-2">
                  <h3 className="font-bold text-gray-900 flex items-center gap-2">
                    <Calculator className="w-5 h-5 text-green-500" /> Live Slab Calculator
                  </h3>
                  <span className="text-[10px] bg-green-100 text-green-800 font-bold px-2 py-0.5 rounded">
                    Interactive
                  </span>
                </div>

                <div className="mb-4">
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Enter Venue Booking Amount (₹)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-gray-400 font-bold text-sm">₹</span>
                    <input
                      type="number"
                      min="1"
                      step="500"
                      value={testBookingAmount}
                      onChange={e => setTestBookingAmount(parseFloat(e.target.value) || 0)}
                      className="w-full pl-7 pr-3 py-2 border-2 border-primary-300 rounded-lg font-bold text-gray-900 focus:ring-2 focus:ring-primary-500 outline-none text-base"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[5000, 15000, 25000, 40000, 75000, 150000].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setTestBookingAmount(amt)}
                        className={`text-[11px] px-2 py-0.5 rounded border transition-colors ${testBookingAmount === amt ? 'bg-primary-500 text-white border-primary-500 font-bold' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}
                      >
                        ₹{amt.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Matching Slab Badge */}
                <div className="p-2.5 mb-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center justify-between">
                  <span className="font-semibold">Matching Slab:</span>
                  <span className="font-bold px-2 py-0.5 bg-amber-200 rounded text-amber-950">
                    {ve.slabLabel}
                  </span>
                </div>

                <div className="space-y-3">
                  {/* Venue Invoice Card */}
                  <div className="bg-blue-50/70 rounded-xl p-3.5 border border-blue-200">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-bold text-blue-900">📄 Venue Invoice</p>
                      <span className="text-[10px] text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">If Venue Has GST</span>
                    </div>
                    <div className="space-y-1 text-xs text-gray-700">
                      <div className="flex justify-between">
                        <span>Venue Rental</span>
                        <span>₹{ve.amt.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>CGST ({venue.venueCGST}%)</span>
                        <span>₹{ve.cgst.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>SGST ({venue.venueSGST}%)</span>
                        <span>₹{ve.sgst.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between font-bold text-blue-950 border-t border-blue-200 pt-1.5 mt-1">
                        <span>Venue Total</span>
                        <span>₹{ve.venueTotal.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  {/* Platform Invoice Card */}
                  <div className="bg-purple-50/70 rounded-xl p-3.5 border border-purple-200">
                    <p className="text-xs font-bold text-purple-900 mb-2">📄 Platform Invoice</p>
                    <div className="space-y-1 text-xs text-gray-700">
                      <div className="flex justify-between">
                        <span>
                          Platform Fee ({ve.feeType === 'fixed' ? `Fixed ₹${ve.feeValue}` : `${ve.feeValue}%`})
                        </span>
                        <span>₹{ve.pFee.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>CGST on Fee ({ve.cgstRate}%)</span>
                        <span>₹{ve.pCgst.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>SGST on Fee ({ve.sgstRate}%)</span>
                        <span>₹{ve.pSgst.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between font-bold text-purple-950 border-t border-purple-200 pt-1.5 mt-1">
                        <span>Platform Total</span>
                        <span>₹{ve.pTotal.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  {/* Customer Grand Total */}
                  <div className="bg-gradient-to-r from-emerald-500 to-green-600 rounded-xl p-4 text-white shadow-sm">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-emerald-100 font-bold">Customer Total</p>
                        <p className="text-xs text-emerald-100/80">Venue + Customer Platform Fee</p>
                      </div>
                      <span className="text-2xl font-black">₹{ve.total.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Venue Owner Wallet Payout Preview */}
                  <div className="bg-amber-50/70 rounded-xl p-3.5 border border-amber-200">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-bold text-amber-900">💼 Venue Wallet Payout</p>
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-200 text-amber-950 rounded">
                        {ve.ownerSlabLabel}
                      </span>
                    </div>
                    <div className="space-y-1 text-xs text-gray-700">
                      <div className="flex justify-between">
                        <span>Gross Venue Share</span>
                        <span>₹{ve.venueTotal.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between text-rose-600">
                        <span>− Venue Fee ({ve.ownerFeeType === 'fixed' ? `Fixed ₹${ve.ownerFeeValue}` : `${ve.ownerFeeValue}%`})</span>
                        <span>−₹{ve.ownerFee.toLocaleString()}</span>
                      </div>
                      {ve.ownerFee > 0 && (
                        <div className="flex justify-between text-rose-500">
                          <span>− GST on Venue Fee ({Number(ve.ownerCgstRate || 0) + Number(ve.ownerSgstRate || 0)}%)</span>
                          <span>−₹{(ve.ownerCgst + ve.ownerSgst).toLocaleString()}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-bold text-amber-950 border-t border-amber-200 pt-1.5 mt-1">
                        <span>Net to Owner Wallet</span>
                        <span>₹{Math.round(ve.netOwnerWallet).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  {/* Sample Invoice Download */}
                  <div className="border-t border-gray-100 pt-3">
                    <p className="text-xs font-semibold text-gray-500 mb-2">Download Sample Invoice</p>
                    <InvoiceDownload
                      booking={{
                        bookingNumber: 'SAMPLE-001',
                        status: 'confirmed',
                        paymentStatus: 'paid',
                        bookingDate: new Date().toISOString(),
                        startTime: '09:00 AM',
                        endTime: '05:00 PM',
                        bookingType: 'fullday',
                        amount: ve.total,
                        createdAt: new Date().toISOString(),
                        venue: {
                          businessName: 'Sample Venue',
                          location: { city: 'Bhopal', area: 'MP Nagar' },
                          ownerInfo: { hasGST: true, gstNumber: '23AAAAA0000A1Z5' },
                          documents: {}
                        },
                        customer: { name: 'Sample Customer', email: 'customer@example.com' },
                        customerDetails: { phone: '9999999999', eventType: 'Corporate Meeting', guestCount: 50 },
                        paymentDetails: { razorpay_payment_id: 'pay_sample123', razorpay_order_id: 'order_sample123', paidAt: new Date().toISOString() },
                        priceBreakdown: {
                          basePrice: ve.amt,
                          subtotal: ve.amt,
                          venueCGST: ve.cgst,
                          venueSGST: ve.sgst,
                          venueCGSTRate: venue.venueCGST,
                          venueSGSTRate: venue.venueSGST,
                          gst: ve.cgst + ve.sgst,
                          platformFee: ve.pFee,
                          platformFeeType: ve.feeType,
                          platformFeeValue: ve.feeValue,
                          platformFeeRate: ve.feeValue,
                          platformFeePercentage: ve.feeType === 'percentage' ? ve.feeValue : 0,
                          platformFeeCGST: ve.pCgst,
                          platformFeeSGST: ve.pSgst,
                          platformFeeGST: ve.pCgst + ve.pSgst,
                          platformFeeTotal: ve.pTotal,
                          discount: 0,
                          total: ve.total
                        },
                        selectedAmenities: { basic: [], beverages: [], refreshmentFood: [], lunchThalis: [], additional: [] }
                      }}
                      userRole="admin"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── SERVICES TAB (COST SLABS SYSTEM) ── */}
        {tab === 'services' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-6">

              {/* 1. Service Cost-Slab Platform Fee System */}
              <CostSlabEditorCard
                title="Service Platform Fee — Cost-slab System"
                subtitle="Custom range (e.g. ₹1,000 – ₹10,00,000), Fee Type, CGST/SGST aur naye service slabs add/edit karein."
                icon={Layers}
                accent="purple"
                enabled={serviceCostSlabsEnabled}
                onToggleEnabled={() => setServiceCostSlabsEnabled(prev => !prev)}
                slabs={serviceCostSlabs}
                onUpdateSlab={updateServiceSlab}
                onAddSlab={addCustomServiceSlab}
                onRemoveSlab={removeServiceSlab}
                addLabel="Add Custom Slab"
                feeColLabel="Platform Fee"
                inactiveNotice={<>Service Cost-slab System abhi <strong>Inactive</strong> hai — service bookings par Default / Category Global Platform Fee apply hoga.</>}
              >
                {/* Custom Multiplier Rule for Services */}
                <div className="mt-5 p-4 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-amber-900">
                        Custom Multiplier Rule (Threshold ke upar har step par extra fee)
                      </h4>
                      <p className="text-[11px] text-amber-700">
                        Jaise ₹{Number(serviceMultiplierRule.thresholdAmount || 100000).toLocaleString('en-IN')} ke baad har ₹{Number(serviceMultiplierRule.stepAmount || 1000).toLocaleString('en-IN')} par extra ₹{(Number(serviceMultiplierRule.feePerStep || 0) * Number(serviceMultiplierRule.multiplier || 1)).toLocaleString('en-IN')} add ho.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={serviceMultiplierRule.enabled}
                        onChange={e => setServiceMultiplierRule(p => ({ ...p, enabled: e.target.checked }))}
                        className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                      />
                      <span>Enable Multiplier Rule</span>
                    </label>
                  </div>

                  {serviceMultiplierRule.enabled && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-amber-200/80 text-xs">
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Threshold (₹)</label>
                        <input
                          type="number"
                          min="0"
                          value={serviceMultiplierRule.thresholdAmount}
                          onChange={e => setServiceMultiplierRule(p => ({ ...p, thresholdAmount: Number(e.target.value) || 0 }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Every Step (₹)</label>
                        <input
                          type="number"
                          min="1"
                          value={serviceMultiplierRule.stepAmount}
                          onChange={e => setServiceMultiplierRule(p => ({ ...p, stepAmount: Math.max(1, Number(e.target.value) || 1) }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Fee / Step (₹)</label>
                        <input
                          type="number"
                          min="0"
                          value={serviceMultiplierRule.feePerStep}
                          onChange={e => setServiceMultiplierRule(p => ({ ...p, feePerStep: Number(e.target.value) || 0 }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Multiplier (x)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={serviceMultiplierRule.multiplier}
                          onChange={e => setServiceMultiplierRule(p => ({ ...p, multiplier: Number(e.target.value) || 0 }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-amber-800 mb-1">Max Extra Cap (₹)</label>
                        <input
                          type="number"
                          min="0"
                          placeholder="No Cap"
                          value={serviceMultiplierRule.maxCap}
                          onChange={e => setServiceMultiplierRule(p => ({ ...p, maxCap: e.target.value }))}
                          className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg font-bold bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 p-3 bg-purple-50 border border-purple-200 rounded-xl text-xs text-purple-900 flex items-start gap-2">
                  <span className="font-bold">ℹ️ Note:</span>
                  <span>
                    The service booking subtotal automatically matches its active cost slab above. When Service Cost Slabs are inactive, Category-wise / Default Service fallback rates apply.
                  </span>
                </div>
              </CostSlabEditorCard>

              {/* 1b. Vendor Service Platform Fee — Wallet Deduction Slabs */}
              <CostSlabEditorCard
                title="Vendor Service Platform Fee — Wallet Deduction Slabs"
                subtitle="Booking subtotal ke hisaab se ye fee calculate hoti hai aur vendor wallet payout me se deduct hoti hai. Vendor Payments par bhi yahi slabs show hongi."
                icon={IndianRupee}
                accent="emerald"
                enabled={serviceVendorCostSlabsEnabled}
                onToggleEnabled={() => setServiceVendorCostSlabsEnabled(prev => !prev)}
                slabs={serviceVendorCostSlabs}
                onUpdateSlab={updateServiceVendorSlab}
                onAddSlab={addCustomServiceVendorSlab}
                onRemoveSlab={removeServiceVendorSlab}
                addLabel="Add Vendor Slab"
                feeColLabel="Vendor Fee"
              >
                <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-start gap-2">
                  <span className="font-bold">💡 Note:</span>
                  <span>
                    Customer invoice par ye charge nahi judega. Booking confirm/complete hone par ye fee subtotal ke hisaab se vendor wallet payout me se deduct hoti hai. `0` rakhne par koi extra vendor deduction nahi hoga.
                  </span>
                </div>
              </CostSlabEditorCard>

              {/* 2. Default Service GST, Fallback Platform Fee & Category Overrides */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 space-y-5">
                <div>
                  <h3 className="font-bold text-gray-900 mb-1 flex items-center gap-2"><span className="text-lg">⚙️</span> Default Service GST &amp; Fallback Platform Fee</h3>
                  <p className="text-xs text-gray-500">Applies when vendor is GST registered, and for service bookings when cost slabs are disabled or outside range.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <p className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">Service GST (if Vendor has GST)</p>
                    <div className="grid grid-cols-3 gap-2">
                      <div><label className="block text-[11px] font-semibold text-gray-600 mb-1">CGST %</label><input type="number" min="0" max="100" step="0.1" value={svc.serviceCGST} onChange={e => setSvc(p => ({ ...p, serviceCGST: parseFloat(e.target.value) || 0 }))} className={inp} /></div>
                      <div><label className="block text-[11px] font-semibold text-gray-600 mb-1">SGST %</label><input type="number" min="0" max="100" step="0.1" value={svc.serviceSGST} onChange={e => setSvc(p => ({ ...p, serviceSGST: parseFloat(e.target.value) || 0 }))} className={inp} /></div>
                      <div><label className="block text-[11px] font-semibold text-gray-600 mb-1">HSN Code</label><input type="text" value={svc.serviceHSN} onChange={e => setSvc(p => ({ ...p, serviceHSN: e.target.value }))} placeholder="998596" className="w-full px-2 py-2 border-2 border-gray-300 rounded-lg text-xs font-bold text-center focus:ring-2 focus:ring-primary-500 outline-none" /></div>
                    </div>
                  </div>

                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <p className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">Fallback Platform Fee</p>
                    <div className="grid grid-cols-3 gap-2">
                      <div><label className="block text-[11px] font-semibold text-gray-600 mb-1">Fee %</label><input type="number" min="0" max="100" step="0.1" value={svc.servicePlatformFee} onChange={e => setSvc(p => ({ ...p, servicePlatformFee: parseFloat(e.target.value) || 0 }))} className={inp} /></div>
                      <div><label className="block text-[11px] font-semibold text-gray-600 mb-1">CGST on Fee %</label><input type="number" min="0" max="100" step="0.1" value={svc.servicePlatformCGST} onChange={e => setSvc(p => ({ ...p, servicePlatformCGST: parseFloat(e.target.value) || 0 }))} className={inp} /></div>
                      <div><label className="block text-[11px] font-semibold text-gray-600 mb-1">SGST on Fee %</label><input type="number" min="0" max="100" step="0.1" value={svc.servicePlatformSGST} onChange={e => setSvc(p => ({ ...p, servicePlatformSGST: parseFloat(e.target.value) || 0 }))} className={inp} /></div>
                    </div>
                  </div>
                </div>

                <div className="border-t pt-4">
                  <h4 className="font-bold text-gray-900 text-sm mb-1">Category-wise Service GST &amp; Fallback Rates</h4>
                  <p className="text-xs text-gray-400 mb-3">Optional per-category Service GST overrides (CGST/SGST) or fallback platform fee</p>

                  <div className="flex flex-wrap gap-2 mb-4">
                    {serviceCategories.filter(c => !getCatRate(c.id)).map(cat => {
                      const Icon = cat.icon;
                      return (
                        <button key={cat.id} onClick={() => addCatRate(cat.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 border-2 border-dashed border-gray-300 rounded-xl text-xs font-semibold text-gray-500 hover:border-purple-400 hover:text-purple-600 transition-colors">
                          <Plus className="w-3 h-3" /><Icon className="w-3 h-3" style={{ color: cat.iconColor }} />{cat.label}
                        </button>
                      );
                    })}
                  </div>

                  {svc.serviceCategoryRates.length === 0 ? (
                    <p className="text-xs text-gray-400 text-center py-2">No category overrides — default GST &amp; active Cost Slabs apply to all</p>
                  ) : (
                    <div className="space-y-3">
                      {svc.serviceCategoryRates.map(rate => {
                        const cat = serviceCategories.find(c => c.id === rate.category);
                        const Icon = cat?.icon;
                        return (
                          <div key={rate.category} className="border border-gray-200 rounded-xl p-3" style={{ borderLeftColor: cat?.iconColor, borderLeftWidth: 3 }}>
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
                                {Icon && <Icon className="w-3.5 h-3.5" style={{ color: cat?.iconColor }} />}{cat?.label || rate.category}
                              </span>
                              <button onClick={() => removeCatRate(rate.category)} className="text-red-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                            </div>
                            <div className="grid grid-cols-5 gap-2">
                              <div><label className="block text-[10px] text-gray-400 mb-0.5">Svc CGST %</label><input type="number" min="0" max="100" step="0.1" value={rate.cgst} onChange={e => setCatRate(rate.category, 'cgst', parseFloat(e.target.value) || 0)} className="w-full px-2 py-1.5 text-center text-xs font-bold border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 outline-none" /></div>
                              <div><label className="block text-[10px] text-gray-400 mb-0.5">Svc SGST %</label><input type="number" min="0" max="100" step="0.1" value={rate.sgst} onChange={e => setCatRate(rate.category, 'sgst', parseFloat(e.target.value) || 0)} className="w-full px-2 py-1.5 text-center text-xs font-bold border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 outline-none" /></div>
                              <div><label className="block text-[10px] text-gray-400 mb-0.5">Fallback Fee %</label><input type="number" min="0" max="100" step="0.1" value={rate.platformFee} onChange={e => setCatRate(rate.category, 'platformFee', parseFloat(e.target.value) || 0)} className="w-full px-2 py-1.5 text-center text-xs font-bold border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 outline-none" /></div>
                              <div><label className="block text-[10px] text-gray-400 mb-0.5">CGST on Fee %</label><input type="number" min="0" max="100" step="0.1" value={rate.platformCGST ?? svc.servicePlatformCGST} onChange={e => setCatRate(rate.category, 'platformCGST', parseFloat(e.target.value) || 0)} className="w-full px-2 py-1.5 text-center text-xs font-bold border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 outline-none" /></div>
                              <div><label className="block text-[10px] text-gray-400 mb-0.5">SGST on Fee %</label><input type="number" min="0" max="100" step="0.1" value={rate.platformSGST ?? svc.servicePlatformSGST} onChange={e => setCatRate(rate.category, 'platformSGST', parseFloat(e.target.value) || 0)} className="w-full px-2 py-1.5 text-center text-xs font-bold border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 outline-none" /></div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <button onClick={handleSave} disabled={saving}
                className="w-full flex items-center justify-center gap-2 py-3.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold shadow-md hover:shadow-lg transition-all disabled:opacity-50">
                <Save className="w-5 h-5" />{saving ? 'Saving...' : 'Save Service Slab & Platform Settings'}
              </button>
            </div>

            {/* Right Column: Live Service Slab Calculator */}
            <div className="lg:col-span-4 space-y-5">
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 sticky top-20">
                <div className="flex items-center justify-between mb-3 border-b pb-2">
                  <h3 className="font-bold text-gray-900 flex items-center gap-2">
                    <Calculator className="w-5 h-5 text-purple-600" /> Live Service Slab Calculator
                  </h3>
                  <span className="text-[10px] bg-purple-100 text-purple-800 font-bold px-2 py-0.5 rounded">
                    Interactive
                  </span>
                </div>

                <div className="mb-4">
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Enter Service Booking Amount (₹)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-gray-400 font-bold text-sm">₹</span>
                    <input
                      type="number"
                      min="1"
                      step="500"
                      value={testServiceAmount}
                      onChange={e => setTestServiceAmount(parseFloat(e.target.value) || 0)}
                      className="w-full pl-7 pr-3 py-2 border-2 border-purple-300 rounded-lg font-bold text-gray-900 focus:ring-2 focus:ring-purple-500 outline-none text-base"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[5000, 15000, 25000, 40000, 75000, 150000].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setTestServiceAmount(amt)}
                        className={`text-[11px] px-2 py-0.5 rounded border transition-colors ${testServiceAmount === amt ? 'bg-purple-600 text-white border-purple-600 font-bold' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}
                      >
                        ₹{amt.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-2.5 mb-3 bg-purple-50 border border-purple-200 rounded-lg text-xs text-purple-950 flex items-center justify-between">
                  <span className="font-semibold">Matching Slab:</span>
                  <span className="font-bold px-2 py-0.5 bg-purple-200 rounded text-purple-950">
                    {se.slabLabel}
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="bg-blue-50/70 rounded-xl p-3.5 border border-blue-200">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-bold text-blue-900">📄 Service Invoice</p>
                      <span className="text-[10px] text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">If Vendor Has GST</span>
                    </div>
                    <div className="space-y-1 text-xs text-gray-700">
                      <div className="flex justify-between"><span>Service Subtotal</span><span>₹{se.amt.toLocaleString()}</span></div>
                      <div className="flex justify-between"><span>CGST ({svc.serviceCGST}%)</span><span>₹{Math.round(se.cgst).toLocaleString()}</span></div>
                      <div className="flex justify-between"><span>SGST ({svc.serviceSGST}%)</span><span>₹{Math.round(se.sgst).toLocaleString()}</span></div>
                      <div className="flex justify-between font-bold text-blue-950 border-t border-blue-200 pt-1.5 mt-1">
                        <span>Service Total</span><span>₹{Math.round(se.baseTotal).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-purple-50/70 rounded-xl p-3.5 border border-purple-200">
                    <p className="text-xs font-bold text-purple-900 mb-2">📄 Platform Invoice</p>
                    <div className="space-y-1 text-xs text-gray-700">
                      <div className="flex justify-between">
                        <span>Platform Fee ({se.feeType === 'fixed' ? `Fixed ₹${se.feeValue}` : `${se.feeValue}%`})</span>
                        <span>₹{Math.round(se.pFee).toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between"><span>CGST on Fee ({se.cgstRate}%)</span><span>₹{Math.round(se.pCgst).toLocaleString()}</span></div>
                      <div className="flex justify-between"><span>SGST on Fee ({se.sgstRate}%)</span><span>₹{Math.round(se.pSgst).toLocaleString()}</span></div>
                      <div className="flex justify-between font-bold text-purple-950 border-t border-purple-200 pt-1.5 mt-1">
                        <span>Platform Total</span><span>₹{Math.round(se.pTotal).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-gradient-to-r from-emerald-500 to-green-600 rounded-xl p-4 text-white shadow-sm">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-emerald-100 font-bold">Customer Total</p>
                        <p className="text-xs text-emerald-100/80">Service + Customer Platform Fee</p>
                      </div>
                      <span className="text-2xl font-black">₹{Math.round(se.total).toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="bg-amber-50/70 rounded-xl p-3.5 border border-amber-200">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-bold text-amber-900">💼 Vendor Wallet Payout</p>
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-200 text-amber-950 rounded">
                        {se.ownerSlabLabel}
                      </span>
                    </div>
                    <div className="space-y-1 text-xs text-gray-700">
                      <div className="flex justify-between"><span>Gross Service Share</span><span>₹{Math.round(se.baseTotal).toLocaleString()}</span></div>
                      <div className="flex justify-between text-rose-600">
                        <span>− Vendor Fee ({se.ownerFeeType === 'fixed' ? `Fixed ₹${se.ownerFeeValue}` : `${se.ownerFeeValue}%`})</span>
                        <span>−₹{Math.round(se.ownerFee).toLocaleString()}</span>
                      </div>
                      {se.ownerFee > 0 && (
                        <div className="flex justify-between text-rose-500">
                          <span>− GST on Vendor Fee ({Number(se.ownerCgstRate || 0) + Number(se.ownerSgstRate || 0)}%)</span>
                          <span>−₹{Math.round(se.ownerCgst + se.ownerSgst).toLocaleString()}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-bold text-amber-950 border-t border-amber-200 pt-1.5 mt-1">
                        <span>Net to Vendor Wallet</span><span>₹{Math.round(se.netOwnerWallet).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

      </PermissionGuard>
    </AdminLayout>
  );
}
