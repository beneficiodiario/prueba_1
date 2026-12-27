package com.beneficiodiario.controldiario;

/**
 * Cuándo hay que volver a pedir la huella. Solo cuenta el tiempo: ni pantallas ni ajustes, para poder probarlo.
 *
 * Vive lo que vive el proceso: si Android lo cierra, la app arranca bloqueada.
 */
final class LockState {

    /** Segundos fuera de la app que se pueden elegir en Ajustes. */
    private static final int[] DELAYS = { 0, 60, 300 };

    private static final long STILL_HERE = -1;

    private boolean unlocked;
    private long leftAt = STILL_HERE;

    static boolean isValidDelay(int seconds) {
        for (int delay : DELAYS) if (delay == seconds) return true;
        return false;
    }

    boolean isLocked() {
        return !unlocked;
    }

    void unlock() {
        unlocked = true;
    }

    void lock() {
        unlocked = false;
        leftAt = STILL_HERE;
    }

    /** `now` tiene que venir de un reloj que no se pueda atrasar cambiando la hora del móvil. */
    void leave(long now) {
        if (leftAt == STILL_HERE) leftAt = now;
    }

    void comeBack(long now, long delayMs) {
        if (leftAt != STILL_HERE && now - leftAt >= delayMs) unlocked = false;
        leftAt = STILL_HERE;
    }
}
