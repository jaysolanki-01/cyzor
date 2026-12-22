import type { Metadata } from "next";
import { Lexend_Deca, Sora } from "next/font/google";
import "./globals.css";

const lexend = Lexend_Deca({ variable: "--font-lexend", subsets: ["latin"] });
const sora = Sora({ variable: "--font-sora", subsets: ["latin"], weight: "700" });

export const metadata: Metadata = {
  title: { default: "CYZOR", template: "%s | CYZOR" },
  description: "Plan • Deliver • Report. Client delivery and monthly reports by Sarvopaya.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${lexend.variable} ${sora.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
