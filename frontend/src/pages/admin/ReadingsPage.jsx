import React, { useEffect, useState } from "react";
import { Eye, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import PageHeader from "../../components/ui/PageHeader";
import Pagination from "../../components/ui/Pagination";
import EmptyState from "../../components/ui/EmptyState";
import ConfirmModal from "../../components/ui/ConfirmModal";
import api from "../../services/api";

const PAGE_SIZE = 12;

export default function ReadingsPage() {
  const [readings, setReadings] = useState([]);
  const [consumers, setConsumers] = useState([]);
  const [monthFilter, setMonthFilter] = useState("");
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [form, setForm] = useState({
    consumer_db_id: "",
    previous_reading: "",
    current_reading: "",
    reading_date: new Date().toISOString().slice(0, 10),
    meter_event_flag: "0",
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [rRes, cRes] = await Promise.all([
        api.get("/readings", { params: { month: monthFilter } }),
        api.get("/consumers"),
      ]);
      const consumerList = cRes.data.consumers || [];
      setReadings(rRes.data.readings || []);
      setConsumers(consumerList);
      setPage(1);
      setForm((current) => (
        current.consumer_db_id || !consumerList.length
          ? current
          : { ...current, consumer_db_id: String(consumerList[0].id) }
      ));
      setErr("");
    } catch (error) {
      setErr(error.response?.data?.error || "Could not load meter readings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [monthFilter]);

  const totalPages = Math.max(1, Math.ceil(readings.length / PAGE_SIZE));
  const pagedReadings = readings.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const computedUnits =
    form.current_reading !== "" && form.previous_reading !== ""
      ? (parseFloat(form.current_reading) - parseFloat(form.previous_reading)).toFixed(2)
      : "";
  const selectedConsumer = consumers.find(
    (consumer) => String(consumer.id) === String(form.consumer_db_id)
  );
  const validReadingValues = (
    form.previous_reading !== ""
    && form.current_reading !== ""
    && Number.isFinite(Number(form.previous_reading))
    && Number.isFinite(Number(form.current_reading))
    && Number(form.previous_reading) >= 0
    && Number(form.current_reading) >= Number(form.previous_reading)
  );

  const resetForm = () => {
    setEditing(null);
    setForm((current) => ({
      consumer_db_id: current.consumer_db_id,
      previous_reading: "",
      current_reading: "",
      reading_date: new Date().toISOString().slice(0, 10),
      meter_event_flag: "0",
    }));
  };

  const openEdit = (reading) => {
    setErr("");
    setMsg("");
    setEditing(reading);
    setForm({
      consumer_db_id: String(reading.consumer_db_id),
      previous_reading: String(reading.previous_reading),
      current_reading: String(reading.current_reading),
      reading_date: reading.reading_date,
      meter_event_flag: String(reading.meter_event_flag),
    });
  };

  const handleView = async (reading) => {
    setViewLoading(true);
    setViewing(reading);
    setErr("");
    try {
      const response = await api.get(`/readings/${reading.id}`);
      setViewing(response.data.reading);
    } catch (error) {
      setViewing(null);
      setErr(error.response?.data?.error || "Could not load meter reading details.");
    } finally {
      setViewLoading(false);
    }
  };

  const handleSaveReading = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    setSaving(true);
    if (!selectedConsumer || !validReadingValues) {
      setErr("Select a consumer and enter valid non-negative readings.");
      setSaving(false);
      return;
    }
    const payload = {
      consumer_db_id: selectedConsumer.id,
      consumer_id: selectedConsumer.consumer_id,
      meter_number: selectedConsumer.meter_number,
      previous_reading: Number(form.previous_reading),
      current_reading: Number(form.current_reading),
      units_consumed: Number(computedUnits),
      reading_date: form.reading_date,
      meter_event_flag: Number(form.meter_event_flag),
    };
    try {
      if (editing) {
        await api.put(`/readings/${editing.id}`, payload);
        setMsg("Meter reading updated successfully.");
      } else {
        await api.post("/readings", payload);
        setMsg("Meter reading recorded successfully.");
      }
      resetForm();
      await loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to save meter reading.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setMsg("");
    setErr("");
    setDeleting(true);
    try {
      await api.delete(`/readings/${deleteTarget.id}`);
      setMsg("Meter reading deleted. Related billing and detection history was retained.");
      if (editing?.id === deleteTarget.id) resetForm();
      setDeleteTarget(null);
      await loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to delete meter reading.");
    } finally {
      setDeleting(false);
    }
  };

  const handleCsvImport = async (e) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    setMsg("");
    setErr("");
    setImporting(true);
    try {
      const res = await api.post("/readings/import-csv", fd);
      setMsg(`Imported ${res.data.inserted} readings (${res.data.duplicates_skipped} duplicates skipped).`);
      await loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "CSV import failed.");
    } finally {
      setImporting(false);
      input.value = "";
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meter Reading Management"
        description="Create, inspect, edit, and remove readings with validated meter totals."
        breadcrumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Meter Readings" }]}
        actions={
          <label className={`px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium flex items-center gap-2 ${importing ? "opacity-60" : "cursor-pointer"}`}>
            <Upload className="w-4 h-4" /> {importing ? "Importing..." : "Import Readings CSV"}
            <input type="file" accept=".csv" aria-label="Import readings CSV" onChange={handleCsvImport} disabled={importing} className="hidden" />
          </label>
        }
      />

      {msg && <div role="status" className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs">{msg}</div>}
      {err && <div role="alert" className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">{err}</div>}

      <form onSubmit={handleSaveReading} className="surface-card rounded-xl p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end text-sm">
        <h3 className="sm:col-span-2 lg:col-span-4 font-semibold text-sm">
          {editing ? `Edit Reading #${editing.id}` : "Add Meter Reading"}
        </h3>
        <div>
          <label htmlFor="reading-consumer" className="block text-xs font-medium mb-1">Consumer ID</label>
          <select
            id="reading-consumer"
            required
            value={form.consumer_db_id}
            onChange={(e) => setForm((current) => ({ ...current, consumer_db_id: e.target.value }))}
            disabled={Boolean(editing) || loading}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs disabled:opacity-70"
          >
            <option value="">Select a consumer</option>
            {consumers.map((consumer) => (
              <option key={consumer.id} value={consumer.id}>{consumer.consumer_id} — {consumer.full_name}</option>
            ))}
          </select>
        </div>
        <div>
          <span className="block text-xs font-medium mb-1">Meter ID</span>
          <p aria-label="Meter ID" className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-navy-800 text-xs font-mono">
            {selectedConsumer?.meter_number || "Select a consumer"}
          </p>
        </div>
        <div>
          <label htmlFor="reading-previous" className="block text-xs font-medium mb-1">Previous Meter Reading</label>
          <input
            id="reading-previous"
            type="number"
            min="0"
            step="0.01"
            required
            value={form.previous_reading}
            onChange={(e) => setForm((current) => ({ ...current, previous_reading: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs"
          />
        </div>
        <div>
          <label htmlFor="reading-current" className="block text-xs font-medium mb-1">Current Meter Reading</label>
          <input
            id="reading-current"
            type="number"
            min="0"
            step="0.01"
            required
            value={form.current_reading}
            onChange={(e) => setForm((current) => ({ ...current, current_reading: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs"
          />
        </div>
        <div>
          <label htmlFor="reading-units" className="block text-xs font-medium mb-1">Calculated Units (kWh)</label>
          <input
            id="reading-units"
            type="text"
            readOnly
            value={computedUnits ? `${computedUnits} kWh` : "—"}
            className={`w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-navy-800 text-xs font-semibold ${validReadingValues ? "text-sky-600" : "text-rose-600"}`}
          />
        </div>
        <div>
          <label htmlFor="reading-date" className="block text-xs font-medium mb-1">Reading Date</label>
          <input
            id="reading-date"
            type="date"
            max={new Date().toISOString().slice(0, 10)}
            required
            value={form.reading_date}
            onChange={(e) => setForm((current) => ({ ...current, reading_date: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs"
          />
        </div>
        <div>
          <label htmlFor="reading-event-flag" className="block text-xs font-medium mb-1">Meter Event Flag</label>
          <select
            id="reading-event-flag"
            value={form.meter_event_flag}
            onChange={(e) => setForm((current) => ({ ...current, meter_event_flag: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-xs"
          >
            <option value="0">Normal</option>
            <option value="1">Tamper / outage event</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button type="submit" disabled={saving || loading || !consumers.length || !validReadingValues} className="py-2 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-60">
            <Plus className="w-4 h-4" /> {saving ? "Saving..." : editing ? "Save Changes" : "Add Reading"}
          </button>
          {editing && (
            <button type="button" onClick={resetForm} disabled={saving} className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="flex items-center gap-3">
        <label htmlFor="reading-month-filter" className="text-xs font-medium">Filter by Month:</label>
        <input id="reading-month-filter" type="month" value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs" />
        {monthFilter && <button type="button" onClick={() => setMonthFilter("")} className="text-xs text-sky-600 hover:underline">Clear</button>}
      </div>

      <div className="surface-card rounded-xl overflow-hidden">
        {loading ? (
          <p role="status" className="p-6 text-center text-xs text-slate-500">Loading meter readings...</p>
        ) : pagedReadings.length === 0 ? (
          <EmptyState title="No meter readings found" description="Add a reading manually or import a CSV batch." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-navy-800 uppercase text-slate-500 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Consumer</th>
                    <th className="px-4 py-3">Meter</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Prev → Curr</th>
                    <th className="px-4 py-3">Units (kWh)</th>
                    <th className="px-4 py-3">Demo Bill</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {pagedReadings.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium">{r.consumer_id} ({r.consumer_name})</td>
                      <td className="px-4 py-3 font-mono">{r.meter_number}</td>
                      <td className="px-4 py-3">{r.reading_date}</td>
                      <td className="px-4 py-3">{r.previous_reading} → {r.current_reading}</td>
                      <td className="px-4 py-3 font-semibold text-sky-600">{r.units_consumed} kWh</td>
                      <td className="px-4 py-3">₹{r.billing_amount}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => handleView(r)} title="View reading" aria-label={`View reading ${r.id}`} disabled={viewLoading} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800 disabled:opacity-60">
                            <Eye className="w-4 h-4 text-slate-500" />
                          </button>
                          <button type="button" onClick={() => openEdit(r)} title="Edit reading" aria-label={`Edit reading ${r.id}`} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800">
                            <Pencil className="w-4 h-4 text-sky-600" />
                          </button>
                          <button type="button" onClick={() => setDeleteTarget(r)} title="Delete reading" aria-label={`Delete reading ${r.id}`} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800">
                            <Trash2 className="w-4 h-4 text-rose-600" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalPages={totalPages} totalItems={readings.length} onPageChange={setPage} />
          </>
        )}
      </div>
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Meter Reading"
        message={deleteTarget ? `Delete reading #${deleteTarget.id} for ${deleteTarget.consumer_id}? Linked bills and detection results will be preserved without the reading link.` : ""}
        confirmLabel={deleting ? "Deleting..." : "Delete Reading"}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="reading-details-title">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-lg dark:border-slate-700 dark:bg-navy-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 id="reading-details-title" className="font-semibold">Meter Reading #{viewing.id}</h3>
              <button type="button" onClick={() => setViewing(null)} aria-label="Close reading details" className="text-slate-500 hover:text-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            {viewLoading ? (
              <p role="status">Loading reading details...</p>
            ) : (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <dt>Consumer ID</dt><dd>{viewing.consumer_id}</dd>
                <dt>Consumer</dt><dd>{viewing.consumer_name}</dd>
                <dt>Meter ID</dt><dd>{viewing.meter_number}</dd>
                <dt>Reading Date</dt><dd>{viewing.reading_date}</dd>
                <dt>Previous Reading</dt><dd>{viewing.previous_reading}</dd>
                <dt>Current Reading</dt><dd>{viewing.current_reading}</dd>
                <dt>Units Consumed</dt><dd>{viewing.units_consumed} kWh</dd>
                <dt>Previous Month Units</dt><dd>{viewing.previous_month_units} kWh</dd>
                <dt>Source</dt><dd>{viewing.source}</dd>
              </dl>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
