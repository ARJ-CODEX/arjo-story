# ARJO Story Android shell

By A.R.J. This is the native Android shell for ARJO Story: a hardened
WebView activity (`src/com/arj/arjostory/MainActivity.java`) that loads
the bundled app from APK assets and provides the system save dialog
(ACTION_CREATE_DOCUMENT) used by image and draft export. It requests no
internet or storage permission.

## Build the APK from this repository

Requirements: Python 3, a JDK, and the Android SDK with build-tools and
a platform of API 33 or newer.

```sh
export ANDROID_HOME=/path/to/android-sdk
export JAVA_HOME=/path/to/jdk
python3 android/build.py
```

The script stages the runtime web assets from the repository root,
compiles the shell, dexes every compiled class (including anonymous
inner classes), aligns the APK, and verifies its package, version, and
asset list. The result is written to `android/build/`.

Without signing variables the output is
`ARJO-Story-<version>-android-unsigned.apk`. To build a signed release
APK with your own key, set:

```sh
export ARJO_KEYSTORE=/path/to/your.keystore
export ARJO_KEY_ALIAS=your-alias
export ARJO_KEYSTORE_PASSWORD=...
# export ARJO_KEY_PASSWORD=...   # only if it differs
python3 android/build.py
```

The signed output is `ARJO-Story-<version>-android.apk` and is verified
with apksigner during the build. No signing key or password is stored
in this repository.

The Capacitor build in `../mobile/` wraps the same web code and exports
through the system share sheet instead of the save dialog.
