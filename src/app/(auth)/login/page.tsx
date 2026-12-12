import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DemoLogin } from "@/components/demo-login";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

async function DemoNotice({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  return params.demo === "unavailable" ? (
    <p role="alert" className="mb-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
      The demo data has not been loaded on this server. Run <code>npm run db:seed</code> first.
    </p>
  ) : null;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>Welcome back. Use the email you were invited with.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense>
            <DemoNotice searchParams={props.searchParams} />
          </Suspense>
          <Suspense>
            <LoginForm />
          </Suspense>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            New here?{" "}
            <Link href="/register" className="font-medium text-primary hover:underline">
              Create an organization
            </Link>
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Explore the demo</CardTitle>
          <CardDescription>One click signs you in as a role of the sample organization.</CardDescription>
        </CardHeader>
        <CardContent>
          <DemoLogin />
        </CardContent>
      </Card>
    </div>
  );
}
