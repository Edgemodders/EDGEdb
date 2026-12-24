---
title: Changelog
---

# Changelog

What changed in each EDGEdb release, for players and modders. Each release takes its notes from its section here.

How to keep it (the convention in every Edgemodders repo):

- With each change a player or modder would notice, add a line under **Unreleased** in the same commit, in its group: **New**, **Changed**, **Fixed** or **Other**. One change per line. Leave out what only the tests see.
- Before a release, rename **Unreleased** to `## <version> (<date>)` and start a new empty **Unreleased** above it.
- Links are full URLs, since the same text goes to GitHub and other sites.

## Unreleased

### New

- The EDGEdb API: read-only answers about the game files (names, references both ways, stored copies, explanations of missing files, scenes, quests, world sectors, imported structures, one search box across all of them), with the original's routes and answers. Every session is read-only, every question times out, there is a rate limit per person, errors tell a visitor nothing internal, and the SQL console is for admins.

### Other

- The repository, its docs site and its brand images.
