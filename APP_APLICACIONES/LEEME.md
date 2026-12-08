# App de aplicaciones fitosanitarias

Una sola app en el iPhone para los 3 clientes (IS-GUS SRL, GARRO, MACOR). Los Excel siguen siendo la base: la app no toca los Excel directamente, se intercambian dos archivos por Dropbox.

## Instalar la app (una sola vez)
1. Subir la carpeta `app_web/aplicaciones` al repositorio **macoragro** en GitHub (al lado de la carpeta `muestreo`). Ver más abajo.
2. En el iPhone, abrir en Safari `https://emim98.github.io/macoragro/aplicaciones/`
3. Compartir › **Agregar a inicio**. Funciona sin señal.

La app no lleva ningún dato de los clientes: los datos entran solo desde tu Dropbox.

## Uso diario
**PC → celular**
1. Doble clic en `1 - Generar datos para la app.cmd` (lee los 3 Excel y arma `datos_app.json`).
2. En la app: Sincronizar › Importar datos_app.json › elegirlo desde Archivos › Dropbox › APP_APLICACIONES.

**En el campo**
- *Pendientes*: las OT planificadas. Tocás una › **Registrar aplicación**: fecha, ha aplicadas, caudal, pastilla y la dosis real (el total se recalcula con la superficie).
- *Nueva*: una aplicación que no estaba planificada (o planificar una). "Usar de modelo" copia los productos de otra OT.
- *Compartir* manda la receta por WhatsApp (dosis/ha y totales).

**Celular → PC**
1. En la app: Sincronizar › **Exportar cambios** › Guardar en Archivos › Dropbox › APP_APLICACIONES › `cambios`.
2. En la PC (con los Excel cerrados): doble clic en `2 - Pasar cambios de la app a los Excel.cmd`.
   - Hace una copia de respaldo de cada Excel en la carpeta `_respaldos` que está al lado del Excel.
   - Escribe las OT nuevas (con número siguiente: OT-, GAR-, MAC-) y las fechas de realización.
   - Deja todo anotado en `registro_importaciones.txt` y regenera `datos_app.json`.
3. Importá de nuevo `datos_app.json` en la app: los cambios ya pasados se borran solos del celular.

## Archivos
- `herramientas/config.json`: dónde está el Excel de cada cliente. Si movés un Excel, cambiá la ruta acá.
- Los Excel usan las mismas hojas: `ROTACIONES` (lotes), `OT_CAMPAÑA` (una fila por OT) e `INSUMOS_OT` (una fila por producto).
- Se necesita Python con `openpyxl` y `lxml` (ya están instalados en esta PC). No hace falta Excel para sincronizar.

## Subir la app a GitHub (como se hizo con muestreo)
En github.com › repositorio macoragro › Add file › Upload files › arrastrar la carpeta `aplicaciones` (dentro de `app_web`) › Commit. En uno o dos minutos queda publicada.
