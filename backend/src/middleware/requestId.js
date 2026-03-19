// For generating unique request IDs
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger.js';

/**
 * Middleware that attaches a unique request ID to each request.
 * Generates or extracts request ID and attaches it to the response headers and request logger.
 * @param {Object} req - Incoming HTTP request object
 * @param {Object} res - Outgoing HTTP response object
 * @param {Function} next - Express next middleware function
 * @returns {void}
 * @author Ethan Williamson
 */
export default function requestIdMiddleware(req, res, next) {
  // Use existing request ID header or generate a new one
  const id = req.headers['x-request-id'] || uuidv4();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);

  // Attach a child logger that includes requestId for all logs on this request
  req.log = logger.child({ requestId: id });

  // Log request start with method and URL
  req.log.info('incoming request', { method: req.method, url: req.originalUrl });

  const start = Date.now();
  // Log request completion with status code and duration
  res.on('finish', () => {
    const duration = Date.now() - start;
    req.log.info('request completed', { statusCode: res.statusCode, duration });
  });

  next();
}
