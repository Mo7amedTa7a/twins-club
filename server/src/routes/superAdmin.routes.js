import { Router } from 'express';
import {
  deleteTelegramRecipient,
  getAnalytics,
  getLoyaltyOverview,
  getSettings,
  getUsers,
  patchClaimReward,
  patchSettings,
  patchTelegramRecipient,
  patchUserRole,
  postAdjustUserPoints,
  postTelegramRecipient,
  postTestTelegramRecipient,
} from '../controllers/superAdmin.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import {
  addTelegramRecipientValidator,
  adjustPointsValidator,
  analyticsQueryValidator,
  claimRewardValidator,
  listUsersQueryValidator,
  telegramRecipientChatParamValidator,
  updatePlatformSettingsValidator,
  updateTelegramRecipientValidator,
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

router.post(
  '/telegram-recipients',
  validate(addTelegramRecipientValidator),
  postTelegramRecipient
);
router.patch(
  '/telegram-recipients/:chatId',
  validate(updateTelegramRecipientValidator),
  patchTelegramRecipient
);
router.delete(
  '/telegram-recipients/:chatId',
  validate(telegramRecipientChatParamValidator, { checkBodyExact: false }),
  deleteTelegramRecipient
);
router.post(
  '/telegram-recipients/:chatId/test',
  validate(telegramRecipientChatParamValidator, { checkBodyExact: false }),
  postTestTelegramRecipient
);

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
