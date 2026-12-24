import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import api from "../../services/api";
import OfficerDashboard from "./OfficerDashboard";

vi.mock("../../services/api", () => ({
  default: {
    get: vi.fn(),
    put: vi.fn(),
    post: vi.fn(),
  },
}));

const activeCase = {
  id: 21,
  case_number: "CASE-00021",
  consumer_db_id: 7,
  consumer_id: "CON-1007",
  consumer_name: "Priya Example",
  consumer_phone: "555-0101",
  consumer_address: "7 Grid Lane",
  meter_number: "MTR-01007",
  officer_db_id: 3,
  status: "Assigned",
  priority: "High",
  notes: "",
  inspection_report: "",
  evidence_file: null,
  anomaly_score: 0.72,
  risk_level: "High",
  contributing_indicators: "Sharp consumption drop",
};

const closedCase = {
  ...activeCase,
  id: 22,
  case_number: "CASE-00022",
  consumer_id: "CON-1008",
  consumer_name: "Closed Example",
  status: "Closed",
  closed_at: "2026-12-01T10:00:00Z",
};

function renderDashboard() {
  api.get.mockImplementation((endpoint) => {
    if (endpoint === "/investigations") {
      return Promise.resolve({ data: { investigations: [activeCase, closedCase] } });
    }
    if (endpoint === "/readings") {
      return Promise.resolve({
        data: {
          readings: [{
            id: 91,
            reading_date: "2026-11-25",
            previous_reading: 100,
            current_reading: 250,
            units_consumed: 150,
            meter_event_flag: 0,
          }],
        },
      });
    }
    if (endpoint === `/investigations/${closedCase.id}`) {
      return Promise.resolve({ data: { investigation: closedCase } });
    }
    return Promise.resolve({ data: { investigation: activeCase } });
  });
  return render(
    <MemoryRouter>
      <OfficerDashboard />
    </MemoryRouter>
  );
}

