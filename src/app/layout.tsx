import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Footer } from "@/components/site/Footer";
import { FloatingHelp } from "@/components/site/FloatingHelp";
import { Navbar } from "@/components/site/Navbar";
import { ToastProvider } from "@/components/ui/Toast";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} — Send files anywhere with a code`,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "Send a file from one device and receive it on another with a 6-digit code. Files go straight from device to device. Free, no sign-up, up to 10 GB.",
  applicationName: APP_NAME,
  keywords: ["file transfer", "send large files", "6-digit code", "file sharing", "send files between devices"],
  openGraph: {
    title: `${APP_NAME} — Send files anywhere with a code`,
    description: "Send from one device, receive on another with a 6-digit code. Free, up to 10 GB.",
    type: "website",
    siteName: APP_NAME,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f5f0",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <ToastProvider>
          <Navbar />
          <div className="flex-1">{children}</div>
          <Footer />
          <FloatingHelp />
        </ToastProvider>
      </body>
    </html>
  );
}
