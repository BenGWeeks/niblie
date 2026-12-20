import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./dashboard.css";
import "./access-forms.css";
import "./review-media.css";
export const metadata: Metadata = {
  title: { default: "Niblie — A little closer", template: "%s · Niblie" },
  appleWebApp: { capable: true, title: "Niblie" },
  description:
    "A private, self-hosted home for your animal cameras, profiles and recordings.",
};
export const viewport: Viewport = { themeColor: "#faf9f5" };

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
