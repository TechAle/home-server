import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { ProjectsConfig } from "../src/config.js";
import type { Logger } from "../src/registry.js";
import {
  parseProjectFile,
  ProjectDocumentError,
  slugify,
  splitDocument,
  splitSections,
} from "../src/services/projects/document.js";
import type { Fetcher, GithubRepo } from "../src/services/projects/github.js";
import { createProjectsService } from "../src/services/projects/service.js";
import { createProjectsStore } from "../src/services/projects/store.js";
import type { ProjectRecord } from "../src/services/projects/types.js";

const silent: Logger = { info() {}, warn() {}, error() {} };

function repo(overrides: Partial<GithubRepo> = {}): GithubRepo {
  return {
    id: 1,
    name: "home-server",
    default_branch: "main",
    html_url: "https://github.com/TechAle/home-server",
    homepage: null,
    description: "descrizione GitHub",
    stargazers_count: 3,
    language: "TypeScript",
    pushed_at: "2026-12-01T10:00:00.000Z",
    archived: false,
    fork: false,
    private: false,
    ...overrides,
  };
}

function record(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id: "home-server",
    github_id: 1,
    name: "Home Server",
    tagline: null,
    description: "Dashboard",
    highlight: null,
    stack: ["TypeScript", "React Native"],
    stack_groups: [],
    languages: [],
    types: ["fullstack"],
    priority: 10,
    status: "active",
    start_date: null,
    end_date: null,
    featured: false,
    cover: null,
    url: "https://github.com/TechAle/home-server",
    homepage: null,
    stars: 3,
    language: "TypeScript",
    pushed_at: "2026-12-01T10:00:00.000Z",
    synced_at: "2026-12-09T10:00:00.000Z",
    sections: [{ id: "intro", title: null, markdown: "testo" }],
    ...overrides,
  };
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function text(value: string, status = 200): Response {
  return new Response(value, { status, headers: { "content-type": "text/plain" } });
}

test("splitDocument separates YAML frontmatter and body", () => {
  const document = splitDocument("---\nname: Home Server\n---\n\n## Intro\nciao\n");
  assert.equal(document.frontmatter, "name: Home Server");
  assert.equal(document.body, "## Intro\nciao\n");

  assert.deepEqual(splitDocument("## Solo markdown\n"), {
    frontmatter: "",
    body: "## Solo markdown\n",
  });

  // CRLF is normalised before parsing.
  assert.equal(splitDocument("---\r\nname: X\r\n---\r\nbody").body, "body");

  assert.throws(
    () => splitDocument("---\nname: X\n## senza chiusura"),
    ProjectDocumentError,
  );
});

