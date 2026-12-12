// The terms of use and the privacy policy of this Seam (SEAM-LEGAL, JavaScript only), and the
// operator's page for the three things only the operator knows: who they are, where to write to
// them, and whose law governs. Both texts are a DRAFT, written from what the code does; a lawyer
// has not read them, and each page says so until the operator has. Every sentence about what Seam
// keeps or may do is meant to be true of the code: the permissions are written from the same
// table as the application's manifest (REPOSITORY_APP.plain), so the two cannot drift apart, and
// edge/tests/legal.test.js holds the rest to the storage's tables.

import { html } from "./html.js";
import { base, csrf } from "./pages.js";
import { MERGE_WORDS, MODEL, REPOSITORY_APP } from "./facts.js";
import { PERSON_CHANGES, SIGN_IN_KEEP_DAYS } from "./model.js";

export const DRAFT_OF = "3 December 2026"; // the day this wording was written
// SEAM-JOBS-1, slice 3: "Ask for a change" and its AI provider, true with the operator's AI key and without it.
const AI = MODEL.agents;
const JOB_MOST = `$${(AI.caps.job / 100).toFixed(2)}`;
const NOT_SET = "not set yet";
const MONTHS = Math.round(SIGN_IN_KEEP_DAYS / 30.4); // SEAM-ONBOARD-1: how long the record of sign-ins is kept

const who = (legal) => legal?.name || "the operator of this Seam";

// What the page says first, until the operator has filled in the three things and had it read.
function draftNote(legal) {
  const missing = [!legal?.name && "the operator's legal name", !legal?.contact && "an address to write to", !legal?.law && "the law that governs"].filter(Boolean);
  return html`<p class="sx-note" role="note"><b>Draft of ${DRAFT_OF}.</b> A lawyer has not read this text yet.${missing.length ? html` Still to be filled in by the operator: ${missing.join(", ")}.` : ""}</p>`;
}

const contactLine = (legal) => (legal?.contact ? html`Write to ${who(legal)} at <b>${legal.contact}</b>.` : html`Write to the person or company that gave you access to this Seam. An address to write to is ${NOT_SET}.`);

const permissions = () => html`<ul class="sx-stack-s">${Object.keys(REPOSITORY_APP.permissions).map((scope) => html`<li>${REPOSITORY_APP.plain[scope]}</li>`)}</ul>`;

const links = (other, words) => html`<p class="sx-small"><a href="${other}">${words}</a></p>`;

