// The Protect swap as a Solana Action (Blink). Browser visitors open it through dial.to's interstitial, which needs a
// public HTTPS origin it can reach; on a local server there is no Blink link, only the route for wallet clients.
export const ACTION_PATH = '/api/actions/protect';
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/;

/** The dial.to link for this origin's Blink, or null on plain HTTP and local hosts. */
export function blinkUrl(location) {
  return location?.protocol === 'https:' && !LOCAL.test(location.hostname)
    ? `https://dial.to/?action=${encodeURIComponent(`solana-action:${location.origin}${ACTION_PATH}`)}` : null;
}
