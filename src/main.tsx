import React from "react";
import ReactDOM from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import App from "./App";
import "./index.css";
import { initFaultlineSentry } from "./lib/sentry";
import { OptionalWorkosProvider } from "./lib/workos";

initFaultlineSentry();

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;
export const convexClient = convexUrl ? new ConvexReactClient(convexUrl) : null;

const rootTree = convexClient ? (
  <ConvexProvider client={convexClient}>
    <OptionalWorkosProvider>
      <App />
    </OptionalWorkosProvider>
  </ConvexProvider>
) : (
  <OptionalWorkosProvider>
    <App />
  </OptionalWorkosProvider>
);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>{rootTree}</React.StrictMode>
);
