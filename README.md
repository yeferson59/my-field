# Mi Campo

Cuaderno de campo para seguir cultivos. Funciona completo sin internet: todo se guarda en el
teléfono (SQLite y archivos). Corre en iPhone y Android con el mismo código.

## Instalar en el iPhone

Para usarla en el campo sin el computador hay que instalarla desde una Mac: ver
[INSTALAR-IPHONE.md](INSTALAR-IPHONE.md).

## Probar en el teléfono

1. Instala **Expo Go** (App Store o Play Store). El proyecto usa Expo SDK 58.
2. En la computadora, solo la primera vez: `npx expo login` (cuenta gratuita de Expo; el túnel la pide).
3. Luego: `npm run movil`
4. Escanea el código QR: con la cámara en iPhone, desde Expo Go en Android.

`npm run movil` usa un túnel porque dentro de WSL el teléfono no alcanza la computadora por la red
local. Mientras está abierto, quien tenga la dirección puede cargar la app (no tus datos, que están
en el teléfono). Se cierra con Ctrl+C.

## Comandos

- `npm test`: pruebas de la base de datos y de los formatos
- `npm run typecheck`: revisión de tipos
- `npm run web`: vista previa en el navegador, solo para desarrollo

## Medir un lote

Se marcan las esquinas con el GPS, sin internet (`src/components/medidor.tsx`). Cada esquina promedia
8 segundos de lecturas y el margen que se muestra sale de la precisión que informa el teléfono. Los
cálculos están en `src/lib/terreno.ts`. El área es aproximada: no sirve para escrituras ni linderos.

La temperatura se calcula con la altura y la región de Colombia (`src/lib/clima.ts`), con las ecuaciones
de Chaves y Jaramillo, Cenicafé, 1999. El teléfono no mide la temperatura del aire. Frente a 360
estaciones del IDEAM, el error típico es de 0,6 °C.

## Lluvia y qué sembrar

Todo viene dentro de la app: no descarga nada ni envía la ubicación a ninguna parte.

- **Lluvia de cada mes** (`src/lib/lluvia.ts`): promedio de las tres estaciones más cercanas, a 40 km o
  menos. Al esconder cada estación y calcularla con sus vecinas, el total del año falla un 11 % en el
  caso típico y menos del 25 % en 8 de cada 10. `tests/clima.test.ts` repite esa prueba.
- Los datos de `src/lib/estaciones.ts` son las
  [Normales Climatológicas de Colombia](https://www.datos.gov.co/d/nsz2-kzcq) 1991-2020 del IDEAM, con
  licencia CC BY-SA 4.0. Se actualizan con `node scripts/estaciones.mjs`.
- **Qué se da bien** (`src/lib/aptitud.ts`): compara la temperatura del lote con la que pide cada
  cultivo. Cada rango tiene su fuente anotada. Un cultivo sin fuente técnica se deja por fuera.
- **Días hasta la cosecha** (`src/lib/duracion.ts`): se ajustan a la temperatura del lote, porque en
  clima frío se tarda más. Parten de datos publicados en dos o más climas, con su fuente anotada, y
  `tests/clima.test.ts` los compara con ensayos que no se usaron para calcularlos. Los recordatorios de
  abono y deshierbe no se mueven.
- **Cosechas propias** (`duracionPropia`): si ese cultivo ya dio cosecha en el lote, o en otro que no
  difiera en más de 1 °C, se proponen esos días y no los calculados. Nunca se mezclan variedades que se
  sabe que son distintas.

## Lluvia medida y pronóstico

- **Lluvia medida** (`src/app/lluvia.tsx`, tabla `lluvias`): lo que marca el pluviómetro de cada lote.
  Se compara por mes con lo normal; un mes sin medidas no cuenta como cero.
- **Pronóstico** (`src/lib/pronostico.ts`): lluvia de 7 días de [Open-Meteo](https://open-meteo.com),
  con licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) y gratis solo para uso no
  comercial. Es lo único que usa internet: se pide al tocar el botón, queda guardado para verlo sin
  señal y envía la ubicación redondeada a unos 10 km. Su temperatura no se muestra porque en varias
  ciudades de Colombia salía por encima de lo normal.

## Fumigación y cuentas

- **Días de espera para cosechar:** al anotar una fumigación se escribe el período de carencia de la
  etiqueta. Hasta que se cumpla, Inicio y la siembra avisan, y anotar una cosecha pide confirmación.
  Los días siempre los pone la persona: cambian con el producto y el cultivo, y la app no los adivina.
- **Cuentas** (`src/lib/cuentas.ts`): lo gastado y vendido por año, y las cosechas de cada cultivo por
  hectárea. Ese rendimiento no se calcula si dos siembras compartieron el lote, porque el área es la de
  todo el lote.

## Diseño

La pantalla es el campo: cielo arriba con lo que toca hoy, cada siembra como una parcela del color de
su cultivo y la tierra debajo. El surco de cada parcela es su calendario: matas hasta hoy, semillas
hasta la cosecha y banderas en los próximos recordatorios.

- Colores en `src/lib/colores.ts`. El amarillo es solo para la acción principal. `tests/colores.test.ts`
  comprueba que todo el texto se pueda leer, de día y de noche.
- Letras: Sansita para títulos y Archivo para el resto (licencia OFL). Vienen dentro de la app.
- El dibujo del surco se calcula en `src/lib/surco.ts` y se pinta en `src/components/surco.tsx`.
- Íconos en `assets/iconos`, usados desde `src/components/icono.tsx`. Cultivos: Fluent Emoji de
  Microsoft (MIT), salvo la yuca, que es propia. Acciones: Material Design Icons (Apache 2.0). El ícono
  de la app también es propio y su original es `assets/icono-app.svg`.

## Estructura

- `src/app`: pantallas
- `src/db/esquema.ts`: tablas. Para cambiarlas agrega una migración al final; no edites las viejas
- `src/db/repositorio.ts`: todas las consultas
- `src/lib/catalogo.ts`: tipos de actividad y unidades
- `src/lib/plantillas.ts`: cultivos con sus tiempos y recordatorios. Para agregar uno, copia otro de
  la lista y anota en `fuente` de dónde salen los días. Para que la app diga dónde se da bien, agrega
  también su temperatura en `src/lib/aptitud.ts`
- `src/lib/recordatorios.ts`: avisos del teléfono, a las 6 a. m. y sin internet
- `src/db/copia.ts` y `src/lib/paquete.ts`: copia de seguridad (un `.zip` con `datos.json` y `fotos/`)

Al eliminar, los registros se marcan (`eliminado_en`) y las fotos quedan en el teléfono. Los ids son
UUID. Gracias a eso, restaurar una copia suma los datos sin duplicar ni revivir lo borrado: si un
registro está en los dos lados, queda el modificado más tarde.
