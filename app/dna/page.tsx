import { redirect } from "next/navigation";

export default function DNAPage() {
  redirect("/analytics?tab=dna");
}
