import type { ReactNode } from "react";

import { PageHeader } from "./AppShell.tsx";

interface LayoutProps {
  title: string;
  subtitle?: string | undefined;
  breadcrumbs?: Array<{ label: string; href?: string }> | undefined;
  children: ReactNode;
  controls?: ReactNode;
}

export function Layout({
  title,
  subtitle,
  breadcrumbs,
  children,
  controls,
}: LayoutProps) {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-5 pb-8 sm:px-8 sm:py-7 sm:pb-10">
      <PageHeader
        title={title}
        {...(subtitle !== undefined ? { subtitle } : {})}
        {...(breadcrumbs !== undefined ? { breadcrumbs } : {})}
        {...(controls !== undefined ? { controls } : {})}
      />
      <main>{children}</main>
    </div>
  );
}

export {
  DesignCard,
  EmptyState,
  ErrorState,
} from "./AppShell.tsx";
