# Security Specification — HostelLedger

## 1. Data Invariants
1. **Strict Ownership**: Every hostel, person, catalog item, expense, payment, and meal log is scoped to `ownerId == request.auth.uid` with verified email (`request.auth.token.email_verified == true`).
2. **Referential Integrity**: A `person`, `expense`, `payment`, or `meal_log` cannot be created unless its referenced `hostelId` exists and is owned by the same `request.auth.uid`. Payments and meal logs also verify `personId` exists and is owned by `request.auth.uid`.
3. **PII Isolation**: User profiles (`/users/{userId}`) contain email and personal preferences; `list` is disabled and `get` is restricted strictly to the profile owner or admin.
4. **Immutable Audit Fields**: `ownerId` and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Bounded Arrays & Strings**: All IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), all strings have explicit `.size()` bounds, and all arrays are strictly bounded (`items.size() <= 30`, `catalogItemIds.size() <= 15`).

## 2. The "Dirty Dozen" Payloads (Must Return `PERMISSION_DENIED`)
1. Unauthenticated read or write on `/hostels` or `/expenses`.
2. Unverified email user (`email_verified: false`) attempting `create` on `/hostels`.
3. Spoofed `ownerId` in `create` payload on `/people` (`ownerId != auth.uid`).
4. Cross-tenant `list` query without matching `ownerId == auth.uid`.
5. Shadow field injection (`isAdmin: true` or `ghostField: 1`) on `create` or `update`.
6. Orphaned `expense` referencing a non-existent `hostelId` or another user's `hostelId`.
7. Mutating `createdAt` or `ownerId` on `update`.
8. Client-forged `createdAt` timestamp not equal to `request.time`.
9. Oversized ID path poisoning (`> 128` characters or invalid chars like `../admin`).
10. Unbounded array DoS (`items` length `> 30` on `/expenses` or `catalogItemIds > 15` on `/meal_logs`).
11. Negative monetary value (`priceAmd: -500` or `totalAmountAmd: -1`).
12. Listing `/users` collection or reading another user's `/users/{otherUid}` document.
