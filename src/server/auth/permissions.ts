import type { Role } from "@/generated/prisma/enums";

/**
 * Deny-by-default permission matrix (PRD §7). Every server action and page
 * names the permission it needs; roles not listed for a permission are denied.
 */
export const PERMISSIONS = {
  "dashboard.view": ["OWNER", "MANAGER", "ACCOUNTANT"],
  "property.view": ["OWNER", "MANAGER", "ACCOUNTANT"],
  "property.manage": ["OWNER", "MANAGER"],
  "resident.view": ["OWNER", "MANAGER", "ACCOUNTANT"],
  "resident.manage": ["OWNER", "MANAGER"],
  "resident.import": ["OWNER", "MANAGER"],
  "stay.manage": ["OWNER", "MANAGER"],
  "billing.view": ["OWNER", "MANAGER", "ACCOUNTANT"],
  "billing.manage": ["OWNER", "ACCOUNTANT", "MANAGER"],
  "payment.record": ["OWNER", "ACCOUNTANT", "MANAGER"],
  "payment.reverse": ["OWNER", "ACCOUNTANT"],
  "ledger.adjust": ["OWNER", "ACCOUNTANT"],
  "settlement.prepare": ["OWNER", "MANAGER", "ACCOUNTANT"],
  "settlement.approve": ["OWNER", "ACCOUNTANT"],
  "expense.view": ["OWNER", "ACCOUNTANT", "MANAGER"],
  "expense.manage": ["OWNER", "ACCOUNTANT"],
  "report.view": ["OWNER", "ACCOUNTANT"],
  "ticket.view": ["OWNER", "MANAGER", "MAINTENANCE"],
  "ticket.manage": ["OWNER", "MANAGER"],
  "ticket.work": ["OWNER", "MANAGER", "MAINTENANCE"],
  "announcement.view": ["OWNER", "MANAGER", "ACCOUNTANT", "MAINTENANCE"],
  "announcement.manage": ["OWNER", "MANAGER"],
  "staff.manage": ["OWNER"],
  "audit.view": ["OWNER"],
  "portal.use": ["RESIDENT"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export const STAFF_ROLES = ["MANAGER", "ACCOUNTANT", "MAINTENANCE"] as const satisfies readonly Role[];

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner",
  MANAGER: "Manager",
  ACCOUNTANT: "Accountant",
  MAINTENANCE: "Maintenance",
  RESIDENT: "Resident",
};

/** Where a user lands after signing in. */
export function homePathFor(role: Role): string {
  switch (role) {
    case "RESIDENT":
      return "/portal";
    case "MAINTENANCE":
      return "/tickets";
    default:
      return "/dashboard";
  }
}
