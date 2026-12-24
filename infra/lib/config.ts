/** Everything that differs between environments is here, so a difference is always a decision. */
export type Stage = 'dev' | 'prod';
export type Settings = { stage: Stage; keepData: boolean; pointInTimeRecovery: boolean; logDays: 7 | 30; requestsPerSecond: number; localLogin: boolean };

export const settings: Record<Stage, Settings> = {
  dev:  { stage: 'dev',  keepData: false, pointInTimeRecovery: false, logDays: 7,  requestsPerSecond: 10, localLogin: true },
  // Point-in-time recovery is billed by table size: about a cent a month for a small table.
  prod: { stage: 'prod', keepData: true,  pointInTimeRecovery: true,  logDays: 30, requestsPerSecond: 50, localLogin: false },
};
