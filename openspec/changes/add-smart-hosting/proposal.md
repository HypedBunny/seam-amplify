# Proposal: smart hosting in "Look after it" (SEAM-HOST-2)

## Why

AJ, 12 Dec 2026: "Host your app through Amplify is not working." He tried a simple React app, and Seam said it had
no package.json. The provisioning works, but Seam does not work out by itself whether an app can run on Amplify and
how. The user is not technical, so Seam must do that work.

The cause (production rows 2 and 3): Seam looked for the app only at the top of the repository. One React app is a
built site in `public/` (its `wrangler.jsonc` names that folder). The other is a monorepo whose website is
`packages/frontend`. Seam said "no package.json" and "does not know how to build it".

## What changes

1. **Seam works out how to host the app.** One check (`hostingPlan`) reads the files at the branch head (the same
   files that Learn reads, but current). It finds the website at the top, in a folder that a host serves, or as one
   package of a monorepo. It knows static sites, Vite, Create React App, Next.js and Node servers, and it adds the
   fallback page for an app with its own routes.
2. **Changes to deploy.** Seam keeps the hosting settings itself: the folder, the install, the build, the output and
   the fallback page. These go to Amplify and into the upload only, so the repository does not change. A change in
   the code (for example Amplify's adapter for Nuxt, Astro or SvelteKit) goes through "Ask for a change" with a
   prepared request: a pull request on Seam's own branch, then "Yes, put it live". After the merge, Seam deploys again.
3. **Not supported, in one sentence.** For example: "Seam cannot host this on Amplify: it is a PHP app, and Amplify
   runs JavaScript websites."
4. **Two ways in.** Each repository row offers "Host it with Seam" or "It already runs somewhere". The second asks
   three short questions (where it runs, its web address, who puts changes live) and records the answers. Seam fills
   in what it can guess from the files. Seam gets no access to other providers in this release.
5. **Questions, then a best guess.** When Seam finds two or more websites, it asks which one people visit. "I don't
   know" lets Seam choose. A "Request professional support" button tells the operator.
6. **A plain dashboard for a hosted app.** The status, the link, this month's visits and estimated cost, and "Add your
   own domain". Seam adds the domain on Amplify, shows the DNS records to add in plain words, and shows when the
   domain works.

## Decisions for AJ

- How Seam tells the operator about a support request.
- Whether custom domains are in this release.
- Whether hosting settings go into the repository through a pull request, or stay with Seam.
- Which repositories the production test may put live.
