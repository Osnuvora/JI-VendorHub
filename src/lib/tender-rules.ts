/**
 * Requirements a draft must meet before publication. Pure function so the
 * tender detail page can show the same checklist the server enforces.
 */
export type PublishCheckInput = {
  requiredDeliveryDate: Date | null;
  publicationDate: Date | null;
  bidDeadline: Date | null;
};

export function getPublishIssues(t: PublishCheckInput, now: Date = new Date()): string[] {
  const issues: string[] = [];
  const publication = t.publicationDate ?? now;

  if (!t.bidDeadline) {
    issues.push("Set a bid submission deadline.");
  } else {
    if (t.bidDeadline <= now) issues.push("The bid submission deadline must be in the future.");
    if (t.bidDeadline <= publication) issues.push("The bid deadline must be after the publication date.");
  }
  if (!t.requiredDeliveryDate) {
    issues.push("Set a required delivery date.");
  } else if (t.bidDeadline) {
    const deadlineDay = new Date(t.bidDeadline.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (t.requiredDeliveryDate.toISOString().slice(0, 10) < deadlineDay) {
      issues.push("The delivery date cannot be before the bid deadline.");
    }
  }
  return issues;
}
