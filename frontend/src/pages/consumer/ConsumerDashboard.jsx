import React, { useEffect, useState } from "react";
import { Zap, IndianRupee, FileDown, MessageSquare, User, CheckCircle2 } from "lucide-react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import api from "../../services/api";

export default function ConsumerDashboard() {
  const [stats, setStats] = useState(null);
  const [bills, setBills] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [profile, setProfile] = useState(null);
  const [msg, setMsg] = useState("");

  const [compForm, setCompForm] = useState({
    category: "Billing Discrepancy",
    subject: "",
    description: "",
  });

  const loadAll = async () => {
    const [sRes, bRes, cRes, pRes] = await Promise.all([
      api.get("/reports/dashboard-stats"),
      api.get("/billing"),
      api.get("/complaints"),
      api.get("/consumers/me"),
    ]);
    setStats(sRes.data);
    setBills(bRes.data.bills || []);
    setComplaints(cRes.data.complaints || []);
    setProfile(pRes.data.consumer || null);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const downloadPdf = async (billId, billNo) => {
    const res = await api.get(`/billing/${billId}/pdf`, { responseType: "blob" });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${billNo}.pdf`;
    a.click();
  };

  const payDemoBill = async (billId) => {
    await api.post(`/billing/${billId}/pay`);
    setMsg("Simulated demonstration payment completed.");
    loadAll();
  };

  const submitComplaint = async (e) => {
    e.preventDefault();
    await api.post("/complaints", compForm);
    setCompForm({ category: "Billing Discrepancy", subject: "", description: "" });
    setMsg("Complaint submitted successfully.");
    loadAll();
  };

  const updateProfile = async (e) => {
    e.preventDefault();
    await api.put("/consumers/me", {
      full_name: profile.full_name,
      phone: profile.phone,
      address: profile.address,
    });
    setMsg("Profile updated successfully.");
  };

  const kpis = stats?.kpis || {};

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}

      {/* KPIs */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-2xl p-4">
          <p className="text-xs text-slate-500">Total Consumed</p>
          <p className="text-2xl font-bold mt-1 flex items-center gap-2"><Zap className="w-5 h-5 text-sky-500" /> {kpis.total_units ?? 0} kWh</p>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <p className="text-xs text-slate-500">Total Demo Billed</p>
          <p className="text-2xl font-bold mt-1 flex items-center gap-1"><IndianRupee className="w-5 h-5 text-emerald-500" /> {(kpis.total_billed ?? 0).toLocaleString()}</p>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <p className="text-xs text-slate-500">Unpaid Demo Bills</p>
          <p className="text-2xl font-bold mt-1 text-amber-500">{kpis.unpaid_bills ?? 0}</p>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <p className="text-xs text-slate-500">Open Complaints</p>
          <p className="text-2xl font-bold mt-1 text-sky-500">{kpis.open_complaints ?? 0}</p>
        </div>
      </div>

      {/* Monthly Consumption Chart */}
      <div className="glass-card rounded-2xl p-5">
        <h3 className="font-semibold text-sm mb-4">My Monthly Electricity Consumption (kWh)</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={stats?.monthly_usage || []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
              <XAxis dataKey="month" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Area type="monotone" dataKey="units" stroke="#0ea5e9" fill="#0ea5e9" fillOpacity={0.2} name="Units (kWh)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bills Table */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-semibold text-sm">My Billing History</h3>
          <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 font-semibold">Demonstration Billing Only</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 dark:bg-navy-800 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Bill No</th>
                <th className="px-4 py-2.5">Month</th>
                <th className="px-4 py-2.5">Units</th>
                <th className="px-4 py-2.5">Amount</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {bills.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-2.5 font-mono">{b.bill_number}</td>
                  <td className="px-4 py-2.5">{b.billing_month}</td>
                  <td className="px-4 py-2.5">{b.units_consumed} kWh</td>
                  <td className="px-4 py-2.5 font-semibold">₹{b.total_amount}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded font-semibold ${b.payment_status === "Paid" ? "bg-emerald-500/15 text-emerald-500" : "bg-amber-500/15 text-amber-500"}`}>
                      {b.payment_status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right space-x-2">
                    <button onClick={() => downloadPdf(b.id, b.bill_number)} className="inline-flex items-center gap-1 text-sky-500 hover:underline font-semibold">
                      <FileDown className="w-3.5 h-3.5" /> PDF
                    </button>
                    {b.payment_status !== "Paid" && (
                      <button onClick={() => payDemoBill(b.id)} className="px-2.5 py-1 rounded-lg bg-sky-500 text-white font-semibold">
                        Simulate Pay
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Complaints & Profile */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <h3 className="font-semibold text-sm flex items-center gap-2"><MessageSquare className="w-4 h-4 text-sky-500" /> Submit &amp; Track Complaints</h3>
          <form onSubmit={submitComplaint} className="space-y-3 text-xs">
            <select value={compForm.category} onChange={(e) => setCompForm({ ...compForm, category: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950">
              <option value="Billing Discrepancy">Billing Discrepancy</option>
              <option value="Meter Accuracy">Meter Accuracy</option>
              <option value="Power Fluctuation">Power Fluctuation</option>
              <option value="Other">Other</option>
            </select>
            <input required placeholder="Complaint Subject" value={compForm.subject} onChange={(e) => setCompForm({ ...compForm, subject: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
            <textarea required rows={2} placeholder="Describe your issue..." value={compForm.description} onChange={(e) => setCompForm({ ...compForm, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
            <button type="submit" className="px-4 py-2 rounded-xl bg-sky-500 text-white font-semibold">Submit Complaint</button>
          </form>

          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            {complaints.map((c) => (
              <div key={c.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200/70 dark:border-slate-800">
                <div className="flex justify-between font-semibold">
                  <span>{c.ticket_number} — {c.subject}</span>
                  <span className="text-sky-500">{c.status}</span>
                </div>
                {c.admin_response && <p className="text-slate-500 mt-1">Admin Response: {c.admin_response}</p>}
              </div>
            ))}
          </div>
        </div>

        {profile && (
          <form onSubmit={updateProfile} className="glass-card rounded-2xl p-5 space-y-3 text-xs">
            <h3 className="font-semibold text-sm flex items-center gap-2"><User className="w-4 h-4 text-sky-500" /> My Profile ({profile.consumer_id})</h3>
            <div>
              <label className="block font-semibold mb-1">Full Name</label>
              <input value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Phone</label>
              <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Address</label>
              <input value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <p className="text-slate-500">Meter: <strong>{profile.meter_number}</strong> • Type: <strong>{profile.connection_type}</strong> ({profile.sanctioned_load} kW)</p>
            <button type="submit" className="px-4 py-2 rounded-xl bg-slate-800 text-white font-semibold">Update Profile</button>
          </form>
        )}
      </div>
    </div>
  );
}
