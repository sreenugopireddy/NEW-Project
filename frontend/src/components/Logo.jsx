import React from "react";
import { Zap } from "lucide-react";

export default function Logo({ lightText = false }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center shadow-lg shadow-sky-500/30">
        <Zap className="w-5 h-5 text-white fill-white" />
      </div>
      <div className="leading-tight">
        <span className={`font-bold text-lg tracking-tight ${lightText ? "text-white" : "text-slate-900 dark:text-white"}`}>
          SmartGrid <span className="text-sky-500">AI</span>
        </span>
      </div>
    </div>
  );
}
