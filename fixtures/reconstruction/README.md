# Reconstruction fixtures

Synthetic rasters with known ground truth for `reference.trace` regularized fitting.

| File | Description |
| --- | --- |
| `circle.png` / `circle.truth.json` | Filled circle; recover radius within **2%**. |
| `sectors6.png` / `sectors6.truth.json` | Six annular wedges; recover **sectorCount** exactly. |
| `sectors6_noisy.png` / `sectors6_noisy.truth.json` | Corrupted copy; expect **≥2** candidates and never `certainty: exact`. |
| `bars.png` / `bars.truth.json` | Two separated horizontal bars. Winning composition is polygons, not a seal. |

Truth JSON fields: `center`, `radius`, optional `sectorCount` / `innerRadius` / `sectorAngle`.

## Generated concepts

`real/seal`, `real/architectural`, and `real/organic` are generated rasters, not the synthetic rows above. Each directory keeps the original PNG, the segmentation mask, the faithful trace, the regularized candidate, an agent-authored `parametric.design.ts`, comparison notes, the adopted SVG, the optimized SVG, a 32px preview, and `production/mark.svg`. Accept and reject reasons are in `real/receipt.json`. The regularized fits followed paper grain and were rejected. Do not use `bars.png` or a circle-and-rectangles drawing as a stand-in for this row.
