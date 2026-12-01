import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath || !process.env.PILOT_FIXTURE_DIRECTORY)
  throw new Error("Use the isolated pilot workflow and fixture directory");
const { chromium } = await import(pathToFileURL(modulePath).href);
const fixture = JSON.parse(
  await readFile(join(process.env.PILOT_FIXTURE_DIRECTORY, "identities.json"), "utf8"),
);
const { origin, identities, labels: t } = fixture;
assert.equal(origin, "https://127.0.0.1:3443");
const output = process.env.PILOT_REPORT_DIRECTORY;
if (!output) throw new Error("PILOT_REPORT_DIRECTORY is required");
const report = {
  origin: "isolated HTTPS loopback",
  googleConsent: "not exercised; requires real Google credentials and a device",
  checks: [],
  passed: false,
};
const browser = await chromium.launch();
const contexts = [];
const runtimeErrors = [];
async function context(role, mobile = false) {
  const c = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: mobile ? 390 : 1280, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  contexts.push(c);
  if (role) await c.addCookies(identities[role].cookies);
  await c.addCookies([{ name: "neighborly_lang", value: "en", url: origin }]);
  c.on("page", (page) => page.on("pageerror", () => runtimeErrors.push("Browser runtime error")));
  return c;
}
async function check(name, action) {
  try {
    await action();
  } catch (error) {
    process.stderr.write(`FAIL ${name}\n`);
    for (const c of contexts)
      for (const page of c.pages()) {
        process.stderr.write(
          JSON.stringify({
            route: new URL(page.url()).pathname
              .replace(/\/[0-9a-f-]{36}/g, "/:id")
              .replace(/\/join\/.+/, "/join/:token"),
            headings: await page.getByRole("heading").allTextContents(),
            feedback: await page.locator('[role="alert"], [role="status"]').allTextContents(),
            labels: await page.locator("label > span").allTextContents(),
            visibility: await page.evaluate(() => document.visibilityState),
          }) + "\n",
        );
      }
    throw error;
  }
  report.checks.push({ name, passed: true });
  process.stdout.write(`PASS ${name}\n`);
}
async function ready(c) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const response = await c.request.get(`${origin}/api/me`);
      if (response.status() === 401) return;
    } catch {
      /* Wait for the real app and TLS bridge. */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Pilot app did not become ready");
}
const button = (page, key) => page.getByRole("button", { name: t[key], exact: true });
const longEmail = "pilot-household-contact-with-a-long-local-part@very-long-domain.example.test";
const longLabel = "Very long contact label for the pilot household";
const localPhone = "+972501234567";
const internationalPhone = "+442079460958";
async function checkHouseholdReflow(page, phone) {
  for (const width of [320, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
      `Household reflow at ${width}px`,
    );
    await page.getByText(longEmail, { exact: true }).first().waitFor();
    await page.getByText(longLabel, { exact: true }).first().waitFor();
    for (const href of [
      `tel:${phone}`,
      `https://wa.me/${phone.slice(1)}`,
      `mailto:${encodeURIComponent(longEmail)}`,
    ]) {
      const link = page.locator(`a[href="${href}"]`).first();
      await link.waitFor();
      const box = await link.evaluate((element) => {
        const { left, right } = element.getBoundingClientRect();
        return { left, right, width: element.offsetWidth, height: element.offsetHeight };
      });
      assert(
        box.width >= 44 && box.height >= 44 && box.left >= -0.1 && box.right <= width + 0.1,
        `Contact action fits and has a 44px target at ${width}px: ${JSON.stringify(box)}`,
      );
    }
  }
  await page.setViewportSize({ width: 390, height: 900 });
}
async function createLink(page) {
  await page.bringToFront();
  const responsePromise = page.waitForResponse(
    (r) => r.request().method() === "POST" && /\/invitations$/.test(new URL(r.url()).pathname),
  );
  await button(page, "inviteCreate").click();
  const response = await responsePromise;
  assert.equal(response.status(), 201);
  const data = await response.json();
  await page.getByRole("img", { name: t.inviteQrAlt }).waitFor();
  assert.match(
    await page.getByRole("link", { name: t.inviteWhatsApp, exact: true }).getAttribute("href"),
    /^https:\/\/wa\.me\//,
  );
  assert.match(
    await page.getByRole("link", { name: t.inviteEmail, exact: true }).getAttribute("href"),
    /^mailto:/,
  );
  return data.url;
}
async function approve(page, name) {
  await page.bringToFront();
  await button(page, "refreshManagement").click();
  const row = page.locator("li").filter({ has: page.locator("bdi").filter({ hasText: name }) });
  await row.getByRole("button", { name: t.inviteApprove, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: t.confirm, exact: true }).click();
  await row.getByText(t.inviteApproved, { exact: true }).waitFor();
}
try {
  const anonymous = await context();
  await ready(anonymous);
  await check("anonymous API and production development-route boundaries", async () => {
    assert.equal((await anonymous.request.get(`${origin}/api/me`)).status(), 401);
    assert.equal((await anonymous.request.get(`${origin}/api/management/projects`)).status(), 401);
    assert.equal(
      (await anonymous.request.post(`${origin}/api/dev/project-structure`, { data: {} })).status(),
      404,
    );
    const page = await anonymous.newPage();
    await page.goto(`${origin}/account`);
    assert.equal(new URL(page.url()).pathname, "/auth");
    await page.close();
  });
  await check(
    "Google OAuth start uses the configured HTTPS callback; no real consent claimed",
    async () => {
      const response = await anonymous.request.post(`${origin}/api/auth/sign-in/social`, {
        headers: { Origin: origin },
        data: { provider: "google", callbackURL: `${origin}/directory` },
      });
      assert.equal(response.status(), 200);
      const data = await response.json();
      const url = new URL(data.url);
      assert.equal(url.protocol, "https:");
      assert.equal(url.hostname, "accounts.google.com");
      assert.equal(url.searchParams.get("redirect_uri"), `${origin}/api/auth/callback/google`);
    },
  );
  const passwordContexts = {};
  for (const role of ["admin", "outsider"]) {
    await check(
      `${role === "admin" ? "desktop" : "mobile"}: ${role} sets a password and signs in with the same identity and permissions`,
      async () => {
        const c = await context(role, role === "outsider");
        passwordContexts[role] = c;
        const page = await c.newPage();
        const before = await (await c.request.get(`${origin}/api/me`)).json();
        const scopeBefore = await (await c.request.get(`${origin}/api/management/projects`)).json();
        assert.equal(scopeBefore.canCreateProject, role === "admin");
        assert.equal(scopeBefore.hasManagementAccess, role === "admin");
        await page.goto(`${origin}/account`);
        await page.getByLabel(t.newPassword, { exact: true }).fill("pilot-password-only-for-ci");
        await page
          .getByLabel(t.authConfirmPassword, { exact: true })
          .fill("pilot-password-only-for-ci");
        await button(page, "save").click();
        await page.getByRole("status").filter({ hasText: t.authPasswordSaved }).waitFor();
        await button(page, "signOut").click();
        await page.waitForURL(`${origin}/auth`);
        assert.equal((await c.request.get(`${origin}/api/me`)).status(), 401);
        assert.equal(await button(page, "signUp").count(), 0);
        await page.getByLabel(t.email, { exact: true }).fill(identities[role].email);
        await page.getByLabel(t.password, { exact: true }).fill("pilot-password-only-for-ci");
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        await button(page, "signIn").click();
        await page.waitForURL(`${origin}/directory`);
        const after = await (await c.request.get(`${origin}/api/me`)).json();
        assert.equal(after.user.id, before.user.id);
        const scopeAfter = await (await c.request.get(`${origin}/api/management/projects`)).json();
        assert.deepEqual(scopeAfter, scopeBefore);
        await page.goto(`${origin}/reset-password`);
        await page.getByRole("alert").filter({ hasText: t.authResetInvalid }).waitFor();
        await page.close();
      },
    );
  }
  const admin = passwordContexts.admin;
  const adminPage = await admin.newPage();
  let projectId, householdId, residentLink;
  const projectName = `Pilot ${crypto.randomUUID().slice(0, 8)}`;
  await check(
    "desktop: create project/building/apartments through the real setup wizard",
    async () => {
      await adminPage.goto(`${origin}/manage/setup`);
      await adminPage.getByLabel(t.projectName, { exact: true }).fill(projectName);
      await adminPage.getByLabel(t.city, { exact: true }).fill("Sderot");
      await button(adminPage, "editorNext").click();
      await adminPage.getByRole("button", { name: t.building, exact: true }).click();
      const buildingName = adminPage.getByRole("textbox", { name: t.building, exact: true });
      await buildingName.fill("Pilot A");
      await buildingName.press("Enter");
      await adminPage
        .getByRole("button", { name: `${t.editorAddUnit} Pilot A 0`, exact: true })
        .click();
      await adminPage
        .getByRole("button", { name: `${t.editorAddUnit} Pilot A 0`, exact: true })
        .click();
      await button(adminPage, "editorNext").click();
      await button(adminPage, "editorNext").click();
      await button(adminPage, "create").click();
      await adminPage.getByRole("link", { name: t.openProjectManagement, exact: true }).click();
      await adminPage.waitForURL((url) => /^\/manage\/project\/[0-9a-f-]{36}$/.test(url.pathname));
      projectId = new URL(adminPage.url()).pathname.split("/").at(-1);
      assert.match(projectId, /^[0-9a-f-]{36}$/);
      await adminPage.getByRole("link", { name: t.managementInvitationsTab, exact: true }).click();
      await adminPage.waitForURL(`${origin}/manage/invitations/${projectId}`);
    },
  );
  await check(
    "desktop: issue a recipient-bound building invitation with local QR and share links",
    async () => {
      await adminPage.bringToFront();
      // The create action opens a bottom sheet on mobile and a centered desktop dialog.
      await adminPage.setViewportSize({ width: 390, height: 844 });
      await button(adminPage, "inviteCreate").click();
      const dialog = adminPage.getByRole("dialog", { name: t.inviteCreate, exact: true });
      await dialog.waitFor();
      await dialog.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((animation) => animation.finished));
      });
      const mobileBox = await dialog.boundingBox();
      assert(mobileBox && Math.abs(mobileBox.y + mobileBox.height - 844) < 2);
      await dialog.getByRole("button", { name: t.cancel, exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      await adminPage.setViewportSize({ width: 1280, height: 900 });
      await button(adminPage, "inviteCreate").click();
      await dialog.waitFor();
      await dialog.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((animation) => animation.finished));
      });
      const desktopBox = await dialog.boundingBox();
      assert(desktopBox && Math.abs(desktopBox.y + desktopBox.height / 2 - 450) < 2);
      await adminPage
        .locator("label")
        .filter({ has: adminPage.getByText(t.building, { exact: true }) })
        .locator("select")
        .selectOption({ label: "Pilot A" });
      await adminPage
        .getByLabel(t.inviteRecipientEmail, { exact: true })
        .fill(identities.resident.email);
      residentLink = await createLink(adminPage);
    },
  );
  const resident = await context("resident", true);
  const residentPage = await resident.newPage();
  await check(
    "mobile: claim invitation and remain unauthorized until manager approval",
    async () => {
      await residentPage.goto(residentLink);
      await residentPage
        .locator("select")
        .selectOption({ label: `${t.floor} 0 · ${t.apartment} 1` });
      await residentPage.getByLabel(t.fullName, { exact: true }).fill("Pilot Resident");
      await residentPage.getByLabel(t.familyName, { exact: true }).fill("Pilot Household");
      await button(residentPage, "inviteSubmit").click();
      await residentPage.getByText(t.invitePending, { exact: true }).waitFor();
      const response = await resident.request.get(`${origin}/api/directory/projects`);
      assert.equal(response.status(), 200);
      assert.deepEqual((await response.json()).projects, []);
    },
  );
  await check(
    "desktop: manager approval creates residency without granting management rights",
    async () => {
      await approve(adminPage, "Pilot Resident");
      const response = await resident.request.get(`${origin}/api/households`);
      assert.equal(response.status(), 200);
      householdId = (await response.json()).households[0].id;
      assert.equal(
        (await resident.request.get(`${origin}/api/management/projects/${projectId}`)).status(),
        404,
      );
    },
  );
  await check("mobile: edit own contact details and persist visibility", async () => {
    await residentPage.goto(`${origin}/household`);
    await residentPage.locator(`a[href="/household/${householdId}"]`).click();
    await residentPage.getByRole("link", { name: t.homeEditContacts, exact: true }).click();
    await button(residentPage, "homeAddContact").click();
    const phone = residentPage.getByLabel(t.phone, { exact: true });
    await phone.fill("0501234567");

    const refresh = await residentPage.evaluateHandle((detailPath) => {
      const originalFetch = window.fetch;
      let release;
      const paused = new Promise((resolve) => {
        release = resolve;
      });
      const state = {
        started: false,
        resume() {
          window.fetch = originalFetch;
          release();
        },
      };
      window.fetch = async (input, options) => {
        if (
          typeof input === "string" &&
          new URL(input, window.location.href).pathname === detailPath &&
          options?.method === "GET"
        ) {
          state.started = true;
          await paused;
        }
        return originalFetch(input, options);
      };
      return state;
    }, `/api/households/${householdId}`);
    try {
      await residentPage.evaluate(() => window.dispatchEvent(new Event("focus")));
      await residentPage.waitForFunction((state) => state.started, refresh);
      assert.equal(await phone.isVisible(), true);
      assert.equal(await phone.inputValue(), "0501234567");
      assert.equal(await phone.evaluate((input) => input === document.activeElement), true);
    } finally {
      await refresh.evaluate((state) => state.resume());
      await refresh.dispose();
    }

    await residentPage
      .locator("label")
      .filter({ has: residentPage.getByRole("radio", { name: t.vis_project, exact: true }) })
      .click();
    await button(residentPage, "homeAddContact").click();
    const emailDraft = residentPage
      .getByRole("group", { name: t.homeAddContact, exact: true })
      .last();
    await emailDraft
      .getByRole("combobox", { name: t.homeContactKind, exact: true })
      .selectOption("email");
    await emailDraft.getByLabel(t.email, { exact: true }).fill(longEmail);
    await emailDraft.getByLabel(t.homeContactLabel, { exact: true }).fill(longLabel);
    await emailDraft
      .locator("label")
      .filter({ has: residentPage.getByRole("radio", { name: t.vis_project, exact: true }) })
      .click();

    await button(residentPage, "save").click();
    await residentPage.waitForURL(`${origin}/household/${householdId}`);
    const { ownContacts } = await (
      await resident.request.get(`${origin}/api/households/${householdId}`)
    ).json();
    assert.equal(ownContacts.find((contact) => contact.kind === "phone").visibility, "project");
    assert.equal(ownContacts.find((contact) => contact.kind === "email").value, longEmail);
    assert.equal(ownContacts.find((contact) => contact.kind === "phone").value, localPhone);
    await residentPage
      .getByRole("button", { name: t.homeEditContact.replace("{value}", localPhone), exact: true })
      .click();
    const editor = residentPage.getByRole("group", { name: t.homeContactEditor, exact: true });
    await editor.getByLabel(t.phone, { exact: true }).fill("0044 (20) 7946-0958");
    await button(editor, "save").click();
    await residentPage.locator(`a[href="tel:${internationalPhone}"]`).first().waitFor();
    await checkHouseholdReflow(residentPage, internationalPhone);
  });
  let familyLink;
  await check(
    "mobile: create a private child and issue an adult household invitation",
    async () => {
      await residentPage.getByRole("link", { name: t.familyManage, exact: true }).click();
      await button(residentPage, "familyAddChild").click();
      await residentPage.getByLabel(t.fullName, { exact: true }).fill("Private Pilot Child");
      await button(residentPage, "save").click();
      await residentPage.getByText("Private Pilot Child", { exact: true }).waitFor();
      await residentPage
        .getByLabel(t.inviteRecipientEmail, { exact: true })
        .fill(identities.family.email);
      familyLink = await createLink(residentPage);
      const directory = await (
        await resident.request.get(`${origin}/api/projects/${projectId}/directory`)
      ).json();
      assert.ok(!JSON.stringify(directory).includes("Private Pilot Child"));
    },
  );
  const family = await context("family", true);
  const familyPage = await family.newPage();
  await check("mobile: join the existing household by name-only request", async () => {
    await familyPage.goto(familyLink);
    await familyPage.getByLabel(t.fullName, { exact: true }).fill("Pilot Adult");
    assert.equal(await familyPage.getByLabel(t.familyName, { exact: true }).count(), 0);
    await button(familyPage, "inviteSubmit").click();
    await familyPage.getByText(t.invitePending, { exact: true }).waitFor();
    await approve(adminPage, "Pilot Adult");
    const mine = await (await family.request.get(`${origin}/api/households`)).json();
    assert.equal(mine.households[0].id, householdId);
    assert.equal(
      (await family.request.get(`${origin}/api/households/${householdId}/members`)).status(),
      404,
    );
  });
  await check(
    "mobile: search live directory and open the household without exposing child data",
    async () => {
      await familyPage.goto(`${origin}/directory`);
      await familyPage.getByLabel(t.search, { exact: true }).fill("Pilot Resident");
      await familyPage.getByRole("heading", { name: "Pilot Resident", exact: true }).waitFor();
      await familyPage.getByRole("link", { name: t.homeOpen, exact: true }).click();
      await familyPage.getByRole("heading", { name: "Pilot Household", exact: true }).waitFor();
      assert.equal(await familyPage.getByText("Private Pilot Child", { exact: true }).count(), 0);
      await checkHouseholdReflow(familyPage, internationalPhone);
      assert.equal(
        await familyPage
          .getByRole("button", {
            name: t.homeEditContact.replace("{value}", internationalPhone),
            exact: true,
          })
          .count(),
        0,
      );
    },
  );
  await check(
    "unlinked account and cross-origin writes cannot read or mutate the pilot household",
    async () => {
      // Sign-out revoked the fixture session. Use the session obtained by the password login.
      assert.equal((await passwordContexts.outsider.request.get(`${origin}/api/me`)).status(), 200);
      const response = await passwordContexts.outsider.request.get(
        `${origin}/api/households/${householdId}`,
      );
      assert.equal(response.status(), 404);
      assert.equal(response.headers()["cache-control"], "private, no-store");
      assert.equal(
        (
          await resident.request.patch(`${origin}/api/households/${householdId}`, {
            headers: { Origin: "https://attacker.example" },
            data: { action: "rename", name: "Denied", expected: "Pilot Household" },
          })
        ).status(),
        403,
      );
    },
  );
  await check("mobile: accept residency and a committee role using one link", async () => {
    await adminPage.bringToFront();
    await button(adminPage, "inviteCreate").click();
    const dialog = adminPage.getByRole("dialog", { name: t.inviteCreate, exact: true });
    await dialog
      .locator("label")
      .filter({ has: adminPage.getByText(t.building, { exact: true }) })
      .locator("select")
      .selectOption({ label: "Pilot A" });
    await dialog
      .locator("label")
      .filter({ has: adminPage.getByText(t.apartment, { exact: true }) })
      .locator("select")
      .selectOption({ label: `${t.floor} 0 · ${t.apartment} 2` });
    await dialog
      .getByLabel(t.inviteRecipientEmail, { exact: true })
      .fill(identities.outsider.email);
    await dialog
      .locator("label")
      .filter({ has: adminPage.getByText(t.inviteAdditionalStaff, { exact: true }) })
      .locator("select")
      .selectOption("building_manager");
    const personalLink = await createLink(adminPage);
    const outsider = passwordContexts.outsider;
    const page = await outsider.newPage();
    await page.bringToFront();
    await page.goto(personalLink);
    await page.getByText(t.joinPersonalNotice, { exact: true }).waitFor();
    const before = await (await outsider.request.get(`${origin}/api/households`)).json();
    assert.deepEqual(before.households, []);
    await page.getByLabel(t.fullName, { exact: true }).fill("Pilot Apartment Resident");
    await page.getByLabel(t.familyName, { exact: true }).fill("Pilot Apartment Household");
    await page.getByText(t.building_manager, { exact: false }).waitFor();
    await button(page, "joinCombinedAccept").click();
    await page.getByText(t.inviteApproved, { exact: true }).waitFor();
    await page.reload();
    await page.getByText(t.inviteApproved, { exact: true }).waitFor();
    await page.getByRole("link", { name: t.homeMyContacts, exact: true }).waitFor();
    await page.getByRole("link", { name: t.openBook, exact: true }).waitFor();
    await page.getByRole("link", { name: t.openProjectManagement, exact: true }).waitFor();
    assert.equal(
      (await outsider.request.get(`${origin}/api/management/projects/${projectId}`)).status(),
      200,
    );
    const after = await (await outsider.request.get(`${origin}/api/households`)).json();
    assert.equal(after.households.length, 1);
    assert.notEqual(after.households[0].id, householdId);
  });
  await check("no browser runtime errors in the full desktop/mobile journey", async () => {
    assert.deepEqual(runtimeErrors, []);
  });
  report.passed = true;
} finally {
  await Promise.all(contexts.map((c) => c.close()));
  await browser.close();
  await mkdir(output, { recursive: true });
  await writeFile(join(output, "pilot-smoke.json"), JSON.stringify(report, null, 2));
}
