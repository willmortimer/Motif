import { DesignCard, EmptyState, Layout } from "../components/Layout.tsx";
import { renderSvgUrl } from "../api.ts";
import { designPath } from "../router.ts";
import { isTypeSpecimen } from "../type-specimens.ts";
import type { GalleryDesign } from "../types.ts";

interface TypographyPageProps {
  designs: readonly GalleryDesign[];
}

export function TypographyPage({ designs }: TypographyPageProps) {
  const specimens = designs.filter((design) => isTypeSpecimen(design));

  return (
    <Layout
      title="Typography"
      subtitle="Wordmarks and type specimens linked to design sources"
      breadcrumbs={[{ label: "Typography" }]}
    >
      {specimens.length === 0 ? (
        <EmptyState message="No type specimens in this project." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {specimens.map((design) => {
            const variant = design.variants[0];
            const variantId = variant?.id;
            const previewSrc =
              variantId !== undefined
                ? renderSvgUrl(design.id, variantId)
                : undefined;
            return (
              <DesignCard
                key={design.id}
                href={designPath(design.id)}
                title={design.title}
                meta={design.id}
                {...(previewSrc !== undefined ? { previewSrc } : {})}
                previewAlt={design.title}
              />
            );
          })}
        </div>
      )}
    </Layout>
  );
}