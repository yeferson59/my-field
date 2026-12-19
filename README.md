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

Se marcan las esquinas con el GPS, sin internet (`src/components/plot-measurer.tsx`). Cada esquina promedia
8 segundos de lecturas y el margen que se muestra sale de la precisión que informa el teléfono. Los
cálculos están en `src/lib/land.ts`. El área es aproximada: no sirve para escrituras ni linderos.

La temperatura se calcula con la altura y la región de Colombia (`src/lib/climate.ts`), con las ecuaciones
de Chaves y Jaramillo, Cenicafé, 1999. El teléfono no mide la temperatura del aire. Frente a 360
estaciones del IDEAM, el error típico es de 0,6 °C.

## Lluvia y qué sembrar

Todo viene dentro de la app: no descarga nada ni envía la ubicación a ninguna parte.

- **Lluvia de cada mes** (`src/lib/rain.ts`): promedio de las tres estaciones más cercanas, a 40 km o
  menos. Al esconder cada estación y calcularla con sus vecinas, el total del año falla un 11 % en el
  caso típico y menos del 25 % en 8 de cada 10. `tests/climate.test.ts` repite esa prueba.
- Los datos de `src/lib/stations.ts` son las
  [Normales Climatológicas de Colombia](https://www.datos.gov.co/d/nsz2-kzcq) 1991-2020 del IDEAM, con
  licencia CC BY-SA 4.0. Se actualizan con `node scripts/stations.mjs`.
- **Qué se da bien** (`src/lib/suitability.ts`): compara la temperatura del lote con la que pide cada
  cultivo. Cada rango tiene su fuente anotada. Un cultivo sin fuente técnica se deja por fuera.
- **Días hasta la cosecha** (`src/lib/duration.ts`): se ajustan a la temperatura del lote, porque en
  clima frío se tarda más. Parten de datos publicados en dos o más climas, con su fuente anotada, y
  `tests/climate.test.ts` los compara con ensayos que no se usaron para calcularlos. Los recordatorios de
  abono y deshierbe no se mueven.
- **Cosechas propias** (`ownDuration`): si ese cultivo ya dio cosecha en el lote, o en otro que no
  difiera en más de 1 °C, se proponen esos días y no los calculados. Nunca se mezclan variedades que se
  sabe que son distintas.

## Lluvia medida y pronóstico

- **Lluvia medida** (`src/app/rain.tsx`, tabla `rain_readings`): lo que marca el pluviómetro de cada lote.
  Se compara por mes con lo normal. Un mes sin medidas no cuenta como cero.
- **Pronóstico** (`src/lib/forecast.ts`): lluvia de 7 días de [Open-Meteo](https://open-meteo.com),
  con licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) y gratis solo para uso no
  comercial. Es lo único que usa internet: se pide al tocar el botón, queda guardado para verlo sin
  señal y envía la ubicación redondeada a unos 10 km. Su temperatura no se muestra porque en varias
  ciudades de Colombia salía por encima de lo normal.

## Antes de sembrar

- **Planear una siembra** (`planned` en `plantings`): es una siembra que todavía no está en la tierra.
  Lleva su presupuesto, sus gastos reales y sus recordatorios. Con “Ya lo sembré” pasa a ser una siembra
  normal, sin perder nada: lo gastado antes de sembrar queda en sus cuentas.
- **Presupuesto** (`src/lib/budget.ts`, tabla `budget_items`): suma los gastos planeados y los compara con
  la venta esperada. Dice la ganancia, a cuánto hay que vender para no perder y cuánto hay que cosechar.
  Si ya se gastó de más en algo, o en algo que no estaba planeado, lo descuenta de la ganancia.
- **Empezar con lo de la última vez** (`previousCosts`): copia al presupuesto lo gastado en la última
  siembra de ese cultivo que ya dio cosecha o terminó. Si los lotes tienen distinto tamaño y área
  conocida, lo ajusta en proporción y lo dice.
- **Comparar planes** (`src/app/compare.tsx`): la ganancia esperada en total, por cada $ 1.000 gastados,
  por mes hasta la cosecha o por hectárea. Si falta un dato lo dice y no lo supone.
- **De dónde salen los números:** los escribe la persona. La app solo recuerda lo que rindió ese cultivo
  en sus lotes y el último precio que le pagaron. No trae precios de mercado, porque cambian a diario.

## Fumigación y cuentas

- **Días de espera para cosechar:** al anotar una fumigación se escribe el período de carencia de la
  etiqueta. Hasta que se cumpla, Inicio y la siembra avisan, y anotar una cosecha pide confirmación.
  Los días siempre los pone la persona: cambian con el producto y el cultivo, y la app no los adivina.
- **Cuentas** (`src/lib/accounts.ts`): lo gastado y vendido por año, y las cosechas de cada cultivo por
  hectárea. Ese rendimiento no se calcula si dos siembras compartieron el lote, porque el área es la de
  todo el lote. Lo gastado en una siembra planeada también cuenta.
- **Gastos de la finca** (`src/app/expense.tsx`, tabla `expenses`): herramientas, cercas y lo que sirve a
  todos los lotes. Bajan la ganancia total, pero no se reparten entre los cultivos: cualquier reparto
  sería inventado y haría ver peor una siembra que otra.
- **Fiado** (`src/app/debts.tsx`, columna `owed`): lo que falta por pagar de una venta, un gasto o una
  compra. Las cuentas suman la venta o el gasto completo desde el primer día. Al quedar pago solo se
  borra la deuda. La fecha de pago (`due_on`) es opcional: si la hay, Inicio y el aviso del día la
  muestran, y lo vencido sigue en Inicio hasta que quede pago o se cambie la fecha.
- **Bodega** (`src/app/store.tsx`, tablas `supplies` y `stock_entries`): lo que se compra para usar
  después. Comprar no es un gasto todavía. Al usarlo en una siembra se descuenta y se le carga su costo,
  y lo que se daña cuenta como gasto de la finca. Así cada peso se cuenta una sola vez.
- **A qué precio se carga** (`src/lib/stock.ts`): sale primero lo que se compró primero, a lo que costó.
  Corregir una compra vuelve a calcular lo que ya se usó de ella (`recost` en `src/db/repository.ts`).
  No deja usar más de lo que hay.
- **Compartir en PDF** (`src/app/report.tsx`, `src/lib/report.ts`): las cuentas de un año, o de todos, en
  tamaño carta. `expo-print` lo crea en el teléfono, sin internet. Cada tabla cuadra con el total, y
  dice que las cuentas las anotó quien maneja la finca y no están certificadas.

## Diseño

La pantalla es el campo: cielo arriba con lo que toca hoy, cada siembra como una parcela del color de
su cultivo y la tierra debajo. El surco de cada parcela es su calendario: matas hasta hoy, semillas
hasta la cosecha y banderas en los próximos recordatorios.

- Colores en `src/lib/colors.ts`. El amarillo es solo para la acción principal. `tests/colors.test.ts`
  comprueba que todo el texto se pueda leer, de día y de noche.
- Letras: Sansita para títulos y Archivo para el resto (licencia OFL). Vienen dentro de la app.
- El dibujo del surco se calcula en `src/lib/furrow.ts` y se pinta en `src/components/furrow.tsx`.
- Íconos en `assets/icons`, usados desde `src/components/icon.tsx`. Cultivos: Fluent Emoji de
  Microsoft (MIT), salvo la yuca, que es propia. Acciones: Material Design Icons (Apache 2.0). El ícono
  de la app también es propio y su original es `assets/app-icon.svg`.

## Estructura

- `src/app`: pantallas
- `src/db/schema.ts`: tablas. Para cambiarlas agrega una migración al final y no edites las viejas.
  Las versiones 1 a 5 siguen en español porque ya están en los teléfonos: la 6 pasa todo a inglés
- `src/db/repository.ts`: todas las consultas
- `src/lib/catalog.ts`: tipos de actividad y unidades
- `src/lib/templates.ts`: cultivos con sus tiempos y recordatorios. Para agregar uno, copia otro de
  la lista y anota en `source` de dónde salen los días. Para que la app diga dónde se da bien, agrega
  también su temperatura en `src/lib/suitability.ts`
- `src/lib/reminders.ts`: avisos del teléfono, a las 6 a. m. y sin internet. El texto se arma en
  `src/lib/agenda.ts`, uno por día y sin montos, porque se lee con el teléfono bloqueado
- `src/db/backup.ts` y `src/lib/backup-zip.ts`: copia de seguridad (un `.zip` con `datos.json` y `fotos/`).
  También abre las copias hechas antes de la versión 6

Al eliminar, los registros se marcan (`deleted_at`) y las fotos quedan en el teléfono. Los ids son
UUID. Gracias a eso, restaurar una copia suma los datos sin duplicar ni revivir lo borrado: si un
registro está en los dos lados, queda el modificado más tarde.
