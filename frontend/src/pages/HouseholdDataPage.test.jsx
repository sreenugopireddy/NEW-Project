import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import api from "../services/api";
import HouseholdDataPage from "./HouseholdDataPage";

vi.mock("../services/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { role: "consumer" } }),
}));

describe("HouseholdDataPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("displays honest REAL DATA NOT CONNECTED status, genuine records, and unsupervised ML notice", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/apspdcl/status") {
        return Promise.resolve({
          data: {
            apspdcl: {
              connected: false,
              status_label: "REAL DATA NOT CONNECTED",
              message: "APSPDCL LIVE DATA NOT CONNECTED — AUTHORIZED DATA ACCESS REQUIRED.",
            },
          },
        });
      }
      return Promise.resolve({
        data: {
          records: [
            {
              id: 1,
              meter_id: "HH-001",
              recorded_at: "2026-12-01T08:00:00Z",
              units_kwh: 12.5,
              data_source: "REAL_AUTHORIZED_IMPORT",
              is_abnormal_flag: false,
            },
          ],
          meters: ["HH-001"],
          daily_summary: [{ date: "2026-12-01", units_kwh: 12.5 }],
          monthly_summary: [{ month: "2026-12", units_kwh: 12.5 }],
          total_records: 3,
        },
      });
    });

    api.post.mockResolvedValue({
      data: {
        evaluation: {
          sample_count: 3,
          anomaly_count: 0,
          data_source: ["REAL_AUTHORIZED_IMPORT"],
          missing_records_in_imports: 0,
          verified_theft_labels_available: false,
          supervised_validation_status: "Supervised theft classification cannot be validated without verified APSPDCL theft labels.",
          advisory_note: "An unusual consumption pattern is an anomaly, not proof of electricity theft.",
        },
      },
    });

    render(
      <MemoryRouter>
        <HouseholdDataPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("REAL DATA NOT CONNECTED")).toBeInTheDocument();
    expect(screen.getByText("APSPDCL LIVE DATA NOT CONNECTED — AUTHORIZED DATA ACCESS REQUIRED.")).toBeInTheDocument();
    expect(screen.getAllByText("REAL_AUTHORIZED_IMPORT").length).toBeGreaterThan(1);

    fireEvent.click(screen.getByRole("button", { name: /Run Unsupervised ML Anomaly Check/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/apspdcl/evaluate", { meter_id: undefined }));
    expect(await screen.findByText(/Supervised theft classification cannot be validated/i)).toBeInTheDocument();
  });
});
