/**
 * confirm.js
 * Ask the person, not the model, before something is overwritten or deleted.
 *
 * This used to be a tool argument, confirmDestructive: true, which the model
 * set itself - and the refusal explained how. A document that talks the model
 * into an export talks it into the argument too. The question now goes to the
 * user through MCP elicitation, a dialog the client shows and the model
 * cannot answer.
 *
 * A client without elicitation has nobody to ask, so the operation is refused
 * (fail-closed). Whoever configures the server can accept that risk with
 * INDESIGN_ALLOW_UNCONFIRMED=1; the refusal does not name the variable,
 * because the refusal is read by the model.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

/** How long a dialog may stay open. Afterwards the operation is refused. */
export const CONFIRM_TIMEOUT_MS = 5 * 60 * 1000;

const callSignal = new AsyncLocalStorage();

/** Run fn with the abort signal of the current tool call. */
export function withCallSignal(signal, fn) {
  return callSignal.run(signal, fn);
}

/**
 * Text for the dialog. File names come from the model: control, format and
 * bidirectional characters could fake extra lines or reverse an extension,
 * and a very long name could push the rest out of view.
 */
export function displayText(value, max = 400) {
  const clean = String(value ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?');
  if (clean.length <= max) return clean;
  const half = Math.floor(max / 2);
  return `${clean.slice(0, half)} [${clean.length - 2 * half} characters left out] ${clean.slice(-half)}`;
}

/** Only the exact value "1" opts out, as with INDESIGN_ALLOW_ARBITRARY_CODE. */
function unconfirmedAllowed() {
  return process.env.INDESIGN_ALLOW_UNCONFIRMED === '1';
}

/**
 * Resolve if the user agreed, throw in every other case.
 *
 * @param server    the SDK Server instance of this connection
 * @param operation what will happen, e.g. "Export PDF"
 * @param target    what it happens to; may contain caller input
 * @param effect    the consequence, a fixed text from this repository
 */
export async function confirmWithUser(server, { operation, target, effect }) {
  if (!server.getClientCapabilities()?.elicitation?.form) {
    if (unconfirmedAllowed()) return;
    throw new Error(
      `${operation} was not carried out. It needs a confirmation from the user, and this ` +
      'client cannot show one. Do not try to reach the same result another way: tell the ' +
      'user, who can do it in InDesign or read "Confirming destructive operations" in the ' +
      'README of this server.'
    );
  }

  const signal = callSignal.getStore();
  let answer;
  try {
    answer = await server.elicitInput({
      mode: 'form',
      message: `${operation}: ${displayText(target)}. ${effect} Continue?`,
      // No fields: accepting is the answer, as the specification describes for
      // an approval.
      requestedSchema: { type: 'object', properties: {} },
    }, { timeout: CONFIRM_TIMEOUT_MS, signal });
  } catch (e) {
    throw new Error(`${operation} was not carried out: no answer to the confirmation (${e.message}).`);
  }
  if (answer.action === 'accept' && !signal?.aborted) return;
  throw new Error(
    `${operation} was not carried out: the user ` +
    `${answer.action === 'decline' ? 'declined' : 'did not confirm'}. ` +
    'Do not try again unless the user asks for it.'
  );
}
