import type { Metadata } from "next";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/display";
import { Pill } from "@/components/status";
import { ROLE_LABELS } from "@/server/auth/permissions";
import { requirePage } from "@/server/auth/session";
import { formatDateTime } from "@/server/domain/dates";
import { propertyOptions } from "@/server/services/properties";
import { listStaff } from "@/server/services/staff";
import { EditStaffDialog, InviteStaffDialog, ReissueInvite, ToggleActive } from "./staff-dialogs";

export const metadata: Metadata = { title: "Staff & access" };

export default async function StaffPage() {
  const ctx = await requirePage("staff.manage");
  const [staff, properties] = await Promise.all([listStaff(ctx), propertyOptions(ctx)]);
  return (
    <>
      <PageHeader
        title="Staff & access"
        description="Least privilege: each person sees only their role's screens and their assigned properties."
        actions={properties.length > 0 ? <InviteStaffDialog properties={properties} /> : null}
      />
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">Properties</TableHead>
              <TableHead className="hidden lg:table-cell">Last sign-in</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {staff.map((user) => {
              const isOwner = user.role === "OWNER";
              const pending = !user.passwordHash;
              return (
                <TableRow key={user.id} className={user.isActive ? undefined : "text-muted-foreground"}>
                  <TableCell>
                    <div className="font-medium">
                      {user.name}
                      {user.id === ctx.userId ? <span className="text-xs text-muted-foreground"> (you)</span> : null}
                    </div>
                    <div className="text-xs text-muted-foreground">{user.email}</div>
                  </TableCell>
                  <TableCell>{ROLE_LABELS[user.role]}</TableCell>
                  <TableCell className="hidden max-w-64 text-sm md:table-cell">
                    {isOwner ? "All" : user.propertyAccess.map((a) => a.property.name).join(", ") || "None"}
                  </TableCell>
                  <TableCell className="hidden text-sm lg:table-cell">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Never"}</TableCell>
                  <TableCell>
                    {!user.isActive ? <Pill>Deactivated</Pill> : pending ? <Pill tone="info">Invited</Pill> : <Pill tone="success">Active</Pill>}
                  </TableCell>
                  <TableCell className="text-right">
                    {isOwner ? null : (
                      <div className="flex justify-end gap-1">
                        {user.isActive ? (
                          <EditStaffDialog
                            user={{ id: user.id, name: user.name, role: user.role, propertyIds: user.propertyAccess.map((a) => a.property.id) }}
                            properties={properties}
                          />
                        ) : null}
                        {user.isActive && pending ? <ReissueInvite userId={user.id} name={user.name} /> : null}
                        <ToggleActive userId={user.id} name={user.name} active={user.isActive} />
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
