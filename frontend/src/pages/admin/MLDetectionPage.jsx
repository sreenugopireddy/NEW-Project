import React, { useEffect, useState } from "react";
import { Play, Cpu, RefreshCw, CheckCircle2, Info } from "lucide-react";
import PageHeader from "../../components/ui/PageHeader";
import StatusBadge from "../../components/ui/StatusBadge";
import Pagination from "../../components/ui/Pagination";
import EmptyState from "../../components/ui/EmptyState";
import api from "../../services/api";

const PAGE_SIZE = 10;

export default function MLDetectionPage() {
  const [results, setResults] = useState([]);
  const [summary, setSummary] = useState({ total: 0, normal_count: 0, suspicious_count: 0 });
  const [metrics, setMetrics] = useState(null);
  const [algorithm, setAlgorithm] = useState("ensemble");
  const [riskFilter, setRiskFilter] = useState("");
  const [page, setPage] = useState(1);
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
    setPage(1);
  };

  useEffect(() => {
    loadAll();
  }, [riskFilter]);

  const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const pagedResults = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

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
      setStatusMsg(
        res.data.metrics?.random_forest
          ? "Random Forest and Isolation Forest models retrained and saved with Joblib."
          : "No usable binary labels were found; the Isolation Forest model was trained without supervised metrics."
      );
    } finally {
      setTraining(false);
    }
  };

  const rf = metrics?.random_forest;
  const isSynthetic = metrics?.is_synthetic_evaluation === true;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Detection Center"
        description="Run ML anomaly detection, inspect model evaluation metrics, and review risk indicators."
        breadcrumbs={[{ label: "Dashboard", to: "/admin" }, { label: "AI Detection Center" }]}
        actions={
          <>
            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs font-medium"
            >
              <option value="ensemble">Ensemble (RF + Isolation Forest)</option>
              <option value="random_forest">Random Forest Classifier</option>
              <option value="isolation_forest">Isolation Forest</option>
            </select>
            <button
              onClick={handleRetrain}
              disabled={training}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${training ? "animate-spin" : ""}`} /> Retrain Models
            </button>
            <button
              onClick={handleRunDetection}
              disabled={running}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" /> {running ? "Analyzing..." : "Run Detection"}
            </button>
          </>
        }
      />

      <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2.5">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>Experimental Anomaly Alerts:</strong> Suspicious predictions indicate statistical consumption anomalies and do NOT prove electricity theft. {metrics?.disclaimer || "Evaluation metrics describe the selected dataset only; they do not prove theft or guarantee utility detection accuracy."}{" "}
          <strong>Dataset provenance:</strong> {metrics ? (isSynthetic ? "Synthetic demonstration data." : "This dataset is not marked as synthetic.") : "Loading model metadata."}
        </span>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {statusMsg}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="surface-card rounded-xl p-5 space-y-3">
          <h3 className="font-semibold text-sm flex items-center gap-2"><Cpu className="w-4 h-4 text-sky-600" /> Detection Summary</h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
              <p className="text-xs text-slate-500">Normal</p>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-300">{summary.normal_count}</p>
            </div>
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800">
              <p className="text-xs text-slate-500">Suspicious</p>
              <p className="text-2xl font-bold text-rose-700 dark:text-rose-300">{summary.suspicious_count}</p>
            </div>
          </div>
          <div className="text-xs text-slate-500 space-y-1 pt-2">
            <p><strong>Dataset:</strong> {metrics?.dataset_name}</p>
            <p><strong>Total Records:</strong> {metrics?.dataset_rows}</p>
          </div>
        </div>

        <div className="lg:col-span-2 surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm mb-3">
            Random Forest Evaluation ({isSynthetic ? "Synthetic" : "Dataset"} Holdout Split)
          </h3>
          {rf ? (
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">Precision</p>
                  <p className="text-xl font-bold text-sky-600">{(rf.precision * 100).toFixed(1)}%</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">Recall</p>
                  <p className="text-xl font-bold text-sky-600">{(rf.recall * 100).toFixed(1)}%</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">F1-Score</p>
                  <p className="text-xl font-bold text-teal-600">{(rf.f1_score * 100).toFixed(1)}%</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">Accuracy</p>
                  <p className="text-xl font-bold">{(rf.accuracy * 100).toFixed(1)}%</p>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs">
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
              {rf.class_distribution && (
                <div className="sm:col-span-2 p-3 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs">
                  <p className="font-semibold mb-1">Training class distribution</p>
                  <p className="text-slate-500">
                    Label 0: {rf.class_distribution["0"] ?? rf.class_distribution[0] ?? 0}
                    {" · "}
                    Label 1: {rf.class_distribution["1"] ?? rf.class_distribution[1] ?? 0}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {metrics?.isolation_forest?.note || "No usable binary labels are available for supervised evaluation. Use Isolation Forest results as experimental anomaly alerts only."}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-medium">Risk Filter:</span>
        {["", "Low", "Medium", "High", "Critical"].map((r) => (
          <button
            key={r || "all"}
            onClick={() => setRiskFilter(r)}
            className={`px-3 py-1 rounded-lg text-xs font-medium ${
              riskFilter === r ? "bg-sky-600 text-white" : "bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700"
            }`}
          >
            {r || "All"}
          </button>
        ))}
      </div>

      <div className="surface-card rounded-xl overflow-hidden">
        {pagedResults.length === 0 ? (
          <EmptyState title="No detection results" description="Click 'Run Detection' above to analyze active meter readings." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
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
                  {pagedResults.map((r) => {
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
                        <td className="px-4 py-3"><StatusBadge status={r.prediction} /></td>
                        <td className="px-4 py-3 font-medium">{r.risk_level}</td>
                        <td className="px-4 py-3 font-mono">{r.anomaly_score}</td>
                        <td className="px-4 py-3 max-w-xs">{indicators.join("; ")}</td>
                        <td className="px-4 py-3"><StatusBadge status={r.investigation_status} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalPages={totalPages} totalItems={results.length} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
