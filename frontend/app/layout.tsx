import { Providers } from "./providers";
import "./globals.css";

export const metadata = {
  title: "StagePass — Concert Tickets",
  description: "Reserve and book VIP, Front Row, and General Admission concert tickets in USD.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
