# Organic comparison

The segmentation mask is one filled ribbon, pointed at both ends, thicker through the middle.

`faithful.svg` traces the grain inside the ribbon. Rejected.

`regularized.svg` is twelve speckles from 1300 contours (`selectionLoss` 584, certainty `tolerance`). Rejected. It does not contain the ribbon.

`parametric.design.ts` is one filled cubic path. Accepted. The adopted curve is smoother and more upright than the raster; the grain and the slight lean are not part of the mark. A circle or a rectangle would not be this mark, so neither was used.
