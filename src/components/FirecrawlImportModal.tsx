import React, { useEffect, useState } from "react";
import { Globe, Loader2, ShieldAlert, Sparkles, X } from "lucide-react";
import type { TopologyBlueprint } from "../shared/types";

interface FirecrawlImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (url: string, fallbackMarkdown?: string) => Promise<TopologyBlueprint>;
}

const SAMPLE_ARCHITECTURES = [
  {
    label: "Stripe Checkout & Webhooks",
    url: "https://docs.stripe.com/payments/checkout",
    markdown:
      "Stripe Checkout Architecture: Cloudflare Edge CDN -> API Gateway -> OAuth Auth Service -> Checkout Microservice -> Redis Cache -> PostgreSQL Primary Database -> Kafka Webhook Queue -> Stripe Payment API. Claimed 99.99% SLA.",
  },
  {
    label: "Convex Realtime SaaS Stack",
    url: "https://docs.convex.dev/home",
    markdown:
      "Convex Realtime Stack: Edge CDN -> API Gateway -> WorkOS OAuth Auth -> Convex Backend Worker -> Primary Database -> Sentry Telemetry Analytics -> OpenAI LLM Inference. Claimed 99.95% SLA.",
  },
  {
    label: "Enterprise RAG Search Mesh",
    url: "https://docs.anthropic.com/en/docs/welcome",
    markdown:
      "RAG Pipeline: CloudFront Edge -> GraphQL API Gateway -> Session Auth -> Core Worker -> Redis Cache -> Pinecone Vector LLM Inference -> Elasticsearch Analytics -> Billing Payment API. Claimed 99.9% SLA.",
  },
];

export const FirecrawlImportModal: React.FC<FirecrawlImportModalProps> = ({
  open,
  onClose,
  onImport,
}) => {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const runImport = async (targetUrl: string, sampleMd?: string) => {
    setLoading(true);
    setError(null);
    try {
      await onImport(targetUrl, sampleMd);
      setUrl("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="studio-glass-strong rounded-2xl w-full max-w-lg overflow-hidden border border-white/15">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-cyan-400" />
            <h2 className="font-display text-sm font-semibold text-white">
              Import Live Architecture via Firecrawl
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 text-slate-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-400 leading-relaxed">
            Paste any public architecture doc, OpenAPI spec, status page, or GitHub README.
            FAULTLINE validates against SSRF, extracts services &amp; dependencies via{" "}
            <span className="text-cyan-300 font-medium">Firecrawl</span> (24h cached in Convex), and
            spawns a playable 3D failure mesh.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runImport(url);
            }}
            className="space-y-2.5"
          >
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://docs.stripe.com/payments/checkout"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-xs font-mono-tech text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
            />
            {error && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Extracting 3D Topology...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Scrape &amp; Build 3D Mesh</span>
                </>
              )}
            </button>
          </form>

          <div className="pt-2 border-t border-white/10">
            <div className="text-[10px] font-mono-tech uppercase tracking-wider text-slate-500 mb-2">
              Or Test Instant Curated Docs
            </div>
            <div className="grid gap-1.5">
              {SAMPLE_ARCHITECTURES.map((s) => (
                <button
                  key={s.url}
                  type="button"
                  disabled={loading}
                  onClick={() => void runImport(s.url, s.markdown)}
                  className="text-left px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 transition flex items-center justify-between cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-medium text-slate-200">{s.label}</div>
                    <div className="text-[10px] font-mono-tech text-slate-500">{s.url}</div>
                  </div>
                  <span className="text-[10px] font-mono-tech text-cyan-300">LOAD →</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
