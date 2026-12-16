import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { lazy, Suspense } from 'react';
import Footer from './components/Footer.jsx';

const Login = lazy(() => import('./pages/Login.jsx'));
const Register = lazy(() => import('./pages/Register.jsx'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'));
const ResetPassword = lazy(() => import('./pages/ResetPassword.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Reviews = lazy(() => import('./pages/Reviews.jsx'));
const Interview = lazy(() => import('./pages/InterviewPage.jsx'));
const AIMockInterview = lazy(() => import('./pages/AIMockInterviewPage.jsx'));
const ResultsPage = lazy(() => import('./pages/ResultsPage.jsx'));
const LearningRoadmap = lazy(() => import('./pages/LearningRoadmap.jsx'));
const BookmarksPage = lazy(() => import('./pages/BookmarksPage.jsx'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard.jsx'));

function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? children : <Navigate to="/login" replace />;
}

function AdminRoute({ children }) {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return user?.role === 'admin' ? children : <Navigate to="/dashboard" replace />;
}

function AppRoutes() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <Suspense fallback={
        <div role="status" aria-label="Loading page" className="flex min-h-screen items-center justify-center bg-[#070614] text-sm text-slate-400">
          <span className="mr-3 h-5 w-5 animate-spin rounded-full border-2 border-indigo-300/30 border-t-indigo-300" />
          Loading your workspace…
        </div>
      }>
        <Routes location={location} key={location.pathname}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reviews"
          element={
            <ProtectedRoute>
              <Reviews />
            </ProtectedRoute>
          }
        />
        <Route
          path="/learning-roadmap"
          element={
            <ProtectedRoute>
              <LearningRoadmap />
            </ProtectedRoute>
          }
        />
        <Route
          path="/bookmarks"
          element={
            <ProtectedRoute>
              <BookmarksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <AdminDashboard />
            </AdminRoute>
          }
        />
        <Route
          path="/interview/:sessionId"
          element={
            <ProtectedRoute>
              <Interview />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ai-interview/:sessionId"
          element={
            <ProtectedRoute>
              <AIMockInterview />
            </ProtectedRoute>
          }
        />
        <Route
          path="/results/:sessionId"
          element={
            <ProtectedRoute>
              <ResultsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/*" element={<Navigate to="/login" replace />} />
      </Routes>
      </Suspense>
    </AnimatePresence>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <MotionConfig reducedMotion="user">
            <div className="min-h-screen flex flex-col">
              <div className="flex-1">
                <AppRoutes />
              </div>
              <Footer />
            </div>
          </MotionConfig>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
