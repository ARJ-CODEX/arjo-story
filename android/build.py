#!/usr/bin/env python3
"""Build the ARJO Story Android APK from this repository. By A.R.J.

Stages the runtime web assets into the APK, compiles the native shell in
android/src, dexes every compiled class (including anonymous inner
classes), aligns, and verifies the result. No signing key is stored in
this repository: without signing environment variables the output is an
unsigned APK (named as such); set ARJO_KEYSTORE, ARJO_KEY_ALIAS and
ARJO_KEYSTORE_PASSWORD (and optionally ARJO_KEY_PASSWORD) to produce a
signed release APK with your own key.

Requirements: Python 3, a JDK (JAVA_HOME or javac on PATH), and the
Android SDK (ANDROID_HOME or ANDROID_SDK_ROOT) with build-tools and a
platform of API 33 or newer.
"""
import os
import pathlib
import re
import shutil
import subprocess
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ANDROID = ROOT / "android"
WORK = ANDROID / "build"
PACKAGE = "com.arj.arjostory"
# Runtime assets only: exactly the files the app loads, plus its guide
# and license. Keep in step with mobile/scripts/stage-web.mjs.
ASSETS = [
    "index.html", "style.css", "core.js", "guide.js", "app.js",
    "locale-en.js", "manifest.webmanifest", "sw.js", "icon.svg",
    "icon-192.png", "icon-512.png", "icon-maskable-512.png",
    "apple-touch-icon.png", "favicon.ico", "arj-home.webp",
    "arj-donate.webp", "GUIDE.md", "LICENSE",
]


def fail(message):
    print("error: " + message, file=sys.stderr)
    raise SystemExit(1)


def find_sdk():
    for var in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        value = os.environ.get(var)
        if value and pathlib.Path(value).is_dir():
            return pathlib.Path(value)
    fail("set ANDROID_HOME (or ANDROID_SDK_ROOT) to your Android SDK")


def newest(directory, pattern):
    candidates = sorted(directory.glob(pattern)) if directory.is_dir() else []
    return candidates[-1] if candidates else None


def find_toolchain(sdk):
    build_tools = newest(sdk / "build-tools", "*")
    if not build_tools:
        fail("no Android build-tools found under " + str(sdk / "build-tools"))
    platforms = []
    platforms_dir = sdk / "platforms"
    if platforms_dir.is_dir():
        for entry in platforms_dir.glob("android-*"):
            try:
                api = int(entry.name.split("-", 1)[1])
            except (IndexError, ValueError):
                continue
            if api >= 33 and (entry / "android.jar").is_file():
                platforms.append((api, entry))
    if not platforms:
        fail("no Android platform API 33+ found under " + str(platforms_dir))
    android_jar = sorted(platforms)[-1][1] / "android.jar"
    java_home = os.environ.get("JAVA_HOME")
    javac = (pathlib.Path(java_home) / "bin" / "javac") if java_home else None
    if not javac or not javac.is_file():
        found = shutil.which("javac")
        if not found:
            fail("set JAVA_HOME or put javac on PATH")
        javac = pathlib.Path(found)
    return build_tools, android_jar, javac


def build_env():
    # d8/apksigner are shell scripts that call `java` from PATH.
    env = dict(os.environ)
    java_home = env.get("JAVA_HOME")
    if java_home:
        env["PATH"] = str(pathlib.Path(java_home) / "bin") + os.pathsep \
            + env.get("PATH", "")
    return env


def run(cmd):
    print("+", " ".join(str(c) for c in cmd))
    subprocess.run([str(c) for c in cmd], check=True, env=build_env())


def manifest_version():
    text = (ANDROID / "AndroidManifest.xml").read_text(encoding="utf-8")
    match = re.search(r'android:versionName="([^"]+)"', text)
    if not match:
        fail("AndroidManifest.xml has no versionName")
    return match.group(1)


def dex_classes(build_tools, apk):
    with zipfile.ZipFile(apk) as archive:
        dex = archive.read("classes.dex")
    tmp = WORK / "classes-check.dex"
    tmp.write_bytes(dex)
    out = subprocess.run(
        [str(build_tools / "dexdump"), str(tmp)],
        capture_output=True, text=True, check=True, env=build_env()).stdout
    return set(re.findall(r"Class descriptor\s+:\s+'([^']+)'", out))