test("splitSections keeps fenced code blocks intact", () => {
  const markdown = [
    "Intro senza titolo.",
    "",
    "## Il problema",
    "",
    "testo",
    "",
    "```md",
    "## non è un titolo",
    "```",
    "",
    "## Il problema",
    "",
    "secondo",
  ].join("\n");

  const sections = splitSections(markdown);
  assert.deepEqual(
    sections.map((section) => section.id),
    ["intro", "il-problema", "il-problema-2"],
  );
  assert.equal(sections[0].title, null);
  assert.match(sections[1].markdown, /## non è un titolo/);
  assert.equal(sections[2].markdown, "secondo");
});

test("slugify removes accents and punctuation", () => {
  assert.equal(slugify("Perché funziona?"), "perche-funziona");
  assert.equal(slugify("C++ / C#"), "c-c");
  assert.equal(slugify("***"), "section");
});

test("parseProjectFile applies defaults and frontmatter", () => {
  const raw = [
    "---",
    "name: Portfolio",
    "tagline: Safety-critical validation platform",
    "description: Un'API per i miei progetti",
    "highlight: Tirocinio · Milano",
    "stack: [TypeScript, Express]",
    "languages: [TypeScript, Python]",
    "types: backend",
    "priority: 5",
    "status: paused",
    "start_date: 2024-01",
    "end_date: 2024-12",
    "featured: true",
    "cover: https://example.com/cover.png",
    "live: https://example.com",
    "---",
    "",
    "## Contesto",
    "Testo.",
  ].join("\n");

  const project = parseProjectFile(repo(), raw, "2026-12-09T10:00:00.000Z");
  assert.ok(project);
  assert.equal(project.id, "home-server");
  assert.equal(project.github_id, 1);
  assert.equal(project.name, "Portfolio");
  assert.equal(project.tagline, "Safety-critical validation platform");
  assert.equal(project.description, "Un'API per i miei progetti");
  assert.equal(project.highlight, "Tirocinio · Milano");
  assert.deepEqual(project.stack, ["TypeScript", "Express"]);
  assert.deepEqual(project.stack_groups, []);
  assert.deepEqual(project.languages, ["TypeScript", "Python"]);
  assert.deepEqual(project.types, ["backend"]); // a comma string is accepted
  assert.equal(project.priority, 5);
  assert.equal(project.status, "paused");
  assert.equal(project.start_date, "2024-01");
  assert.equal(project.end_date, "2024-12");
  assert.equal(project.featured, true);
  assert.equal(project.cover, "https://example.com/cover.png");
  assert.equal(project.homepage, "https://example.com");
  assert.equal(project.sections[0].id, "contesto");
  assert.equal(project.sections[0].title, "Contesto");
});

test("parseProjectFile groups the stack by category", () => {
  const raw = [
    "---",
    "stack:",
    "  - linguaggi: [C, C#, Python]",
    "  - frontend:",
    "      - React",
    "      - React Native",
    "  - category: dati",
    "    technologies: [NumPy, matplotlib, NumPy]",
    "  - devops: Docker, Linux",
    "  - giochi: [Forge, p5.js]",
    "  - frontend: [p5.js, Vite]",
    "---",
  ].join("\n");

  const project = parseProjectFile(repo(), raw, "now");
  assert.ok(project);
  // The linguaggi category feeds `languages` and disappears from the stack.
  assert.deepEqual(project.languages, ["C", "C#", "Python"]);
  // Flat list: unique, in file order, for filters and current clients.
  assert.deepEqual(project.stack, [
    "React",
    "React Native",
    "NumPy",
    "matplotlib",
    "Docker",
    "Linux",
    "Forge",
    "p5.js",
    "Vite",
  ]);
  // Categories are preserved, including a technology that appears twice.
  assert.deepEqual(project.stack_groups, [
    { category: "frontend", technologies: ["React", "React Native"] },
    { category: "dati", technologies: ["NumPy", "matplotlib"] },
    { category: "devops", technologies: ["Docker", "Linux"] },
    { category: "giochi", technologies: ["Forge", "p5.js"] },
    { category: "frontend", technologies: ["p5.js", "Vite"] },
  ]);
});

test("merges explicit languages with the linguaggi stack category", () => {
  const project = parseProjectFile(
    repo(),
    [
      "---",
      "languages: [TypeScript]",
      "stack:",
      "  - linguaggi: [C, C#, Python, TypeScript]",
      "  - frontend: [React]",
      "---",
    ].join("\n"),
    "now",
  );
  assert.ok(project);
  assert.deepEqual(project.languages, ["TypeScript", "C", "C#", "Python"]);
  assert.deepEqual(project.stack, ["React"]);
  assert.deepEqual(project.stack_groups, [
    { category: "frontend", technologies: ["React"] },
  ]);
});

test("fills languages from the stack when languages is empty", () => {
  const project = parseProjectFile(
    repo(),
    [
      "---",
      "languages: []",
      "stack:",
      "  - linguaggi: [C, C#, Python]",
      "  - frontend: [React]",
      "---",
    ].join("\n"),
    "now",
  );
  assert.ok(project);
  assert.deepEqual(project.languages, ["C", "C#", "Python"]);
  assert.deepEqual(project.stack, ["React"]);
  assert.deepEqual(project.stack_groups, [
    { category: "frontend", technologies: ["React"] },
  ]);
});

test("parseProjectFile accepts a single stack mapping and the stacks alias", () => {
  const project = parseProjectFile(
    repo(),
    "---\nstacks:\n  dati: [NumPy, pandas]\n  frontend: React, Vite\n---\n",
    "now",
  );
  assert.ok(project);
  assert.deepEqual(project.stack, ["NumPy", "pandas", "React", "Vite"]);
  assert.deepEqual(project.stack_groups, [
    { category: "dati", technologies: ["NumPy", "pandas"] },
    { category: "frontend", technologies: ["React", "Vite"] },
  ]);
});

test("parseProjectFile rejects an incomplete stack group", () => {
  assert.throws(
    () =>
      parseProjectFile(
        repo(),
        "---\nstack:\n  - category: dati\n---\n",
        "now",
      ),
    /needs a list of technologies/,
  );
});

test("parseProjectFile falls back to GitHub metadata and archived state", () => {
  const project = parseProjectFile(repo({ archived: true }), "## Solo corpo", "2026-12-09T10:00:00.000Z");
  assert.ok(project);
  assert.equal(project.name, "home-server");
  assert.equal(project.description, "descrizione GitHub");
  assert.equal(project.status, "finished");
  assert.deepEqual(project.stack, []);
  assert.deepEqual(project.stack_groups, []);
  assert.equal(project.priority, 1000);
});

test("frontmatter url can point inside the repository", () => {
  const root = parseProjectFile(repo(), "## Corpo", "now");
  assert.equal(root?.url, "https://github.com/TechAle/home-server");

  const inner = parseProjectFile(
    repo(),
    "---\nurl: /blob/main/src/universita/tesi/report.pdf\n---\n",
    "now",
  );
  assert.equal(
    inner?.url,
    "https://github.com/TechAle/home-server/blob/main/src/universita/tesi/report.pdf",
  );

  const absolute = parseProjectFile(
    repo(),
    "---\nurl: https://example.com/project\n---\n",
    "now",
  );
  assert.equal(absolute?.url, "https://example.com/project");

  assert.throws(
    () => parseProjectFile(repo(), "---\nurl: javascript:alert(1)\n---\n", "now"),
    /url must be an http/,
  );
});

test("parseProjectFile handles draft, legacy finished and invalid input", () => {
  assert.equal(parseProjectFile(repo(), "---\ndraft: true\n---\n## X", "now"), null);

  const finished = parseProjectFile(repo(), "---\nfinished: true\n---\n", "now");
  assert.equal(finished?.status, "finished");

  assert.throws(
    () => parseProjectFile(repo(), "---\nstatus: done\n---\n", "now"),
    /status must be one of/,
  );
  assert.throws(
    () => parseProjectFile(repo(), "---\nstack: 42\n---\n", "now"),
    /stack must be a list or a mapping/,
  );
  assert.throws(
    () => parseProjectFile(repo(), "---\nstack: [42]\n---\n", "now"),
    /stack items must be strings or mappings/,
  );
  assert.throws(
    () => parseProjectFile(repo(), "---\nstart_date: gennaio 2024\n---\n", "now"),
    /start_date must be/,
  );
});

test("store replaces rows, keeps child order and survives a rename", () => {
  const store = createProjectsStore(":memory:");

  const removed = store.replaceAll([
    record({
      id: "alpha",
      github_id: 1,
      priority: 2,
      tagline: "Tagline alpha",
      highlight: "45k LOC · 56 stelle",
      start_date: "2024-01",
      end_date: "2024-12",
      stack: ["TypeScript", "React Native"],
      stack_groups: [
        {
          category: "linguaggi",
          technologies: ["TypeScript", "React Native"],
        },
      ],
      languages: ["TypeScript", "Python"],
      types: ["web"],
      sections: [
        { id: "uno", title: "Uno", markdown: "a" },
        { id: "due", title: "Due", markdown: "b" },
      ],
    }),
    record({ id: "beta", github_id: 2, name: "Beta", priority: 1 }),
  ]);
  assert.equal(removed, 0);

  let rows = store.list();
  assert.deepEqual(rows.map((row) => row.id), ["beta", "alpha"]); // priority asc
  assert.equal(rows[1].tagline, "Tagline alpha");
  assert.equal(rows[1].highlight, "45k LOC · 56 stelle");
  assert.equal(rows[1].start_date, "2024-01");
  assert.equal(rows[1].end_date, "2024-12");
  assert.deepEqual(rows[1].stack, ["TypeScript", "React Native"]);
  assert.deepEqual(rows[1].stack_groups, [
    { category: "linguaggi", technologies: ["TypeScript", "React Native"] },
  ]);
  assert.deepEqual(rows[0].stack_groups, []);
  assert.deepEqual(rows[1].languages, ["TypeScript", "Python"]);
  assert.deepEqual(rows[1].sections.map((section) => section.id), ["uno", "due"]);

  // Same GitHub id, new repository name: one row, cascaded children.
  store.replaceAll([record({ id: "alpha-renamed", github_id: 1 })]);
  rows = store.list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "alpha-renamed");
  assert.deepEqual(rows[0].sections.map((section) => section.id), ["intro"]);

  // Rows missing from the snapshot are deleted, unless explicitly kept.
  assert.equal(store.replaceAll([], []), 1);
  assert.equal(store.list().length, 0);

  store.replaceAll([record({ id: "kept", github_id: 9 })]);
  assert.equal(store.replaceAll([], [9]), 0);
  assert.equal(store.list().length, 1);

  store.close();
});

