import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ allowedRoles, children }) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallback =
      user.role === "admin"
        ? "/admin"
        : user.role === "officer"
        ? "/officer"
        : "/consumer";
    return <Navigate to={fallback} replace />;
  }

  return children;
}
