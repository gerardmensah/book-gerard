// Builds the clean e2e database before the app starts (run by playwright.config.ts).
import { resetTestDb } from "../db/global-setup";

resetTestDb("bookgerard_e2e").then((url) => console.log("e2e database ready:", url));
