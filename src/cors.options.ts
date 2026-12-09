import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

/**
 * Retry-After-account carries the remaining delay of a blocked login (named
 * `account` limit of the throttler); the browser hides it unless exposed.
 */
export const CORS_OPTIONS: CorsOptions = {
  exposedHeaders: ['Retry-After-account'],
};
