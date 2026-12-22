# ARJO Story for Android

By A.R.J. The Android build wraps the shared ARJO Story web code with Capacitor.

## Build

1. Install dependencies: `npm ci`
2. Create the native Android project once: `npm run add:android`
3. Stage the web code and sync: `npm run sync`
4. Open the native project: `npm run open`
5. Build a signed release in the native IDE with your own signing key.

The launcher icon source is `../icon-1024.png` (transparent outside the
brand frame, complete inside the safe zone); generate the Android adaptive
icon sizes from it in the native IDE.

No signing key is stored in this repository. The app needs no account and
works offline. Photo import uses the system file picker; no broad storage
permission is requested by the web code. Image and draft export use the
Capacitor Filesystem and Share plugins in this build; the native shell in
`../android/` provides the system save dialog instead.
