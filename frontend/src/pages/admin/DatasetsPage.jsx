import React, { useEffect, useState } from "react";
import { Upload, Download, Database, CheckCircle2 } from "lucide-react";
import api from "../../services/api";

export default function DatasetsPage() {
  const [imports, setImports] = useState([]);
  const [sources, setSources] = useState([]);
  const [preview, setPreview] = useState([]);
  const [datasetType, setDatasetType] = useState("custom");
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadData = async () => {
    const res = await api.get("/datasets");
    setImports(res.data.imports || []);
    setSources(res.data.reference_sources || []);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("dataset_type", datasetType);
    fd.append("source_notes", notes);
    setMsg("");
    setErr("");
    try {
      const res = await api.post("/datasets/upload", fd);
      setMsg(res.data.message);
      setPreview(res.data.preview || []);
      loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "Upload failed.");
    }
  };

  const downloadSample = async () => {
    const res = await api.get("/datasets/sample-csv", { responseType: "blob" });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample_electricity_dataset.csv";
    a.click();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Dataset Collection &amp; CSV Upload</h2>
          <p className="text-xs text-slate-500">Upload, validate, clean, and inspect electricity consumption datasets.</p>
        </div>
        <button onClick={downloadSample} className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-2">
          <Download className="w-4 h-4" /> Download 1,200-Row Sample CSV
        </button>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs">{err}</div>}

      {/* Upload Box */}
      <div className="glass-card rounded-2xl p-6 grid md:grid-cols-3 gap-4 items-end">
        <div>
          <label className="block text-xs font-semibold mb-1">Dataset Category</label>
          <select value={datasetType} onChange={(e) => setDatasetType(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs">
            <option value="synthetic">Synthetic Demonstration Data</option>
            <option value="sgcc">SGCC Research Dataset (Supervised)</option>
            <option value="london">London Smart Meter (Unsupervised Only)</option>
            <option value="custom">Custom Utility CSV</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Source Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Describe dataset origin & limitations" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs" />
        </div>
        <label className="py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer">
          <Upload className="w-4 h-4" /> Upload &amp; Clean CSV
          <input type="file" accept=".csv" onChange={handleUpload} className="hidden" />
        </label>
      </div>

      {/* Reference Dataset Sources */}
      <div className="grid md:grid-cols-3 gap-4">
        {sources.map((s) => (
          <div key={s.id} className="glass-card rounded-2xl p-4 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Database className="w-4 h-4 text-sky-500" />
              <span>{s.name}</span>
            </div>
            <p className="text-sky-600 dark:text-sky-400 font-semibold">{s.type}</p>
            <p className="text-slate-500 dark:text-slate-400">{s.notes}</p>
          </div>
        ))}
      </div>

      {/* Import History */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">Import History</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 dark:bg-navy-800 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Filename</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Total Rows</th>
                <th className="px-4 py-2.5">Valid Rows</th>
                <th className="px-4 py-2.5">Duplicates Removed</th>
                <th className="px-4 py-2.5">Missing Handled</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {imports.map((imp) => (
                <tr key={imp.id}>
                  <td className="px-4 py-2.5 font-semibold">{imp.filename}</td>
                  <td className="px-4 py-2.5">{imp.dataset_type}</td>
                  <td className="px-4 py-2.5">{imp.total_rows}</td>
                  <td className="px-4 py-2.5 text-emerald-500 font-semibold">{imp.valid_rows}</td>
                  <td className="px-4 py-2.5">{imp.duplicates_removed}</td>
                  <td className="px-4 py-2.5">{imp.missing_values_handled}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {preview.length > 0 && (
        <div className="glass-card rounded-2xl p-4 overflow-x-auto">
          <h4 className="font-semibold text-sm mb-2">Cleaned Dataset Preview (First 10 Rows)</h4>
          <pre className="text-[11px] text-slate-600 dark:text-slate-300">{JSON.stringify(preview, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}
