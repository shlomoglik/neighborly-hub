"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/lib/i18n/context";
import { normalizeContactPhone } from "@/lib/phone";
import { ContactAction } from "./ContactAction";
import type { Visibility } from "./VisibilitySelector";

export type ContactDetails = {
  kind: "phone" | "email" | "whatsapp";
  value: string;
  label?: string | null;
  visibility?: Visibility;
};

export function ContactCard({
  contact,
  actions,
  children,
}: {
  contact: ContactDetails;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="min-w-0 space-y-2 rounded-xl border bg-card p-3">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-1">
        <span className="min-w-0 font-medium">{t(contact.kind)}</span>
        {actions && <div className="ms-auto flex flex-wrap gap-1">{actions}</div>}
      </div>
      {children ?? <ContactCardDetails {...contact} />}
    </div>
  );
}

export function ContactCardDetails({ kind, value, label, visibility }: ContactDetails) {
  const { t } = useI18n();
  const formatted = kind === "phone" ? (normalizeContactPhone(value)?.display ?? value) : value;
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <p className="min-w-0 basis-40 grow wrap-anywhere">
          <bdi dir="ltr" className="tabular-nums">
            {formatted}
          </bdi>
        </p>
        <div className="flex min-w-0 max-w-full flex-wrap gap-1">
          <ContactAction kind={kind} value={value} />
          {kind === "phone" && <ContactAction kind="whatsapp" value={value} />}
        </div>
      </div>
      {label && (
        <p className="wrap-anywhere text-muted-foreground">
          <bdi>{label}</bdi>
        </p>
      )}
      {visibility && (
        <p className="wrap-anywhere text-muted-foreground">
          {t(
            visibility === "admins"
              ? "vis_managers"
              : visibility === "building"
                ? "vis_building"
                : "vis_project",
          )}
        </p>
      )}
    </div>
  );
}
