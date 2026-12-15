import { Router } from 'express';
import {
  createStaff,
  deleteStaff,
  listStaff,
  updateStaff,
} from '../controllers/staff.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import {
  createStaffValidator,
  staffIdParamValidator,
  updateStaffValidator,
} from '../validators/staff.validators.js';

const router = Router();

// Strictly limited to full Club Admins & Super Admins (staff cannot manage staff)
router.use(authenticate, authorize('admin', 'super_admin'));

router.get('/', listStaff);
router.post('/', validate(createStaffValidator), createStaff);
router.patch('/:id', validate(updateStaffValidator), updateStaff);
router.delete(
  '/:id',
  validate(staffIdParamValidator, { checkBodyExact: false }),
  deleteStaff
);

export default router;
