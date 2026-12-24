import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import api from "../../services/api";
import ReadingsPage from "./ReadingsPage";

vi.mock("../../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

const consumer = {
  id: 8,
  consumer_id: "CON-1008",
  full_name: "Mina Example",
  meter_number: "MTR-01008",
};

const initialReading = {
  id: 41,
  consumer_db_id: consumer.id,
  consumer_id: consumer.consumer_id,
  consumer_name: consumer.full_name,
  meter_number: consumer.meter_number,
  previous_reading: 100,
  current_reading: 250,
  units_consumed: 150,
  previous_month_units: 125,
  reading_date: "2026-11-20",
  billing_amount: 1086.75,
  meter_event_flag: 0,
  source: "manual",
};

function renderPage() {
  let readings = [{ ...initialReading }];
  api.get.mockImplementation((endpoint) => {
    if (endpoint === "/readings") {
      return Promise.resolve({ data: { readings } });
    }
    if (endpoint === "/consumers") {
      return Promise.resolve({ data: { consumers: [consumer] } });
    }
    if (endpoint.startsWith("/readings/")) {
      const id = Number(endpoint.split("/").pop());
      const reading = readings.find((item) => item.id === id);
      return Promise.resolve({ data: { reading } });
    }
    return Promise.resolve({ data: {} });
  });
  api.post.mockImplementation((_endpoint, payload) => {
    const reading = {
      ...payload,
      id: 42,
      consumer_id: consumer.consumer_id,
      consumer_name: consumer.full_name,
      billing_amount: 0,
      source: "manual",
    };
    readings = [reading, ...readings];
    return Promise.resolve({ data: { reading } });
  });
  api.put.mockImplementation((_endpoint, payload) => {
    readings = readings.map((item) => (
      item.id === initialReading.id
        ? { ...item, ...payload, billing_amount: 0 }
        : item
    ));
    return Promise.resolve({ data: { reading: readings[0] } });
  });
  api.delete.mockImplementation(() => {
    readings = [];
    return Promise.resolve({ data: { message: "Deleted" } });
  });

  return render(
    <MemoryRouter>
      <ReadingsPage />
    </MemoryRouter>
  );
}

describe("ReadingsPage meter reading management", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads and views a reading using its detail endpoint", async () => {
    renderPage();
    expect(await screen.findByText("CON-1008 (Mina Example)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View reading 41" }));
    expect(await screen.findByRole("heading", { name: "Meter Reading #41" })).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("MTR-01008")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/readings/41");
  });

  it("validates and creates a reading with units derived from the meter counters", async () => {
    renderPage();
    await screen.findByText("CON-1008 (Mina Example)");

    fireEvent.change(screen.getByLabelText("Previous Meter Reading"), {
      target: { value: "500" },
    });
    fireEvent.change(screen.getByLabelText("Current Meter Reading"), {
      target: { value: "400" },
    });
    expect(screen.getByRole("button", { name: "Add Reading" })).toBeDisabled();
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Current Meter Reading"), {
      target: { value: "620" },
    });
    fireEvent.change(screen.getByLabelText("Reading Date"), {
      target: { value: "2026-12-01" },
    });
    expect(screen.getByLabelText("Calculated Units (kWh)")).toHaveValue("120.00 kWh");
    fireEvent.click(screen.getByRole("button", { name: "Add Reading" }));

    expect(await screen.findByText("Meter reading recorded successfully.")).toBeInTheDocument();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/readings", {
      consumer_db_id: consumer.id,
      consumer_id: consumer.consumer_id,
      meter_number: consumer.meter_number,
      previous_reading: 500,
      current_reading: 620,
      units_consumed: 120,
      reading_date: "2026-12-01",
      meter_event_flag: 0,
    }));
  });

  it("edits and confirms deletion while retaining server success and error states", async () => {
    renderPage();
    await screen.findByText("CON-1008 (Mina Example)");

    fireEvent.click(screen.getByRole("button", { name: "Edit reading 41" }));
    fireEvent.change(screen.getByLabelText("Current Meter Reading"), {
      target: { value: "300" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(await screen.findByText("Meter reading updated successfully.")).toBeInTheDocument();
    expect(api.put).toHaveBeenCalledWith("/readings/41", expect.objectContaining({
      previous_reading: 100,
      current_reading: 300,
      units_consumed: 200,
      meter_number: consumer.meter_number,
    }));

    fireEvent.click(screen.getByRole("button", { name: "Delete reading 41" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Linked bills and detection results will be preserved");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Delete reading 41" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete Reading" }));
    expect(await screen.findByText("Meter reading deleted. Related billing and detection history was retained.")).toBeInTheDocument();
    expect(api.delete).toHaveBeenCalledWith("/readings/41");
    expect(await screen.findByText("No meter readings found")).toBeInTheDocument();
  });
});
