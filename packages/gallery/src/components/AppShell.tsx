import type { ComponentChildren } from "preact";

export type GalleryNavId = "designs" | "boards" | "compare";

interface AppShellProps {
  active: GalleryNavId;
  projectRoot: string;
  designCount: number;
  boardCount: number;
  children: ComponentChildren;
  /** When true, skip chrome (capture /render surfaces). */
  bare?: boolean;
}

const NAV: Array<{ id: GalleryNavId; label: string; href: string }> = [
  { id: "designs", label: "Designs", href: "/" },
  { id: "boards", label: "Boards", href: "/boards" },
  { id: "compare", label: "Compare", href: "/compare" },
];

export function AppShell({
  active,
  projectRoot,
  designCount,
  boardCount,
  children,
  bare = false,
}: AppShellProps) {
  if (bare) {
    return <>{children}</>;
  }

  const projectLabel =
    projectRoot.split(/[/\\]/).filter(Boolean).at(-1) ?? projectRoot;

  return (
    <div class="app-shell">
      <aside class="app-rail" aria-label="Gallery navigation">
        <a class="rail-brand" href="/">
          <span class="rail-mark" aria-hidden="true" />
          <span class="rail-brand-text">
            <span class="rail-product">Motif</span>
            <span class="rail-product-sub">Gallery</span>
          </span>
        </a>

        <nav class="rail-nav">
          {NAV.map((item) => (
            <a
              key={item.id}
              class={`rail-link${active === item.id ? " is-active" : ""}`}
              href={item.href}
              aria-current={active === item.id ? "page" : undefined}
            >
              <span class="rail-link-label">{item.label}</span>
              {item.id === "designs" ? (
                <span class="rail-count">{designCount}</span>
              ) : null}
              {item.id === "boards" ? (
                <span class="rail-count">{boardCount}</span>
              ) : null}
            </a>
          ))}
        </nav>

        <div class="rail-footer">
          <p class="rail-project-label">Project</p>
          <p class="rail-project-name" title={projectRoot}>
            {projectLabel}
          </p>
        </div>
      </aside>

      <div class="app-stage">{children}</div>
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  subtitle?: string | undefined;
  breadcrumbs?: Array<{ label: string; href?: string }> | undefined;
  controls?: ComponentChildren;
}

export function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  controls,
}: PageHeaderProps) {
  return (
    <header class="page-header">
      <div class="page-header-copy">
        {breadcrumbs && breadcrumbs.length > 0 ? (
          <nav class="breadcrumbs" aria-label="Breadcrumb">
            {breadcrumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`} class="breadcrumb">
                {index > 0 ? (
                  <span class="breadcrumb-sep" aria-hidden="true">
                    /
                  </span>
                ) : null}
                {crumb.href ? (
                  <a href={crumb.href}>{crumb.label}</a>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        ) : null}
        <h1 class="page-title">{title}</h1>
        {subtitle ? <p class="page-subtitle">{subtitle}</p> : null}
      </div>
      {controls ? <div class="page-controls">{controls}</div> : null}
    </header>
  );
}

interface DesignCardProps {
  href: string;
  title: string;
  meta: string;
  previewSrc?: string | undefined;
  previewAlt?: string | undefined;
  badge?: string | undefined;
}

export function DesignCard({
  href,
  title,
  meta,
  previewSrc,
  previewAlt,
  badge,
}: DesignCardProps) {
  return (
    <a class="design-card" href={href}>
      <div class="design-card-preview checkerboard">
        {previewSrc ? (
          <img
            src={previewSrc}
            alt={previewAlt ?? title}
            class="design-card-image"
          />
        ) : (
          <span class="design-card-placeholder">No preview</span>
        )}
      </div>
      <div class="design-card-body">
        <div class="design-card-title-row">
          <strong>{title}</strong>
          {badge ? <span class="badge">{badge}</span> : null}
        </div>
        <span class="design-card-meta">{meta}</span>
      </div>
    </a>
  );
}

export function EmptyState({ message }: { message: string }) {
  return <p class="empty">{message}</p>;
}

export function ErrorState({ message }: { message: string }) {
  return <p class="error">{message}</p>;
}
