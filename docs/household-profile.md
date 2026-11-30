# Live household profiles and self-service contacts

Requires authoritative migrations 0001–0006 and the existing Google authentication configuration. The phone input uses pinned libphonenumber-js metadata. This feature requires no new migration or environment variable.

## Behavior and ownership

`/household` lists the signed-in account's approved active households across projects. `/household/:id` replaces the old mock profile and can be opened from the live directory. The account page and application navigation link to My households. Staff assignments do not create resident memberships or add items to that list.

Only adult members are displayed, in stable pages of 20. Children, birth dates, ownership and identity-verification metadata are not returned. Ownership is never inferred from residency. Neighbor access follows the existing project/building directory policy. Scoped managers can inspect contact values only within their grants. An adult member can read their own approved household independently of directory settings.

A verified linked adult with `household_members.is_contact_person` may rename that household. Every verified linked adult member may add, edit or delete **their own** phone/email records. Being a representative, manager, administrator, household creator or relative does not authorize editing another person's contacts. Edits cannot change identity links, personal names, apartment, approval status, membership, ownership or roles.

Contact methods belong to the global person, not to a project or household. The editor explains that values, visibility changes and deletion apply in all projects containing that person. Deletion requires confirmation. New contacts default to managers-only visibility. Building/project visibility uses the existing server-side directory rules; it does not override a project's building-only directory setting. No contacts are copied into login email/phone records.

The separate [private family workflow](family-membership.md) now manages child profiles and reviewed invitations into occupied households. Delegating representative privileges, adult removal, ownership and household moves remain follow-up work.

The signed-in member’s card also links to `/household/:id/contacts/edit` for bulk edits. That form stages additions, updates and confirmed deletions in one transaction. Cancel discards the draft. A conflict keeps the draft visible and blocks Save until the user refreshes and reopens the editor.

## API

All routes verify the database session. Every success/error response is `private, no-store` and varies by cookie. UUID and pagination inputs are validated. Unauthorized/missing/pending/inactive details share a generic 404. Writes require the exact configured Origin and bounded streamed JSON bodies (288 KiB for household changes); schemas reject unknown fields and invalid contact values.

| Endpoint                         | Contract                                                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/households?page=1`     | Caller-owned approved active adult households; 20 per page                                                                       |
| `GET /api/households/:id?page=1` | Authorized summary, adult member page, server-derived `canRename`, and caller's linked person ID and editable contacts or `null` |
| `PATCH /api/households/:id`      | One strict action: `rename`, `addContact`, `updateContact`, `deleteContact`                                                      |

The `saveContacts` action applies up to 20 additions, updates, and deletions atomically. Rename includes the previously read `expected` name. Contact update/delete include the previously read fields as `expected`; the server compares those values while holding locks and returns `409 STALE_HOUSEHOLD` on mismatch. Creation and changed values reject an existing kind/value (`409 DUPLICATE_CONTACT`), including equivalent phone formats and writes from another household. Creation is capped at 10 contacts per person (`409 CONTACT_LIMIT`). Legacy contacts above the cap remain readable, editable and removable. Email addresses use shared Zod validation.

Writes lock the verified identity/person first, followed by the household membership/household and affected contact. Identity unlinking, child status changes, representative revocation and household deactivation serialize against mutations. Manager grants never substitute for edit rights. Contact reads filter other people's private values in SQL before constructing DTOs. Reads use a read-only repeatable-read snapshot.

## Contact cards and phone values

My contact details and member profiles share a contact card. The owner edits one card in place and saves kind, value, label and visibility together with one `updateContact`. Add opens a draft card with managers-only visibility. Save requires a changed, valid draft. Cancel restores the saved card without a write. Confirmed deletion uses the card's original snapshot. The editor prevents switching contacts with a dirty draft and asks before following in-app navigation links. Failed writes keep the draft. A stale edit blocks Save, offers a refresh and shows the current contact before the owner explicitly restarts editing from it. Revoked access clears private values and drafts.

Typing keeps raw phone text, including incomplete input and edits in the middle. Valid numbers display in international form on blur and in read cards. New or changed phone values are validated in the form and at the write boundary, and stored as E.164. Local numbers use Israel in every locale. International input accepts `+` or `00` and common formatting punctuation. Expected snapshots preserve the original value, including whitespace. Metadata-only edits and deletions work on legacy values, including duplicates and values the current validator cannot normalize. Global search matches equivalent local and international representations for authorized contacts.

Member cards receive contact value, label and visibility under the same server-side contact filter. A normalized phone supplies a `tel:` link with the leading plus and a `wa.me` link with the digits. WhatsApp opens on activation without a prefilled message. Ambiguous legacy data retains its saved display value and omits WhatsApp. Email actions use `mailto:`.

Storybook covers the read-only card, owner read/edit/add, save and cancel interactions, validation, saving, conflicts, legacy numbers, long values and narrow RTL and LTR layouts. The household workspace stories show both card placements and use fictional data.

## Client lifecycle and verification

The existing invitation private-request/resource/action implementation is shared through `features/shared` with compatibility exports for invitation callers. It aborts obsolete work, suppresses late responses and revalidates on focus, visibility and a 30-second visible interval. Visible refreshes keep the current profile and its editor mounted. A new household scope, a hidden page or a failed read clears the snapshot. Denied mutations also invalidate in-flight reads. Writes never retry automatically; ambiguous failures instruct refresh/inspection. Drafts survive ordinary read revalidation, remain hidden while data is unavailable, and are cleared on authorization denial. New detail identities remount their workspace. No profile/contact data is stored in browser persistence.

Hebrew, English and Russian text, existing responsive components, skeletons, motion/reduced-motion styles and focus restoration are reused. Storybook examples are fictional and never call live APIs. Screenshots remain on demand.

`households.integration.test.ts` runs in the existing disposable PostgreSQL CI job using actual signed Better Auth sessions. It exercises private HTTP boundaries, identity spoofing/expiry, multi-project memberships, contact visibility, child exclusion, management/edit separation, persisted edits, directory reflection, expected-value conflicts, concurrent writes/contact limits, pagination and revocation. Unit/component tests cover JSON boundaries, translations, contact validation, editor defaults, drafts, confirmations and loading/denied states. Existing shared lifecycle tests continue to exercise races, backgrounding and invalidation through the invitation compatibility exports.

## Pilot household presentation (G5)

A household can contain one resident, roommates or a family. The resident invitation
keeps the required household display name, with solo/roommate examples before submission;
a personal first name is valid without adding relatives. Existing-household invitations
still request only the joining adult's full name and require manager approval.

Hebrew, English and Russian use household terminology for display names, navigation,
member management and invitations. A household rename changes its shared display name,
not any adult's verified name. Adult name correction, removal and transfers remain
separate authorization work. Child privacy and membership semantics are unchanged.

`SoloResident` and `Roommates` Storybook examples use fictional records for 390px RTL/LTR
review. Component tests cover solo submission, adult-only display and renaming a roommate
household while preserving individual names, alongside the existing form tests.
