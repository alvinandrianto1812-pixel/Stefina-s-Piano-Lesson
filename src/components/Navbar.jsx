// src/components/Navbar.jsx
import { useState, useEffect, useRef, useLayoutEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import NavAnimation from "./NavAnimation";
import { gsap } from "gsap";
import { prefersReducedMotion } from "../lib/motion";
import { useAuth } from "../contexts/AuthProvider";

// BARU
const DROPDOWN_GROUPS = [
  {
    label: "About",
    items: [
      { to: "/about-us", label: "About Us", desc: "Our story & vision" },
      {
        to: "/our-teachers",
        label: "Our Teachers",
        desc: "Meet the educators",
      },
      {
        to: "/our-services",
        label: "Our Services",
        desc: "Lessons, freq & duration",
      },
      {
        to: "/our-policy",
        label: "Policy & FAQ",
        desc: "Studio guidelines & answers",
      },
    ],
  },
  {
    label: "Media",
    items: [
      { to: "/media", label: "Gallery", desc: "Photos & videos gallery" },
      { to: "/events", label: "Events", desc: "Concerts & workshops" },
    ],
  },
];

// /our-policy has two modes; with ?register=1 it belongs to Registration.
const REGISTER_PATH = "/our-policy?register=1";
const isRegisterPolicy = (location) =>
  location.pathname === "/our-policy" &&
  new URLSearchParams(location.search).get("register") === "1";
const isActivePath = (location, path) =>
  location.pathname === path && !isRegisterPolicy(location);

const STANDALONE = [{ to: "/contact-us", label: "Contact Us" }];

function DropdownMenu({ group }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const location = useLocation();
  const isActive = (path) => isActivePath(location, path);
  const groupActive = group.items.some((i) => isActive(i.to));

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        className={`nav-link text-[13px] lg:text-[15px] flex items-center gap-1 ${groupActive ? "text-olive" : ""}`}
        style={{
          background: "none",
          border: "none",
          cursor: "pointer",
          padding: "4px 8px",
          fontFamily: "inherit",
          fontWeight: 600,
        }}
        data-active={groupActive}
        aria-expanded={open}
      >
        {group.label}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            width: "12px",
            height: "12px",
            transition: "transform 0.2s",
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            opacity: 0.6,
          }}
        >
          <polyline points="6,9 12,15 18,9" />
        </svg>
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 12px)",
            left: "50%",
            transform: "translateX(-50%)",
            minWidth: "220px",
            background: "#FFFFFF",
            borderRadius: "16px",
            border: "1px solid #E8E0CC",
            boxShadow:
              "0 16px 48px rgba(39,41,37,0.14), 0 4px 12px rgba(39,41,37,0.08)",
            overflow: "hidden",
            zIndex: 100,
            animation: "dropIn 0.18s ease",
          }}
        >
          <div
            style={{
              height: "3px",
              background: "linear-gradient(90deg, var(--charcoal), var(--olive))",
            }}
          />
          <div style={{ padding: "8px" }}>
            {group.items.map((item) => {
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    padding: "10px 14px",
                    borderRadius: "10px",
                    textDecoration: "none",
                    background: active ? "#F0EDE4" : "transparent",
                    transition: "background 0.15s",
                    marginBottom: "2px",
                  }}
                  onMouseEnter={(e) => {
                    if (!active) e.currentTarget.style.background = "#F8F6ED";
                  }}
                  onMouseLeave={(e) => {
                    if (!active)
                      e.currentTarget.style.background = "transparent";
                  }}
                >
                  <span
                    style={{
                      fontSize: "var(--fs-sm)",
                      fontWeight: "600",
                      color: "#272925",
                      lineHeight: 1.3,
                    }}
                  >
                    {active && (
                      <span
                        style={{
                          display: "inline-block",
                          width: "5px",
                          height: "5px",
                          borderRadius: "50%",
                          background: "#50553C",
                          marginRight: "7px",
                          verticalAlign: "middle",
                          marginBottom: "2px",
                        }}
                      />
                    )}
                    {item.label}
                  </span>
                  <span
                    style={{
                      fontSize: "var(--fs-2xs)",
                      color: "var(--muted)",
                      marginTop: "2px",
                    }}
                  >
                    {item.desc}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
      <style>{`@keyframes dropIn { from{opacity:0;transform:translateX(-50%) translateY(-6px)} to{opacity:1;transform:translateX(-50%) translateY(0)} }`}</style>
    </div>
  );
}

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, role } = useAuth();
  const isAdmin = role === "admin" || role === "owner";
  const isOwner = role === "owner";
  const isTeacher = role === "teacher";
  const isStudent = role === "student";
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(null);

  // GSAP animation refs for mobile menu
  const mobileMenuRef = useRef(null);
  const mobileMenuTlRef = useRef(null);
  const hamburgerLineTopRef = useRef(null);
  const hamburgerLineBotRef = useRef(null);
  const mobileNavItemsRef = useRef([]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (menuOpen) closeMenu();
    setMobileOpen(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Build GSAP timeline for mobile menu
  const buildMobileTl = () => {
    const panel = mobileMenuRef.current;
    if (!panel) return null;

    const items = mobileNavItemsRef.current.filter(Boolean);

    // Measure natural height first so reverse works correctly
    gsap.set(panel, { height: "auto", display: "block", overflow: "hidden" });
    const naturalHeight = panel.scrollHeight;
    gsap.set(panel, { height: 0 });
    gsap.set(items, { y: 24, opacity: 0, scale: 0.95 });

    const tl = gsap.timeline({ paused: true });

    // 1. Expand panel height
    tl.to(panel, {
      height: naturalHeight,
      duration: 0.42,
      ease: "power3.out",
      // Natural height again, so opening "About" grows the panel instead of
      // clipping it; the panel scrolls by itself on short screens.
      onComplete: () => gsap.set(panel, { height: "auto", overflowY: "auto" }),
    });

    // 2. Stagger items in with bounce
    tl.to(
      items,
      {
        y: 0,
        opacity: 1,
        scale: 1,
        duration: 0.36,
        ease: "back.out(1.7)",
        stagger: 0.055,
      },
      "-=0.18",
    );

    if (prefersReducedMotion()) tl.timeScale(50);
    return tl;
  };

  useLayoutEffect(() => {
    const panel = mobileMenuRef.current;
    if (!panel) return;
    gsap.set(panel, { height: 0, overflow: "hidden", display: "none" });
  }, []);

  const openMenu = () => {
    const panel = mobileMenuRef.current;
    if (!panel) return;

    gsap.set(panel, { display: "block" });
    const tl = buildMobileTl();
    mobileMenuTlRef.current = tl;
    tl?.play();

    // Animate hamburger lines → X with back ease
    gsap.to(hamburgerLineTopRef.current, {
      svgOrigin: "12 7",
      y: 5,
      rotate: 45,
      duration: 0.3,
      ease: "back.out(1.4)",
    });
    gsap.to(hamburgerLineBotRef.current, {
      svgOrigin: "12 17",
      y: -5,
      rotate: -45,
      duration: 0.3,
      ease: "back.out(1.4)",
    });

    setMenuOpen(true);
  };

  const closeMenu = () => {
    const tl = mobileMenuTlRef.current;
    const panel = mobileMenuRef.current;

    // Animate X → hamburger lines
    gsap.to(hamburgerLineTopRef.current, {
      y: 0,
      rotate: 0,
      duration: 0.25,
      ease: "power2.out",
    });
    gsap.to(hamburgerLineBotRef.current, {
      y: 0,
      rotate: 0,
      duration: 0.25,
      ease: "power2.out",
    });

    if (panel) gsap.set(panel, { overflow: "hidden" });
    if (tl) {
      tl.eventCallback("onReverseComplete", () => {
        if (panel) gsap.set(panel, { display: "none" });
        setMenuOpen(false);
      });
      tl.reverse();
    } else {
      if (panel) gsap.set(panel, { display: "none", height: 0 });
      setMenuOpen(false);
    }
  };

  const toggleMenu = () => {
    if (menuOpen) closeMenu();
    else openMenu();
  };

  const setMobileItemRef = (i) => (el) => {
    mobileNavItemsRef.current[i] = el;
  };

  const isActive = (path) => isActivePath(location, path);
  const handleLogout = () => navigate("/logout");
  const isHome = location.pathname === "/";
  // A student is already registered, so the Registration button is their portal.
  const registerPath = isStudent ? "/student" : REGISTER_PATH;
  const registerLabel = isStudent ? "My Portal" : "Registration";
  const isRegistrationActive = isStudent
    ? isActive("/student")
    : isRegisterPolicy(location) || isActive("/questionnaire");

  return (
    <>
      <nav
        className={`fixed top-0 inset-x-0 z-50 transition-all border-b backdrop-blur-md brand-nav ${isHome && !scrolled ? "" : "brand-nav--solid"}`}
      >
        <div className="w-full max-w-[1400px] mx-auto px-3 md:px-4 h-30 flex items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex items-center shrink-0"
              aria-label="Gurunada Home"
            >
              <img
                src="/brand/gurunada_final_charcoal-03.png"
                srcSet="/brand/gurunada_final_charcoal-03.png 1x, /brand/gurunada_final_charcoal-03.png 2x"
                alt="gurunada"
                className="h-14 md:h-16 lg:h-[72px] w-auto select-none -ml-1"
                draggable={false}
              />
            </Link>
            {/* Needs spare room: staff accounts have more menu items */}
            <div className={isAdmin ? "hidden xl:block" : "hidden lg:block"}>
              <NavAnimation />
            </div>
          </div>

          {/* Desktop nav */}
          <div className="hidden md:flex items-center gap-1 lg:gap-2">
            <Link
              to="/"
              className={`nav-link text-[13px] lg:text-[15px] ${isActive("/") ? "text-olive" : ""}`}
              data-active={isActive("/")}
            >
              Home
            </Link>

            {DROPDOWN_GROUPS.map((group) => (
              <DropdownMenu key={group.label} group={group} />
            ))}

            {STANDALONE.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`nav-link text-[13px] lg:text-[15px] ${isActive(item.to) ? "text-olive" : ""}`}
                data-active={isActive(item.to)}
              >
                {item.label}
              </Link>
            ))}

            <Link
              to={registerPath}
              style={{
                marginLeft: "8px",
                whiteSpace: "nowrap",
                padding: "8px 18px",
                borderRadius: "999px",
                fontSize: "var(--fs-sm)",
                fontWeight: "600",
                textDecoration: "none",
                border: "1.5px solid #272925",
                letterSpacing: "0.01em",
                transition: "all 0.2s ease",
                ...(isRegistrationActive
                  ? { background: "#272925", color: "#F8F6ED" }
                  : { background: "#F8F6ED", color: "#272925" }),
              }}
              onMouseEnter={(e) => {
                if (!isRegistrationActive) {
                  e.currentTarget.style.background = "#272925";
                  e.currentTarget.style.color = "#F8F6ED";
                }
              }}
              onMouseLeave={(e) => {
                if (!isRegistrationActive) {
                  e.currentTarget.style.background = "#F8F6ED";
                  e.currentTarget.style.color = "#272925";
                }
              }}
            >
              {registerLabel}
            </Link>

            {isAdmin && (
              <Link
                to="/admin"
                className={`group relative px-3 py-2 text-[13px] lg:text-[15px] transition-colors ${isActive("/admin") ? "text-olive" : "text-brand-coal hover:text-brand-olive"}`}
              >
                Admin
                <span
                  className={`pointer-events-none absolute left-3 right-3 -bottom-0.5 h-0.5 origin-left rounded-full transition-transform ${isActive("/admin") ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"}`}
                  style={{ background: "#272925" }}
                />
              </Link>
            )}

            {isOwner && (
              <Link
                to="/owner"
                className={`group relative px-3 py-2 text-[13px] lg:text-[15px] transition-colors ${isActive("/owner") ? "text-brick" : "text-brand-coal hover:text-brand-wine"}`}
              >
                Owner
                <span
                  className={`pointer-events-none absolute left-3 right-3 -bottom-0.5 h-0.5 origin-left rounded-full transition-transform ${isActive("/owner") ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"}`}
                  style={{ background: "#683730" }}
                />
              </Link>
            )}

            {isTeacher && (
              <Link
                to="/teacher"
                className={`group relative px-3 py-2 text-[13px] lg:text-[15px] transition-colors ${isActive("/teacher") ? "text-olive" : "text-brand-coal hover:text-brand-olive"}`}
              >
                My Portal
                <span
                  className={`pointer-events-none absolute left-3 right-3 -bottom-0.5 h-0.5 origin-left rounded-full transition-transform ${isActive("/teacher") ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"}`}
                  style={{ background: "#272925" }}
                />
              </Link>
            )}

            {user ? (
              <button
                onClick={handleLogout}
                style={{
                  marginLeft: "4px",
                  whiteSpace: "nowrap",
                  padding: "8px 18px",
                  borderRadius: "999px",
                  fontSize: "var(--fs-sm)",
                  fontWeight: "500",
                  background: "transparent",
                  color: "#272925",
                  border: "1.5px solid rgba(39,41,37,0.35)",
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                  letterSpacing: "0.01em",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "#272925";
                  e.currentTarget.style.background = "rgba(39,41,37,0.06)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "rgba(39,41,37,0.35)";
                  e.currentTarget.style.background = "transparent";
                }}
              >
                Logout
              </button>
            ) : (
              <Link
                to="/auth"
                style={{
                  marginLeft: "4px",
                  whiteSpace: "nowrap",
                  padding: "8px 18px",
                  borderRadius: "999px",
                  fontSize: "var(--fs-sm)",
                  fontWeight: "500",
                  background: "#272925",
                  color: "#F8F6ED",
                  textDecoration: "none",
                  border: "1.5px solid #272925",
                  transition: "all 0.2s ease",
                  letterSpacing: "0.01em",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#50553C";
                  e.currentTarget.style.borderColor = "#50553C";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "#272925";
                  e.currentTarget.style.borderColor = "#272925";
                }}
              >
                Login / Register
              </Link>
            )}
          </div>

          {/* Hamburger — GSAP animated */}
          <button
            className="tap md:hidden inline-flex items-center justify-center p-2 rounded-md text-brand-coal hover:text-brand-olive"
            onClick={toggleMenu}
            aria-label={menuOpen ? "Close Menu" : "Open Menu"}
            aria-expanded={menuOpen}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              style={{ overflow: "visible" }}
            >
              <line
                ref={hamburgerLineTopRef}
                x1="3"
                y1="7"
                x2="21"
                y2="7"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <line
                ref={hamburgerLineBotRef}
                x1="3"
                y1="17"
                x2="21"
                y2="17"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {/* Mobile menu — always rendered, shown/hidden via GSAP */}
        <div
          ref={mobileMenuRef}
          data-lenis-prevent
          className="md:hidden mobile-menu bg-[#F8F6ED]/95 backdrop-blur-sm px-4 pb-5 pt-2 space-y-1 border-t border-[#E8E0CC]"
          style={{ display: "none", overflow: "hidden" }}
        >
          <Link
            ref={setMobileItemRef(0)}
            to="/"
            onClick={() => closeMenu()}
            className={`flex items-center rounded-xl px-4 py-3 text-sm font-medium transition ${isActive("/") ? "bg-[#ECEAE2] font-semibold" : "text-brand-coal hover:bg-[#F8F6ED]"}`}
            style={isActive("/") ? { color: "#272925" } : {}}
          >
            Home
          </Link>

          {DROPDOWN_GROUPS.map((group, gi) => (
            <div key={group.label} ref={setMobileItemRef(gi + 1)}>
              <button
                onClick={() => setMobileOpen(mobileOpen === gi ? null : gi)}
                aria-expanded={mobileOpen === gi}
                className="w-full flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium text-brand-coal hover:bg-[#F8F6ED] transition"
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                <span>{group.label}</span>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{
                    width: "14px",
                    height: "14px",
                    transition: "transform 0.2s",
                    transform:
                      mobileOpen === gi ? "rotate(180deg)" : "rotate(0deg)",
                  }}
                >
                  <polyline points="6,9 12,15 18,9" />
                </svg>
              </button>
              {mobileOpen === gi && (
                <div style={{ paddingLeft: "12px", paddingBottom: "4px" }}>
                  {group.items.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => closeMenu()}
                      className={`flex flex-col rounded-xl px-4 py-2.5 text-sm transition ${isActive(item.to) ? "bg-[#ECEAE2]" : "text-brand-coal hover:bg-[#F8F6ED]"}`}
                      style={isActive(item.to) ? { color: "#272925" } : {}}
                    >
                      <span className="font-medium">{item.label}</span>
                      <span className="text-xs text-[color:var(--muted)] mt-0.5">
                        {item.desc}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}

          {STANDALONE.map((item, si) => (
            <Link
              key={item.to}
              ref={setMobileItemRef(DROPDOWN_GROUPS.length + 1 + si)}
              to={item.to}
              onClick={() => closeMenu()}
              className={`flex items-center rounded-xl px-4 py-3 text-sm font-medium transition ${isActive(item.to) ? "bg-[#ECEAE2] font-semibold" : "text-brand-coal hover:bg-[#F8F6ED]"}`}
              style={isActive(item.to) ? { color: "#272925" } : {}}
            >
              {item.label}
            </Link>
          ))}

          <Link
            ref={setMobileItemRef(DROPDOWN_GROUPS.length + 2)}
            to={registerPath}
            onClick={() => closeMenu()}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "12px",
              padding: "12px 16px",
              fontSize: "var(--fs-sm)",
              fontWeight: "600",
              textDecoration: "none",
              marginTop: "8px",
              border: "1.5px solid #272925",
              transition: "all 0.2s",
              ...(isRegistrationActive
                ? { background: "#272925", color: "#F8F6ED" }
                : { background: "#F8F6ED", color: "#272925" }),
            }}
          >
            {registerLabel}
          </Link>

          {isAdmin && (
            <Link
              ref={setMobileItemRef(DROPDOWN_GROUPS.length + 3)}
              to="/admin"
              onClick={() => closeMenu()}
              className={`flex items-center rounded-xl px-4 py-3 text-sm font-medium transition ${isActive("/admin") ? "bg-[#ECEAE2]" : "text-brand-coal hover:bg-[#F8F6ED]"}`}
              style={isActive("/admin") ? { color: "#272925" } : {}}
            >
              Admin
            </Link>
          )}

          {isOwner && (
            <Link
              ref={setMobileItemRef(DROPDOWN_GROUPS.length + 4)}
              to="/owner"
              onClick={() => closeMenu()}
              className={`flex items-center rounded-xl px-4 py-3 text-sm font-medium transition ${isActive("/owner") ? "bg-[#ECEAE2]" : "text-brand-coal hover:bg-[#F8F6ED]"}`}
              style={isActive("/owner") ? { color: "#683730" } : {}}
            >
              Owner
            </Link>
          )}

          {isTeacher && (
            <Link
              ref={setMobileItemRef(DROPDOWN_GROUPS.length + 5)}
              to="/teacher"
              onClick={() => closeMenu()}
              className={`flex items-center rounded-xl px-4 py-3 text-sm font-medium transition ${isActive("/teacher") ? "bg-[#ECEAE2]" : "text-brand-coal hover:bg-[#F8F6ED]"}`}
              style={isActive("/teacher") ? { color: "#272925" } : {}}
            >
              My Portal
            </Link>
          )}

          <div
            ref={setMobileItemRef(DROPDOWN_GROUPS.length + 7)}
            className="pt-2"
          >
            {user ? (
              <button
                onClick={() => {
                  closeMenu();
                  navigate("/logout");
                }}
                style={{
                  width: "100%",
                  borderRadius: "999px",
                  padding: "10px 16px",
                  fontSize: "var(--fs-sm)",
                  fontWeight: "500",
                  background: "transparent",
                  color: "#272925",
                  border: "1.5px solid rgba(39,41,37,0.35)",
                  cursor: "pointer",
                }}
              >
                Logout
              </button>
            ) : (
              <Link
                to="/auth"
                onClick={() => closeMenu()}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "center",
                  borderRadius: "999px",
                  padding: "10px 16px",
                  fontSize: "var(--fs-sm)",
                  fontWeight: "500",
                  background: "#272925",
                  color: "#F8F6ED",
                  textDecoration: "none",
                }}
              >
                Login / Register
              </Link>
            )}
          </div>
        </div>
      </nav>

      {/* Spacer */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none h-14 md:h-16 lg:h-[72px]"
      />
    </>
  );
}
