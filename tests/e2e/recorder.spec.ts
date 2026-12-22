import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test as base, expect, type Page } from "@playwright/test";
import type { StepEvent } from "@/core/model/events";
import { BINDING_NAME_KEY, type RecordedStep } from "@/core/model/recorded-step";
import { actionTexts } from "@/core/report/action-text";
import { EXTENSION_PATH } from "./extension-fixture.ts";

interface RecorderPage {
  open: (html: string) => Promise<void>;
  steps: () => RecordedStep[];
  texts: () => string[];
}

const test = base.extend<{ recorded: RecorderPage }>({
  recorded: async ({ page }, use) => {
    const steps: RecordedStep[] = [];
    await page.exposeFunction("testBinding", (payload: string) => {
      steps.push(JSON.parse(payload) as RecordedStep);
    });
    const script = await readFile(join(EXTENSION_PATH, "recorder.js"), "utf8");
    await use({
      async open(html) {
        await page.setContent(html);
        await page.evaluate(`globalThis.${BINDING_NAME_KEY} = "testBinding";\n${script}`);
      },
      steps: () => steps,
      texts: () =>
        actionTexts(
          steps.map(
            (step, seq): StepEvent => ({ ...step, type: "step", id: "", sessionId: "", seq }),
          ),
        ),
    });
  },
});

async function chooseFile(page: Page, selector: string, path: string) {
  const session = await page.context().newCDPSession(page);
  const { root } = await session.send("DOM.getDocument");
  const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  await session.send("DOM.setFileInputFiles", { nodeId, files: [resolve(path)] });
  await session.detach();
}

test("names elements in the order of the plan", async ({ page, recorded }) => {
  await recorded.open(`
    <button aria-label="Close dialog" data-testid="a">X</button>
    <span id="title">Delete order</span><button aria-labelledby="title" data-testid="b">OK</button>
    <button data-testid="c">Pay <b>now</b></button>
    <button data-testid="d"><img alt="Search" width="10" height="10"></button>
    <button data-testid="e" style="width:20px;height:20px"></button>
    <section><button style="width:20px;height:20px"></button></section>
    <input type="submit" value="Send" data-testid="f">
    <a href="#x" data-testid="g"><span>Orders</span></a>
    <div role="menuitem" data-testid="h">Log out</div>
    <p data-testid="i">Plain text</p>`);
  for (const id of ["a", "b", "c", "d", "e"]) await page.getByTestId(id).click();
  await page.locator("section button").click();
  for (const id of ["f", "g", "h", "i"]) await page.getByTestId(id).click();
  await expect
    .poll(recorded.texts)
    .toEqual([
      'Click button "Close dialog"',
      'Click button "Delete order"',
      'Click button "Pay now"',
      'Click button "Search"',
      'Click button "e"',
      'Click button "section > button"',
      'Click button "Send"',
      'Click link "Orders"',
      'Click menu item "Log out"',
      'Click "Plain text"',
    ]);
});

