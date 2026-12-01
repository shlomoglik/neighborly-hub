"use client";

import { useState, type ComponentProps } from "react";
import { normalizeContactPhone } from "@/lib/phone";
import { Input } from "../ui/input";

type PhoneInputProps = Omit<
  ComponentProps<typeof Input>,
  "type" | "dir" | "inputMode" | "autoComplete" | "value" | "onChange"
> & {
  value: string;
  onValueChange: (value: string) => void;
};

export function PhoneInput({ value, onValueChange, onFocus, onBlur, ...props }: PhoneInputProps) {
  const [focused, setFocused] = useState(false);
  const display = focused ? value : (normalizeContactPhone(value)?.display ?? value);
  return (
    <Input
      {...props}
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      dir="ltr"
      value={display}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      onChange={(event) => onValueChange(event.currentTarget.value)}
    />
  );
}
