package com.beneficiodiario.controldiario;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Enlaces de invitación a una cuenta compartida: {@code https://app.beneficiodiario.com/unirse/<código>}. */
final class InviteLink {

    /** Igual que {@code routes.accountInvite} en src/lib/site.ts y que el intent-filter del manifiesto. */
    private static final String PATH = "/unirse/";

    /** El código y, si acaso, lo que añaden algunos chats (?fbclid=…), que se descarta. */
    private static final Pattern TOKEN = Pattern.compile("([A-Za-z0-9_-]+)/?(?:[?#].*)?");

    private InviteLink() {}

    /**
     * URL que debe abrir la app, o null si no es una invitación de su propio servidor.
     * Cualquier app del móvil puede mandar un enlace a la actividad: aquí solo pasa el código.
     */
    static String resolve(String serverUrl, String link) {
        if (serverUrl == null || link == null) return null;
        String prefix = serverUrl + PATH;
        if (!link.startsWith(prefix)) return null;
        Matcher token = TOKEN.matcher(link.substring(prefix.length()));
        return token.matches() ? prefix + token.group(1) : null;
    }
}
