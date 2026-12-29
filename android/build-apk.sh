#!/bin/bash
# Universal do'kon menejeri - Android APK qurish skripti (Gradle'siz, Android SDK vositalari bilan).
# Talab: JDK 17+ va Android SDK (platforms;android-35, build-tools;35.0.0).
# Ishlatish:  ANDROID_SDK_ROOT=/path/to/sdk JAVA_HOME=/path/to/jdk ./android/build-apk.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_SDK_ROOT:-/tmp/android-sdk}"
JAVA_HOME="${JAVA_HOME:-/tmp/android-build/jdk}"
BT="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
OUT="${OUT:-/tmp/android-build/out}"
PKG="uz.universal.dokonmenejeri"
VERSION_CODE="${VERSION_CODE:-23}"
VERSION_NAME="${VERSION_NAME:-2.0.0}"

export JAVA_HOME
export PATH="$JAVA_HOME/bin:$PATH"

BUILD="$OUT/build"
APK_OUT="$OUT/universal-dokon-menejeri.apk"
rm -rf "$BUILD"
mkdir -p "$BUILD/classes" "$BUILD/dex" "$BUILD/gen"

echo "[0/6] Oflayn ilova qobig'ini APK ichiga joylash (dist -> assets/www)"
if [ ! -f "$ROOT/../dist/index.html" ]; then
  echo "XATO: dist/index.html topilmadi. Avval: npm run build"
  exit 1
fi
ASSETS="$ROOT/assets"
rm -rf "$ASSETS/www"
mkdir -p "$ASSETS/www"
cp -R "$ROOT/../dist/." "$ASSETS/www/"
rm -rf "$ASSETS/www/downloads"

# Har safar qayta yasalmaydi; vaqtincha katalog hisoblanadi.
echo "[1/6] Resurslarni kompilyatsiya qilish (aapt2)"
"$BT/aapt2" compile --dir "$ROOT/res" -o "$BUILD/res.zip"

echo "[2/6] Manifestni bog'lash (aapt2 link)"
"$BT/aapt2" link \
  -o "$BUILD/base-unaligned.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$ROOT/AndroidManifest.xml" \
  --java "$BUILD/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 35 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay \
  -A "$ASSETS" \
  "$BUILD/res.zip"

echo "[3/6] Java kodini kompilyatsiya qilish (javac)"
find "$ROOT/java" "$BUILD/gen" -name '*.java' > "$BUILD/sources.txt"
javac -source 11 -target 11 -Xlint:-options \
  -classpath "$ANDROID_JAR" \
  -d "$BUILD/classes" \
  @"$BUILD/sources.txt"

echo "[4/6] DEX yasash (d8)"
find "$BUILD/classes" -name '*.class' > "$BUILD/classes.txt"
"$BT/d8" --release --lib "$ANDROID_JAR" --min-api 24 --output "$BUILD/dex" @"$BUILD/classes.txt"
cp "$BUILD/base-unaligned.apk" "$BUILD/unsigned.apk"
(cd "$BUILD/dex" && zip -q -j "$BUILD/unsigned.apk" classes.dex)

echo "[5/6] Tekislash va imzolash (zipalign, apksigner)"
"$BT/zipalign" -f -p 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"

KS_DIR="$ROOT/keystore"
KS_FILE="$KS_DIR/universal-dokon-release.jks"
KS_PROPS="$KS_DIR/keystore.properties"
if [ ! -f "$KS_FILE" ]; then
  echo "     Imzo kaliti yaratilmoqda..."
  mkdir -p "$KS_DIR"
  cat > "$KS_PROPS" <<'PROPS'
storeFile=universal-dokon-release.jks
keyAlias=universal
storePassword=universal2026
keyPassword=universal2026
PROPS
  keytool -genkeypair -v \
    -keystore "$KS_FILE" \
    -alias universal \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass universal2026 -keypass universal2026 \
    -dname "CN=Universal Dokon Menejeri, OU=Store, O=Universal, L=Tashkent, C=UZ" > /dev/null 2>&1
fi

"$BT/apksigner" sign \
  --ks "$KS_FILE" --ks-key-alias universal \
  --ks-pass pass:universal2026 --key-pass pass:universal2026 \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --out "$APK_OUT" "$BUILD/aligned.apk"
rm -f "$APK_OUT.idsig"

echo "[6/6] Tekshirish"
"$BT/apksigner" verify --verbose --print-certs "$APK_OUT" | grep -E "Verifie|Signer #1 certificate (DN|SHA-256)"
"$BT/aapt2" dump badging "$APK_OUT" | grep -E "^package:|^application-label:|^launchable-activity:|^uses-permission:" | head -12
ls -lh "$APK_OUT"

# Tayyor APK ni saytning yuklab olish bo'limiga joylaymiz.
DOWNLOADS="$ROOT/../public/downloads"
if [ -d "$DOWNLOADS" ]; then
  cp "$APK_OUT" "$DOWNLOADS/universal-dokon-menejeri.apk"
  cp "$APK_OUT" "$DOWNLOADS/universal-dokon-menejeri-$VERSION_NAME.apk"
  echo "Yuklab olish uchun nusxalandi:"
  ls -lh "$DOWNLOADS/universal-dokon-menejeri.apk" "$DOWNLOADS/universal-dokon-menejeri-$VERSION_NAME.apk"
  sha256sum "$DOWNLOADS/universal-dokon-menejeri.apk"
fi
