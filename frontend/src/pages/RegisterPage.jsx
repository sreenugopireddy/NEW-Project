import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, Loader2 } from "lucide-react";
import Logo from "../components/Logo";
import { useAuth } from "../context/AuthContext";

export default function RegisterPage() {
  const { registerConsumer, loading } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    address: "",
    meter_number: "",
    connection_type: "Residential",
    sanctioned_load: "5",
    password: "",
  });
  const [error, setError] = useState("");

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await registerConsumer({
        ...form,
        sanctioned_load: parseFloat(form.sanctioned_load || "5"),
      });
      navigate("/consumer");
    } catch (err) {
      setError(err.response?.data?.error || "Registration failed. Please check your details.");
    }
  };

  return (
    <div className="min-h-screen gradient-navy flex flex-col justify-center items-center p-4 py-10">
      <div className="w-full max-w-lg bg-white dark:bg-navy-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-8">
        <div className="flex justify-between items-center mb-6">
          <Link to="/"><Logo /></Link>
          <Link to="/login" className="text-xs font-medium text-sky-500 hover:underline">Back to Login</Link>
        </div>

        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Consumer Registration</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Public registration is for electricity consumers. Officer accounts are provisioned by the Administrator.
        </p>

        {error && (
          <div className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Full Name</label>
            <input name="full_name" required value={form.full_name} onChange={handleChange} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Email Address</label>
            <input type="email" name="email" required value={form.email} onChange={handleChange} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Phone Number</label>
            <input name="phone" required value={form.phone} onChange={handleChange} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Service Address</label>
            <input name="address" required value={form.address} onChange={handleChange} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Meter Number (Optional)</label>
            <input name="meter_number" placeholder="Auto-assigned if blank" value={form.meter_number} onChange={handleChange} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Connection Type</label>
            <select name="connection_type" value={form.connection_type} onChange={handleChange} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm">
              <option value="Residential">Residential</option>
              <option value="Commercial">Commercial</option>
              <option value="Industrial">Industrial</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Sanctioned Load (kW)</label>
            <input type="number" step="0.5" name="sanctioned_load" value={form.sanctioned_load} onChange={handleChange} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Password (min 6 chars)</label>
            <input type="password" name="password" required minLength={6} value={form.password} onChange={handleChange} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm" />
          </div>

          <div className="sm:col-span-2 mt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-sm shadow-lg shadow-sky-500/25 flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Consumer Account
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