export function terms(f, c) {
  const host = f.host;
  const legal = c.legal;
  return base(f, c, {
    title: "Terms of use · Seam",
    body: html`<div class="sx-body">
  <div class="sx-head"><p class="sx-eyebrow">Seam</p><h1>Terms of use</h1><p class="sx-lead">What Seam does for you, what you let it do, and what neither side promises. In plain words.</p></div>
  ${draftNote(legal)}
  <div class="sx-section"><h2>1. What Seam is</h2>
  <p>Seam looks at the repositories you connect, every day, for known security problems in what they are built from. It tells you what it found in plain words, and files a finding as an issue in your repository when you ask. Seam is run by ${who(legal)} ("we").</p>
  <p>Seam helps you see problems. It is not a guarantee that a system is secure.</p></div>
  <div class="sx-section"><h2>2. Who may use it</h2>
  <p>You may use Seam if you are an adult who can enter into an agreement, and only for repositories that you administer on ${host} or whose owner has asked you to. You answer for the people you invite to a system.</p></div>
  <div class="sx-section"><h2>3. What you let Seam do</h2>
  <p>When you connect Seam on ${host}, you pick the repositories, and you give Seam's application these permissions for them and no others:</p>
  ${permissions()}
  <p>${REPOSITORY_APP.never}</p>
  <p>You can take this access away at any time on ${host}'s own settings page. Seam then stops looking at once.</p></div>
  <div class="sx-section"><h2>4. What Seam does not promise</h2>
  <ul class="sx-stack-s">
  <li>What Seam finds comes from public advisory databases, published support dates and ${host}'s own alerts. These can be incomplete, late or wrong. A system in which Seam finds nothing is not thereby safe.</li>
  <li>Seam tells you what to do about a problem. When the owner of a system asks, Seam opens a pull request that moves one package to a safer version: one line of requirements.txt, or a lock file and its manifest, worked out by the package manager in a job of Seam's own that runs none of your code. It uses no AI model for that. A person reviews it. ${MERGE_WORDS} You remain responsible for your system.</li>
  <li>When this Seam's operator has switched it on, the owner of a system can also ask for a change in their own words. An AI agent of ${AI.provider} makes the change, and Seam opens it as a pull request. An AI agent can be wrong: Seam checks only which files it changed, not whether the change is right or safe. A person reviews and tests it. ${MERGE_WORDS}</li>
  <li>Seam may be unavailable at times, and a daily look may be late or skipped.</li>
  </ul></div>
  <div class="sx-section"><h2>5. What you agree to</h2>
  <ul class="sx-stack-s">
  <li>To keep your sign-in at ${host} safe: whoever signs in as you acts as you in Seam.</li>
  <li>Not to connect repositories you have no right to connect.</li>
  <li>Not to try to break Seam, flood it, get at other people's systems, or use it to harm anyone.</li>
  <li>To remember that an issue Seam files for you can be read by everyone who can read that repository's issues. In a repository that everyone can read, that is everyone.</li>
  </ul></div>
  <div class="sx-section"><h2>6. AI, and your own accounts</h2>
  <p>Seam's daily look, the issues it files and "Fix this" use no AI model. "Ask for a change" uses an AI model of ${AI.provider}, with the account of this Seam's operator and at the operator's cost, never yours: at most ${JOB_MOST} a change, and each owner may ask for at most ${PERSON_CHANGES} changes in a calendar month. It works only when the operator has switched it on.</p>
  <p>If you choose a check-up that uses AI on a system set up with Seam's setup file, it runs in your own repository's job, with your own account at your AI provider, at your cost and under that provider's terms. Seam never sees that account's key.</p></div>
  <div class="sx-section"><h2>7. Price</h2>
  <p>Seam is free today. If a price is introduced, you are told at least 30 days before it applies to you, and you can stop using Seam before it does.</p></div>
  <div class="sx-section"><h2>8. Your code stays yours</h2>
  <p>You keep every right in your code and your data. We claim none. We do not sell what Seam learns about your systems, show you advertising, or use your code or your findings to train AI models.</p></div>
  <div class="sx-section"><h2>9. Ending</h2>
  <p>You can remove a system from Seam, or take away Seam's access on ${host}, at any time. We may suspend a person or a system that breaks these terms or puts Seam or others at risk, and tell you why. What is deleted when you leave is said in the <a href="/privacy">privacy policy</a>.</p></div>
  <div class="sx-section"><h2>10. Liability</h2>
  <p>Seam is provided as it is. As far as the law allows, we are not liable for loss that follows from relying on what Seam found or did not find, and our total liability to you is limited to what you paid us for Seam in the twelve months before the claim. Nothing here limits a liability that the law does not allow to be limited.</p></div>
  <div class="sx-section"><h2>11. Changes to these terms</h2>
  <p>When these terms change, this page shows the new text and its date. A change that takes something away from you is told to you at least 30 days before it applies.</p></div>
  <div class="sx-section"><h2>12. Law, and how to reach us</h2>
  <p>Governing law: ${legal?.law || NOT_SET}.</p>
  <p>${contactLine(legal)}</p></div>
  ${links("/privacy", "The privacy policy")}
</div>`,
  });
}

