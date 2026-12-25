import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

const sans = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "Nông Trại Agent",
  description: "Bảng điều khiển 3D cho hệ thống AI Agent dạng nông trại sản xuất",
};

export const viewport: Viewport = { themeColor: "#FFF6EC" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={sans.variable}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
