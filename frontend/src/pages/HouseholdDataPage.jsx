import React, { useEffect, useState } from "react";
import { Upload, ShieldAlert, Cpu, Calendar, Gauge, FileCheck2, Loader2 } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import AlertBanner from "../components/ui/AlertBanner";
import StatusBadge from "../components/ui/StatusBadge";
import EmptyState from "../components/ui/EmptyState";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

export default function HouseholdDataPage() {
  const { user } = useAuth();
  const [apspdclStatus, setApspdclStatus] = useState(null);
  const [data, setData] = useState(null);
  const [selectedMeter, setSelectedMeter] = useState("");
  const [meterOverride, setMeterOverride] = useState("");
  const [newMeterId, setNewMeterId] = useState("");
  const [newMeterType, setNewMeterType] = useState("Single-Phase");
  const [newHouseholdLabel, setNewHouseholdLabel] = useState("");
  const [consent, setConsent] = useState(false);
  const [evaluation, setEvaluation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const homePath = user?.role === "admin" ? "/admin" : "/consumer";

  const loadAll = async (meterFilter = selectedMeter) => {
    setErr("");
    try {
      const [stRes, recRes] = await Promise.all([
        api.get("/apspdcl/status"),
        api.get("/apspdcl/records", { params: meterFilter ? { meter_id: meterFilter } : {} }),
      ]);
      setApspdclStatus(stRes.data.apspdcl);
      setData(recRes.data);
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to load APSPDCL household data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll(selectedMeter);
  }, [selectedMeter]);

  const handleImport = async (e) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setMsg("");
    setErr("");
    if (!consent) {
      setErr("Please confirm consumer authorization / consent before importing genuine meter readings.");
      input.value = "";
      return;
    }
    const fd = new FormData();
    fd.append("file", file);
    fd.append("consent_confirmed", "true");
    if (meterOverride.trim()) fd.append("meter_id", meterOverride.trim());
    setBusy(true);
    try {
      const res = await api.post("/apspdcl/import", fd);
      setMsg(res.data.message);
      setEvaluation(null);
      await loadAll(selectedMeter);
    } catch (error) {
      setErr(error.response?.data?.error || "Import failed.");
    } finally {
      setBusy(false);
      input.value = "";
    }
  };

  const handleEvaluate = async () => {
    setMsg("");
    setErr("");
    setBusy(true);
    try {
      const res = await api.post("/apspdcl/evaluate", {
        meter_id: selectedMeter || undefined,
      });
      setEvaluation(res.data.evaluation);
    } catch (error) {
      setErr(error.response?.data?.error || "Anomaly evaluation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterMeter = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    if (!newMeterId.trim()) {
      setErr("Meter ID is required to register a household meter.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.post("/apspdcl/meters", {
        meter_id: newMeterId.trim(),
        meter_type: newMeterType,
        household_label: newHouseholdLabel.trim() || undefined,
      });
      setMsg(res.data.message || "Household meter registered.");
      setNewMeterId("");
      setNewHouseholdLabel("");
      await loadAll(selectedMeter);
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to register household meter.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-7 h-7 animate-spin text-sky-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="APSPDCL Genuine Household Meter Testing"
        description="Import authorized household electricity meter exports, inspect daily/monthly usage, and run unsupervised anomaly checks."
        breadcrumbs={[{ label: "Dashboard", to: homePath }, { label: "APSPDCL Household Data" }]}
        actions={
          <span className={`px-2.5 py-1 rounded-md border text-xs font-semibold ${
            apspdclStatus?.connected
              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
              : "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300"
          }`}>
            {apspdclStatus?.status_label || "REAL DATA NOT CONNECTED"}
          </span>
        }
      />

      {/* Honest APSPDCL Connection Status */}
      {!apspdclStatus?.connected && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">{apspdclStatus?.message}</p>
            <p className="mt-1 text-amber-700 dark:text-amber-300">
              No unofficial scraping or simulated fallback is used. Import an authorized CSV/Excel household meter export below (classified as <code>REAL_AUTHORIZED_IMPORT</code>).
            </p>
          </div>
        </div>
      )}

      <AlertBanner type="success" message={msg} />
      <AlertBanner type="error" message={err} />

      {/* Register Household Meter */}
      <form onSubmit={handleRegisterMeter} className="surface-card rounded-xl p-5 space-y-4 text-xs">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Gauge className="w-4 h-4 text-sky-600" /> Register Household Meter
        </h3>
        <div className="grid sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block font-medium mb-1">Meter ID</label>
            <input
              type="text"
              value={newMeterId}
              onChange={(e) => setNewMeterId(e.target.value)}
              placeholder="e.g., HH-MTR-02"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Meter Type</label>
            <select
              value={newMeterType}
              onChange={(e) => setNewMeterType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            >
              <option value="Single-Phase">Single-Phase</option>
              <option value="Three-Phase">Three-Phase</option>
              <option value="Smart AMI">Smart AMI</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Household Label (optional)</label>
            <input
              type="text"
              value={newHouseholdLabel}
              onChange={(e) => setNewHouseholdLabel(e.target.value)}
              placeholder="e.g., Unit B"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="py-2 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium disabled:opacity-50"
          >
            Register Meter
          </button>
        </div>
      </form>

      {/* Authorized Import Card */}
      <div className="surface-card rounded-xl p-5 space-y-4 text-xs">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <FileCheck2 className="w-4 h-4 text-sky-600" /> Import Authorized Household Readings (CSV / Excel)
        </h3>
        <div className="grid sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block font-medium mb-1">Household Meter ID (optional if column in file)</label>
            <input
              type="text"
              value={meterOverride}
              onChange={(e) => setMeterOverride(e.target.value)}
              placeholder="e.g., HH-MTR-01"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <label className="py-2 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium flex items-center justify-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" /> {busy ? "Processing..." : "Select Authorized CSV / Excel"}
            <input type="file" accept=".csv,.xlsx,.xls" disabled={busy} onChange={handleImport} className="hidden" />
          </label>
        </div>
        <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="rounded border-slate-300 text-sky-600" />
          <span>I confirm these readings are from an authorized household export with consumer consent.</span>
        </label>
      </div>

      {/* Filter & ML Evaluation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <label className="font-medium">Filter by Meter:</label>
          <select
            value={selectedMeter}
            onChange={(e) => setSelectedMeter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900"
          >
            <option value="">All Authorized Meters ({data?.meters?.length || 0})</option>
            {(data?.meters || []).map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={busy || (data?.total_records || 0) < 3}
          onClick={handleEvaluate}
          className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium flex items-center gap-2 disabled:opacity-50"
        >
          <Cpu className="w-3.5 h-3.5" /> Run Unsupervised ML Anomaly Check
        </button>
      </div>

      {/* Unsupervised ML Evaluation Output (No Fake Metrics) */}
      {evaluation && (
        <div className="surface-card rounded-xl p-5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-sm">Unsupervised ML Evaluation on Genuine Records</h3>
            <span className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 font-medium">
              {evaluation.data_source.join(", ")}
            </span>
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Sample Count</p>
              <p className="text-lg font-bold">{evaluation.sample_count}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Anomalies Flagged</p>
              <p className="text-lg font-bold text-amber-600">{evaluation.anomaly_count}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Missing in Imports</p>
              <p className="text-lg font-bold">{evaluation.missing_records_in_imports}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Verified Theft Labels</p>
              <p className="text-sm font-semibold text-slate-600">Unavailable</p>
            </div>
          </div>
          <p className="text-slate-600 dark:text-slate-300">
            <strong>Validation Notice:</strong> {evaluation.supervised_validation_status} {evaluation.advisory_note}
          </p>
        </div>
      )}

      {/* Daily & Monthly Summaries */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm flex items-center gap-2 mb-3">
            <Calendar className="w-4 h-4 text-sky-600" /> Daily Consumption Summary
          </h3>
          {(data?.daily_summary || []).length === 0 ? (
            <EmptyState title="No genuine daily records" description="Import authorized household readings to view daily kWh totals." />
          ) : (
            <div className="max-h-60 overflow-y-auto text-xs divide-y divide-slate-200/70 dark:divide-slate-800">
              {data.daily_summary.map((d) => (
                <div key={d.date} className="py-2 flex justify-between">
                  <span>{d.date}</span>
                  <span className="font-semibold text-sky-600">{d.units_kwh} kWh</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm flex items-center gap-2 mb-3">
            <Gauge className="w-4 h-4 text-sky-600" /> Monthly Consumption Summary
          </h3>
          {(data?.monthly_summary || []).length === 0 ? (
            <EmptyState title="No genuine monthly records" description="Import authorized household readings to view monthly kWh totals." />
          ) : (
            <div className="max-h-60 overflow-y-auto text-xs divide-y divide-slate-200/70 dark:divide-slate-800">
              {data.monthly_summary.map((m) => (
                <div key={m.month} className="py-2 flex justify-between">
                  <span>{m.month}</span>
                  <span className="font-semibold text-teal-600">{m.units_kwh} kWh</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Registered Meters & Meter-Reported Tamper Events */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm flex items-center gap-2 mb-3">
            <Gauge className="w-4 h-4 text-sky-600" /> Registered Household Meters ({(data?.registered_meters || []).length})
          </h3>
          {(data?.registered_meters || []).length === 0 ? (
            <EmptyState title="No registered meters" description="Register a meter above or import an authorized CSV with a meter_id column." />
          ) : (
            <div className="max-h-60 overflow-y-auto text-xs divide-y divide-slate-200/70 dark:divide-slate-800">
              {data.registered_meters.map((m) => (
                <div key={m.meter_id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold">{m.meter_id}</span>
                    {m.household_label && <span className="ml-2 text-slate-500">({m.household_label})</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">{m.connection_status}</span>
                    <StatusBadge status={m.data_source} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm flex items-center gap-2 mb-3">
            <ShieldAlert className="w-4 h-4 text-rose-600" /> Meter-Reported Tamper Events ({(data?.tamper_events || []).length})
          </h3>
          {(data?.tamper_events || []).length === 0 ? (
            <EmptyState title="No tamper events reported" description="Only documented meter event codes from authorized imports or feeds appear here." />
          ) : (
            <div className="max-h-60 overflow-y-auto text-xs divide-y divide-slate-200/70 dark:divide-slate-800">
              {data.tamper_events.map((ev) => (
                <div key={ev.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold">{ev.meter_id}</span>
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-mono">
                      {ev.event_code}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">{ev.severity}</span>
                    <StatusBadge status={ev.data_source} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Imported Records Table */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
          Authorized Household Meter History ({data?.total_records || 0} records)
        </div>
        {(data?.records || []).length === 0 ? (
          <EmptyState title="No authorized records imported" description="Upload a genuine CSV/Excel export above to inspect individual household readings." />
        ) : (
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Meter ID</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Consumption (kWh)</th>
                  <th className="px-4 py-2.5">Data Source</th>
                  <th className="px-4 py-2.5">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {data.records.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{r.meter_id}</td>
                    <td className="px-4 py-2.5">{r.recorded_at ? new Date(r.recorded_at).toLocaleString() : "-"}</td>
                    <td className="px-4 py-2.5 font-semibold text-sky-600">{r.units_kwh} kWh</td>
                    <td className="px-4 py-2.5"><StatusBadge status={r.data_source} /></td>
                    <td className="px-4 py-2.5">{r.is_abnormal_flag ? "Abnormal Unit Flagged" : "Valid"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
