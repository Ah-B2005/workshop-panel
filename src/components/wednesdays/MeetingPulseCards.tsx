import { ArrowUpLeft, Clapperboard, LifeBuoy, TrendingUp, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import {
  GLOSSARY,
  REELS_STAGE_LABELS,
  SITE_SUPPORT_TITLE,
  SITE_TICKET_PRIORITY_LABELS,
  SITE_TICKET_STAGE_LABELS,
} from '../../constants/labels'
import { B2B_FOLLOW_UP_OWNER, getUserName } from '../../constants/team'
import { useApp } from '../../context/useApp'
import type { AppRoute } from '../../types'
import { formatToman, toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import type { ContentPulse, MeetingPulse, SalesPulse, WebsitePulse } from '../../utils/meetingPulse'
import type { SiteSupportSummary } from '../../utils/siteSupport'
import { MeterBar } from '../KpiCard'
import { StatusPill, type PillTone } from '../StatusPill'
import { buttonClass, CARD } from '../ui'

/**
 * Sections 2 to 4 of the meeting: the live state of sales, content and پشتیبانی سایت, read out each week. The
 * site card exists only for the members who see that module (`pulse.website` is `null` otherwise).
 */
export function MeetingPulseCards({ pulse }: { pulse: MeetingPulse }) {
  return (
    <div className={`grid grid-cols-1 gap-4 ${pulse.website ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
      <SalesCard sales={pulse.sales} />
      <ContentCard content={pulse.content} />
      {pulse.website && <WebsiteCard website={pulse.website} />}
    </div>
  )
}

function PulseCard({
  icon: Icon,
  title,
  route,
  linkLabel,
  children,
}: {
  icon: LucideIcon
  title: string
  route: AppRoute
  linkLabel: string
  children: ReactNode
}) {
  const { navigate } = useApp()
  return (
    <section aria-label={title} className={`${CARD} flex flex-col p-4`}>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <span className="flex size-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 ring-inset">
          <Icon aria-hidden className="size-4" />
        </span>
        {title}
      </h3>
      <div className="mt-3 flex-1">{children}</div>
      <button
        type="button"
        onClick={() => navigate(route)}
        className={`${buttonClass('secondary', 'sm')} mt-4 self-start`}
      >
        {linkLabel}
        <ArrowUpLeft aria-hidden className="size-3.5" />
      </button>
    </section>
  )
}

/** One figure per line, with an optional warning tone once it needs attention. */
function PulseRow({ label, value, tone }: { label: string; value: ReactNode; tone?: PillTone }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <dt className="text-slate-600">{label}</dt>
      <dd className="font-semibold text-slate-900 tabular-nums">
        {tone ? <StatusPill tone={tone}>{value}</StatusPill> : value}
      </dd>
    </div>
  )
}

function SalesCard({ sales }: { sales: SalesPulse }) {
  return (
    <PulseCard
      icon={TrendingUp}
      title={`نبض فروش ${getUserName(B2B_FOLLOW_UP_OWNER)}`}
      route="sales"
      linkLabel="رفتن به فروش و مالی"
    >
      <p className="flex items-baseline gap-1.5">
        <span className="text-2xl font-bold text-slate-900 tabular-nums">{toPersianDigits(sales.activeTotal)}</span>
        <span className="text-sm text-slate-500">سرنخ فعال در پیگیری</span>
      </p>
      <p className="mt-0.5 text-xs text-slate-500">
        {toPersianDigits(`${sales.activeB2B} شرکتی و ${sales.activeB2C} مشتری از پیج و سایت`)}
      </p>
      <dl className="mt-3 divide-y divide-slate-100">
        <PulseRow
          label="پیگیری‌های عقب‌افتاده"
          value={toPersianDigits(sales.overdueFollowUps)}
          tone={sales.overdueFollowUps > 0 ? 'rose' : undefined}
        />
        <PulseRow
          label="یادآوری‌های سفارش مجدد"
          value={toPersianDigits(sales.dueReorders)}
          tone={sales.dueReorders > 0 ? 'amber' : undefined}
        />
        {sales.finance && (
          <>
            <PulseRow label="سفارش قطعی این ماه" value={toPersianDigits(sales.finance.monthOrders)} />
            <PulseRow label="پورسانت تیم این ماه" value={formatToman(sales.finance.monthCommission)} />
          </>
        )}
      </dl>
    </PulseCard>
  )
}

function ContentCard({ content }: { content: ContentPulse }) {
  const { published, inProgress, quotaMin: min, quotaMax: max } = content
  return (
    <PulseCard icon={Clapperboard} title="نبض تولید محتوا" route="content" linkLabel="رفتن به مرکز محتوا">
      <p className="flex items-baseline gap-1.5">
        <span className="text-2xl font-bold text-slate-900 tabular-nums">{toPersianDigits(published)}</span>
        <span className="text-sm text-slate-500">{toPersianDigits(`ریلز منتشر شده، از ${min} تا ${max}`)}</span>
      </p>
      <div className="mt-2.5">
        <MeterBar
          max={max}
          markerAt={min}
          label={toPersianDigits(`${published} منتشر شده و ${inProgress} در جریان، از سهمیه ${min} تا ${max}`)}
          segments={[
            { value: published, className: 'bg-indigo-600' },
            { value: inProgress, className: 'bg-indigo-300' },
          ]}
        />
        <div aria-hidden className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-indigo-600" />
            {toPersianDigits(`منتشر شده ${published}`)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-indigo-300" />
            {toPersianDigits(`در جریان ${inProgress}`)}
          </span>
        </div>
      </div>
      <dl className="mt-3 divide-y divide-slate-100">
        <PulseRow
          label={`در انتظار ${GLOSSARY.teamReview}`}
          value={toPersianDigits(content.inReview)}
          tone={content.inReview > 0 ? 'amber' : undefined}
        />
        <PulseRow
          label={REELS_STAGE_LABELS.needs_revision}
          value={toPersianDigits(content.needsRevision)}
          tone={content.needsRevision > 0 ? 'rose' : undefined}
        />
        <PulseRow
          label="آفیش بعدی کارگاه"
          value={content.nextShootDate ? formatJalali(content.nextShootDate, 'long') : 'تاریخ آفیش ثبت نشده'}
        />
        <PulseRow label="سناریو آماده آفیش" value={toPersianDigits(content.readyScripts)} />
      </dl>
    </PulseCard>
  )
}

function WebsiteCard({ website }: { website: WebsitePulse }) {
  return (
    <PulseCard
      icon={LifeBuoy}
      title={`نبض ${SITE_SUPPORT_TITLE}`}
      route="website"
      linkLabel={`رفتن به ${SITE_SUPPORT_TITLE}`}
    >
      {website.state === 'none' && <p className="text-sm text-slate-500">هنوز درخواستی ثبت نشده است.</p>}
      {website.state === 'active' && <ActiveSiteSupport summary={website.summary} />}
    </PulseCard>
  )
}

function ActiveSiteSupport({ summary }: { summary: SiteSupportSummary }) {
  const open = summary.requested + summary.inProgress
  return (
    <>
      <p className="flex items-baseline gap-1.5">
        <span className="text-2xl font-bold text-slate-900 tabular-nums">{toPersianDigits(open)}</span>
        <span className="text-sm text-slate-500">درخواست باز در دست تیم</span>
      </p>
      <p className="mt-0.5 text-xs text-slate-500">
        {toPersianDigits(
          `${summary.requested} ${SITE_TICKET_STAGE_LABELS.requested} و ${summary.inProgress} ${SITE_TICKET_STAGE_LABELS.in_progress}`,
        )}
      </p>
      <dl className="mt-3 divide-y divide-slate-100">
        <PulseRow
          label="عقب‌افتاده"
          value={toPersianDigits(summary.overdue)}
          tone={summary.overdue > 0 ? 'rose' : undefined}
        />
        <PulseRow
          label={SITE_TICKET_PRIORITY_LABELS.urgent}
          value={toPersianDigits(summary.urgent)}
          tone={summary.urgent > 0 ? 'amber' : undefined}
        />
        <PulseRow
          label={`در ${SITE_TICKET_STAGE_LABELS.client_review}`}
          value={toPersianDigits(`${summary.awaitingClient} (${summary.sentToClient} ارسال‌شده)`)}
        />
        <PulseRow
          label="انجام‌شده این ماه"
          value={toPersianDigits(summary.doneThisMonth)}
          tone={summary.doneThisMonth > 0 ? 'emerald' : undefined}
        />
      </dl>
    </>
  )
}
