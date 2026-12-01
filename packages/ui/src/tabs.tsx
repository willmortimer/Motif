import type { ComponentProps } from "react";
import { Tabs as BaseTabs } from "@base-ui/react/tabs";

export const Tabs = {
  Root: BaseTabs.Root,
  List: function TabsList({
    className,
    ...props
  }: ComponentProps<typeof BaseTabs.List>) {
    return (
      <BaseTabs.List
        className={[
          "inline-flex overflow-hidden rounded-full border border-line-strong bg-ink-raised p-0",
          typeof className === "string" ? className : "",
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      />
    );
  },
  Tab: function TabsTab({
    className,
    ...props
  }: ComponentProps<typeof BaseTabs.Tab>) {
    return (
      <BaseTabs.Tab
        className={[
          "border-0 bg-transparent px-3 py-1.5 font-[inherit] text-sm text-paper data-active:bg-accent data-active:text-ink",
          typeof className === "string" ? className : "",
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      />
    );
  },
  Panel: BaseTabs.Panel,
  Indicator: BaseTabs.Indicator,
};
