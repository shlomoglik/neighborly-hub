import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ContactCard } from "./ContactCard";

const meta = {
  title: "Features/Community/ContactCard",
  component: ContactCard,
  args: {
    contact: {
      kind: "phone",
      value: "+44 (20) 7946-0958",
      label: "Fictional office",
      visibility: "building",
    },
  },
} satisfies Meta<typeof ContactCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const MemberPhone: Story = {};
export const LegacyPhone: Story = {
  args: { contact: { kind: "phone", value: "12345", label: "Legacy contact" } },
};
export const LongEmail: Story = {
  globals: { locale: "ru" },
  render: (args) => (
    <div className="max-w-[248px]">
      <ContactCard {...args} />
    </div>
  ),
  args: {
    contact: {
      kind: "email",
      value: "an-unusually-long-contact-address@an-unusually-long-domain.example.test",
      label: "Очень длинная подпись электронной почты",
      visibility: "complex",
    },
  },
};
