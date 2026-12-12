import { config } from "dotenv";

// Integration tests always use the dedicated test database, never the dev one.
config({ path: ".env.test", override: true, quiet: true });
