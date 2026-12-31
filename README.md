# SIAP Autofill — Userscript para automatizar formularios de producción

![Portada de SIAP Autofill](docs/portada.webp)

Script de **Tampermonkey/Greasemonkey** que elimina la captura manual repetitiva en el formulario de producción de **Harina y Aceite de Pescado** del sistema SIAP. Con solo ingresar el **peso total**, calcula y rellena automáticamente las cantidades, pesos y demás campos de cada producto, igual que lo hacía antes una hoja de Excel.

Nunca envía el formulario por sí solo: la persona siempre revisa y confirma.

## Vista previa

Panel del script sobre un formulario de prueba (el sistema real es privado): al escribir el peso total calcula en vivo las cantidades de harina y aceite.

![Panel de SIAP Autofill](docs/panel.png)

## Qué hace

- Panel flotante dentro de la página con campos de **N° de guía, N° de lote, fecha de producción y peso total**.
- Calcula la cantidad de **harina** y **aceite** usando el rendimiento (`total harina / total materia prima` y `total aceite / total materia prima`), replicando el redondeo de la hoja de Excel original para que los resultados coincidan al 100 %.
- Completa campos de texto y listas desplegables disparando los eventos que la página espera, incluidas las tarjetas generadas dinámicamente (segunda tarjeta en adelante).
- Lanza la búsqueda de *Productos procesados* y soporta formularios dentro de **varios `<iframe>`**, eligiendo el frame correcto para mostrar un único panel.
- **Persiste** los valores entre recargas (`GM_setValue`) y permite minimizar el panel.
- Admite el formato de fecha `dd/mm/aaaa`.

## Instalación

1. Instala una extensión de userscripts: [Tampermonkey](https://www.tampermonkey.net/) o Violentmonkey.
2. Crea un nuevo script y pega el contenido de [`siap-autocompletar.user.js`](siap-autocompletar.user.js) (o ábrelo en modo *raw* para que la extensión lo instale).
3. Entra al formulario de producción en `https://siap.aciis.services/`; el panel aparece cuando detecta el formulario.

## Configuración

Al inicio del script, en la sección `CONFIGURACIÓN`, edita los valores que cambian poco:

| Constante | Significado |
| --- | --- |
| `LOTE_DEFAULT` | N° de lote por defecto |
| `TOTAL_HARINA_DEFAULT` | Total de harina del periodo (celda B30 del Excel) |
| `TOTAL_ACEITE_DEFAULT` | Total de aceite del periodo (celda B31) |
| `TOTAL_MP_DEFAULT` | Total de materia prima del periodo (celda B32) |

Los totales también se pueden ajustar desde el panel.

## Tecnologías

JavaScript (vanilla) · API de userscripts (`GM_setValue`, `GM_getValue`, `GM_addStyle`) · manipulación de DOM, eventos sintéticos y `iframes`.

## Aviso

Herramienta de uso personal para agilizar la captura de datos. Revisa siempre los valores antes de enviar el formulario.
