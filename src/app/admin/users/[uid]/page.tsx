import { UserDetail } from "@/features/admin/user-detail";

export const metadata = { title: "User" };

export default async function Page({ params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  return <UserDetail uid={uid} />;
}
