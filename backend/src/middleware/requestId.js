import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger.js';

/**
 * This function attaches a unique request id
 * @param req - incoming HTTP request object.
 * @param res - outgoing HTTP response object.
 * @param next - Express next middleware function.
 * @author - Ethan Williamson (logic and inline comments) and Elizabeth Hickmott (jsdocs)
 */
export default function requestIdMiddleware(req, res, next) {
  const id = req.headers['x-request-id'] || uuidv4();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);

  // attach a child logger that includes requestId for all logs on this request
  req.log = logger.child({ requestId: id });

  // log request start
  req.log.info('incoming request', { method: req.method, url: req.originalUrl });

  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    req.log.info('request completed', { statusCode: res.statusCode, duration });
  });

  next();
}
