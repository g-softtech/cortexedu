"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/context/auth-context";

type StageType = "DOCUMENT_CHECK" | "INTERVIEW" | "EXAM" | "CUSTOM";
type FieldType = "TEXT" | "TEXTAREA" | "NUMBER" | "DATE" | "SELECT" | "BOOLEAN";

interface RequiredDocDraft {
  key: string;
  label: string;
  required: boolean;
  allowedTypes: string[];
  maxSizeMb: number;
}

function validateRequiredDocs(docs: RequiredDocDraft[]): string | null {
  const seen = new Set<string>();
  for (const d of docs) {
    const k = d.key.trim().toLowerCase();
    if (!k) return "Each required document must have a key.";
    if (seen.has(k)) return `Duplicate document key "${d.key}".`;
    seen.add(k);
    if (!d.label.trim()) return `Document "${d.key}" must have a display label.`;
    if (!Array.isArray(d.allowedTypes) || d.allowedTypes.length === 0) {
      return `Document "${d.label}" must allow at least one file type (PDF, JPG, PNG).`;
    }
    if (!Number.isFinite(d.maxSizeMb) || d.maxSizeMb <= 0 || d.maxSizeMb > 25) {
      return `Document "${d.label}" max size must be between 1 and 25 MB.`;
    }
  }
  return null;
}

function serializeRequiredDocs(docs: RequiredDocDraft[]) {
  return docs.map((d) => ({
    key: d.key.trim(),
    label: d.label.trim(),
    required: Boolean(d.required),
    allowedTypes: d.allowedTypes,
    maxSizeBytes: Math.round(d.maxSizeMb * 1024 * 1024),
  }));
}

const RESERVED_ADMISSION_FIELD_KEYS = new Set([
  "firstname",
  "lastname",
  "applicantsurname",
  "applicantfirstname",
  "applicantlastname",
  "applicantname",
  "applicantfullname",
  "guardianname",
  "guardianfullname",
  "guardiansfullname",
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
  "subjectpathway",
]);