describe("OfficerDashboard assigned investigation workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads assigned case details and switches between active and closed history", async () => {
    renderDashboard();

    expect(await screen.findByText("CASE-00021 — Priya Example")).toBeInTheDocument();
    expect(screen.getByText("100 → 250")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /History/ }));
    expect(await screen.findByText("CASE-00022 — Closed Example")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Active Cases/ }));
    expect(await screen.findByText("CASE-00021 — Priya Example")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/investigations/22");
    expect(api.get).toHaveBeenCalledWith("/readings", {
      params: { consumer_db_id: activeCase.consumer_db_id },
    });
  });

  it("submits status and inspection findings and displays success only after the API succeeds", async () => {
    api.put.mockImplementation((_url, payload) => Promise.resolve({
      data: {
        investigation: {
          ...activeCase,
          ...payload,
          closed_at: payload.status === "Closed" ? "2026-12-12T10:00:00Z" : null,
        },
      },
    }));
    renderDashboard();
    await screen.findByText("CASE-00021 — Priya Example");

    fireEvent.change(screen.getByLabelText("Investigation Status"), {
      target: { value: "Under Investigation" },
    });
    fireEvent.change(screen.getByLabelText("Investigation Notes"), {
      target: { value: "Checked meter enclosure." },
    });
    fireEvent.change(screen.getByLabelText("Official Inspection Report"), {
      target: { value: "Seal intact; no visible bypass." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Investigation Update" }));

    await screen.findByText("Case CASE-00021 updated successfully.");
    expect(api.put).toHaveBeenCalledWith("/investigations/21/update", {
      status: "Under Investigation",
      notes: "Checked meter enclosure.",
      inspection_report: "Seal intact; no visible bypass.",
    });
  });

  it("uploads evidence and handles a successful evidence download", async () => {
    api.post.mockImplementation((_url, _formData) => Promise.resolve({
      data: {
        investigation: { ...activeCase, evidence_file: "CASE-00021_proof.pdf" },
      },
    }));
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    window.URL.createObjectURL = vi.fn(() => "blob:test-evidence");
    window.URL.revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      renderDashboard();
      await screen.findByText("CASE-00021 — Priya Example");
      const file = new File(["field evidence"], "proof.pdf", { type: "application/pdf" });
      fireEvent.change(screen.getByLabelText("Upload investigation evidence"), {
        target: { files: [file] },
      });
      await screen.findByText("Inspection evidence uploaded.");

      fireEvent.click(screen.getByRole("button", { name: "Download evidence" }));
      await screen.findByText("Evidence download started.");
      expect(api.post).toHaveBeenCalledWith(
        "/investigations/21/evidence",
        expect.any(FormData)
      );
      expect(api.get).toHaveBeenCalledWith("/investigations/21/evidence", {
        responseType: "blob",
      });
      expect(clickSpy).toHaveBeenCalledOnce();
    } finally {
      if (originalCreateObjectURL) window.URL.createObjectURL = originalCreateObjectURL;
      else delete window.URL.createObjectURL;
      if (originalRevokeObjectURL) window.URL.revokeObjectURL = originalRevokeObjectURL;
      else delete window.URL.revokeObjectURL;
      clickSpy.mockRestore();
    }
  });

  it("shows persisted investigation history and downloads evidence from an earlier update", async () => {
    const historyEntry = {
      id: 501,
      event_type: "evidence_uploaded",
      actor_name: "Field Officer",
      status: "Under Investigation",
      previous_status: "Assigned",
      notes: "Seal photograph attached.",
      inspection_report: "Seal condition documented.",
      evidence_file: "CASE-00021_previous-proof.pdf",
      created_at: "2026-12-10T10:00:00Z",
    };
    api.get.mockImplementation((endpoint) => {
      if (endpoint === "/investigations") {
        return Promise.resolve({ data: { investigations: [activeCase] } });
      }
      if (endpoint === `/investigations/${activeCase.id}`) {
        return Promise.resolve({ data: { investigation: activeCase } });
      }
      if (endpoint === `/investigations/${activeCase.id}/history`) {
        return Promise.resolve({ data: { history: [historyEntry] } });
      }
      if (endpoint === "/readings") {
        return Promise.resolve({ data: { readings: [] } });
      }
      return Promise.resolve({ data: new Blob(["evidence"]) });
    });
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    window.URL.createObjectURL = vi.fn(() => "blob:historical-evidence");
    window.URL.revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(
        <MemoryRouter>
          <OfficerDashboard />
        </MemoryRouter>
      );
      expect(await screen.findByText("Seal photograph attached.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", {
        name: `Download evidence ${historyEntry.evidence_file}`,
      }));

      expect(await screen.findByText("Evidence download started.")).toBeInTheDocument();
      expect(api.get).toHaveBeenCalledWith(`/investigations/${activeCase.id}/evidence`, {
        params: { filename: historyEntry.evidence_file },
        responseType: "blob",
      });
      expect(clickSpy).toHaveBeenCalledOnce();
    } finally {
      if (originalCreateObjectURL) window.URL.createObjectURL = originalCreateObjectURL;
      else delete window.URL.createObjectURL;
      if (originalRevokeObjectURL) window.URL.revokeObjectURL = originalRevokeObjectURL;
      else delete window.URL.revokeObjectURL;
      clickSpy.mockRestore();
    }
  });

  it("displays server errors when investigation updates fail", async () => {
    api.put.mockRejectedValue({
      response: { data: { error: "Case update rejected." } },
    });
    renderDashboard();
    await screen.findByText("CASE-00021 — Priya Example");

    fireEvent.click(screen.getByRole("button", { name: "Save Investigation Update" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Case update rejected.");
    await waitFor(() => expect(api.put).toHaveBeenCalledOnce());
  });

  it("fetches assigned live readings and alerts and navigates to matching case", async () => {
    api.get.mockImplementation((path) => {
      if (path === "/investigations") return Promise.resolve({ data: { investigations: [activeCase] } });
      if (path === `/investigations/${activeCase.id}`) return Promise.resolve({ data: { investigation: activeCase } });
      if (path === "/readings") return Promise.resolve({ data: { readings: [] } });
      if (path === `/investigations/${activeCase.id}/history`) return Promise.resolve({ data: { history: [] } });
      if (path === "/officer/live/readings") {
        return Promise.resolve({
          data: {
            readings: [{ id: 9, meter_id: "VMTR-1007", consumer_id: "CON-1007", power_kw: 0.42, recorded_at: "2026-12-12T10:00:00Z" }],
            provenance: "SIMULATED",
          },
        });
      }
      if (path === "/officer/live/alerts") {
        return Promise.resolve({
          data: {
            alerts: [{ id: 3, meter_id: "VMTR-1007", consumer_id: "CON-1007", consumer_db_id: 7, risk_level: "High", anomaly_score: 0.84, detected_at: "2026-12-12T10:00:04Z" }],
            provenance: "SIMULATED",
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(
      <MemoryRouter>
        <OfficerDashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText("VMTR-1007")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/officer/live/readings");
    expect(api.get).toHaveBeenCalledWith("/officer/live/alerts");
    expect(screen.getByRole("button", { name: "Open CASE-00021" })).toBeInTheDocument();
  });
});
