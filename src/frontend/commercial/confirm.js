"use client";
export default function Confirm({ message, children, className }) {
  return (
    <button
      className={className}
      onClick={(e) => {
        if (message && !window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
