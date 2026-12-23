import { button, exportFiles, startFromPanel, stopFromPanel } from "./panel-actions.ts";
import { expect, test } from "./session-fixture.ts";

const PASSWORDS = {
  url: "url-password-11",
  form: "form-password-22",
  console: "console-password-33",
  script: "script-password-44",
  bug: "bug-password-55",
};
const TOKENS = {
  url: "url-token-a1b2c3d4e5f6a7b8",
  console: "console-token-a1b2c3d4e5f6",
  script: "script-token-a1b2c3d4e5f6",
  response: "demo-access-token-7f3a91",
  cookie: "demo-session-cookie-c25e08",
};
const SECRETS = [...Object.values(PASSWORDS), ...Object.values(TOKENS)];

test("hides passwords and tokens from every channel, on disk and in every file", async ({
  panel,
  recorder,
  shop,
}) => {
  const { page } = await recorder.openTab(shop.shopUrl);
  await startFromPanel(panel);
  await page.goto(`${shop.shopUrl}/login?password=${PASSWORDS.url}&access_token=${TOKENS.url}`);
  await page.getByLabel("Email").fill("tester@example.com");
  await page.getByLabel("Password").fill(PASSWORDS.form);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect.poll(async () => (await recorder.stored()).memory).toContain(TOKENS.response);
  await page.evaluate(
    ([password, token]) => {
      console.error("Sign in failed", { password, token });
      console.error(`Authorization: Bearer ${String(token)}`);
    },
    [PASSWORDS.console, TOKENS.console],
  );

  await panel.bringToFront();
  await panel.getByText("Console scripts").click();
  await panel
    .getByRole("textbox", { name: "Script", exact: true })
    .fill(`({ password: "${PASSWORDS.script}", token: "${TOKENS.script}" })`);
  await button(panel, "Run").click();
  await expect(panel.getByRole("list", { name: "Used scripts" })).toContainText("Script 1");
  await button(panel, "Mark bug").click();
  await panel.getByLabel("Title").fill("Secrets everywhere");
  await panel.getByLabel("Actual result").fill(`I used password: ${PASSWORDS.bug}`);
  await button(panel, "Save bug").click();
  await stopFromPanel(panel);

  const { disk, memory } = await recorder.stored();
  for (const evidence of ["/login?password=", "Sign in failed", "/api/login", "I used password"]) {
    expect(disk).toContain(evidence);
  }
  for (const secret of SECRETS) expect(disk).not.toContain(secret);
  for (const password of Object.values(PASSWORDS)) expect(memory).not.toContain(password);

  await button(panel, "AI prompt for bug 1").click();
  const prompt = panel.getByRole("textbox", { name: "Prompt" });
  await expect(prompt).toHaveValue(/Secrets everywhere/);
  const promptText = await prompt.inputValue();
  await button(panel, "Back").click();

  const files = await exportFiles(panel);
  expect(files.get("network.har")).toContain("/api/login");
  expect(files.get("bugs/01-secrets-everywhere/console.txt")).toContain("Sign in failed");
  for (const [file, content] of [...files, ["the AI prompt on screen", promptText] as const]) {
    for (const secret of SECRETS) expect(content, file).not.toContain(secret);
  }
});
