import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const loader = new URL("../backend/lib/environment.mjs", import.meta.url).href;
test("one root environment file is used, external values win, and legacy local files are ignored", async () => {
  const root = await mkdtemp(join(tmpdir(), "openlearn-env-check-"));
  try {
    await writeFile(
      join(root, ".env"),
      'SINGLE_ENV_CHECK="root"\nSINGLE_ENV_EXTERNAL="file"\n',
    );
    await writeFile(join(root, ".env.local"), 'SINGLE_ENV_CHECK="legacy"\n');
    const child = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import {loadEnvironment} from ${JSON.stringify(loader)};loadEnvironment({root:process.argv[1]});console.log(JSON.stringify([process.env.SINGLE_ENV_CHECK,process.env.SINGLE_ENV_EXTERNAL]));`,
        root,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, SINGLE_ENV_EXTERNAL: "deployment" },
      },
    );
    assert.equal(child.status, 0);
    assert.deepEqual(JSON.parse(child.stdout), ["root", "deployment"]);
  } finally {
    await rm(join(root, ".env"), { force: true });
    await rm(join(root, ".env.local"), { force: true });
    await rmdir(root);
  }
});
test("isolated database, AI and delivery settings are selected explicitly from LOCAL variables in that same file", async () => {
  const root = await mkdtemp(join(tmpdir(), "openlearn-local-env-check-"));
  try {
    await writeFile(
      join(root, ".env"),
      'DATABASE_URL="postgresql://service.example/database"\nLOCAL_DATABASE_URL="postgresql://127.0.0.1:55432/postgres"\nLOCAL_AI_ENGINE_PORT="8002"\nLOCAL_MAIL_PROVIDER="disabled"\nLOCAL_BREVO_API_KEY=""\n',
    );
    const child = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import {loadEnvironment} from ${JSON.stringify(loader)};loadEnvironment({root:process.argv[1],local:true});console.log(JSON.stringify([process.env.DATABASE_URL,process.env.AI_ENGINE_PORT,process.env.MAIL_PROVIDER,process.env.BREVO_API_KEY]));`,
        root,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, BREVO_API_KEY: "fixture-inherited" },
      },
    );
    assert.equal(child.status, 0);
    assert.deepEqual(JSON.parse(child.stdout), [
      "postgresql://127.0.0.1:55432/postgres",
      "8002",
      "disabled",
      "",
    ]);
  } finally {
    await rm(join(root, ".env"), { force: true });
    await rmdir(root);
  }
});