def main():
    version = manifest_version()
    build_tools, android_jar, javac = find_toolchain(find_sdk())

    if WORK.exists():
        shutil.rmtree(WORK)
    stage = WORK / "assets"
    stage.mkdir(parents=True)
    for name in ASSETS:
        source = ROOT / name
        if not source.is_file():
            fail("missing runtime asset: " + name)
        shutil.copy2(source, stage / name)

    run([build_tools / "aapt2", "compile", "--dir", ANDROID / "res",
         "-o", WORK / "res.zip"])
    unsigned = WORK / "unsigned.apk"
    run([build_tools / "aapt2", "link", "-o", unsigned, "-I", android_jar,
         "--manifest", ANDROID / "AndroidManifest.xml",
         "-A", stage, WORK / "res.zip"])

    classes_dir = WORK / "classes"
    classes_dir.mkdir()
    source_file = (ANDROID / "src" / "com" / "arj" / "arjostory"
                   / "MainActivity.java")
    run([javac, "-source", "8", "-target", "8",
         "-bootclasspath", android_jar, "-d", classes_dir, source_file])
    # Every compiled class, including anonymous $1/$2 inner classes:
    # omitting them crashes on a real device despite aapt2 passing.
    class_files = sorted(classes_dir.rglob("*.class"))
    if len(class_files) < 4:
        fail("too few compiled classes: " + str(class_files))
    expected = {"L" + str(c.relative_to(classes_dir))[:-len(".class")] + ";"
                for c in class_files}
    run([build_tools / "d8", "--lib", android_jar, "--output", WORK]
        + [str(c) for c in class_files])
    with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED) as archive:
        archive.write(WORK / "classes.dex", "classes.dex")
    in_dex = {c for c in dex_classes(build_tools, unsigned)
              if c.startswith("L" + PACKAGE.replace(".", "/") + "/")}
    if not expected <= in_dex:
        fail("dex is missing compiled classes: "
             + ", ".join(sorted(expected - in_dex)))

    aligned = WORK / "aligned.apk"
    run([build_tools / "zipalign", "-f", "-p", "4", unsigned, aligned])

    keystore = os.environ.get("ARJO_KEYSTORE")
    if keystore:
        alias = os.environ.get("ARJO_KEY_ALIAS")
        if not alias or not os.environ.get("ARJO_KEYSTORE_PASSWORD"):
            fail("signed build needs ARJO_KEY_ALIAS and "
                 "ARJO_KEYSTORE_PASSWORD")
        if not pathlib.Path(keystore).is_file():
            fail("ARJO_KEYSTORE does not exist: " + keystore)
        dest = WORK / ("ARJO-Story-" + version + "-android.apk")
        run([build_tools / "apksigner", "sign",
             "--ks", keystore, "--ks-key-alias", alias,
             "--ks-pass", "env:ARJO_KEYSTORE_PASSWORD",
             "--key-pass", "env:"
             + ("ARJO_KEY_PASSWORD" if os.environ.get("ARJO_KEY_PASSWORD")
                else "ARJO_KEYSTORE_PASSWORD"),
             "--out", dest, aligned])
        run([build_tools / "apksigner", "verify", "--verbose", dest])
        signed = True
    else:
        dest = WORK / ("ARJO-Story-" + version + "-android-unsigned.apk")
        shutil.copy2(aligned, dest)
        signed = False

    run([build_tools / "zipalign", "-c", "-p", "4", dest])
    badging = subprocess.run(
        [str(build_tools / "aapt2"), "dump", "badging", str(dest)],
        capture_output=True, text=True, check=True, env=build_env()).stdout
    info = re.search(
        r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'",
        badging)
    if not info or info.group(1) != PACKAGE or info.group(3) != version:
        fail("unexpected APK identity: " + (info.group(0) if info else "?"))
    with zipfile.ZipFile(dest) as archive:
        shipped = sorted(name[len("assets/"):] for name in archive.namelist()
                         if name.startswith("assets/")
                         and not name.endswith("/"))
    if shipped != sorted(ASSETS):
        fail("APK assets differ from the runtime list: " + str(shipped))
    print("OK " + str(dest) + " bytes=" + str(dest.stat().st_size)
          + " version=" + version + " signed=" + str(signed)
          + " assets=" + str(len(shipped)))


if __name__ == "__main__":
    main()
