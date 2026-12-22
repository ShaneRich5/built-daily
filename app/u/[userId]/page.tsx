import type { Metadata } from "next";
import { PublicProfileView } from "@/components/public-profile-view";
import { getPublicProfileForPreview } from "@/lib/public-profile-admin";
import { publicProfileMetadata } from "@/lib/public-profile-metadata";
import { localDateKeyFromMs } from "@/lib/workout-date";

type PageProps = {
  params: Promise<{ userId: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { userId } = await params;
  const profile = await getPublicProfileForPreview(userId);
  return publicProfileMetadata(profile, localDateKeyFromMs(Date.now()));
}

export default async function PublicProfilePage({ params }: PageProps) {
  const { userId } = await params;
  return <PublicProfileView userId={userId} />;
}
