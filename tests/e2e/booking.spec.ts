import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";

const DB = `postgres://postgres@127.0.0.1:${process.env.LOCAL_DB_PORT || "54329"}/bookgerard_e2e`;
const sql = postgres(DB, { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());

async function signIn(browser: Browser, email: string, opts: { geo?: { latitude: number; longitude: number } } = {}): Promise<Page> {
  const context = await browser.newContext({ ...(opts.geo ? { geolocation: opts.geo, permissions: ["geolocation"] } : {}) });
  await context.addInitScript(() => localStorage.setItem("bg_cookie_ok", "1"));
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator('[data-testid="demo-all"] summary').click();
  await page.locator(`[data-email="${email}"]`).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}

async function choosePlace(page: Page, field: "pickup" | "dropoff", text: string) {
  await page.getByTestId(field).fill(text);
  await page.getByTestId(`${field}-option`).first().click();
}

test("customer books -> driver accepts -> trip completes -> payment captured -> receipt sent", async ({ browser }) => {
  // --- driver (Gerard, owner-operator) opens the driver app near London Bridge
  const driver = await signIn(browser, "gerard@bookgerard.test", { geo: { latitude: 51.5079, longitude: -0.0877 } });
  await driver.goto("/driver");
  await expect(driver.getByTestId("driver-state")).toHaveAttribute("data-status", "available");

  // --- customer sees the demo banner, the live driver and gets a fare
  const customer = await signIn(browser, "amara.customer@bookgerard.test");
  await expect(customer.getByTestId("demo-banner")).toContainText("Demo – not taking bookings yet");
  await expect(customer.getByTestId("driver-status")).toHaveAttribute("data-status", "available");
  await expect(customer.getByTestId("marker-driver")).toBeVisible();
  await choosePlace(customer, "pickup", "Shard");
  await choosePlace(customer, "dropoff", "Canary Wharf");
  await customer.getByTestId("ride-now").click(); // book-ahead is the default; this test rides now
  await expect(customer.getByTestId("fare")).toContainText("£");
  await expect(customer.getByTestId("driver-eta")).toContainText("to pickup");
  // price beat: a made-up low price is refused, a fair one is beaten
  const full = Number((await customer.getByTestId("fare").innerText()).replace(/[^0-9.]/g, ""));
  await customer.getByTestId("price-beat-input").fill("3.00");
  await customer.getByTestId("price-beat-go").click();
  await expect(customer.getByTestId("price-beat-result")).toHaveAttribute("data-status", "cannot_beat");
  await expect(customer.getByTestId("fare")).toContainText(full.toFixed(2));
  await customer.getByRole("button", { name: "Remove" }).click();
  await customer.getByTestId("price-beat-input").fill((full * 0.95).toFixed(2));
  await customer.getByTestId("price-beat-go").click();
  await expect(customer.getByTestId("price-beat-result")).toHaveAttribute("data-status", "beaten");
  const beaten = Number((await customer.getByTestId("fare").innerText()).replace(/[^0-9.]/g, ""));
  expect(beaten).toBeLessThan(full * 0.9);
  await customer.getByTestId("addon-child_seat").check();
  await expect(customer.getByTestId("quote")).toContainText("Child seat");
  await customer.getByTestId("request-ride").click();
  await customer.waitForURL(/\/booking\/[0-9a-f-]{36}$/);
  const bookingId = customer.url().split("/").pop()!;
  await expect(customer.getByTestId("booking-status")).toHaveAttribute("data-status", "requested");

  // The booking is on record before any trip starts.
  const [recorded] = await sql`select data from booking_events where booking_id = ${bookingId} and event_type = 'booking_recorded'`;
  expect(recorded.data.record.passenger_name).toBe("Amara Okafor");
  expect(recorded.data.record.booking_source).toBe("app");

  // --- driver gets the offer with a countdown and accepts
  await expect(driver.getByTestId("offer-card")).toBeVisible({ timeout: 15_000 });
  await expect(driver.getByTestId("offer-countdown")).toContainText("s");
  await driver.getByTestId("accept-offer").click();
  await expect(driver.getByTestId("trip-card")).toHaveAttribute("data-status", "accepted");

  // --- customer gets the TfL confirmation details
  await expect(customer.getByTestId("booking-status")).toHaveAttribute("data-status", "accepted", { timeout: 15_000 });
  await expect(customer.getByTestId("conf-driver")).toHaveText("Gerard");
  await expect(customer.getByTestId("conf-phv")).toHaveText("DEMO-PHV-000001");
  await expect(customer.getByTestId("conf-reg")).toHaveText("DE70 MOX");
  await expect(customer.getByTestId("conf-operator")).toHaveText("Mensah Labs");
  await expect(customer.getByTestId("confirmation")).toContainText("Black Toyota Prius");
  await expect(customer.getByTestId("marker-driver")).toBeVisible();

  // --- trip flow
  await expect(driver.getByTestId("nav-google")).toHaveAttribute("href", /google\.com\/maps\/dir/);
  await expect(driver.getByTestId("nav-waze")).toHaveAttribute("href", /waze\.com/);
  await expect(driver.getByTestId("nav-apple")).toHaveAttribute("href", /maps\.apple\.com/);
  await driver.getByTestId("step-en_route").click();
  await expect(customer.getByTestId("booking-status")).toHaveAttribute("data-status", "en_route", { timeout: 15_000 });
  await driver.getByTestId("step-arrived").click();
  await expect(driver.getByTestId("waiting-timer")).toBeVisible();
  await expect(customer.getByTestId("booking-status")).toHaveAttribute("data-status", "arrived", { timeout: 15_000 });
  await driver.getByTestId("step-on_board").click();
  await expect(driver.getByTestId("trip-card")).toHaveAttribute("data-status", "on_board");
  await driver.getByTestId("step-complete").click();
  await expect(driver.getByTestId("trip-card")).toHaveCount(0);
  await expect(driver.getByTestId("driver-state")).toHaveAttribute("data-status", "available");

  // --- payment captured and receipt sent
  await expect(customer.getByTestId("booking-status")).toHaveAttribute("data-status", "completed", { timeout: 15_000 });
  await expect(customer.getByTestId("payment-status")).toHaveAttribute("data-status", "captured");
  await expect(customer.getByTestId("final-fare")).toContainText("£");
  const [pay] = await sql`select status, amount_captured_pence, receipt_number, receipt_sent_at from payments where booking_id = ${bookingId}`;
  expect(pay.status).toBe("captured");
  expect(pay.amount_captured_pence).toBeGreaterThan(0);
  expect(pay.receipt_sent_at).toBeTruthy();
  const receipts = await sql`select channel, recipient, body from notifications where booking_id = ${bookingId} and template = 'receipt'`;
  expect(receipts.map((r) => r.channel).sort()).toEqual(["email", "sms"]);
  expect(receipts.find((r) => r.channel === "email")!.recipient).toBe("amara.customer@bookgerard.test");
  expect(receipts.find((r) => r.channel === "email")!.body).toContain(pay.receipt_number);
  const confirmation = await sql`select body from notifications where booking_id = ${bookingId} and template = 'booking_confirmation' and channel = 'email'`;
  for (const must of ["Mensah Labs", "Gerard", "DEMO-PHV-000001", "Toyota", "Prius", "Black", "DE70 MOX", "Pickup time", "Fare estimate"]) expect(confirmation[0].body).toContain(must);

  // --- customer rates the trip
  await customer.getByTestId("star-5").click();
  await customer.getByTestId("submit-rating").click();
  await expect(customer.getByText("Thanks for your rating")).toBeVisible();
  expect((await sql`select stars from ratings where booking_id = ${bookingId}`)[0].stars).toBe(5);

  // --- another customer cannot open this booking, and customers cannot open admin or driver areas
  const stranger = await signIn(browser, "tom.customer@bookgerard.test");
  expect((await stranger.goto(`/booking/${bookingId}`))!.status()).toBe(404);
  expect((await stranger.request.get(`/api/bookings/${bookingId}`)).status()).toBe(404);
  await stranger.goto("/admin");
  await expect(stranger).toHaveURL(/\/$/);
  expect((await stranger.request.get("/api/driver/state")).status()).toBe(403);
});

test("driver offline -> only book ahead is offered; decline -> customer is pointed to scheduling", async ({ browser }) => {
  const driver = await signIn(browser, "gerard@bookgerard.test", { geo: { latitude: 51.5079, longitude: -0.0877 } });
  await driver.goto("/driver");
  await driver.getByTestId("go-offline").click();
  await expect(driver.getByTestId("driver-state")).toHaveAttribute("data-status", "offline");

  const customer = await signIn(browser, "amara.customer@bookgerard.test");
  await expect(customer.getByTestId("driver-status")).toHaveAttribute("data-status", "offline");
  await expect(customer.getByTestId("ride-now")).toBeDisabled();
  await expect(customer.getByTestId("offline-note")).toContainText("book ahead");
  await expect(customer.getByTestId("marker-driver")).toHaveCount(0);

  await driver.getByTestId("go-available").click();
  await expect(driver.getByTestId("driver-state")).toHaveAttribute("data-status", "available");
  await expect(customer.getByTestId("driver-status")).toHaveAttribute("data-status", "available", { timeout: 15_000 });
  await choosePlace(customer, "pickup", "Paddington");
  await choosePlace(customer, "dropoff", "Savoy");
  await customer.getByTestId("ride-now").click();
  await customer.getByTestId("request-ride").click();
  await customer.waitForURL(/\/booking\//);
  await driver.getByTestId("decline-offer").click();
  await expect(customer.getByTestId("booking-status")).toHaveAttribute("data-status", "unfulfilled", { timeout: 15_000 });
  await expect(customer.getByTestId("book-ahead-link")).toBeVisible();
});

test("splash -> pick who you are -> a screenshot of another app's price is read on the phone", async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem("bg_cookie_ok", "1"));
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForURL(/\/login/); // nobody sees the app before saying who they are
  await expect(page.getByTestId("splash")).toBeAttached();
  await expect(page.getByRole("heading", { name: "Who are you?" })).toBeVisible();
  await page.getByTestId("role-driver").click();
  await page.waitForURL(/\/driver/);
  await context.clearCookies();
  await page.goto("/login");
  await page.getByTestId("role-customer").click();
  await page.waitForURL((u) => u.pathname === "/");

  // A stand-in screenshot: a price list like a ride app shows.
  const shot = await context.newPage();
  await shot.setViewportSize({ width: 390, height: 700 });
  await shot.setContent(`<body style="margin:0;font-family:Arial,sans-serif;background:#fff;color:#000">
    <div style="padding:18px 20px;font-size:20px;font-weight:700">Choose a ride</div>
    ${[["Saver", "£27.94", "4 min away"], ["Comfort", "£34.10", "6 min away"], ["Exec", "£52.75", "9 min away"]]
      .map(([n, p, t]) => `<div style="display:flex;justify-content:space-between;padding:18px 20px;border-top:1px solid #ddd;font-size:22px"><div><b>${n}</b><div style="font-size:14px;color:#555">${t}</div></div><b>${p}</b></div>`).join("")}
    <div style="margin:24px 20px;padding:16px;background:#000;color:#fff;text-align:center;font-size:18px;border-radius:8px">Confirm Saver</div></body>`);
  const png = await shot.screenshot();
  await shot.close();
  await page.getByTestId("price-beat-file").setInputFiles({ name: "price.png", mimeType: "image/png", buffer: png });
  await expect(page.getByTestId("price-beat-read")).toContainText("£27.94", { timeout: 60_000 });
  await expect(page.getByTestId("price-beat-input")).toHaveValue("27.94");
  await context.close();
});
