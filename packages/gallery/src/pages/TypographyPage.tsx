import { useEffect, useState } from "react";

import { EmptyState, Layout } from "../components/Layout.tsx";
import { renderSvgUrl } from "../api.ts";
import { designPath } from "../router.ts";
import {
  extractGlyphPathOutlines,
  listTypeSpecimens,
  type DesignTypeSpecimen,
  type FontTypeSpecimen,
  type GlyphPathOutline,
} from "../type-specimens.ts";
import type { GalleryDesign, GalleryFont, GalleryIdentity } from "../types.ts";

interface TypographyPageProps {
  designs: readonly GalleryDesign[];
  identities: readonly GalleryIdentity[];
  fonts: readonly GalleryFont[];
}

interface WordmarkSpecimenBlockProps {
  specimen: DesignTypeSpecimen;
  designSourcePath?: string | undefined;
}

function WordmarkSpecimenBlock({
  specimen,
  designSourcePath,
}: WordmarkSpecimenBlockProps) {
  const svgUrl = renderSvgUrl(specimen.designId, specimen.variantId);
  const [outlines, setOutlines] = useState<readonly GlyphPathOutline[] | null>(
    null,
  );
  const [fetchFailed, setFetchFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setOutlines(null);
    setFetchFailed(false);

    void (async () => {
      try {
        const response = await fetch(svgUrl);
        if (!response.ok) {
          throw new Error(String(response.status));
        }
        const svgText = await response.text();
        if (cancelled) {
          return;
        }
        setOutlines(extractGlyphPathOutlines(svgText));
      } catch {
        if (!cancelled) {
          setFetchFailed(true);
          setOutlines([]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [svgUrl]);

  const meta = `${specimen.identityId} · ${specimen.role}`;
  const failureSourcePath = designSourcePath ?? svgUrl;

  return (
    <article
      data-testid="type-specimen"
      className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface"
    >
      <div className="checkerboard flex min-h-[240px] items-center justify-center p-8">
        <img
          src={svgUrl}
          alt={specimen.title}
          className="max-h-[280px] max-w-full object-contain"
        />
      </div>
      <div className="flex flex-col gap-4 border-t border-line px-4 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="m-0 font-display text-lg tracking-tight">
              {specimen.title}
            </h3>
            <p className="m-0 mt-1 text-[0.85rem] text-paper-muted">{meta}</p>
          </div>
          <a
            href={designPath(specimen.designId)}
            className="font-mono text-[0.78rem] text-accent-text hover:underline"
          >
            {specimen.designId}/{specimen.variantId}
          </a>
        </div>

        <section aria-labelledby={`${specimen.designId}-outlines-heading`}>
          <h4
            id={`${specimen.designId}-outlines-heading`}
            className="m-0 mb-2 text-[0.72rem] font-semibold tracking-[0.12em] text-paper-faint uppercase"
          >
            Glyph outlines
          </h4>
          {fetchFailed ? (
            <p className="m-0 mb-2 font-mono text-[0.75rem] text-paper-muted">
              {failureSourcePath}
            </p>
          ) : null}
          {outlines === null ? (
            <p className="m-0 text-[0.85rem] text-paper-muted">
              Loading outline structure…
            </p>
          ) : outlines.length === 0 ? (
            <p className="m-0 text-[0.85rem] text-paper-muted">
              No path outlines in this wordmark.
            </p>
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0">
              {outlines.map((outline) => (
                <li
                  key={outline.index}
                  className="rounded-[10px] border border-line bg-ink-raised px-3 py-2"
                >
                  <span className="block text-[0.78rem] font-semibold text-paper-muted">
                    Path {outline.index + 1}
                  </span>
                  <dl className="m-0 mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-[0.75rem]">
                    {Object.entries(outline.commandCounts).map(([cmd, count]) => (
                      <div key={cmd} className="contents">
                        <dt className="text-paper-faint">{cmd}</dt>
                        <dd className="m-0">{count}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </article>
  );
}

export function TypographyPage({ designs, identities, fonts }: TypographyPageProps) {
  const specimens = listTypeSpecimens(identities, designs, fonts);
  const designSpecimens = specimens.filter(
    (entry): entry is DesignTypeSpecimen => entry.kind === "design",
  );
  const fontSpecimens = specimens.filter(
    (entry): entry is FontTypeSpecimen => entry.kind === "font",
  );

  const designById = new Map(designs.map((design) => [design.id, design]));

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
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {designSpecimens.map((specimen) => (
                  <WordmarkSpecimenBlock
                    key={`${specimen.identityId}-${specimen.role}`}
                    specimen={specimen}
                    designSourcePath={designById.get(specimen.designId)?.sourcePath}
                  />
                ))}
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
                    <dl className="m-0 mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.78rem]">
                      <div className="contents">
                        <dt className="text-paper-faint">Source</dt>
                        <dd className="m-0 truncate font-mono text-paper-muted">
                          {font.source}
                        </dd>
                      </div>
                      <div className="contents">
                        <dt className="text-paper-faint">Weight</dt>
                        <dd className="m-0 font-mono text-paper-muted">
                          {font.weight !== undefined ? String(font.weight) : "—"}
                        </dd>
                      </div>
                      <div className="contents">
                        <dt className="text-paper-faint">Style</dt>
                        <dd className="m-0 font-mono text-paper-muted">
                          {font.style ?? "—"}
                        </dd>
                      </div>
                    </dl>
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