import type { Metadata, Viewport } from "next";
import { LanguageProvider } from "@/components/language";
import { requestLanguage, serverTranslator } from "@/lib/server-language";
import "./globals.css";
import "./dashboard.css";
import "./access-forms.css";
import "./review-media.css";
export async function generateMetadata(): Promise<Metadata> {
  const tr = await serverTranslator();
  return {
    title: { default: tr("Niblie — A little closer"), template: "%s · Niblie" },
    appleWebApp: { capable: true, title: "Niblie" },
    description: tr(
      "A private, self-hosted home for your animal cameras, profiles and recordings.",
    ),
  };
}
export const viewport: Viewport = { themeColor: "#faf9f5" };

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const language = await requestLanguage();
  return (
    <html lang={language}>
      <body>
        <LanguageProvider initialLanguage={language}>
          {children}
        </LanguageProvider>
      </body>
    </html>
  );
}
