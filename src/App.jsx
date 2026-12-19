import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import AuthCallback from "./pages/AuthCallback";
import ResetPassword from "./pages/ResetPassword";
import NotFound from "./pages/NotFound";
import Navbar from "./components/Navbar";
import ScrollToTop from "./components/ScrollToTop";
import PageTitle from "./components/PageTitle";
import PageLoader from "./components/PageLoader";
import LandingPage from "./pages/user/LandingPage";
import Auth from "./pages/Auth";
import Questionnaire from "./pages/user/Questionnaire";
import Logout from "./pages/Logout";
import Events from "./pages/user/Events";
import OurTeachers from "./pages/user/OurTeachers";
import AboutUs from "./pages/user/AboutUs";
import ContactUs from "./pages/user/ContactUs";
import OurPolicy from "./pages/user/OurPolicy";
import OurServices from "./pages/user/OurServices";
import Media from "./pages/user/Media";
import PendingApproval from "./pages/user/PendingApproval";
import EventRSVP from "./pages/user/EventRSVP";

import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/AdminRoute";
import OwnerRoute from "./components/OwnerRoute";
import StudentRoute from "./components/StudentRoute";
import RegistrationGate from "./components/RegistrationGate";
import TeacherRoute from "./components/TeacherRoute";

// Portals load on demand, inside their route guards: visitors never download them.
const Admin = lazy(() => import("./pages/admin/Admin"));
const StudentPortal = lazy(() => import("./pages/student/StudentPortal"));
const TeacherPortal = lazy(() => import("./pages/teacher/TeacherPortal"));
const OwnerPortal = lazy(() => import("./pages/owner/OwnerPortal"));

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Navbar />
      <main>
        <Routes>
          {/* ── Public routes ── */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<><PageTitle title="Sign In" /><Auth /></>} />
          <Route path="/login" element={<Navigate to="/auth" replace />} />
          <Route path="/register" element={<Navigate to="/auth" replace />} />
          <Route path="/events" element={<><PageTitle title="Events" /><Events /></>} />
          <Route path="/events/:id/register" element={<><PageTitle title="Event Registration" /><EventRSVP /></>} />
          <Route path="/media" element={<><PageTitle title="Media" /><Media /></>} />
          <Route path="/our-teachers" element={<><PageTitle title="Our Teachers" /><OurTeachers /></>} />
          <Route path="/about-us" element={<><PageTitle title="About Us" /><AboutUs /></>} />
          <Route path="/contact-us" element={<><PageTitle title="Contact Us" /><ContactUs /></>} />
          <Route path="/our-policy" element={<><PageTitle title="Policy & FAQ" /><OurPolicy /></>} />
          <Route path="/our-services" element={<><PageTitle title="Our Services" /><OurServices /></>} />
          <Route path="/music-course" element={<Navigate to="/our-services" replace />} />

          {/* ── Pending approval ── */}
          <Route path="/pending-approval" element={<><PageTitle title="Pending Approval" /><PendingApproval /></>} />

          {/* ── Protected: semua user login ── */}
          <Route path="/questionnaire" element={<><PageTitle title="Waiting List Registration" /><RegistrationGate><Questionnaire /></RegistrationGate></>} />

          {/* ── Student portal ── */}
          <Route
            path="/student"
            element={
              <StudentRoute>
                <PageTitle title="Student Portal" />
                <Suspense fallback={<PageLoader />}>
                  <StudentPortal />
                </Suspense>
              </StudentRoute>
            }
          />

          {/* ── Teacher portal ── */}
          <Route
            path="/teacher"
            element={
              <TeacherRoute>
                <PageTitle title="Teacher Portal" />
                <Suspense fallback={<PageLoader />}>
                  <TeacherPortal />
                </Suspense>
              </TeacherRoute>
            }
          />

          {/* ── Admin ── */}
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <PageTitle title="Admin Dashboard" />
                <Suspense fallback={<PageLoader />}>
                  <Admin />
                </Suspense>
              </AdminRoute>
            }
          />

          {/* ── Owner ── */}
          <Route
            path="/owner"
            element={
              <OwnerRoute>
                <PageTitle title="Owner Dashboard" />
                <Suspense fallback={<PageLoader />}>
                  <OwnerPortal />
                </Suspense>
              </OwnerRoute>
            }
          />

          {/* ── Utility ── */}
          <Route path="/logout" element={<><PageTitle title="Signing Out" /><Logout /></>} />
          <Route path="/auth/callback" element={<><PageTitle title="Verifying Account" /><AuthCallback /></>} />
          <Route path="/reset-password" element={<><PageTitle title="Set New Password" /><ResetPassword /></>} />
          <Route path="*" element={<><PageTitle title="Page Not Found" /><NotFound /></>} />
        </Routes>
      </main>
    </>
  );
}
