import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Privacy Proxy — AI Privacy Shield',
  description: 'Obfuscate sensitive data before it reaches cloud AI models. Use frontier AI without leaking PII or business-proprietary information.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
