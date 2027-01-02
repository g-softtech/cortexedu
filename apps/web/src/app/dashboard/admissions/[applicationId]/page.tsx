"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/context/auth-context";

export default function AdmissionApplicationDetailPage() {
  const params = useParams<{ applicationId: string }>();
  const applicationId = params?.applicationId;
  const { user, activeWorkspace, workspaces } = useAuth();
  const currentWs = workspaces?.find((w) => w.type === "TENANT" && w.tenantId === activeWorkspace?.tenantId);
  const schoolId = user?.schoolId || (currentWs as any)?.schools?.[0]?.schoolId || "";
  const [app, setApp] = useState<any>(null);
  const [comments, setComments] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [reissuing, setReissuing] = useState(false);
  const [reissuedLink, setReissuedLink] = useState("");
  const [copiedReissue, setCopiedReissue] = useState(false);
  const [documents, setDocuments] = useState<any[]>([]);
  const [docRemarks, setDocRemarks] = useState<Record<string, string>>({});
  const [reviewingDocId, setReviewingDocId] = useState<string | null>(null);

  const loadDetail = async (sid: string) => {
    if (!sid || !applicationId) return;
    try {
      const [res, docsRes] = await Promise.all([
        apiFetch<any>(`api/v1/admissions/applications/${applicationId}?schoolId=${encodeURIComponent(sid)}`),
        apiFetch<any[]>(`api/v1/admissions/applications/${applicationId}/documents?schoolId=${encodeURIComponent(sid)}`).catch(() => ({ data: [] })),
      ]);
      setApp(res.data);
      setDocuments(Array.isArray(docsRes?.data) ? docsRes.data : []);
    } catch (err: any) {
      setError(err?.message || "Failed to load application.");
    }
  };

  const handleDownloadDocument = async (docId: string) => {
    if (!schoolId || !applicationId) return;
    setError("");
    try {
      const res = await apiFetch<{ downloadUrl: string }>(
        `api/v1/admissions/applications/${applicationId}/documents/${docId}/download-url?schoolId=${encodeURIComponent(schoolId)}`
      );
      if (res.data?.downloadUrl) {
        window.open(res.data.downloadUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err: any) {
      setError(err?.message || "Failed to generate document download link.");
    }
  };

  const handleReviewDocument = async (
    docId: string,
    decision: "APPROVED" | "REJECTED" | "RESUBMISSION_REQUIRED"
  ) => {
    if (!schoolId || !applicationId || reviewingDocId) return;
    setError("");
    setMsg("");
    setReviewingDocId(docId);
    try {
      await apiFetch(
        `api/v1/admissions/applications/${applicationId}/documents/${docId}/review`,
        {
          method: "POST",
          body: JSON.stringify({
            schoolId,
            decision,
            remarks: docRemarks[docId] || undefined,
          }),
        }
      );
      setMsg(`Document marked ${decision}.`);
      await loadDetail(schoolId);
    } catch (err: any) {
      setError(err?.message || "Failed to review document.");
    } finally {
      setReviewingDocId(null);
    }
  };

  useEffect(() => {
    if (schoolId) loadDetail(schoolId);
  }, [schoolId, applicationId]);

  const handleAcknowledge = async () => {
    setError("");
    setMsg("");
    try {
      await apiFetch(`api/v1/admissions/applications/${applicationId}/acknowledge`, {
        method: "POST",
        body: JSON.stringify({ schoolId }),
      });
      setMsg("Application acknowledged.");
      await loadDetail(schoolId);
    } catch (err: any) {
      setError(err?.message || "Failed to acknowledge application.");
    }
  };

  const handleDecision = async (decision: "STAGE_PASS" | "STAGE_FAIL" | "WAITLIST") => {
    if (!app?.currentStageKey) return;
    setError("");
    setMsg("");
    try {
      await apiFetch(`api/v1/admissions/applications/${applicationId}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          schoolId,
          stageKey: app.currentStageKey,
          decision,
          comments,
        }),
      });
      setComments("");
      setMsg(`Recorded ${decision} for stage ${app.currentStageKey}.`);
      await loadDetail(schoolId);
    } catch (err: any) {
      setError(err?.message || "Failed to record review.");
    }
  };

  const handleReissueToken = async () => {
    if (!schoolId || !applicationId || reissuing) return;
    const confirmed = window.confirm(
      "Reissuing the tracking token will immediately invalidate the previous tracking link. Continue?"
    );
    if (!confirmed) return;

    setError("");
    setMsg("");
    setReissuedLink("");
    setReissuing(true);
    try {
      const res = await apiFetch<{ applicationId: string; applicationRef: string; trackingToken: string }>(
        `api/v1/admissions/applications/${applicationId}/reissue-tracking-token`,
        {
          method: "POST",
          body: JSON.stringify({ schoolId }),
        }
      );
      if (res.data?.trackingToken) {
        setReissuedLink(`${window.location.origin}/admissions/track/${res.data.trackingToken}`);
        setMsg("New tracking token issued. Previous tracking link is now invalid.");
      }
    } catch (err: any) {
      setError(err?.message || "Failed to reissue tracking token.");
    } finally {
      setReissuing(false);
    }
  };

  const stageMap = new Map<string, { label?: string; type?: string }>(
    ((app?.publishedForm?.workflowStages as any[]) || []).map((s) => [s.key, s])
  );
  const formDataEntries = app?.formData && typeof app.formData === "object" ? Object.entries(app.formData) : [];
  const reviews: any[] = Array.isArray(app?.reviews) ? app.reviews : [];

  return (
    <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      <h1 style={{ fontSize: "1.4rem", fontWeight: 700 }}>
        Application {app?.applicationRef || applicationId}
      </h1>
      {error && <div style={{ color: "#FCA5A5" }}>{error}</div>}
      {msg && <div style={{ color: "#6EE7B7" }}>{msg}</div>}

      {app && (
        <>
          <div className="glass-panel" style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div><strong>Applicant:</strong> {app.applicant?.firstName} {app.applicant?.lastName}</div>
            <div><strong>Guardian:</strong> {app.applicant?.guardianName} ({app.applicant?.guardianEmail})</div>
            <div><strong>Class:</strong> {app.publishedForm?.targetClass?.name}</div>
            <div><strong>Intended Pathway:</strong> {app.intendedSubjectGroup?.name || "General / Not Required"}</div>
            <div><strong>Status:</strong> {app.status} | <strong>Current Stage:</strong> {app.currentStageKey || "None"}</div>

            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center", marginTop: "0.25rem" }}>
              {app.status === "SUBMITTED" && (
                <button type="button" className="btn-primary" onClick={handleAcknowledge} style={{ width: "fit-content" }}>
                  Acknowledge Application
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                onClick={handleReissueToken}
                disabled={reissuing}
                style={{ width: "fit-content" }}
              >
                {reissuing ? "Reissuing..." : "Reissue Tracking Token"}
              </button>
            </div>

            {reissuedLink && (
              <div style={{ padding: "0.75rem", borderRadius: "8px", border: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", fontSize: "0.85rem" }}>
                <span><strong>New Private Tracking Link:</strong> {reissuedLink}</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "0.25rem 0.6rem", fontSize: "0.78rem" }}
                  onClick={() => {
                    navigator.clipboard?.writeText(reissuedLink);
                    setCopiedReissue(true);
                    setTimeout(() => setCopiedReissue(false), 2500);
                  }}
                >
                  {copiedReissue ? "Copied!" : "Copy Link"}
                </button>
              </div>
            )}

            {(app.status === "ACKNOWLEDGED" || app.status === "UNDER_REVIEW") && app.currentStageKey && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", marginTop: "0.5rem" }}>
                <textarea
                  className="input-field"
                  placeholder="Review comments..."
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                />
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <button type="button" className="btn-primary" onClick={() => handleDecision("STAGE_PASS")}>Pass Stage</button>
                  <button type="button" className="btn-secondary" onClick={() => handleDecision("WAITLIST")}>Waitlist</button>
                  <button type="button" className="btn-secondary" onClick={() => handleDecision("STAGE_FAIL")}>Reject</button>
                </div>
              </div>
            )}
          </div>

          <div className="glass-panel" style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Submitted Form Answers</h2>
            {formDataEntries.length === 0 ? (
              <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>No additional form answers submitted.</p>
            ) : (
              <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "0.4rem 1rem", fontSize: "0.88rem" }}>
                {formDataEntries.map(([k, v]) => (
                  <React.Fragment key={k}>
                    <dt style={{ fontWeight: 600 }}>{k}:</dt>
                    <dd>{typeof v === "boolean" ? (v ? "Yes" : "No") : String(v ?? "—")}</dd>
                  </React.Fragment>
                ))}
              </dl>
            )}
          </div>

          <div className="glass-panel" style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            {(() => {
              const groups = new Map<string, { current: any; history: any[] }>();
              for (const d of documents) {
                const key = d.documentKey || d.id;
                const existing = groups.get(key);
                if (!existing) {
                  groups.set(key, { current: d, history: [] });
                } else if (d.isCurrent && !existing.current.isCurrent) {
                  existing.history.push(existing.current);
                  existing.current = d;
                } else {
                  existing.history.push(d);
                }
              }
              const groupedDocs = Array.from(groups.values());
              return (
                <>
                  <h2 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Submitted Documents ({groupedDocs.length})</h2>
                  {groupedDocs.length === 0 ? (
                    <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>No documents uploaded yet.</p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                      {groupedDocs.map(({ current: doc, history }) => {
                        const canReview = doc.isCurrent !== false && doc.status === "PENDING_REVIEW";
                        return (
                          <div key={doc.id} style={{ padding: "0.75rem", border: "1px solid var(--border-subtle)", borderRadius: "8px", display: "flex", flexDirection: "column", gap: "0.45rem", fontSize: "0.85rem" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                              <span><strong>{doc.label}</strong> (v{doc.version ?? 1}) — {doc.originalFilename}</span>
                              <span><strong>{doc.status}</strong></span>
                            </div>
                            <div style={{ color: "var(--text-secondary)", fontSize: "0.78rem" }}>
                              Uploaded: {doc.createdAt ? new Date(doc.createdAt).toLocaleString() : "—"}
                            </div>
                            {doc.reviewRemarks && (
                              <div style={{ color: "#FCD34D", fontSize: "0.8rem" }}>Remarks: {doc.reviewRemarks}</div>
                            )}
                            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                              <button type="button" className="btn-secondary" onClick={() => handleDownloadDocument(doc.id)}>
                                View / Download
                              </button>
                              {canReview ? (
                                <>
                                  <input
                                    className="input-field"
                                    style={{ flex: 1, minWidth: "160px" }}
                                    placeholder="Review remarks (optional)"
                                    value={docRemarks[doc.id] || ""}
                                    onChange={(e) => setDocRemarks((prev) => ({ ...prev, [doc.id]: e.target.value }))}
                                  />
                                  <button type="button" className="btn-primary" disabled={reviewingDocId === doc.id} onClick={() => handleReviewDocument(doc.id, "APPROVED")}>
                                    Approve
                                  </button>
                                  <button type="button" className="btn-secondary" disabled={reviewingDocId === doc.id} onClick={() => handleReviewDocument(doc.id, "RESUBMISSION_REQUIRED")}>
                                    Request Resubmission
                                  </button>
                                  <button type="button" className="btn-secondary" disabled={reviewingDocId === doc.id} onClick={() => handleReviewDocument(doc.id, "REJECTED")}>
                                    Reject
                                  </button>
                                </>
                              ) : (
                                <span style={{ color: "var(--text-secondary)", fontSize: "0.78rem" }}>
                                  {doc.status === "RESUBMISSION_REQUIRED"
                                    ? "Awaiting applicant resubmission — review actions disabled."
                                    : `Review completed (${doc.status}).`}
                                </span>
                              )}
                            </div>
                            {history.length > 0 && (
                              <details style={{ marginTop: "0.35rem", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                                <summary style={{ cursor: "pointer" }}>Previous submissions ({history.length})</summary>
                                <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", marginTop: "0.4rem", paddingLeft: "0.5rem", borderLeft: "2px solid var(--border-subtle)" }}>
                                  {history.map((h) => (
                                    <div key={h.id} style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
                                      <span>
                                        v{h.version ?? 1} (Superseded) — {h.originalFilename} · {h.status} · {h.createdAt ? new Date(h.createdAt).toLocaleString() : "—"}
                                        {h.reviewRemarks ? ` · Remarks: ${h.reviewRemarks}` : ""}
                                      </span>
                                      <button type="button" className="btn-secondary" style={{ fontSize: "0.72rem", padding: "0.2rem 0.45rem" }} onClick={() => handleDownloadDocument(h.id)}>
                                        Download
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </details>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          <div className="glass-panel" style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Review History ({reviews.length})</h2>
            {reviews.length === 0 ? (
              <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>No stage reviews recorded yet.</p>
            ) : (
              <ul style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {reviews.map((rev) => {
                  const stageMeta = stageMap.get(rev.stageKey);
                  return (
                    <li key={rev.id} style={{ padding: "0.6rem 0.75rem", border: "1px solid var(--border-subtle)", borderRadius: "8px", fontSize: "0.85rem" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                        <span>
                          <strong>{rev.stageKey}</strong>
                          {stageMeta?.type ? ` (${stageMeta.type})` : ""} — <strong>{rev.decision}</strong>
                        </span>
                        <span style={{ color: "var(--text-secondary)" }}>
                          {rev.createdAt ? new Date(rev.createdAt).toLocaleString() : ""}
                        </span>
                      </div>
                      {rev.comments && <div style={{ marginTop: "0.25rem", color: "var(--text-secondary)" }}>{rev.comments}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
