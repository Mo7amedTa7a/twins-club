import { Router } from 'express';
import { login, logout, me, refresh, register, updateMe } from '../controllers/auth.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { loginLimiter, refreshLimiter, registerLimiter } from '../middlewares/rateLimiters.js';
import { validate } from '../middlewares/validate.js';
import {
  loginValidator,
  registerValidator,
  updateMeValidator,
} from '../validators/auth.validators.js';

const router = Router();

router.post('/register', registerLimiter, validate(registerValidator), register);
router.post('/login', loginLimiter, validate(loginValidator), login);
router.post('/refresh', refreshLimiter, refresh);
router.post('/logout', logout);
router.get('/me', authenticate, me);
router.patch('/me', authenticate, validate(updateMeValidator), updateMe);

export default router;
