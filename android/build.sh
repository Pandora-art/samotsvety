#!/bin/bash
# Сборка APK «Самоцветы» без Gradle: aapt2 → javac → d8 → zipalign → apksigner
set -e
cd "$(dirname "$0")"

SDK="${ANDROID_SDK:-$HOME/android-tools/sdk}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
JAVA_HOME="${JAVA_HOME:-$HOME/android-tools/jdk-17.0.21.1+2/Contents/Home}"
export JAVA_HOME
PATH="$JAVA_HOME/bin:$BT:$PATH"

if [ ! -f "$PLATFORM" ]; then echo "Нет Android SDK: $PLATFORM"; exit 1; fi

echo "== иконки =="
mkdir -p res/mipmap-mdpi res/mipmap-hdpi res/mipmap-xhdpi res/mipmap-xxhdpi res/mipmap-xxxhdpi
for pair in "mdpi 48 108" "hdpi 72 162" "xhdpi 96 216" "xxhdpi 144 324" "xxxhdpi 192 432"; do
  set -- $pair
  d=$1; s=$2; fs=$3
  sips -z $s $s ../tools/icon-full.png --out res/mipmap-$d/ic_launcher.png >/dev/null
  sips -z $fs $fs ../tools/icon-fg.png --out res/mipmap-$d/ic_launcher_fg.png >/dev/null
done

echo "== ассеты =="
rm -rf assets
mkdir -p assets
cp ../index.html ../app.js ../engine.js ../model.js ../figures.js ../style.css assets/

echo "== сборка =="
rm -rf build
mkdir -p build/classes build/dex

"$BT/aapt2" compile --dir res -o build/res.zip

"$BT/aapt2" link \
  -o build/app-unsigned.apk \
  -I "$PLATFORM" \
  --manifest AndroidManifest.xml \
  -R build/res.zip \
  -A assets \
  --auto-add-overlay \
  --min-sdk-version 24 \
  --target-sdk-version 34

javac -nowarn -source 8 -target 8 \
  -bootclasspath "$PLATFORM" -classpath "$PLATFORM" \
  -d build/classes \
  $(find src -name '*.java')

"$BT/d8" --lib "$PLATFORM" --min-api 24 --output build/dex \
  $(find build/classes -name '*.class')

cd build
cp app-unsigned.apk app-full.apk
zip -q -j app-full.apk dex/classes.dex

"$BT/zipalign" -f 4 app-full.apk app-aligned.apk

if [ ! -f ../keystore.jks ]; then
  echo "== новый ключ подписи =="
  keytool -genkeypair -v \
    -keystore ../keystore.jks \
    -alias kristally \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass samotsvety -keypass samotsvety \
    -dname "CN=Kristally, O=Local, C=RU" >/dev/null 2>&1
fi

"$BT/apksigner" sign \
  --ks ../keystore.jks --ks-pass pass:samotsvety --key-pass pass:samotsvety \
  --ks-key-alias kristally \
  --out ../Kristally.apk \
  app-aligned.apk

"$BT/apksigner" verify --print-certs ../Kristally.apk | head -4
cd ..
ls -lh Kristally.apk
echo "ГОТОВО"
