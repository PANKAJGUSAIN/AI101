import { expect, test } from "@playwright/test";

const session = {
  access_token: "mock-access",
  refresh_token: "mock-refresh",
  expires_in: 3600,
  token_type: "bearer",
  user: { id: "mock-user", email: "user@example.com" },
};

test.use({ baseURL: "http://127.0.0.1:4174" });

test("a cancelled OAuth callback offers a retry without exposing provider details", async ({ page }) => {
  await page.goto("/auth/callback?error=access_denied&error_description=private");
  await expect(page).toHaveURL("/signin");
  await expect(page.getByRole("status")).toContainText("Sign-in didn’t finish");
  await expect(page.locator("body")).not.toContainText("private");
});

for (const mode of ["signin", "signup"]) {
  for (const provider of ["Google", "GitHub"]) {
    test(`${provider} ${mode} uses PKCE and preserves the session until sign-out`, async ({ page }) => {
      let exchanges = 0;

      await page.route("**/auth/v1/authorize?**", async (route) => {
        const params = new URL(route.request().url()).searchParams;
        expect(params.get("provider")).toBe(provider.toLowerCase());
        expect(params.get("code_challenge_method")).toBe("s256");
        expect(params.get("code_challenge")).toBeTruthy();
        const callback = new URL("/auth/callback", page.url());
        expect(params.get("redirect_to")).toBe(callback.href);
        await route.fulfill({ status: 302, headers: { location: callback.href + "?code=mock-code" } });
      });

      await page.route("**/auth/v1/token?grant_type=pkce", async (route) => {
        exchanges++;
        expect(route.request().postDataJSON()).toMatchObject({
          auth_code: "mock-code",
          code_verifier: expect.any(String),
        });
        await route.fulfill({
          json: session,
        });
      });

      await page.route("**/auth/v1/logout**", (route) => route.fulfill({ status: 204 }));
      await page.goto("/" + mode);
      await page.getByRole("button", { name: new RegExp(`with ${provider}`) }).click();
      await expect(page).toHaveURL("/");
      expect(exchanges).toBe(1);
      await page.reload();
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
    });
  }

  test(`Email ${mode} allows retry and preserves leading zeros`, async ({ page }) => {
    const email = "user@example.com";

    await page.route("**/auth/v1/otp**", (route) => {
      expect(route.request().postDataJSON().email).toBe(email);

      return route.fulfill({ json: {} });
    });
    await page.route("**/auth/v1/verify**", (route) => {
      const body = route.request().postDataJSON();
      expect(body).toMatchObject({ email, type: "email" });

      if (body.token === "123456") {
        return route.fulfill({ status: 403, json: { message: "Expired" } });
      }

      expect(body.token).toBe("01234567");

      return route.fulfill({ json: session });
    });
    await page.clock.install();
    await page.goto("/" + mode);
    await page.getByLabel("Email address").fill(email);
    await page.getByText("Continue with email").click();
    await page.getByLabel("One-time code").fill("123456");
    await page.getByText("Verify code").click();
    await expect(page.getByRole("status")).toContainText("Couldn’t verify");
    const resend = page.getByRole("button", { name: /^Resend code/ });
    await expect(resend).toBeDisabled();
    await page.clock.fastForward(60_000);
    await expect(resend).toHaveText("Resend code");
    await resend.click();
    await expect(resend).toHaveText(/Resend code in \d+s/);
    await expect(resend).toBeDisabled();
    await expect(page.getByLabel("One-time code")).toHaveValue("");
    await page.getByLabel("One-time code").fill("01234567");
    await page.getByText("Verify code").click();
    await expect(page).toHaveURL("/");
    await page.reload();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });
}

test("can change email and recover from a rate limit", async ({ page }) => {
  await page.route("**/auth/v1/otp**", (route) => {
    if (route.request().postDataJSON().email === "limited@example.com") {
      return route.fulfill({ status: 429, json: { message: "Rate limited" } });
    }

    return route.fulfill({ json: {} });
  });
  await page.goto("/signin");
  await page.getByLabel("Email address").fill("limited@example.com");
  await page.getByText("Continue with email").click();
  await expect(page.getByRole("status")).toContainText("Too many attempts");
  await page.getByLabel("Email address").fill("new@example.com");
  await page.getByText("Continue with email").click();
  await page.getByText("Change email").click();
  await expect(page.getByLabel("Email address")).toHaveValue("new@example.com");
});
