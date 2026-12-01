import { EmptyState, Layout } from "../components/Layout.tsx";
import type { GalleryIdentity } from "../types.ts";

interface ExportProfileEntry {
  identityId: string;
  identityTitle: string;
  profile: string;
  target: string;
}

function collectExportProfiles(
  identities: readonly GalleryIdentity[],
): ExportProfileEntry[] {
  const entries: ExportProfileEntry[] = [];

  for (const identity of identities) {
    for (const [profile, target] of Object.entries(identity.exportProfiles)) {
      entries.push({
        identityId: identity.id,
        identityTitle: identity.title,
        profile,
        target,
      });
    }
  }

  return entries.sort((left, right) =>
    `${left.identityId}:${left.profile}`.localeCompare(
      `${right.identityId}:${right.profile}`,
    ),
  );
}

interface ExportsPageProps {
  identities: readonly GalleryIdentity[];
}

export function ExportsPage({ identities }: ExportsPageProps) {
  const profiles = collectExportProfiles(identities);

  return (
    <Layout
      title="Exports"
      subtitle="Export profiles declared on project identity modules"
      breadcrumbs={[{ label: "Exports" }]}
    >
      {profiles.length === 0 ? (
        <EmptyState message="No identity export profiles in this project." />
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0">
          {profiles.map((entry) => (
            <li
              key={`${entry.identityId}-${entry.profile}`}
              className="rounded-[14px] border border-line bg-surface px-4 py-3"
            >
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <strong className="font-display text-[0.95rem] tracking-tight">
                  {entry.profile}
                </strong>
                <span className="font-mono text-[0.78rem] text-paper-muted">
                  {entry.identityId}
                </span>
              </div>
              <p className="m-0 font-mono text-[0.8rem] text-paper-faint">
                {entry.target}
              </p>
              <span className="mt-1 block text-[0.75rem] text-paper-muted">
                {entry.identityTitle}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}