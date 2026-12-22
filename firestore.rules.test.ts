// Firestore Security Rules Test Specification (Dirty Dozen)
// Verifies Linki rules invariants documented in security_spec.md.
// Run against the Firebase Local Emulator Suite when available:
//   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated write to business_profile', path: '/users/u1/business_profile/main', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-user PII read on /users/u1', path: '/users/u1', actor: 'u2', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Cross-user write to match_queue', path: '/users/u1/match_queue/main', actor: 'u2', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field injection (isAdmin: true)', path: '/users/u1', actor: 'u1', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Owner UID spoofing on match_queue', path: '/users/u1/match_queue/main', actor: 'u1', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Unverified email write attempt', path: '/users/u1/match_queue/main', actor: 'u1_unverified', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Admin email spoofing with email_verified=false', path: '/demo_plans/plan_free', actor: 'spoof_admin', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Oversized document ID poisoning (>128 chars)', path: `/users/u1/activity_logs/${'a'.repeat(1500)}`, actor: 'u1', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Array exhaustion (completedUrls > 100)', path: '/users/u1/match_queue/main', actor: 'u1', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Client timestamp forgery on activity_logs', path: '/users/u1/activity_logs/log1', actor: 'u1', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Immutable ownerId mutation on business_profile', path: '/users/u1/business_profile/main', actor: 'u1', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Blanket list scraping on /users', path: '/users', actor: 'u2', expected: 'PERMISSION_DENIED' },
] as const;
