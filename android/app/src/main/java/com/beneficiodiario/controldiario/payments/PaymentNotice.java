package com.beneficiodiario.controldiario.payments;

import java.text.Normalizer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Lee un aviso de Google Wallet: el título es el comercio y el texto, el importe con la tarjeta
 * («1,70 € con Visa ••1234»). Google no documenta ese formato: aquí solo pasa lo que se reconoce entero, y
 * lo que nombra dinero de otra manera cuenta como no leído, para que la persona lo sepa. Clase pura, sin Android.
 */
final class PaymentNotice {

    enum Kind {
        /** Pago hecho: se envía. */
        PAYMENT,
        /** Nombra dinero, pero no se entiende: no se envía nada y se le dice a la persona. */
        UNREAD,
        /** Devolución, pago rechazado, oferta, tarjeta de embarque… */
        IGNORED,
    }

    private static final int MAX_LENGTH = 300;
    private static final int MERCHANT_MAX = 120;

    private static final String NUMBER = "\\d(?:[\\d.,' ]*\\d)?";
    /** «€», «US$», «EUR» o las monedas europeas que se escriben con letras. */
    private static final String CURRENCY = "(?:\\p{Lu}{0,3}\\p{Sc}|(?<!\\p{L})(?:\\p{Lu}{3}|kr|zł|Kč|Ft|lei|лв)(?!\\p{L})\\.?)";
    private static final Pattern MONEY = Pattern.compile(CURRENCY + " ?" + NUMBER + "|" + NUMBER + " ?" + CURRENCY);
    /** Últimas cifras de la tarjeta: «••1234», «···· 1234», «**1234». Una oferta o un billete no las llevan. */
    private static final Pattern CARD_ENDING = Pattern.compile("(?:[•·∙●*]{2,}|\\.{3,}) ?\\d{2,5}$");

    /** Entre el importe y la tarjeta: «con», o solo un separador. Una devolución va «a» la tarjeta, no «con» ella. */
    private static final Pattern PAID_WITH = Pattern.compile(
        "^ ?(?:[·•|–—:,-] |.*(?<!\\p{L})(?:with|con|amb|com|avec|mit|met|med)(?!\\p{L}))",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE
    );

    /** Dinero que vuelve o que no se llegó a cobrar, en los idiomas más probables. Trozos de palabra, sin tildes. */
    private static final Pattern NOT_CHARGED = Pattern.compile(
        "refund|return|revers|cancel|declin|reject|denied|refus|fail|unsuccess|not complet|couldn|pending" +
        "|reembols|devol|devuel|reintegr|anulad|rechaz|deneg|fallid|no se (?:ha )?p[ou]d|pendiente|insuficien" +
        "|estorn|recusad|negad|falhou|rebutj|retorn|anul.?lad" +
        "|rembours|annul|echou|echec|attente" +
        "|erstatt|storn|abgelehnt|fehlgeschlagen|ausstehend" +
        "|rimbors|rifiut|respint|non riuscit" +
        "|terugbeta|geweigerd|mislukt|geannuleerd|aterbetal|nekad|avvist"
    );

    final Kind kind;
    /** Importe tal como lo escribe el aviso, con su moneda. Lo interpreta el servidor. */
    final String amount;
    /** Null si el título no dice el comercio. */
    final String merchant;

    private PaymentNotice(Kind kind, String amount, String merchant) {
        this.kind = kind;
        this.amount = amount;
        this.merchant = merchant;
    }

    static PaymentNotice read(CharSequence rawTitle, CharSequence rawText) {
        String title = clean(rawTitle);
        String text = clean(rawText);
        Matcher money = MONEY.matcher(text);
        if (!money.find()) return new PaymentNotice(MONEY.matcher(title).find() ? Kind.UNREAD : Kind.IGNORED, null, null);
        if (NOT_CHARGED.matcher(plain(text)).find()) return new PaymentNotice(Kind.IGNORED, null, null);

        Matcher card = CARD_ENDING.matcher(text);
        boolean understood =
            text.length() <= MAX_LENGTH &&
            money.start() == 0 &&
            card.find() &&
            card.start() >= money.end() &&
            PAID_WITH.matcher(text.substring(money.end(), card.start())).find() &&
            // «5 € (4,30 £) con…» o «Pago rechazado» en el título: mejor preguntar que inventar.
            !MONEY.matcher(text.substring(money.end())).find() &&
            !MONEY.matcher(title).find() &&
            !NOT_CHARGED.matcher(plain(title)).find();
        if (!understood) return new PaymentNotice(Kind.UNREAD, null, null);
        return new PaymentNotice(Kind.PAYMENT, money.group(), merchantOf(title));
    }

    private static String merchantOf(String title) {
        if (title.isEmpty() || title.matches("(?i)(?:Google )?(?:Wallet|Pay)|Cartera de Google")) return null;
        return title.length() > MERCHANT_MAX ? title.substring(0, MERCHANT_MAX) : title;
    }

    /** En una línea, sin marcas invisibles y con los espacios y apóstrofos corrientes. */
    private static String clean(CharSequence value) {
        if (value == null) return "";
        return Normalizer.normalize(value, Normalizer.Form.NFKC)
            .replaceAll("\\p{Cf}", "")
            .replace('’', '\'')
            .replaceAll("[\\p{Z}\\s\\p{Cc}]+", " ")
            .trim();
    }

    /** Sin tildes ni mayúsculas, para buscar palabras. */
    private static String plain(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{Mn}", "").toLowerCase(java.util.Locale.ROOT);
    }
}
