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
} from "lucide-react";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./layouts/DashboardLayout";

import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";

import AdminOverview from "./pages/admin/AdminOverview";
import ConsumersPage from "./pages/admin/ConsumersPage";
import ReadingsPage from "./pages/admin/ReadingsPage";
import DatasetsPage from "./pages/admin/DatasetsPage";
import MLDetectionPage from "./pages/admin/MLDetectionPage";
import SuspiciousCasesPage from "./pages/admin/SuspiciousCasesPage";
import BillingReportsPage from "./pages/admin/BillingReportsPage";

import OfficerDashboard from "./pages/officer/OfficerDashboard";
import ConsumerDashboard from "./pages/consumer/ConsumerDashboard";

const ADMIN_NAV = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/admin/consumers", label: "Consumers & Officers", icon: Users },
  { to: "/admin/readings", label: "Meter Readings", icon: Gauge },
  { to: "/admin/datasets", label: "Datasets & CSV", icon: Database },
  { to: "/admin/detection", label: "AI Detection Center", icon: Cpu },
  { to: "/admin/suspicious", label: "Suspicious Cases", icon: AlertTriangle },
  { to: "/admin/billing-reports", label: "Billing & Reports", icon: FileText },
];

const OFFICER_NAV = [
  { to: "/officer", label: "Assigned Cases", icon: ClipboardList, end: true },
];

const CONSUMER_NAV = [
  { to: "/consumer", label: "My Dashboard", icon: LayoutDashboard, end: true },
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

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
