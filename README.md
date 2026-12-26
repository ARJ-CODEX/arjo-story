# ARJO Story

Story and post image maker for Android and Windows, by A.R.J.

Make bold story and post images with templates, photo backgrounds, text
layers, drawn stickers, filters, effects, drafts, and exact-size
watermark-free export. Works fully offline. No account. No tracking.
Photos and designs stay on your device.

<!-- download-status:start -->
## Download

**Current version:** 1.0.5 (2026-12-26)

**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/arjo-story/releases) (tag `v1.0.5`)

Version 1.0.5 is a native Android release by A.R.J. Download `ARJO-Story-1.0.5-android.apk` from the official GitHub Releases page above; it is signed with the A.R.J Android release key. There is no Web/PWA release.

See [CHANGELOG.md](CHANGELOG.md) for what changed in this release.

### Verify before installing

- Download only from the official GitHub Releases page above.
- Verify the SHA-256 checksum of every downloaded asset against `SHA256SUMS` published with this release before installing or running it; checksum verification does not replace code signing.
- No Pro checkout is configured in this release, and no payment is taken in the app. To support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.
- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.
<!-- download-status:end -->

## Back button and exiting

Back inside ARJO Story works immediately: it closes the open panel, sheet, or view and returns to the previous screen. Back on the main (root) screen does not exit silently; it asks **Stay** or **Exit** first. If unsaved changes or a running operation would be lost, the prompt says so clearly, and unsaved edits ask **Discard** or **Keep editing** instead of being lost silently.

## Formats

| Format | Size |
| --- | --- |
| Story 9:16 | 1080 × 1920 |
| Square 1:1 | 1080 × 1080 |
| Portrait 4:5 | 1080 × 1350 |
| Wide 16:9 | 1920 × 1080 |

## Features

- Eight free, fully editable templates, plus blank designs
- Background colors, gradients, and your own photos with dimming control
- Text layers with offline device fonts, size, color, alignment, outline,
  shadow, line height, and letter spacing
- Drawn stickers and shapes: star, heart, bolt, sparkle, arrow, badge, ring,
  bar, bubble, check, crown, and flame
- Filters (vivid, mono, warm, cool, fade, contrast, noir red) and effects
  (vignette, grain, glow frame, halftone)
- Drag to move, gold corner handle to resize, top handle to rotate
- Safe-zone guide so story interfaces never cover your headline
- Undo and redo across fifty steps
- Named drafts on the device with overwrite confirmation, an automatic
  backup when a design is replaced, delete undo, and draft files with an
  import preview to move designs safely
- PNG and JPG export at exact dimensions, with no watermark
- Complete in-app guide and a full user guide in GUIDE.md

## Run

Open `index.html` in a browser, or serve this folder with any static server.
The app is installable where the platform supports it and works offline
after the first load.

## Android

The native Android shell in `android/` provides the system save dialog
used by image and draft export. Build its APK from this repository with
`python3 android/build.py` (see `android/README.md` for the SDK/JDK
requirements); it produces an unsigned APK by default and a signed
release APK when you provide your own keystore through the documented
environment variables. No signing key is stored in this repository. The
Capacitor build in `mobile/` (see `mobile/README.md`) wraps the same web
code and exports through the system share sheet instead.

## Windows

See `desktop/package.json`. The Windows build uses Electron with a sandboxed
renderer, context isolation, and no Node access for the interface. Image
and draft export open the Windows save dialog and report success only
after the file is written.
`npm run dist` in `desktop/` produces an installer and a portable build.
Unsigned builds may show an operating-system warning until a code-signing
certificate is configured by A.R.J.

## Pro

The free version is complete. A future Pro path (brand kit, batch export,
priority support) and license-key activation are built into the app. No Pro
checkout is configured and no payment is taken inside this build. To support
A.R.J, use the coffee (donate) icon in the app or the official donate page:
https://arj-donate.pages.dev.

## Distribution note

ARJO Story is proprietary software by A.R.J (see LICENSE). It is not
published under a free or open-source license, so it is not eligible for
app stores that require one. Android and Windows builds are provided by
A.R.J as described above.

## Owner

A.R.J — https://github.com/ARJ-CODEX

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## License

Proprietary. See LICENSE. Copyright (c) A.R.J. All rights reserved.
