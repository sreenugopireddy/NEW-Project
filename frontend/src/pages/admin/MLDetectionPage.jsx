import React, { useEffect, useState } from "react";
import { Play, Cpu, RefreshCw, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import api from "../../services/api";

export default function MLDetectionPage() {
  const [results, setResults] = useState([]);
  const [summary, setSummary] = useState({ total: 0, normal_count: 0, suspicious_count: 0 });
  const [metrics, setMetrics] = useState(null);
  const [algorithm, setAlgorithm] = useState("ensemble");
  const [riskFilter, setRiskFilter] = useState("");
  const [running, setRunning] = useState(false);
  const [training, setTraining] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const loadAll = async () => {
    const [resRes, metRes] = await Promise.all([
      api.get("/ml/results", { params: { risk_level: riskFilter } }),
      api.get("/ml/metrics"),
    ]);
    setResults(resRes.data.results || []);
    setSummary(resRes.data.summary || { total: 0, normal_count: 0, suspicious_count: 0 });
    setMetrics(metRes.data.metrics || null);
  };

  useEffect(() => {
    loadAll();
  }, [riskFilter]);

  const handleRunDetection = async () => {
    setRunning(true);
    setStatusMsg("");
    try {
      const res = await api.post("/ml/run-detection", { algorithm });
      setStatusMsg(
        `Detection completed: ${res.data.summary.analyzed} consumers analyzed (${res.data.summary.suspicious_count} suspicious alerts).`
      );
      await loadAll();
    } finally {
      setRunning(false);
    }
  };

  const handleRetrain = async () => {
    setTraining(true);
    setStatusMsg("");
    try {
      const res = await api.post("/ml/train", {
        dataset_filename: "synthetic_electricity_1200.csv",
        dataset_name: "synthetic_electricity_1200.csv",
      });
      setMetrics(res.data.metrics);
      setStatusMsg("Random Forest & Isolation Forest models retrained and saved with Joblib.");
    } finally {
      setTraining(false);
    }
  };

  const rf = metrics?.random_forest;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">AI Detection Center</h2>
          <p className="text-xs text-slate-500">Run ML anomaly detection, inspect model evaluation metrics, and review risk alerts.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={algorithm}
            onChange={(e) => setAlgorithm(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs font-semibold"
          >
            <option value="ensemble">Ensemble (RF + Isolation Forest)</option>
            <option value="random_forest">Random Forest Classifier</option>
            <option value="isolation_forest">Isolation Forest</option>
          </select>
          <button
            onClick={handleRetrain}
            disabled={training}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${training ? "animate-spin" : ""}`} /> Retrain Models
          </button>
          <button
            onClick={handleRunDetection}
            disabled={running}
            className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-sky-500/25 disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" /> {running ? "Analyzing..." : "Run Detection"}
          </button>
        </div>
      </div>

      {/* Disclaimer Banner */}
      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2.5">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>Experimental Anomaly Alerts:</strong> Suspicious predictions indicate statistical consumption anomalies and do NOT prove electricity theft. Metrics shown below are evaluated on synthetic demonstration data ({metrics?.dataset_rows || 1200} records) and do not represent real-world utility accuracy.
        </span>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {statusMsg}
        </div>
      )}

      {/* Summary + Model Evaluation */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <h3 className="font-semibold text-sm flex items-center gap-2"><Cpu className="w-4 h-4 text-sky-500" /> Detection Summary</h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
              <p className="text-xs text-slate-500">Normal</p>
              <p className="text-2xl font-bold text-emerald-500">{summary.normal_count}</p>
            </div>
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
              <p className="text-xs text-slate-500">Suspicious</p>
              <p className="text-2xl font-bold text-rose-500">{summary.suspicious_count}</p>
            </div>
          </div>
          <div className="text-xs text-slate-500 space-y-1 pt-2">
            <p><strong>Dataset:</strong> {metrics?.dataset_name}</p>
            <p><strong>Total Records:</strong> {metrics?.dataset_rows}</p>
          </div>
        </div>

        <div className="lg:col-span-2 glass-card rounded-2xl p-5">
          <h3 className="font-semibold text-sm mb-3">Random Forest Evaluation (Synthetic Holdout Split)</h3>
          {rf ? (
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">Precision</p>
                  <p className="text-xl font-bold text-sky-500">{(rf.precision * 100).toFixed(1)}%</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">Recall</p>
                  <p className="text-xl font-bold text-sky-500">{(rf.recall * 100).toFixed(1)}%</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">F1-Score</p>
                  <p className="text-xl font-bold text-emerald-500">{(rf.f1_score * 100).toFixed(1)}%</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">Accuracy</p>
                  <p className="text-xl font-bold">{(rf.accuracy * 100).toFixed(1)}%</p>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs">
                <p className="font-semibold mb-2">Confusion Matrix (Test n={rf.test_size})</p>
                <table className="w-full text-center border-collapse">
                  <thead>
                    <tr className="text-slate-400">
                      <th></th>
                      <th className="p-1">Pred Normal</th>
                      <th className="p-1">Pred Suspicious</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="font-semibold text-left p-1">Actual Normal</td>
                      <td className="p-1.5 bg-emerald-500/15 font-bold rounded">{rf.confusion_matrix?.[0]?.[0]}</td>
                      <td className="p-1.5 bg-rose-500/10">{rf.confusion_matrix?.[0]?.[1]}</td>
                    </tr>
                    <tr>
                      <td className="font-semibold text-left p-1">Actual Suspicious</td>
                      <td className="p-1.5 bg-rose-500/10">{rf.confusion_matrix?.[1]?.[0]}</td>
                      <td className="p-1.5 bg-emerald-500/15 font-bold rounded">{rf.confusion_matrix?.[1]?.[1]}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Model metrics unavailable.</p>
          )}
        </div>
      </div>

      {/* Filter & Results Table */}
      <div className="flex items-center gap-3">
        <span className="text-xs font-semibold">Risk Filter:</span>
        {["", "Low", "Medium", "High", "Critical"].map((r) => (
          <button
            key={r || "all"}
            onClick={() => setRiskFilter(r)}
            className={`px-3 py-1 rounded-lg text-xs font-medium ${
              riskFilter === r ? "bg-sky-500 text-white" : "bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700"
            }`}
          >
            {r || "All"}
          </button>
        ))}
      </div>

      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 dark:bg-navy-800 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Consumer</th>
                <th className="px-4 py-3">Prediction</th>
                <th className="px-4 py-3">Risk</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Contributing Indicators</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {results.map((r) => {
                let indicators = [];
                try {
                  indicators = JSON.parse(r.contributing_indicators || "[]");
                } catch {
                  indicators = [r.contributing_indicators];
                }
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.consumer_id}</div>
                      <div className="text-slate-500">{r.consumer_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-md font-semibold ${r.prediction === "Suspicious" ? "bg-rose-500/15 text-rose-500" : "bg-emerald-500/15 text-emerald-500"}`}>
                        {r.prediction}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold">{r.risk_level}</td>
                    <td className="px-4 py-3 font-mono">{r.anomaly_score}</td>
                    <td className="px-4 py-3 max-w-xs">{indicators.join("; ")}</td>
                    <td className="px-4 py-3">{r.investigation_status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
