export const prerender = true;

const PAGES = ['/', '/battleships', '/dots-and-boxes', '/about'];

export function GET() {
  const urls = PAGES.map((path) => `<url><loc>https://napkin.peng.ly${path}</loc></url>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`;
  return new Response(xml, { headers: { 'content-type': 'application/xml' } });
}