export function privacy(f, c) {
  const host = f.host;
  const legal = c.legal;
  return base(f, c, {
    title: "Privacy policy · Seam",
    body: html`<div class="sx-body">
  <div class="sx-head"><p class="sx-eyebrow">Seam</p><h1>Privacy policy</h1><p class="sx-lead">What Seam keeps, what it only reads, who else sees any of it, and how to have it deleted.</p></div>
  ${draftNote(legal)}
  <div class="sx-section"><h2>1. Who is responsible</h2>
  <p>${legal?.name || "The operator of this Seam"} runs this Seam and decides what it does with your data. ${contactLine(legal)}</p></div>
  <div class="sx-section"><h2>2. What Seam keeps about you</h2>
  <ul class="sx-stack-s">
  <li>Your account number and your login name at ${host}, your name there if you gave one, the day you first signed in, the day you last signed in, how many times you signed in, and where you are in the short tour of Seam.</li>
  <li>A record of each sign-in: who signed in, and when, so the operator knows who used this Seam and when. Seam deletes each one after ${MONTHS} months.</li>
  <li>For a refused sign-in, by an account that may not use this Seam: its login name and the time, so the operator sees who tried. Seam deletes it after ${MONTHS} months.</li>
  ${c.contactOptIn && html`<li>Only if you choose to give it: an e-mail address, and when you agreed that the operator of this Seam may write to you about Seam. You can withdraw at any time at /contact; Seam then deletes the address at once. Seam keeps it until then, and uses it for nothing else.</li>`}
  ${c.explain && html`<li>When you press Explain this on a finding: which finding, when, and what the explanation cost, so that Seam can keep each person's monthly limit. Seam also keeps the explanation, which the people of that system can read.</li>`}
  <li>That you are signed in, for up to 14 days after you last used Seam.</li>
  <li>What you did in Seam and when: connecting a system, answering a question, filing an issue, asking for a fix, asking for a change, inviting someone.</li>
  </ul>
  <p>Seam keeps no password, ${c.contactOptIn ? "no e-mail address that you did not give it," : "no e-mail address,"} no payment details, no network address of yours and nothing about your browser. ${host} tells Seam who you are; Seam never sees your password there.</p></div>
  <div class="sx-section"><h2>3. What Seam keeps about a system you connect</h2>
  <ul class="sx-stack-s">
  <li>The repository's name and its main branch, and the number of your installation of Seam's application.</li>
  <li>What Seam found: the name and version of a package, the public advisory about it and its fix, the name of the file that lists it, and when Seam first and last saw it.</li>
  <li>For a password or key that ${host}'s own scanning found in your code: its kind and the file it is in. Never the secret itself: Seam asks ${host} to leave it out.</li>
  ${c.learn && html`<li>When Seam learns the application: the names and paths of the system's files, never its code; the names of its routes, tables, settings and outside services, never the value of a setting; the packages each repository publishes and uses; the first 1,500 characters of each repository's README; the links Seam finds between the repositories; the model of the system that Seam builds from these, with what it cost and who confirmed it and when; and, so that an update reads only the files that changed, the names and line numbers that Seam read in each file, and the date and the commit of its last look at each branch. Seam deletes them when the system is removed. Seam puts the graph in a repository only in a pull request, as the file <code>.seam/graph.json</code>: names, paths and counts, no code. ${MERGE_WORDS}</li>`}
  <li>The number of each issue Seam filed for you, and of each pull request it opened for you, with the package and the two versions it moved (for a group, each package and its two versions), the commit and the branch it recorded for that pull request, and, if an owner or admin merged it from Seam, who approved the merge and when.</li>
  <li>For a change you asked for: the words of your request until the job ends, and then no longer; the numbers of its issue and its pull request; what it cost; what went wrong, in words, if it failed; and the number ${AI.provider} gave the job, until Seam has deleted the job's copy there. If the AI agent changed nothing, Seam keeps what it said, to show you why.</li>
  </ul></div>
  <div class="sx-section"><h2>4. What Seam reads and does not keep</h2>
  <p>To look at a system, Seam reads the list of what it is built from (from ${host}, or from the lock files at the top of the repository) and ${host}'s own alerts. It keeps what it found and drops the rest when the look ends. For a change, Seam reads the files the AI agent wrote, checks them and writes them to your repository; it does not keep them.</p>
  <p><b>Seam never keeps your source code, a lock file, a token, or a secret's value.</b></p></div>
  <div class="sx-section"><h2>5. Systems set up with Seam's setup file</h2>
  <p>A system that was added the earlier way runs Seam's job in its own repository. Seam then also keeps the results that job sends: findings and summaries, which may quote short passages of code as evidence, the questions Seam asked and your answers, and what the work cost. Any AI work in that job goes from your repository to your own AI provider, not through Seam.</p></div>
  <div class="sx-section"><h2>6. Who else receives any of it</h2>
  <ul class="sx-stack-s">
  <li><b>${host}</b>: for signing in, for reading what you gave Seam access to, and for the issues and pull requests you ask Seam to make. An issue is stored at ${host} and can be read by everyone who can read that repository's issues. A fix of a lock file is worked out by a job on ${host}, in a private repository of the operator of this Seam: it reads the lock file and its manifest of your repository, and its log, which names the package and the two versions, stays there as long as ${host} keeps it.</li>
  <li><b>${AI.provider}</b>, the AI provider: only when the owner of a system asks for a change and ticks the box to agree. It receives a copy of that repository's code, the words of the request, and what its AI agent writes, and runs the agent in a sandbox of its own, in the United States. It keeps them until Seam deletes the job's session and its files there: ${AI.caps.keepDays} days after the job ends, or within minutes when the system is removed. Until this Seam's operator switches changes on, Seam sends nothing to ${AI.provider}.</li>
  ${c.explain && html`<li><b>Amazon Bedrock</b>, for a change: before Seam sends a request to the AI provider, it sends the words of the request, and nothing else, to Amazon Nova in AWS's regions in the European Union, to check that the request is safe; when Seam recommends a change, it sends the words of the problem and a draft of the request to Amazon Nova the same way, to check the draft. AWS does not keep these words or use them to train its models.</li>`}
  <li><b>Amazon Web Services (AWS)</b>: hosts Seam and what Seam keeps, with AWS Amplify, in its Europe (Ireland) region. It handles every request, and with it your network address. When the owner of a system asks Seam to host a part of it (Look after it, a beta), Seam sends that part's code to AWS Amplify in Seam's own AWS account, where AWS builds it and serves it to its visitors, and Seam records what it uses each month.</li>
  ${c.learn && c.learnModel && html`<li><b>Amazon Bedrock</b>, for Learn: once for each system that learns, and again when its owner asks for a correction. Seam sends the names and paths of the system's files, never its code, the names of its routes, tables, settings and services, and the first 1,500 characters of each README, and ${c.learnModel} answers from AWS's regions in the European Union with a model of the system. AWS does not keep these words or use them to train its models. Seam keeps only the answer that its files support.</li>`}
  ${c.explain && html`<li><b>Amazon Bedrock</b>, the AI service of AWS: only when the owner of a system presses Explain this on a finding. Seam sends that finding's own words (its title, what it is, why it matters, what to do, where it is and what found it), never the system's code, and ${c.explain} answers from AWS's regions in the European Union. AWS does not keep these words or use them to train its models.</li>`}
  ${c.turnstile && html`<li><b>Cloudflare</b>: only on the sign-in page, its check that you are a person (Turnstile), before the sign-in starts. It sees your network address and your browser for that check, and Seam sends it the check's answer and your network address to confirm it. It receives nothing else of Seam.</li>`}
  <li><b>The open advisory database (OSV)</b>: is told the names and versions of the packages a system uses, to look up known problems. It is told nothing else: no repository's name, no account.</li>
  </ul>
  <p>Nobody else. No advertising, no analytics, no selling of data.</p></div>
  <div class="sx-section"><h2>7. Cookies</h2>
  <p>Seam sets two cookies that it cannot work without: one that keeps you signed in, and one that protects its forms from being sent by another site. ${c.turnstile ? "Cloudflare's check on the sign-in page may keep its own data in your browser for that check. " : ""}None of them follows you anywhere else.</p></div>
  <div class="sx-section"><h2>8. How long, and how to have it deleted</h2>
  <ul class="sx-stack-s">
  <li>When you remove a system in its settings, Seam deletes what it found there, its results, its fixes, its changes and its open questions at once. Of a change, Seam keeps only what it cost, because that counts against this Seam's AI budget, and the number ${AI.provider} gave the job, until Seam has deleted the job's copy there, within minutes. A pull request it opened stays on ${host} until you close it.</li>
  <li>When you take away Seam's access on ${host}, Seam stops looking; what it found before stays until you remove the system.</li>
  <li>Seam keeps a system's name, who its people were and the history of what was done, so that the record of past actions stays true. To have those erased too, or your account, write to us.</li>
  <li>Seam deletes the record of a sign-in, and of a refused sign-in, ${MONTHS} months after it. Your account's row stays while other records point at it; to have it erased, write to us.</li>
  <li>A job's network address is counted for a few minutes, to stop floods, and then forgotten.</li>
  </ul></div>
  <div class="sx-section"><h2>9. How it is kept safe</h2>
  <ul class="sx-stack-s">
  <li>The key of Seam's application is kept encrypted, and is never shown or written to a log.</li>
  <li>For each look, Seam asks ${host} for a pass that works for one repository, for reading only, for one hour, and throws it away afterwards.</li>
  <li>For a fix you ask for, Seam asks ${host} for a pass that works for one repository and may write a branch and a pull request, for one hour, uses it at once, and throws it away. To merge a pull request after an owner or admin presses Yes, put it live, Seam asks for a pass of the same kind, and uses it and throws it away in the same way. For a fix of a lock file, Seam gives its own job a pass for one repository that may read and write its files but not open a pull request, once; the job ends the pass when it is done, and it ends within an hour in any case.</li>
  <li>For a change you ask for, Seam asks ${host} for a pass that works for one repository, for reading only, for one hour, and gives it to the sandbox at ${AI.provider} to copy the code. Nothing in the sandbox can write to your repository: Seam itself writes the change on a branch of its own and opens the pull request, with the pass of a fix. The key of this Seam's operator at ${AI.provider} is kept as a secret of Seam's hosting, and is never shown or written to a log.</li>
  <li>Only a person who administers a repository on ${host} can connect it, and only a system's own people can see what Seam found there.</li>
  </ul></div>
  <div class="sx-section"><h2>10. Your rights</h2>
  <p>You can ask what Seam keeps about you, have it corrected or erased, object to its use, or ask for a copy. Depending on where you live, the law may give you more rights, and the right to complain to your data protection authority. ${contactLine(legal)}</p></div>
  <div class="sx-section"><h2>11. Where it is kept</h2>
  <p>What Seam keeps is stored by Amazon Web Services in its Europe (Ireland) region. Pages reach you through AWS's network of edge locations, which are in many countries.</p></div>
  <div class="sx-section"><h2>12. Children, and changes</h2>
  <p>Seam is not meant for children. When this policy changes, this page shows the new text and its date.</p></div>
  ${links("/terms", "The terms of use")}
</div>`,
  });
}

// The operator's page: the three things the two texts cannot know.
export function operatorLegal(f, c) {
  const legal = c.legal ?? { name: "", contact: "", law: "" };
  return base(f, c, {
    title: "Terms and privacy · Seam",
    body: html`<div class="sx-body">
  <div class="sx-head"><h1>Who you are, in the terms and the privacy policy</h1><p class="sx-lead">Seam's <a href="/terms">terms of use</a> and <a href="/privacy">privacy policy</a> are written from what Seam does. Three things only you know. Until all three are here, both pages say so.</p></div>
  <form method="post" action="/operator/legal" class="sx-form">${csrf(f)}
  <label for="legal-name">Your legal name, or your company's</label><input id="legal-name" name="name" type="text" maxlength="120" value="${legal.name}">
  <label for="legal-contact">Where people write to you: an e-mail address</label><input id="legal-contact" name="contact" type="text" maxlength="200" value="${legal.contact}">
  <label for="legal-law">The law that governs, for example the country your company is in</label><input id="legal-law" name="law" type="text" maxlength="120" value="${legal.law}">
  <div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit">Save</button></div></form>
  <p class="sx-small sx-muted">Both texts are a draft: have a lawyer read them before anyone outside your company uses this Seam.</p>
</div>`,
  });
}
