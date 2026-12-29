/**
 * PlayStation Module — Frontend White-Label Configuration
 * Edit this file to rebrand or extract PlayStation booking into a standalone frontend app.
 */
export const PS_UI_CONFIG = Object.freeze({
  brandTitle: 'صالة بلايستيشن Twins Club',
  shortTitle: 'احجز بلايستيشن',
  subtitle: 'PlayStation 5 Gaming Lounge',
  baseRoute: '/playstation',
  payRoutePrefix: '/playstation/pay',
  bookingCodePrefix: 'PS',
  seriesCodePrefix: 'PSS',
  currency: 'EGP',
  consoleTypeLabels: {
    PS5: 'PlayStation 5',
    PS4: 'PlayStation 4',
    VIP_ROOM: 'غرفة VIP خاصة',
  },
  playModeLabels: {
    SINGLE: 'سنجل (فردي • 2 دراع)',
    MULTI: 'مالتي (جماعي • 4 دراعات)',
  },
  playModeShort: {
    SINGLE: 'سنجل',
    MULTI: 'مالتي',
  },
  expenseCategoryLabels: {
    MAINTENANCE: 'صيانة أجهزة',
    CONTROLLERS: 'دراعات وإكسسوارات',
    GAMES: 'ألعاب واشتراكات',
    UTILITIES: 'كهرباء وإنترنت',
    STAFF: 'رواتب موظفين',
    EQUIPMENT: 'شاشات وتجهيزات',
    MARKETING: 'دعاية وتسويق',
    RENT: 'إيجار',
    OTHER: 'مصروفات أخرى',
  },
});
