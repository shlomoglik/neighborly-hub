import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { ContactEditorForm } from "./HouseholdContactEditor";
import { expect, userEvent, within } from "storybook/test";
import { isLang, translate } from "@/lib/i18n/dictionary";
import { HouseholdWorkspace, type HouseholdWorkspaceProps } from "./HouseholdWorkspace";
const meta = {
  title: "Features/Households/HouseholdWorkspace",
  component: HouseholdWorkspace,
  args: {
    status: "ready",
    busy: false,
    error: null,
    onRefresh: () => {},
    onPage: () => {},
    onSave: async () => true,
    data: {
      id: "fictional-home",
      name: "Cohen family",
      project: "Demo community",
      building: "A",
      apartment: "12",
      floor: 2,
      canRename: true,
      ownPersonId: "fictional-person",
      ownContacts: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          kind: "phone",
          value: "0501234567",
          label: null,
          visibility: "managers",
        },
      ],
      members: [
        {
          id: "fictional-person",
          name: "Dana Cohen",
          primary: true,
          contacts: [{ kind: "phone", value: "0501234567", label: null, visibility: "managers" }],
        },
      ],
      page: 1,
      hasNext: false,
    },
  },
} satisfies Meta<typeof HouseholdWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Representative: Story = {};
export const Neighbor: Story = {
  args: {
    data: {
      ...meta.args.data,
      canRename: false,
      ownPersonId: null,
      ownContacts: null,
      members: [{ id: "fictional-person", name: "Dana Cohen", primary: true, contacts: [] }],
    },
  },
};
export const Loading: Story = { args: { status: "loading", data: null } };
export const Unavailable: Story = { args: { status: "unavailable", data: null } };
export const Expired: Story = { args: { status: "expired", data: null } };

export const SoloResident: Story = {
  args: { data: { ...meta.args.data, name: "Dana" } },
};
export const Roommates: Story = {
  args: {
    data: {
      ...meta.args.data,
      name: "Apartment 12 roommates",
      members: [
        ...meta.args.data.members,
        { id: "fictional-roommate", name: "Alex Levi", primary: false, contacts: [] },
      ],
    },
  },
};

const phone = meta.args.data.ownContacts[0];
const email = {
  id: "00000000-0000-4000-8000-000000000002",
  kind: "email",
  value: "averylongfictionalhouseholdcontactaddress@long-fictional-subdomain.example.test",
  label: "Исключительно длинная метка для домохозяйства",
  visibility: "project",
} as const;

function ContactFixture({
  mode,
  ...args
}: HouseholdWorkspaceProps & { mode?: "saving" | "conflict" }) {
  const [data, setData] = useState(args.data ?? meta.args.data);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <HouseholdWorkspace
      {...args}
      data={data}
      busy={busy}
      error={error}
      onClearError={() => setError(null)}
      onRefresh={() =>
        setData((old) => ({
          ...old,
          ownContacts: [{ ...phone, label: "Current saved label" }, email],
        }))
      }
      onSave={async (input) => {
        if (mode === "conflict") {
          setError("STALE_HOUSEHOLD");
          return false;
        }
        if (mode === "saving") {
          setBusy(true);
          await new Promise((resolve) => setTimeout(resolve, 5000));
          setBusy(false);
        }
        setData((old) => {
          const own = old.ownContacts ?? [];
          let contacts = own;
          if (input.action === "addContact")
            contacts = [...own, { id: crypto.randomUUID(), ...input.contact }];
          if (input.action === "updateContact")
            contacts = own.map((contact) =>
              contact.id === input.id ? { ...input.contact, id: input.id } : contact,
            );
          if (input.action === "deleteContact") contacts = own.filter(({ id }) => id !== input.id);
          return {
            ...old,
            ownContacts: contacts,
            members: old.members.map((member) => ({ ...member, contacts })),
          };
        });
        return true;
      }}
    />
  );
}

const contactArgs = {
  data: {
    ...meta.args.data,
    ownContacts: [phone, email],
    members: [{ ...meta.args.data.members[0], contacts: [phone, email] }],
  },
};
const contactStory: Story = {
  args: contactArgs,
  render: (args) => <ContactFixture {...args} />,
};

export const OwnerRead: Story = contactStory;
export const NarrowRtl: Story = {
  ...contactStory,
  globals: { locale: "he" },
  render: (args) => (
    <div className="max-w-[288px]">
      <ContactFixture {...args} />
    </div>
  ),
};
export const NarrowLtr: Story = {
  ...NarrowRtl,
  globals: { locale: "ru" },
};

