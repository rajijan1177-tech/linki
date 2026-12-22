# Linki Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` (account, business profile, Match Queue checklist, activity logs) belongs exclusively to `{userId}` (`request.auth.uid == userId`) or a verified admin.
2. Users cannot assign or alter admin roles or privileges; admin access requires either an entry in `/admins/{uid}` or the bootstrapped verified admin email (`email_verified == true`).
3. Every string has an explicit `.size()` bound matching `firebase-blueprint.json`. Every array has a hard `.size() <= MAX` bound and validates element 0 when non-empty.
4. All `create` operations enforce `keys().hasAll(...) && keys().hasOnly(...)` and `createdAt == request.time`.
5. All `update` operations call the entity validation helper, enforce `affectedKeys().hasOnly(...)`, preserve immutable IDs/timestamps, and require `updatedAt == request.time`.
6. Public/demo catalogs (`demo_directories`, `demo_profiles`, `demo_plans`) are read-only for regular users and writable only by verified admins.
7. `demo_activity` is readable by signed-in users and writable only by verified admins.

## 2. Dirty Dozen Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. Unauthenticated write to `/users/u1/business_profile/main`.
2. Cross-user read: user `u2` reading `/users/u1` (PII leak).
3. Cross-user write: user `u2` creating `/users/u1/match_queue/main`.
4. Shadow field injection: creating `/users/u1` with `{ ..., isAdmin: true }`.
5. Identity spoofing: user `u1` creating `/users/u1/match_queue/main` with `ownerId: "u2"`.
6. Unverified email write: user with `email_verified: false` attempting admin write or user write.
7. Email spoofing: attacker with `email: "rajijan1177@gmail.com"` and `email_verified: false` writing `/demo_plans/plan_free`.
8. Oversized ID poisoning: writing to `/users/u1/activity_logs/<1500-char-id>`.
9. Array exhaustion: writing `/users/u1/match_queue/main` with 500 `completedUrls`.
10. Timestamp forgery: creating `/users/u1/activity_logs/log1` with a fake past `createdAt`.
11. Immutable field mutation: updating `/users/u1/business_profile/main` to change `ownerId`.
12. Blanket list scraping: user `u2` running `list` on `/users` to dump emails.
