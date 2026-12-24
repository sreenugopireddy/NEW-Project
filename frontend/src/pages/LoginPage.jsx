import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail, Shield, UserCheck, Users, AlertCircle, Loader2 } from "lucide-react";
import Logo from "../components/Logo";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

const SHOW_DEMO_IN_DEV = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_CREDENTIALS === "true";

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
  const [forgotStatus, setForgotStatus] = useState({ type: "", text: "" });
  const [forgotLoading, setForgotLoading] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(SHOW_DEMO_IN_DEV);

  useEffect(() => {
    let active = true;
    api
      .get("/auth/demo-status")
      .then((res) => {
        if (active && typeof res.data?.demo_accounts_enabled === "boolean") {
          setDemoEnabled(SHOW_DEMO_IN_DEV && res.data.demo_accounts_enabled);
        }
      })
      .catch(() => {
        // fallback to build-time dev flag
      });
    return () => {
      active = false;
    };
  }, []);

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
    setForgotStatus({ type: "", text: "" });
    setForgotLoading(true);
    try {
      const res = await api.post("/auth/forgot-password", { email: forgotEmail });
      setForgotStatus({ type: "info", text: res.data.message });
    } catch (err) {
      setForgotStatus({
        type: "error",
        text: err.response?.data?.error || "Email delivery failed. Check SMTP configuration.",
      });
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-navy-950 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md surface-card rounded-xl p-8">
        <div className="flex justify-between items-center mb-6">
          <Link to="/"><Logo /></Link>
          <Link to="/" className="text-xs font-medium text-sky-600 hover:underline">Back to Home</Link>
        </div>

        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Sign in to SmartGrid AI</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Select your portal role and enter your credentials.</p>

        <div className="grid grid-cols-3 gap-2 mt-6">
          {ROLES.map((r) => {
            const Icon = r.icon;
            const active = role === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setRole(r.id)}
                className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-lg border text-xs font-medium transition-colors ${
                  active
                    ? "bg-sky-50 dark:bg-sky-950/50 border-sky-600 text-sky-700 dark:text-sky-300"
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
          <div className="mt-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Email or User ID
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g., admin@smartgrid.ai or ADM-001"
                className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-9 pr-10 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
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
                className="rounded border-slate-300 text-sky-600 focus:ring-sky-600"
              />
              Remember me
            </label>
            <button
              type="button"
              onClick={() => {
                setForgotStatus({ type: "", text: "" });
                setForgotOpen(true);
              }}
              className="text-sky-600 hover:underline font-medium"
            >
              Forgot password?
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Sign In as {ROLES.find((r) => r.id === role)?.label}
          </button>
        </form>

        {demoEnabled && (
          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Development Demo Accounts
            </p>
            <div className="flex flex-wrap gap-2">
              {ROLES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => fillDemo(r)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 dark:hover:bg-navy-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="mt-5 text-center text-xs text-slate-500">
          New electricity consumer?{" "}
          <Link to="/register" className="text-sky-600 font-medium hover:underline">
            Register here
          </Link>
        </p>
      </div>

      {forgotOpen && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-navy-900 rounded-xl max-w-sm w-full p-6 border border-slate-200 dark:border-slate-700 shadow-lg">
            <h3 className="font-semibold text-base">Reset Password via Email</h3>
            <p className="text-xs text-slate-500 mt-1">
              Enter your registered email address. If configured, a single-use reset link valid for 30 minutes will be sent.
            </p>
            <form onSubmit={handleForgotSubmit} className="mt-4 space-y-3">
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm"
              />
              {forgotStatus.text && (
                <div className={`p-2.5 rounded-lg text-xs flex items-start gap-2 ${forgotStatus.type === "info" ? "bg-sky-50 text-sky-700 border border-sky-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}>
                  {forgotStatus.type === "info" ? <Mail className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                  <span>{forgotStatus.text}</span>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setForgotOpen(false)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
                  Close
                </button>
                <button type="submit" disabled={forgotLoading} className="px-3.5 py-1.5 text-xs rounded-lg bg-sky-600 text-white font-medium disabled:opacity-60">
                  {forgotLoading ? "Sending..." : "Send Reset Link"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
