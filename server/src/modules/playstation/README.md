# PlayStation Booking Module (Standalone-Ready)

This module is completely isolated from the Pitch Booking domain:
- **Own MongoDB collections:** `psconsoles`, `psbookings`, `psbookingslots`, `pstransactions`, `psexpenses`
- **Own API namespace:** `/api/playstation/*`
- **Own Frontend folder:** `client/src/modules/playstation/*`

## Deploying / White-Labeling for a Standalone PlayStation Lounge

1. Copy `server/src/modules/playstation/` and `client/src/modules/playstation/` into your new project.
2. Edit `server/src/modules/playstation/config.js`:
   - Set `PS_STANDALONE_MODE=true` in `.env` (bypasses the host feature-flag check).
   - Customize `PS_BRAND_NAME`, `PS_BOOKING_PREFIX`, default prices, and operating hours.
3. Update `server/src/modules/playstation/adapter.js` to point to your auth/db/cloudinary/telegram helpers.
4. Edit `client/src/modules/playstation/config.js` to customize lounge title, base route (e.g. `/book`), and branding labels.
