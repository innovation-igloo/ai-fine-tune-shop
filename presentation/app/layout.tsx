import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import type { ReactNode } from "react";
import { NavRail } from "@/components/nav-rail";
import { SettingsProvider } from "@/components/settings-provider";
import "./globals.css";

// Snowflake theme fonts. next/font downloads them at build time and serves them from the app.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: "AI Fine-Tune Shop",
  description: "Cortex Training and Custom Training in Snowflake, side by side.",
};

// Runs before paint so the saved theme never flashes. Light is the default, like the Snowflake theme.
const themeScript = `try{if(localStorage.getItem("theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="backdrop min-h-screen">
        <Script id="theme" strategy="beforeInteractive">{themeScript}</Script>
        <SettingsProvider>
          <div className="flex min-h-screen">
            <NavRail />
            <main className="min-w-0 flex-1 px-5 py-8 sm:px-8 lg:px-10">{children}</main>
          </div>
        </SettingsProvider>
      </body>
    </html>
  );
}
