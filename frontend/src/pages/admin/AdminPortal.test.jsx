import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import api from "../../services/api";
import ConsumersPage from "./ConsumersPage";
import SuspiciousCasesPage from "./SuspiciousCasesPage";
import BillingReportsPage from "./BillingReportsPage";
import ActivityLogsPage from "./ActivityLogsPage";

vi.mock("../../services/api", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

describe("Admin Portal Components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ConsumersPage displays consumers, switches to officers tab, and creates an officer", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/consumers") {
        return Promise.resolve({
          data: {
            consumers: [
              {
                id: 1,
                consumer_id: "CON-1001",
                full_name: "Rohan Sharma",
                email: "consumer@smartgrid.ai",
                meter_number: "MTR-01001",
                connection_type: "Residential",
                sanctioned_load: 5,
                phone: "9999999999",
              },
            ],
          },
        });
      }
      return Promise.resolve({
        data: {
          officers: [
            {
              id: 1,
              officer_id: "OFF-101",
              full_name: "Arjun Mehta",
              email: "officer@smartgrid.ai",
              phone: "9876543210",
              zone: "North Grid Zone",
              designation: "Senior Vigilance Officer",
            },
          ],
        },
      });
    });
    api.post.mockResolvedValue({ data: { officer: { id: 2 } } });

    render(
      <MemoryRouter>
        <ConsumersPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("CON-1001")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Electricity Officers/i }));
    expect(await screen.findByText("OFF-101")).toBeInTheDocument();
    expect(screen.getByText("Arjun Mehta")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Add Officer/i }));
    fireEvent.change(screen.getByPlaceholderText("Full Name"), { target: { value: "New Officer" } });
    fireEvent.change(screen.getByPlaceholderText("Officer Email"), { target: { value: "new.off@smartgrid.ai" } });
    fireEvent.change(screen.getByPlaceholderText("Phone"), { target: { value: "9000011111" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Officer" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/consumers/officers",
        expect.objectContaining({ full_name: "New Officer", email: "new.off@smartgrid.ai" })
      )
    );
  });

  it("SuspiciousCasesPage assigns an officer and opens case details", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/investigations") {
        return Promise.resolve({
          data: {
            investigations: [
              {
                id: 10,
                case_number: "CASE-00010",
                consumer_id: "CON-1002",
                consumer_name: "Ananya Iyer",
                meter_number: "MTR-01002",
                risk_level: "High",
                anomaly_score: 0.85,
                officer_db_id: null,
                status: "Pending",
                contributing_indicators: "Sharp consumption drop",
              },
            ],
          },
        });
      }
      return Promise.resolve({
        data: { officers: [{ id: 1, full_name: "Arjun Mehta", zone: "North" }] },
      });
    });
    api.put.mockResolvedValue({ data: { message: "Assigned" } });

    render(
      <MemoryRouter>
        <SuspiciousCasesPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("CASE-00010")).toBeInTheDocument();
    const selects = screen.getAllByRole("combobox");
    fireEvent.change(selects[1], { target: { value: "1" } });

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith("/investigations/10/assign", { officer_db_id: 1 })
    );

    fireEvent.click(screen.getByTitle("View Case Details"));
    expect(await screen.findByText(/CASE-00010 — Investigation Details/i)).toBeInTheDocument();
  });

  it("BillingReportsPage marks bill paid and updates complaint via modal", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/billing") {
        return Promise.resolve({
          data: {
            bills: [
              {
                id: 5,
                bill_number: "BILL-CON-1001-2026-10-5",
                consumer_id: "CON-1001",
                consumer_name: "Rohan Sharma",
                billing_month: "2026-10",
                units_consumed: 280,
                total_amount: 1974,
                payment_status: "Unpaid",
              },
            ],
          },
        });
      }
      return Promise.resolve({
        data: {
          complaints: [
            {
              id: 3,
              ticket_number: "CMP-5001",
              consumer_id: "CON-1001",
              consumer_name: "Rohan Sharma",
              category: "Meter Accuracy",
              subject: "Check meter",
              description: "Please verify",
              status: "Open",
            },
          ],
        },
      });
    });
    api.post.mockResolvedValue({ data: { message: "Paid" } });
    api.put.mockResolvedValue({ data: { message: "Updated" } });

    render(
      <MemoryRouter>
        <BillingReportsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("BILL-CON-1001-2026-10-5")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark Paid" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/billing/5/pay"));

    fireEvent.click(screen.getByRole("button", { name: "Respond" }));
    expect(await screen.findByText("Respond to CMP-5001")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/complaints/3", expect.any(Object)));
  });

  it("ActivityLogsPage loads paginated audit entries", async () => {
    api.get.mockResolvedValue({
      data: {
        logs: [
          {
            id: 1,
            actor_name: "System Administrator",
            action: "User Login",
            details: "Admin logged in",
            created_at: "2026-12-12T05:00:00Z",
          },
        ],
        pagination: { page: 1, pages: 1, total: 1 },
      },
    });

    render(
      <MemoryRouter>
        <ActivityLogsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("System Administrator")).toBeInTheDocument();
    expect(screen.getByText("User Login")).toBeInTheDocument();
  });
});
