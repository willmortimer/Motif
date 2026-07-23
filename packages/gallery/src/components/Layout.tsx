import type { ComponentChildren } from "preact";

interface LayoutProps {
  title: string;
  subtitle?: string;
  children: ComponentChildren;
  controls?: ComponentChildren;
}

export function Layout({ title, subtitle, children, controls }: LayoutProps) {
  return (
    <div class="layout">
      <header class="header">
        <div>
          <p class="eyebrow">Motif Gallery</p>
          <h1>{title}</h1>
          {subtitle ? <p class="subtitle">{subtitle}</p> : null}
        </div>
        {controls ? <div class="header-controls">{controls}</div> : null}
      </header>
      <main class="main">{children}</main>
    </div>
  );
}

interface CardLinkProps {
  href: string;
  title: string;
  meta: string;
}

export function CardLink({ href, title, meta }: CardLinkProps) {
  return (
    <a class="card" href={href}>
      <strong>{title}</strong>
      <span>{meta}</span>
    </a>
  );
}

interface EmptyStateProps {
  message: string;
}

export function EmptyState({ message }: EmptyStateProps) {
  return <p class="empty">{message}</p>;
}

interface ErrorStateProps {
  message: string;
}

export function ErrorState({ message }: ErrorStateProps) {
  return <p class="error">{message}</p>;
}
