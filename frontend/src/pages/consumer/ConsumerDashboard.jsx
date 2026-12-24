import React, { useEffect, useState } from "react";
import { Zap, IndianRupee, FileDown, MessageSquare, Gauge, CheckCircle2, MailWarning, Loader2, Radio } from "lucide-react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import PageHeader from "../../components/ui/PageHeader";
import StatusBadge from "../../components/ui/StatusBadge";
import EmptyState from "../../components/ui/EmptyState";
import { useAuth } from "../../context/AuthContext";
import usePolling from "../../hooks/usePolling";
import { triggerBlobDownload } from "../../utils/download";
import api from "../../services/api";

export default function ConsumerDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [readings, setReadings] = useState([]);
  const [bills, setBills] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyBillId, setBusyBillId] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [liveReadings, setLiveReadings] = useState([]);
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [liveMeter, setLiveMeter] = useState(null);
  const [simState, setSimState] = useState("stopped");

  const loadLive = async () => {
    try {
      const [lr, la] = await Promise.all([
        api.get("/consumer/live/readings"),
        api.get("/consumer/live/alerts"),
      ]);
      setLiveReadings(lr.data?.readings || []);
      setLiveMeter(lr.data?.meter || null);
      setSimState(lr.data?.simulator_state || "stopped");
      setLiveAlerts(la.data?.alerts || []);
    } catch {
      // ignore if live telemetry unavailable
    }
  };

  useEffect(() => {
    loadLive();
  }, []);

  usePolling(loadLive, 4000, true);

  const [compForm, setCompForm] = useState({
    category: "Billing Discrepancy",
    subject: "",
    description: "",
  });

  const loadAll = async () => {
    setLoading(true);
    setErr("");
    try {
      const [sRes, rRes, bRes, cRes] = await Promise.all([
        api.get("/reports/dashboard-stats"),
        api.get("/readings"),
        api.get("/billing"),
        api.get("/complaints"),
      ]);
      setStats(sRes.data);
      setReadings(rRes.data.readings || []);
      setBills(bRes.data.bills || []);
      setComplaints(cRes.data.complaints || []);
    } catch (error) {
      setErr(error.response?.data?.error || "Could not load your account information. Please retry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const downloadPdf = async (billId, billNo) => {
    setErr("");
    try {
      const res = await api.get(`/billing/${billId}/pdf`, { responseType: "blob" });
      triggerBlobDownload(res.data, `${billNo}.pdf`);
    } catch (error) {
      setErr(error.response?.data?.error || "Could not download this bill.");
    }
  };

  const payDemoBill = async (billId) => {
    setErr("");
    setMsg("");
    setBusyBillId(billId);
    try {
      const res = await api.post(`/billing/${billId}/pay`);
      setMsg(res.data.message);
      await loadAll();
    } catch (error) {
      setErr(error.response?.data?.error || "Could not update this bill's payment status.");
    } finally {
      setBusyBillId(null);
    }
  };

  const submitComplaint = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    if (!compForm.subject.trim() || !compForm.description.trim()) {
      setErr("Enter a subject and describe your complaint.");
      return;
    }
    setSubmitting(true);
    try {
      await api.post("/complaints", compForm);
      setCompForm({ category: "Billing Discrepancy", subject: "", description: "" });
      setMsg("Complaint submitted successfully.");
      await loadAll();
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to submit complaint.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setMsg("");
    setErr("");
    try {
      const res = await api.post("/auth/resend-verification");
      setMsg(res.data.message);
    } catch (error) {
      setErr(error.response?.data?.error || "Could not send verification email.");
    }
  };

  const kpis = stats?.kpis || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Consumer Self-Service Portal"
        description="Monitor your monthly electricity consumption, review meter readings, download bills, and track complaints."
        breadcrumbs={[{ label: "Consumer" }, { label: "My Dashboard" }]}
      />

      {user && !user.email_verified && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MailWarning className="w-4 h-4 shrink-0" />
            <span>Your email address ({user.email}) is not verified yet.</span>
          </div>
          <button
            type="button"
            onClick={handleResendVerification}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium"
          >
            Resend Verification Email
          </button>
        </div>
      )}

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
          {err}
          {!loading && (
            <button type="button" onClick={loadAll} className="ml-2 underline">Retry</button>
          )}
        </div>
      )}
      {loading && (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your account information...
        </p>
      )}

      {/* KPIs */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Consumed</p>
          <p className="text-xl font-bold mt-1 flex items-center gap-2"><Zap className="w-4 h-4 text-sky-600" /> {kpis.total_units ?? 0} kWh</p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Demo Billed</p>
          <p className="text-xl font-bold mt-1 flex items-center gap-1"><IndianRupee className="w-4 h-4 text-teal-600" /> {(kpis.total_billed ?? 0).toLocaleString()}</p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-slate-500">Unpaid Demo Bills</p>
          <p className="text-xl font-bold mt-1 text-amber-600">{kpis.unpaid_bills ?? 0}</p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-slate-500">Open Complaints</p>
          <p className="text-xl font-bold mt-1 text-sky-600">{kpis.open_complaints ?? 0}</p>
        </div>
      </div>

      {/* Monthly Consumption Chart */}
      <div className="surface-card rounded-xl p-5">
        <h3 className="font-semibold text-sm mb-4">My Monthly Electricity Consumption (kWh)</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={stats?.monthly_usage || []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
              <XAxis dataKey="month" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Area type="monotone" dataKey="units" stroke="#0284c7" fill="#0284c7" fillOpacity={0.15} name="Units (kWh)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Own Meter Readings History */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Gauge className="w-4 h-4 text-sky-600" />
          <h3 className="font-semibold text-sm">My Meter Readings</h3>
        </div>
        {readings.length === 0 ? (
          <EmptyState title="No meter readings yet" description="Your recorded meter readings will appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Meter No</th>
                  <th className="px-4 py-2.5">Previous → Current</th>
                  <th className="px-4 py-2.5">Units Consumed</th>
                  <th className="px-4 py-2.5">Demo Bill</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {readings.slice(0, 12).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5">{r.reading_date}</td>
                    <td className="px-4 py-2.5 font-mono">{r.meter_number}</td>
                    <td className="px-4 py-2.5">{r.previous_reading} → {r.current_reading}</td>
                    <td className="px-4 py-2.5 font-semibold text-sky-600">{r.units_consumed} kWh</td>
                    <td className="px-4 py-2.5">₹{r.billing_amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bills Table */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-semibold text-sm">My Billing History</h3>
          <span className="text-[11px] px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-medium">Demonstration Billing Only</span>
        </div>
        {bills.length === 0 ? (
          <EmptyState title="No bills available" description="Your bills will appear once meter readings are processed." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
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
                    <td className="px-4 py-2.5"><StatusBadge status={b.payment_status} /></td>
                    <td className="px-4 py-2.5 text-right space-x-2">
                      <button onClick={() => downloadPdf(b.id, b.bill_number)} disabled={busyBillId === b.id} className="inline-flex items-center gap-1 text-sky-600 hover:underline font-medium disabled:opacity-50">
                        <FileDown className="w-3.5 h-3.5" /> PDF
                      </button>
                      {b.payment_status !== "Paid" && (
                        <button onClick={() => payDemoBill(b.id)} disabled={busyBillId === b.id} className="px-2.5 py-1 rounded-md bg-sky-600 text-white font-medium disabled:opacity-50">
                          {busyBillId === b.id ? "Updating..." : "Simulate Pay"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Complaints */}
      <div className="surface-card rounded-xl p-5 space-y-4">
        <h3 className="font-semibold text-sm flex items-center gap-2"><MessageSquare className="w-4 h-4 text-sky-600" /> Submit &amp; Track Complaints</h3>
        <form onSubmit={submitComplaint} className="grid sm:grid-cols-3 gap-3 text-xs">
          <select value={compForm.category} onChange={(e) => setCompForm({ ...compForm, category: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950">
            <option value="Billing Discrepancy">Billing Discrepancy</option>
            <option value="Meter Accuracy">Meter Accuracy</option>
            <option value="Power Fluctuation">Power Fluctuation</option>
            <option value="Other">Other</option>
          </select>
          <input required placeholder="Complaint Subject" value={compForm.subject} onChange={(e) => setCompForm({ ...compForm, subject: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
          <textarea required rows={2} placeholder="Describe your issue..." value={compForm.description} onChange={(e) => setCompForm({ ...compForm, description: e.target.value })} className="sm:col-span-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
          <div>
            <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium disabled:opacity-60">
              {submitting ? "Submitting..." : "Submit Complaint"}
            </button>
          </div>
        </form>

        <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          {complaints.length === 0 ? (
            <p className="text-slate-500">No complaints submitted yet.</p>
          ) : (
            complaints.map((c) => (
              <div key={c.id} className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200/70 dark:border-slate-800">
                <div className="flex justify-between items-center font-semibold">
                  <span>{c.ticket_number} — {c.subject}</span>
                  <StatusBadge status={c.status} />
                </div>
                {c.admin_response && <p className="text-slate-500 mt-1">Admin Response: {c.admin_response}</p>}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Live Virtual Meter & Telemetry (SIMULATED / DEMO) */}
      <div className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <Radio className="w-4 h-4 text-sky-600" /> Live Virtual Meter Telemetry
          </h3>
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-medium">
              SIMULATED DATA
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-medium">
              REAL DATA NOT CONNECTED
            </span>
            <span className="text-slate-500 capitalize">Simulator: {simState}</span>
            {liveMeter && <span className="font-mono text-sky-600">{liveMeter.meter_id}</span>}
          </div>
        </div>

        <p className="text-xs text-slate-500">
          Automated anomaly alerts highlight unusual simulated usage patterns for review and do not constitute proof of electricity theft.
        </p>

        <div className="grid lg:grid-cols-2 gap-4 text-xs">
          <div>
            <h4 className="font-semibold mb-2">Latest Simulated Readings</h4>
            {liveReadings.length === 0 ? (
              <p className="text-slate-500">No live simulated readings recorded for your meter yet.</p>
            ) : (
              <div className="overflow-x-auto max-h-56 border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Meter</th>
                      <th className="px-3 py-2">Power</th>
                      <th className="px-3 py-2">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {liveReadings.slice(0, 8).map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 font-mono">{r.meter_id}</td>
                        <td className="px-3 py-2 font-semibold text-sky-600">{r.power_kw} kW</td>
                        <td className="px-3 py-2 text-slate-500">
                          {r.recorded_at ? new Date(r.recorded_at).toLocaleTimeString() : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <h4 className="font-semibold mb-2">Simulated Meter Notices</h4>
            {liveAlerts.length === 0 ? (
              <p className="text-slate-500">No simulated anomaly notices for your meter.</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {liveAlerts.slice(0, 6).map((a) => (
                  <div key={a.id} className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono">{a.meter_id}</span>
                      <StatusBadge status={a.risk_level} />
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 mt-1">{a.advisory_note}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
