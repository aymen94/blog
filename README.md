# Aymen gineering blog

A lightweight Astro blog published as the GitHub Pages project site at `https://aymen.xyz/blog/`.

## Write an article

Create a Markdown file in `src/content/posts/` with frontmatter:

```yaml
---
title: An article title
description: A short summary for article lists and search results.
pubDate: 2026-12-01
updatedDate: 2026-12-02 # optional
tags:
  - Cloud
draft: false
---
```

Set `draft: true` to preview an article locally while keeping it out of production builds, public listings, routes, and the RSS feed. Omit `draft` or set it to `false` to include it in the next deployment. Files use their path and name as the URL, for example `src/content/posts/cloud-notes.md` becomes `/blog/posts/cloud-notes/`.

Run `npm install` the first time, then `npm run dev` to preview locally. Commit and push your changes, then run the **Deploy to GitHub Pages** workflow manually from the repository's Actions tab.

## GitHub Pages setup

In the `aymen94/blog` repository, enable Pages with **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**. Do not enter a custom domain or add a `CNAME` file here. The account's user site already owns `aymen.xyz`; GitHub Pages serves a project site without its own custom domain beneath that domain at `/blog/`. This blog's `base: '/blog'` setting makes generated links and assets use that path.

The workflow only runs from `workflow_dispatch`; it does not deploy on push. It builds the static `dist/` directory and deploys it with the official Pages actions. It does not commit or push generated files.
