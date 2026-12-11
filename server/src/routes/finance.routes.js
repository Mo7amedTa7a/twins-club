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
import { authorize } from '../middlewares/authorize.js';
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

// Every financial ledger & expense route requires Admin or Super Admin RBAC
router.use(authenticate, authorize('admin', 'super_admin'));

router.get('/kpi', getKpi);
router.get(
  '/summary',
  validate(financeSummaryQueryValidator, { checkBodyExact: false }),
  getSummary
);
router.get(
  '/transactions',
  validate(listTransactionsQueryValidator, { checkBodyExact: false }),
  getTransactions
);
router.post('/transactions/refund', validate(createRefundValidator), postRefund);

router.get(
  '/expenses',
  validate(listExpensesQueryValidator, { checkBodyExact: false }),
  getExpenses
);
router.post('/expenses', validate(createExpenseValidator), postExpense);
router.patch('/expenses/:id/void', validate(voidExpenseValidator), patchVoidExpense);

export default router;
