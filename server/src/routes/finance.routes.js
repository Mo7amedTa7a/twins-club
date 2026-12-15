import { Router } from 'express';
import {
  getExpenses,
  getKpi,
  getSummary,
  getTransactions,
  patchVoidExpense,
  postExpense,
  postRefund,
} from '../controllers/finance.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import {
  createExpenseValidator,
  createRefundValidator,
  financeSummaryQueryValidator,
  listExpensesQueryValidator,
  listTransactionsQueryValidator,
  voidExpenseValidator,
} from '../validators/finance.validators.js';

const router = Router();

// Every financial ledger & expense route requires Admin/Super Admin or specific Finance staff permissions
router.use(authenticate);

router.get('/kpi', authorizePermission('VIEW_FINANCE'), getKpi);
router.get(
  '/summary',
  authorizePermission('VIEW_FINANCE'),
  validate(financeSummaryQueryValidator, { checkBodyExact: false }),
  getSummary
);
router.get(
  '/transactions',
  authorizePermission('VIEW_FINANCE'),
  validate(listTransactionsQueryValidator, { checkBodyExact: false }),
  getTransactions
);
router.post(
  '/transactions/refund',
  authorizePermission('MANAGE_EXPENSES_REFUNDS'),
  validate(createRefundValidator),
  postRefund
);

router.get(
  '/expenses',
  authorizePermission('VIEW_FINANCE'),
  validate(listExpensesQueryValidator, { checkBodyExact: false }),
  getExpenses
);
router.post(
  '/expenses',
  authorizePermission('MANAGE_EXPENSES_REFUNDS'),
  validate(createExpenseValidator),
  postExpense
);
router.patch(
  '/expenses/:id/void',
  authorizePermission('MANAGE_EXPENSES_REFUNDS'),
  validate(voidExpenseValidator),
  patchVoidExpense
);

export default router;
