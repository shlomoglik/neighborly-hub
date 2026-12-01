import { parsePhoneNumberFromString } from "libphonenumber-js/min";

export function compactPhone(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, "");
  return /^\+?\d+$/.test(compact) ? compact : null;
}

export function normalizeContactPhone(value: string) {
  const compact = compactPhone(value);
  if (!compact || !/^(?:\+|0)\d+$/.test(compact)) return null;
  const international = compact.startsWith("00") ? "+" + compact.slice(2) : compact;
  const phone = parsePhoneNumberFromString(international, { defaultCountry: "IL", extract: false });
  if (!phone?.isValid()) return null;
  const formatted = phone.formatInternational();
  return {
    canonical: phone.number,
    display: phone.country === "IL" ? formatted.replace(/ (\S+) (\S+)$/, "-$1-$2") : formatted,
  };
}

/** Search both current E.164 records and local/dial-prefix legacy records. */
export function phoneSearchDigits(value: string): string[] {
  const compact = compactPhone(value);
  if (!compact) return [];
  const raw = compact.replace(/^\+/, "");
  if (raw.length < 2) return [];
  const digits = raw.startsWith("00") ? raw.slice(2) : raw;
  const variants = new Set([raw]);
  if (digits.length >= 2) variants.add(digits);
  if (digits.startsWith("972") && digits.length >= 5) variants.add("0" + digits.slice(3));
  if (/^0[1-9]\d/.test(raw) && !compact.startsWith("+")) variants.add("972" + raw.slice(1));
  return [...variants];
}
