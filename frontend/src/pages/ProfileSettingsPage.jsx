import React, { useState, useEffect } from "react";
import { User, Lock, MailCheck, AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

export default function ProfileSettingsPage() {
  const { user, profile, refreshMe } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState(profile?.phone || "");
  const [address, setAddress] = useState(profile?.address || "");
  const [zone, setZone] = useState(profile?.zone || "");

  const [currPass, setCurrPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPass, setSavingPass] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    setFullName(user?.full_name || "");
    setPhone(profile?.phone || "");
    setAddress(profile?.address || "");
    setZone(profile?.zone || "");
  }, [user, profile]);

  const homePath = user?.role === "admin" ? "/admin" : user?.role === "officer" ? "/officer" : "/consumer";

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    setSavingProfile(true);
    try {
      await api.put("/auth/me", {
        full_name: fullName,
        phone,
        address,
        zone,
      });
      await refreshMe();
      setMsg("Profile details updated successfully.");
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    if (newPass.length < 6) {
      setErr("New password must be at least 6 characters.");
      return;
    }
    if (newPass !== confirmPass) {
      setErr("New passwords do not match.");
      return;
    }
    setSavingPass(true);
    try {
      const res = await api.post("/auth/change-password", {
        current_password: currPass,
        new_password: newPass,
      });
      setCurrPass("");
      setNewPass("");
      setConfirmPass("");
      setMsg(res.data.message);
    } catch (error) {
      setErr(error.response?.data?.error || "Could not change password.");
    } finally {
      setSavingPass(false);
    }
  };

  const handleResendVerification = async () => {
    setMsg("");
    setErr("");
    setResending(true);
    try {
      const res = await api.post("/auth/resend-verification");
      setMsg(res.data.message);
    } catch (error) {
      setErr(error.response?.data?.error || "Could not send verification email.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile & Security Settings"
        description="Manage your account details, email verification status, and password."
        breadcrumbs={[
          { label: "Dashboard", to: homePath },
          { label: "Profile & Settings" },
        ]}
      />

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      {/* Email Verification Status */}
      <div className="surface-card rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${user?.email_verified ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50" : "bg-amber-50 text-amber-600 dark:bg-amber-950/50"}`}>
            <MailCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold">
              Email Status: {user?.email_verified ? "Verified" : "Unverified"}
            </p>
            <p className="text-xs text-slate-500">{user?.email}</p>
          </div>
        </div>
        {!user?.email_verified && (
          <button
            type="button"
            disabled={resending}
            onClick={handleResendVerification}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium flex items-center gap-2 disabled:opacity-60"
          >
            {resending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Resend Verification Email
          </button>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Profile Form */}
        <form onSubmit={handleSaveProfile} className="surface-card rounded-xl p-6 space-y-4 text-sm">
          <h3 className="font-semibold flex items-center gap-2 text-base">
            <User className="w-4 h-4 text-sky-600" /> Account Profile
          </h3>
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs text-slate-500">
            <div>
              <span className="block font-medium text-slate-700 dark:text-slate-300">User Code</span>
              <span>{user?.user_code}</span>
            </div>
            <div>
              <span className="block font-medium text-slate-700 dark:text-slate-300">Role</span>
              <span className="capitalize">{user?.role}</span>
            </div>
          </div>

          {(user?.role === "officer" || user?.role === "consumer") && (
            <div>
              <label className="block text-xs font-medium mb-1">Phone Number</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
              />
            </div>
          )}

          {user?.role === "officer" && (
            <div>
              <label className="block text-xs font-medium mb-1">Assigned Zone</label>
              <input
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
              />
            </div>
          )}

          {user?.role === "consumer" && (
            <div>
              <label className="block text-xs font-medium mb-1">Service Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={savingProfile}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium flex items-center gap-2 disabled:opacity-60"
          >
            {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save Profile Changes
          </button>
        </form>

        {/* Change Password Form */}
        <form onSubmit={handleChangePassword} className="surface-card rounded-xl p-6 space-y-4 text-sm">
          <h3 className="font-semibold flex items-center gap-2 text-base">
            <Lock className="w-4 h-4 text-sky-600" /> Change Password
          </h3>
          <div>
            <label className="block text-xs font-medium mb-1">Current Password</label>
            <input
              type="password"
              required
              value={currPass}
              onChange={(e) => setCurrPass(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">New Password (min 6 characters)</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Confirm New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <button
            type="submit"
            disabled={savingPass}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium flex items-center gap-2 disabled:opacity-60"
          >
            {savingPass && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
