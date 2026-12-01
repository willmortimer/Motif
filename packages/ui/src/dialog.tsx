import type { ComponentProps } from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";

export const Dialog = {
  Root: BaseDialog.Root,
  Trigger: BaseDialog.Trigger,
  Portal: BaseDialog.Portal,
  Backdrop: function DialogBackdrop({
    className,
    ...props
  }: ComponentProps<typeof BaseDialog.Backdrop>) {
    return (
      <BaseDialog.Backdrop
        className={[
          "fixed inset-0 bg-ink/70",
          typeof className === "string" ? className : "",
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      />
    );
  },
  Viewport: BaseDialog.Viewport,
  Popup: function DialogPopup({
    className,
    ...props
  }: ComponentProps<typeof BaseDialog.Popup>) {
    return (
      <BaseDialog.Popup
        className={[
          "fixed left-1/2 top-1/2 w-[min(92vw,28rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-line bg-surface p-5 text-paper shadow-chrome outline-none",
          typeof className === "string" ? className : "",
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      />
    );
  },
  Title: function DialogTitle({
    className,
    ...props
  }: ComponentProps<typeof BaseDialog.Title>) {
    return (
      <BaseDialog.Title
        className={[
          "font-display text-lg font-bold tracking-tight",
          typeof className === "string" ? className : "",
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      />
    );
  },
  Description: function DialogDescription({
    className,
    ...props
  }: ComponentProps<typeof BaseDialog.Description>) {
    return (
      <BaseDialog.Description
        className={[
          "mt-2 text-sm text-paper-muted",
          typeof className === "string" ? className : "",
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      />
    );
  },
  Close: BaseDialog.Close,
};