function normalizeFieldToken(v: string): string {
  return String(v || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isReservedAdmissionField(key: string, label: string): boolean {
  const nk = normalizeFieldToken(key);
  const nl = normalizeFieldToken(label);
  return (nk !== "" && RESERVED_ADMISSION_FIELD_KEYS.has(nk)) || (nl !== "" && RESERVED_ADMISSION_FIELD_KEYS.has(nl));
}

function AutomaticallyIncludedFieldsSection() {
  const builtInFields = [
    "Applicant First Name",
    "Applicant Surname",
    "Guardian's Full Name",
    "Guardian's Email",
    "Guardian's Phone Number",
    "Subject Pathway (when required for the selected class)",
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", padding: "0.75rem", borderRadius: "0.5rem", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-subtle)" }}>
      <strong style={{ fontSize: "0.88rem" }}>SECTION A: Automatically Included Information</strong>
      <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", margin: 0 }}>
        These fields are already included in your public admission form. You do not need to add them again.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.35rem", marginTop: "0.25rem" }}>
        {builtInFields.map((label) => (
          <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.78rem", padding: "0.3rem 0.5rem", borderRadius: "0.35rem", background: "rgba(255,255,255,0.04)" }}>
            <span>{label}</span>
            <span style={{ color: "#6EE7B7", fontSize: "0.72rem", fontWeight: 600 }}>Included automatically</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface WorkflowStageInput {
  key: string;
  label: string;
  type: StageType;
  required: boolean;
}

interface FormFieldInput {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  optionsText?: string;
}

export default function AdmissionsDashboardPage() {
  const { user, activeWorkspace, workspaces } = useAuth();
  const currentWs = workspaces?.find((w) => w.type === "TENANT" && w.tenantId === activeWorkspace?.tenantId);
  const schoolId = user?.schoolId || (currentWs as any)?.schools?.[0]?.schoolId || "";

  const [cycles, setCycles] = useState<any[]>([]);
  const [forms, setForms] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [years, setYears] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedToken, setCopiedToken] = useState("");

  // Create Cycle Modal State
  const [showCycleModal, setShowCycleModal] = useState(false);
  const [cycleName, setCycleName] = useState("");
  const [cycleYearId, setCycleYearId] = useState("");
  const [cycleStatus, setCycleStatus] = useState<"DRAFT" | "OPEN">("OPEN");
  const [cycleOpensAt, setCycleOpensAt] = useState("");
  const [cycleClosesAt, setCycleClosesAt] = useState("");
  const [cycleSubmitting, setCycleSubmitting] = useState(false);
  const [cycleError, setCycleError] = useState("");

  // Edit Cycle Modal State
  const [editingCycle, setEditingCycle] = useState<any>(null);
  const [editCycleName, setEditCycleName] = useState("");
  const [editCycleStatus, setEditCycleStatus] = useState<"DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED">("OPEN");
  const [editCycleOpensAt, setEditCycleOpensAt] = useState("");
  const [editCycleClosesAt, setEditCycleClosesAt] = useState("");
  const [editCycleSubmitting, setEditCycleSubmitting] = useState(false);
  const [editCycleError, setEditCycleError] = useState("");

  // Edit Published Form Modal State
  const [editingForm, setEditingForm] = useState<any>(null);
  const [editFormTitle, setEditFormTitle] = useState("");
  const [editFormDescription, setEditFormDescription] = useState("");
  const [editFormClassId, setEditFormClassId] = useState("");
  const [editFormStages, setEditFormStages] = useState<WorkflowStageInput[]>([]);
  const [editFormFields, setEditFormFields] = useState<FormFieldInput[]>([]);
  const [editFormSubmitting, setEditFormSubmitting] = useState(false);
  const [editFormError, setEditFormError] = useState("");

  // Publish Form Modal State
  const [showFormModal, setShowFormModal] = useState(false);
  const [formCycleId, setFormCycleId] = useState("");
  const [formClassId, setFormClassId] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [stages, setStages] = useState<WorkflowStageInput[]>([
    { key: "DOC_CHECK", label: "Document Check", type: "DOCUMENT_CHECK", required: true },
    { key: "INTERVIEW", label: "Interview", type: "INTERVIEW", required: true },
  ]);
  const [fields, setFields] = useState<FormFieldInput[]>([
    { key: "previousSchool", label: "Previous School", type: "TEXT", required: false },
  ]);
  const [requiredDocs, setRequiredDocs] = useState<RequiredDocDraft[]>([]);
  const [editRequiredDocs, setEditRequiredDocs] = useState<RequiredDocDraft[]>([]);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const loadData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    setError("");
    try {
      const [cRes, fRes, aRes, yRes, clRes] = await Promise.all([
        apiFetch<any[]>(`api/v1/admissions/cycles?schoolId=${encodeURIComponent(schoolId)}`),
        apiFetch<any[]>(`api/v1/admissions/forms?schoolId=${encodeURIComponent(schoolId)}`),
        apiFetch<any[]>(`api/v1/admissions/applications?schoolId=${encodeURIComponent(schoolId)}`),
        apiFetch<any[]>(`api/v1/academics/years?schoolId=${encodeURIComponent(schoolId)}`),
        apiFetch<any[]>(`api/v1/academics/classes?schoolId=${encodeURIComponent(schoolId)}`),
      ]);
      setCycles(cRes.data || []);
      setForms(fRes.data || []);
      setApplications(aRes.data || []);
      setYears(yRes.data || []);
      setClasses(clRes.data || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load admissions data.");
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId) return;
    setCycleError("");
    if (!cycleName.trim() || !cycleYearId) {
      setCycleError("Cycle name and academic year are required.");
      return;
    }
    if (cycleOpensAt && cycleClosesAt && new Date(cycleClosesAt) <= new Date(cycleOpensAt)) {
      setCycleError("Closing date must be after opening date.");
      return;
    }
    setCycleSubmitting(true);
    try {
      await apiFetch("api/v1/admissions/cycles", {
        method: "POST",
        body: JSON.stringify({
          schoolId,
          academicYearId: cycleYearId,
          name: cycleName.trim(),
          status: cycleStatus,
          ...(cycleOpensAt ? { opensAt: new Date(cycleOpensAt).toISOString() } : {}),
          ...(cycleClosesAt ? { closesAt: new Date(cycleClosesAt).toISOString() } : {}),
        }),
      });
      setShowCycleModal(false);
      setCycleName("");
      setCycleOpensAt("");
      setCycleClosesAt("");
      await loadData();
    } catch (err: any) {
      setCycleError(err?.message || "Failed to create admission cycle.");
    } finally {
      setCycleSubmitting(false);
    }
  };

  const openEditCycle = (c: any) => {
    setEditCycleError("");
    setEditingCycle(c);
    setEditCycleName(c.name || "");
    setEditCycleStatus(c.status || "OPEN");
    setEditCycleOpensAt(c.opensAt ? String(c.opensAt).slice(0, 10) : "");
    setEditCycleClosesAt(c.closesAt ? String(c.closesAt).slice(0, 10) : "");
  };

  const handleUpdateCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !editingCycle) return;
    setEditCycleError("");
    if (editCycleOpensAt && editCycleClosesAt && new Date(editCycleClosesAt) < new Date(editCycleOpensAt)) {
      setEditCycleError("Closing date must not be before opening date.");
      return;
    }
    setEditCycleSubmitting(true);
    try {
      await apiFetch(`api/v1/admissions/cycles/${editingCycle.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          schoolId,
          name: editCycleName.trim(),
          status: editCycleStatus,
          ...(editCycleOpensAt ? { opensAt: new Date(editCycleOpensAt).toISOString() } : {}),
          ...(editCycleClosesAt ? { closesAt: new Date(editCycleClosesAt).toISOString() } : {}),
        }),
      });
      setEditingCycle(null);
      await loadData();
    } catch (err: any) {
      setEditCycleError(err?.message || "Failed to update admission cycle.");
    } finally {
      setEditCycleSubmitting(false);
    }
  };

  const handlePublishForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId) return;
    setFormError("");
    if (!formCycleId || !formClassId || !formTitle.trim()) {
      setFormError("Cycle, target class, and form title are required.");
      return;
    }
    if (stages.length === 0) {
      setFormError("At least one workflow stage is required.");
      return;
    }
    const docErr = validateRequiredDocs(requiredDocs);
    if (docErr) {
      setFormError(docErr);
      return;
    }
    setFormSubmitting(true);
    try {
      const fieldsSchema = fields
        .filter((f) => f.key.trim() && f.label.trim())
        .map((f) => ({
          key: f.key.trim(),
          label: f.label.trim(),
          type: f.type,
          required: f.required,
          ...(f.type === "SELECT" && f.optionsText
            ? { options: f.optionsText.split(",").map((s) => s.trim()).filter(Boolean) }
            : {}),
        }));

      await apiFetch("api/v1/admissions/forms/publish", {
        method: "POST",
        body: JSON.stringify({
          schoolId,
          cycleId: formCycleId,
          targetClassId: formClassId,
          title: formTitle.trim(),
          ...(formDescription.trim() ? { description: formDescription.trim() } : {}),
          fieldsSchema,
          requiredDocuments: serializeRequiredDocs(requiredDocs),
          workflowStages: stages.map((s) => ({
            key: s.key.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_"),
            label: s.label.trim(),
            type: s.type,
            required: s.required,
          })),
        }),
      });
      setShowFormModal(false);
      setFormTitle("");
      setFormDescription("");
      await loadData();
    } catch (err: any) {
      setFormError(err?.message || "Failed to publish admission form.");
    } finally {
      setFormSubmitting(false);
    }
  };

  const copyPublicLink = (publicToken: string) => {
    const url = `${window.location.origin}/admissions/${publicToken}`;
    navigator.clipboard?.writeText(url);
    setCopiedToken(publicToken);
    setTimeout(() => setCopiedToken(""), 2500);
  };

  const openEditForm = (f: any) => {
    setEditFormError("");
    setEditingForm(f);
    setEditFormTitle(f.title || "");
    setEditFormDescription(f.description || "");
    setEditFormClassId(f.targetClassId || "");
    setEditFormStages(Array.isArray(f.workflowStages) ? f.workflowStages.map((s: any) => ({ ...s, required: Boolean(s.required) })) : []);
    setEditFormFields(
      Array.isArray(f.fieldsSchema)
        ? f.fieldsSchema.map((fld: any) => ({
            ...fld,
            required: Boolean(fld.required),
            optionsText: Array.isArray(fld.options) ? fld.options.join(", ") : "",
          }))
        : []
    );
    setEditRequiredDocs(
      Array.isArray(f.requiredDocuments)
        ? f.requiredDocuments.map((d: any) => ({
            key: d.key || "",
            label: d.label || "",
            required: Boolean(d.required),
            allowedTypes: Array.isArray(d.allowedTypes) ? d.allowedTypes : ["PDF", "JPG", "PNG"],
            maxSizeMb: d.maxSizeBytes ? Math.max(1, Math.round(d.maxSizeBytes / (1024 * 1024))) : 5,
          }))
        : []
    );
  };

  const handleUpdateForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !editingForm) return;
    setEditFormError("");
    if (!editFormTitle.trim() || editFormStages.length === 0) {
      setEditFormError("Form title and at least one workflow stage are required.");
      return;
    }
    const docErr = validateRequiredDocs(editRequiredDocs);
    if (docErr) {
      setEditFormError(docErr);
      return;
    }
    setEditFormSubmitting(true);
    try {
      const fieldsSchema = editFormFields
        .filter((f) => f.key.trim() && f.label.trim())
        .map((f) => ({
          key: f.key.trim(),
          label: f.label.trim(),
          type: f.type,
          required: f.required,
          ...(f.type === "SELECT" && f.optionsText
            ? { options: f.optionsText.split(",").map((s) => s.trim()).filter(Boolean) }
            : {}),
        }));
      await apiFetch(`api/v1/admissions/forms/${editingForm.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          schoolId,
          title: editFormTitle.trim(),
          description: editFormDescription.trim(),
          ...((editingForm._count?.applications || 0) === 0 && editFormClassId ? { targetClassId: editFormClassId } : {}),
          fieldsSchema,
          requiredDocuments: serializeRequiredDocs(editRequiredDocs),
          workflowStages: editFormStages.map((s) => ({
            key: s.key.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_"),
            label: s.label.trim(),
            type: s.type,
            required: s.required,
          })),
        }),
      });
      setEditingForm(null);
      await loadData();
    } catch (err: any) {
      setEditFormError(err?.message || "Failed to update published form.");
    } finally {
      setEditFormSubmitting(false);
    }
  };

  const handleDeactivateForm = async (f: any) => {
    if (!schoolId) return;
    if (!window.confirm(`Deactivate "${f.title}"? New public submissions will be blocked, while existing applications remain intact.`)) {
      return;
    }
    setError("");
    try {
      await apiFetch(`api/v1/admissions/forms/${f.id}`, {
        method: "PATCH",
        body: JSON.stringify({ schoolId, isActive: false }),
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || "Failed to deactivate form.");
    }
  };

  return (
    <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Student Admissions</h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>
            Manage admission cycles, published application forms, workflow stages, and applicant reviews.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setCycleError("");
              if (!cycleYearId && years.length > 0) setCycleYearId(years[0].id);
              setShowCycleModal(true);
            }}
          >
            + Create Admission Cycle
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setFormError("");
              if (!formCycleId && cycles.length > 0) setFormCycleId(cycles[0].id);
              if (!formClassId && classes.length > 0) setFormClassId(classes[0].id);
              setShowFormModal(true);
            }}
          >
            + Publish Admission Form
          </button>
        </div>
      </div>

      {error && <div style={{ color: "#FCA5A5", fontSize: "0.9rem" }}>{error}</div>}
      {loading && <div style={{ color: "var(--text-secondary)" }}>Loading admissions...</div>}

      <section className="glass-panel" style={{ padding: "1.25rem" }}>
        <h2 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: "0.75rem" }}>
          Admission Cycles ({cycles.length})
        </h2>
        {cycles.length === 0 ? (
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>No admission cycles configured.</p>
        ) : (
          <ul style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {cycles.map((c) => (
              <li key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", fontSize: "0.88rem" }}>
                <span>{c.name} ({c.academicYear?.name || "Session"})</span>
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                  <span>{c.status}</span>
                  <button type="button" className="btn-secondary" style={{ padding: "0.25rem 0.6rem", fontSize: "0.78rem" }} onClick={() => openEditCycle(c)}>
                    Edit
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="glass-panel" style={{ padding: "1.25rem" }}>
        <h2 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: "0.75rem" }}>
          Published Forms ({forms.length})
        </h2>
        {forms.length === 0 ? (
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>No published forms yet.</p>
        ) : (
          <ul style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {forms.map((f) => (
              <li key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", fontSize: "0.88rem" }}>
                <span>
                  {f.title} — {f.targetClass?.name}{" "}
                  <strong style={{ color: f.isActive ? "#6EE7B7" : "#FCA5A5", fontSize: "0.78rem" }}>
                    [{f.isActive ? "ACTIVE" : "INACTIVE"}]
                  </strong>
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                  <Link href={`/admissions/${f.publicToken}`} style={{ color: "#93C5FD" }}>
                    /admissions/{f.publicToken}
                  </Link>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "0.25rem 0.6rem", fontSize: "0.78rem" }}
                    onClick={() => copyPublicLink(f.publicToken)}
                  >
                    {copiedToken === f.publicToken ? "Copied!" : "Copy Link"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "0.25rem 0.6rem", fontSize: "0.78rem" }}
                    onClick={() => openEditForm(f)}
                  >
                    Edit
                  </button>
                  {f.isActive && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "0.25rem 0.6rem", fontSize: "0.78rem" }}
                      onClick={() => handleDeactivateForm(f)}
                    >
                      Deactivate
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="glass-panel" style={{ padding: "1.25rem" }}>
        <h2 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: "0.75rem" }}>
          Applications ({applications.length})
        </h2>
        {applications.length === 0 ? (
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>No applications submitted yet.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {applications.map((app) => (
              <div
                key={app.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "0.6rem 0.75rem",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "8px",
                  fontSize: "0.88rem",
                }}
              >
                <div>
                  <strong>{app.applicationRef}</strong> — {app.applicant?.firstName} {app.applicant?.lastName} ({app.publishedForm?.targetClass?.name})
                </div>
                <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
                  <span>{app.status}</span>
                  <Link href={`/dashboard/admissions/${app.id}`} className="btn-secondary" style={{ padding: "0.3rem 0.65rem" }}>
                    Review
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showCycleModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: "1rem" }}>
          <form onSubmit={handleCreateCycle} className="glass-panel" style={{ width: "100%", maxWidth: "480px", padding: "1.5rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
            <h2 style={{ fontSize: "1.15rem", fontWeight: 700 }}>Create Admission Cycle</h2>
            {cycleError && <div style={{ color: "#FCA5A5", fontSize: "0.85rem" }}>{cycleError}</div>}
            <input className="input-field" placeholder="Cycle Name (e.g. 2026/2027 Intake)" value={cycleName} onChange={(e) => setCycleName(e.target.value)} required />
            <select className="input-field" value={cycleYearId} onChange={(e) => setCycleYearId(e.target.value)} required>
              <option value="">Select Academic Year</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
            <select className="input-field" value={cycleStatus} onChange={(e) => setCycleStatus(e.target.value as "DRAFT" | "OPEN")}>
              <option value="OPEN">OPEN</option>
              <option value="DRAFT">DRAFT</option>
            </select>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
              <input className="input-field" type="date" value={cycleOpensAt} onChange={(e) => setCycleOpensAt(e.target.value)} aria-label="Opening Date" />
              <input className="input-field" type="date" value={cycleClosesAt} onChange={(e) => setCycleClosesAt(e.target.value)} aria-label="Closing Date" />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
              <button type="button" className="btn-secondary" onClick={() => setShowCycleModal(false)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={cycleSubmitting}>{cycleSubmitting ? "Creating..." : "Create Cycle"}</button>
            </div>
          </form>
        </div>
      )}

      {editingCycle && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: "1rem" }}>
          <form onSubmit={handleUpdateCycle} className="glass-panel" style={{ width: "100%", maxWidth: "480px", padding: "1.5rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
            <h2 style={{ fontSize: "1.15rem", fontWeight: 700 }}>Edit Admission Cycle</h2>
            {editCycleError && <div style={{ color: "#FCA5A5", fontSize: "0.85rem" }}>{editCycleError}</div>}
            <input className="input-field" placeholder="Cycle Name" value={editCycleName} onChange={(e) => setEditCycleName(e.target.value)} required />
            <select className="input-field" value={editCycleStatus} onChange={(e) => setEditCycleStatus(e.target.value as any)}>
              <option value="OPEN">OPEN</option>
              <option value="DRAFT">DRAFT</option>
              <option value="CLOSED">CLOSED</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </select>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
              <input className="input-field" type="date" value={editCycleOpensAt} onChange={(e) => setEditCycleOpensAt(e.target.value)} aria-label="Opening Date" />
              <input className="input-field" type="date" value={editCycleClosesAt} onChange={(e) => setEditCycleClosesAt(e.target.value)} aria-label="Closing Date" />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
              <button type="button" className="btn-secondary" onClick={() => setEditingCycle(null)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={editCycleSubmitting}>{editCycleSubmitting ? "Saving..." : "Save Changes"}</button>
            </div>
          </form>
        </div>
      )}

      {showFormModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: "1rem", overflowY: "auto" }}>
          <form onSubmit={handlePublishForm} className="glass-panel" style={{ width: "100%", maxWidth: "600px", padding: "1.5rem", display: "flex", flexDirection: "column", gap: "0.85rem", maxHeight: "90vh", overflowY: "auto" }}>
            <h2 style={{ fontSize: "1.15rem", fontWeight: 700 }}>Publish Admission Form</h2>
            {formError && <div style={{ color: "#FCA5A5", fontSize: "0.85rem" }}>{formError}</div>}
            <select className="input-field" value={formCycleId} onChange={(e) => setFormCycleId(e.target.value)} required>
              <option value="">Select Admission Cycle</option>
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.status})</option>
              ))}
            </select>
            <select className="input-field" value={formClassId} onChange={(e) => setFormClassId(e.target.value)} required>
              <option value="">Select Target Class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input className="input-field" placeholder="Form Title" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} required />
            <textarea className="input-field" placeholder="Description (optional)" value={formDescription} onChange={(e) => setFormDescription(e.target.value)} />

            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: "0.88rem" }}>Workflow Stages</strong>
                <button type="button" className="btn-secondary" style={{ padding: "0.2rem 0.5rem", fontSize: "0.78rem" }} onClick={() => setStages([...stages, { key: `STAGE_${stages.length + 1}`, label: "New Stage", type: "CUSTOM", required: true }])}>
                  + Add Stage
                </button>
              </div>
              {stages.map((s, idx) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: "0.4rem" }}>
                  <input className="input-field" placeholder="KEY" value={s.key} onChange={(e) => { const next = [...stages]; next[idx].key = e.target.value; setStages(next); }} required />
                  <input className="input-field" placeholder="Label" value={s.label} onChange={(e) => { const next = [...stages]; next[idx].label = e.target.value; setStages(next); }} required />
                  <select className="input-field" value={s.type} onChange={(e) => { const next = [...stages]; next[idx].type = e.target.value as StageType; setStages(next); }}>
                    <option value="DOCUMENT_CHECK">DOCUMENT_CHECK</option>
                    <option value="INTERVIEW">INTERVIEW</option>
                    <option value="CUSTOM">CUSTOM</option>
                    <option value="EXAM">EXAM (Phase 2)</option>
                  </select>
                  <button type="button" className="btn-secondary" onClick={() => setStages(stages.filter((_, i) => i !== idx))} disabled={stages.length <= 1}>×</button>
                </div>
              ))}
            </div>

            <AutomaticallyIncludedFieldsSection />

            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: "0.88rem" }}>SECTION B: Additional Application Information</strong>
                <button type="button" className="btn-secondary" style={{ padding: "0.2rem 0.5rem", fontSize: "0.78rem" }} onClick={() => setFields([...fields, { key: `field_${fields.length + 1}`, label: "Custom Field", type: "TEXT", required: false }])}>
                  + Add Field
                </button>
              </div>
              <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", margin: 0 }}>
                Add only the extra information your school needs from applicants. Applicant names and guardian contact details are already collected automatically.
              </p>
              {fields.some((f) => isReservedAdmissionField(f.key, f.label)) && (
                <div style={{ color: "#FCD34D", fontSize: "0.8rem" }}>
                  This information is already collected automatically. You do not need to add it again. Choose another field.
                </div>
              )}
              {fields.map((f, idx) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: "0.4rem" }}>
                  <input className="input-field" placeholder="key" value={f.key} onChange={(e) => { const next = [...fields]; next[idx].key = e.target.value; setFields(next); }} />
                  <input className="input-field" placeholder="Label" value={f.label} onChange={(e) => { const next = [...fields]; next[idx].label = e.target.value; setFields(next); }} />
                  <select className="input-field" value={f.type} onChange={(e) => { const next = [...fields]; next[idx].type = e.target.value as FieldType; setFields(next); }}>
                    <option value="TEXT">TEXT</option>
                    <option value="TEXTAREA">TEXTAREA</option>
                    <option value="NUMBER">NUMBER</option>
                    <option value="DATE">DATE</option>
                    <option value="SELECT">SELECT</option>
                    <option value="BOOLEAN">BOOLEAN</option>
                  </select>
                  <button type="button" className="btn-secondary" onClick={() => setFields(fields.filter((_, i) => i !== idx))}>×</button>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: "0.88rem" }}>Required Documents</strong>
                <button type="button" className="btn-secondary" style={{ padding: "0.2rem 0.5rem", fontSize: "0.78rem" }} onClick={() => setRequiredDocs([...requiredDocs, { key: `doc_${requiredDocs.length + 1}`, label: "Supporting Document", required: true, allowedTypes: ["PDF", "JPG", "PNG"], maxSizeMb: 5 }])}>
                  + Add Document
                </button>
              </div>
              {requiredDocs.map((d, idx) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto auto auto", gap: "0.4rem", alignItems: "center" }}>
                  <input className="input-field" placeholder="key" value={d.key} onChange={(e) => { const next = [...requiredDocs]; next[idx].key = e.target.value; setRequiredDocs(next); }} />
                  <input className="input-field" placeholder="Display Label" value={d.label} onChange={(e) => { const next = [...requiredDocs]; next[idx].label = e.target.value; setRequiredDocs(next); }} />
                  <label style={{ fontSize: "0.78rem", display: "flex", gap: "0.25rem", alignItems: "center" }}>
                    <input type="checkbox" checked={d.required} onChange={(e) => { const next = [...requiredDocs]; next[idx].required = e.target.checked; setRequiredDocs(next); }} />
                    Req
                  </label>
                  <input className="input-field" type="number" min={1} max={25} style={{ width: "64px" }} value={d.maxSizeMb} onChange={(e) => { const next = [...requiredDocs]; next[idx].maxSizeMb = Number(e.target.value) || 5; setRequiredDocs(next); }} title="Max MB" />
                  <button type="button" className="btn-secondary" onClick={() => setRequiredDocs(requiredDocs.filter((_, i) => i !== idx))}>×</button>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
              <button type="button" className="btn-secondary" onClick={() => setShowFormModal(false)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={formSubmitting}>{formSubmitting ? "Publishing..." : "Publish Form"}</button>
            </div>
          </form>
        </div>
      )}

      {editingForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: "1rem", overflowY: "auto" }}>
          <form onSubmit={handleUpdateForm} className="glass-panel" style={{ width: "100%", maxWidth: "600px", padding: "1.5rem", display: "flex", flexDirection: "column", gap: "0.85rem", maxHeight: "90vh", overflowY: "auto" }}>
            <h2 style={{ fontSize: "1.15rem", fontWeight: 700 }}>Edit Published Form</h2>
            {editFormError && <div style={{ color: "#FCA5A5", fontSize: "0.85rem" }}>{editFormError}</div>}
            <input className="input-field" placeholder="Form Title" value={editFormTitle} onChange={(e) => setEditFormTitle(e.target.value)} required />
            <textarea className="input-field" placeholder="Description (optional)" value={editFormDescription} onChange={(e) => setEditFormDescription(e.target.value)} />
            <select
              className="input-field"
              value={editFormClassId}
              onChange={(e) => setEditFormClassId(e.target.value)}
              disabled={(editingForm._count?.applications || 0) > 0}
              title={(editingForm._count?.applications || 0) > 0 ? "Target class is locked because applications already exist" : ""}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <strong style={{ fontSize: "0.88rem" }}>Workflow Stages</strong>
              {editFormStages.map((s, idx) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: "0.4rem" }}>
                  <input className="input-field" value={s.key} onChange={(e) => { const next = [...editFormStages]; next[idx].key = e.target.value; setEditFormStages(next); }} required />
                  <input className="input-field" value={s.label} onChange={(e) => { const next = [...editFormStages]; next[idx].label = e.target.value; setEditFormStages(next); }} required />
                  <select className="input-field" value={s.type} onChange={(e) => { const next = [...editFormStages]; next[idx].type = e.target.value as StageType; setEditFormStages(next); }}>
                    <option value="DOCUMENT_CHECK">DOCUMENT_CHECK</option>
                    <option value="INTERVIEW">INTERVIEW</option>
                    <option value="CUSTOM">CUSTOM</option>
                    <option value="EXAM">EXAM (Phase 2)</option>
                  </select>
                  <button type="button" className="btn-secondary" onClick={() => setEditFormStages(editFormStages.filter((_, i) => i !== idx))} disabled={editFormStages.length <= 1}>×</button>
                </div>
              ))}
            </div>
            <AutomaticallyIncludedFieldsSection />

            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <strong style={{ fontSize: "0.88rem" }}>SECTION B: Additional Application Information</strong>
              <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", margin: 0 }}>
                Add only the extra information your school needs from applicants. Applicant names and guardian contact details are already collected automatically.
              </p>
              {editFormFields.some((f) => isReservedAdmissionField(f.key, f.label)) && (
                <div style={{ color: "#FCD34D", fontSize: "0.8rem" }}>
                  This information is already collected automatically. You do not need to add it again. Choose another field.
                </div>
              )}
              {editFormFields.map((f, idx) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: "0.4rem" }}>
                  <input className="input-field" value={f.key} onChange={(e) => { const next = [...editFormFields]; next[idx].key = e.target.value; setEditFormFields(next); }} />
                  <input className="input-field" value={f.label} onChange={(e) => { const next = [...editFormFields]; next[idx].label = e.target.value; setEditFormFields(next); }} />
                  <select className="input-field" value={f.type} onChange={(e) => { const next = [...editFormFields]; next[idx].type = e.target.value as FieldType; setEditFormFields(next); }}>
                    <option value="TEXT">TEXT</option>
                    <option value="TEXTAREA">TEXTAREA</option>
                    <option value="NUMBER">NUMBER</option>
                    <option value="DATE">DATE</option>
                    <option value="SELECT">SELECT</option>
                    <option value="BOOLEAN">BOOLEAN</option>
                  </select>
                  <button type="button" className="btn-secondary" onClick={() => setEditFormFields(editFormFields.filter((_, i) => i !== idx))}>×</button>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: "0.88rem" }}>Required Documents</strong>
                <button type="button" className="btn-secondary" style={{ padding: "0.2rem 0.5rem", fontSize: "0.78rem" }} onClick={() => setEditRequiredDocs([...editRequiredDocs, { key: `doc_${editRequiredDocs.length + 1}`, label: "Supporting Document", required: true, allowedTypes: ["PDF", "JPG", "PNG"], maxSizeMb: 5 }])}>
                  + Add Document
                </button>
              </div>
              {editRequiredDocs.map((d, idx) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto auto auto", gap: "0.4rem", alignItems: "center" }}>
                  <input className="input-field" placeholder="key" value={d.key} onChange={(e) => { const next = [...editRequiredDocs]; next[idx].key = e.target.value; setEditRequiredDocs(next); }} />
                  <input className="input-field" placeholder="Display Label" value={d.label} onChange={(e) => { const next = [...editRequiredDocs]; next[idx].label = e.target.value; setEditRequiredDocs(next); }} />
                  <label style={{ fontSize: "0.78rem", display: "flex", gap: "0.25rem", alignItems: "center" }}>
                    <input type="checkbox" checked={d.required} onChange={(e) => { const next = [...editRequiredDocs]; next[idx].required = e.target.checked; setEditRequiredDocs(next); }} />
                    Req
                  </label>
                  <input className="input-field" type="number" min={1} max={25} style={{ width: "64px" }} value={d.maxSizeMb} onChange={(e) => { const next = [...editRequiredDocs]; next[idx].maxSizeMb = Number(e.target.value) || 5; setEditRequiredDocs(next); }} title="Max MB" />
                  <button type="button" className="btn-secondary" onClick={() => setEditRequiredDocs(editRequiredDocs.filter((_, i) => i !== idx))}>×</button>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
              <button type="button" className="btn-secondary" onClick={() => setEditingForm(null)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={editFormSubmitting}>{editFormSubmitting ? "Saving..." : "Save Form"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
