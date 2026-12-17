import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  icons: { icon: "/brand/niblie-cat-icon.png", apple: "/brand/niblie-cat-icon.png" },
  title: { default: "Niblie — A little closer", template: "%s · Niblie" },
  description:
    "A private, self-hosted home for your animal cameras, profiles and recordings.",
};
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
