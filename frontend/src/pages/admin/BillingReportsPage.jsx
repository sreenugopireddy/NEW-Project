import React, { useEffect, useState } from "react";
import { Download, FileText, CreditCard, MessageSquare, X } from "lucide-react";
import PageHeader from "../../components/ui/PageHeader";
import Pagination from "../../components/ui/Pagination";
import StatusBadge from "../../components/ui/StatusBadge";
import EmptyState from "../../components/ui/EmptyState";
import { triggerBlobDownload } from "../../utils/download";
import api from "../../services/api";

const PAGE_SIZE = 10;

export default function BillingReportsPage() {
  const [bills, setBills] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [billPage, setBillPage] = useState(1);
  const [reportType, setReportType] = useState("suspicious");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [replyModal, setReplyModal] = useState(null);

  const loadData = async () => {
    setErr("");
    try {
      const [bRes, cRes] = await Promise.all([api.get("/billing"), api.get("/complaints")]);
      setBills(bRes.data.bills || []);
      setComplaints(cRes.data.complaints || []);
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to load billing and complaint records.");
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const totalBillPages = Math.max(1, Math.ceil(bills.length / PAGE_SIZE));
  const pagedBills = bills.slice((billPage - 1) * PAGE_SIZE, billPage * PAGE_SIZE);

  const downloadBillPdf = async (billId, billNumber) => {
    setErr("");
    try {
      const res = await api.get(`/billing/${billId}/pdf`, { responseType: "blob" });
      triggerBlobDownload(res.data, `${billNumber}.pdf`);
    } catch (error) {
      setErr(error.response?.data?.error || "Could not download bill PDF.");
    }
  };

  const markBillPaid = async (billId, billNumber) => {
    setErr("");
    setMsg("");
    try {
      await api.post(`/billing/${billId}/pay`);
      setMsg(`Simulated payment recorded for ${billNumber}.`);
      await loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "Could not update payment status.");
    }
  };

  const downloadReport = async (format) => {
    setErr("");
    try {
      const res = await api.get("/reports/export", {
        params: { type: reportType, format },
        responseType: "blob",
      });
      triggerBlobDownload(res.data, `${reportType}_report.${format}`);
    } catch (error) {
      setErr(error.response?.data?.error || "Report export failed.");
    }
  };

  const handleSaveComplaintUpdate = async (e) => {
    e.preventDefault();
    if (!replyModal) return;
    setErr("");
    try {
      await api.put(`/complaints/${replyModal.id}`, {
        status: replyModal.status,
        admin_response: replyModal.response,
      });
      setMsg(`Complaint updated to ${replyModal.status}.`);
      setReplyModal(null);
      await loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to update complaint.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing, Complaints & Reports"
        description="Export analytical CSV/PDF reports, review demonstration bills, and respond to consumer complaints."
        breadcrumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Billing & Reports" }]}
      />

      {/* Analytics & Reports Export */}
      <div className="surface-card rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <FileText className="w-4 h-4 text-sky-600" /> Analytics &amp; Reports Export
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">Download CSV or PDF reports for usage, suspicious alerts, investigations, or demonstration billing.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs font-medium">
            <option value="suspicious">Suspicious Usage Report</option>
            <option value="usage">Consumer-wise Usage Report</option>
            <option value="investigations">Investigation Report</option>
            <option value="billing">Demonstration Billing Report</option>
          </select>
          <button onClick={() => downloadReport("csv")} className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button onClick={() => downloadReport("pdf")} className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {msg && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">{err}</div>}

      {/* Demonstration Billing Table */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-semibold text-sm flex items-center gap-2"><CreditCard className="w-4 h-4 text-sky-600" /> Demonstration Billing Records</h3>
          <span className="text-[11px] px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-medium">Simulated Demo Billing</span>
        </div>
        {pagedBills.length === 0 ? (
          <EmptyState title="No billing records" description="Bills are generated automatically when meter readings are recorded." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5">Bill No</th>
                    <th className="px-4 py-2.5">Consumer</th>
                    <th className="px-4 py-2.5">Month</th>
                    <th className="px-4 py-2.5">Units</th>
                    <th className="px-4 py-2.5">Total</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {pagedBills.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-2.5 font-mono">{b.bill_number}</td>
                      <td className="px-4 py-2.5">{b.consumer_id} ({b.consumer_name})</td>
                      <td className="px-4 py-2.5">{b.billing_month}</td>
                      <td className="px-4 py-2.5">{b.units_consumed} kWh</td>
                      <td className="px-4 py-2.5 font-semibold">₹{b.total_amount}</td>
                      <td className="px-4 py-2.5"><StatusBadge status={b.payment_status} /></td>
                      <td className="px-4 py-2.5 text-right space-x-2">
                        <button onClick={() => downloadBillPdf(b.id, b.bill_number)} className="text-sky-600 hover:underline font-medium">
                          PDF
                        </button>
                        {b.payment_status !== "Paid" && (
                          <button onClick={() => markBillPaid(b.id, b.bill_number)} className="px-2 py-1 rounded bg-sky-600 text-white font-medium">
                            Mark Paid
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={billPage} totalPages={totalBillPages} totalItems={bills.length} onPageChange={setBillPage} />
          </>
        )}
      </div>

      {/* Complaints Management */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-sky-600" /> Consumer Complaints
        </div>
        {complaints.length === 0 ? (
          <EmptyState title="No complaints" description="Consumer complaints will appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Ticket</th>
                  <th className="px-4 py-2.5">Consumer</th>
                  <th className="px-4 py-2.5">Category &amp; Subject</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {complaints.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5 font-semibold text-sky-600">{c.ticket_number}</td>
                    <td className="px-4 py-2.5">{c.consumer_id} ({c.consumer_name})</td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold">{c.subject}</div>
                      <div className="text-slate-500">{c.category} — {c.description}</div>
                    </td>
                    <td className="px-4 py-2.5"><StatusBadge status={c.status} /></td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => setReplyModal({ id: c.id, ticket: c.ticket_number, status: c.status, response: c.admin_response || "" })}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-navy-800 font-medium"
                      >
                        Respond
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Complaint Response Modal */}
      {replyModal && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-navy-900 rounded-xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-700 shadow-lg">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-base">Respond to {replyModal.ticket}</h3>
              <button onClick={() => setReplyModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveComplaintUpdate} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium mb-1">Status</label>
                <select
                  value={replyModal.status}
                  onChange={(e) => setReplyModal({ ...replyModal, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
                >
                  {["Open", "In Progress", "Resolved", "Closed"].map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Admin Response</label>
                <textarea
                  rows={3}
                  value={replyModal.response}
                  onChange={(e) => setReplyModal({ ...replyModal, response: e.target.value })}
                  placeholder="Enter official response for the consumer..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReplyModal(null)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-medium">Save Update</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
