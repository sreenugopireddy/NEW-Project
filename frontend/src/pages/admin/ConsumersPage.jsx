import React, { useEffect, useState } from "react";
import { Plus, Search, Pencil, Trash2, Eye, UserPlus, X, Users, UserCheck } from "lucide-react";
import PageHeader from "../../components/ui/PageHeader";
import ConfirmModal from "../../components/ui/ConfirmModal";
import Pagination from "../../components/ui/Pagination";
import EmptyState from "../../components/ui/EmptyState";
import api from "../../services/api";

const PAGE_SIZE = 10;

export default function ConsumersPage() {
  const [tab, setTab] = useState("consumers"); // consumers | officers
  const [consumers, setConsumers] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [search, setSearch] = useState("");
  const [connFilter, setConnFilter] = useState("");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [officerModal, setOfficerModal] = useState(false);
  const [viewConsumer, setViewConsumer] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [modalErr, setModalErr] = useState("");

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    address: "",
    meter_number: "",
    connection_type: "Residential",
    sanctioned_load: "5",
  });

  const [offForm, setOffForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    zone: "North Grid Zone",
    designation: "Field Inspection Officer",
    password: "",
  });

  const loadData = async () => {
    setErr("");
    try {
      const [cRes, oRes] = await Promise.all([
        api.get("/consumers", { params: { search, connection_type: connFilter } }),
        api.get("/consumers/officers"),
      ]);
      setConsumers(cRes.data.consumers || []);
      setOfficers(oRes.data.officers || []);
      setPage(1);
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to load consumer and officer records.");
    }
  };

  useEffect(() => {
    loadData();
  }, [search, connFilter]);

  const totalPages = Math.max(1, Math.ceil(consumers.length / PAGE_SIZE));
  const pagedConsumers = consumers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openAdd = () => {
    setEditing(null);
    setForm({
      full_name: "",
      email: "",
      phone: "",
      address: "",
      meter_number: "",
      connection_type: "Residential",
      sanctioned_load: "5",
    });
    setModalErr("");
    setModalOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm({
      full_name: c.full_name,
      email: c.email,
      phone: c.phone,
      address: c.address,
      meter_number: c.meter_number,
      connection_type: c.connection_type,
      sanctioned_load: String(c.sanctioned_load),
    });
    setModalErr("");
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setModalErr("");
    const loadVal = parseFloat(form.sanctioned_load);
    if (Number.isNaN(loadVal) || loadVal <= 0) {
      setModalErr("Sanctioned load must be greater than 0 kW.");
      return;
    }
    try {
      if (editing) {
        await api.put(`/consumers/${editing.id}`, { ...form, sanctioned_load: loadVal });
        setMsg("Consumer updated successfully.");
      } else {
        await api.post("/consumers", { ...form, sanctioned_load: loadVal });
        setMsg("Consumer added successfully.");
      }
      setModalOpen(false);
      await loadData();
    } catch (error) {
      setModalErr(error.response?.data?.error || "Operation failed.");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setErr("");
    try {
      await api.delete(`/consumers/${deleteTarget.id}`);
      setMsg(`Consumer ${deleteTarget.consumer_id} deleted.`);
      setDeleteTarget(null);
      await loadData();
    } catch (error) {
      setErr(error.response?.data?.error || "Failed to delete consumer.");
      setDeleteTarget(null);
    }
  };

  const handleCreateOfficer = async (e) => {
    e.preventDefault();
    setModalErr("");
    if (offForm.password && offForm.password.length < 6) {
      setModalErr("Officer password must be at least 6 characters.");
      return;
    }
    try {
      await api.post("/consumers/officers", offForm);
      setMsg("Electricity Officer provisioned successfully.");
      setOfficerModal(false);
      setOffForm({ full_name: "", email: "", phone: "", zone: "North Grid Zone", designation: "Field Inspection Officer", password: "" });
      setTab("officers");
      await loadData();
    } catch (error) {
      setModalErr(error.response?.data?.error || "Failed to create officer.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Consumer & Officer Management"
        description="Manage registered electricity consumers and provision vigilance officers."
        breadcrumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Consumers & Officers" }]}
        actions={
          <>
            <button
              onClick={() => {
                setModalErr("");
                setOfficerModal(true);
              }}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" /> Add Officer ({officers.length})
            </button>
            <button onClick={openAdd} className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Add Consumer
            </button>
          </>
        }
      />

      {msg && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">{err}</div>}

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab("consumers")}
            className={`px-3.5 py-1.5 rounded-md font-medium flex items-center gap-1.5 ${tab === "consumers" ? "bg-sky-600 text-white" : "text-slate-600 dark:text-slate-300"}`}
          >
            <Users className="w-3.5 h-3.5" /> Consumers ({consumers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("officers")}
            className={`px-3.5 py-1.5 rounded-md font-medium flex items-center gap-1.5 ${tab === "officers" ? "bg-sky-600 text-white" : "text-slate-600 dark:text-slate-300"}`}
          >
            <UserCheck className="w-3.5 h-3.5" /> Electricity Officers ({officers.length})
          </button>
        </div>
      </div>

      {tab === "consumers" ? (
        <>
          <div className="surface-card rounded-xl p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search by ID, name, email, or meter number..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm"
              />
            </div>
            <select
              value={connFilter}
              onChange={(e) => setConnFilter(e.target.value)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm"
            >
              <option value="">All Connection Types</option>
              <option value="Residential">Residential</option>
              <option value="Commercial">Commercial</option>
              <option value="Industrial">Industrial</option>
            </select>
          </div>

          <div className="surface-card rounded-xl overflow-hidden">
            {pagedConsumers.length === 0 ? (
              <EmptyState title="No consumers found" description="Try clearing your search filters or add a new consumer." />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 dark:bg-navy-800 text-xs uppercase text-slate-500 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-3">Consumer ID</th>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Meter No</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Load (kW)</th>
                        <th className="px-4 py-3">Phone</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {pagedConsumers.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-navy-800/40">
                          <td className="px-4 py-3 font-semibold text-sky-600 dark:text-sky-400">{c.consumer_id}</td>
                          <td className="px-4 py-3">
                            <div className="font-medium">{c.full_name}</div>
                            <div className="text-xs text-slate-500">{c.email}</div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">{c.meter_number}</td>
                          <td className="px-4 py-3 text-xs">{c.connection_type}</td>
                          <td className="px-4 py-3 text-xs">{c.sanctioned_load} kW</td>
                          <td className="px-4 py-3 text-xs">{c.phone}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              <button onClick={() => setViewConsumer(c)} title="View Details" className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-navy-700">
                                <Eye className="w-4 h-4 text-slate-500" />
                              </button>
                              <button onClick={() => openEdit(c)} title="Edit" className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-navy-700">
                                <Pencil className="w-4 h-4 text-sky-600" />
                              </button>
                              <button onClick={() => setDeleteTarget(c)} title="Delete" className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-navy-700">
                                <Trash2 className="w-4 h-4 text-rose-600" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} totalPages={totalPages} totalItems={consumers.length} onPageChange={setPage} />
              </>
            )}
          </div>
        </>
      ) : (
        <div className="surface-card rounded-xl overflow-hidden">
          {officers.length === 0 ? (
            <EmptyState icon={UserCheck} title="No officers provisioned" description="Click Add Officer to create an electricity vigilance officer account." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-navy-800 text-xs uppercase text-slate-500 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Officer ID</th>
                    <th className="px-4 py-3">Name &amp; Email</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Zone</th>
                    <th className="px-4 py-3">Designation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                  {officers.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-navy-800/40">
                      <td className="px-4 py-3 font-semibold text-sky-600 dark:text-sky-400">{o.officer_id}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-sm">{o.full_name}</div>
                        <div className="text-slate-500">{o.email}</div>
                      </td>
                      <td className="px-4 py-3">{o.phone}</td>
                      <td className="px-4 py-3">{o.zone}</td>
                      <td className="px-4 py-3">{o.designation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Consumer Account"
        message={deleteTarget ? `Are you sure you want to delete ${deleteTarget.consumer_id} (${deleteTarget.full_name})? This removes their readings, bills, and login.` : ""}
        confirmLabel="Delete Consumer"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Add/Edit Consumer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-navy-900 rounded-xl max-w-lg w-full p-6 border border-slate-200 dark:border-slate-700 shadow-lg">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-base">{editing ? "Edit Consumer" : "Add Consumer"}</h3>
              <button onClick={() => setModalOpen(false)}><X className="w-5 h-5" /></button>
            </div>
            {modalErr && <p className="text-xs text-rose-600 mb-3">{modalErr}</p>}
            <form onSubmit={handleSave} className="grid sm:grid-cols-2 gap-3 text-sm">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Full Name</label>
                <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Email</label>
                <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Phone</label>
                <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Address</label>
                <input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Meter Number</label>
                <input required value={form.meter_number} onChange={(e) => setForm({ ...form, meter_number: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Connection Type</label>
                <select value={form.connection_type} onChange={(e) => setForm({ ...form, connection_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950">
                  <option value="Residential">Residential</option>
                  <option value="Commercial">Commercial</option>
                  <option value="Industrial">Industrial</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Sanctioned Load (kW)</label>
                <input type="number" step="0.5" min="0.5" required value={form.sanctioned_load} onChange={(e) => setForm({ ...form, sanctioned_load: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 mt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-medium">Save Consumer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Consumer Modal */}
      {viewConsumer && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-navy-900 rounded-xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-700 text-sm space-y-2 shadow-lg">
            <div className="flex justify-between items-center mb-2">
              <h3 className="font-semibold text-base">{viewConsumer.consumer_id}</h3>
              <button onClick={() => setViewConsumer(null)}><X className="w-5 h-5" /></button>
            </div>
            <p><strong>Name:</strong> {viewConsumer.full_name}</p>
            <p><strong>Email:</strong> {viewConsumer.email}</p>
            <p><strong>Phone:</strong> {viewConsumer.phone}</p>
            <p><strong>Address:</strong> {viewConsumer.address}</p>
            <p><strong>Meter Number:</strong> {viewConsumer.meter_number}</p>
            <p><strong>Connection Type:</strong> {viewConsumer.connection_type}</p>
            <p><strong>Sanctioned Load:</strong> {viewConsumer.sanctioned_load} kW</p>
            <p><strong>Registered:</strong> {viewConsumer.registration_date}</p>
          </div>
        </div>
      )}

      {/* Create Officer Modal */}
      {officerModal && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-navy-900 rounded-xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-700 shadow-lg">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-base">Provision Electricity Officer</h3>
              <button onClick={() => setOfficerModal(false)}><X className="w-5 h-5" /></button>
            </div>
            {modalErr && <p className="text-xs text-rose-600 mb-3">{modalErr}</p>}
            <form onSubmit={handleCreateOfficer} className="space-y-3 text-sm">
              <input required placeholder="Full Name" value={offForm.full_name} onChange={(e) => setOffForm({ ...offForm, full_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              <input required type="email" placeholder="Officer Email" value={offForm.email} onChange={(e) => setOffForm({ ...offForm, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              <input required placeholder="Phone" value={offForm.phone} onChange={(e) => setOffForm({ ...offForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              <input placeholder="Zone" value={offForm.zone} onChange={(e) => setOffForm({ ...offForm, zone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              <input placeholder="Designation" value={offForm.designation} onChange={(e) => setOffForm({ ...offForm, designation: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              <input type="password" placeholder="Initial Password (default: Officer@123)" value={offForm.password} onChange={(e) => setOffForm({ ...offForm, password: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setOfficerModal(false)} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-medium">Create Officer</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
