# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Ownership & Isolation**: Every `/users/{userId}` document, `/users/{userId}/meals/{mealId}` subdocument, and `/users/{userId}/presets/{presetId}` subdocument can only be read, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **Master Gate Relational Sync**: A meal entry under `/users/{userId}/meals/{mealId}` or food preset under `/users/{userId}/presets/{presetId}` can only be created, updated, or deleted when the parent `/users/{userId}` document exists.
3. **Zero PII in Firestore**: No email, phone, or address fields are permitted in `/users/{userId}`, `/users/{userId}/meals/{mealId}`, or `/users/{userId}/presets/{presetId}` (strict `hasOnly()` allowlist).
4. **Immutable Ownership & Creation Timestamps**: `uid` and `createdAt` can never be altered after creation; `createdAt` must equal `request.time` on create, and `updatedAt` must equal `request.time` on create and update.
5. **Strict Volumetric & Format Bounds**:
   - Document IDs (`userId`, `mealId`, `presetId`) match `^[a-zA-Z0-9_\-]+$` and `size() <= 128`.
   - `dateKey` matches `^[0-9]{4}-[0-9]{2}-[0-9]{2}$` and `size() == 10`.
   - Meal `name` is `1..120` chars; Preset `name` is `1..80` chars; `note` is `0..500` chars; `portionSummary` is `0..300` chars.
   - Optional Meal `items` list is strictly bounded to `0..20` entries; when non-empty, element `[0]` must be a valid map containing only `name` (`1..80` chars), `calories` (`0..10000`), `carbs` (`0..1000`), `protein` (`0..1000`), and `fat` (`0..500`).
   - `mealType` is strictly one of `breakfast`, `lunch`, `dinner`, `snack`.
   - Numeric macros are bounded (`calories`: 0..10000 or 100..10000 for goals, `carbs`: 0..1000/1500, `protein`: 0..1000, `fat`: 0..500).
6. **Secure List Queries**: `allow list` on `/users/{userId}/meals/{mealId}` and `/users/{userId}/presets/{presetId}` enforces `isOwner(userId) && existing().uid == request.auth.uid` without calling `get()` or `exists()`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Fail with PERMISSION_DENIED)

1. **Unauthenticated Read/Write**: Reading `/users/userA` or creating `/users/userA/meals/meal1` or `/users/userA/presets/preset1` with `auth == null`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` creating `/users/userA` or `/users/userA/presets/preset1`.
3. **Cross-Tenant Read**: `userB` calling `get` or `list` on `/users/userA/meals` or `/users/userA/presets`.
4. **Identity Spoofing on Create**: `userA` creating `/users/userA/meals/meal1` or `/users/userA/presets/preset1` with `{ uid: "userB", ... }`.
5. **Shadow / Ghost Field Injection (UserGoals)**: Creating `/users/userA` with extra field `isAdmin: true` or `email: "a@b.com"`.
6. **Shadow / Ghost Field Injection (MealEntry / FoodPreset)**: Updating `/users/userA/meals/meal1` or `/users/userA/presets/preset1` with extra field `verifiedByAi: true`, or injecting ghost keys inside `items[0]`.
7. **Orphaned Subcollection Write (Master Gate Bypass)**: Creating `/users/userA/meals/meal1` or `/users/userA/presets/preset1` when parent `/users/userA` does not exist.
8. **ID Poisoning**: Creating `/users/userA/meals/bad$id!with/invalidchars`, `/users/userA/presets/bad$id`, or a 200-char ID.
9. **Immutable Field Tampering**: Updating `createdAt` or `uid` on an existing meal or preset document.
10. **Forged Timestamp**: Creating or updating a document with a client-forged past/future `updatedAt` instead of `request.time`.
11. **Value & Array Poisoning (Out-of-Bounds / Wrong Type)**: Updating `calories` to `"9999"` (string) or `-50` or `999999`, setting `items` to > 20 entries or invalid item shape, or preset `name` to a 100-char string.
12. **Invalid Enum / Date Format**: Creating a meal or preset with `mealType: "midnight_feast"` or meal with `dateKey: "2026/11/27"`.

