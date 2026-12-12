import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";

const DB = `postgres://postgres@127.0.0.1:${process.env.LOCAL_DB_PORT || "54329"}/bookgerard_e2e`;
const sql = postgres(DB, { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());
test.use({ viewport: { width: 1280, height: 900 }, isMobile: false });

async function signIn(browser: Browser, email: string, geo?: { latitude: number; longitude: number }): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...(geo ? { geolocation: geo, permissions: ["geolocation"] } : {}) });
  await context.addInitScript(() => localStorage.setItem("bg_cookie_ok", "1"));
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator('[data-testid="demo-all"] summary').click();
  await page.locator(`[data-email="${email}"]`).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}

test("hotel books a guest on account -> trip -> admin invoices -> hotel downloads the PDF", async ({ browser }) => {
  const admin = await signIn(browser, "gerard@bookgerard.test", { latitude: 51.5079, longitude: -0.0877 });
  await admin.goto("/driver");
  if ((await admin.getByTestId("driver-state").getAttribute("data-status")) === "offline") await admin.getByTestId("go-available").click();
  await expect(admin.getByTestId("driver-state")).toHaveAttribute("data-status", "available");

  const hotel = await signIn(browser, "frontdesk@thameside-hotel.test");
  await expect(hotel).toHaveURL(/\/business$/);
  const before = await hotel.getByTestId("guest-ride").count();
  await hotel.getByTestId("book-guest").click();
  await hotel.getByTestId("pickup").fill("Savoy");
  await hotel.getByTestId("pickup-option").first().click();
  await hotel.getByTestId("dropoff").fill("Heathrow Airport Terminal 5");
  await hotel.getByTestId("dropoff-option").first().click();
  await expect(hotel.getByTestId("quote")).toContainText("Heathrow drop-off");
  await hotel.getByTestId("passenger-name").fill("Ms Guest Example");
  await hotel.getByTestId("passenger-phone").fill("+447700900123");
  await expect(hotel.getByTestId("pay-account")).toBeVisible();
  await hotel.getByTestId("request-ride").click();
  await hotel.waitForURL(/\/booking\//);
  const bookingId = hotel.url().split("/").pop()!;

  await admin.getByTestId("accept-offer").click();
  for (const step of ["en_route", "arrived", "on_board", "complete"]) await admin.getByTestId(`step-${step}`).click();
  await expect(hotel.getByTestId("booking-status")).toHaveAttribute("data-status", "completed", { timeout: 15_000 });
  await expect(hotel.getByTestId("receipt-card")).toContainText("business account");
  await hotel.goto("/business");
  await expect(hotel.getByTestId("guest-ride")).toHaveCount(before + 1);

  // Another hotel cannot see it.
  const other = await signIn(browser, "concierge@kingsway-suites.test");
  await expect(other.getByTestId("guest-ride")).toHaveCount(0);
  expect((await other.goto(`/booking/${bookingId}`))!.status()).toBe(404);

  // Admin: live map, booking record + audit log, CSV export.
  await admin.goto("/admin");
  await expect(admin.getByTestId("live-state")).toContainText("Demo mode");
  await expect(admin.getByTestId("live-drivers")).toContainText("Gerard");
  await expect(admin.getByTestId("expiry-alerts")).toContainText("insurance");
  await admin.goto(`/admin/bookings/${bookingId}`);
  await expect(admin.getByTestId("audit-row").first()).toContainText("booking recorded");
  await expect(admin.getByTestId("audit-row").last()).toContainText("status completed");
  const csvRes = await admin.request.get("/api/admin/export?kind=bookings");
  expect(csvRes.headers()["content-type"]).toContain("text/csv");
  const csvText = await csvRes.text();
  expect(csvText.split("\r\n")[0]).toContain("booking_made_at,how_booked,passenger_name");
  expect(csvText).toContain("Ms Guest Example");
  expect(csvText).toContain("DEMO-PHV-000001");

  // Admin invoices last month's seeded on-account rides; the hotel downloads the PDF.
  await sql`update bookings set completed_at = date_trunc('month', now()) - interval '10 days' where business_account_id is not null and payment_method = 'account' and id <> ${bookingId}`;
  await admin.goto("/admin/businesses");
  const card = admin.getByTestId("business-Thameside Hotel");
  await card.getByTestId("generate-invoice").click();
  await expect(admin.getByTestId("flash-ok")).toContainText("Invoice INV-");
  await expect(card.getByTestId("invoice-row")).toHaveCount(1);
  const [inv] = await sql`select id, total_pence, number from invoices`;
  expect(inv.total_pence).toBe(3320 + 1730);

  await hotel.goto(`/business/statements?month=${new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 7)}`);
  const pdf = await hotel.request.get(`/api/invoices/${inv.id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  expect((await other.request.get(`/api/invoices/${inv.id}/pdf`)).status()).toBe(404);
  const customer = await signIn(browser, "tom.customer@bookgerard.test");
  expect((await customer.request.get("/api/admin/export?kind=bookings")).status()).toBe(403);
  expect((await customer.request.get(`/api/invoices/${inv.id}/pdf`)).status()).toBe(404);
});

test("admin changes pricing and the quote changes; unverified driver is blocked; complaint is logged", async ({ browser }) => {
  const admin = await signIn(browser, "gerard@bookgerard.test");
  const quote = async () => (await (await admin.request.post("/api/quote", { data: { pickup: { address: "The Shard", lat: 51.5045, lng: -0.0865 }, dropoff: { address: "Canary Wharf", lat: 51.5054, lng: -0.0235 }, addons: [] } })).json()).totalPence as number;
  const before = await quote();
  await admin.goto("/admin/pricing");
  await admin.locator('[name="base_fare"]').fill("9.00");
  await admin.getByTestId("save-pricing").click();
  await expect(admin.getByTestId("flash-ok")).toContainText("Pricing saved");
  expect(await quote()).toBe(before + 500);
  await admin.locator('[name="base_fare"]').fill("4.00");
  await admin.getByTestId("save-pricing").click();
  await expect(admin.getByTestId("flash-ok")).toBeVisible();

  // Settings: operator licence number flows through to the public footer.
  await admin.goto("/admin/settings");
  await admin.locator('[name="tfl_operator_licence"]').fill("TEST-OP-0001");
  await admin.getByTestId("save-settings").click();
  await expect(admin.getByTestId("flash-ok")).toBeVisible();
  await admin.goto("/help");
  await expect(admin.locator("footer")).toContainText("TEST-OP-0001");

  // A driver whose insurance is rejected cannot go available.
  const [k] = await sql`select d.id from drivers d where d.display_name = 'Kwame'`;
  await sql`update driver_documents set status = 'pending' where driver_id = ${k.id} and doc_type = 'insurance'`;
  const kwame = await signIn(browser, "kwame.driver@bookgerard.test");
  await expect(kwame.getByTestId("eligibility-block")).toContainText("waiting to be verified");
  await expect(kwame.getByTestId("go-available")).toBeDisabled();
  expect((await kwame.request.post("/api/driver", { data: { action: "status", available: true } })).status()).toBe(409);
  await admin.goto("/admin/drivers");
  await expect(admin.getByTestId("driver-Kwame").getByTestId("eligible")).toHaveText("Blocked from jobs");
  await admin.getByTestId("driver-Kwame").getByTestId("verify-insurance").click();
  await expect(admin.getByTestId("driver-Kwame").getByTestId("eligible")).toHaveText("Can take jobs");
  await kwame.reload();
  await expect(kwame.getByTestId("go-available")).toBeEnabled();

  // Complaint from a customer shows up for the admin, who resolves it.
  const customer = await signIn(browser, "amara.customer@bookgerard.test");
  await customer.goto("/help");
  await customer.locator("#description").fill("The driver was ten minutes late for my pickup.");
  await customer.getByTestId("submit-complaint").click();
  await expect(customer.getByTestId("flash-ok")).toContainText("CP-");
  await admin.goto("/admin/complaints");
  const item = admin.getByTestId("complaint").filter({ hasText: "ten minutes late" });
  await item.locator('[name="note"]').fill("Called the customer and apologised.");
  await item.locator('[name="status"]').selectOption("resolved");
  await item.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByTestId("complaint").filter({ hasText: "ten minutes late" })).toHaveCount(0);
  const [c] = await sql`select status, (select count(*) from complaint_notes n where n.complaint_id = c.id)::int as notes from complaints c where description like '%ten minutes late%'`;
  expect(c).toMatchObject({ status: "resolved", notes: 1 });

  // GDPR: data export and legal placeholders.
  const data = await (await customer.request.get("/api/account/export")).json();
  expect(data.profile.email).toBe("amara.customer@bookgerard.test");
  expect(data.bookings.every((b: { customer_id: string }) => b.customer_id === data.profile.id)).toBe(true);
  await customer.goto("/legal/privacy");
  await expect(customer.getByTestId("solicitor-notice")).toContainText("must be reviewed and approved by a solicitor");
});
