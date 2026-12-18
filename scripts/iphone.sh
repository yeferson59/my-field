#!/bin/bash
# Instala Mi Campo en el iPhone conectado por cable y dice hasta cuándo abre. Solo sirve en una Mac.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "$(uname)" != Darwin ]; then
  echo 'Este comando solo funciona en una Mac. Mira INSTALAR-IPHONE.md.' >&2
  exit 1
fi

id=$(node -p "require('./app.json').expo.ios.bundleIdentifier")

# Permisos de Apple ("perfiles") guardados en esta Mac que son de esta app y de ninguna otra.
perfiles() {
  local perfil
  for perfil in \
    "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"/*.mobileprovision \
    "$HOME/Library/MobileDevice/Provisioning Profiles"/*.mobileprovision; do
    if [ -f "$perfil" ] && grep -qaF ".$id</string>" "$perfil"; then echo "$perfil"; fi
  done
}

# Con una cuenta gratis el permiso dura 7 días desde que se crea, y Xcode puede reutilizar el que ya
# tenga. Se aparta para que pida uno nuevo; si algo falla se devuelve a su sitio.
apartados=$(mktemp -d)
perfiles | while IFS= read -r perfil; do
  mv "$perfil" "$apartados/"
  echo "$perfil" >> "$apartados/lista"
done
devolver() {
  [ -f "$apartados/lista" ] || return 0
  while IFS= read -r perfil; do mv -n "$apartados/$(basename "$perfil")" "$perfil"; done < "$apartados/lista"
}
trap devolver ERR INT TERM

# Se rehace el proyecto de Xcode cada vez: si la firma ya está escrita en él, Expo no pide renovarla.
npx expo prebuild --platform ios
npx expo run:ios --device --configuration Release --no-bundler
trap - ERR INT TERM

vence=$(perfiles | while IFS= read -r perfil; do
  security cms -D -i "$perfil" 2>/dev/null | plutil -extract ExpirationDate raw -o - - 2>/dev/null || true
  echo
done | sort | tail -n 1)
echo
if [ -n "$vence" ]; then
  node -p "'Listo. Mi Campo abre hasta el ' + new Date('$vence').toLocaleString('es-CO', { dateStyle: 'full', timeStyle: 'short' })"
else
  echo 'Listo. No pude leer hasta cuándo abre: con una cuenta gratis son 7 días.'
fi
echo 'Para seguir usándola después, repite este comando. No borres la app: ahí están tus datos.'
