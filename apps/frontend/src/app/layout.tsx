import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

export const metadata: Metadata = {
  title: "WootChat — WhatsApp Automation",
  description: "Internal WhatsApp cold outreach automation platform",
};

const sans = Plus_Jakarta_Sans({ 
  subsets: ['latin'], 
  variable: '--font-sans',
});

const mono = JetBrains_Mono({ 
  subsets: ['latin'], 
  variable: '--font-mono',
});

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${sans.variable} ${mono.variable} font-sans antialiased text-[#191919] bg-[#faf9f7]`}>
        {children}
      </body>
    </html>
  );
}
