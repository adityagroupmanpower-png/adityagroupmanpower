import { markCandidatePaid } from "@/lib/mark-candidate-paid";

export function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return markCandidatePaid(request, params, "ONLINE");
}