function localizedLabels(globals: Record<string, unknown>) {
  const lang = isLang(globals.locale) ? globals.locale : "he";
  return (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) =>
    translate(lang, key, vars);
}

const editPlay: NonNullable<Story["play"]> = async ({ canvasElement, globals }) => {
  const canvas = within(canvasElement);
  const t = localizedLabels(globals);
  await userEvent.click(
    canvas.getByRole("button", { name: t("homeEditContact", { value: phone.value }) }),
  );
  await expect(canvas.getByLabelText(t("phone"), { exact: true })).toHaveFocus();
};
export const OwnerEdit: Story = { ...contactStory, play: editPlay };
export const Add: Story = {
  ...contactStory,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement);
    const t = localizedLabels(globals);
    await userEvent.click(canvas.getByRole("button", { name: t("homeAddContact") }));
    const input = canvas.getByLabelText(t("phone"), { exact: true });
    await userEvent.type(input, "050 123 456");
    await expect(canvas.getByRole("alert")).toHaveTextContent(t("homeInvalidPhone"));
  },
};
export const EditAndSave: Story = {
  ...contactStory,
  play: async (context) => {
    await editPlay(context);
    const canvas = within(context.canvasElement);
    const t = localizedLabels(context.globals);
    const input = canvas.getByLabelText(t("phone"), { exact: true });
    await userEvent.clear(input);
    await userEvent.type(input, "0044 20 7946 0958");
    await userEvent.type(canvas.getByLabelText(t("homeContactLabel")), "Fictional office");
    await userEvent.click(canvas.getByRole("radio", { name: t("vis_project") }));
    await expect(input).toHaveValue("+44 20 7946 0958");
    await userEvent.click(canvas.getByRole("button", { name: t("save") }));
    await expect(await canvas.findByRole("status")).toHaveTextContent(t("homeSaved"));
  },
};
export const EditAndCancel: Story = {
  ...contactStory,
  play: async (context) => {
    await editPlay(context);
    const canvas = within(context.canvasElement);
    const t = localizedLabels(context.globals);
    await userEvent.type(canvas.getByLabelText(t("homeContactLabel")), "Discard this label");
    canvas.getByRole("button", { name: t("cancel") }).focus();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.queryByText("Discard this label")).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: t("homeEditContact", { value: phone.value }) }),
    ).toHaveFocus();
  },
};
const attemptSave: NonNullable<Story["play"]> = async (context) => {
  await editPlay(context);
  const canvas = within(context.canvasElement);
  const t = localizedLabels(context.globals);
  await userEvent.type(canvas.getByLabelText(t("homeContactLabel")), "Fictional draft");
  await userEvent.click(canvas.getByRole("button", { name: t("save") }));
};
export const Saving: Story = {
  ...contactStory,
  render: (args) => <ContactFixture {...args} mode="saving" />,
  play: attemptSave,
};
export const Conflict: Story = {
  ...contactStory,
  render: (args) => <ContactFixture {...args} mode="conflict" />,
  play: attemptSave,
};

export const BulkEdit: Story = {
  globals: { locale: "he" },
  render: () => (
    <div className="mx-auto w-full max-w-[280px]">
      <ContactEditorForm
        contacts={[...meta.args.data.ownContacts, email]}
        busy={false}
        error={null}
        backHref="/household/fictional-home"
        onSave={async () => {}}
        onRefresh={meta.args.onRefresh}
        onClearError={meta.args.onRefresh}
      />
    </div>
  ),
  play: async ({ canvasElement, globals }) => {
    const lang = globals.locale === "en" ? "en" : "he";
    const [firstCard] = within(canvasElement).getAllByRole("group", {
      name: translate(lang, "homeContactEditor"),
    });
    const card = within(firstCard);
    const remove = card.getByRole("button", {
      name: translate(lang, "homeDeleteContact", { value: meta.args.data.ownContacts[0].value }),
    });
    const action = remove.getBoundingClientRect();
    const bounds = firstCard.getBoundingClientRect();
    const fields = card.getByRole("combobox").getBoundingClientRect();
    await expect(action.bottom).toBeLessThan(fields.top);
    await expect(action.left).toBeGreaterThanOrEqual(bounds.left);
    await expect(action.right).toBeLessThanOrEqual(bounds.right);
    const middle = bounds.left + bounds.width / 2;
    if (lang === "he") await expect(action.right).toBeLessThan(middle);
    else await expect(action.left).toBeGreaterThan(middle);
  },
};

export const BulkEditLtr: Story = { ...BulkEdit, globals: { locale: "en" } };
