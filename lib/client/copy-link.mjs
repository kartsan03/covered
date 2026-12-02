/** Return a visible fallback when clipboard access is missing or denied. */
export async function copyCheckLink(path, { origin, clipboard }) {
  const url = new URL(path, origin).href;
  try {
    await clipboard.writeText(url);
    return { status: 'copied', url };
  } catch {
    return { status: 'manual', url };
  }
}
