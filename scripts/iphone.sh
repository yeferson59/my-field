#!/bin/bash
# Installs Mi Campo on the iPhone connected by cable and tells until when it opens. Mac only.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "$(uname)" != Darwin ]
then
  echo 'Este comando solo funciona en una Mac. Mira INSTALAR-IPHONE.md.' >&2
  exit 1
fi

app_id=$(node -p "require('./app.json').expo.ios.bundleIdentifier")

# Apple provisioning profiles stored on this Mac that belong to this app and to no other.
list_profiles() {
  local profile
  for profile in \
    "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"/*.mobileprovision \
    "$HOME/Library/MobileDevice/Provisioning Profiles"/*.mobileprovision
  do
    if [ -f "$profile" ] && grep -qaF ".$app_id</string>" "$profile"
    then
      echo "$profile"
    fi
  done
}

# With a free account a profile lasts 7 days from its creation, and Xcode may reuse the one it has.
# Set it aside so that Xcode asks for a new one, and put it back if anything fails.
aside=$(mktemp -d)
list_profiles | while IFS= read -r profile
do
  mv "$profile" "$aside/"
  echo "$profile" >> "$aside/list"
done
put_back() {
  [ -f "$aside/list" ] || return 0
  while IFS= read -r profile
  do
    mv -n "$aside/$(basename "$profile")" "$profile"
  done < "$aside/list"
}
trap put_back ERR INT TERM

# Rebuild the Xcode project every time: once the signature is written in it, Expo does not renew it.
npx expo prebuild --platform ios
npx expo run:ios --device --configuration Release --no-bundler
trap - ERR INT TERM

expiration_dates() {
  list_profiles | while IFS= read -r profile
  do
    security cms -D -i "$profile" 2>/dev/null | plutil -extract ExpirationDate raw -o - - 2>/dev/null || true
    echo
  done
}
expires=$(expiration_dates | sort | tail -n 1)
echo
if [ -n "$expires" ]
then
  node -p "'Listo. Mi Campo abre hasta el ' + new Date('$expires').toLocaleString('es-CO', { dateStyle: 'full', timeStyle: 'short' })"
else
  echo 'Listo. No pude leer hasta cuándo abre: con una cuenta gratis son 7 días.'
fi
echo 'Para seguir usándola después, repite este comando. No borres la app: ahí están tus datos.'
