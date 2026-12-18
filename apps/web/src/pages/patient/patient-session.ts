import { useAuth } from '../../auth/useAuth';

export function usePatientUserId(): number {
  return Number(useAuth().user?.user_id);
}

export function recordIdFromPath(value: string | undefined): number | undefined {
  if (!value || !/^[1-9]\d*$/.test(value)) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : undefined;
}
