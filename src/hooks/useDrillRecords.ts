import { useCallback, useEffect, useState } from 'react';
import {
  DRILL_RECORDS_KEY,
  loadDrillRecords,
  recordDrillSession,
  saveDrillRecords,
  updateDrillBestCombo,
  type DrillRecordsData,
  type DrillSessionHistoryEntry,
  type RecordDrillSessionResult,
} from '../utils/drillRecords';

export function useDrillRecords() {
  const [records, setRecords] = useState<DrillRecordsData>(loadDrillRecords);

  // Sync across tabs
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === DRILL_RECORDS_KEY) {
        setRecords(loadDrillRecords());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const recordSession = useCallback(
    (entry: DrillSessionHistoryEntry): RecordDrillSessionResult => {
      const current = loadDrillRecords();
      const result = recordDrillSession(current, entry);
      saveDrillRecords(result.next);
      setRecords(result.next);
      return result;
    },
    [],
  );

  const updateBestCombo = useCallback((combo: number) => {
    setRecords((prev) => {
      const next = updateDrillBestCombo(prev, combo);
      if (next !== prev) {
        saveDrillRecords(next);
      }
      return next;
    });
  }, []);

  return { records, recordSession, updateBestCombo };
}
