import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import { AuthProvider } from "./context/AuthContext";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import VerifyEmailPage from "./pages/VerifyEmailPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";

describe("SmartGrid AI Frontend Components", () => {
  it("renders LandingPage with hero heading and demonstration data label", () => {
    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    );
    expect(
      screen.getAllByText(/Making Electricity Monitoring Smarter, Safer & More Efficient/i).length
    ).toBeGreaterThan(0);
    expect(screen.getByText(/Demonstration Data/i)).toBeInTheDocument();
  });

  it("renders LoginPage with all three role options", () => {
    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter>
            <LoginPage />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    );
    expect(screen.getAllByText("Admin").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Officer").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Consumer").length).toBeGreaterThan(0);
  });

  it("renders RegisterPage for consumer registration", () => {
    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter>
            <RegisterPage />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    );
    expect(screen.getByText(/Consumer Registration/i)).toBeInTheDocument();
    expect(screen.getByText(/Create Consumer Account/i)).toBeInTheDocument();
  });

  it("renders VerifyEmailPage and ResetPasswordPage", () => {
    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/verify-email"]}>
            <VerifyEmailPage />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    );
    expect(screen.getByText(/Email Verification/i)).toBeInTheDocument();

    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/reset-password?token=abc"]}>
            <ResetPasswordPage />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    );
    expect(screen.getByText(/Set a New Password/i)).toBeInTheDocument();
  });
});
