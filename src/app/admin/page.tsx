import { ArrowRight, Building2, CalendarClock, ClipboardList, Clock, FileText, History, Plus, Scale, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActivityList } from "@/components/shared/activity-list";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard } from "@/components/shared/stat-card";
import { CategoryChip } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/dal";
import { formatDate, formatDateTime, formatRelative } from "@/lib/datetime";
import { getAdminDashboard } from "@/server/dashboard/queries";
import { ensureDueTendersClosed } from "@/server/tenders/closure";

export const metadata: Metadata = { title: "Dashboard" };

function greeting(now: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", hourCycle: "h23" }).format(now));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default async function AdminDashboardPage() {
  const admin = await requireAdmin();
  await ensureDueTendersClosed();
  const { stats, pendingVendors, recentActivity, upcomingDeadlines, awaitingAward, workOrders } = await getAdminDashboard();
  const now = new Date();

  return (
    <>
      <PageHeader
        title={`${greeting(now)}, ${admin.name.split(" ")[0]}`}
        description="Here is an overview of vendors and tenders for District Central."
        actions={
          <Link href="/admin/tenders/new" className={buttonVariants()}>
            <Plus /> New tender
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total vendors" value={stats.totalVendors} icon={Building2} href="/admin/vendors" hint="All registered businesses" />
        <StatCard
          label="Active vendors"
          value={stats.activeVendors}
          icon={ShieldCheck}
          tone="green"
          href="/admin/vendors?status=APPROVED"
          hint={stats.suspendedVendors ? `${stats.suspendedVendors} suspended` : "Approved and eligible"}
        />
        <StatCard
          label="Pending applications"
          value={stats.pendingVendors}
          icon={Clock}
          tone="amber"
          href="/admin/vendors?status=PENDING"
          hint={stats.pendingVendors ? "Awaiting your review" : "All caught up"}
        />
        <StatCard
          label="Tender records"
          value={stats.publishedTenders}
          valueLabel="open"
          icon={FileText}
          tone="blue"
          href="/admin/tenders"
          hint={`${stats.totalTenders} total · ${stats.closedTenders} awaiting award · ${stats.awardedTenders} awarded`}
        />
      </div>

      <section aria-label="Work orders" className="mt-6 overflow-hidden rounded-xl border bg-card shadow-card">
        <header className="flex items-center justify-between gap-3 border-b px-5 py-3.5 sm:px-6">
          <h2 className="flex items-center gap-2 text-[0.95rem] font-semibold">
            <ClipboardList className="size-4 text-muted-foreground" /> Work orders
          </h2>
          <Link href="/admin/work-orders" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            View all <ArrowRight />
          </Link>
        </header>
        <dl className="grid grid-cols-2 divide-x divide-y sm:grid-cols-4 sm:divide-y-0">
          {[
            { label: "Active", value: workOrders.active, href: "/admin/work-orders?status=IN_PROGRESS" },
            { label: "Awaiting acceptance", value: workOrders.awaitingAcceptance, href: "/admin/work-orders?status=ISSUED" },
            { label: "Completion submitted", value: workOrders.completionSubmitted, href: "/admin/work-orders?status=COMPLETION_SUBMITTED", highlight: workOrders.completionSubmitted > 0 },
            { label: "Completed", value: workOrders.completed, href: "/admin/work-orders?status=COMPLETED" },
          ].map((s) => (
            <Link key={s.label} href={s.href} className="block px-5 py-4 transition-colors hover:bg-muted/40 sm:px-6">
              <dd className={`text-2xl font-semibold tabular ${s.highlight ? "text-info" : ""}`}>{s.value}</dd>
              <dt className="mt-0.5 text-xs text-muted-foreground">{s.label}</dt>
            </Link>
          ))}
        </dl>
      </section>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard
            title="Applications awaiting review"
            description="Oldest applications first."
            flush
            action={
              <Link href="/admin/vendors?status=PENDING" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                View all <ArrowRight />
              </Link>
            }
          >
            {pendingVendors.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="No pending applications" description="New vendor applications will appear here for review." />
            ) : (
              <ul className="divide-y">
                {pendingVendors.map((v) => (
                  <li key={v.id}>
                    <Link href={`/admin/vendors/${v.id}`} className="group flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40 sm:px-6">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{v.businessName}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {v.categories.map((c) => (
                            <CategoryChip key={c.category.name} name={c.category.name} className="h-5 text-[0.7rem]" />
                          ))}
                          <span className="text-xs text-muted-foreground">· {v.city}</span>
                        </div>
                      </div>
                      <span className="hidden text-xs text-muted-foreground sm:block" title={formatDateTime(v.createdAt)}>
                        Applied {formatRelative(v.createdAt, now)}
                      </span>
                      <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {awaitingAward.length > 0 ? (
            <SectionCard title="Ready for evaluation" description="Bidding has closed — compare bids and award." flush>
              <ul className="divide-y">
                {awaitingAward.map((t) => (
                  <li key={t.id}>
                    <Link href={`/admin/tenders/${t.id}/bids`} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40 sm:px-6">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-warning">
                        <Scale className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{t.title}</p>
                        <p className="mt-0.5 font-mono text-xs text-muted-foreground">{t.referenceNumber}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium tabular">
                          {t._count.bids} bid{t._count.bids === 1 ? "" : "s"}
                        </p>
                        <p className="text-xs text-muted-foreground">Closed {t.closedAt ? formatRelative(t.closedAt, now) : ""}</p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </SectionCard>
          ) : null}

          <SectionCard title="Upcoming bid deadlines" description="Published tenders that are still open." flush>
            {upcomingDeadlines.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="No open tenders"
                description="Published tenders with a future deadline will be listed here."
                action={
                  <Link href="/admin/tenders/new" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    <Plus /> Create a tender
                  </Link>
                }
              />
            ) : (
              <ul className="divide-y">
                {upcomingDeadlines.map((t) => (
                  <li key={t.id}>
                    <Link href={`/admin/tenders/${t.id}`} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40 sm:px-6">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{t.title}</p>
                        <p className="mt-0.5 font-mono text-xs text-muted-foreground">{t.referenceNumber}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium tabular">{formatDate(t.bidDeadline)}</p>
                        <p className="text-xs text-muted-foreground">
                          {t.bidDeadline ? formatRelative(t.bidDeadline, now) : ""} · {t._count.bids} bid{t._count.bids === 1 ? "" : "s"}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <SectionCard title="Recent activity" description="Latest actions across the system.">
          {recentActivity.length === 0 ? (
            <EmptyState icon={History} title="No activity yet" description="Approvals, tender changes and other actions will be recorded here." className="py-8" />
          ) : (
            <ActivityList items={recentActivity} />
          )}
        </SectionCard>
      </div>
    </>
  );
}
