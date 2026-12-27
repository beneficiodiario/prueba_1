package com.beneficiodiario.controldiario;

import androidx.annotation.Nullable;

/**
 * Botones del widget de accesos rápidos.
 *
 * El intent lleva solo el nombre del botón y la dirección sale de aquí: MainActivity está abierta a otras apps y
 * no debe cargar una dirección que le manden.
 */
enum QuickAction {
    EXPENSE("expense", "/app/movimientos?nuevo=gasto"),
    INCOME("income", "/app/movimientos?nuevo=ingreso"),
    SCAN("scan", "/app/escanear");

    static final String EXTRA = "com.beneficiodiario.controldiario.QUICK_ACTION";

    final String id;
    private final String path;

    QuickAction(String id, String path) {
        this.id = id;
        this.path = path;
    }

    /** Dirección que hay que abrir, o null si la app no se ha abierto desde un botón del widget. */
    @Nullable
    static String resolve(@Nullable String serverUrl, @Nullable String id) {
        if (serverUrl == null || id == null) return null;
        for (QuickAction action : values()) {
            if (action.id.equals(id)) return serverUrl.replaceAll("/+$", "") + action.path;
        }
        return null;
    }
}
