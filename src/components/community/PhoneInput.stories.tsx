import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { PhoneInput } from "./PhoneInput";

const meta = {
  title: "Features/Community/PhoneInput",
  component: PhoneInput,
  args: { value: "050 123 4567", onValueChange: () => {} },
  render: function PhonePreview(args) {
    const [value, setValue] = useState(args.value);
    return (
      <label className="block max-w-xs space-y-2">
        <span>Phone</span>
        <PhoneInput {...args} value={value} onValueChange={setValue} />
      </label>
    );
  },
} satisfies Meta<typeof PhoneInput>;
export default meta;
type Story = StoryObj<typeof meta>;

export const IsraeliLocal: Story = { globals: { locale: "en" } };
export const International: Story = {
  globals: { locale: "en" },
  args: { value: "0039 (02) 1234-5678" },
};
