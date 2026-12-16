# ARJO Story — User Guide

By A.R.J. ARJO Story makes story and post images on Android and Windows.
It works fully offline, needs no account, and keeps your photos and designs
on your device. This guide is also available inside the app under Guide.

<!-- download-status:start -->
## Download

**Current version:** 1.0.1 (development version on `main`)

**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/arjo-story/releases)

No GitHub Release has been published for this app yet, so there is no official installer to download from that page today. The link is kept here so the first official release is easy to find.

| Platform | Availability | Install |
| --- | --- | --- |
| Android | APK build configured; not published as a GitHub Release | When published, download the official APK, open it, and allow installation from that source if Android asks. |
| Windows | NSIS installer and portable builds configured; not published as a GitHub Release | When published, run the installer or portable executable from the official release. |
| Linux | No dedicated Linux package | No Linux installer is currently offered; do not use unofficial packages claiming to be this app. |

### Verify before installing

- Download only from the official GitHub Releases page above.
- When release assets are published, verify the SHA-256 checksum if a checksum file is provided with that release. No checksum is claimed here for an unpublished or older asset.
- Android release signing and Windows code signing require owner signing material. Until a release explicitly states otherwise, treat Android builds as debug-signed or unsigned and Windows builds as unsigned; operating-system warnings may appear.
- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.
<!-- download-status:end -->

## Quick start

1. Choose a format: Story 9:16, Square 1:1, Portrait 4:5, or Wide 16:9.
2. Tap a template, or start blank.
3. Tap any layer to select it. Drag to move it.
4. Edit words in the Text panel, colors in Background, stickers in Stickers.
5. Tap Export and download a PNG or JPG at the exact size shown.

Exports are always watermark-free and exactly 1080 × 1920, 1080 × 1080,
1080 × 1350, or 1920 × 1080 pixels, depending on the format.

## Formats and the safe zone

Story interfaces draw their own controls over the top and bottom of a 9:16
image. Keep headlines, faces, and logos inside the dashed safe zone, which
leaves roughly the top 14% and bottom 20% clear. Turn the guide on or off in
the Format or Export panel. The guide is never included in the export.

Changing format keeps all layers. Positions are proportional, so a design
moves between formats without rebuilding it. Check text size after switching
to a much wider or taller format.

## Templates

All eight templates are free and fully editable: Bold Launch, Gold Quote,
Sale Pop, Minimal Note, Event Night, Photo Frame, Wide Banner, and
Checklist. Applying a template replaces the current design. If the current
design has unsaved changes, the app asks first and offers to save a draft.

## Backgrounds and photos

- Gradients and solid colors are built in, including a custom color picker.
- Use photo as background places your photo behind everything. Dimming
  darkens it so text stays readable.
- Add photo as a layer places a framed photo you can move, resize, rotate,
  and round the corners of.
- Photos must be PNG, JPG, or WebP under 15 MB. They are resized on the
  device to a maximum side of 1440 pixels and never uploaded anywhere.

## Text layers

Add a headline or small text, then select it to edit:

- Wording, with line breaks exactly where you type them
- Eight font styles using typefaces already on your device, so editing works
  offline on Android and Windows
- Size, layer width, alignment, bold, and italic
- Color from swatches or a custom picker
- Outline width and color for readability over busy photos
- Shadow strength, line height, letter spacing, rotation, and opacity

Double-tap or double-click a text layer to jump straight to text editing.

## Stickers and shapes

Star, heart, bolt, sparkle, arrow, badge, ring, bar, bubble, check, crown,
and flame stickers are drawn by the app itself. There are no downloads and
no external assets. Select a sticker to change its color, size, rotation,
and opacity in the Layers panel.

## Moving, resizing, and rotating

- Drag any layer to move it.
- Drag the gold corner handle to resize. Text width adjusts with it.
- Drag the round top handle to rotate. Hold Shift to snap to 15-degree steps.
- Sliders in the Layers panel give precise size, rotation, opacity, and
  position control.
