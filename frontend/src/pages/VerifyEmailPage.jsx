import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import Logo from "../components/Logo";
import api from "../services/api";

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [status, setStatus] = useState("verifying"); // verifying, success, error
  const [message, setMessage] = useState("Verifying your email address...");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Missing verification token in URL.");
      return;
    }
    api
      .post("/auth/verify-email", { token })
      .then((res) => {
        setStatus("success");
        setMessage(res.data.message || "Email verified successfully.");
      })
      .catch((err) => {
        setStatus("error");
        setMessage(err.response?.data?.error || "Verification failed or link expired.");
      });
  }, [token]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-navy-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md surface-card rounded-xl p-8 text-center space-y-4">
        <div className="flex justify-center">
          <Logo />
        </div>
        <h1 className="text-xl font-semibold">Email Verification</h1>

        {status === "verifying" && (
          <div className="flex flex-col items-center gap-2 text-sm text-slate-500 py-4">
            <Loader2 className="w-7 h-7 animate-spin text-sky-600" />
            <p>{message}</p>
          </div>
        )}
        {status === "success" && (
          <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-sm flex flex-col items-center gap-2">
            <CheckCircle2 className="w-7 h-7" />
            <p>{message}</p>
          </div>
        )}
        {status === "error" && (
          <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm flex flex-col items-center gap-2">
            <AlertCircle className="w-7 h-7" />
            <p>{message}</p>
          </div>
        )}

        <div className="pt-2">
          <Link to="/login" className="inline-block px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium">
            Go to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
