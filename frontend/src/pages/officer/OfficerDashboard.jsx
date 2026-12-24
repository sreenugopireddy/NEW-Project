import React, { useEffect, useState } from "react";
import { ClipboardCheck, Upload, FileText, CheckCircle2, AlertTriangle, Download, Radio } from "lucide-react";
import PageHeader from "../../components/ui/PageHeader";
import StatusBadge from "../../components/ui/StatusBadge";
import EmptyState from "../../components/ui/EmptyState";
import usePolling from "../../hooks/usePolling";
import { triggerBlobDownload } from "../../utils/download";
import api from "../../services/api";

export default function OfficerDashboard() {
  const [cases, setCases] = useState([]);
  const [tab, setTab] = useState("active"); // active | history
  const [selected, setSelected] = useState(null);
  const [readings, setReadings] = useState([]);
  const [history, setHistory] = useState([]);
  const [status, setStatus] = useState("Under Investigation");
  const [notes, setNotes] = useState("");
  const [report, setReport] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [readingsErr, setReadingsErr] = useState("");
  const [historyErr, setHistoryErr] = useState("");
  const [loadingCases, setLoadingCases] = useState(true);
  const [loadingReadings, setLoadingReadings] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [liveReadings, setLiveReadings] = useState([]);
  const [liveAlerts, setLiveAlerts] = useState([]);

  const loadLiveTelemetry = async () => {
    try {
      const [lr, la] = await Promise.all([
        api.get("/officer/live/readings"),
        api.get("/officer/live/alerts"),
      ]);
      setLiveReadings(lr.data?.readings || []);
      setLiveAlerts(la.data?.alerts || []);
    } catch {
      // ignore if live telemetry unavailable
    }
  };

  useEffect(() => {
    loadLiveTelemetry();
  }, []);

  usePolling(loadLiveTelemetry, 4000, true);

  const loadHistory = async (caseId) => {
    setLoadingHistory(true);
    setHistoryErr("");
    try {
      const response = await api.get(`/investigations/${caseId}/history`);
      setHistory(response.data.history || []);
    } catch (error) {
      setHistoryErr(error.response?.data?.error || "Could not load investigation history.");
    } finally {
      setLoadingHistory(false);
    }
  };

  const selectCase = async (c) => {
    setSelected(c);
    setErr("");
    setReadingsErr("");
    setHistoryErr("");
    setReadings([]);
    setHistory([]);
    setLoadingReadings(true);
    setLoadingHistory(true);
    try {
      const caseRes = await api.get(`/investigations/${c.id}`);
      const investigation = caseRes.data.investigation;
      setSelected(investigation);
      setStatus(investigation.status);
      setNotes(investigation.notes || "");
      setReport(investigation.inspection_report || "");
    } catch (error) {
      setSelected(null);
      setErr(error.response?.data?.error || "Could not load assigned case details.");
      setLoadingReadings(false);
      setLoadingHistory(false);
      return;
    }

    const [readingsResult, historyResult] = await Promise.allSettled([
      api.get("/readings", { params: { consumer_db_id: c.consumer_db_id } }),
      api.get(`/investigations/${c.id}/history`),
    ]);
    if (readingsResult.status === "fulfilled") {
      setReadings(readingsResult.value.data.readings || []);
    } else {
      setReadingsErr(readingsResult.reason.response?.data?.error || "Could not load assigned consumer readings.");
    }
    if (historyResult.status === "fulfilled") {
      setHistory(historyResult.value.data.history || []);
    } else {
      setHistoryErr(historyResult.reason.response?.data?.error || "Could not load investigation history.");
    }
    setLoadingReadings(false);
    setLoadingHistory(false);
  };

  const loadCases = async (selectFirst = false) => {
    setLoadingCases(true);
    setErr("");
    try {
      const res = await api.get("/investigations");
      const list = res.data.investigations || [];
      setCases(list);
      if (selectFirst && list.length) {
        const firstActiveCase = list.find((item) => item.status !== "Closed");
        const initialCase = firstActiveCase || list[0];
        if (!firstActiveCase) setTab("history");
        await selectCase(initialCase);
      } else if (selected && !list.some((item) => item.id === selected.id)) {
        setSelected(null);
        setReadings([]);
      }
    } catch (error) {
      setErr(error.response?.data?.error || "Could not load assigned cases.");
    } finally {
      setLoadingCases(false);
    }
  };

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    const nextCases = cases.filter((item) => (
      nextTab === "active" ? item.status !== "Closed" : item.status === "Closed"
    ));
    if (!nextCases.some((item) => item.id === selected?.id)) {
      if (nextCases.length) {
        selectCase(nextCases[0]);
      } else {
        setSelected(null);
        setReadings([]);
      }
    }
  };

  useEffect(() => {
    loadCases(true);
  }, []);

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setMsg("");
    setErr("");
    setSaving(true);
    try {
      const res = await api.put(`/investigations/${selected.id}/update`, {
        status,
        notes,
        inspection_report: report,
      });
      const updated = res.data.investigation;
      setSelected(updated);
      setCases((currentCases) => currentCases.map((item) => (
        item.id === updated.id ? updated : item
      )));
      setMsg(`Case ${selected.case_number} updated successfully.`);
      await loadHistory(updated.id);
    } catch (error) {
      setErr(error.response?.data?.error || "Update failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleEvidenceUpload = async (e) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file || !selected) return;
    setMsg("");
    setErr("");
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await api.post(`/investigations/${selected.id}/evidence`, fd);
      const updated = res.data.investigation;
      setSelected(updated);
      setCases((currentCases) => currentCases.map((item) => (
        item.id === updated.id ? updated : item
      )));
      setMsg("Inspection evidence uploaded.");
      await loadHistory(updated.id);
    } catch (error) {
      setErr(error.response?.data?.error || "Evidence upload failed.");
    } finally {
      setUploading(false);
      input.value = "";
    }
  };

  const handleEvidenceDownload = async (filename = selected?.evidence_file) => {
    if (!selected || !filename) return;
    setMsg("");
    setErr("");
    setDownloading(true);
    try {
      const requestOptions = { responseType: "blob" };
      if (filename !== selected.evidence_file) requestOptions.params = { filename };
      const res = await api.get(`/investigations/${selected.id}/evidence`, requestOptions);
      triggerBlobDownload(res.data, filename);
      setMsg("Evidence download started.");
    } catch (error) {
      setErr(error.response?.data?.error || "Evidence download failed.");
    } finally {
      setDownloading(false);
    }
  };

  const filteredCases = cases.filter((c) =>
    tab === "active" ? c.status !== "Closed" : c.status === "Closed"
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Electricity Officer Field Portal"
        description="Review assigned anomaly alerts, inspect consumer readings, upload evidence, and submit inspection reports."
        breadcrumbs={[{ label: "Officer" }, { label: "Investigations" }]}
        actions={
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 p-1 text-xs">
            <button
              type="button"
              onClick={() => handleTabChange("active")}
              aria-pressed={tab === "active"}
              className={`px-3 py-1.5 rounded-md font-medium ${tab === "active" ? "bg-sky-600 text-white" : "text-slate-600 dark:text-slate-300"}`}
            >
              Active Cases ({cases.filter((c) => c.status !== "Closed").length})
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("history")}
              aria-pressed={tab === "history"}
              className={`px-3 py-1.5 rounded-md font-medium ${tab === "history" ? "bg-sky-600 text-white" : "text-slate-600 dark:text-slate-300"}`}
            >
              History ({cases.filter((c) => c.status === "Closed").length})
            </button>
          </div>
        }
      />

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}
      {err && (
        <div role="alert" className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
          {err}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Assigned Cases List */}
        <div className="surface-card rounded-xl p-4 space-y-2.5">
          <h3 className="font-semibold text-sm mb-2">
            {tab === "active" ? "Assigned Cases" : "Closed Investigation History"} ({filteredCases.length})
          </h3>
          {loadingCases ? (
            <p role="status" className="p-3 text-xs text-slate-500">Loading assigned cases...</p>
          ) : filteredCases.length === 0 ? (
            <EmptyState title="No cases in this view" description={tab === "active" ? "No active cases are assigned to you." : "No closed investigations yet."} />
          ) : (
            filteredCases.map((c) => (
              <button
                key={c.id}
                onClick={() => selectCase(c)}
                className={`w-full text-left p-3 rounded-lg border text-xs transition-colors ${
                  selected?.id === c.id
                    ? "bg-sky-50 dark:bg-sky-950/40 border-sky-600"
                    : "bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-slate-800 hover:border-sky-400"
                }`}
              >
                <div className="flex justify-between font-semibold items-center">
                  <span className="text-sky-600 dark:text-sky-400">{c.case_number}</span>
                  <StatusBadge status={c.risk_level || "Medium"} />
                </div>
                <p className="font-medium mt-1">{c.consumer_id} — {c.consumer_name}</p>
                <div className="mt-1.5"><StatusBadge status={c.status} /></div>
              </button>
            ))
          )}
        </div>

        {/* Case Detail & Inspection Form */}
        <div className="lg:col-span-2 space-y-6">
          {selected ? (
            <>
              <div className="surface-card rounded-xl p-5 space-y-3 text-xs">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h3 className="text-base font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    {selected.case_number} — {selected.consumer_name}
                  </h3>
                  <span className="px-2.5 py-1 rounded-md bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 font-semibold">
                    Anomaly Score: {selected.anomaly_score}
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-2 text-slate-600 dark:text-slate-300">
                  <p><strong>Consumer ID:</strong> {selected.consumer_id}</p>
                  <p><strong>Meter Number:</strong> {selected.meter_number}</p>
                  <p><strong>Phone:</strong> {selected.consumer_phone}</p>
                  <p><strong>Address:</strong> {selected.consumer_address}</p>
                  {selected.closed_at && <p><strong>Closed:</strong> {new Date(selected.closed_at).toLocaleString()}</p>}
                </div>
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
                  <strong>Flagged Indicators:</strong> {selected.contributing_indicators}
                </div>
              </div>

              <div className="surface-card rounded-xl p-5 space-y-3">
                <h4 className="font-semibold text-sm">Investigation Update History</h4>
                {historyErr && <p role="alert" className="text-xs text-rose-600">{historyErr}</p>}
                {loadingHistory ? (
                  <p role="status" className="text-xs text-slate-500">Loading investigation history...</p>
                ) : history.length === 0 ? (
                  <p className="text-xs text-slate-500">No investigation updates have been recorded yet.</p>
                ) : (
                  <ol className="space-y-3">
                    {history.map((item) => (
                      <li key={item.id} className="border-l-2 border-sky-200 dark:border-sky-800 pl-3 text-xs">
                        <div className="flex flex-wrap justify-between gap-2">
                          <strong className="capitalize">{item.event_type.replace(/_/g, " ")}</strong>
                          <span className="text-slate-500">{new Date(item.created_at).toLocaleString()}</span>
                        </div>
                        <p className="text-slate-500">By {item.actor_name}{item.status ? ` · ${item.status}` : ""}</p>
                        {item.previous_status && item.previous_status !== item.status && (
                          <p className="text-slate-500">Previous status: {item.previous_status}</p>
                        )}
                        {item.notes && <p className="mt-1 whitespace-pre-wrap">{item.notes}</p>}
                        {item.inspection_report && (
                          <p className="mt-1 whitespace-pre-wrap">{item.inspection_report}</p>
                        )}
                        {item.evidence_file && (
                          <button
                            type="button"
                            onClick={() => handleEvidenceDownload(item.evidence_file)}
                            disabled={downloading}
                            aria-label={`Download evidence ${item.evidence_file}`}
                            className="mt-1 text-sky-600 hover:underline disabled:opacity-60"
                          >
                            Download {item.evidence_file}
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {/* Recent Meter Readings */}
              <div className="surface-card rounded-xl p-5">
                <h4 className="font-semibold text-sm mb-3">Consumer Meter Reading History</h4>
                {readingsErr && <p role="alert" className="mb-3 text-xs text-rose-600">{readingsErr}</p>}
                {loadingReadings ? (
                  <p role="status" className="text-xs text-slate-500">Loading meter readings...</p>
                ) : readings.length === 0 ? (
                  <p className="text-xs text-slate-500">No meter readings are available for this assigned consumer.</p>
                ) : <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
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
                          <td className="px-3 py-2 font-semibold text-sky-600">{r.units_consumed}</td>
                          <td className="px-3 py-2">{r.meter_event_flag ? "Tamper/Outage" : "Normal"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>}
              </div>

              {/* Update Investigation Form */}
              <form onSubmit={handleUpdate} className="surface-card rounded-xl p-5 space-y-4 text-xs">
                <h4 className="font-semibold text-sm flex items-center gap-2"><ClipboardCheck className="w-4 h-4 text-sky-600" /> Field Inspection Report</h4>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="investigation-status" className="block font-medium mb-1">Investigation Status</label>
                    <select id="investigation-status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950">
                      {["Assigned", "Under Investigation", "Reviewed", "Closed"].map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Supporting Evidence (PNG, JPG, PDF, CSV, DOC, DOCX)</label>
                    <div className="flex gap-2">
                      <label className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-sky-600 text-sky-600 cursor-pointer hover:bg-sky-50 dark:hover:bg-sky-950/30">
                        <Upload className="w-4 h-4" />
                        <span className="truncate">{selected.evidence_file ? selected.evidence_file : "Upload Evidence"}</span>
                        <input
                          type="file"
                          accept=".png,.jpg,.jpeg,.pdf,.txt,.csv,.doc,.docx"
                          onChange={handleEvidenceUpload}
                          disabled={uploading}
                          aria-label="Upload investigation evidence"
                          className="hidden"
                        />
                      </label>
                      {selected.evidence_file && (
                        <button type="button" onClick={() => handleEvidenceDownload()} title="Download Evidence" aria-label="Download evidence" disabled={downloading} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-navy-800 disabled:opacity-60">
                          {downloading ? "Downloading..." : <Download className="w-4 h-4" />}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div>
                  <label htmlFor="investigation-notes" className="block font-medium mb-1">Investigation Notes</label>
                  <textarea id="investigation-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
                </div>
                <div>
                  <label htmlFor="inspection-report" className="block font-medium mb-1 flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Official Inspection Report</label>
                  <textarea id="inspection-report" rows={3} value={report} onChange={(e) => setReport(e.target.value)} placeholder="Summarize physical meter check, seal status, and findings..." className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
                </div>
                <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium disabled:opacity-60">
                  {saving ? "Saving..." : "Save Investigation Update"}
                </button>
              </form>
            </>
          ) : (
            <div className="surface-card rounded-xl p-8 text-center text-sm text-slate-500">
              Select a case from the list to view details and submit an inspection report.
            </div>
          )}
        </div>
      </div>

      {/* Live Telemetry & Alerts (Assigned Consumers Only — SIMULATED) */}
      <div className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <Radio className="w-4 h-4 text-sky-600" /> Live Assigned-Case Telemetry &amp; Alerts
          </h3>
          <span className="text-[11px] px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-medium">
            SIMULATED DATA (ASSIGNED CONSUMERS ONLY)
          </span>
        </div>
        <div className="grid lg:grid-cols-2 gap-4 text-xs">
          <div>
            <h4 className="font-semibold mb-2">Latest Simulated Readings</h4>
            {liveReadings.length === 0 ? (
              <p className="text-slate-500">No live simulated readings for your assigned consumers.</p>
            ) : (
              <div className="overflow-x-auto max-h-56 border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Meter</th>
                      <th className="px-3 py-2">Consumer</th>
                      <th className="px-3 py-2">Power</th>
                      <th className="px-3 py-2">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {liveReadings.slice(0, 8).map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 font-mono">{r.meter_id}</td>
                        <td className="px-3 py-2">{r.consumer_id}</td>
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
            <h4 className="font-semibold mb-2">Simulated Anomaly Alerts</h4>
            {liveAlerts.length === 0 ? (
              <p className="text-slate-500">No simulated anomaly alerts for your assigned consumers.</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {liveAlerts.slice(0, 6).map((a) => {
                  const matchedCase = cases.find((c) => c.consumer_db_id === a.consumer_db_id);
                  return (
                    <div key={a.id} className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                      <div className="flex justify-between items-center font-semibold">
                        <span className="font-mono">{a.meter_id} ({a.consumer_id})</span>
                        <StatusBadge status={a.risk_level} />
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-1">
                        Score: {a.anomaly_score} • {a.detected_at ? new Date(a.detected_at).toLocaleTimeString() : ""}
                      </p>
                      {matchedCase && (
                        <button
                          type="button"
                          onClick={() => selectCase(matchedCase)}
                          className="mt-1 text-sky-600 hover:underline font-medium"
                        >
                          Open {matchedCase.case_number}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
