import { demoEnabled } from "@/shared/demo-mode.mjs";
import styles from "./support-link.module.css";

const message = "Olá, Larson! Preciso de ajuda com a ORDERX.";
const url = "https://wa.me/258852160485?text=" + encodeURIComponent(message);

export function SupportLink() {
  if (!demoEnabled() && process.env.ORDERX_COMMERCIAL!=="1") return null;
  return (
    <a className={styles.support} href={url} target="_blank" rel="noopener noreferrer"
       aria-label="Suporte ORDERX com Larson Boane pelo WhatsApp (abre numa nova janela)">
      <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#0a8045" d="M12 1a11 11 0 0 0-9.54 16.48L1 23l5.65-1.39A11 11 0 1 0 12 1Z"/>
        <path fill="white" d="M8 6.5c-.5 0-1.8 1.2-1.8 2.8 0 3.2 5.1 8.4 9 8.4 1.5 0 2.6-1.2 2.6-2.5 0-.4-2.9-1.8-3.2-1.7l-1.3 1.6a9 9 0 0 1-4.2-4l1.2-1.5-1.2-3.1Z"/>
      </svg>
      <span>Suporte WhatsApp<small>Larson Boane</small></span>
    </a>
  );
}
