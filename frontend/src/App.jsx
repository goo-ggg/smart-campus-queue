import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import AuthPage from './pages/AuthPage.jsx'
import EmployeeAccountPage from './pages/EmployeeAccountPage.jsx'
import EmployeeRegistrationPage from './pages/EmployeeRegistrationPage.jsx'
import LandingPage from './pages/LandingPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx'
import AdminImportPage from './pages/AdminImportPage.jsx'
import DisplayPage from './pages/DisplayPage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import StudentAccountPage from './pages/StudentAccountPage.jsx'
import StudentHomePage from './pages/StudentHomePage.jsx'
import StudentProfilePage from './pages/StudentProfilePage.jsx'
import EmployeeHomePage from './pages/EmployeeHomePage.jsx'
import EmployeeQueuePage from './pages/EmployeeQueuePage.jsx'
import EmployeePerformancePage from './pages/EmployeePerformancePage.jsx'
import EmployeeDailyPerformancePage from './pages/EmployeeDailyPerformancePage.jsx'
import EmployeeSupportPage from './pages/EmployeeSupportPage.jsx'
import EmployeeRequestsPage from './pages/EmployeeRequestsPage.jsx'
import StudentServicesPage from './pages/StudentServicesPage.jsx'
import StudentSubservicesPage from './pages/StudentSubservicesPage.jsx'
import StudentDocumentsPage from './pages/StudentDocumentsPage.jsx'
import StudentBookingPage from './pages/StudentBookingPage.jsx'
import StudentTicketPage from './pages/StudentTicketPage.jsx'
import UsagePolicyPage from './pages/UsagePolicyPage.jsx'
import StudentRequestsPage from './pages/StudentRequestsPage.jsx'
import VerifyPage from './pages/VerifyPage.jsx'
import MobileUploadPage from './pages/MobileUploadPage.jsx'
import Footer from './components/layout/Footer.jsx'

function AppContent() {
  const location = useLocation()
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }) }, [location.pathname])
  return <div className="app-shell">
    <div className="app-route-content" key={location.pathname}>
      <Routes location={location}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/student/login" element={<LoginPage mode="student" />} />
        <Route path="/employee/login" element={<LoginPage mode="employee" />} />
        <Route path="/employee/register" element={<EmployeeRegistrationPage />} />
        <Route path="/employee/home" element={<EmployeeHomePage />} />
        <Route path="/employee/queue" element={<EmployeeQueuePage />} />
        <Route path="/employee/performance" element={<EmployeePerformancePage />} />
        <Route path="/employee/daily-performance" element={<EmployeeDailyPerformancePage />} />
        <Route path="/employee/support" element={<EmployeeSupportPage />} />
        <Route path="/employee/requests" element={<EmployeeRequestsPage />} />
        <Route path="/student/forgot-password" element={<ForgotPasswordPage mode="student" />} />
        <Route path="/employee/forgot-password" element={<ForgotPasswordPage mode="employee" />} />
        <Route path="/reset-password" element={<ForgotPasswordPage mode="student" />} />
        <Route path="/student/account" element={<StudentAccountPage />} />
        <Route path="/student/home" element={<StudentHomePage />} />
        <Route path="/student/profile" element={<StudentProfilePage />} />
        <Route path="/student/services" element={<StudentServicesPage />} />
        <Route path="/student/services/:serviceId/subservices" element={<StudentSubservicesPage />} />
        <Route path="/student/services/:serviceId/subservices/:transactionId/documents" element={<StudentDocumentsPage />} />
        <Route path="/student/booking/:serviceId/:transactionId" element={<StudentBookingPage />} />
        <Route path="/student/ticket/:serviceId/:transactionId" element={<StudentTicketPage />} />
        <Route path="/employee/account" element={<EmployeeAccountPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/import" element={<AdminImportPage />} />
        <Route path="/policies" element={<UsagePolicyPage />} />
        <Route path="/display" element={<DisplayPage />} />
        <Route path="/student/requests" element={<StudentRequestsPage />} />
        <Route path="/verify/:code" element={<VerifyPage />} />
        <Route path="/m/upload/:token" element={<MobileUploadPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </div>
    <Footer />
  </div>
}

export default function App() {
  return <BrowserRouter><AppContent /></BrowserRouter>
}




