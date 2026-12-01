// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nContext } from "@/lib/i18n/context";
import { directionFor, translate, type Lang } from "@/lib/i18n/dictionary";
import { HouseholdWorkspace, type HouseholdWorkspaceProps } from "./HouseholdWorkspace";
const props = (): HouseholdWorkspaceProps => ({
  status: "ready",
  busy: false,
  error: null,
  onRefresh: vi.fn(),
  onPage: vi.fn(),
  onSave: vi.fn().mockResolvedValue(true),
  data: {
    id: "home",
    name: "Family",
    project: "Project",
    building: "A",
    apartment: "1A",
    floor: 0,
    canRename: true,
    ownPersonId: "adult",
    ownContacts: [],
    members: [{ id: "adult", name: "Adult", primary: true, contacts: [] }],
    page: 1,
    hasNext: false,
  },
});
function localized(value: HouseholdWorkspaceProps, lang: Lang = "en") {
  return (
    <I18nContext.Provider
      value={{
        lang,
        dir: directionFor(lang),
        setLang: () => {},
        t: (key, vars) => translate(lang, key, vars),
      }}
    >
      <HouseholdWorkspace {...value} />
    </I18nContext.Provider>
  );
}
afterEach(cleanup);
it.each(["he", "en", "ru"] as const)(
  "renders real authorized household data and edit capabilities in %s",
  (lang) => {
    const value = props();
    render(localized(value, lang));
    expect(screen.getByText("Family")).toBeTruthy();
    expect(screen.getByText("Adult")).toBeTruthy();
    expect(screen.getByRole("button", { name: translate(lang, "homeRename") })).toBeTruthy();
    expect(screen.getByText(translate(lang, "homeGlobalContacts"))).toBeTruthy();
    expect(
      screen.getByRole("link", { name: translate(lang, "homeEditContacts") }).getAttribute("href"),
    ).toBe("/household/home/contacts/edit");
  },
);
it("hides editors for directory viewers and discards stale data during loading/denial", () => {
  const value = props();
  value.data = { ...value.data!, canRename: false, ownContacts: null, ownPersonId: null };
  const { rerender } = render(localized(value));
  expect(screen.queryByRole("button", { name: "Edit household name" })).toBeNull();
  expect(screen.queryByText("My contact details")).toBeNull();
  rerender(localized({ ...value, status: "loading", data: null }));
  expect(screen.queryByText("Family")).toBeNull();
  expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
  rerender(localized({ ...value, status: "unavailable" }));
  expect(screen.queryByText("Adult")).toBeNull();
});
it("submits renamed household with its original value for conflict detection", async () => {
  const value = props();
  render(localized(value));
  fireEvent.click(screen.getByRole("button", { name: "Edit household name" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "New family" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(value.onSave).toHaveBeenCalledWith({
      action: "rename",
      name: "New family",
      expected: "Family",
    }),
  );
  expect(await screen.findByText("Changes saved.")).toBeTruthy();
});
it("defaults new contact privacy to managers and validates values before writing", async () => {
  const value = props();
  render(localized(value));
  fireEvent.click(screen.getByRole("button", { name: "Add contact detail" }));
  expect(screen.getByRole("radio", { name: translate("en", "vis_managers") })).toHaveProperty(
    "checked",
    true,
  );
  fireEvent.change(screen.getByLabelText(translate("en", "phone")), { target: { value: "-----" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(value.onSave).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("complete Israeli number");
  expect(screen.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  fireEvent.change(screen.getByLabelText(translate("en", "phone")), {
    target: { value: "0501234567" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(value.onSave).toHaveBeenCalledWith({
      action: "addContact",
      contact: { kind: "phone", value: "+972501234567", label: null, visibility: "managers" },
    }),
  );
});
it("retains drafts through revalidation, shows conflicts, and clears editing when access is revoked", () => {
  const value = props();
  const { rerender } = render(localized(value));
  fireEvent.click(screen.getByRole("button", { name: "Edit household name" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Draft" } });
  rerender(localized({ ...value, status: "loading", data: null }));
  expect(screen.queryByRole("textbox")).toBeNull();
  rerender(localized({ ...value, error: "STALE_HOUSEHOLD" }));
  expect(screen.getByRole("textbox")).toHaveProperty("value", "Draft");
  expect(screen.getByRole("alert").textContent).toContain("changed since editing");
  rerender(localized({ ...value, status: "unavailable", data: null }));
  rerender(localized(value));
  expect(screen.queryByRole("textbox")).toBeNull();
});
it("requires deletion confirmation and blocks controls while saving", async () => {
  const value = props();
  const contact = {
    id: "00000000-0000-4000-8000-000000000001",
    kind: "email" as const,
    value: "self@example.test",
    label: null,
    visibility: "project" as const,
  };
  value.data!.ownContacts = [contact];
  const { rerender } = render(localized(value));
  fireEvent.click(screen.getByRole("button", { name: "Delete self@example.test" }));
  expect(value.onSave).not.toHaveBeenCalled();
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(value.onSave).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Delete self@example.test" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete self@example.test" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  const { id, ...expected } = contact;
  await waitFor(() =>
    expect(value.onSave).toHaveBeenCalledWith({ action: "deleteContact", id, expected }),
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add contact detail" })),
  );
  rerender(localized({ ...value, busy: true }));
  expect(screen.getByRole("button", { name: "Edit self@example.test" })).toHaveProperty(
    "disabled",
    true,
  );
});

it.each(["he", "en", "ru"] as const)(
  "displays a solo resident and roommates without changing their individual names in %s",
  async (lang) => {
    const value = props();
    value.data = {
      ...value.data!,
      name: "Dana",
      members: [{ id: "dana", name: "Dana Cohen", primary: true, contacts: [] }],
    };
    const { rerender } = render(localized(value, lang));
    expect(screen.getByText("Dana")).toBeTruthy();
    expect(screen.getByText("Dana Cohen")).toBeTruthy();
    expect(screen.getByText(translate(lang, "homeAdultsOnly"))).toBeTruthy();
    value.data = {
      ...value.data,
      name: "Apartment 12 roommates",
      members: [
        ...value.data.members,
        { id: "alex", name: "Alex Levi", primary: false, contacts: [] },
      ],
    };
    rerender(localized(value, lang));
    expect(screen.getByText("Apartment 12 roommates")).toBeTruthy();
    expect(screen.getByText("Alex Levi")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: translate(lang, "homeRename") }));
    fireEvent.change(screen.getByLabelText(translate(lang, "familyName")), {
      target: { value: "Our home" },
    });
    fireEvent.click(screen.getByRole("button", { name: translate(lang, "save") }));
    await waitFor(() =>
      expect(value.onSave).toHaveBeenCalledWith({
        action: "rename",
        name: "Our home",
        expected: "Apartment 12 roommates",
      }),
    );
    expect(screen.getByText("Dana Cohen")).toBeTruthy();
    expect(screen.getByText("Alex Levi")).toBeTruthy();
  },
);

const first = {
  id: "00000000-0000-4000-8000-000000000001",
  kind: "phone",
  value: " 050 123 4567 ",
  label: "Home",
  visibility: "building",
} as const;
const second = {
  ...first,
  id: "00000000-0000-4000-8000-000000000002",
  kind: "email",
  value: "example@example.test",
} as const;

it("keeps the card in place, moves focus, and writes all edited fields once", async () => {
  const value = props();
  value.data!.ownContacts = [first, second];
  render(localized(value));
  const editName = translate("en", "homeEditContact", { value: first.value.trim() });
  const edit = screen.getByRole("button", { name: editName });
  const card = edit.parentElement!.parentElement!.parentElement!;
  fireEvent.click(edit);
  const phone = within(card).getByRole("textbox", { name: "Phone" });
  expect(document.activeElement).toBe(phone);
  expect(within(card).getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  fireEvent.change(phone, { target: { value: "0044 20 7946 0958" } });
  fireEvent.change(within(card).getByLabelText("Label (optional)"), {
    target: { value: "New label" },
  });
  fireEvent.click(within(card).getByRole("radio", { name: translate("en", "vis_project") }));
  expect(screen.getByRole("button", { name: "Edit example@example.test" })).toHaveProperty(
    "disabled",
    true,
  );
  expect(screen.getByRole("button", { name: "Add contact detail" })).toHaveProperty(
    "disabled",
    true,
  );
  fireEvent.click(within(card).getByRole("button", { name: "Save" }));
  const { id, ...expected } = first;
  await waitFor(() => expect(value.onSave).toHaveBeenCalledTimes(1));
  expect(value.onSave).toHaveBeenCalledWith({
    action: "updateContact",
    id,
    expected,
    contact: { kind: "phone", value: "+442079460958", label: "New label", visibility: "project" },
  });
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: editName })),
  );
});

it("cancels a dirty added contact without writing and restores focus", () => {
  const value = props();
  render(localized(value));
  const add = screen.getByRole("button", { name: "Add contact detail" });
  fireEvent.click(add);
  const phone = screen.getByLabelText("Phone");
  expect(document.activeElement).toBe(phone);
  fireEvent.change(phone, { target: { value: "0501" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(value.onSave).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(add);
});

it("preserves failed drafts, requires a refreshed snapshot after conflict, and clears on owner access loss", async () => {
  const value = props();
  value.data!.ownContacts = [first];
  vi.mocked(value.onSave).mockResolvedValue(false);
  const { rerender } = render(localized(value));
  fireEvent.click(
    screen.getByRole("button", {
      name: translate("en", "homeEditContact", { value: first.value.trim() }),
    }),
  );
  fireEvent.change(screen.getByLabelText("Label (optional)"), { target: { value: "My draft" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  rerender(localized({ ...value, error: "DUPLICATE_CONTACT" }));
  expect(screen.getByLabelText("Label (optional)")).toHaveProperty("value", "My draft");
  expect(screen.getByRole("alert").textContent).toBe(translate("en", "homeDuplicate"));

  rerender(localized({ ...value, error: "STALE_HOUSEHOLD" }));
  expect(screen.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("button", { name: "Refresh and review saved contact" }));
  expect(value.onRefresh).toHaveBeenCalledTimes(1);
  const updated = { ...first, label: "Other edit" };
  rerender(
    localized({
      ...value,
      error: "STALE_HOUSEHOLD",
      data: { ...value.data!, ownContacts: [updated] },
    }),
  );
  expect(screen.getByLabelText("Label (optional)")).toHaveProperty("value", "My draft");
  expect(screen.getByText("Other edit")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Restart from saved contact" }));
  expect(screen.getByLabelText("Label (optional)")).toHaveProperty("value", "Other edit");
  expect(value.onSave).toHaveBeenCalledTimes(1);

  rerender(localized({ ...value, data: { ...value.data!, ownContacts: null } }));
  expect(screen.queryByText("My contact details")).toBeNull();
  rerender(localized(value));
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("renders only delivered member actions and omits WhatsApp for ambiguous legacy values", () => {
  const value = props();
  value.data!.ownContacts = null;
  value.data!.canRename = false;
  value.data!.members[0].contacts = [
    { ...first, value: "050 123 4567" },
    { ...first, value: "12345" },
    second,
  ];
  render(localized(value));
  expect(
    screen.getAllByRole("link", { name: "Call" }).map((link) => link.getAttribute("href")),
  ).toEqual(["tel:+972501234567", "tel:12345"]);
  expect(screen.getByRole("link", { name: "WhatsApp" }).getAttribute("href")).toBe(
    "https://wa.me/972501234567",
  );
  expect(screen.getByRole("link", { name: translate("en", "mail") }).getAttribute("href")).toBe(
    "mailto:example%40example.test",
  );
  expect(screen.queryByRole("button", { name: /^(Edit|Delete) / })).toBeNull();
});
