import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LABELS } from "@/server/auth/permissions";
import { findInvite } from "@/server/services/accounts";
import { AcceptInviteForm } from "./accept-invite-form";

export const metadata: Metadata = { title: "Accept invitation" };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const invite = await findInvite(token);

  if (!invite) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>This link has expired</CardTitle>
          <CardDescription>
            Invitation links work once and expire after 7 days. Ask your manager for a new one, or sign in if you
            already set a password.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Welcome, {invite.user.name.split(" ")[0]}</CardTitle>
        <CardDescription>
          {invite.user.organization.name} invited you as <strong>{ROLE_LABELS[invite.user.role]}</strong>. Choose a
          password to finish setting up <strong>{invite.user.email}</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AcceptInviteForm token={token} />
      </CardContent>
    </Card>
  );
}
