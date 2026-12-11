import { Router } from 'express';
import {
  getAnalytics,
  getLoyaltyOverview,
  getSettings,
  getUsers,
  patchClaimReward,
  patchSettings,
  patchUserRole,
  postAdjustUserPoints,
} from '../controllers/superAdmin.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import {
  adjustPointsValidator,
  analyticsQueryValidator,
  claimRewardValidator,
  listUsersQueryValidator,
  updatePlatformSettingsValidator,
  updateUserRoleValidator,
} from '../validators/superAdmin.validators.js';

const router = Router();

// Strictly restricted to platform owner (super_admin)
router.use(authenticate, authorize('super_admin'));

router.get(
  '/analytics',
  validate(analyticsQueryValidator, { checkBodyExact: false }),
  getAnalytics
);
router.get('/settings', getSettings);
router.patch('/settings', validate(updatePlatformSettingsValidator), patchSettings);

router.get('/loyalty', getLoyaltyOverview);
router.patch('/loyalty/rewards/:id/claim', validate(claimRewardValidator), patchClaimReward);
router.post('/loyalty/users/:id/adjust', validate(adjustPointsValidator), postAdjustUserPoints);

router.get(
  '/users',
  validate(listUsersQueryValidator, { checkBodyExact: false }),
  getUsers
);
router.patch('/users/:id/role', validate(updateUserRoleValidator), patchUserRole);

export default router;
