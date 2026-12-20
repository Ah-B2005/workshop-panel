/**
 * The one narrow exception to the all-Persian UI (CLAUDE.md, Batch 2): the metric names of `آنالیز ماهانه`,
 * written as the platforms' own insight screens show them, so figures are copied across without guessing at a
 * translation. Each is rendered as an isolated left-to-right run (`<bdi dir="ltr">`) so it never reorders the
 * Persian around it. Every other text on the tab, and the copied client report, stays Persian.
 */
export const ANALYTICS_METRIC_LABELS = {
  totalViews: 'Total Views',
  totalReach: 'Total Reach',
  totalEngagement: 'Total Engagement',
  netGrowth: 'Net Growth',
  views: 'Views',
  reach: 'Reach',
  engagement: 'Engagement',
  /** Instagram's audience. */
  followers: 'Followers',
  /** A Telegram or Bale channel's audience. */
  members: 'Members',
  dmsAndOrders: 'DMs & Orders',
  topContent: 'Top Content',
  keyInsight: 'Key Insight',
} as const

export type AnalyticsMetricLabel = (typeof ANALYTICS_METRIC_LABELS)[keyof typeof ANALYTICS_METRIC_LABELS]
