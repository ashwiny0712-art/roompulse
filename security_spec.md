# RoomPulse Firestore Security Specification

## 1. Data Invariants
1. **No PII Leakage**: `/users/{uid}` (containing `email`) is readable (`get`) only by the owner (`uid == request.auth.uid`) or a verified administrator. Collection `list` on `/users` is restricted exclusively to administrators. Public campus display names live separately in `/directory/{uid}` without email addresses.
2. **No Self-Assigned Admin Privileges**: A newly authenticated user creating `/users/{uid}` can select only `student`, `faculty`, or `staff` with exact role-matched baseline permissions (`manage_users` forbidden). Only the bootstrapped verified admin (`ashwiny07.12@gmail.com` with `email_verified == true`) can create an `admin` profile directly.
3. **Immutable Identity & Timestamps**: `uid`, `email`, and `createdAt` on users; `id`, `roomId`, `requestedById`, and `createdAt` on bookings; `id`, `roomId`, `reportedById`, and `createdAt` on issues; and `createdAt` on timetable/notifications are immutable after creation and validated against `request.time`.
4. **Student View-Only Enforcement**: Students hold only `view_availability`. Any create/update/delete on `/rooms`, `/timetableSlots`, `/bookingRequests`, `/equipmentIssues`, `/notifications`, `/roleTemplates`, or other users' `/users/{uid}` documents is denied.
5. **Role-Targeted Notification Queries**: `allow list` on `/notifications` strictly enforces `currentUserRole() in resource.data.targetRoles` (or `isAdmin()`), so faculty/staff cannot scrape student-only availability alerts and students cannot scrape operational alerts.
6. **Terminal State Locking on Bookings**: Once a booking reaches `approved` or `rejected`, non-admin users cannot revert or alter it.
7. **Referential Integrity**: Creating a `timetableSlot`, `bookingRequest`, or `equipmentIssue` requires `exists(/databases/$(database)/documents/rooms/$(incoming().roomId))`.
8. **Per-User Read State Isolation**: Marking a notification read writes only to `/users/{uid}/meta/notifications` (`readIds.size() <= 80`), never mutating the shared `/notifications/{id}` document.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Admin Escalation (`CREATE /users/u1`)**: `{ uid: "u1", role: "admin", permissions: ["manage_users"], ... }` from non-admin email → `PERMISSION_DENIED`.
2. **Permission Injection (`CREATE /users/u2`)**: `{ uid: "u2", role: "student", permissions: ["view_availability", "change_availability"], ... }` → `PERMISSION_DENIED`.
3. **Email Spoof Admin (`CREATE /users/u3`)**: `email: "ashwiny07.12@gmail.com"` with `email_verified: false` → `PERMISSION_DENIED`.
4. **Profile Role Tampering (`UPDATE /users/u1`)**: Student updates own profile `{ role: "faculty", permissions: ["change_availability"] }` → `PERMISSION_DENIED`.
5. **PII Cross-Read (`GET /users/otherUid`, `LIST /users`)**: Non-admin reads another user's email → `PERMISSION_DENIED`.
6. **Shadow Field Injection (`UPDATE /rooms/room-101`)**: Faculty adds `{ manualOverride: "free", ghostFlag: true }` → `PERMISSION_DENIED`.
7. **Student Room Mutation (`UPDATE /rooms/room-101`)**: Student attempts `{ manualOverride: "free" }` → `PERMISSION_DENIED`.
8. **Value Poisoning on Room Override (`UPDATE /rooms/room-101`)**: Faculty sends `overrideStartTime: "99:99"` or `overrideNote: "<2000 chars>"` → `PERMISSION_DENIED`.
9. **ID Poisoning (`CREATE /timetableSlots/bad$id...`)**: Document ID failing `^[a-zA-Z0-9_-]+$` or `> 64` chars → `PERMISSION_DENIED`.
10. **Orphaned Booking (`CREATE /bookingRequests/bk-x`)**: References non-existent `roomId: "room-does-not-exist"` → `PERMISSION_DENIED`.
11. **Terminal Booking Reopen (`UPDATE /bookingRequests/bk-1`)**: Approver attempts to flip `approved` back to `pending` → `PERMISSION_DENIED`.
12. **Unscoped Notification Scrape (`LIST /notifications`)**: Student issues unfiltered list query without `where('targetRoles', 'array-contains', 'student')` → `PERMISSION_DENIED`.
