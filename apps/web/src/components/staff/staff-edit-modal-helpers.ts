export interface StaffProfileEditFields {
  email: string;
  phone: string;
  middleName: string;
  designation: string;
  departmentId: string;
}

export interface StaffProfileUpdatePayload {
  designation: string | null;
  departmentId: string | null;
  email?: string;
  phone: string | null;
  middleName: string | null;
}

export function shouldAutoOpenEditModal(
  queryEdit: string | null,
  hasStaff: boolean,
  hasAutoOpened: boolean,
): boolean {
  if (!hasStaff || hasAutoOpened) return false;
  return queryEdit === 'true' || queryEdit === '1';
}

export function buildStaffProfileUpdatePayload(
  fields: StaffProfileEditFields,
): StaffProfileUpdatePayload {
  const payload: StaffProfileUpdatePayload = {
    designation: fields.designation.trim() ? fields.designation.trim() : null,
    departmentId: fields.departmentId.trim() ? fields.departmentId.trim() : null,
    phone: fields.phone.trim() ? fields.phone.trim() : null,
    middleName: fields.middleName.trim() ? fields.middleName.trim() : null,
  };

  if (fields.email.trim()) {
    payload.email = fields.email.trim().toLowerCase();
  }

  return payload;
}

export interface ExecuteStaffProfileUpdateParams<TStaff> {
  isSubmitting: boolean;
  setIsSubmitting: (value: boolean) => void;
  setModalError: (value: string | null) => void;
  setStaff: (value: TStaff) => void;
  setMessage: (value: string | null) => void;
  setIsEditModalOpen: (value: boolean) => void;
  patchProfile: (payload: StaffProfileUpdatePayload) => Promise<{ data?: TStaff | null }>;
  refreshProfile: () => Promise<void>;
  fields: StaffProfileEditFields;
}

export async function executeStaffProfileUpdate<TStaff>({
  isSubmitting,
  setIsSubmitting,
  setModalError,
  setStaff,
  setMessage,
  setIsEditModalOpen,
  patchProfile,
  refreshProfile,
  fields,
}: ExecuteStaffProfileUpdateParams<TStaff>): Promise<boolean> {
  if (isSubmitting) return false;
  setIsSubmitting(true);
  setModalError(null);

  try {
    const payload = buildStaffProfileUpdatePayload(fields);
    const res = await patchProfile(payload);

    if (res.data) {
      setStaff(res.data);
      setMessage('Staff profile updated successfully');
      setIsEditModalOpen(false);
      await refreshProfile();
      return true;
    }

    setModalError('Failed to update profile');
    return false;
  } catch (err: any) {
    setModalError(err?.message || 'Failed to update profile');
    return false;
  } finally {
    setIsSubmitting(false);
  }
}
