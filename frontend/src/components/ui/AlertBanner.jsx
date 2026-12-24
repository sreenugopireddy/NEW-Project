import React from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";

const STYLES = {
  success: "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300",
  error: "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300",
  info: "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300",
};

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

export default function AlertBanner({ type = "info", message }) {
  if (!message) return null;
  const Icon = ICONS[type] || Info;
  return (
    <div
      role={type === "error" ? "alert" : "status"}
      className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${STYLES[type] || STYLES.info}`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}
