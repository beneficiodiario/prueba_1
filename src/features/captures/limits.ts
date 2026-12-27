/** Dirección que recibe los pagos. La misma, escrita en Java, en `PaymentSender.java` (lo comprueba `android.test.ts`). */
export const CAPTURE_PATH = "/api/public/pagos";

export const MAX_CAPTURE_DEVICES = 10;
/** Pagos por confirmar. Con la bandeja llena no entran más: el móvil Android los guarda y lo vuelve a intentar. */
export const MAX_PENDING_PAYMENTS = 200;
export const DEVICE_NAME_MAX = 40;
/** Tiempo que se recuerda un pago ya confirmado o descartado, por si su aviso se repite. */
export const RESOLVED_DAYS = 30;
