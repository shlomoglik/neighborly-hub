import { z } from "zod";
import { normalizeContactPhone } from "@/lib/phone";

export const householdName = z.string().trim().min(1).max(100);
const email = z.string().trim().email().max(254);
export function normalizeContactValue(kind: ContactFields["kind"], value: string) {
  if (kind === "phone")
    return value.trim().length <= 40 ? (normalizeContactPhone(value)?.canonical ?? null) : null;
  const parsed = email.safeParse(value);
  return parsed.success ? parsed.data : null;
}
export const contactFields = z
  .object({
    kind: z.enum(["phone", "email"]),
    value: z.string().max(1000),
    label: z.string().trim().max(50).nullable(),
    visibility: z.enum(["managers", "building", "project"]),
  })
  .strict();
// Expected values preserve legacy whitespace; normalization applies only to new values.
const expectedContact = z
  .object({
    kind: z.enum(["phone", "email"]),
    value: z.string().max(1000),
    label: z.string().max(1000).nullable(),
    visibility: z.enum(["managers", "building", "project"]),
  })
  .strict();
const contactActions = [
  z.object({ action: z.literal("addContact"), contact: contactFields }).strict(),
  z
    .object({
      action: z.literal("updateContact"),
      id: z.string().uuid(),
      contact: contactFields,
      expected: expectedContact,
    })
    .strict(),
  z
    .object({
      action: z.literal("deleteContact"),
      id: z.string().uuid(),
      expected: expectedContact,
    })
    .strict(),
] as const;
const contactChange = z.discriminatedUnion("action", contactActions);
export const householdMutation = z.discriminatedUnion("action", [
  z
    .object({ action: z.literal("rename"), name: householdName, expected: z.string().max(1000) })
    .strict(),
  ...contactActions,
  z
    .object({ action: z.literal("saveContacts"), changes: z.array(contactChange).min(1).max(20) })
    .strict(),
]);
export const householdBodyLimit = 288 * 1024;
export type ContactChange = z.input<typeof contactChange>;
export type ContactFields = z.infer<typeof contactFields>;
export function sameContactValue(
  a: { kind: string; value: string },
  b: { kind: string; value: string },
) {
  return a.kind === b.kind && a.value === b.value;
}
export function prepareContact(
  contact: ContactFields,
  expected?: ContactFields,
): ContactFields | null {
  if (expected && sameContactValue(contact, expected)) return contact;
  const value = normalizeContactValue(contact.kind, contact.value);
  return value === null ? null : { ...contact, value };
}

export function sameContact(
  a: { kind: string; value: string; label: string | null; visibility: string },
  b: ContactFields,
) {
  return sameContactValue(a, b) && a.label === b.label && a.visibility === b.visibility;
}

export type SavedContact = { id: string } & ContactFields;
export type HouseholdMutation = z.infer<typeof householdMutation>;
export type HouseholdSummary = {
  id: string;
  name: string;
  project: string;
  building: string;
  apartment: string;
};
export type HouseholdList = { households: HouseholdSummary[]; page: number; hasNext: boolean };
export type HouseholdDetail = HouseholdSummary & {
  floor: number;
  canRename: boolean;
  ownPersonId: string | null;
  ownContacts: SavedContact[] | null;
  members: {
    id: string;
    name: string;
    primary: boolean;
    contacts: ContactFields[];
  }[];
  page: number;
  hasNext: boolean;
};
