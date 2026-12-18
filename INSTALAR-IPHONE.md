# Instalar Mi Campo en el iPhone desde una Mac

Así la app queda dentro del teléfono y abre sin internet y sin el computador.

**Es gratis, pero con un límite de Apple:** con una cuenta gratuita la app deja de abrir a los 7 días y
hay que instalarla otra vez (paso 8). Tus datos no se borran. Con la cuenta de desarrollador, de 99
dólares al año, dura hasta un año.

Necesitas la Mac, el iPhone, su cable, internet y tu cuenta de Apple. Deja espacio libre en la Mac:
Xcode ocupa varios GB.

## 1. Guarda tus datos (iPhone)

La app instalada empieza vacía: no ve lo que anotaste en Expo Go.

1. Abre Mi Campo en Expo Go.
2. Toca **Más → Crear copia** y elige **Guardar en Archivos**.

No borres Expo Go todavía.

## 2. Sube el código a GitHub (computador de siempre)

```sh
cd ~/dev/field
git add -A
git commit -m "feat: add iPhone install from a Mac"
gh repo create mi-campo --private --source=. --push
```

El repositorio queda privado: solo lo ves tú.

## 3. Prepara la Mac (solo la primera vez)

1. Actualiza macOS en **Ajustes del Sistema → General → Actualización de software**. El Xcode actual
   (27.3) pide macOS 26.6 o más nuevo.
2. Instala **Xcode** desde la App Store y ábrelo una vez. Acepta lo que pida y deja que instale el
   componente de **iOS**. Si no lo ofrece, está en **Xcode → Settings → Components**.
3. En **Xcode → Settings → Locations**, elige la versión en **Command Line Tools**.
4. Abre la app **Terminal** e instala Homebrew:

   ```sh
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   ```

   Al terminar muestra unas líneas en **Next steps**: cópialas y ejecútalas también.
5. Instala lo demás:

   ```sh
   brew install node cocoapods gh
   ```

## 4. Trae el código a la Mac (solo la primera vez)

```sh
gh auth login
mkdir -p ~/dev && cd ~/dev
gh repo clone mi-campo
cd mi-campo
npm ci
```

En `gh auth login` elige GitHub.com, HTTPS y entrar con el navegador.

## 5. Prepara el iPhone (solo la primera vez)

1. Conéctalo a la Mac con el cable, desbloquéalo y toca **Confiar**.
2. Deja Xcode abierto con el iPhone conectado.
3. En el iPhone abre **Ajustes → Privacidad y seguridad → Modo de desarrollador** (al final) y actívalo.
4. Se reinicia. Al desbloquearlo, confirma con **Activar**.

## 6. Firma la app con tu cuenta (solo la primera vez)

```sh
npx expo prebuild --platform ios
xed ios
```

Se abre Xcode. Allí:

1. En la columna izquierda toca **MiCampo**, el del ícono azul.
2. En **TARGETS** elige **MiCampo** y abre **Signing & Capabilities**.
3. Marca **Automatically manage signing**.
4. En **Team** toca **Add Account**, entra con tu cuenta de Apple y elige la que dice
   **Personal Team**.
5. Arriba, en el centro, elige tu iPhone y espera a que se quiten los avisos rojos.

Ya puedes cerrar Xcode. Tu cuenta queda guardada en la Mac y no hay que repetir este paso.

## 7. Instala la app

Con el iPhone conectado y desbloqueado:

```sh
npm run iphone
```

1. Si pregunta en qué aparato, elige tu iPhone. La primera vez es la más demorada.
2. Si la Mac pide permiso para usar una clave (**codesign**), escribe la contraseña de la Mac y toca
   **Permitir siempre**.
3. Si el iPhone dice que el desarrollador no es de confianza, ve a **Ajustes → General → VPN y gestión
   de dispositivos**, toca tu cuenta y luego **Confiar**. Esto necesita internet.
4. Abre **Mi Campo** y toca **Más → Restaurar una copia**. Elige el archivo del paso 1.
5. En **Más**, toca **Activar avisos**.

Al final, el comando dice **hasta qué día abre la app**. Anótalo.

**Compruébalo antes de ir al campo:** pon el modo avión, cierra la app del todo y ábrela. Deben estar tus
lotes y siembras.

Cuando todo esté bien puedes borrar Expo Go. Si lo dejas, te pueden llegar recordatorios repetidos.

## 8. Cada 7 días

Conecta el iPhone y ejecuta:

```sh
cd ~/dev/mi-campo
npm run iphone
```

- Hazlo **el día antes de viajar**. El comando pide un permiso nuevo y al final dice hasta qué día abre:
  revisa esa fecha antes de irte.
- **No borres la app aunque no abra.** Al instalarla encima, tus datos siguen ahí. Si la borras, se
  pierden con ella.
- Crea una copia de vez en cuando. Con la app vencida no se puede.

## Cuando haya funciones nuevas

En el computador de siempre, después de hacer el commit: `git push`. En la Mac:

```sh
cd ~/dev/mi-campo
git pull
npm ci
npm run iphone
```

## Si algo falla

| Mensaje o problema | Qué hacer |
|---|---|
| `No code signing certificates are available` | Falta el paso 6. |
| `Failed to register bundle identifier` | Alguien ya usa ese nombre. Cambia `bundleIdentifier` en `app.json` por otro y repite el paso 6. Hazlo solo antes de la primera instalación: con otro nombre es otra app, sin tus datos. |
| El iPhone no aparece en la lista | Revisa que esté desbloqueado, con el cable y en modo de desarrollador. Si su iOS es más nuevo que Xcode, actualiza Xcode. |
| `xcrun` o `xcodebuild` no encontrado | Repite el paso 3.3. |
| Pregunta `Continue with uncommitted changes?` | Responde `y`. |
| Otro error al compilar | Copia las últimas líneas del mensaje y pásaselas a Claude. Los datos del teléfono no se tocan. |
| Se instaló, pero ya no abre | Pasaron los 7 días: paso 8. |
