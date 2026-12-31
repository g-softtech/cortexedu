"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiFetch } from "@/lib/api-client";

export default function PublicAdmissionTrackingPage() {
  const params = useParams<{ trackingToken: string }>();
  const trackingToken = params?.trackingToken;
  const [record, setRecord] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!trackingToken) return;
    apiFetch<any>(`api/v1/public/admissions/tracking/${encodeURIComponent(trackingToken)}`)
      .then((res) => setRecord(res.data))
      .catch((err: any) => setError(err?.message || "Tracking record not found."));
  }, [trackingToken]);

  return (
    <div style={{ maxWidth: "600px", margin: "3rem auto", padding: "1.5rem" }} className="glass-panel">
      <h1 style={{ fontSize: "1.4rem", fontWeight: 700 }}>Application Status Tracker</h1>
      {error && <div style={{ color: "#FCA5A5", marginTop: "0.75rem" }}>{error}</div>}
      {record && (
        <div style={{ marginTop: "1rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <div><strong>Reference:</strong> {record.applicationRef}</div>
          <div><strong>School:</strong> {record.publishedForm?.school?.name}</div>
          <div><strong>Class:</strong> {record.publishedForm?.targetClass?.name}</div>
          <div><strong>Status:</strong> {record.status}</div>
          <div><strong>Current Stage:</strong> {record.currentStageKey || "Pending Acknowledgement"}</div>
        </div>
      )}
    </div>
  );
}
