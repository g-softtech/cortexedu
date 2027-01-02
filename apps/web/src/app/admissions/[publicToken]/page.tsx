"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import { uploadAdmissionDocument, RequiredDocumentConfig } from "@/lib/admissions-documents";

interface FieldSchemaItem {
  key: string;
  label: string;
  type: "TEXT" | "TEXTAREA" | "NUMBER" | "DATE" | "SELECT" | "BOOLEAN";
  required?: boolean;
  options?: string[];
}

export default function PublicAdmissionFormPage() {
  const params = useParams<{ publicToken: string }>();
  const publicToken = params?.publicToken;
  const [form, setForm] = useState<any>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<any>(null);
  const [docUploadStatus, setDocUploadStatus] = useState<Record<string, string>>({});

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [intendedSubjectGroupId, setIntendedSubjectGroupId] = useState("");
  const [dynamicValues, setDynamicValues] = useState<Record<string, any>>({});

  useEffect(() => {
    if (!publicToken) return;
    apiFetch<any>(`api/v1/public/admissions/forms/${encodeURIComponent(publicToken)}`)
      .then((res) => setForm(res.data))
      .catch((err: any) => setError(err?.message || "Admission form unavailable."));
  }, [publicToken]);

  const fieldsSchema: FieldSchemaItem[] = Array.isArray(form?.fieldsSchema) ? form.fieldsSchema : [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError("");

    for (const f of fieldsSchema) {
      if (f.required) {
        const val = dynamicValues[f.key];
        if (f.type === "BOOLEAN") {
          if (val !== true) {
            setError(`${f.label} is required.`);
            return;
          }
        } else if (val === undefined || val === null || String(val).trim() === "") {
          setError(`${f.label} is required.`);
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<any>(`api/v1/public/admissions/applications/${encodeURIComponent(publicToken)}`, {
        method: "POST",
        body: JSON.stringify({
          firstName,
          lastName,
          guardianName,
          guardianEmail,
          guardianPhone,
          intendedSubjectGroupId: intendedSubjectGroupId || undefined,
          formData: dynamicValues,
        }),
      });
      setSubmitted(res.data);
    } catch (err: any) {
      setError(err?.message || "Failed to submit application.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    const requiredDocs: RequiredDocumentConfig[] = Array.isArray(form?.requiredDocuments)
      ? form.requiredDocuments
      : [];
    return (
      <div style={{ maxWidth: "600px", margin: "3rem auto", padding: "1.5rem" }} className="glass-panel">
        <h1 style={{ fontSize: "1.4rem", fontWeight: 700 }}>Application Submitted</h1>
        <p style={{ marginTop: "0.75rem" }}>Reference: <strong>{submitted.applicationRef}</strong></p>
        <p style={{ marginTop: "0.5rem" }}>Save your private tracking link:</p>
        <Link href={`/admissions/track/${submitted.trackingToken}`} style={{ color: "#93C5FD" }}>
          /admissions/track/{submitted.trackingToken}
        </Link>
        {requiredDocs.length > 0 && (
          <div style={{ marginTop: "1.5rem", borderTop: "1px solid var(--border-subtle)", paddingTop: "1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 600 }}>Upload Application Documents</h2>
            <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", margin: 0 }}>
              You can upload required documents now or later using your private tracking link.
            </p>
            {requiredDocs.map((doc) => (
              <div key={doc.key} style={{ padding: "0.65rem", borderRadius: "0.45rem", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.88rem" }}>
                  <strong>{doc.label}{doc.required ? " *" : " (Optional)"}</strong>
                  <span style={{ fontSize: "0.78rem", color: "#93C5FD" }}>{docUploadStatus[doc.key] || "Not uploaded"}</span>
                </div>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setDocUploadStatus((prev) => ({ ...prev, [doc.key]: "Uploading..." }));
                    try {
                      await uploadAdmissionDocument(submitted.trackingToken, doc.key, file);
                      setDocUploadStatus((prev) => ({ ...prev, [doc.key]: "Uploaded" }));
                    } catch (err: any) {
                      setDocUploadStatus((prev) => ({ ...prev, [doc.key]: err?.message || "Upload failed" }));
                    }
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ maxWidth: "640px", margin: "2.5rem auto", padding: "1.5rem" }} className="glass-panel">
      <h1 style={{ fontSize: "1.4rem", fontWeight: 700 }}>{form?.title || "Admission Application"}</h1>
      {form && (
        <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginBottom: "1rem" }}>
          {form.school?.name} — {form.targetClass?.name} ({form.academicYear?.name})
        </p>
      )}
      {error && <div style={{ color: "#FCA5A5", marginBottom: "1rem" }}>{error}</div>}
      {form && (
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <input className="input-field" placeholder="Applicant First Name" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
          <input className="input-field" placeholder="Applicant Last Name" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
          <input className="input-field" placeholder="Guardian Full Name" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} required />
          <input className="input-field" type="email" placeholder="Guardian Email" value={guardianEmail} onChange={(e) => setGuardianEmail(e.target.value)} required />
          <input className="input-field" placeholder="Guardian Phone" value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} required />

          {form.requiresPathway && (
            <select className="input-field" value={intendedSubjectGroupId} onChange={(e) => setIntendedSubjectGroupId(e.target.value)} required>
              <option value="">Select Academic Pathway</option>
              {(form.pathways || []).map((p: any) => (
                <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
              ))}
            </select>
          )}

          {(() => {
            const reservedKeys = new Set([
              "firstname",
              "lastname",
              "applicantfirstname",
              "applicantlastname",
              "applicantname",
              "applicantfullname",
              "guardianname",
              "guardianfullname",
              "parentname",
              "guardianemail",
              "guardiansemail",
              "guardianemailaddress",
              "parentemail",
              "guardianphone",
              "guardianphonenumber",
              "guardiansphonenumber",
              "parentphone",
              "intendedsubjectgroupid",
              "academicpathway",
              "intendedpathway",
            ]);
            const normalize = (v: string) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
            const seenKeys = new Set<string>();
            const seenLabels = new Set<string>();
            return fieldsSchema.filter((f) => {
              if (!f?.key || !f?.label) return false;
              const normalizedKey = normalize(f.key);
              const normalizedLabel = normalize(f.label);
              if (
                !normalizedKey ||
                reservedKeys.has(normalizedKey) ||
                (normalizedLabel && reservedKeys.has(normalizedLabel)) ||
                seenKeys.has(normalizedKey) ||
                (normalizedLabel && seenLabels.has(normalizedLabel))
              ) {
                return false;
              }
              seenKeys.add(normalizedKey);
              if (normalizedLabel) seenLabels.add(normalizedLabel);
              return true;
            });
          })().map((f) => {
            if (!f?.key || !f?.label) return null;
            const val = dynamicValues[f.key];
            const setVal = (next: any) => setDynamicValues((prev) => ({ ...prev, [f.key]: next }));

            if (f.type === "BOOLEAN") {
              return (
                <label key={f.key} style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem" }}>
                  <input type="checkbox" checked={Boolean(val)} onChange={(e) => setVal(e.target.checked)} required={Boolean(f.required)} />
                  <span>{f.label}{f.required ? " *" : ""}</span>
                </label>
              );
            }
            if (f.type === "SELECT") {
              return (
                <label key={f.key} style={{ display: "flex", flexDirection: "column", gap: "0.25rem", fontSize: "0.88rem" }}>
                  <span>{f.label}{f.required ? " *" : ""}</span>
                  <select className="input-field" value={val || ""} onChange={(e) => setVal(e.target.value)} required={Boolean(f.required)}>
                    <option value="">Select {f.label}</option>
                    {(Array.isArray(f.options) ? f.options : []).map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </label>
              );
            }
            if (f.type === "TEXTAREA") {
              return (
                <label key={f.key} style={{ display: "flex", flexDirection: "column", gap: "0.25rem", fontSize: "0.88rem" }}>
                  <span>{f.label}{f.required ? " *" : ""}</span>
                  <textarea className="input-field" value={val || ""} onChange={(e) => setVal(e.target.value)} required={Boolean(f.required)} />
                </label>
              );
            }
            const inputType = f.type === "NUMBER" ? "number" : f.type === "DATE" ? "date" : "text";
            return (
              <label key={f.key} style={{ display: "flex", flexDirection: "column", gap: "0.25rem", fontSize: "0.88rem" }}>
                <span>{f.label}{f.required ? " *" : ""}</span>
                <input
                  className="input-field"
                  type={inputType}
                  value={val ?? ""}
                  onChange={(e) => setVal(f.type === "NUMBER" && e.target.value !== "" ? Number(e.target.value) : e.target.value)}
                  required={Boolean(f.required)}
                />
              </label>
            );
          })}

          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? "Submitting..." : "Submit Application"}
          </button>
        </form>
      )}
    </div>
  );
}
