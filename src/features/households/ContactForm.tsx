"use client";

import { useId, type ReactNode, type Ref } from "react";
import { PhoneInput } from "@/components/community/PhoneInput";
import { VisibilitySelector, type Visibility } from "@/components/community/VisibilitySelector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  normalizeContactValue,
  sameContactValue,
  type ContactFields,
} from "@/lib/access/household-contracts";
import { useI18n } from "@/lib/i18n";

const visibility: Record<ContactFields["visibility"], Visibility> = {
  managers: "admins",
  building: "building",
  project: "complex",
};
const contactVisibility: Record<Visibility, ContactFields["visibility"]> = {
  admins: "managers",
  building: "building",
  complex: "project",
};

export const toVisibility = (value: ContactFields["visibility"]) => visibility[value];

export function ContactForm({
  inputRef,
  value,
  expected,
  busy,
  canSave,
  onChange,
  onSubmit,
  onCancel,
  feedback,
}: {
  inputRef?: Ref<HTMLInputElement>;
  value: ContactFields;
  expected?: ContactFields;
  busy: boolean;
  canSave: boolean;
  onChange: (patch: Partial<ContactFields>) => void;
  onSubmit: () => void;
  onCancel: () => void;
  feedback?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave && !busy) onSubmit();
      }}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <legend className="sr-only">{t(expected ? "homeContactEditor" : "homeAddContact")}</legend>
        <ContactFieldsInputs
          value={value}
          expected={expected}
          onChange={onChange}
          inputRef={inputRef}
          autoFocus
        />
        {feedback}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!canSave} loading={busy}>
            {t(busy ? "saving" : "save")}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("cancel")}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

type ContactFieldsProps = {
  value: ContactFields;
  expected?: ContactFields;
  onChange: (patch: Partial<ContactFields>) => void;
  inputRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
};

function ContactFieldsInputs({
  value,
  expected,
  onChange,
  inputRef,
  autoFocus,
}: ContactFieldsProps) {
  const { t } = useI18n();
  const id = useId();
  const invalid =
    Boolean(value.value) &&
    (!expected || !sameContactValue(value, expected)) &&
    normalizeContactValue(value.kind, value.value) === null;
  const valueProps = {
    id: `${id}-value`,
    ref: inputRef,
    autoFocus,
    required: true,
    "aria-invalid": invalid || undefined,
    "aria-describedby": invalid ? `${id}-error` : undefined,
    value: value.value,
  };
  return (
    <>
      <div className="space-y-2 text-sm">
        <label htmlFor={`${id}-kind`}>{t("homeContactKind")}</label>
        <select
          id={`${id}-kind`}
          className="min-h-11 w-full rounded-xl border bg-card px-3"
          value={value.kind}
          onChange={(event) =>
            onChange({ kind: event.target.value === "phone" ? "phone" : "email" })
          }
        >
          <option value="phone">{t("phone")}</option>
          <option value="email">{t("email")}</option>
        </select>
      </div>
      <div className="space-y-2 text-sm">
        <label htmlFor={valueProps.id}>{t(value.kind)}</label>
        {value.kind === "phone" ? (
          <PhoneInput
            {...valueProps}
            maxLength={40}
            onValueChange={(value) => onChange({ value })}
          />
        ) : (
          <Input
            {...valueProps}
            type="email"
            inputMode="email"
            autoComplete="email"
            dir="ltr"
            maxLength={254}
            onChange={(event) => onChange({ value: event.target.value })}
          />
        )}
        {invalid && (
          <p id={`${id}-error`} role="alert" className="text-destructive">
            {t(value.kind === "phone" ? "homeInvalidPhone" : "homeInvalidEmail")}
          </p>
        )}
      </div>
      <label className="block space-y-2 text-sm">
        <span>{t("homeContactLabel")}</span>
        <Input
          maxLength={50}
          value={value.label ?? ""}
          onChange={(event) => onChange({ label: event.target.value || null })}
        />
      </label>
      <VisibilitySelector
        value={toVisibility(value.visibility)}
        onChange={(next) => onChange({ visibility: contactVisibility[next] })}
      />
    </>
  );
}

export function ContactFieldsEditor({
  value,
  expected,
  onChange,
  headerAction,
}: ContactFieldsProps & { headerAction: ReactNode }) {
  const { t } = useI18n();
  const title = t(expected ? "homeContactEditor" : "homeAddContact");
  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border bg-card p-3">
      <legend className="sr-only">{title}</legend>
      <header className="flex items-start justify-between gap-2">
        <span aria-hidden="true" className="min-w-0 py-3 text-sm font-medium">
          {title}
        </span>
        {headerAction}
      </header>
      <ContactFieldsInputs value={value} expected={expected} onChange={onChange} />
    </fieldset>
  );
}
