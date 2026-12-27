# Inmuebles y patrimonio neto

Código: `src/features/property` y `src/features/dashboard/wealth.ts`.

## Cuánto vale un inmueble

1. Se parte del último valor que puso la persona: su última valoración o, si no hay, el precio de compra.
2. Si es una vivienda en España, en euros y con comunidad autónoma, se actualiza con el Índice de Precios de Vivienda (IPV) del INE: valor × índice del último trimestre ÷ índice del trimestre de ese valor, redondeado a 100 €. La persona puede apagarlo en cada inmueble.
3. Si el INE no responde, se usa el último índice guardado; si nunca se ha podido leer, cuenta el último valor de la persona. En pantalla se dice siempre de dónde sale la cifra, hasta qué trimestre llega y que es una estimación.

El IPV no mide locales, garajes ni terrenos, y empieza en 2007: ahí solo cuentan los valores de la persona.

**Fuente**: API pública del INE, sin clave (`https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/<serie>?nult=200`), licencia CC BY 4.0. La cita en pantalla usa la fórmula de su aviso legal para datos elaborados. Se consulta como mucho una vez al día por comunidad y se guarda en la caché de precios.

**Si el último trimestre se queda parado**, es que el INE ha cambiado de base: crea series nuevas y deja de actualizar las anteriores. Hay que sacar los códigos de `TABLAS_OPERACION/IPV` y cambiarlos en `regions.ts`. `LIVE=1 npx vitest run src/features/property/house-price-index.live.test.ts` lo comprueba.

## Patrimonio neto

Cuentas + inversiones + carteras + inmuebles (la parte de la persona) − deudas.

- Son deudas las hipotecas y los préstamos de Recurrentes con saldo pendiente y sin terminar, y las hipotecas apuntadas en un inmueble.
- Una hipoteca de Recurrentes vinculada a un inmueble cuenta una sola vez, y solo se puede vincular a uno.
- Una cuenta o tarjeta en negativo ya resta en Cuentas. En el desglose aparece en «lo que debes», y las demás cuentas en «lo que tienes», para que la resta dé el total.
- Si el inmueble es de varios, el valor cuenta por el porcentaje de la persona. La deuda cuenta entera, salvo que se marque que es de todos los propietarios.

## La gráfica y «este mes»

- Entre dos valores de un inmueble, la diferencia se reparte día a día: apuntar un valor nuevo no parece una ganancia de un día para otro.
- Las deudas de Recurrentes se reconstruyen hacia atrás con los cargos marcados; las apuntadas en un inmueble bajan con su cuota y su interés.
- Antes del primer dato que se conoce (la compra, el alta de la deuda) cuentan igual que en él. Así, añadir una casa o una hipoteca mueve toda la gráfica y no crea un salto.
- Los tipos de cambio son los de hoy en todas las fechas.
