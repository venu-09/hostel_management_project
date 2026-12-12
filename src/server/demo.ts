/**
 * Demo accounts created by `npm run db:seed`, so reviewers can explore every
 * role without registering. Safe to import from client components: it holds
 * no credentials. The shared demo password lives in prisma/seed.ts and the
 * demo sign-in action.
 */
export const DEMO_ACCOUNTS = [
  { role: "OWNER", email: "owner@demo.hostelhub.app", name: "Priya Raman", label: "Owner", blurb: "Full access, approvals, staff" },
  { role: "MANAGER", email: "manager@demo.hostelhub.app", name: "Arjun Mehta", label: "Manager", blurb: "Beds, residents, operations" },
  { role: "ACCOUNTANT", email: "accounts@demo.hostelhub.app", name: "Lakshmi Iyer", label: "Accountant", blurb: "Billing, payments, reports" },
  { role: "MAINTENANCE", email: "maintenance@demo.hostelhub.app", name: "Ravi Kumar", label: "Maintenance", blurb: "Assigned repairs only" },
  { role: "RESIDENT", email: "resident@demo.hostelhub.app", name: "Ananya Gupta", label: "Resident", blurb: "Own room, dues, complaints" },
] as const;

export type DemoRole = (typeof DEMO_ACCOUNTS)[number]["role"];
