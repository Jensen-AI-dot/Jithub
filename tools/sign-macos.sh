#!/bin/bash
# Run on a fresh macOS runner, after the build job has finished.
set -euo pipefail
umask 077
arch=${1:?Expected arm64 or x64}
case "$arch" in
  arm64) cpu=arm64 ;;
  x64) cpu=x86_64 ;;
  *) exit 2 ;;
esac
: "${APPLE_TEAM_ID:?}" "${APPLE_CERTIFICATE_BASE64:?}" "${APPLE_CERTIFICATE_PASSWORD:?}"
: "${APPLE_API_KEY_BASE64:?}" "${APPLE_API_KEY_ID:?}" "${APPLE_API_ISSUER_ID:?}"
[[ "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]
version=$(plutil -extract version raw -o - package.json)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
file="Jithub-$version-macos-$arch.dmg"
test "$(shasum -a 256 "input/$file" | cut -d ' ' -f1)  $file" = "$(cat "input/$file.sha256")"
hdiutil verify "input/$file"

tmp=$(mktemp -d "${RUNNER_TEMP:?}/jithub-sign.XXXXXXXX")
kc="$tmp/signing.keychain-db"
mount="$tmp/mounted"
app="$tmp/image/Jithub.app"
dmg="$tmp/$file"
cleanup() {
  security delete-keychain "$kc" 2>/dev/null || true
  rm -f "$tmp/identity.p12" "$tmp/key.p8"
  if [[ -d "$mount" ]]; then hdiutil detach "$mount" 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
mkdir "$mount" "$tmp/image"
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "input/$file"
ditto "$mount/Jithub.app" "$app"
hdiutil detach "$mount"
ln -s /Applications "$tmp/image/Applications"
check_app() {
  local plist="$1/Contents/Info.plist"
  test "$(plutil -extract CFBundleIdentifier raw -o - "$plist")" = app.jithub.desktop
  test "$(plutil -extract CFBundleShortVersionString raw -o - "$plist")" = "$version"
  test "$(plutil -extract LSFileQuarantineEnabled raw -o - "$plist")" = true
  test "$(lipo -archs "$1/Contents/MacOS/Jithub")" = "$cpu"
  codesign --verify --deep --strict "$1"
}
check_app "$app"

password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$kc"
security set-keychain-settings -lut 7200 "$kc"
security unlock-keychain -p "$password" "$kc"
printf '%s' "$APPLE_CERTIFICATE_BASE64" | base64 -D > "$tmp/identity.p12"
security import "$tmp/identity.p12" -k "$kc" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
rm "$tmp/identity.p12"
unset APPLE_CERTIFICATE_BASE64 APPLE_CERTIFICATE_PASSWORD
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$kc" >/dev/null
identity=$(security find-identity -v -p codesigning "$kc" |
  awk -v team="($APPLE_TEAM_ID)" '/"Developer ID Application: / && index($0,team) {print $2}')
[[ "$identity" =~ ^[[:xdigit:]]{40}$ ]] || { echo 'Expected one Developer ID Application identity for this team' >&2; exit 1; }
verify_id() {
  local details
  codesign --verify --strict --verbose=2 "$1"
  details=$(codesign -dv --verbose=4 "$1" 2>&1)
  grep -Fqx "TeamIdentifier=$APPLE_TEAM_ID" <<< "$details"
  grep '^Authority=Developer ID Application: ' <<< "$details"
  grep '^Timestamp=' <<< "$details"
  if [[ "$1" == *.app ]]; then grep 'flags=.*runtime' <<< "$details"; fi
}
codesign --force --options runtime --timestamp --keychain "$kc" --sign "$identity" "$app"
verify_id "$app"
hdiutil create -volname Jithub -srcfolder "$tmp/image" -fs HFS+ -format UDZO "$dmg"
codesign --timestamp --keychain "$kc" --sign "$identity" -i "app.jithub.desktop.dmg.$arch" "$dmg"
verify_id "$dmg"
security delete-keychain "$kc"

# The outer image submission also issues a ticket for the nested application.
printf '%s' "$APPLE_API_KEY_BASE64" | base64 -D > "$tmp/key.p8"
unset APPLE_API_KEY_BASE64
auth=(--key "$tmp/key.p8" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER_ID")
result="$tmp/$file.notary.json"
rc=0
xcrun notarytool submit "$dmg" "${auth[@]}" --wait --output-format json > "$result" || rc=$?
id=$(plutil -extract id raw -o - "$result")
status=$(plutil -extract status raw -o - "$result")
echo "Apple notarization $id $status"
test -n "$id"
xcrun notarytool log "$id" "${auth[@]}"
[[ "$rc" == 0 && "$status" == Accepted ]] || exit 1
rm "$tmp/key.p8"
assess() {
  local assessment
  assessment=$(spctl -a -vv "$@" 2>&1) || { echo "$assessment" >&2; return 1; }
  echo "$assessment"
  grep -Eq '^source[[:space:]]*=[[:space:]]*Notarized Developer ID$' <<< "$assessment"
}
xcrun stapler staple "$dmg"
xcrun stapler validate "$dmg"
verify_id "$dmg"
hdiutil verify "$dmg"
assess -t open --context context:primary-signature "$dmg"
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$dmg"
check_app "$mount/Jithub.app"
verify_id "$mount/Jithub.app"
assess -t execute "$mount/Jithub.app"
ditto "$mount/Jithub.app" "$tmp/Jithub.app"
hdiutil detach "$mount"
xcrun stapler staple "$tmp/Jithub.app"
xcrun stapler validate "$tmp/Jithub.app"
mkdir signed
mv "$dmg" "$result" signed/
cd signed
shasum -a 256 "$file" > "$file.sha256"
shasum -a 256 -c "$file.sha256"
