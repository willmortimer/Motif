# Reconstruction fixtures

Synthetic rasters with known ground truth for `reference.trace` regularized fitting.

| File | Description |
| --- | --- |
| `circle.png` / `circle.truth.json` | Filled circle; recover radius within **2%**. |
| `sectors6.png` / `sectors6.truth.json` | Six annular wedges; recover **sectorCount** exactly. |
| `sectors6_noisy.png` / `sectors6_noisy.truth.json` | Corrupted copy; expect **≥2** candidates and never `certainty: exact`. |
| `bars.png` / `bars.truth.json` | Two separated horizontal bars. Winning composition is polygons, not a seal. |

Truth JSON fields: `center`, `radius`, optional `sectorCount` / `innerRadius` / `sectorAngle`.
