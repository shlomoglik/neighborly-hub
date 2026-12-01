"use client";
import { HouseholdNavigationContext } from "./HouseholdNavigationContext";
import { RefreshButton } from "@/components/community/RefreshButton";
import { useContext, useEffect, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import type { TKey } from "@/lib/i18n/dictionary";
import { HouseholdDetailsContent } from "@/components/community/HouseholdPanel";
import { ContactCard, ContactCardDetails } from "@/components/community/ContactCard";
import { ContactForm, toVisibility } from "./ContactForm";
import { CommunitySkeleton } from "@/components/community/CommunityLoading";
import { SystemFeedback } from "@/components/community/SystemFeedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import type { ResourceStatus } from "@/features/shared/use-private-resource";
import {
  householdMutation,
  prepareContact,
  sameContact,
  type SavedContact,
  type HouseholdDetail,
  type HouseholdMutation,
  type ContactFields,
} from "@/lib/access/household-contracts";

type ContactEditor = { type: "contact"; value: ContactFields; original?: SavedContact };
type Editor =
  | { type: "name"; value: string; expected: string }
  | ContactEditor
  | { type: "delete"; original: SavedContact };
const emptyContact = {
  kind: "phone",
  value: "",
  label: null,
  visibility: "managers",
} satisfies ContactFields;
export const failureMessages: Partial<Record<string, TKey>> = {
  STALE_HOUSEHOLD: "homeStale",
  DUPLICATE_CONTACT: "homeDuplicate",
  CONTACT_LIMIT: "homeContactLimit",
  INVALID_INPUT: "homeInvalid",
};

function withoutId({ id: _id, ...fields }: SavedContact): ContactFields {
  return fields;
}
export function HouseholdFeedback({
  status,
  onRefresh,
}: {
  status: ResourceStatus;
  onRefresh: () => void;
}) {
  const { t } = useI18n();
  if (status === "loading") return <CommunitySkeleton variant="details" />;
  if (status === "error") return <SystemFeedback kind="error" onRetry={onRefresh} />;
  if (status === "expired")
    return (
      <div className="space-y-3">
        <SystemFeedback kind="private" message={t("managementExpired")} />
        <Button asChild>
          <Link href="/auth">{t("signIn")}</Link>
        </Button>
      </div>
    );
  if (status === "unavailable")
    return <SystemFeedback kind="private" message={t("homeUnavailable")} onRetry={onRefresh} />;
  return null;
}
export type HouseholdWorkspaceProps = {
  status: ResourceStatus;
  data: HouseholdDetail | null;
  busy: boolean;
  refreshing?: boolean;
  error: string | null;
  onRefresh: () => void;
  onPage: (page: number) => void;
  onSave: (input: HouseholdMutation) => Promise<boolean>;
  onClearError?: () => void;
};
export function HouseholdWorkspace({
  status,
  data,
  busy,
  refreshing = false,
  error,
  onRefresh,
  onPage,
  onSave,
  onClearError,
}: HouseholdWorkspaceProps) {
  const { t } = useI18n();
  const shared = useContext(HouseholdNavigationContext);
  const Heading = shared ? "h2" : "h1";
  const [editor, setEditor] = useState<Editor | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [saved, setSaved] = useState(false);
  const formInput = useRef<HTMLInputElement>(null);
  const [reviewedFrom, setReviewedFrom] = useState<HouseholdDetail | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const editButtons = useRef(new Map<string, HTMLButtonElement>());
  const deleteButtons = useRef(new Map<string, HTMLButtonElement>());
  const focusTarget = useRef<{ edit?: string; remove?: string; add?: true } | null>(null);
  const restoreHeading = useRef(false);
  const contacts = data?.ownContacts;
  const editHref = contacts && data ? `/household/${data.id}/contacts/edit` : null;
  const contactEditor = editor?.type === "contact" ? editor : null;
  const dirty =
    !!contactEditor && !sameContact(contactEditor.value, contactEditor.original ?? emptyContact);
  const revalidating = status === "loading" || refreshing;
  const visible = (status === "ready" || status === "loading") && data;
  const editingOriginal = contactEditor?.original;
  const current = editingOriginal && contacts?.find(({ id }) => id === editingOriginal.id);
  const stale =
    !!editingOriginal &&
    (error === "STALE_HOUSEHOLD" ||
      (!!contacts && (!current || !sameContact(current, editingOriginal))));
  const canReview = !!reviewedFrom && data !== reviewedFrom && !revalidating;
  const message = error ? (failureMessages[error] ?? "homeUncertain") : null;

  useEffect(() => {
    if (status === "expired" || status === "unavailable" || contacts === null) {
      setEditor((previous) => (status === "ready" && previous?.type === "name" ? previous : null));
      setReviewedFrom(null);
      setSaved(false);
      focusTarget.current = null;
    }
    if (status === "ready" && data && !data.canRename)
      setEditor((previous) => (previous?.type === "name" ? null : previous));
  }, [status, data, contacts]);

  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const navigate = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target ||
        link.origin !== window.location.origin ||
        (link.pathname === window.location.pathname && link.search === window.location.search)
      )
        return;
      if (!window.confirm(t("homeDiscardContact"))) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty, t]);

  useEffect(() => {
    if (status !== "ready" || busy || revalidating || editor) return;
    if (focusTarget.current) {
      const { edit, remove, add } = focusTarget.current;
      const target =
        (edit && editButtons.current.get(edit)) ||
        (remove && deleteButtons.current.get(remove)) ||
        addButton.current;
      (add ? addButton.current : target)?.focus();
      if (!target || target.disabled) heading.current?.focus();
      focusTarget.current = null;
    } else if (restoreHeading.current) {
      heading.current?.focus();
      restoreHeading.current = false;
    }
  }, [status, busy, data, editor, revalidating]);

  const open = (value: Editor) => {
    setEditor(value);
    setInvalid(false);
    setSaved(false);
    setReviewedFrom(null);
    onClearError?.();
  };
  const close = () => {
    if (editor?.type === "contact")
      focusTarget.current = editor.original ? { edit: editor.original.id } : { add: true };
    if (editor?.type === "delete") focusTarget.current = { remove: editor.original.id };
    setEditor(null);
    setReviewedFrom(null);
    onClearError?.();
  };
  const draft = contactEditor && prepareContact(contactEditor.value, editingOriginal);
  const contactInput = draft
    ? householdMutation.safeParse(
        editingOriginal
          ? {
              action: "updateContact",
              id: editingOriginal.id,
              expected: withoutId(editingOriginal),
              contact: draft,
            }
          : { action: "addContact", contact: draft },
      )
    : null;
  const canSaveContact = !!(
    contactInput?.success &&
    dirty &&
    !stale &&
    !revalidating &&
    (contactInput.data.action === "addContact" ||
      (contactInput.data.action === "updateContact" &&
        !sameContact(contactInput.data.contact, contactInput.data.expected)))
  );

  const submit = async () => {
    if (!editor || busy || revalidating) return;
    let input: HouseholdMutation;
    if (editor.type === "contact") {
      if (!canSaveContact || !contactInput?.success) return;
      input = contactInput.data;
    } else if (editor.type === "delete") {
      if (error === "STALE_HOUSEHOLD") return;
      input = {
        action: "deleteContact",
        id: editor.original.id,
        expected: withoutId(editor.original),
      };
    } else {
      const result = householdMutation.safeParse({
        action: "rename",
        name: editor.value,
        expected: editor.expected,
      });
      if (!result.success) {
        setInvalid(true);
        return;
      }
      input = result.data;
    }
    if (!(await onSave(input))) return;
    if (editor.type === "delete") {
      const index = contacts?.findIndex(({ id }) => id === editor.original.id) ?? -1;
      focusTarget.current = { edit: contacts?.[index + 1]?.id ?? contacts?.[index - 1]?.id };
    } else if (editor.type === "contact") {
      focusTarget.current = editor.original ? { edit: editor.original.id } : { add: true };
    } else {
      restoreHeading.current = true;
    }
    setEditor(null);
    setReviewedFrom(null);
    setSaved(true);
  };

  const renderContact = (contact: SavedContact | undefined, editing: boolean) => {
    const details = editing && contactEditor ? contactEditor.value : contact!;
    return (
      <ContactCard
        key={contact?.id ?? editingOriginal?.id ?? "new"}
        contact={{ ...details, visibility: toVisibility(details.visibility) }}
        actions={
          contact && (
            <>
              {!editing && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  ref={(node) => {
                    if (node) editButtons.current.set(contact.id, node);
                    else editButtons.current.delete(contact.id);
                  }}
                  disabled={busy || dirty}
                  aria-label={t("homeEditContact", { value: contact.value.trim() })}
                  onClick={() =>
                    open({ type: "contact", original: contact, value: withoutId(contact) })
                  }
                >
                  <Pencil aria-hidden="true" />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-destructive hover:text-destructive"
                ref={(node) => {
                  if (node) deleteButtons.current.set(contact.id, node);
                  else deleteButtons.current.delete(contact.id);
                }}
                disabled={busy || dirty || revalidating}
                aria-label={t("homeDeleteContact", { value: contact.value.trim() })}
                onClick={() => open({ type: "delete", original: contact })}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </>
          )
        }
      >
        {editing && contactEditor && (
          <ContactForm
            inputRef={formInput}
            value={contactEditor.value}
            expected={editingOriginal}
            busy={busy}
            canSave={canSaveContact}
            onChange={(patch) =>
              setEditor({ ...contactEditor, value: { ...contactEditor.value, ...patch } })
            }
            onSubmit={() => void submit()}
            onCancel={close}
            feedback={
              <>
                {(stale || message) && (
                  <p role="alert" className="text-destructive">
                    {t(stale ? "homeContactConflict" : message!)}
                  </p>
                )}
                {stale && !canReview && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={revalidating}
                    onClick={() => {
                      setReviewedFrom(data);
                      onRefresh();
                    }}
                  >
                    {t("homeReviewContact")}
                  </Button>
                )}
                {stale && canReview && (
                  <div className="min-w-0 space-y-2 rounded-xl border p-3">
                    {current ? (
                      <>
                        <ContactCardDetails
                          {...current}
                          visibility={toVisibility(current.visibility)}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            open({ type: "contact", original: current, value: withoutId(current) });
                            formInput.current?.focus();
                          }}
                        >
                          {t("homeUseSavedContact")}
                        </Button>
                      </>
                    ) : (
                      <p role="status">{t("homeContactRemoved")}</p>
                    )}
                  </div>
                )}
                {dirty && <p className="text-sm text-muted-foreground">{t("homeFinishContact")}</p>}
              </>
            }
          />
        )}
      </ContactCard>
    );
  };
  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading ref={heading} tabIndex={-1} className="text-2xl font-bold">
          {t(shared ? "details" : "family")}
        </Heading>
        <div className="ms-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2">
          <RefreshButton
            onClick={onRefresh}
            disabled={busy || revalidating}
            label={t("refreshDirectory")}
          />
        </div>
      </div>
      {!shared && (
        <Link
          href="/directory"
          className="inline-flex min-h-11 items-center text-primary underline"
        >
          {t("back")}
        </Link>
      )}
      {!visible && <HouseholdFeedback status={status} onRefresh={onRefresh} />}
      {visible && (
        <div className="community-enter min-w-0 space-y-5">
          {!shared && (
            <p className="text-muted-foreground">
              <bdi>{data.project}</bdi>
            </p>
          )}
          <HouseholdDetailsContent
            hideHeading={!!shared}
            name={data.name}
            building={data.building}
            apartment={data.apartment}
            floor={String(data.floor)}
            members={data.members.map((member) => ({
              ...member,
              contactEditHref: member.id === data.ownPersonId ? (editHref ?? undefined) : undefined,
              contacts: member.contacts.map((contact) => ({
                ...contact,
                visibility: toVisibility(contact.visibility),
                visible: true as const,
              })),
            }))}
          />
          <p className="text-sm text-muted-foreground">{t("homeAdultsOnly")}</p>
          <nav
            aria-label={t("homeMembersPages")}
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <Button
              variant="outline"
              disabled={busy || dirty || revalidating || data.page <= 1}
              onClick={() => {
                restoreHeading.current = true;
                onPage(data.page - 1);
              }}
            >
              {t("directoryPrevious")}
            </Button>
            <span>{t("directoryPage", { n: data.page })}</span>
            <Button
              variant="outline"
              disabled={busy || dirty || revalidating || !data.hasNext}
              onClick={() => {
                restoreHeading.current = true;
                onPage(data.page + 1);
              }}
            >
              {t("directoryNext")}
            </Button>
          </nav>
          {data.canRename && !shared && (
            <Button variant="outline" asChild>
              <Link href={`/household/${data.id}/members`}>{t("familyManage")}</Link>
            </Button>
          )}
          {data.canRename && (
            <Button
              variant="outline"
              disabled={busy || dirty}
              onClick={() => open({ type: "name", value: data.name, expected: data.name })}
            >
              {t("homeRename")}
            </Button>
          )}
          {contacts && (
            <section className="min-w-0 space-y-3 rounded-2xl border bg-card p-4">
              <h2 className="text-xl font-semibold">{t("homeMyContacts")}</h2>
              {editHref && !data.members.some((member) => member.id === data.ownPersonId) && (
                <Button variant="outline" asChild>
                  <Link href={editHref}>{t("homeEditContacts")}</Link>
                </Button>
              )}
              <p className="text-sm text-muted-foreground">{t("homeGlobalContacts")}</p>
              {contacts.length === 0 && !contactEditor && <p>{t("homeNoContacts")}</p>}
              {contacts.map((contact) =>
                renderContact(contact, contact.id === editingOriginal?.id),
              )}
              {contactEditor && !current && renderContact(undefined, true)}
              <Button
                ref={addButton}
                disabled={busy || dirty || contacts.length >= 10}
                onClick={() => open({ type: "contact", value: emptyContact })}
              >
                {t("homeAddContact")}
              </Button>
            </section>
          )}
          {editor?.type === "name" && (
            <form
              className="community-enter space-y-4 rounded-2xl border bg-card p-4"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <fieldset disabled={busy} className="min-w-0 space-y-4">
                <legend className="mb-3 font-semibold">{t("homeRename")}</legend>
                <label className="block space-y-2">
                  <span>{t("familyName")}</span>
                  <Input
                    autoFocus
                    required
                    maxLength={100}
                    value={editor.value}
                    onChange={(event) => setEditor({ ...editor, value: event.target.value })}
                  />
                </label>
                {invalid && <p role="alert">{t("homeInvalid")}</p>}
                {message && (
                  <p role="alert" className="text-destructive">
                    {t(message)}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={revalidating}>
                    {t(busy ? "saving" : "save")}
                  </Button>
                  <Button type="button" variant="outline" onClick={close}>
                    {t("cancel")}
                  </Button>
                </div>
              </fieldset>
            </form>
          )}
          {saved && <p role="status">{t("homeSaved")}</p>}
          <AlertDialog
            open={editor?.type === "delete"}
            onOpenChange={(open) => {
              if (!open && !busy) close();
            }}
          >
            <AlertDialogContent onCloseAutoFocus={(event) => event.preventDefault()}>
              <AlertDialogTitle>{t("homeDeleteTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("homeDeleteHint")}</AlertDialogDescription>
              {editor?.type === "delete" && message && (
                <p role="alert" className="text-destructive">
                  {t(message)}
                </p>
              )}
              <AlertDialogFooter>
                {error === "STALE_HOUSEHOLD" && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      close();
                      onRefresh();
                    }}
                  >
                    {t("refreshDirectory")}
                  </Button>
                )}
                <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  disabled={busy || revalidating || error === "STALE_HOUSEHOLD"}
                  onClick={(e) => {
                    e.preventDefault();
                    void submit();
                  }}
                >
                  {t("delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
    </section>
  );
}
