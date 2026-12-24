import React, { createContext, useContext, useState, useEffect } from "react";
import api from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem("smartgrid_user") || sessionStorage.getItem("smartgrid_user");
    return raw ? JSON.parse(raw) : null;
  });
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);

  const refreshMe = async () => {
    const token = localStorage.getItem("smartgrid_token") || sessionStorage.getItem("smartgrid_token");
    if (!token) return;
    const res = await api.get("/auth/me");
    setUser(res.data.user);
    setProfile(res.data.profile);
    const storage = localStorage.getItem("smartgrid_token") ? localStorage : sessionStorage;
    storage.setItem("smartgrid_user", JSON.stringify(res.data.user));
  };

  useEffect(() => {
    const token = localStorage.getItem("smartgrid_token") || sessionStorage.getItem("smartgrid_token");
    if (token && !profile) {
      refreshMe().catch(() => logout());
    }
  }, []);

  const login = async ({ identifier, password, role, rememberMe }) => {
    setLoading(true);
    try {
      const res = await api.post("/auth/login", { identifier, password, role });
      const { access_token, user: userData, profile: profData } = res.data;
      const storage = rememberMe ? localStorage : sessionStorage;
      storage.setItem("smartgrid_token", access_token);
      storage.setItem("smartgrid_user", JSON.stringify(userData));
      setUser(userData);
      setProfile(profData);
      return userData;
    } finally {
      setLoading(false);
    }
  };

  const registerConsumer = async (payload) => {
    setLoading(true);
    try {
      const res = await api.post("/auth/register", payload);
      const { access_token, user: userData, profile: profData } = res.data;
      localStorage.setItem("smartgrid_token", access_token);
      localStorage.setItem("smartgrid_user", JSON.stringify(userData));
      setUser(userData);
      setProfile(profData);
      return res.data;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem("smartgrid_token");
    localStorage.removeItem("smartgrid_user");
    sessionStorage.removeItem("smartgrid_token");
    sessionStorage.removeItem("smartgrid_user");
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, login, registerConsumer, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
