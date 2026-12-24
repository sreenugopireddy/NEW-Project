import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AuthProvider, useAuth } from "./AuthContext";

function LogoutButton() {
  const { logout } = useAuth();
  return <button onClick={logout}>Sign out</button>;
}

it("clears persisted consumer credentials on logout", () => {
  localStorage.clear();
  sessionStorage.clear();
  render(
    <AuthProvider>
      <LogoutButton />
    </AuthProvider>
  );
  localStorage.setItem("smartgrid_token", "consumer-token");
  localStorage.setItem("smartgrid_user", '{"role":"consumer"}');
  sessionStorage.setItem("smartgrid_token", "temporary-token");
  sessionStorage.setItem("smartgrid_user", '{"role":"consumer"}');

  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

  expect(localStorage.getItem("smartgrid_token")).toBeNull();
  expect(localStorage.getItem("smartgrid_user")).toBeNull();
  expect(sessionStorage.getItem("smartgrid_token")).toBeNull();
  expect(sessionStorage.getItem("smartgrid_user")).toBeNull();
});
