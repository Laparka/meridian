import { useCallback, useMemo, useState } from 'react';
import type { Availability, AvailabilityPatch, TeamTimeSlot, UnavailableSlot } from '../types/calendar.ts';

interface GridModalsResult {
  selectedEntryId: string | null;
  handleSelectionChange: (id: string | null) => void;
  selectedMeeting: UnavailableSlot | null;
  setSelectedMeeting: (slot: UnavailableSlot | null) => void;
  selectedEntry: Availability | null;

  // Editing
  editingEntryId: string | null;
  editingEntry: Availability | null;
  handleEditEntry: (id: string) => void;
  handleCloseEditModal: () => void;
  handleSaveEdit: (id: string, patch: AvailabilityPatch) => void;

  // Delete choice
  deleteChoiceEntry: Availability | null;
  handleRequestDelete: (id: string) => void;
  handleDeleteRecurring: (id: string) => void;
  handleDeleteOccurrence: (id: string, date: string) => void;
  handleCloseDeleteModal: () => void;

  // Schedule meeting
  schedulingSlot: TeamTimeSlot | null;
  handleScheduleZoneClick: (slot: TeamTimeSlot) => void;
  handleCloseScheduleModal: () => void;
}

export function useGridModals(
  availability: Availability[],
  remove: (id: string) => void,
  update: (id: string, patch: AvailabilityPatch) => void,
  createUnavailableSlot: (slot: UnavailableSlot) => Promise<void>,
  highlightSlot: (slot: import('../types/calendar.ts').TimeSlot) => void,
): GridModalsResult {
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selectedMeeting, setSelectedMeeting] = useState<UnavailableSlot | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [deleteChoiceEntry, setDeleteChoiceEntry] = useState<Availability | null>(null);
  const [schedulingSlot, setSchedulingSlot] = useState<TeamTimeSlot | null>(null);

  const selectedEntry = useMemo(
    () => (selectedEntryId ? availability.find((a) => a.id === selectedEntryId) ?? null : null),
    [selectedEntryId, availability],
  );

  const editingEntry = useMemo(
    () => (editingEntryId ? availability.find((a) => a.id === editingEntryId) ?? null : null),
    [editingEntryId, availability],
  );

  const handleSelectionChange = useCallback((id: string | null) => {
    setSelectedEntryId(id);
    if (id) setSelectedMeeting(null);
  }, []);

  const handleEditEntry = useCallback((id: string) => setEditingEntryId(id), []);
  const handleCloseEditModal = useCallback(() => setEditingEntryId(null), []);

  const handleSaveEdit = useCallback(
    (id: string, patch: AvailabilityPatch) => update(id, patch),
    [update],
  );

  const handleRequestDelete = useCallback(
    (id: string) => {
      const entry = availability.find((a) => a.id === id);
      if (!entry) return;
      if (entry.recurrence === 'once') {
        remove(id);
        setSelectedEntryId(null);
      } else {
        setDeleteChoiceEntry(entry);
      }
    },
    [availability, remove],
  );

  const handleDeleteRecurring = useCallback(
    (id: string) => { remove(id); setSelectedEntryId(null); },
    [remove],
  );

  const handleDeleteOccurrence = useCallback(
    (id: string, date: string) => {
      const entry = availability.find((a) => a.id === id);
      if (!entry) return;
      void createUnavailableSlot({
        slotType: 'deleted-occurrence',
        date,
        startMinute: entry.slot.startMinute,
        endMinute: entry.slot.endMinute,
      });
      setSelectedEntryId(null);
    },
    [availability, createUnavailableSlot],
  );

  const handleCloseDeleteModal = useCallback(() => setDeleteChoiceEntry(null), []);

  const handleScheduleZoneClick = useCallback(
    (slot: TeamTimeSlot) => { highlightSlot(slot.slot); setSchedulingSlot(slot); },
    [highlightSlot],
  );

  const handleCloseScheduleModal = useCallback(() => setSchedulingSlot(null), []);

  return {
    selectedEntryId,
    handleSelectionChange,
    selectedMeeting,
    setSelectedMeeting,
    selectedEntry,
    editingEntryId,
    editingEntry,
    handleEditEntry,
    handleCloseEditModal,
    handleSaveEdit,
    deleteChoiceEntry,
    handleRequestDelete,
    handleDeleteRecurring,
    handleDeleteOccurrence,
    handleCloseDeleteModal,
    schedulingSlot,
    handleScheduleZoneClick,
    handleCloseScheduleModal,
  };
}
