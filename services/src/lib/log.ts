/** One JSON object per line, so CloudWatch Logs Insights can filter by field (course: week 14). */
type Fields = Record<string, unknown>;
const write = (level: 'info' | 'error', msg: string, fields: Fields) =>
  console[level](JSON.stringify({ level, msg, stage: process.env.STAGE, ...fields }));

export const log = {
  info: (msg: string, fields: Fields = {}) => write('info', msg, fields),
  error: (msg: string, error: unknown, fields: Fields = {}) =>
    write('error', msg, { ...fields, error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : String(error) }),
};
