/**
 * Logger configuration and initialization using Winston.
 * Provides structured logging with timestamps and stack traces.
 * Format: YYYY-MM-DDTHH:mm:ss.SSSZ [LEVEL] message {metadata}
 */

import { createLogger, format, transports } from 'winston';

const { combine, timestamp, printf, errors } = format;

const LOG_LEVEL = process.env.LOG_LEVEL || 'info';

/**
 * Custom log format that outputs logs in the format:
 * 2025-12-04T12:00:00.000Z [INFO] Message {meta}
 * Includes stack traces for error level logs.
 */
const bracketFormat = printf(({ level, message, timestamp, stack, ...meta }) => {
  const upperLevel = (level || '').toUpperCase();
  const metaKeys = Object.keys(meta || {}).filter(
    k => k !== 'level' && k !== 'message',
  );
  const metaString = metaKeys.length ? ` ${JSON.stringify(meta)}` : '';
  const errStack = stack ? `\n${stack}` : '';
  return `${timestamp} [${upperLevel}] ${message}${metaString}${errStack}`;
});

// Create logger instance with Winston configuration
const logger = createLogger({
  level: LOG_LEVEL,
  format: combine(
    timestamp(),
    errors({ stack: true }),
    bracketFormat,
  ),
  // Keep logs neutral for multi-service environments without a service name
  defaultMeta: {},
  transports: [new transports.Console()],
  exitOnError: false,
});

export default logger;
