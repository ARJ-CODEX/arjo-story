# Changelog

Official downloads: https://github.com/ARJ-CODEX/arjo-story/releases

All notable changes to ARJO Story are recorded here. By A.R.J.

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
