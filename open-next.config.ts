import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Every page is rendered on demand, so no incremental cache is needed.
export default defineCloudflareConfig({});
