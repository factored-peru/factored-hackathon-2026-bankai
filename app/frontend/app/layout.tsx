import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import "./globals.css";
import { LocaleProvider } from "../components/LocaleProvider";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-instrument-sans",
});

export const metadata: Metadata = {
  title: "Bankai — Soporte de Disputas",
  description: "Simulación de soporte de disputas para cliente y backoffice.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className={instrumentSans.className}><LocaleProvider>{children}</LocaleProvider></body>
    </html>
  );
}
