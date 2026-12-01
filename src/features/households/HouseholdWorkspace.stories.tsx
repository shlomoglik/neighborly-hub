import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { translate } from "@/lib/i18n/dictionary";
import { HouseholdWorkspace } from "./HouseholdWorkspace";
import { ContactEditorForm } from "./HouseholdContactEditor";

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
export const Conflict: Story = { args: { error: "STALE_HOUSEHOLD" } };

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

const longEmail = "a.very.long.contact.address.for.this.example@neighborhood.example.test";
const longContact = {
  id: "00000000-0000-4000-8000-000000000002",
  kind: "email",
  value: longEmail,
  label: "A long label for this fictional contact",
  visibility: "project",
} as const;

export const LongContactOnMobile: Story = {
  args: {
    data: {
      ...meta.args.data,
      ownContacts: [...meta.args.data.ownContacts, longContact],
    },
  },
  render: (args) => (
    <div className="mx-auto w-full max-w-[280px]">
      <HouseholdWorkspace {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const address = canvas.getByRole("button", { name: longEmail });
    await expect(address.scrollWidth).toBeGreaterThan(address.clientWidth);
    await userEvent.click(address);
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("tooltip"),
    ).toHaveTextContent(longEmail);
  },
};

export const LongContactOnMobileLtr: Story = { ...LongContactOnMobile, globals: { locale: "en" } };

export const BulkEdit: Story = {
  globals: { locale: "he" },
  render: () => (
    <div className="mx-auto w-full max-w-[280px]">
      <ContactEditorForm
        contacts={[...meta.args.data.ownContacts, longContact]}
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
