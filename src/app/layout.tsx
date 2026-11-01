import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
});

export const metadata: Metadata = {
  // cada pantalla pone su nombre y la pestaña queda "Cobranza | Sistema de Cobranza"
  title: { default: "Sistema de Cobranza", template: "%s | Sistema de Cobranza" },
  description: "Sistema de administración y cobranza.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es-MX"
      className={`${outfit.variable} h-full antialiased font-outfit`}
    >
      <body className="min-h-full flex flex-col font-outfit">
        <ConfirmProvider>{children}</ConfirmProvider>
        <Toaster />
      </body>
    </html>
  );
}
