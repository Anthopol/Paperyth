import type { Metadata } from "next";
import { ReviewWorkspace } from "@/features/quiz/review-workspace";

export const metadata: Metadata = { title: "Review" };

export default function ReviewPage() {
  return <ReviewWorkspace />;
}
