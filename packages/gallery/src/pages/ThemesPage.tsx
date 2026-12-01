import { looksLikeCssColor } from "../css-color.ts";
import { EmptyState, Layout } from "../components/Layout.tsx";
import type { GalleryIdentity } from "../types.ts";

interface ThemeSwatch {
  identityId: string;
  identityTitle: string;
  token: string;
  color: string;
}

function brandTokenName(role: string): string {
  return `--brand-${role}`;
}

function collectThemeSwatches(identities: readonly GalleryIdentity[]): ThemeSwatch[] {
  const swatches: ThemeSwatch[] = [];

  for (const identity of identities) {
    for (const [role, value] of Object.entries(identity.contexts)) {
      if (!looksLikeCssColor(value)) {
        continue;
      }
      swatches.push({
        identityId: identity.id,
        identityTitle: identity.title,
        token: brandTokenName(role),
        color: value.trim(),
      });
    }
  }

  return swatches.sort((left, right) =>
    `${left.identityId}:${left.token}`.localeCompare(`${right.identityId}:${right.token}`),
  );
}

interface ThemesPageProps {
  identities: readonly GalleryIdentity[];
}

export function ThemesPage({ identities }: ThemesPageProps) {
  const swatches = collectThemeSwatches(identities);

  return (
    <Layout
      title="Themes"
      subtitle="Palette and context colors from project identities"
      breadcrumbs={[{ label: "Themes" }]}
    >
      {swatches.length === 0 ? (
        <EmptyState message="No theme colors in this project." />
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {swatches.map((entry) => (
            <li
              key={`${entry.identityId}-${entry.token}`}
              className="flex items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3"
            >
              <span
                className="size-10 shrink-0 rounded-lg border border-line shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
                style={{ backgroundColor: `var(${entry.token}, ${entry.color})` }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <strong className="block font-mono text-[0.85rem]">{entry.token}</strong>
                <span className="block truncate font-mono text-[0.78rem] text-paper-muted">
                  {entry.color}
                </span>
                <span className="block text-[0.75rem] text-paper-faint">
                  {entry.identityTitle}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}