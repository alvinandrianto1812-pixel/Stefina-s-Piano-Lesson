import { useEffect } from "react";
import { createPortal } from "react-dom";

export default function Modal({ children, maxWidth = 480, onClose }) {
  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, []);

  return createPortal(
    <div
      // Lenis (SmoothScrollProvider) intercepts wheel events on the page;
      // this lets the modal's own content scroll natively instead.
      data-lenis-prevent
      className="stage-backdrop portal-ui"
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: "1rem",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: 16,
          padding: "1.5rem",
          width: "100%",
          maxWidth,
          maxHeight: "calc(var(--vh-full) * 0.9)",
          overflowY: "auto",
          boxShadow: "0 20px 60px rgba(39,41,37,0.25)",
        }}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
