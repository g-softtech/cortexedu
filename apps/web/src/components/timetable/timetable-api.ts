/**
 * SchoolOS v2 — Timetable API Client
 * Wraps all Stage 2 NestJS Timetable Endpoints via apiFetch
 */

import { apiFetch } from '@/lib/api-client';
import {
  ClassroomVenueItem,
  BellScheduleItem,
  TimetableActivityTypeItem,
  TimetableScheduleItem,
  TimetableAllocationEntryItem,
  ConflictAnalysisResult,
  GenerationSummaryResult,
  PublishedTimetableViewResult,
  VenueType,
  VenueStatus,
  DayOfWeek,
  PeriodSlotType,
  TimetableScheduleStatus,
} from './timetable-types';

export const timetableApi = {
  // ---------------------------------------------------------------------------
  // CLASSROOM VENUES
  // ---------------------------------------------------------------------------
  async getVenues(
    schoolId: string,
    params?: { campusId?: string; type?: VenueType; status?: VenueStatus }
  ): Promise<ClassroomVenueItem[]> {
    const query = new URLSearchParams({ schoolId });
    if (params?.campusId) query.set('campusId', params.campusId);
    if (params?.type) query.set('type', params.type);
    if (params?.status) query.set('status', params.status);

    const res: any = await apiFetch<any>(`/api/v1/timetable/venues?${query.toString()}`);
    return Array.isArray(res) ? res : res?.data || [];
  },

  async createVenue(
    schoolId: string,
    data: {
      campusId: string;
      name: string;
      code?: string;
      type: VenueType;
      capacity?: number;
      status?: VenueStatus;
    }
  ): Promise<ClassroomVenueItem> {
    const res: any = await apiFetch<any>(`/api/v1/timetable/venues?schoolId=${schoolId}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return (res?.id ? res : res?.data) as ClassroomVenueItem;
  },

  async updateVenue(
    schoolId: string,
    venueId: string,
    data: Partial<{
      name: string;
      code?: string;
      type: VenueType;
      capacity?: number;
      status: VenueStatus;
    }>
  ): Promise<ClassroomVenueItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/venues/${venueId}?schoolId=${schoolId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
    return (res?.id ? res : res?.data) as ClassroomVenueItem;
  },

  async deleteVenue(schoolId: string, venueId: string): Promise<{ success: boolean }> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/venues/${venueId}?schoolId=${schoolId}`,
      {
        method: 'DELETE',
      }
    );
    return res?.data ?? res;
  },

  // ---------------------------------------------------------------------------
  // SCHOOL TIMETABLE ACTIVITY TYPES
  // ---------------------------------------------------------------------------
  async getActivityTypes(
    schoolId: string,
    includeInactive = false
  ): Promise<TimetableActivityTypeItem[]> {
    const query = new URLSearchParams({ schoolId });
    if (includeInactive) query.set('includeInactive', 'true');
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/activity-types?${query.toString()}`
    );
    return Array.isArray(res) ? res : res?.data || [];
  },

  async createActivityType(
    schoolId: string,
    data: { name: string; baseSlotType: PeriodSlotType }
  ): Promise<TimetableActivityTypeItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/activity-types?schoolId=${schoolId}`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
    return (res?.id ? res : res?.data) as TimetableActivityTypeItem;
  },

  async deactivateActivityType(
    schoolId: string,
    activityTypeId: string
  ): Promise<{ success: boolean }> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/activity-types/${activityTypeId}?schoolId=${schoolId}`,
      {
        method: 'DELETE',
      }
    );
    return res?.data ?? res;
  },

  // ---------------------------------------------------------------------------
  // BELL SCHEDULES & SLOTS
  // ---------------------------------------------------------------------------
  async getBellSchedules(
    schoolId: string,
    params?: { academicYearId?: string; campusId?: string }
  ): Promise<BellScheduleItem[]> {
    const query = new URLSearchParams({ schoolId });
    if (params?.academicYearId) query.set('academicYearId', params.academicYearId);
    if (params?.campusId) query.set('campusId', params.campusId);

    const res: any = await apiFetch<any>(
      `/api/v1/timetable/bell-schedules?${query.toString()}`
    );
    return Array.isArray(res) ? res : res?.data || [];
  },

  async getBellScheduleById(schoolId: string, id: string): Promise<BellScheduleItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/bell-schedules/${id}?schoolId=${schoolId}`
    );
    return (res?.id ? res : res?.data) as BellScheduleItem;
  },

  async createBellSchedule(
    schoolId: string,
    data: {
      academicYearId: string;
      campusId?: string;
      name: string;
      description?: string;
      isDefault?: boolean;
      slots: Array<{
        name: string;
        periodOrder: number;
        slotType?: PeriodSlotType;
        activityTypeId?: string | null;
        dayOfWeek?: DayOfWeek;
        startTime: string;
        endTime: string;
      }>;
    }
  ): Promise<BellScheduleItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/bell-schedules?schoolId=${schoolId}`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
    return (res?.id ? res : res?.data) as BellScheduleItem;
  },

  async updateBellSchedule(
    schoolId: string,
    id: string,
    data: { name?: string; description?: string; isDefault?: boolean }
  ): Promise<BellScheduleItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/bell-schedules/${id}?schoolId=${schoolId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
    return (res?.id ? res : res?.data) as BellScheduleItem;
  },

  async deleteBellSchedule(schoolId: string, id: string): Promise<{ success: boolean }> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/bell-schedules/${id}?schoolId=${schoolId}`,
      {
        method: 'DELETE',
      }
    );
    return res?.data ?? res;
  },

  // ---------------------------------------------------------------------------
  // TIMETABLE SCHEDULES (LIFECYCLE)
  // ---------------------------------------------------------------------------
  async getSchedules(
    schoolId: string,
    params?: {
      academicYearId?: string;
      academicTermId?: string;
      campusId?: string;
      status?: TimetableScheduleStatus;
    }
  ): Promise<TimetableScheduleItem[]> {
    const query = new URLSearchParams({ schoolId });
    if (params?.academicYearId) query.set('academicYearId', params.academicYearId);
    if (params?.academicTermId) query.set('academicTermId', params.academicTermId);
    if (params?.campusId) query.set('campusId', params.campusId);
    if (params?.status) query.set('status', params.status);

    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules?${query.toString()}`
    );
    return Array.isArray(res) ? res : res?.data || [];
  },

  async getScheduleById(schoolId: string, id: string): Promise<TimetableScheduleItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${id}?schoolId=${schoolId}`
    );
    return (res?.id ? res : res?.data) as TimetableScheduleItem;
  },

  async createSchedule(
    schoolId: string,
    data: {
      academicYearId: string;
      academicTermId: string;
      campusId?: string;
      bellScheduleId: string;
      name: string;
      description?: string;
    }
  ): Promise<TimetableScheduleItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules?schoolId=${schoolId}`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
    return (res?.id ? res : res?.data) as TimetableScheduleItem;
  },

  async updateSchedule(
    schoolId: string,
    id: string,
    data: { name?: string; description?: string; bellScheduleId?: string }
  ): Promise<TimetableScheduleItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${id}?schoolId=${schoolId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
    return (res?.id ? res : res?.data) as TimetableScheduleItem;
  },

  async deleteSchedule(schoolId: string, id: string): Promise<{ success: boolean }> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${id}?schoolId=${schoolId}`,
      {
        method: 'DELETE',
      }
    );
    return res?.data ?? res;
  },

  // ---------------------------------------------------------------------------
  // ALLOCATION GRID ENTRIES
  // ---------------------------------------------------------------------------
  async getEntries(
    schoolId: string,
    scheduleId: string,
    params?: {
      classId?: string;
      classArmId?: string;
      subjectId?: string;
      staffProfileId?: string;
      venueId?: string;
      dayOfWeek?: DayOfWeek;
    }
  ): Promise<TimetableAllocationEntryItem[]> {
    const query = new URLSearchParams({ schoolId });
    if (params?.classId) query.set('classId', params.classId);
    if (params?.classArmId) query.set('classArmId', params.classArmId);
    if (params?.subjectId) query.set('subjectId', params.subjectId);
    if (params?.staffProfileId) query.set('staffProfileId', params.staffProfileId);
    if (params?.venueId) query.set('venueId', params.venueId);
    if (params?.dayOfWeek) query.set('dayOfWeek', params.dayOfWeek);

    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${scheduleId}/entries?${query.toString()}`
    );
    return Array.isArray(res) ? res : res?.data || [];
  },

  async createEntry(
    schoolId: string,
    scheduleId: string,
    data: {
      classId: string;
      classArmId?: string | null;
      subjectId: string;
      staffProfileId?: string | null;
      venueId?: string | null;
      periodSlotId: string;
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
    }
  ): Promise<TimetableAllocationEntryItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${scheduleId}/entries?schoolId=${schoolId}`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
    return (res?.id ? res : res?.data) as TimetableAllocationEntryItem;
  },

  async batchCreateEntries(
    schoolId: string,
    scheduleId: string,
    entries: Array<{
      classId: string;
      classArmId?: string | null;
      subjectId: string;
      staffProfileId?: string | null;
      venueId?: string | null;
      periodSlotId: string;
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
    }>
  ): Promise<{ count: number; success: boolean }> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${scheduleId}/entries/batch?schoolId=${schoolId}`,
      {
        method: 'POST',
        body: JSON.stringify({ entries }),
      }
    );
    return res?.data ?? res;
  },

  async updateEntry(
    schoolId: string,
    scheduleId: string,
    entryId: string,
    data: Partial<{
      classId: string;
      classArmId: string | null;
      subjectId: string;
      staffProfileId: string | null;
      venueId: string | null;
      periodSlotId: string;
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
    }>
  ): Promise<TimetableAllocationEntryItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${scheduleId}/entries/${entryId}?schoolId=${schoolId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
    return (res?.id ? res : res?.data) as TimetableAllocationEntryItem;
  },

  async deleteEntry(
    schoolId: string,
    scheduleId: string,
    entryId: string
  ): Promise<{ success: boolean }> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${scheduleId}/entries/${entryId}?schoolId=${schoolId}`,
      {
        method: 'DELETE',
      }
    );
    return res?.data ?? res;
  },

  // ---------------------------------------------------------------------------
  // CONFLICT DETECTION & GENERATION
  // ---------------------------------------------------------------------------
  async analyzeConflicts(schoolId: string, scheduleId: string): Promise<ConflictAnalysisResult> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${scheduleId}/conflicts?schoolId=${schoolId}`,
      {
        method: 'POST',
      }
    );
    return (res?.scheduleId ? res : res?.data) as ConflictAnalysisResult;
  },

  async generateTimetable(
    schoolId: string,
    scheduleId: string,
    options?: {
      classIds?: string[];
      preserveExistingEntries?: boolean;
      defaultVenueId?: string;
      enforceCurriculumWorkload?: boolean;
    }
  ): Promise<GenerationSummaryResult> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${scheduleId}/generate?schoolId=${schoolId}`,
      {
        method: 'POST',
        body: JSON.stringify(options || {}),
      }
    );
    return (res?.scheduleId ? res : res?.data) as GenerationSummaryResult;
  },

  // ---------------------------------------------------------------------------
  // PUBLISHING & ARCHIVING (DATABASE PROCEDURES)
  // ---------------------------------------------------------------------------
  async publishSchedule(
    schoolId: string,
    scheduleId: string,
    expectedPredecessorId?: string | null
  ): Promise<TimetableScheduleItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${scheduleId}/publish?schoolId=${schoolId}`,
      {
        method: 'POST',
        body: JSON.stringify({ expectedPredecessorId: expectedPredecessorId || undefined }),
      }
    );
    return (res?.id ? res : res?.data) as TimetableScheduleItem;
  },

  async archiveSchedule(schoolId: string, scheduleId: string): Promise<TimetableScheduleItem> {
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/schedules/${scheduleId}/archive?schoolId=${schoolId}`,
      {
        method: 'POST',
      }
    );
    return (res?.id ? res : res?.data) as TimetableScheduleItem;
  },

  // ---------------------------------------------------------------------------
  // PUBLISHED TIMETABLE VIEWS
  // ---------------------------------------------------------------------------
  async getClassView(
    schoolId: string,
    classId: string,
    academicTermId: string,
    classArmId?: string
  ): Promise<PublishedTimetableViewResult> {
    const query = new URLSearchParams({ schoolId, academicTermId });
    if (classArmId) query.set('classArmId', classArmId);

    const res: any = await apiFetch<any>(
      `/api/v1/timetable/view/class/${classId}?${query.toString()}`
    );
    return (res?.schedule ? res : res?.data) as PublishedTimetableViewResult;
  },

  async getTeacherView(
    schoolId: string,
    staffProfileId: string,
    academicTermId: string
  ): Promise<PublishedTimetableViewResult> {
    const query = new URLSearchParams({ schoolId, academicTermId });
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/view/teacher/${staffProfileId}?${query.toString()}`
    );
    return (res?.schedule ? res : res?.data) as PublishedTimetableViewResult;
  },

  async getVenueView(
    schoolId: string,
    venueId: string,
    academicTermId: string
  ): Promise<PublishedTimetableViewResult> {
    const query = new URLSearchParams({ schoolId, academicTermId });
    const res: any = await apiFetch<any>(
      `/api/v1/timetable/view/venue/${venueId}?${query.toString()}`
    );
    return (res?.schedule ? res : res?.data) as PublishedTimetableViewResult;
  },
};
