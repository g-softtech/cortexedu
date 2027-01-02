"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { uploadAdmissionDocument } from "@/lib/admissions-documents";

export default function PublicAdmissionTrackingPage() {
  const params = useParams<{ trackingToken: string }>();
  const trackingToken = params?.trackingToken;
  const [record, setRecord] = useState<any>(null);
  const [documents, setDocuments] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [docMessage, setDocMessage] = useState("");
  const [uploadingDocKey, setUploadingDocKey] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!trackingToken) return;
    try {
      const [trackRes, docsRes] = await Promise.all([
        apiFetch<any>(`api/v1/public/admissions/tracking/${encodeURIComponent(trackingToken)}`),
        apiFetch<any[]>(`api/v1/public/admissions/tracking/${encodeURIComponent(trackingToken)}/documents`).catch(() => ({ data: [] })),
      ]);
      setRecord(trackRes.data);
      setDocuments(Array.isArray(docsRes?.data) ? docsRes.data : []);
    } catch (err: any) {
      setError(err?.message || "Tracking record not found.");
    }
  }, [trackingToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDownload = async (docId: string) => {
    if (!trackingToken) return;
    setError("");
    try {
      const res = await apiFetch<{ downloadUrl: string }>(
        `api/v1/public/admissions/tracking/${encodeURIComponent(trackingToken)}/documents/${docId}/download-url`
      );
      if (res.data?.downloadUrl) {
        window.open(res.data.downloadUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err: any) {
      setError(err?.message || "Failed to generate download link.");
    }
  };

  const handleReupload = async (documentKey: string, file?: File | null) => {
    if (!trackingToken || !file) return;
    setError("");
    setDocMessage("");
    setUploadingDocKey(documentKey);
    try {
      await uploadAdmissionDocument(trackingToken, documentKey, file);
      setDocMessage("Document uploaded and queued for review.");
      await loadData();
    } catch (err: any) {
      setError(err?.message || "Failed to upload document.");
    } finally {
      setUploadingDocKey(null);
    }
  };

  return (
    <div style={{ maxWidth: "640px", margin: "3rem auto", padding: "1.5rem" }} className="glass-panel">
      <h1 style={{ fontSize: "1.4rem", fontWeight: 700 }}>Application Status Tracker</h1>
      {error && <div style={{ color: "#FCA5A5", marginTop: "0.75rem" }}>{error}</div>}
      {docMessage && <div style={{ color: "#6EE7B7", marginTop: "0.75rem" }}>{docMessage}</div>}
      {record && (
        <div style={{ marginTop: "1rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <div><strong>Reference:</strong> {record.applicationRef}</div>
          <div><strong>School:</strong> {record.publishedForm?.school?.name}</div>
          <div><strong>Class:</strong> {record.publishedForm?.targetClass?.name}</div>
          <div><strong>Status:</strong> {record.status}</div>
          <div><strong>Current Stage:</strong> {record.currentStageKey || "Pending Acknowledgement"}</div>

          <div style={{ marginTop: "1.25rem", borderTop: "1px solid var(--border-subtle)", paddingTop: "1rem" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 600, marginBottom: "0.5rem" }}>Outstanding Documents</h2>
            {(() => {
              const reqDocs: any[] = Array.isArray(record.publishedForm?.requiredDocuments)
                ? record.publishedForm.requiredDocuments
                : [];
              const uploadedKeys = new Set(documents.map((d) => d.documentKey));
              const pendingDocs = reqDocs.filter((d) => d?.key && !uploadedKeys.has(d.key));
              if (pendingDocs.length === 0) {
                return <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem" }}>All configured documents have been uploaded.</p>;
              }
              return (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem", marginBottom: "1rem" }}>
                  {pendingDocs.map((reqDoc) => (
                    <div key={reqDoc.key} style={{ padding: "0.75rem", borderRadius: "0.5rem", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "0.88rem" }}>
                        <strong>{reqDoc.label || reqDoc.key}</strong>{reqDoc.required ? " *" : " (Optional)"}
                      </span>
                      <label style={{ fontSize: "0.78rem", cursor: "pointer" }}>
                        <span className="btn-primary" style={{ padding: "0.25rem 0.6rem", display: "inline-block" }}>
                          {uploadingDocKey === reqDoc.key ? "Uploading..." : "Upload"}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                          style={{ display: "none" }}
                          disabled={uploadingDocKey === reqDoc.key}
                          onChange={(e) => handleReupload(reqDoc.key, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          <div style={{ marginTop: "1.25rem", borderTop: "1px solid var(--border-subtle)", paddingTop: "1rem" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 600, marginBottom: "0.5rem" }}>Submitted Documents</h2>
            {documents.length === 0 ? (
              <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem" }}>No documents uploaded yet.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                {documents.map((doc) => (
                  <div key={doc.id} style={{ padding: "0.75rem", borderRadius: "0.5rem", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                      <strong>{doc.label} ({doc.originalFilename})</strong>
                      <span style={{ fontSize: "0.78rem", fontWeight: 600 }}>{doc.status}</span>
                    </div>
                    {doc.reviewRemarks && (
                      <div style={{ fontSize: "0.82rem", color: "#FCD34D" }}>Remarks: {doc.reviewRemarks}</div>
                    )}
                    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap", marginTop: "0.25rem" }}>
                      <button type="button" className="btn-secondary" style={{ fontSize: "0.78rem", padding: "0.25rem 0.6rem" }} onClick={() => handleDownload(doc.id)}>
                        Download
                      </button>
                      {doc.status === "RESUBMISSION_REQUIRED" && (
                        <label style={{ fontSize: "0.78rem", cursor: "pointer" }}>
                          <span className="btn-primary" style={{ padding: "0.25rem 0.6rem", display: "inline-block" }}>
                            {uploadingDocKey === doc.documentKey ? "Uploading..." : "Re-upload"}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                            style={{ display: "none" }}
                            disabled={uploadingDocKey === doc.documentKey}
                            onChange={(e) => handleReupload(doc.documentKey, e.target.files?.[0])}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
