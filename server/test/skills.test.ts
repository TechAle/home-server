import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSkillsService } from "../src/services/skills/service.js";
import { createProjectsStore } from "../src/services/projects/store.js";
import type { ProjectRecord } from "../src/services/projects/types.js";

function project(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id: "home-server",
    github_id: 1,
    name: "Home Server",
    tagline: null,
    description: "descrizione",
    highlight: null,
    stack: ["TypeScript", "p5.js"],
    stack_groups: [],
    languages: ["Python", "JavaScript"],
    types: [],
    priority: 10,
    status: "active",
    start_date: null,
    end_date: null,
    featured: false,
    cover: null,
    url: "https://github.com/TechAle/home-server",
    homepage: null,
    stars: 0,
    language: null,
    pushed_at: null,
    synced_at: "2026-12-17T10:00:00.000Z",
    sections: [],
    ...overrides,
  };
}

async function withStores(
  fn: (context: {
    path: string;
    projects: ReturnType<typeof createProjectsStore>;
    skills: ReturnType<typeof createSkillsService>;
  }) => Promise<void> | void,
): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "home-server-skills-"));
  const path = join(dir, "projects.db");
  const projects = createProjectsStore(path);
  const skills = createSkillsService({ databasePath: path });
  try {
    await fn({ path, projects, skills });
  } finally {
    skills.close();
    projects.close();
    await rm(dir, { recursive: true, force: true });
  }
}

test("lists every stack and language with an unrated default", async () => {
  await withStores(({ projects, skills }) => {
    projects.replaceAll([project()]);
    assert.deepEqual(skills.list(), {
      javascript: { name: "JavaScript", score: null, favourite: false },
      "p5.js": { name: "p5.js", score: null, favourite: false },
      python: { name: "Python", score: null, favourite: false },
      typescript: { name: "TypeScript", score: null, favourite: false },
    });
  });
});

test("updates score and favourite, preserves partial updates and persists", async () => {
  const dir = await mkdtemp(join(tmpdir(), "home-server-skills-"));
  const path = join(dir, "projects.db");
  try {
    const projects = createProjectsStore(path);
    const skills = createSkillsService({
      databasePath: path,
      now: () => new Date("2026-12-17T10:00:00.000Z"),
    });
    projects.replaceAll([project()]);

    const updated = skills.update({
      python: { score: 5, favourite: true },
      javascript: { score: 4.5 },
    });
    assert.deepEqual(updated.python, { name: "Python", score: 5, favourite: true });
    assert.deepEqual(updated.javascript, {
      name: "JavaScript",
      score: 4.5,
      favourite: false,
    });
    assert.deepEqual(updated["p5.js"], {
      name: "p5.js",
      score: null,
      favourite: false,
    });

    // Partial update keeps the other field.
    const partial = skills.update({ python: { favourite: false } });
    assert.deepEqual(partial.python, { name: "Python", score: 5, favourite: false });

    // Sending back the full GET map (with `name`) is accepted.
    const full = skills.list();
    full.python.score = 3.5;
    const roundTrip = skills.update(full);
    assert.equal(roundTrip.python.score, 3.5);

    // Clearing a score with null.
    const cleared = skills.update({ javascript: { score: null } });
    assert.equal(cleared.javascript.score, null);

    skills.close();
    const reopened = createSkillsService({ databasePath: path });
    assert.deepEqual(reopened.list().python, {
      name: "Python",
      score: 3.5,
      favourite: false,
    });
    reopened.close();
    projects.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rejects invalid scores, types and unknown skills atomically", async () => {
  await withStores(({ projects, skills }) => {
    projects.replaceAll([project()]);
    skills.update({ python: { score: 4, favourite: true } });

    for (const score of [0.5, 4.3, 5.5, "5", true]) {
      assert.throws(
        () => skills.update({ javascript: { score } }),
        /score must be/,
        `score ${String(score)}`,
      );
    }
    assert.throws(
      () => skills.update({ python: { favourite: "yes" } }),
      /favourite/,
    );
    assert.throws(
      () => skills.update({ rust: { score: 3 } }),
      /Unknown skill: rust/,
    );
    assert.throws(() => skills.update([]), /Body must be an object/);
    assert.throws(() => skills.update("nope"), /Body must be an object/);

    // The valid entry in a failing batch must not be written.
    assert.throws(() =>
      skills.update({ javascript: { score: 4 }, rust: { score: 3 } }),
    );
    assert.deepEqual(skills.list().javascript, {
      name: "JavaScript",
      score: null,
      favourite: false,
    });
    assert.deepEqual(skills.list().python, {
      name: "Python",
      score: 4,
      favourite: true,
    });
  });
});

test("keeps ratings when a skill disappears and comes back", async () => {
  await withStores(({ projects, skills }) => {
    projects.replaceAll([project()]);
    skills.update({ "p5.js": { score: 4.5, favourite: true } });
    assert.equal(skills.list()["p5.js"].score, 4.5);

    projects.replaceAll([
      project({
        stack: ["TypeScript"],
        languages: ["Python", "JavaScript"],
      }),
    ]);
    assert.equal("p5.js" in skills.list(), false);

    projects.replaceAll([project()]);
    assert.deepEqual(skills.list()["p5.js"], {
      name: "p5.js",
      score: 4.5,
      favourite: true,
    });
  });
});
