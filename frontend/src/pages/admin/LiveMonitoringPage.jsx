import React, { useEffect, useState } from "react";
import { Play, Pause, RotateCcw, Square, Radio, Cpu, Activity, AlertTriangle, Loader2 } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import PageHeader from "../../components/ui/PageHeader";
import StatusBadge from "../../components/ui/StatusBadge";
import EmptyState from "../../components/ui/EmptyState";
import usePolling from "../../hooks/usePolling";
import api from "../../services/api";

export default function LiveMonitoringPage() {
  const [status, setStatus] = useState(null);
  const [readings, setReadings] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [alertSummary, setAlertSummary] = useState({ total_alerts: 0, high_critical_count: 0 });
  const [numMeters, setNumMeters] = useState(5);
  const [intervalSec, setIntervalSec] = useState(4);
  const [scenario, setScenario] = useState("normal");
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const fetchLive = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [stRes, rdRes, alRes] = await Promise.all([
        api.get("/admin/simulator/status"),
        api.get("/admin/simulator/readings", { params: { page: 1, per_page: 25 } }),
        api.get("/admin/simulator/alerts", { params: { page: 1, per_page: 15 } }),
      ]);
      const sim = stRes.data.simulator;
      setStatus(sim);
      setReadings(rdRes.data.readings || []);
      setAlerts(alRes.data.alerts || []);
      setAlertSummary(alRes.data.summary || { total_alerts: 0, high_critical_count: 0 });
    } catch (error) {
      if (!silent) setErr(error.response?.data?.error || "Failed to load live simulator data.");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchLive(false);
  }, []);

  const pollIntervalMs = Math.max(3000, Math.min(5000, (status?.interval_seconds || 4) * 1000));
  usePolling(() => fetchLive(true), pollIntervalMs, status?.state === "running");

  const handleControl = async (action) => {
    setErr("");
    setMsg("");
    setActionBusy(true);
    try {
      const payload =
        action === "start"
          ? { num_meters: Number(numMeters), interval_seconds: Number(intervalSec), scenario }
          : {};
      const res = await api.post(`/admin/simulator/${action}`, payload);
      setMsg(res.data.message);
      await fetchLive(true);
    } catch (error) {
      setErr(error.response?.data?.error || `Failed to ${action} simulator.`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleDetectNow = async () => {
    setErr("");
    setMsg("");
    setActionBusy(true);
    try {
      const res = await api.post("/admin/simulator/detect");
      setMsg(res.data.message);
      await fetchLive(true);
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to run live ML detection.");
    } finally {
      setActionBusy(false);
    }
  };

  const chartData = [...readings]
    .slice(0, 20)
    .reverse()
    .map((r) => ({
      time: r.recorded_at ? new Date(r.recorded_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "",
      power_kw: r.power_kw,
      meter: r.meter_id,
    }));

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
        title="Live Software Meter Simulator"
        description="Configure virtual electricity meters, stream simulated readings, and monitor ML anomaly alerts."
        breadcrumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Live Simulator" }]}
        actions={
          <div className="flex flex-wrap gap-2">
            <span className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold">
              SIMULATED DATA
            </span>
            <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-navy-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium">
              REAL DATA NOT CONNECTED
            </span>
          </div>
        }
      />

      {msg && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">{err}</div>}

      {/* Status KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Simulator Status</span>
            <Radio className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-xl font-bold capitalize mt-1.5">{status?.state || "stopped"}</p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Virtual Meters</span>
            <Activity className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-xl font-bold mt-1.5">{status?.active_virtual_meters ?? 0}</p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Readings Received</span>
            <Cpu className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-xl font-bold mt-1.5">{status?.total_persisted_readings ?? 0}</p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Simulated Alerts</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-xl font-bold mt-1.5 text-rose-600">{alertSummary.total_alerts}</p>
        </div>
      </div>

      {/* Simulator Controls */}
      <div className="surface-card rounded-xl p-5 space-y-4">
        <h3 className="font-semibold text-sm">Simulator Controls</h3>
        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Virtual Meters (1–25)</label>
            <input
              type="number"
              min="1"
              max="25"
              value={numMeters}
              onChange={(e) => setNumMeters(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Reading Interval (3–5 sec)</label>
            <select
              value={intervalSec}
              onChange={(e) => setIntervalSec(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            >
              <option value={3}>Every 3 seconds</option>
              <option value={4}>Every 4 seconds</option>
              <option value={5}>Every 5 seconds</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Simulation Scenario</label>
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950"
            >
              <option value="normal">Normal Consumption Pattern</option>
              <option value="anomaly">Test Anomaly Scenario</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => handleControl("start")}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" /> Start
          </button>
          <button
            type="button"
            disabled={actionBusy || status?.state !== "running"}
            onClick={() => handleControl("pause")}
            className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            <Pause className="w-3.5 h-3.5" /> Pause
          </button>
          <button
            type="button"
            disabled={actionBusy || status?.state !== "paused"}
            onClick={() => handleControl("resume")}
            className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Resume
          </button>
          <button
            type="button"
            disabled={actionBusy || status?.state === "stopped"}
            onClick={() => handleControl("stop")}
            className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            <Square className="w-3.5 h-3.5" /> Stop
          </button>
          <button
            type="button"
            disabled={actionBusy}
            onClick={handleDetectNow}
            className="ml-auto px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-navy-800 text-xs font-medium"
          >
            Run Window ML Check
          </button>
        </div>
      </div>

      {/* Live Consumption Chart */}
      <div className="surface-card rounded-xl p-5">
        <h3 className="font-semibold text-sm mb-4">Live Power Demand Stream (kW — SIMULATED)</h3>
        {chartData.length === 0 ? (
          <EmptyState title="No simulated readings yet" description="Click Start above to stream virtual meter readings." />
        ) : (
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="time" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Line type="monotone" dataKey="power_kw" stroke="#0284c7" strokeWidth={2} dot={{ r: 3 }} name="Power (kW)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Latest Readings & Simulated Alerts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
            Latest Simulated Readings
          </div>
          {readings.length === 0 ? (
            <EmptyState title="No readings recorded" description="Start the simulator to view incoming virtual meter readings." />
          ) : (
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Meter ID</th>
                    <th className="px-3 py-2">Power</th>
                    <th className="px-3 py-2">Scenario</th>
                    <th className="px-3 py-2">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {readings.slice(0, 15).map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-mono font-semibold text-sky-600">{r.meter_id}</td>
                      <td className="px-3 py-2">{r.power_kw} kW</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={r.scenario === "anomaly" ? "Suspicious" : "Normal"} />
                      </td>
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

        <div className="surface-card rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
            Simulated ML Anomaly Alerts
          </div>
          {alerts.length === 0 ? (
            <EmptyState title="No simulated alerts" description="Switch to Test Anomaly Scenario and run the simulator to test anomaly detection." />
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-80 overflow-y-auto text-xs">
              {alerts.map((a) => (
                <div key={a.id} className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-sky-600">{a.meter_id} ({a.consumer_id})</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-500">Score: {a.anomaly_score}</span>
                      <StatusBadge status={a.risk_level} />
                    </div>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{a.advisory_note}</p>
                  <p className="text-[11px] text-slate-400">
                    {a.model_used} • {a.provenance} • {a.detected_at ? new Date(a.detected_at).toLocaleString() : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
