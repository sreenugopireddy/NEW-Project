import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail, Shield, UserCheck, Users, AlertCircle, Loader2 } from "lucide-react";
import Logo from "../components/Logo";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

const ROLES = [
  { id: "admin", label: "Admin", icon: Shield, demoEmail: "admin@smartgrid.ai", demoPass: "Admin@123" },
  { id: "officer", label: "Officer", icon: UserCheck, demoEmail: "officer@smartgrid.ai", demoPass: "Officer@123" },
  { id: "consumer", label: "Consumer", icon: Users, demoEmail: "consumer@smartgrid.ai", demoPass: "Consumer@123" },
];

export default function LoginPage() {
  const { login, loading } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState("admin");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState("");
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotMsg, setForgotMsg] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!identifier.trim() || !password) {
      setError("Please enter your Email/User ID and password.");
      return;
    }
    try {
      const userData = await login({ identifier, password, role, rememberMe });
      if (userData.role === "admin") navigate("/admin");
      else if (userData.role === "officer") navigate("/officer");
      else navigate("/consumer");
    } catch (err) {
      setError(err.response?.data?.error || "Authentication failed. Please try again.");
    }
  };

  const fillDemo = (r) => {
    setRole(r.id);
    setIdentifier(r.demoEmail);
    setPassword(r.demoPass);
    setError("");
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post("/auth/forgot-password", { email: forgotEmail });
      setForgotMsg(res.data.message);
    } catch {
      setForgotMsg("Could not submit reset request.");
    }
  };

  return (
    <div className="min-h-screen gradient-navy flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-navy-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-8">
        <div className="flex justify-between items-center mb-6">
          <Link to="/"><Logo /></Link>
          <Link to="/" className="text-xs font-medium text-sky-500 hover:underline">Back to Home</Link>
        </div>

        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Sign in to SmartGrid AI</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Select your portal role and enter credentials.</p>

        {/* Role Selector */}
        <div className="grid grid-cols-3 gap-2 mt-6">
          {ROLES.map((r) => {
            const Icon = r.icon;
            const active = role === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setRole(r.id)}
                className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl border text-xs font-semibold transition-all ${
                  active
                    ? "bg-sky-500/10 border-sky-500 text-sky-600 dark:text-sky-400"
                    : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-navy-800"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{r.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Email or User ID
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g., admin@smartgrid.ai or ADM-001"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label="Toggle password visibility"
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-slate-300 text-sky-500 focus:ring-sky-500"
              />
              Remember me
            </label>
            <button
              type="button"
              onClick={() => setForgotOpen(true)}
              className="text-sky-500 hover:underline font-medium"
            >
              Forgot password?
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-sm shadow-lg shadow-sky-500/25 flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Sign In as {ROLES.find((r) => r.id === role)?.label}
          </button>
        </form>

        {/* Quick Demo Fill */}
        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Quick Fill Demo Accounts
          </p>
          <div className="flex flex-wrap gap-2">
            {ROLES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => fillDemo(r)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-navy-800 hover:bg-sky-50 dark:hover:bg-sky-900/30 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {r.label} Demo
              </button>
            ))}
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-slate-500">
          New electricity consumer?{" "}
          <Link to="/register" className="text-sky-500 font-semibold hover:underline">
            Register here
          </Link>
        </p>
      </div>

      {forgotOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-navy-900 rounded-2xl max-w-sm w-full p-6 border border-slate-200 dark:border-slate-700">
            <h3 className="font-bold text-lg">Reset Password</h3>
            <p className="text-xs text-slate-500 mt-1">
              Enter your registered email to log a password reset request with the system administrator.
            </p>
            <form onSubmit={handleForgotSubmit} className="mt-4 space-y-3">
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm"
              />
              {forgotMsg && <p className="text-xs text-emerald-500">{forgotMsg}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setForgotOpen(false)} className="px-3 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-navy-800">
                  Close
                </button>
                <button type="submit" className="px-3 py-1.5 text-xs rounded-lg bg-sky-500 text-white font-semibold">
                  Submit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
