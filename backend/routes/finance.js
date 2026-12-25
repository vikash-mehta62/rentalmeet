const express = require('express');
const router = express.Router();
const { protect, authorize, checkPermission } = require('../middleware/auth');
const finance = require('../controllers/financeController');

// Operations/Support role is strictly read-only across all Finance write/override endpoints
const requireFinanceWrite = (req, res, next) => {
  if (req.user?.role === 'admin' && req.user?.financeRole !== 'operations_support') {
    return next();
  }
  if (req.user?.financeRole === 'operations_support') {
    return res.status(403).json({
      success: false,
      message: 'Operations/Support has read-only access and cannot trigger payouts, overrides, or rule changes.'
    });
  }
  return next();
};

const requireSuperAdminOverride = (req, res, next) => {
  if (req.user?.financeRole === 'operations_support') {
    return res.status(403).json({
      success: false,
      message: 'Operations/Support cannot execute overrides.'
    });
  }
  return next();
};

const authFinanceRead = [protect, authorize('admin', 'subadmin'), checkPermission(['finance', 'expenses', 'reports'])];
const authFinanceWrite = [protect, authorize('admin', 'subadmin'), checkPermission(['finance', 'expenses']), requireFinanceWrite];

// 1. Overview & 2. Revenue
router.get('/overview', ...authFinanceRead, finance.getOverview);
router.get('/revenue', ...authFinanceRead, finance.getRevenue);
router.post('/subscriptions/:id/override', ...authFinanceWrite, requireSuperAdminOverride, finance.overrideSubscription);

// 3. Partner Payouts & Overrides
router.get('/partner-payouts', ...authFinanceRead, finance.getPartnerPayouts);
router.post('/partner-payouts/ambassador/:profileId/override', ...authFinanceWrite, requireSuperAdminOverride, finance.overrideAmbassadorPayout);

// 4. Expenses & Budgets
router.get('/expenses', ...authFinanceRead, finance.getExpensesOverview);
router.post('/expenses', ...authFinanceWrite, finance.createFinanceExpense);
router.put('/expenses/:id/approve', ...authFinanceWrite, finance.approveExpense);
router.put('/expenses/budgets', ...authFinanceWrite, finance.saveExpenseBudget);

// 5. Liabilities & Payout Execution
router.get('/liabilities', ...authFinanceRead, finance.getLiabilitiesOverview);
router.post('/liabilities/payout-action', ...authFinanceWrite, finance.executePayoutAction);

// 6. P&L & 7. Transactions & Ledger
router.get('/pnl', ...authFinanceRead, finance.getPnL);
router.get('/ledger', ...authFinanceRead, finance.getLedger);

// 8. Reconciliation
router.get('/reconciliation', ...authFinanceRead, finance.getReconciliation);
router.post('/reconciliation/run', ...authFinanceWrite, finance.runReconciliationMatch);
router.put('/reconciliation/:id', ...authFinanceWrite, finance.updateReconciliationRecord);

// 9. Disputes & Refunds
router.get('/disputes', ...authFinanceRead, finance.getDisputes);
router.post('/disputes', ...authFinanceWrite, finance.createDispute);
router.put('/disputes/:id/resolve', ...authFinanceWrite, finance.resolveDispute);

// 10. Reports
router.get('/reports', ...authFinanceRead, finance.getFinanceReports);

// 11. Settings, Roles & Audit Log
router.get('/settings', ...authFinanceRead, finance.getFinanceSettings);
router.put('/settings', ...authFinanceWrite, requireSuperAdminOverride, finance.updateFinanceSettings);
router.put('/staff/:userId/role', ...authFinanceWrite, requireSuperAdminOverride, finance.updateStaffFinanceRole);

module.exports = router;
