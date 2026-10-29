import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "{{APP_NAME}}",
  description:
    "Cloud Run full-stack web application built with Next.js 16, Tailwind CSS v4, and FastAPI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
