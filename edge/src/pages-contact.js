// SEAM-AMPLIFY-1: e-mail from the operator, by consent only (SEAM_CONTACT_OPT_IN=1). A person may give
// an e-mail address and agree that the operator of this Seam writes to them about Seam; they may
// withdraw at any time, and Seam then deletes the address. Nothing is asked of the Git host for it.

import { html } from "./html.js";

export const CONTACT_WORDS = "If you agree, the operator of this Seam may e-mail you about Seam: what is new, and now and then a question about how it works for you. Never advertising for others. You can withdraw at any time, and Seam then deletes your address.";
export const CONSENT_LABEL = "I agree that the operator of this Seam may e-mail me about Seam.";

const csrf = (f) => html`<input type="hidden" name="csrfmiddlewaretoken" value="${f.csrf()}">`;

// The address a person gives: trimmed, one @, a dot after it, no spaces, at most 254 characters.
export function contactAddress(text) {
  const value = String(text ?? "").trim();
  return value.length <= 254 && /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/.test(value) ? value : null;
}

// The card on Your systems, once, until the person saves or says no.
export function contactCard(f) {
  return html`<section class="sx-panel sx-note" aria-labelledby="sx-contact-title"><h2 id="sx-contact-title">May we e-mail you about Seam?</h2>
<p class="sx-small">Optional. ${CONTACT_WORDS}</p>
<form method="post" action="/contact" class="sx-form">${csrf(f)}<input type="hidden" name="from" value="systems">
<label for="sx-contact-email">Your e-mail address</label><input id="sx-contact-email" type="text" name="email" inputmode="email" autocomplete="email" maxlength="254">
<p><input id="sx-contact-yes" type="checkbox" name="consent" value="yes"> <label for="sx-contact-yes">${CONSENT_LABEL}</label></p>
<div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit" name="do" value="save">Save</button><button class="sx-btn" type="submit" name="do" value="skip">No, thanks</button></div></form></section>
`;
}

// /contact: what the person agreed to, and the way to change or withdraw it.
export function contactBody(f, c) {
  const agreed = c.email !== "" && c.consent !== null;
  return html`<main class="sx-body">
  <div class="sx-head"><h1>E-mail from Seam</h1><p class="sx-lead">${CONTACT_WORDS}</p></div>
  ${c.problem && html`<p class="sx-note" role="alert">${c.problem}</p>`}
  ${
    agreed
      ? html`<p>You agreed on ${c.since} that the operator may e-mail you at <b>${c.email}</b>.</p>
  <form method="post" action="/contact">${csrf(f)}<div class="sx-actions"><button class="sx-btn" type="submit" name="do" value="withdraw">Withdraw, and delete my address</button></div></form>`
      : html`<form method="post" action="/contact" class="sx-form">${csrf(f)}
  <label for="sx-contact-email">Your e-mail address</label><input id="sx-contact-email" type="text" name="email" inputmode="email" autocomplete="email" maxlength="254">
  <p><input id="sx-contact-yes" type="checkbox" name="consent" value="yes"> <label for="sx-contact-yes">${CONSENT_LABEL}</label></p>
  <div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit" name="do" value="save">Save</button></div></form>`
  }
  <p class="sx-small sx-muted">The <a href="/privacy">privacy policy</a> says what Seam keeps and for how long.</p>
</main>`;
}
