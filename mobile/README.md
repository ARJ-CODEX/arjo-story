# ARJO Story for Android

By A.R.J. The Android build wraps the shared ARJO Story web code with Capacitor.

## Build

1. Install dependencies: `npm install`
2. Stage the web code and sync: `npm run sync`
3. Open the native project: `npm run open`
4. Build a signed release in the native IDE with your own signing key.

No signing key is stored in this repository. The app needs no account and
works offline. Photo import uses the system file picker; no broad storage
permission is requested by the web code.
