import React, { useEffect, useState } from "react";
import { UserCheck } from "lucide-react";
import api from "../../services/api";

export default function SuspiciousCasesPage() {
  const [cases, setCases] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [msg, setMsg] = useState("");

  const loadData = async () => {
    const [iRes, oRes] = await Promise.all([
      api.get("/investigations", { params: { status: statusFilter } }),
      api.get("/consumers/officers"),
    ]);
    setCases(iRes.data.investigations || []);
    setOfficers(oRes.data.officers || []);
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  const handleAssign = async (caseId, officerDbId) => {
    if (!officerDbId) return;
    await api.put(`/investigations/${caseId}/assign`, { officer_db_id: parseInt(officerDbId, 10) });
    setMsg("Officer assigned to suspicious case.");
    loadData();
  };

  const handleStatusChange = async (caseId, status) => {
    await api.put(`/investigations/${caseId}/update`, { status });
    setMsg(`Case status updated to ${status}.`);
    loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Suspicious Consumer Management</h2>
          <p className="text-xs text-slate-500">Assign AI-flagged anomalies to electricity officers and monitor field investigations.</p>
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs">
          <option value="">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Assigned">Assigned</option>
          <option value="Under Investigation">Under Investigation</option>
          <option value="Reviewed">Reviewed</option>
          <option value="Closed">Closed</option>
        </select>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs">{msg}</div>}

      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 dark:bg-navy-800 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Case No</th>
                <th className="px-4 py-3">Consumer &amp; Meter</th>
                <th className="px-4 py-3">Risk / Score</th>
                <th className="px-4 py-3">Assigned Officer</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {cases.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-bold text-sky-500">{c.case_number}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{c.consumer_id} — {c.consumer_name}</div>
                    <div className="text-slate-500">Meter: {c.meter_number}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold text-rose-500">{c.risk_level}</span> ({c.anomaly_score})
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
