# Lessons Learned

Recorded during ARJO Story development for reuse in later ARJO
apps. By A.R.J.

## Product

- Watermarks, forced subscriptions, and blurry exports are the most repeated
  complaints in this category. Free, exact-size, watermark-free export is a
  genuine differentiator, not a slogan.
- A safe-zone guide is cheap to build and prevents the most common posting
  mistake: headlines hidden under story interface elements.
- Templates must stay fully editable. A locked template reads as a paywall.

## Engineering

- Cache the rendered background (color, gradient, photo, filter, effect) on
  an offscreen canvas. Dragging layers then stays smooth even with a full
  1080 × 1920 background.
- Store layer positions as proportions of the canvas and sizes in design
  pixels. Format switching then needs no coordinate conversion.
- Downscale imported photos to a maximum side of 1440 px before storing.
  Drafts stay within device storage limits and export quality is preserved.
- Snapshot-based undo with a fifty-step cap is simple and reliable. Capture
  the snapshot at the start of a slider or drag gesture, not on every input
  event, so one gesture equals one undo step.
- Validate every stored and imported design through one sanitizer. Hostile
  draft files, oversized images, and injected markup must never reach the
  canvas or the DOM. Render user text with textContent and canvas text only.
- The service worker must tolerate a missing icon or asset. Cache assets
  individually so one failure cannot break offline installation.
- Keep the desktop renderer sandboxed with context isolation and expose no
  Node or raw IPC surface when the app does not need it.

## Design

- Bold glossy red must dominate ARJO surfaces, with black as the base and
  gold reserved for emphasis, handles, and selection.
- Selection handles need generous hit areas (at least 44 px on screen) even
  when the drawn handle is smaller.
- A distinct menu shape (a vertical story strip with perforations) gives the
  app its own character without hiding any essential control.
- Icons must be checked at 32 px and under circle, squircle, and
  rounded-square masks before release. Meaningful artwork belongs inside the
  safe zone with deliberate padding.

## Verification pass (1.0.1)

- A cover-fit helper that assumes a top-left origin breaks inside a
  center-translated layer: only one quadrant of the photo was visible.
  Pass the origin explicitly and pixel-test photo layers.
- "Save first, then discard" must check the save result. Proceeding after
  a quota failure destroys the only copy.
- A permissive sanitizer is not import validation: `{}` sanitized into an
  empty design. Imports need a strict shape check plus a preview.
- Same-name draft saves and list caps must ask, never silently overwrite
  or drop the oldest entry.
- Corrupt stored JSON must be preserved under a backup key before any
  later save overwrites it.
- Snapshot undo needs a byte budget, not only a step count, when designs
  embed photos.

## Contributor credit policy

- Verified bug reporters may opt in to public credit by chosen display name and GitHub profile.
- Never publish contributor credit without both verification and explicit consent; anonymous and pseudonymous reporting must remain available.
- Keep private data, secrets, and sensitive security details out of public reports and contributor entries.
- Credit is recognition only and does not change A.R.J ownership, copyright, licensing, payment, or decision authority.
