import React, { useEffect, useState } from "react";
import { ClipboardCheck, Upload, FileText, CheckCircle2, AlertTriangle } from "lucide-react";
import api from "../../services/api";

export default function OfficerDashboard() {
  const [cases, setCases] = useState([]);
  const [selected, setSelected] = useState(null);
  const [readings, setReadings] = useState([]);
  const [status, setStatus] = useState("Under Investigation");
  const [notes, setNotes] = useState("");
  const [report, setReport] = useState("");
  const [msg, setMsg] = useState("");

  const loadCases = async () => {
    const res = await api.get("/investigations");
    const list = res.data.investigations || [];
    setCases(list);
    if (list.length && !selected) {
      selectCase(list[0]);
    }
  };

  useEffect(() => {
    loadCases();
  }, []);

  const selectCase = async (c) => {
    setSelected(c);
    setStatus(c.status);
    setNotes(c.notes || "");
    setReport(c.inspection_report || "");
    const rRes = await api.get("/readings", { params: { consumer_db_id: c.consumer_db_id } });
    setReadings(rRes.data.readings || []);
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!selected) return;
    await api.put(`/investigations/${selected.id}/update`, {
      status,
      notes,
      inspection_report: report,
    });
    setMsg(`Case ${selected.case_number} updated successfully.`);
    loadCases();
  };

  const handleEvidenceUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    const fd = new FormData();
    fd.append("file", file);
    await api.post(`/investigations/${selected.id}/evidence`, fd);
    setMsg("Inspection evidence uploaded.");
    loadCases();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">Electricity Officer Field Portal</h2>
        <p className="text-xs text-slate-500">Review assigned anomaly alerts, inspect consumer readings, and submit field reports.</p>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Assigned Cases List */}
        <div className="glass-card rounded-2xl p-4 space-y-2.5">
          <h3 className="font-semibold text-sm mb-2">Assigned Cases ({cases.length})</h3>
          {cases.length === 0 ? (
            <p className="text-xs text-slate-500">No cases currently assigned to you.</p>
          ) : (
            cases.map((c) => (
              <button
                key={c.id}
                onClick={() => selectCase(c)}
                className={`w-full text-left p-3 rounded-xl border text-xs transition-colors ${
                  selected?.id === c.id
                    ? "bg-sky-500/10 border-sky-500"
                    : "bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-slate-800 hover:border-sky-400"
                }`}
              >
                <div className="flex justify-between font-bold">
                  <span className="text-sky-500">{c.case_number}</span>
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500">{c.risk_level}</span>
                </div>
                <p className="font-medium mt-1">{c.consumer_id} — {c.consumer_name}</p>
                <p className="text-slate-500 mt-0.5">Status: {c.status}</p>
              </button>
            ))
          )}
        </div>

        {/* Case Detail & Inspection Form */}
        <div className="lg:col-span-2 space-y-6">
          {selected ? (
            <>
              <div className="glass-card rounded-2xl p-5 space-y-3 text-xs">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h3 className="text-base font-bold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                    {selected.case_number} — {selected.consumer_name}
                  </h3>
                  <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-500 font-semibold">
                    Anomaly Score: {selected.anomaly_score}
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-2 text-slate-600 dark:text-slate-300">
                  <p><strong>Consumer ID:</strong> {selected.consumer_id}</p>
                  <p><strong>Meter Number:</strong> {selected.meter_number}</p>
                  <p><strong>Phone:</strong> {selected.consumer_phone}</p>
                  <p><strong>Address:</strong> {selected.consumer_address}</p>
                </div>
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300">
                  <strong>Flagged Indicators:</strong> {selected.contributing_indicators}
                </div>
              </div>

              {/* Recent Meter Readings */}
              <div className="glass-card rounded-2xl p-5">
                <h4 className="font-semibold text-sm mb-3">Consumer Meter Reading History</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 dark:bg-navy-800 uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Prev → Curr</th>
                        <th className="px-3 py-2">Units (kWh)</th>
                        <th className="px-3 py-2">Event Flag</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {readings.slice(0, 6).map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2">{r.reading_date}</td>
                          <td className="px-3 py-2">{r.previous_reading} → {r.current_reading}</td>
                          <td className="px-3 py-2 font-bold text-sky-500">{r.units_consumed}</td>
                          <td className="px-3 py-2">{r.meter_event_flag ? "Tamper/Outage" : "Normal"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Update Investigation Form */}
              <form onSubmit={handleUpdate} className="glass-card rounded-2xl p-5 space-y-4 text-xs">
                <h4 className="font-semibold text-sm flex items-center gap-2"><ClipboardCheck className="w-4 h-4 text-sky-500" /> Field Inspection Report</h4>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold mb-1">Investigation Status</label>
                    <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950">
                      {["Assigned", "Under Investigation", "Reviewed", "Closed"].map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Upload Inspection Evidence</label>
                    <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-sky-500 text-sky-500 cursor-pointer hover:bg-sky-500/5">
                      <Upload className="w-4 h-4" />
                      <span>{selected.evidence_file ? selected.evidence_file : "Choose Evidence File"}</span>
                      <input type="file" onChange={handleEvidenceUpload} className="hidden" />
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Investigation Notes</label>
                  <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1 flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Official Inspection Report</label>
                  <textarea rows={3} value={report} onChange={(e) => setReport(e.target.value)} placeholder="Summarize physical meter check, seal status, and findings..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
                </div>
                <button type="submit" className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold">
                  Save Investigation Update
                </button>
              </form>
            </>
          ) : (
            <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-500">
              Select an assigned case to view details and submit an inspection report.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
