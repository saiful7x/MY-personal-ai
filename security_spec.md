# SAIFUL 69X Firestore Security Specification

## 1. Data Invariants
- A `UserProfile` at `/users/{userId}` can only be created with `plan == "normal"` and `dailyLimit == 200000` (unless created by an Admin), and `uid` must match `request.auth.uid`.
- A user can only upgrade their `UserProfile` to `plan == "vip"` and `dailyLimit == 10000000` inside an atomic write batch that simultaneously transitions an existing `"active"` `VipKey` at `/vipKeys/{keyCode}` to `"redeemed"` with `redeemedBy == request.auth.uid`.
- A `ChatSession` at `/chats/{chatId}` is strictly owned by `ownerId == request.auth.uid`; `ownerId` and `createdAt` are immutable after creation.
- Every `ChatMessage` at `/chats/{chatId}/messages/{messageId}` must match the parent chat's `ownerId == request.auth.uid`.
- Only verified admins (`admins/{uid}` or verified bootstrap admin `sksaifulvip4@gmail.com`) can list, create, revoke, or delete `vipKeys`.
- No unauthenticated or unverified (`email_verified != true`) reads/writes are permitted.

## 2. Adversarial Payloads Tested ("Dirty Dozen")
1. Unauthenticated read/write on `/users/u1` -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) creating `/users/u1` -> `PERMISSION_DENIED`
3. Self-escalation on create: `{ uid: "u1", plan: "vip", dailyLimit: 10000000 }` -> `PERMISSION_DENIED`
4. Self-escalation on update without atomic `vipKeys` redemption -> `PERMISSION_DENIED`
5. Re-using an already `"redeemed"` or `"revoked"` VIP key -> `PERMISSION_DENIED`
6. Shadow field injection (`isAdmin: true`) on `/users/u1` -> `PERMISSION_DENIED`
7. Oversized ID injection (>128 chars) on `/chats/{chatId}` -> `PERMISSION_DENIED`
8. Spoofed `ownerId` on `/chats/{chatId}` create -> `PERMISSION_DENIED`
9. Blank `allow list` query without `ownerId == request.auth.uid` on `/chats` -> `PERMISSION_DENIED`
10. Writing a `ChatMessage` into another user's `/chats/{otherChatId}/messages/m1` -> `PERMISSION_DENIED`
11. Listing all `/vipKeys` as a non-admin user -> `PERMISSION_DENIED`
12. Mutating immutable `createdAt` or `ownerId` on `/chats/{chatId}` update -> `PERMISSION_DENIED`
