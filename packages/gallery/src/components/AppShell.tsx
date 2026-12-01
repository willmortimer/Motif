import type { ReactNode } from "react";
import {
  Activity,
  BookMarked,
  Columns2,
  Download,
  Fingerprint,
  LayoutGrid,
  Palette,
  PanelsTopLeft,
  Settings,
  Type,
} from "lucide-react";
import { Link } from "@tanstack/react-router";

export type GalleryNavId =
  | "designs"
  | "boards"
  | "compare"
  | "references"
  | "identity"
  | "themes"
  | "typography"
  | "exports"
  | "activity"
  | "settings";

interface AppShellProps {
  active: GalleryNavId;
  projectRoot: string;
  designCount: number;
  boardCount: number;
  children: ReactNode;
  /** When true, skip chrome (capture /render surfaces). */
  bare?: boolean;
}

const NAV: Array<{
  id: GalleryNavId;
  label: string;
  to: string;
  icon: typeof LayoutGrid;
}> = [
  { id: "designs", label: "Designs", to: "/", icon: LayoutGrid },
  { id: "boards", label: "Boards", to: "/boards", icon: PanelsTopLeft },
  { id: "compare", label: "Compare", to: "/compare", icon: Columns2 },
  { id: "references", label: "References", to: "/references", icon: BookMarked },
  { id: "identity", label: "Identity", to: "/identity", icon: Fingerprint },
  { id: "themes", label: "Themes", to: "/themes", icon: Palette },
  { id: "typography", label: "Typography", to: "/typography", icon: Type },
  { id: "exports", label: "Exports", to: "/exports", icon: Download },
  { id: "activity", label: "Activity", to: "/activity", icon: Activity },
  { id: "settings", label: "Settings", to: "/settings", icon: Settings },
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
    <div className="grid min-h-screen grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)]">
      <aside
        className="sticky top-0 flex h-auto flex-col gap-7 border-b border-line bg-linear-to-b from-white/[0.03] to-transparent bg-ink px-4 pb-5 pt-[22px] md:h-screen md:border-b-0 md:border-r"
        aria-label="Gallery navigation"
      >
        <Link to="/" className="flex items-center gap-3 px-2 py-1">
          <span
            className="animate-mark-breathe size-7 rounded-lg bg-linear-to-br from-[#4eae9a] via-[#2f6f63] to-[#c48c4e] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]"
            aria-hidden="true"
          />
          <span className="flex flex-col leading-tight">
            <span className="font-display text-[1.15rem] font-bold tracking-tight">
              Motif
            </span>
            <span className="text-[0.72rem] tracking-[0.14em] text-paper-faint uppercase">
              Gallery
            </span>
          </span>
        </Link>

        <nav className="flex flex-row flex-wrap gap-1 md:flex-col">
          {NAV.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <Link
                key={item.id}
                to={item.to}
                aria-current={isActive ? "page" : undefined}
                className={[
                  "flex items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-paper-muted transition-[background,color,transform]",
                  isActive
                    ? "bg-accent-soft text-accent-text shadow-[inset_3px_0_0_var(--color-accent)]"
                    : "hover:bg-white/[0.04] hover:text-paper",
                ].join(" ")}
              >
                <span className="flex items-center gap-2 text-[0.95rem] font-semibold">
                  <Icon className="size-4 opacity-80" aria-hidden="true" />
                  {item.label}
                </span>
                {item.id === "designs" ? (
                  <span
                    className={[
                      "rounded-full bg-white/5 px-2 py-0.5 font-mono text-[0.72rem] text-paper-faint",
                      isActive ? "bg-accent/30 text-accent-text" : "",
                    ].join(" ")}
                  >
                    {designCount}
                  </span>
                ) : null}
                {item.id === "boards" ? (
                  <span
                    className={[
                      "rounded-full bg-white/5 px-2 py-0.5 font-mono text-[0.72rem] text-paper-faint",
                      isActive ? "bg-accent/30 text-accent-text" : "",
                    ].join(" ")}
                  >
                    {boardCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto hidden rounded-xl border border-line bg-ink-raised p-3 md:block">
          <p className="mb-1 text-[0.68rem] tracking-[0.12em] text-paper-faint uppercase">
            Project
          </p>
          <p
            className="truncate font-mono text-[0.82rem] text-paper-muted"
            title={projectRoot}
          >
            {projectLabel}
          </p>
        </div>
      </aside>

      <div className="min-h-screen min-w-0">{children}</div>
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  subtitle?: string | undefined;
  breadcrumbs?: Array<{ label: string; href?: string }> | undefined;
  controls?: ReactNode;
}

export function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  controls,
}: PageHeaderProps) {
  return (
    <header className="mb-7 flex flex-col items-stretch justify-between gap-6 sm:flex-row sm:items-start">
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 ? (
          <nav
            className="mb-2 flex flex-wrap gap-1.5 text-[0.8rem] text-paper-faint"
            aria-label="Breadcrumb"
          >
            {breadcrumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`} className="inline-flex gap-1.5">
                {index > 0 ? (
                  <span className="opacity-60" aria-hidden="true">
                    /
                  </span>
                ) : null}
                {crumb.href ? (
                  <a href={crumb.href} className="hover:text-accent-text">
                    {crumb.label}
                  </a>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        ) : null}
        <h1 className="font-display text-[clamp(1.6rem,2vw,2rem)] font-bold tracking-tight">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-2 max-w-[52ch] text-paper-muted">{subtitle}</p>
        ) : null}
      </div>
      {controls ? (
        <div className="flex flex-col items-stretch gap-3 sm:items-end">
          {controls}
        </div>
      ) : null}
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
    <a
      className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-[border-color,transform,box-shadow,background] hover:-translate-y-0.5 hover:border-line-strong hover:bg-surface-hover hover:shadow-chrome"
      href={href}
    >
      <div className="checkerboard flex min-h-[168px] items-center justify-center p-[18px]">
        {previewSrc ? (
          <img
            src={previewSrc}
            alt={previewAlt ?? title}
            className="max-h-[140px] max-w-full object-contain"
          />
        ) : (
          <span className="text-[0.85rem] text-paper-faint">No preview</span>
        )}
      </div>
      <div className="flex flex-col gap-1 border-t border-line px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <strong>{title}</strong>
          {badge ? (
            <span className="inline-flex items-center rounded-full bg-accent-soft px-2 py-0.5 text-[0.72rem] font-semibold tracking-wide text-accent-text">
              {badge}
            </span>
          ) : null}
        </div>
        <span className="text-[0.85rem] text-paper-muted">{meta}</span>
      </div>
    </a>
  );
}

export function EmptyState({ message }: { message: string }) {
  return <p className="text-paper-muted">{message}</p>;
}

export function ErrorState({ message }: { message: string }) {
  return <p className="text-danger">{message}</p>;
}
