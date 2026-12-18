import type { Services } from './container.js';
import { Router } from './http/router.js';
import { registerOrganizerRoutes } from './routes/organizer.routes.js';
import { registerPublicRoutes } from './routes/public.routes.js';

export function buildRouter(services: Services): Router {
  const router = new Router();
  registerPublicRoutes(router, services);
  registerOrganizerRoutes(router, services);
  return router;
}
