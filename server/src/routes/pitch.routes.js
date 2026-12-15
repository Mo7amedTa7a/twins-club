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
import {
  authorizeAnyPermission,
  authorizePermission,
} from '../middlewares/authorize.js';
import { validate } from '../middlewares/validate.js';
import {
  createPitchValidator,
  pitchAvailabilityValidator,
  pitchIdParamValidator,
  pitchRecurringPreviewValidator,
  updatePitchValidator,
} from '../validators/pitch.validators.js';

const router = Router();

// Admin, Super Admin & Authorized Staff pitch management routes
router.get(
  '/admin/all',
  authenticate,
  authorizeAnyPermission(
    'VIEW_SCHEDULE',
    'VIEW_BOOKINGS',
    'CREATE_MANUAL_BOOKING',
    'VIEW_FINANCE',
    'MANAGE_PITCHES'
  ),
  listAdminPitches
);
router.post('/', authenticate, authorizePermission('MANAGE_PITCHES'), validate(createPitchValidator), createPitch);
router.patch('/:id', authenticate, authorizePermission('MANAGE_PITCHES'), validate(updatePitchValidator), updatePitch);
router.delete(
  '/:id',
  authenticate,
  authorizePermission('MANAGE_PITCHES'),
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
