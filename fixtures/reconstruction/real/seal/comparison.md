# Seal comparison

The segmentation mask shows two rings, a hexagon, and a top notch. It also keeps stamp scatter.

`faithful.svg` is a 1.5 MB trace of that scatter and the paper grain. Rejected: it is not a mark that can be edited or exported.

`regularized.svg` keeps the nine largest fitted paths. They are still speckles (`selectionLoss` 207, certainty `tolerance`, 460 contours). Rejected.

`parametric.design.ts` is the adopted drawing: two circles, one hexagon, one triangle. Accepted because those four parts are the seal. The wobble of the stamp and the grain are not.
