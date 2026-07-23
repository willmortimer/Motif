import type { ComponentChildren } from "preact";

import { PageHeader } from "./AppShell.tsx";

interface LayoutProps {
  title: string;
  subtitle?: string | undefined;
  breadcrumbs?: Array<{ label: string; href?: string }> | undefined;
  children: ComponentChildren;
  controls?: ComponentChildren;
}

export function Layout({
  title,
  subtitle,
  breadcrumbs,
  children,
  controls,
}: LayoutProps) {
  return (
    <div class="page">
      <PageHeader
        title={title}
        {...(subtitle !== undefined ? { subtitle } : {})}
        {...(breadcrumbs !== undefined ? { breadcrumbs } : {})}
        {...(controls !== undefined ? { controls } : {})}
      />
      <main class="page-main">{children}</main>
    </div>
  );
}

export {
  DesignCard,
  EmptyState,
  ErrorState,
} from "./AppShell.tsx";
