import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import MultiHouseholdInvestigationPage from './MultiHouseholdInvestigationPage';
import api from '../services/api';

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, role: 'admin', full_name: 'Admin' } }),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div data-testid="chart-container">{children}</div>,
  AreaChart: ({ children }) => <div>{children}</div>,
  Area: () => <div />,
  XAxis: () => <div />,
  YAxis: () => <div />,
  CartesianGrid: () => <div />,
  Tooltip: () => <div />,
}));

describe('MultiHouseholdInvestigationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders meter summary, honest connection status, and independent Engine A & Engine B alerts', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        apspdcl: {
          connected: false,
          status_label: 'REAL DATA NOT CONNECTED',
          message: 'APSPDCL LIVE DATA NOT CONNECTED — AUTHORIZED DATA ACCESS REQUIRED.',
          last_feed_sync_at: null,
        },
        meter_summary: {
          total_meters: 2,
          connected_meters: 0,
          disconnected_meters: 2,
          pending_investigations: 1,
        },
        meters: [
          {
            id: 1,
            meter_id: 'HH-MTR-101',
            household_label: 'Household A',
            meter_type: 'Single-Phase',
            data_source: 'REAL_AUTHORIZED_IMPORT',
            last_communication_at: '2026-12-01T10:00:00Z',
            connection_status: 'Not Connected',
          },
          {
            id: 2,
            meter_id: 'HH-MTR-102',
            household_label: 'Household B',
            meter_type: 'Three-Phase',
            data_source: 'REAL_AUTHORIZED_IMPORT',
            last_communication_at: '2026-12-01T11:00:00Z',
            connection_status: 'Not Connected',
          },
        ],
        latest_readings: [
          {
            id: 10,
            meter_id: 'HH-MTR-101',
            recorded_at: '2026-12-01T10:00:00Z',
            units_kwh: 0.4,
            data_source: 'REAL_AUTHORIZED_IMPORT',
          },
        ],
        consumption_anomalies: [
          {
            record_id: 10,
            meter_id: 'HH-MTR-101',
            recorded_at: '2026-12-01T10:00:00Z',
            units_kwh: 0.4,
            data_source: 'REAL_AUTHORIZED_IMPORT',
            prediction: 'Suspicious',
            risk_level: 'High',
            anomaly_score: 0.81,
            evidence: 'Unexpected consumption drop compared to historical baseline.',
          },
        ],
        tamper_events: [
          {
            id: 5,
            meter_id: 'HH-MTR-102',
            event_code: 'COVER_OPEN',
            severity: 'Critical',
            data_source: 'REAL_AUTHORIZED_IMPORT',
            raw_evidence: '{"tamper_code":"COVER_OPEN"}',
            occurred_at: '2026-12-01T11:00:00Z',
          },
        ],
        household_history: [{ date: '2026-12-01', units_kwh: 0.4 }],
      },
    });

    render(
      <MemoryRouter>
        <MultiHouseholdInvestigationPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('REAL DATA NOT CONNECTED')).toBeInTheDocument();
    });

    expect(screen.getByText('Engine A: Consumption Anomalies')).toBeInTheDocument();
    expect(screen.getByText('Engine B: Meter-Reported Tamper Events')).toBeInTheDocument();
    expect(
      screen.getByText('Unexpected consumption drop compared to historical baseline.')
    ).toBeInTheDocument();
    expect(screen.getByText('COVER_OPEN')).toBeInTheDocument();
    expect(screen.getAllByText('REAL_AUTHORIZED_IMPORT').length).toBeGreaterThanOrEqual(3);
  });

  it('displays an error alert when the dashboard API fails', async () => {
    api.get.mockRejectedValueOnce({
      response: { data: { error: 'Unauthorized access' } },
    });

    render(
      <MemoryRouter>
        <MultiHouseholdInvestigationPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Unauthorized access');
    });
  });
});
