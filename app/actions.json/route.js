import { actionJson, actionOptions } from '../../lib/server/action-headers.mjs';

export function GET() {
  return actionJson({ rules: [{ pathPattern: '/api/actions/**', apiPath: '/api/actions/**' }] });
}
export const OPTIONS = actionOptions;
