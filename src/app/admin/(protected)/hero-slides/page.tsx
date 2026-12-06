import type { Metadata } from "next";
import { HeroSlidesManager } from "@/components/admin/hero/HeroSlidesManager";
import { requireAdminPage } from "@/lib/auth/require-admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Hero Slides" };

export default async function AdminHeroSlidesPage() {
  await requireAdminPage();
  return <HeroSlidesManager />;
}
