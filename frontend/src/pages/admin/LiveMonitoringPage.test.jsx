import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import api from "../../services/api";
import LiveMonitoringPage from "./LiveMonitoringPage";

vi.mock("../../services/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  LineChart: ({ children }) => <div>{children}</div>,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  CartesianGrid: () => null,
}));

describe("LiveMonitoringPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders simulator status, readings, alerts, and triggers Start/Stop controls", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/admin/simulator/status") {
        return Promise.resolve({
          data: {
            simulator: {
              state: "stopped",
              active_virtual_meters: 5,
              total_persisted_readings: 12,
              interval_seconds: 4,
            },
          },
        });
      }
      if (url === "/admin/simulator/readings") {
        return Promise.resolve({
          data: {
            readings: [
              {
                id: 1,
                meter_id: "VMTR-1001",
                power_kw: 1.45,
                scenario: "normal",
                recorded_at: "2026-12-12T10:00:00Z",
              },
            ],
          },
        });
      }
      return Promise.resolve({
        data: {
          alerts: [
            {
              id: 1,
              meter_id: "VMTR-1002",
              consumer_id: "CON-1002",
              risk_level: "High",
              anomaly_score: 0.81,
              model_used: "Isolation Forest",
              provenance: "SIMULATED",
              advisory_note: "Experimental simulated anomaly pattern — requires inspection, not confirmed electricity theft.",
              detected_at: "2026-12-12T10:00:05Z",
            },
          ],
          summary: { total_alerts: 1, high_critical_count: 1 },
        },
      });
    });
    api.post.mockResolvedValue({ data: { message: "Software meter simulator started." } });

    render(
      <MemoryRouter>
        <LiveMonitoringPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("SIMULATED DATA")).toBeInTheDocument();
    expect(screen.getByText("REAL DATA NOT CONNECTED")).toBeInTheDocument();
    expect(screen.getByText("VMTR-1001")).toBeInTheDocument();
    expect(screen.getByText(/VMTR-1002 \(CON-1002\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Start/i }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/admin/simulator/start", {
        num_meters: 5,
        interval_seconds: 4,
        scenario: "normal",
      })
    );
  });

  it("shows error state when simulator API fails", async () => {
    api.get.mockRejectedValue({ response: { data: { error: "Forbidden: insufficient permissions" } } });
    render(
      <MemoryRouter>
        <LiveMonitoringPage />
      </MemoryRouter>
    );
    expect(await screen.findByText("Forbidden: insufficient permissions")).toBeInTheDocument();
  });
});
