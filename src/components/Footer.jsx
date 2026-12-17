// src/components/Footer.jsx

import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer
      className="brand-footer py-10 mt-10"
      style={{
        paddingBottom: "calc(2.5rem + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div className="max-w-7xl mx-auto px-4 lg:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        {/* Brand */}
        <div className="flex items-start md:items-center gap-4">
          <Link to="/" className="tap inline-flex items-center">
            {/* Gunakan wordmark versi terang agar kontras di footer gelap */}
            <img
              src="/brand/gurunada_final_light-03.png"
              alt="Gurunada"
              className="h-8 w-auto select-none"
              draggable={false}
            />
            <span className="sr-only">Gurunada</span>
          </Link>
          <p className="text-sm opacity-80 leading-snug">
            Learn piano from scratch to mastery with our expert teachers.
          </p>
        </div>

        {/* Copyright */}
        <div className="text-xs md:text-sm opacity-80 text-center md:text-right flex items-center justify-center md:justify-end gap-2">
          <span>
            Gurunada Est. 2025 · © {new Date().getFullYear()} All rights
            reserved.{" "}
          </span>
          <span className="inline-flex items-center rounded px-1.5 py-0.5 bg-[#F8F6ED]/10 border border-[#D1A799]/30">
            <img
              src="/brand/gurunada_final_light-02.png"
              alt="Gurunada logo"
              className="h-5 md:h-6 w-auto select-none"
              draggable={false}
            />
          </span>
        </div>
      </div>
    </footer>
  );
}
