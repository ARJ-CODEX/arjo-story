# Changelog

Official downloads: https://github.com/ARJ-CODEX/arjo-story/releases

All notable changes to ARJO Story are recorded here. By A.R.J.

## [1.0.6] - 2026-12-27

- Removed the "By A.R.J" text from the app interface; the A.R.J link icons and © A.R.J remain. No Pro checkout is configured in this release, and no payment is taken in the app; to support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.

## [1.0.5] - 2026-12-26

- Added the A.R.J link icons (GitHub, apps home, and coffee donate) in the app. No Pro checkout is configured in this release, and no payment is taken in the app; to support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.

## [1.0.4] - 2026-12-22

- Android 15 safe area: the app now pads its content by the status bar, navigation bar, display cutout, and keyboard insets, so the top bar and bottom menu are no longer hidden under the system bars on edge-to-edge devices.

- The resize and rotate handles are easier to touch: their hit area
  is now at least a 44 px touch target at the size the canvas is
  displayed, while the drawn handles stay the same size.
- Photo memory is bounded: decoded photos share a total budget and
  are downscaled to fit it, so a design with sixty photo layers no
  longer holds every photo at full size. A photo whose dimensions
  are too large to open safely is refused with a clear message
  instead of being decoded, including when importing a photo file.
- The Windows app now loads its bundled page from inside the
  packaged app archive, where the packaged assets actually are,
  instead of looking in the parent folder.
- A design now has a 7 MB total limit covering the background photo
  and every photo layer. Adding or duplicating a photo past the limit
  is refused with a clear message, importing an over-limit draft
  removes the extra photos only after the preview says so, and every
  exported draft file stays small enough to import again.
- Export and sharing now load each distinct photo once, so a design
  that reuses one photo as the background and in several layers no
  longer stalls or stops as if a photo had failed. The image cache
  holds a full design of sixty photo layers plus the background, so
  no photo is evicted from the design being drawn or exported.
- Saving a draft re-reads the stored draft list when a confirmation
  is answered, so drafts added, edited, or deleted in another tab
  while the dialog was open are kept instead of being overwritten
  or brought back. Removing the oldest draft at the forty-draft
  limit always asks about the exact draft that will be removed,
  including when restoring a deleted draft with Undo.
- Android Back in the Capacitor build now follows the same path as
  every other shell: it closes the exit dialog, guide, or modal
  first, then the open panel, and only then asks Stay or Exit.
- A saved format name that is not a real format (including names
  inherited from JavaScript objects) can no longer produce a design
  with an undefined size; it falls back to Story, and importing such
  a draft file is rejected.

- Android export now saves for real: image and draft export use the system
  save dialog in the native Android shell (new in-repo `android/` shell with
  a save bridge), or Capacitor Filesystem + Share in the Capacitor build.
  Success is reported only after the file is written; cancelling or a
  failed save is reported honestly instead of a false success message.
  Share cancellation is reported too, and a second save cannot start while
  one is already open.
- `locale-en.js` is now included in the Android staging list, the Windows
  package file list, and the service worker cache (cache bumped), so
  English digits are forced in packaged builds as well.
- Committed `package-lock.json` for the root, `mobile/`, and `desktop/`
  packages; CI and build workflows install with `npm ci`, and the browser
  interaction checks now run in CI. `.gitignore` covers build output,
  signing material, and secret files while keeping lockfiles committed.
- License activation/removal messages now follow the real storage result.
  Modals trap Tab focus and return focus to the opener. The undo history
  redo stack is byte-budgeted like the undo stack.
- Text and Layers controls stay bound to the live layer after slider,
  color, and text edits, so repeated edits keep working and Bring
  forward moves the selected layer. Windows export uses the system save
  dialog and reports success only after the file is written; the
  Capacitor share sheet reports that the file was handed to the chosen
  app. Backup messages follow the real storage result, including the
  multi-tab backup and unreadable-data copy.
- The native Android shell in `android/` now builds from this repository
  with `python3 android/build.py`: it stages the runtime assets, dexes
  every compiled class, and verifies the APK. It produces an unsigned
  APK by default and a signed release APK when a keystore is provided
  through environment variables.

## [1.0.3] - 2026-12-17

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.

## 1.0.2 — 2026-12-16

- Completeness audit: planned Pro features are labeled planned in the app, Android hardware Back closes the open panel before exiting, the Android setup script stages web code before creating the native project, and Android/Windows build workflows were added.

- Added a prominent Download section near the top of the README and guide with the current release version, honest platform availability, official GitHub Releases link, install steps, checksum guidance, signing status, and changelog link.

- Added an opt-in contributor-credit policy for verified bug reporters, with consent, privacy, and anti-spam safeguards.
- Multi-tab safety: a design saved in another tab is adopted when this tab
  has no unsaved edits, or kept as the automatic backup with a warning when
  it does. Keeping both drafts at the forty-draft limit now asks before
  removing the oldest draft. Typing a design name autosaves. The top bar
  wraps instead of overflowing at large font sizes, menu and label text is
  larger, and range sliders have full-size touch targets. CI checks added.

## 1.0.1

- Fixed photo layers rendering offset from their frame.
- Storage failures are now visible in the status line, throttled, and a
  failed "save draft first" no longer discards the current design.
- Replacing a design keeps an automatic backup in Drafts with restore;
  draft overwrite and the forty-draft limit ask first; deleting a draft
  or layer offers Undo.
- Draft import strictly validates files and shows a preview before
  replacing anything; unreadable saved data is preserved, not deleted.
- Export and sharing preload photos and stop instead of producing an
  incomplete image; photo import honors orientation and keeps PNG
  transparency when practical.
- Long words wrap inside text layers; the safe-zone label is never
  clipped; undo history is memory-budgeted for photo-heavy designs.
- Service worker cache updated with an offline navigation fallback;
  Android and Windows packaging include the service worker.

## 1.0.0

- Story, square, portrait, and wide formats with exact-size export.
- Eight editable templates, gradients, colors, and photo backgrounds.
- Text layers with offline fonts, outline, shadow, and spacing controls.
- Twelve drawn stickers and shapes, photo layers, filters, and effects.
- Drag, resize, and rotate handles; layer ordering, duplicate, and delete.
- Safe-zone guide, undo and redo, named drafts, and draft file import/export.
- PNG and JPG watermark-free export and system sharing where supported.
- Complete in-app guide, Pro and license architecture, offline support.
- Android packaging with Capacitor and Windows packaging with Electron.
- Distinct ARJO icon in all required sizes, including a Windows icon file.
