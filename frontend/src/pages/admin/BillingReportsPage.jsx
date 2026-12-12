import React, { useEffect, useState } from "react";
import { Download, FileText, CreditCard, MessageSquare } from "lucide-react";
import api from "../../services/api";

export default function BillingReportsPage() {
  const [bills, setBills] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [reportType, setReportType] = useState("suspicious");
  const [msg, setMsg] = useState("");

  const loadData = async () => {
    const [bRes, cRes] = await Promise.all([api.get("/billing"), api.get("/complaints")]);
    setBills(bRes.data.bills || []);
    setComplaints(cRes.data.complaints || []);
  };

  useEffect(() => {
    loadData();
  }, []);

  const downloadBillPdf = async (billId, billNumber) => {
    const res = await api.get(`/billing/${billId}/pdf`, { responseType: "blob" });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${billNumber}.pdf`;
    a.click();
  };

  const downloadReport = async (format) => {
    const res = await api.get("/reports/export", {
      params: { type: reportType, format },
      responseType: "blob",
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reportType}_report.${format}`;
    a.click();
  };

  const updateComplaintStatus = async (id, status) => {
    const responseText = window.prompt("Enter admin response (optional):") || "";
    await api.put(`/complaints/${id}`, { status, admin_response: responseText });
    setMsg(`Complaint updated to ${status}.`);
    loadData();
  };

  return (
    <div className="space-y-8">
      {/* Analytics & Reports Export */}
      <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2"><FileText className="w-5 h-5 text-sky-500" /> Analytics &amp; Reports Export</h2>
          <p className="text-xs text-slate-500">Download CSV or PDF reports for usage, suspicious alerts, investigations, or demonstration billing.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs font-semibold">
            <option value="suspicious">Suspicious Usage Report</option>
            <option value="usage">Consumer-wise Usage Report</option>
            <option value="investigations">Investigation Report</option>
            <option value="billing">Demonstration Billing Report</option>
          </select>
          <button onClick={() => downloadReport("csv")} className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button onClick={() => downloadReport("pdf")} className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs">{msg}</div>}

      {/* Demonstration Billing Table */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-semibold text-sm flex items-center gap-2"><CreditCard className="w-4 h-4 text-sky-500" /> Demonstration Billing Records</h3>
          <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 font-semibold">Simulated Demo Billing</span>
        </div>
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 dark:bg-navy-800 uppercase text-slate-500 sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Bill No</th>
                <th className="px-4 py-2.5">Consumer</th>
                <th className="px-4 py-2.5">Month</th>
                <th className="px-4 py-2.5">Units</th>
                <th className="px-4 py-2.5">Total</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {bills.slice(0, 30).map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-2.5 font-mono">{b.bill_number}</td>
                  <td className="px-4 py-2.5">{b.consumer_id} ({b.consumer_name})</td>
                  <td className="px-4 py-2.5">{b.billing_month}</td>
                  <td className="px-4 py-2.5">{b.units_consumed} kWh</td>
                  <td className="px-4 py-2.5 font-semibold">₹{b.total_amount}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded font-semibold ${b.payment_status === "Paid" ? "bg-emerald-500/15 text-emerald-500" : "bg-amber-500/15 text-amber-500"}`}>
                      {b.payment_status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button onClick={() => downloadBillPdf(b.id, b.bill_number)} className="text-sky-500 hover:underline font-semibold">
                      PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Complaints Management */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-sky-500" /> Consumer Complaints
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 dark:bg-navy-800 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Ticket</th>
                <th className="px-4 py-2.5">Consumer</th>
                <th className="px-4 py-2.5">Category &amp; Subject</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {complaints.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5 font-bold text-sky-500">{c.ticket_number}</td>
                  <td className="px-4 py-2.5">{c.consumer_id} ({c.consumer_name})</td>
                  <td className="px-4 py-2.5">
                    <div className="font-semibold">{c.subject}</div>
                    <div className="text-slate-500">{c.category} — {c.description}</div>
                  </td>
                  <td className="px-4 py-2.5 font-semibold">{c.status}</td>
                  <td className="px-4 py-2.5 text-right">
                    <select
                      value={c.status}
                      onChange={(e) => updateComplaintStatus(c.id, e.target.value)}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
                    >
                      {["Open", "In Progress", "Resolved", "Closed"].map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
