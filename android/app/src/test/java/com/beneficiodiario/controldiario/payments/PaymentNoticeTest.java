package com.beneficiodiario.controldiario.payments;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import com.beneficiodiario.controldiario.payments.PaymentNotice.Kind;
import org.junit.Test;

/** Textos y comercios inventados. */
public class PaymentNoticeTest {

    private static void pays(String title, String text, String amount) {
        PaymentNotice notice = PaymentNotice.read(title, text);
        assertEquals(text, Kind.PAYMENT, notice.kind);
        assertEquals(text, amount, notice.amount);
        assertEquals(text, title, notice.merchant);
    }

    private static void is(Kind kind, String title, String text) {
        PaymentNotice notice = PaymentNotice.read(title, text);
        assertEquals(title + " / " + text, kind, notice.kind);
        assertNull(notice.amount);
        assertNull(notice.merchant);
    }

    @Test
    public void leeUnPagoEnVariosIdiomas() {
        pays("Café Inventado", "1,70 € con Visa ••1234", "1,70 €");
        pays("Invented Café", "£1.70 with Example Bank ••0767", "£1.70");
        pays("Cafè Inventat", "1,70 € amb Visa ••1234", "1,70 €");
        pays("Café Inventé", "1,70 € avec Carte Exemple ••1234", "1,70 €");
        pays("Café Erfunden", "1,70 € mit Beispielbank ••1234", "1,70 €");
        pays("Caffè Inventato", "1,70 € con Carta Esempio ••1234", "1,70 €");
        pays("Café Inventado Lda", "1,70 € com Cartão Exemplo ••1234", "1,70 €");
        pays("Kafé Påhittat", "120,00 kr med Exempelbanken ••1234", "120,00 kr");
        pays("Café Inventado", "1,70 € pagados con Visa ••1234", "1,70 €");
        pays("Café Inventado", "1,70 € · Visa ••1234", "1,70 €");
    }

    @Test
    public void leeCualquierFormatoDeImporte() {
        pays("Muebles", "1.234,56 € con Visa ••1234", "1.234,56 €");
        pays("Muebles", "€1,234.56 with Visa ••1234", "€1,234.56");
        pays("Muebles", "1\u202f234,56\u00a0€ avec Visa •• 1234", "1 234,56 €");
        pays("Muebles", "CHF 1’234.50 mit Visa ····1234", "CHF 1'234.50");
        pays("Muebles", "EUR 12 con Visa **1234", "EUR 12");
        pays("Muebles", "12,50 EUR con Visa ••••1234", "12,50 EUR");
        pays("Muebles", "US$12.50 con Visa ••1234", "US$12.50");
        pays("Muebles", "¥1,500 with Visa ••1234", "¥1,500");
        pays("Muebles", "39,99 zł with Visa ••1234", "39,99 zł");
        pays("Muebles", "\u200e12,50\u00a0€\u200f con Visa ••1234", "12,50 €");
    }

    @Test
    public void laTarjetaPuedeLlamarseComoSea() {
        pays("Café Inventado", "5,00 € con Tarjeta Cashback Rewards ••1234", "5,00 €");
        pays("Café Inventado", "£5.00 with 1st Example 24 ••1234", "£5.00");
    }

    @Test
    public void unaDevolucionOUnPagoRechazadoNoEsUnGasto() {
        String[] texts = {
            "5,00 € devueltos a Visa ••1234",
            "Devolución de 5,00 € con Visa ••1234",
            "5,00 € reembolsados con Visa ••1234",
            "Pago de 5,00 € con Visa ••1234 rechazado",
            "5,00 € con Visa ••1234 no se ha podido completar",
            "£5.00 refunded with Visa ••1234",
            "£5.00 with Visa ••1234 was declined",
            "£5.00 payment cancelled with Visa ••1234",
            "5,00 € remboursés avec Visa ••1234",
            "Paiement de 5,00 € refusé avec Visa ••1234",
            "5,00 € erstattet mit Visa ••1234",
            "5,00 € mit Visa ••1234 abgelehnt",
            "5,00 € rimborsati con Visa ••1234",
            "5,00 € reembolsados com Visa ••1234",
            "5,00 € retornats amb Visa ••1234",
        };
        for (String text : texts) is(Kind.IGNORED, "Café Inventado", text);
        // Si solo lo dice el título, puede ser también un comercio que se llame así: se avisa, pero no se envía.
        is(Kind.UNREAD, "Pago rechazado", "5,00 € con Visa ••1234");
        is(Kind.UNREAD, "Payment declined", "£5.00 with Visa ••1234");
    }

    @Test
    public void loQueNoSeEntiendeNoSeEnvia() {
        String[] texts = {
            "5,00 € to Visa ••1234",
            "5,00 € återförda till Visa ••1234",
            "-5,00 € con Visa ••1234",
            "+5,00 € con Visa ••1234",
            "5,00 € (4,30 £) con Visa ••1234",
            "Has pagado 5,00 € a Café Inventado",
            "5,00 € con Visa",
            "5 € de regalo en tu próximo viaje",
            "Saldo: 5,00 € con Visa ••1234",
        };
        for (String text : texts) is(Kind.UNREAD, "Café Inventado", text);
        is(Kind.UNREAD, "Has pagado 5,00 €", "Café Inventado");
        is(Kind.UNREAD, "Café 5,00 €", "5,00 € con Visa ••1234");
        StringBuilder name = new StringBuilder();
        for (int i = 0; i < 40; i++) name.append("larguísimo ");
        is(Kind.UNREAD, "Café Inventado", "5,00 € con " + name + "••1234");
    }

    @Test
    public void unAvisoSinDineroSeIgnora() {
        is(Kind.IGNORED, "Vuelo XX 1234", "Embarque a las 10:20, puerta 12");
        is(Kind.IGNORED, "Google Wallet", "Tu tarjeta ••1234 ya está lista para pagar");
        is(Kind.IGNORED, null, null);
        is(Kind.IGNORED, "", "");
    }

    @Test
    public void sinComercioSeEnviaSinEl() {
        for (String title : new String[] { null, "", "Google Wallet", "Google Pay", "Wallet" }) {
            PaymentNotice notice = PaymentNotice.read(title, "1,70 € con Visa ••1234");
            assertEquals(Kind.PAYMENT, notice.kind);
            assertNull(notice.merchant);
        }
    }
}
