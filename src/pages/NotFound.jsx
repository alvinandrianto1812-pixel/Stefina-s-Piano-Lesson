import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="status-page">
      <h1 style={{ fontSize: "var(--fs-h1)" }}>404</h1>
      <p>Halaman tidak ditemukan.</p>
      <Link to="/" className="btn btn--primary">
        Kembali ke Beranda
      </Link>
    </div>
  );
}
