import React from "react";
import type { Staff } from "../types";
import { LoginPage } from "./login/LoginPage";

interface Props {
  onLogin: (staff: Staff) => void;
}

/**
 * Public entry point kept for App.tsx. The redesigned two-step flow lives in
 * ./login — this file stays a thin adapter so no consumer imports change.
 */
export const LoginScreen: React.FC<Props> = ({ onLogin }) => <LoginPage onLogin={onLogin} />;
