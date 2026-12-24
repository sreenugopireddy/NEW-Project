import React, { useEffect, useState } from "react";
import { UserCheck, Eye, X } from "lucide-react";
import PageHeader from "../../components/ui/PageHeader";
import StatusBadge from "../../components/ui/StatusBadge";
import Pagination from "../../components/ui/Pagination";
import EmptyState from "../../components/ui/EmptyState";
import api from "../../services/api";

const PAGE_SIZE = 10;

export default function SuspiciousCasesPage() {
  const [cases, setCases] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [viewCase, setViewCase] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadData = async () => {
    setErr("");
    try {
      const [iRes, oRes] = await Promise.all([
        api.get("/investigations", { params: { status: statusFilter } }),
        api.get("/consumers/officers"),
      ]);
      setCases(iRes.data.investigations || []);
      setOfficers(oRes.data.officers || []);
      setPage(1);
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to load suspicious cases.");
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  const totalPages = Math.max(1, Math.ceil(cases.length / PAGE_SIZE));
  const pagedCases = cases.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleAssign = async (caseId, officerDbId) => {
    if (!officerDbId) return;
    setErr("");
    setMsg("");
    try {
      await api.put(`/investigations/${caseId}/assign`, { officer_db_id: parseInt(officerDbId, 10) });
      setMsg("Officer assigned to suspicious case.");
      await loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "Could not assign officer.");
    }
  };

  const handleStatusChange = async (caseId, status) => {
    setErr("");
    setMsg("");
    try {
      await api.put(`/investigations/${caseId}/update`, { status });
      setMsg(`Case status updated to ${status}.`);
      await loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "Could not update case status.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suspicious Consumer Management"
        description="Assign AI-flagged anomalies to electricity officers and monitor field investigations."
        breadcrumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Suspicious Cases" }]}
        actions={
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs">
            <option value="">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Assigned">Assigned</option>
            <option value="Under Investigation">Under Investigation</option>
            <option value="Reviewed">Reviewed</option>
            <option value="Closed">Closed</option>
          </select>
        }
      />

      {msg && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">{err}</div>}

      <div className="surface-card rounded-xl overflow-hidden">
        {pagedCases.length === 0 ? (
          <EmptyState title="No suspicious cases found" description="Try changing the status filter or run an AI detection scan." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Case No</th>
                    <th className="px-4 py-3">Consumer &amp; Meter</th>
                    <th className="px-4 py-3">Risk / Score</th>
                    <th className="px-4 py-3">Assigned Officer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {pagedCases.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-semibold text-sky-600">{c.case_number}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{c.consumer_id} — {c.consumer_name}</div>
                        <div className="text-slate-500">Meter: {c.meter_number}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={c.risk_level || "Medium"} />{" "}
                        <span className="ml-1 font-mono text-slate-500">({c.anomaly_score})</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                          <select
                            value={c.officer_db_id || ""}
                            onChange={(e) => handleAssign(c.id, e.target.value)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
                          >
                            <option value="">Unassigned</option>
                            {officers.map((o) => (
                              <option key={o.id} value={o.id}>{o.full_name} ({o.zone})</option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={c.status}
                          onChange={(e) => handleStatusChange(c.id, e.target.value)}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
                        >
                          {["Pending", "Assigned", "Under Investigation", "Reviewed", "Closed"].map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => setViewCase(c)} title="View Case Details" className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-navy-700">
                          <Eye className="w-4 h-4 text-slate-500" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalPages={totalPages} totalItems={cases.length} onPageChange={setPage} />
          </>
        )}
      </div>

      {viewCase && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-navy-900 rounded-xl max-w-lg w-full p-6 border border-slate-200 dark:border-slate-700 text-xs space-y-2.5 shadow-lg">
            <div className="flex justify-between items-center mb-2">
              <h3 className="font-semibold text-base">{viewCase.case_number} — Investigation Details</h3>
              <button onClick={() => setViewCase(null)}><X className="w-5 h-5" /></button>
            </div>
            <p><strong>Consumer:</strong> {viewCase.consumer_id} ({viewCase.consumer_name})</p>
            <p><strong>Meter:</strong> {viewCase.meter_number} • <strong>Assigned Officer:</strong> {viewCase.officer_name || "Unassigned"}</p>
            <p><strong>Risk Level:</strong> {viewCase.risk_level} (Score: {viewCase.anomaly_score})</p>
            <p><strong>Status:</strong> {viewCase.status}</p>
            <p><strong>Contributing Indicators:</strong> {viewCase.contributing_indicators}</p>
            <p><strong>Officer Notes:</strong> {viewCase.notes || "No notes recorded yet."}</p>
            <p><strong>Inspection Report:</strong> {viewCase.inspection_report || "Not submitted yet."}</p>
            <p><strong>Evidence File:</strong> {viewCase.evidence_file || "None"}</p>
          </div>
        </div>
      )}
    </div>
  );
}
