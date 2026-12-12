// Vercel's CDN keeps the home page and the worked example for 5 minutes, then serves the stale copy for up to 10 more
// while it refreshes, so repeat visits and crawlers do not run a function. Both pages read only ?s= and data built into
// the deployment; the query string is part of the cache key and each deployment has its own cache, so nobody gets
// another example or an older build. A plain Cache-Control here would lose to the no-store the page function returns;
// Vercel-CDN-Cache-Control is read by Vercel's CDN only and never reaches the browser. /check and /api stay uncached.
const cdn = [{ key: 'Vercel-CDN-Cache-Control', value: 'max-age=300, stale-while-revalidate=600' }];

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return ['/', '/example'].map(source => ({ source, headers: cdn }));
  },
};

export default nextConfig;
