import { EmptyState, Layout } from "../components/Layout.tsx";
import type { GalleryIdentity } from "../types.ts";

interface IdentityPageProps {
  identities: readonly GalleryIdentity[];
}

export function IdentityPage({ identities }: IdentityPageProps) {
  return (
    <Layout
      title="Identity"
      subtitle="Brand identities and mark selectors discovered in this project"
      breadcrumbs={[{ label: "Identity" }]}
    >
      {identities.length === 0 ? (
        <EmptyState message="No identities in this project." />
      ) : (
        <ul className="m-0 grid list-none gap-4 p-0">
          {identities.map((identity) => (
            <li
              key={identity.id}
              className="rounded-[14px] border border-line bg-surface px-4 py-4"
            >
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <strong className="font-display text-lg tracking-tight">
                  {identity.title}
                </strong>
                <span className="font-mono text-[0.8rem] text-paper-muted">
                  {identity.id}
                </span>
              </div>
              <p className="m-0 mb-3 font-mono text-[0.78rem] text-paper-faint">
                {identity.sourcePath}
              </p>
              {Object.keys(identity.marks).length === 0 ? (
                <p className="m-0 text-[0.875rem] text-paper-muted">
                  No mark selectors defined.
                </p>
              ) : (
                <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[0.875rem]">
                  {Object.entries(identity.marks).map(([role, selector]) => (
                    <div key={role} className="contents">
                      <dt className="text-paper-muted">{role}</dt>
                      <dd className="m-0 font-mono">{selector}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}