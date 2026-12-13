interface Env {
  ASSETS: {
    fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
  };
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

const IMMUTABLE_PREFIXES = ['/assets/', '/sequences/', '/brand/', '/models/', '/projects/'];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const response = await env.ASSETS.fetch(request);
    const { pathname } = new URL(request.url);
    const contentType = response.headers.get('content-type') || '';
    const isHtml = contentType.includes('text/html');

    // Never mark pre-rendered HTML routes (such as /projects/) as immutable.
    if (response.ok && !isHtml && IMMUTABLE_PREFIXES.some(prefix => pathname.startsWith(prefix))) {
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    // Bridge Cloudflare runtime env/secrets into HTML responses when build-time
    // Vite variables were not supplied to a preview/branch build.
    const supabaseUrl = env.VITE_SUPABASE_URL?.trim();
    const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
    if (response.ok && isHtml && supabaseUrl && supabaseAnonKey) {
      const html = await response.text();
      const payload = JSON.stringify({
        VITE_SUPABASE_URL: supabaseUrl,
        VITE_SUPABASE_ANON_KEY: supabaseAnonKey,
      }).replace(/</g, '\\u003c');
      const runtimeScript = `<script>window.__CSR_ENV__=${payload};</script>`;
      const injected = html.includes('</head>')
        ? html.replace('</head>', `${runtimeScript}</head>`)
        : `${runtimeScript}${html}`;
      const headers = new Headers(response.headers);
      headers.delete('content-length');
      return new Response(injected, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    return response;
  },
};
