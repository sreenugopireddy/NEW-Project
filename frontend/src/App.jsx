import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Gauge,
  Database,
  Cpu,
  AlertTriangle,
  FileText,
  ClipboardList,
  History,
  Radio,
  FileSpreadsheet,
  ShieldAlert,
} from "lucide-react";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./layouts/DashboardLayout";

import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import VerifyEmailPage from "./pages/VerifyEmailPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import ProfileSettingsPage from "./pages/ProfileSettingsPage";

import AdminOverview from "./pages/admin/AdminOverview";
import ConsumersPage from "./pages/admin/ConsumersPage";
import ReadingsPage from "./pages/admin/ReadingsPage";
import DatasetsPage from "./pages/admin/DatasetsPage";
import MLDetectionPage from "./pages/admin/MLDetectionPage";
import SuspiciousCasesPage from "./pages/admin/SuspiciousCasesPage";
import BillingReportsPage from "./pages/admin/BillingReportsPage";
import ActivityLogsPage from "./pages/admin/ActivityLogsPage";
import LiveMonitoringPage from "./pages/admin/LiveMonitoringPage";
import HouseholdDataPage from "./pages/HouseholdDataPage";
import MultiHouseholdInvestigationPage from "./pages/MultiHouseholdInvestigationPage";

import OfficerDashboard from "./pages/officer/OfficerDashboard";
import ConsumerDashboard from "./pages/consumer/ConsumerDashboard";

const ADMIN_NAV = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/admin/consumers", label: "Consumers & Officers", icon: Users },
  { to: "/admin/readings", label: "Meter Readings", icon: Gauge },
  { to: "/admin/datasets", label: "Datasets & CSV", icon: Database },
  { to: "/admin/detection", label: "AI Detection Center", icon: Cpu },
  { to: "/admin/live", label: "Live Simulator", icon: Radio },
  { to: "/admin/apspdcl", label: "APSPDCL Data", icon: FileSpreadsheet },
  { to: "/admin/multi-household", label: "Multi-Household", icon: ShieldAlert },
  { to: "/admin/suspicious", label: "Suspicious Cases", icon: AlertTriangle },
  { to: "/admin/billing-reports", label: "Billing & Reports", icon: FileText },
  { to: "/admin/activity-logs", label: "Activity Logs", icon: History },
];

const OFFICER_NAV = [
  { to: "/officer", label: "Assigned Cases", icon: ClipboardList, end: true },
  { to: "/officer/multi-household", label: "Multi-Household", icon: ShieldAlert },
];

const CONSUMER_NAV = [
  { to: "/consumer", label: "My Dashboard", icon: LayoutDashboard, end: true },
  { to: "/consumer/apspdcl", label: "APSPDCL Meter Data", icon: FileSpreadsheet },
];

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            {/* Admin Portal */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="Administrator Dashboard">
                    <AdminOverview />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/consumers"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="Consumer & Officer Management">
                    <ConsumersPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/readings"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="Meter Reading Management">
                    <ReadingsPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/datasets"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="Dataset Collection & CSV">
                    <DatasetsPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/detection"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="AI Detection Center">
                    <MLDetectionPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/live"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="Live Software Meter Simulator">
                    <LiveMonitoringPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/apspdcl"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="APSPDCL Household Meter Testing">
                    <HouseholdDataPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/multi-household"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="Multi-Household Investigation Dashboard">
                    <MultiHouseholdInvestigationPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/suspicious"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="Suspicious Consumer Management">
                    <SuspiciousCasesPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/billing-reports"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="Billing, Complaints & Reports">
                    <BillingReportsPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/activity-logs"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="System Activity Logs">
                    <ActivityLogsPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <DashboardLayout navItems={ADMIN_NAV} title="Profile & Security Settings">
                    <ProfileSettingsPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />

            {/* Officer Portal */}
            <Route
              path="/officer"
              element={
                <ProtectedRoute allowedRoles={["officer"]}>
                  <DashboardLayout navItems={OFFICER_NAV} title="Electricity Officer Dashboard">
                    <OfficerDashboard />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/officer/multi-household"
              element={
                <ProtectedRoute allowedRoles={["officer"]}>
                  <DashboardLayout navItems={OFFICER_NAV} title="Multi-Household Investigation Dashboard">
                    <MultiHouseholdInvestigationPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/officer/settings"
              element={
                <ProtectedRoute allowedRoles={["officer"]}>
                  <DashboardLayout navItems={OFFICER_NAV} title="Profile & Security Settings">
                    <ProfileSettingsPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />

            {/* Consumer Portal */}
            <Route
              path="/consumer"
              element={
                <ProtectedRoute allowedRoles={["consumer"]}>
                  <DashboardLayout navItems={CONSUMER_NAV} title="Consumer Self-Service Portal">
                    <ConsumerDashboard />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/consumer/apspdcl"
              element={
                <ProtectedRoute allowedRoles={["consumer"]}>
                  <DashboardLayout navItems={CONSUMER_NAV} title="APSPDCL Household Meter Data">
                    <HouseholdDataPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/consumer/settings"
              element={
                <ProtectedRoute allowedRoles={["consumer"]}>
                  <DashboardLayout navItems={CONSUMER_NAV} title="Profile & Security Settings">
                    <ProfileSettingsPage />
                  </DashboardLayout>
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