test("store exposes sync state", () => {
  const store = createProjectsStore(":memory:");
  assert.equal(store.state().last_success_at, null);

  store.setState({ last_attempt_at: "2026-12-09T09:00:00.000Z", last_error: "boom" });
  assert.equal(store.state().last_attempt_at, "2026-12-09T09:00:00.000Z");
  assert.equal(store.state().last_error, "boom");
  assert.equal(store.state().repo_count, 0);

  store.setState({ last_success_at: "2026-12-09T10:00:00.000Z", last_error: null, repo_count: 2 });
  assert.equal(store.state().last_success_at, "2026-12-09T10:00:00.000Z");
  assert.equal(store.state().repo_count, 2);
  store.close();
});

test("store migrates a catalog created before tagline and highlight", async () => {
  const dir = await mkdtemp(join(tmpdir(), "home-server-projects-migrate-"));
  const path = join(dir, "projects.db");
  try {
    const legacy = new Database(path);
    legacy.exec(`
      CREATE TABLE projects (
        id          TEXT    PRIMARY KEY,
        github_id   INTEGER NOT NULL UNIQUE,
        name        TEXT    NOT NULL,
        description TEXT    NOT NULL DEFAULT '',
        priority    INTEGER NOT NULL DEFAULT 1000,
        status      TEXT    NOT NULL DEFAULT 'active',
        featured    INTEGER NOT NULL DEFAULT 0,
        cover       TEXT,
        url         TEXT    NOT NULL,
        homepage    TEXT,
        stars       INTEGER NOT NULL DEFAULT 0,
        language    TEXT,
        pushed_at   TEXT,
        synced_at   TEXT    NOT NULL
      );
    `);
    legacy.close();

    const store = createProjectsStore(path);
    try {
      store.replaceAll([
        record({
          tagline: "Tagline",
          highlight: "45k LOC · 56 stelle",
          start_date: "2024-01",
          end_date: "2024-12",
          stack_groups: [
            { category: "linguaggi", technologies: ["TypeScript"] },
          ],
        }),
      ]);
      const [row] = store.list();
      assert.equal(row.tagline, "Tagline");
      assert.equal(row.highlight, "45k LOC · 56 stelle");
      assert.equal(row.start_date, "2024-01");
      assert.equal(row.end_date, "2024-12");
      assert.deepEqual(row.stack_groups, [
        { category: "linguaggi", technologies: ["TypeScript"] },
      ]);
    } finally {
      store.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

function serviceConfig(): ProjectsConfig {
  return {
    user: "TechAle",
    file: "portfolio.md",
    token: "",
    databasePath: ":memory:",
  };
}

function githubFetcher(
  repos: GithubRepo[],
  files: Record<string, string | null>,
  calls: { count: number },
): Fetcher {
  return async (url) => {
    calls.count += 1;
    if (url.startsWith("https://api.github.com/users/")) {
      return json(repos);
    }
    const match = /^https:\/\/raw\.githubusercontent\.com\/TechAle\/([^/]+)\/[^/]+\/(.+)$/.exec(url);
    if (!match) return json({ error: "unexpected url" }, 500);
    const body = files[`${match[1]}/${match[2]}`];
    if (body === undefined || body === null) return text("not found", 404);
    return text(body);
  };
}

const portfolioFile = [
  "---",
  "name: Home Server",
  "description: Dashboard personale",
  "stack:",
  "  - frontend: [TypeScript]",
  "  - backend: [Express]",
  "types: [fullstack]",
  "priority: 1",
  "---",
  "",
  "## Contesto",
  "Testo.",
].join("\n");

test("service syncs GitHub into SQLite and serves the catalog", async () => {
  let clock = Date.parse("2026-12-09T10:00:00.000Z");
  const calls = { count: 0 };
  const repos = [
    repo({ id: 1, name: "home-server" }),
    repo({ id: 2, name: "no-file", html_url: "https://github.com/TechAle/no-file" }),
  ];
  const service = createProjectsService({
    config: serviceConfig(),
    log: silent,
    now: () => new Date(clock),
    fetcher: githubFetcher(repos, { "home-server/portfolio.md": portfolioFile }, calls),
  });

  const first = await service.sync();
  assert.equal(first.synced, true);
  assert.equal(first.count, 1);
  assert.deepEqual(first.skipped, []);

  const catalog = service.catalog();
  assert.equal(catalog.updated_at, "2026-12-09T10:00:00.000Z");
  assert.equal(catalog.projects.length, 1);
  const project = catalog.projects[0];
  assert.equal(project.id, "home-server");
  assert.deepEqual(project.stack, [
    { category: "frontend", technologies: ["TypeScript"] },
    { category: "backend", technologies: ["Express"] },
  ]);
  assert.deepEqual(project.types, ["fullstack"]);
  assert.equal(project.sections[0].title, "Contesto");
  assert.equal(project.status, "active");
  assert.equal("github_id" in project, false);
  assert.equal("synced_at" in project, false);
  assert.equal("stack_groups" in project, false);

  // Within 24h the boot hook does not hit GitHub again.
  const before = calls.count;
  clock += 60 * 60 * 1000;
  await service.syncIfStale();
  assert.equal(calls.count, before);

  // After 24h it does.
  clock += 24 * 60 * 60 * 1000;
  await service.syncIfStale();
  assert.ok(calls.count > before);

  service.close();
});

test("service includes a fork when it opts in with a portfolio.md", async () => {
  const calls = { count: 0 };
  const repos = [
    repo({ id: 1, name: "konas-deobf-remap", fork: true }),
    repo({ id: 2, name: "fork-without-file", fork: true }),
  ];
  const service = createProjectsService({
    config: serviceConfig(),
    log: silent,
    fetcher: githubFetcher(
      repos,
      { "konas-deobf-remap/portfolio.md": portfolioFile },
      calls,
    ),
  });

  const summary = await service.sync();
  assert.equal(summary.synced, true);
  assert.equal(summary.count, 1);
  assert.deepEqual(
    service.catalog().projects.map(project => project.id),
    ["konas-deobf-remap"],
  );
  service.close();
});

test("service removes a project whose file disappears", async () => {
  const calls = { count: 0 };
  let hasFile = true;
  const fetcher: Fetcher = async (url) => {
    calls.count += 1;
    if (url.startsWith("https://api.github.com/users/")) {
      return json([repo({ id: 1, name: "home-server" })]);
    }
    return hasFile ? text(portfolioFile) : text("gone", 404);
  };
  const service = createProjectsService({
    config: serviceConfig(),
    log: silent,
    fetcher,
  });

  await service.sync();
  assert.equal(service.catalog().projects.length, 1);

  hasFile = false;
  const second = await service.sync();
  assert.equal(second.removed, 1);
  assert.equal(service.catalog().projects.length, 0);
  service.close();
});

test("service keeps the previous row when a file becomes invalid", async () => {
  let raw = portfolioFile;
  const fetcher: Fetcher = async (url) => {
    if (url.startsWith("https://api.github.com/users/")) {
      return json([repo({ id: 1, name: "home-server" })]);
    }
    return text(raw);
  };
  const service = createProjectsService({
    config: serviceConfig(),
    log: silent,
    fetcher,
  });

  await service.sync();
  const before = service.catalog().projects[0];
  assert.ok(before);

  raw = "---\nstatus: done\n---\n";
  const second = await service.sync();
  assert.deepEqual(second.skipped, ["home-server"]);
  const after = service.catalog().projects[0];
  assert.equal(after.name, "Home Server");
  assert.equal(after.sections[0].title, "Contesto");
  service.close();
});

test("service stays offline when no GitHub user is configured", async () => {
  let calls = 0;
  const service = createProjectsService({
    config: { ...serviceConfig(), user: "" },
    log: silent,
    fetcher: async () => {
      calls += 1;
      return json([]);
    },
  });

  const summary = await service.sync();
  assert.equal(summary.synced, false);
  assert.equal(calls, 0);
  assert.deepEqual(service.catalog(), { updated_at: null, projects: [] });
  service.close();
});
