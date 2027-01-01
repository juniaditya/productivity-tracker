import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // These open without a login: Android reads the manifest and assetlinks.json to verify the app,
  // and its download manager may fetch the APK without the session.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|\\.well-known/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|apk)$).*)",
  ],
};
