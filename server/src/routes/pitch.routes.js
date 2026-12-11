import { Router } from 'express';
import {
  createPitch,
  deletePitch,
  getPitchAvailability,
  getPitchRecurringPreview,
  getPublicPitch,
  listAdminPitches,
  listPublicPitches,
  updatePitch,
} from '../controllers/pitch.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import {
  createPitchValidator,
  pitchAvailabilityValidator,
  pitchIdParamValidator,
  pitchRecurringPreviewValidator,
  updatePitchValidator,
} from '../validators/pitch.validators.js';

const router = Router();

// Admin & Super Admin pitch management routes
router.get('/admin/all', authenticate, authorize('admin', 'super_admin'), listAdminPitches);
router.post('/', authenticate, authorize('admin', 'super_admin'), validate(createPitchValidator), createPitch);
router.patch('/:id', authenticate, authorize('admin', 'super_admin'), validate(updatePitchValidator), updatePitch);
router.delete(
  '/:id',
  authenticate,
  authorize('admin', 'super_admin'),
  validate(pitchIdParamValidator, { checkBodyExact: false }),
  deletePitch
);

// Public read & real-time availability routes
router.get('/', listPublicPitches);
router.get(
  '/:id/availability',
  validate(pitchAvailabilityValidator, { checkBodyExact: false }),
  getPitchAvailability
);
router.get(
  '/:id/recurring-preview',
  validate(pitchRecurringPreviewValidator, { checkBodyExact: false }),
  getPitchRecurringPreview
);
router.get('/:id', validate(pitchIdParamValidator, { checkBodyExact: false }), getPublicPitch);

export default router;
