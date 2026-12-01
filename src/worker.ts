interface Env {
  ASSETS: {
    fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
  };
}

const IMMUTABLE_PREFIXES = ['/assets/', '/sequences/', '/brand/', '/models/', '/projects/'];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const response = await env.ASSETS.fetch(request);
    const { pathname } = new URL(request.url);

    if (response.ok && IMMUTABLE_PREFIXES.some(prefix => pathname.startsWith(prefix))) {
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    return response;
  },
};
