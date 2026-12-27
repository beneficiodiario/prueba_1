package com.beneficiodiario.controldiario.payments;

/** Google Wallet puede volver a publicar el mismo aviso (al cargar el logotipo, por ejemplo). Clase pura, sin Android. */
final class RepeatedNotice {

    /** Igual que SAME_PAYMENT_MS en src/features/captures/receive.ts. */
    private static final long WINDOW_MS = 2 * 60_000;

    private RepeatedNotice() {}

    /** ¿Es el mismo aviso otra vez? Con el mismo contenido, pero más tarde, es otra compra igual. */
    static boolean is(long seenAt, long postedAt) {
        return Math.abs(postedAt - seenAt) <= WINDOW_MS;
    }
}
