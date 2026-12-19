// src/main.jsx
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import "./lib/passwordRecovery.js"; // must run at startup, see the file
import App from "./App.jsx";
import { AuthProvider } from "./contexts/AuthProvider.jsx";
import ClickSpark from "./components/ClickSpark.jsx";
import SmoothScrollProvider from "./contexts/SmoothScrollProvider.jsx";
import "./styles/global.css";
import ErrorBoundary from "./components/ErrorBoundary";
import { HelmetProvider } from "react-helmet-async";
import { Toaster } from "react-hot-toast";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <HelmetProvider>
        <BrowserRouter>
          <SmoothScrollProvider>
            <AuthProvider>
              <Toaster
                position="top-right"
                toastOptions={{
                  style: { color: "var(--charcoal)" },
                  success: { iconTheme: { primary: "var(--success)", secondary: "#fff" } },
                  error: { iconTheme: { primary: "var(--danger)", secondary: "#fff" } },
                }}
              />
              <ClickSpark
                sparkColor="#B98474"
                sparkSize={13}
                sparkRadius={20}
                sparkCount={8}
                duration={700}
              >
                <App />
              </ClickSpark>
            </AuthProvider>
          </SmoothScrollProvider>
        </BrowserRouter>
      </HelmetProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