- Bring forward and Send backward change stacking order. Duplicate copies a
  layer. Center layer places it in the middle. Delete removes it, and Undo
  can bring it back.
- Arrow keys nudge the selected layer. Hold Shift for bigger steps.
  Delete removes it. Ctrl or Cmd plus Z undoes; add Shift to redo.
  Escape closes panels and dialogs, then clears the selection.

## Filters and effects

Filters change the photo mood: vivid, mono, warm, cool, fade, contrast, and
noir red. Effects sit above the background and below your text: vignette,
grain, glow frame, and halftone. Both apply instantly and are free.

## Undo, redo, and drafts

Undo and redo cover the last fifty steps. One drag or slider gesture counts
as one step.

- Save draft keeps a named design on this device. Saving with a name that
  already exists asks first: replace that draft, keep both, or cancel.
  At the forty-draft limit, saving asks before removing the oldest draft.
- Your current design is also kept automatically, so closing the app does
  not lose work. If storage is full, the status line says "Not saved"
  instead of failing silently.
- Replacing the current design (template, blank, opening a draft, or
  importing) keeps an automatic backup in Drafts. Restore backup brings
  the previous design back.
- Draft file downloads a design as a file. Import draft file shows a
  preview (name, format, exact size, layer count, and any repairs)
  before anything is replaced. Files that are not real ARJO Story
  drafts are rejected.
- Deleting a draft asks for confirmation and then offers Undo.
  Deleting a layer also offers Undo. Exported images are not affected.

## Export and sharing

- PNG keeps text and graphic edges crisp. JPG makes smaller files for
  photos; quality is adjustable.
- Download saves the image at the exact format size.
- Share image uses the system share sheet where the platform supports it.
  If sharing is unavailable, use Download instead.
- Before posting, check the headline is inside the safe zone and readable
  at phone size.

## Pro, license keys, and support

The free version is complete: all templates, filters, stickers, drafts, and
exact-size watermark-free export. A future Pro path adds a brand kit, batch
export in every format, and priority support.

If you received a license key from A.R.J, enter it in the Pro panel. Keys
are checked on your device. No payment is taken inside this build, and no
checkout appears until a payment provider is configured by A.R.J. Sponsor
options will be announced when configured; until then the free version
remains fully usable.

Owner: A.R.J — https://github.com/ARJ-CODEX

## Data safety and privacy

- Designs, drafts, and photos stay on your device.
- There is no account, no tracking, and no advertising.
- Clearing app or browser storage deletes drafts. Export important designs
  and draft files as backups.
- Uninstalling the app removes its local data on most platforms.

## Platform notes

- Android: install the signed release build provided by A.R.J, or install
  the web version from the browser where supported. Photo import uses the
  system picker.
- Windows: use the installer or the portable build. Unsigned builds may
  show an operating-system warning until code signing is configured.
- The interface adapts: a side panel on wide screens and a bottom sheet
  with a tool strip on phones. Rotating the device keeps your design.

## Troubleshooting

- Photo will not load: use a PNG, JPG, or WebP under 15 MB.
- Text looks clipped: reduce text size or increase text width.
- Text is hard to read over a photo: increase background dimming, or add an
  outline or shadow to the text.
- Export does not download: allow downloads for the app or browser, then
  try PNG.
- Storage is full: the status line says "Not saved". Export the design
  or a draft file first, then delete old drafts or drafts with large
  photos. A save that fails never discards your current design.
- Saved data could not be read: the app keeps a backup copy of the
  unreadable data on the device and tells you, instead of deleting it.
- Canvas feels small: close the tool panel, rotate the device, or choose a
  wider format.
- A draft file will not import: it must be a draft file exported from
  ARJO Story and under 8 MB.

## Accessibility

Controls are labeled for screen readers, focus is visible, touch targets are
at least 44 pixels, keyboard operation covers selection nudging, deletion,
undo, redo, save, and Escape, and animations respect reduced-motion
settings.

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.
