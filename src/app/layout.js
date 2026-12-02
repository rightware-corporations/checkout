import "@/frontend/styles/global.css";
import "@/frontend/styles/commercial-v11.css";
export const metadata = {
  title: "ORDERX — Gestão de encomendas",
  robots: { index: false, follow: false },
};
export default function Layout({ children }) {
  return (
    <html lang="pt-MZ">
      <body>{children}</body>
    </html>
  );
}
