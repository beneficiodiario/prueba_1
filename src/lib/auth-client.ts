"use client";

import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/**
 * Cliente de autenticación para componentes de cliente.
 *
 *   authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" })   // envía el código de 6 cifras
 *   authClient.signIn.emailOtp({ email, otp })                              // entra (y crea la cuenta la primera vez)
 *   authClient.signIn.email({ email, password })
 *   authClient.signUp.email({ name, email, password })
 *   authClient.signIn.social({ provider: "google" | "twitter", callbackURL: "/app" })
 *   authClient.requestPasswordReset({ email, redirectTo: "/restablecer" })
 *   authClient.resetPassword({ newPassword, token })
 *   authClient.signOut()
 *   authClient.useSession()
 */
export const authClient = createAuthClient({
  plugins: [emailOTPClient()],
  // `useSession` solo se usa en la cabecera pública: basta con preguntar al cargar. Sin
  // volver a preguntar al recuperar el foco ni cada X segundos (cada consulta es una
  // petición al servidor y, con sesión, un comando de Redis).
  sessionOptions: { refetchOnWindowFocus: false, refetchInterval: 0 },
});

export const { useSession, signIn, signUp, signOut } = authClient;
