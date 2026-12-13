import { handleNetlifyRequest } from '../../apps/api/dist/netlify-bundle.mjs';

export default async (request) => handleNetlifyRequest(request);

export const config = {
  path: ['/api/*', '/health'],
};
