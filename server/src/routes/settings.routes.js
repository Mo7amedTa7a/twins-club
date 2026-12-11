import { Router } from 'express';
import {
  getMyLoyalty,
  getPublicSettings,
} from '../controllers/superAdmin.controller.js';
import { authenticate } from '../middlewares/authenticate.js';

const router = Router();

router.get('/public', getPublicSettings);
router.get('/loyalty/me', authenticate, getMyLoyalty);

export default router;
