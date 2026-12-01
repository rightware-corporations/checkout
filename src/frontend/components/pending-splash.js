"use client";
import { useFormStatus } from "react-dom";
import { useLinkStatus } from "next/link";
import "./pending-splash.css";

// Splash shown only while the enclosing form's real request is in flight (no timer, no delay):
// it disappears as soon as the server answers, so redirects, errors and 404s are untouched.
export function SubmitSplash({ label }) {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return <div className="ox-splash" role="status" aria-live="polite">
    <img src="/brand/negativo.svg" alt="ORDERX" width="200" height="39"/>
    <span>{label}</span>
    <i className="ox-splash-bar" aria-hidden="true"/>
  </div>;
}

// Navigation in progress for a rail link (prefetch disabled): fixed band, no layout shift.
export function NavPending() {
  const { pending } = useLinkStatus();
  return pending ? <i className="ox-nav-pending" role="progressbar" aria-label="A carregar"/> : null;
}
