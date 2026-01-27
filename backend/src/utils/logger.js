import { createLogger, format, transports } from 'winston';

const { combine, timestamp, printf, errors } = format;

const LOG_LEVEL = process.env.LOG_LEVEL || 'info';

// Format logs like: 2025-12-04T12:00:00.000Z [INFO] Message {meta}
const bracketFormat = printf(({ level, message, timestamp, stack, ...meta }) => {
  const upperLevel = (level || '').toUpperCase();
  const metaKeys = Object.keys(meta || {}).filter(k => k !== 'level' && k !== 'message');
  const metaString = metaKeys.length ? ` ${JSON.stringify(meta)}` : '';
  const errStack = stack ? `\n${stack}` : '';
  return `${timestamp} [${upperLevel}] ${message}${metaString}${errStack}`;
});

const logger = createLogger({
  level: LOG_LEVEL,
  format: combine(
    timestamp(),
    errors({ stack: true }),
    bracketFormat
  ),
  // No default service name — keep logs neutral for multi-service environments
  defaultMeta: {},
  transports: [new transports.Console()],
  exitOnError: false,
});

export default logger;
