import type { ComponentProps } from "react";
import { Button as BaseButton } from "@base-ui/react/button";

export type ButtonProps = ComponentProps<typeof BaseButton>;

const toneClass = {
  default:
    "border-line bg-ink-raised text-paper hover:border-accent hover:bg-accent-soft",
  accent: "border-transparent bg-accent text-ink hover:brightness-110",
  ghost: "border-transparent bg-transparent text-paper-muted hover:bg-white/5",
} as const;

export function Button({
  className,
  tone = "default",
  ...props
}: ButtonProps & { tone?: keyof typeof toneClass }) {
  const merged = [
    "inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-[border-color,background,filter] disabled:opacity-50",
    toneClass[tone],
    typeof className === "string" ? className : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  return <BaseButton className={merged} {...props} />;
}
