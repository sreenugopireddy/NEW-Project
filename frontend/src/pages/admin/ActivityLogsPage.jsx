import React, { useEffect, useState } from "react";
import { Search, History, Loader2 } from "lucide-react";
import PageHeader from "../../components/ui/PageHeader";
import Pagination from "../../components/ui/Pagination";
import EmptyState from "../../components/ui/EmptyState";
import api from "../../services/api";

export default function ActivityLogsPage() {
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const loadLogs = async (targetPage = page) => {
    setLoading(true);
    try {
      const res = await api.get("/reports/activity-logs", {
        params: { search, page: targetPage, per_page: 15 },
      });
      setLogs(res.data.logs || []);
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs(1);
    setPage(1);
  }, [search]);

  const handlePageChange = (newPage) => {
    setPage(newPage);
    loadLogs(newPage);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Activity Logs"
        description="Chronological audit trail of logins, dataset imports, ML runs, and case updates."
        breadcrumbs={[
          { label: "Dashboard", to: "/admin" },
          { label: "Activity Logs" },
        ]}
      />

      <div className="surface-card rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by actor, action, or details..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-navy-950 text-sm"
          />
        </div>
      </div>

      <div className="surface-card rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-sky-600" />
          </div>
        ) : logs.length === 0 ? (
          <EmptyState icon={History} title="No activity logs found" description="No audit entries match your search filter." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-navy-800 text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Timestamp (UTC)</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">
                        {l.created_at ? new Date(l.created_at).toLocaleString() : "-"}
                      </td>
                      <td className="px-4 py-3 font-medium">{l.actor_name}</td>
                      <td className="px-4 py-3 font-semibold text-sky-600 dark:text-sky-400">{l.action}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={pagination.page}
              totalPages={pagination.pages}
              totalItems={pagination.total}
              onPageChange={handlePageChange}
            />
          </>
        )}
      </div>
    </div>
  );
}
