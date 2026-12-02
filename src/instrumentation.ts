/** Se ejecuta una vez al arrancar el servidor: deja constancia de si el correo funciona y de la IP del cliente. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { checkMailSetup } = await import("./server/mailer");
    console.info(await checkMailSetup());
    const { clientIpSetupWarning } = await import("./features/auth/ip-setup");
    const ipWarning = clientIpSetupWarning();
    if (ipWarning) console.warn(ipWarning);
  }
}
