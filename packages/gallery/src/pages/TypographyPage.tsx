import { DesignCard, EmptyState, Layout } from "../components/Layout.tsx";
import { renderSvgUrl } from "../api.ts";
import { designPath } from "../router.ts";
import { listTypeSpecimens, type DesignTypeSpecimen } from "../type-specimens.ts";
import type { GalleryDesign, GalleryFont, GalleryIdentity } from "../types.ts";

interface TypographyPageProps {
  designs: readonly GalleryDesign[];
  identities: readonly GalleryIdentity[];
  fonts: readonly GalleryFont[];
}

export function TypographyPage({ designs, identities, fonts }: TypographyPageProps) {
  const specimens = listTypeSpecimens(identities, designs, fonts);
  const designSpecimens = specimens.filter(
    (entry): entry is DesignTypeSpecimen => entry.kind === "design",
  );
  const fontSpecimens = specimens.filter((entry) => entry.kind === "font");

  return (
    <Layout
      title="Typography"
      subtitle="Wordmarks from identity definitions and fonts registered in motif.config"
      breadcrumbs={[{ label: "Typography" }]}
    >
      {specimens.length === 0 ? (
        <EmptyState message="No wordmarks or registered fonts in this project." />
      ) : (
        <div className="flex flex-col gap-8">
          {designSpecimens.length > 0 ? (
            <section>
              <h2 className="m-0 mb-3 font-display text-lg tracking-tight">
                Wordmarks
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {designSpecimens.map((specimen) => {
                  const previewSrc = renderSvgUrl(specimen.designId, specimen.variantId);
                  const meta = `${specimen.identityId} · ${specimen.role}`;
                  return (
                    <DesignCard
                      key={`${specimen.identityId}-${specimen.role}`}
                      href={designPath(specimen.designId)}
                      title={specimen.title}
                      meta={meta}
                      previewSrc={previewSrc}
                      previewAlt={specimen.title}
                    />
                  );
                })}
              </div>
            </section>
          ) : null}
          {fontSpecimens.length > 0 ? (
            <section>
              <h2 className="m-0 mb-3 font-display text-lg tracking-tight">
                Registered fonts
              </h2>
              <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
                {fontSpecimens.map((font) => (
                  <li
                    key={font.family}
                    className="rounded-[14px] border border-line bg-surface px-4 py-3"
                  >
                    <strong className="block text-[0.9rem]">{font.family}</strong>
                    <span className="block truncate font-mono text-[0.78rem] text-paper-muted">
                      {font.source}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </Layout>
  );
}