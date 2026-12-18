import { AuditLog } from "@/features/admin/audit";

export const metadata = { title: "Audit log" };

export default function Page() {
  return <AuditLog />;
}
