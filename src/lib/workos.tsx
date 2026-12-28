import React, { createContext, useContext } from "react";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-react";

export interface WorkosState {
  configured: boolean;
  isAuthenticated: boolean;
  userEmail: string | null;
  userName: string | null;
  signIn: () => void;
  signOut: () => void;
}

const WorkosContext = createContext<WorkosState>({
  configured: false,
  isAuthenticated: false,
  userEmail: null,
  userName: null,
  signIn: () => {},
  signOut: () => {},
});

function LiveWorkosBridge({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const value: WorkosState = {
    configured: true,
    isAuthenticated: Boolean(auth.user),
    userEmail: auth.user?.email ?? null,
    userName: auth.user
      ? [auth.user.firstName, auth.user.lastName].filter(Boolean).join(" ") || auth.user.email
      : null,
    signIn: () => {
      void auth.signIn();
    },
    signOut: () => {
      void auth.signOut();
    },
  };
  return <WorkosContext.Provider value={value}>{children}</WorkosContext.Provider>;
}

export function OptionalWorkosProvider({ children }: { children: React.ReactNode }) {
  const clientId = import.meta.env.VITE_WORKOS_CLIENT_ID as string | undefined;
  if (!clientId) {
    return <>{children}</>;
  }
  return (
    <AuthKitProvider clientId={clientId}>
      <LiveWorkosBridge>{children}</LiveWorkosBridge>
    </AuthKitProvider>
  );
}

export function useWorkosSession(): WorkosState {
  return useContext(WorkosContext);
}
