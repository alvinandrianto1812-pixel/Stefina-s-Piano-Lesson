import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthProvider";
import { WA_SIBLING } from "../lib/waLinks";

/**
 * Shows the waiting-list pages to everyone except a signed-in student.
 * UI only: the submit_registration RPC still accepts a student's request.
 */
export default function RegistrationGate({ children }) {
  const { user, isStudent } = useAuth();

  // Never wait for the role here: a slow lookup would hide the form from an
  // applicant, or unmount it and lose what they typed.
  if (!(user && isStudent)) return children;

  return (
    <div className="status-page">
      <h1 style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)" }}>
        You Are Already Registered
      </h1>
      <p style={{ maxWidth: "48ch" }}>
        Your account is already registered as a Gurunada student, so there is no
        need to join the waiting list again. To register a sibling, please
        contact the studio on WhatsApp.
      </p>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "0.75rem",
        }}
      >
        <Link to="/student" className="btn btn--primary">
          Go to My Portal
        </Link>
        <a
          href={WA_SIBLING}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost"
        >
          Register a Sibling on WhatsApp
        </a>
      </div>
    </div>
  );
}