test("records the final value of a field, once", async ({ page, recorded }) => {
  await recorded.open(`
    <label>Email <input id="email"></label>
    <textarea placeholder="Notes"></textarea>
    <div contenteditable aria-label="Comment">Hi</div>
    <button>Save</button>`);
  await page.getByLabel("Email").pressSequentially("ana@a.test");
  await page.getByPlaceholder("Notes").pressSequentially("one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("two");
  await page.getByLabel("Comment").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Ana");
  await page.getByRole("button").click();
  await page.getByLabel("Email").click();
  await page.getByLabel("Email").fill("");
  await page.getByRole("button").click();
  await expect
    .poll(recorded.texts)
    .toEqual([
      'Fill "Email" with "ana@a.test"',
      'Fill "Notes" with "one\ntwo"',
      'Fill "Comment" with "Hi Ana"',
      'Click button "Save"',
      'Clear "Email"',
      'Click button "Save"',
    ]);
});

test("keeps the value when the page rewrites the field", async ({ page, recorded }) => {
  await recorded.open(`<input aria-label="Phone"><textarea aria-label="Message"></textarea>
    <script>
      const [phone, message] = document.querySelectorAll("input, textarea");
      phone.addEventListener("input", () => { phone.value = phone.value.replace(/^09/, "+593 9"); });
      message.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        message.value = "";
      });
    </script>`);
  await page.getByLabel("Phone").pressSequentially("0991");
  await page.getByLabel("Message").pressSequentially("hello");
  await page.keyboard.press("Enter");
  await page.getByLabel("Phone").focus();
  await expect
    .poll(recorded.texts)
    .toEqual([
      'Fill "Phone" with "+593 991"',
      'Fill "Message" with "hello"',
      'Press Enter in "Message"',
    ]);
});

test("records one step for each gesture in a form", async ({ page, recorded }) => {
  await recorded.open(`
    <form onsubmit="event.preventDefault()">
      <label>Search <input name="q"></label>
      <input type="checkbox" id="terms"><label for="terms">Accept terms</label>
      <label><input type="radio" name="s"> Express</label>
      <label>Country <select><option>Chile</option><option>Ecuador</option></select></label>
      <label>Receipt <input type="file"></label>
      <button>Find</button>
    </form>`);
  await page.getByLabel("Search").pressSequentially("lamp");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByText("Accept terms").click();
  await page.getByLabel("Accept terms").click();
  await page.getByText("Express").click();
  await page.getByLabel("Country").focus();
  await page.keyboard.press("E");
  await chooseFile(page, "input[type=file]", "package.json");
  await page.getByRole("button", { name: "Find" }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect
    .poll(recorded.texts)
    .toEqual([
      'Fill "Search" with "lamp"',
      'Press Enter in "Search"',
      'Click button "Find"',
      'Check "Accept terms"',
      'Uncheck "Accept terms"',
      'Select "Express"',
      'Select "Ecuador" in "Country"',
      'Choose "package.json" in "Receipt"',
      'Click button "Find"',
      'Click button "Find"',
      "Press Escape",
    ]);
});

test("records a form that the page sends by itself and ignores scripted clicks", async ({
  page,
  recorded,
}) => {
  await recorded.open(`
    <form onsubmit="event.preventDefault()">
      <input aria-label="Quantity" oninput="this.form.requestSubmit()"><button>Update</button>
    </form><button>Help</button>`);
  await page.getByLabel("Quantity").pressSequentially("5");
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>("form + button")?.click();
  });
  await expect.poll(recorded.texts).toEqual(['Fill "Quantity" with "5"', 'Submit form "Update"']);
});

test("never sends the value of a sensitive field", async ({ page, recorded }) => {
  const fields = [
    '<input type="password" aria-label="Access">',
    '<input autocomplete="one-time-code">',
    '<input autocomplete="billing cc-number">',
    '<input name="cardNumber">',
    '<input id="cvv">',
    "<label>Código de verificación <input></label>",
    "<label>Contraseña <input></label>",
    '<input placeholder="PIN">',
  ];
  await recorded.open(`${fields.join("")}
    <input type="password" id="toggled" aria-label="Key">
    <button onclick="document.getElementById('toggled').type = 'text'">Show</button>`);
  const inputs = page.locator("input");
  for (let index = 0; index < fields.length; index += 1) {
    await inputs.nth(index).pressSequentially("4242");
  }
  await page.getByRole("button").click();
  await page.getByLabel("Key").pressSequentially("4242");
  await page.keyboard.press("Enter");
  await expect.poll(() => recorded.steps().length).toBe(fields.length + 3);
  const values = recorded.steps().flatMap(({ value }) => (value === undefined ? [] : [value]));
  expect(values).toEqual(Array.from({ length: fields.length + 1 }, () => "[hidden]"));
  expect(JSON.stringify(recorded.steps())).not.toContain("4242");
});

test("finds the real element inside shadow DOM", async ({ page, recorded }) => {
  await recorded.open(`<app-login></app-login><script>
    document.querySelector("app-login").attachShadow({ mode: "open" }).innerHTML =
      '<label>User <input name="user"></label><p><button><i>Go</i></button></p>';
  </script>`);
  await page.getByLabel("User").pressSequentially("ana");
  await page.getByText("Go").click();
  await expect.poll(recorded.steps).toMatchObject([
    { action: "fill", label: "User", value: "ana", selector: 'app-login >>> input[name="user"]' },
    { action: "click", element: "button", label: "Go", selector: "app-login >>> button" },
  ]);
});

test("writes selectors that find one element", async ({ page, recorded }) => {
  await recorded.open(`
    <ul id="cart"><li><button>Remove</button></li><li><button>Remove</button></li></ul>
    <button id="radix-12345">Menu</button><button data-testid="pay:now">Pay</button>`);
  for (const button of await page.getByRole("button").all()) await button.click();
  await expect.poll(() => recorded.steps().length).toBe(4);
  const found = await page.evaluate(
    (selectors) => selectors.map((selector) => document.querySelectorAll(selector).length),
    recorded.steps().map(({ selector }) => selector),
  );
  expect(found).toEqual([1, 1, 1, 1]);
  expect(recorded.steps()[2]?.selector).not.toContain("radix");
});
