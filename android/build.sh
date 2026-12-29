#!/usr/bin/env bash
set -euo pipefail
mode=${1:-cloud}
[[ "$mode" == cloud || "$mode" == local ]] || exit 2
signing=${2:-debug}
[[ "$signing" == debug || "$signing" == release ]] || exit 2
if [[ "$signing" == release ]]; then
  if [[ "$mode" != cloud || ! -s /signing/release.p12 || ! -s /signing/release.pass ]]; then
    echo "Release signing requires cloud mode and the private release keystore and password file." >&2
    exit 2
  fi
fi
B="$ANDROID_HOME/build-tools/35.0.0"
A="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p /output
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/classes"
local_allowed=false
if [[ "$mode" == local ]]; then
  local_allowed=true
fi
printf 'package pt.ruialexrib.ikariamtracker; final class BuildSettings { static final boolean LOCAL_ALLOWED=%s; }\n' "$local_allowed" > "$work/BuildSettings.java"

javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$A:$B/core-lambda-stubs.jar" -d "$work/classes" android/*.java "$work/BuildSettings.java"
"$B/d8" --min-api 26 --lib "$A" --output "$work" $(find "$work/classes" -name '*.class')
sed "s/android:usesCleartextTraffic=\"false\"/android:usesCleartextTraffic=\"$local_allowed\"/" android/AndroidManifest.xml > "$work/AndroidManifest.xml"
"$B/aapt" package -f -M "$work/AndroidManifest.xml" -S android/res -I "$A" -F "$work/temp.apk"
zip -qj "$work/temp.apk" "$work/classes.dex"
"$B/zipalign" -f 4 "$work/temp.apk" "$work/aligned.apk"
if [[ "$signing" == release ]]; then
  mkdir -p /output/release
  output="/output/release/IkariamTracker-0.2.4-$mode.apk"
  ANDROID_SIGNING_PASSWORD="$(cat /signing/release.pass)" "$B/apksigner" sign --ks /signing/release.p12 --ks-type PKCS12 --ks-key-alias ikariam-release --ks-pass env:ANDROID_SIGNING_PASSWORD --key-pass env:ANDROID_SIGNING_PASSWORD --out "$output" "$work/aligned.apk"
else
  output="/output/IkariamTracker-0.2.4-$mode.apk"
  if [[ ! -f /signing/debug.jks ]]; then keytool -genkeypair -keystore /signing/debug.jks -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=Android Debug,O=Local,C=PT"; fi
  "$B/apksigner" sign --ks /signing/debug.jks --ks-pass pass:android --key-pass pass:android --out "$output" "$work/aligned.apk"
fi
"$B/apksigner" verify "$output"
echo "APK ($signing): $output"
