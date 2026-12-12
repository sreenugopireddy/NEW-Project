import React, { useEffect, useState } from "react";
import { Plus, Upload } from "lucide-react";
import api from "../../services/api";

export default function ReadingsPage() {
  const [readings, setReadings] = useState([]);
  const [consumers, setConsumers] = useState([]);
  const [monthFilter, setMonthFilter] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const [form, setForm] = useState({
    consumer_db_id: "",
    previous_reading: "",
    current_reading: "",
    reading_date: new Date().toISOString().slice(0, 10),
    meter_event_flag: "0",
  });

  const loadData = async () => {
    const [rRes, cRes] = await Promise.all([
      api.get("/readings", { params: { month: monthFilter } }),
      api.get("/consumers"),
    ]);
    setReadings(rRes.data.readings || []);
    setConsumers(cRes.data.consumers || []);
    if (!form.consumer_db_id && cRes.data.consumers?.length) {
      setForm((f) => ({ ...f, consumer_db_id: String(cRes.data.consumers[0].id) }));
    }
  };

  useEffect(() => {
    loadData();
  }, [monthFilter]);

  const computedUnits =
    form.current_reading !== "" && form.previous_reading !== ""
      ? Math.max(0, parseFloat(form.current_reading) - parseFloat(form.previous_reading)).toFixed(2)
      : "0.00";

  const handleAddReading = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await api.post("/readings", {
        ...form,
        consumer_db_id: parseInt(form.consumer_db_id, 10),
        previous_reading: parseFloat(form.previous_reading),
        current_reading: parseFloat(form.current_reading),
        meter_event_flag: parseInt(form.meter_event_flag, 10),
      });
      setMsg("Meter reading recorded and demonstration bill generated.");
      setForm((f) => ({ ...f, previous_reading: "", current_reading: "" }));
      loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to add reading.");
    }
  };

  const handleCsvImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    setMsg("");
    setErr("");
    try {
      const res = await api.post("/readings/import-csv", fd);
      setMsg(`Imported ${res.data.inserted} readings (${res.data.duplicates_skipped} duplicates skipped).`);
      loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "CSV import failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Meter Reading Management</h2>
          <p className="text-xs text-slate-500">Record monthly readings, auto-compute units consumed, and import CSV batches.</p>
        </div>
        <label className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer">
          <Upload className="w-4 h-4" /> Import Readings CSV
          <input type="file" accept=".csv" onChange={handleCsvImport} className="hidden" />
        </label>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs">{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs">{err}</div>}

      {/* Manual Entry Form */}
      <form onSubmit={handleAddReading} className="glass-card rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end text-sm">
        <div>
          <label className="block text-xs font-semibold mb-1">Consumer</label>
          <select value={form.consumer_db_id} onChange={(e) => setForm({ ...form, consumer_db_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs">
            {consumers.map((c) => (
              <option key={c.id} value={c.id}>{c.consumer_id} — {c.full_name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Previous Reading</label>
          <input type="number" step="0.1" required value={form.previous_reading} onChange={(e) => setForm({ ...form, previous_reading: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs" />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Current Reading</label>
          <input type="number" step="0.1" required value={form.current_reading} onChange={(e) => setForm({ ...form, current_reading: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs" />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Units (Auto)</label>
          <input type="text" readOnly value={`${computedUnits} kWh`} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-navy-800 text-xs font-bold text-sky-500" />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Reading Date</label>
          <input type="date" required value={form.reading_date} onChange={(e) => setForm({ ...form, reading_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs" />
        </div>
        <button type="submit" className="py-2 px-4 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5">
          <Plus className="w-4 h-4" /> Add Reading
        </button>
      </form>

      {/* Filter */}
      <div className="flex items-center gap-3">
        <label className="text-xs font-semibold">Filter by Month:</label>
        <input type="month" value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs" />
        {monthFilter && <button onClick={() => setMonthFilter("")} className="text-xs text-sky-500 hover:underline">Clear</button>}
      </div>

      {/* History Table */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-100 dark:bg-navy-800 text-xs uppercase text-slate-500 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Consumer</th>
                <th className="px-4 py-3">Meter</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Prev → Curr</th>
                <th className="px-4 py-3">Units (kWh)</th>
                <th className="px-4 py-3">Demo Bill</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
              {readings.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-semibold">{r.consumer_id} ({r.consumer_name})</td>
                  <td className="px-4 py-3 font-mono">{r.meter_number}</td>
                  <td className="px-4 py-3">{r.reading_date}</td>
                  <td className="px-4 py-3">{r.previous_reading} → {r.current_reading}</td>
                  <td className="px-4 py-3 font-bold text-sky-500">{r.units_consumed} kWh</td>
                  <td className="px-4 py-3">₹{r.billing_amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
