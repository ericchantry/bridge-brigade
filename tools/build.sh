#!/usr/bin/env bash
# Builds everything the app needs into dist/ and refreshes version.json.
#
#   tools/build.sh game   new game files only (what almost every update is; needs no signing key)
#   tools/build.sh app    a new APK as well (only when something under android/ changed)
#
# Building the APK needs ANDROID_HOME (platform 35, build-tools 35.0.0) and the signing key:
#   KEYSTORE=/path/to/bridge-brigade.jks KEYSTORE_PASS=... tools/build.sh app
set -euo pipefail
cd "$(dirname "$0")/.."
what=${1:-game}; dist=dist; base=https://raw.githubusercontent.com/ericchantry/bridge-brigade/main
get() { [ -f version.json ] && sed -nE "s/.*\"$1\": *\"?([^\",]*)\"?,?.*/\1/p" version.json || true; }
sha() { sha256sum "$1" | cut -d' ' -f1; }
game=$(( $(get game || echo 0) + 1 )); app=$(get app); app=${app:-0}
mkdir -p $dist
rm -f $dist/game-*.zip
( cd www && find . -type f | LC_ALL=C sort | sed 's|^\./||' | zip -q -X "../$dist/game-$game.zip" -@ )

if [ "$what" = app ]; then
  app=$((app + 1)); bt=$ANDROID_HOME/build-tools/35.0.0; jar=$ANDROID_HOME/platforms/android-35/android.jar; w=$(mktemp -d)
  mkdir -p $w/{gen,classes,dex,assets}; cp -r www $w/assets/www; echo $game > $w/assets/game-version.txt
  $bt/aapt2 compile --dir android/res -o $w/res.zip
  $bt/aapt2 link -I $jar --manifest android/AndroidManifest.xml -A $w/assets --java $w/gen --min-sdk-version 26 --target-sdk-version 35 --version-code $app --version-name 1.$app -0 jpg -0 woff2 ${DEBUG:+--debug-mode} -o $w/a.apk $w/res.zip
  javac -nowarn -source 11 -target 11 -classpath $jar -d $w/classes $(find android/src $w/gen -name '*.java') 2>&1 | grep -vE 'warning|Picked up|^Note' || true
  $bt/d8 --release --min-api 26 --lib $jar --output $w/dex $(find $w/classes -name '*.class')
  ( cd $w/dex && zip -q -X ../a.apk classes.dex )
  $bt/zipalign -f -p 4 $w/a.apk $w/b.apk
  $bt/apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --ks-key-alias bridge --v4-signing-enabled false --out $dist/bridge-brigade.apk $w/b.apk
  $bt/apksigner verify $dist/bridge-brigade.apk
  rm -rf $w; appsha=$(sha $dist/bridge-brigade.apk)
else appsha=$(get appSha256); fi

cat > version.json <<J
{
  "game": $game,
  "gameUrl": "$base/dist/game-$game.zip",
  "gameSha256": "$(sha $dist/game-$game.zip)",
  "app": $app,
  "appUrl": "$base/dist/bridge-brigade.apk",
  "appSha256": "$appsha"
}
J
echo "game $game, app $app"
