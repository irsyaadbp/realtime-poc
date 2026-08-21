import type { Metadata } from "next";
import "./globals.css";
import "./destijl.css";

export const metadata: Metadata = {
  title: {
    default: "Live Score Realtime Comparison",
    template: "%s | Live Score Realtime Comparison"
  },
  description: "Compare Firebase RTDB, Cloud Firestore, and Custom DB plus SSE for live score updates.",
  openGraph: {
    title: "Live Score Realtime Comparison",
    description: "Compare Firebase RTDB, Cloud Firestore, and Custom DB plus SSE for live score updates.",
    type: "website"
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}