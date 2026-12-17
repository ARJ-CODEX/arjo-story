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

## Back law (2026-12-17)

- Root-exit prompt was missing: Android Back / desktop close exited silently. The shipped Android shell is the manual WebView shell in `native-build/build-android-shells.py`, not Capacitor, so Capacitor `backButton` listeners never fire in the APK; the shell now delegates Back to `window.__arjBack()` and the web layer asks Stay/Exit at root, with stronger wording for unsaved data or running operations. Desktop close asks through `window.__arjRequestExit()`.
- Lesson: verify which native shell actually ships before trusting framework back handlers; test root Back, dirty-form Back, and window close on a real device/desktop before release.

## Permanent-test audit group B (2026-12-17)

- DEFECT FIXED: staged APK launcher artwork filled ~94% of frame and had no round icon; inset to 75%, `ic_launcher_round` + `android:roundIcon` added.
- Verified: export filename sanitises `../../` traversal, draft cap enforced, hostile import rejected.
- Maskable icon regenerated opaque full-bleed (glossy black) with artwork fitted to the 66/108 safe-circle width; previously transparent corners and/or artwork beyond the safe circle (Canvas excepted, see its note).
- Permanent regression tests: `tests/permanent-tests.test.mjs` (CSP/no inline styles, maskable opacity/safe circle, back-law presence, staged-APK dex completeness incl. inner classes + round icon + launcher inset, adversarial core inputs). E1 static/unit; Chromium CSP/overflow/back-dialog checks were E2 in the audit; real-phone install/launch/icon/back remains E4-pending and untested.
- Root Back verified in Chromium: single `__arjBack()` opens Stay/Exit, Back while dialog = Stay (single dialog, no stacking).

## Desktop overflow audit Group 7 (2026-12-17)
- Electron/Xvfb at 800x600, 1024x768, 1280x800, default + 22px root font: #panel slideIn translateX(36px) pushed document scrollWidth to 1060px in a 1024px window, and the "Background" menu label spilled the 104px rail. Fixed in style.css (vertical entry animation, overflow-x:clip, 12px wrapping menu labels); SW cache arjo-story-v5, test pin updated. Re-test passes (118/118 with ARJO Canvas batch), suite 32/32. Real Windows desktop untested.
