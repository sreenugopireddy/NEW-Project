import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import api from "../../services/api";
import MLDetectionPage from "./MLDetectionPage";

vi.mock("../../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const resultsResponse = {
  data: {
    results: [],
    summary: { total: 0, normal_count: 0, suspicious_count: 0 },
  },
};

function renderPage(metrics) {
  api.get.mockImplementation((endpoint) =>
    Promise.resolve(endpoint === "/ml/results" ? resultsResponse : { data: { metrics } })
  );
  render(
    <MemoryRouter>
      <MLDetectionPage />
    </MemoryRouter>
  );
}

describe("MLDetectionPage evaluation metadata", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows dataset provenance and class distribution without calling research data synthetic", async () => {
    renderPage({
      dataset_name: "research.csv",
      dataset_rows: 40,
      is_synthetic_evaluation: false,
      disclaimer: "Metrics describe this dataset only.",
      random_forest: {
        accuracy: 0.9,
        precision: 0.8,
        recall: 0.7,
        f1_score: 0.75,
        test_size: 10,
        confusion_matrix: [[8, 1], [1, 0]],
        class_distribution: { "0": 30, "1": 10 },
      },
    });

    expect(await screen.findByText(/This dataset is not marked as synthetic/i)).toBeInTheDocument();
    expect(screen.getByText(/Metrics describe this dataset only/i)).toBeInTheDocument();
    expect(screen.getByText(/Label 0: 30 · Label 1: 10/i)).toBeInTheDocument();
    expect(screen.getByText(/Random Forest Evaluation \(Dataset Holdout Split\)/i)).toBeInTheDocument();
  });

  it("shows synthetic provenance and explains when supervised metrics are unavailable", async () => {
    renderPage({
      dataset_name: "synthetic.csv",
      dataset_rows: 40,
      is_synthetic_evaluation: true,
      disclaimer: "Synthetic evaluation only.",
      isolation_forest: { note: "No usable binary labels in the dataset." },
    });

    expect(await screen.findByText(/Synthetic demonstration data/i)).toBeInTheDocument();
    expect(screen.getByText(/No usable binary labels in the dataset/i)).toBeInTheDocument();
    expect(screen.getByText(/Random Forest Evaluation \(Synthetic Holdout Split\)/i)).toBeInTheDocument();
  });
});
