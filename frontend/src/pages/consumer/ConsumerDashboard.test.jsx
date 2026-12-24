import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import api from "../../services/api";
import ConsumerDashboard from "./ConsumerDashboard";

vi.mock("../../services/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { email_verified: true, email: "consumer@example.test" } }),
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  AreaChart: ({ children }) => <div>{children}</div>,
  Area: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  CartesianGrid: () => null,
}));

function mockPortalData() {
  api.get.mockImplementation((path) => {
    if (path === "/reports/dashboard-stats") {
      return Promise.resolve({ data: { kpis: { total_units: 25 }, monthly_usage: [] } });
    }
    if (path === "/readings") return Promise.resolve({ data: { readings: [] } });
    if (path === "/billing") return Promise.resolve({ data: { bills: [] } });
    if (path === "/consumer/live/readings") {
      return Promise.resolve({ data: { readings: [], meter: { meter_id: "VMTR-1001" }, simulator_state: "stopped" } });
    }
    if (path === "/consumer/live/alerts") {
      return Promise.resolve({ data: { alerts: [] } });
    }
    return Promise.resolve({ data: { complaints: [] } });
  });
}

describe("ConsumerDashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads consumer records and submits a complaint through the API", async () => {
    mockPortalData();
    api.post.mockResolvedValue({
      data: { message: "Complaint submitted successfully." },
    });
    render(
      <MemoryRouter>
        <ConsumerDashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText("No meter readings yet")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/reports/dashboard-stats");
    expect(api.get).toHaveBeenCalledWith("/readings");
    expect(api.get).toHaveBeenCalledWith("/billing");
    expect(api.get).toHaveBeenCalledWith("/complaints");
    expect(api.get).toHaveBeenCalledWith("/consumer/live/readings");
    expect(api.get).toHaveBeenCalledWith("/consumer/live/alerts");

    fireEvent.change(screen.getByPlaceholderText("Complaint Subject"), {
      target: { value: "Unexpected meter reading" },
    });
    fireEvent.change(screen.getByPlaceholderText("Describe your issue..."), {
      target: { value: "Please review the latest reading." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit Complaint" }));

    await screen.findByText("Complaint submitted successfully.");
    expect(api.post).toHaveBeenCalledWith("/complaints", {
      category: "Billing Discrepancy",
      subject: "Unexpected meter reading",
      description: "Please review the latest reading.",
    });
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(10));
  });
});
