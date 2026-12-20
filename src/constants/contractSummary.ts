import { toPersianDigits } from '../utils/format'
import { COMMISSION_RATES, MONTHLY_REELS_MAX, MONTHLY_REELS_MIN } from './contract'
import { GLOSSARY, WIKI_CATEGORY_LABELS } from './labels'

/**
 * The `خلاصه تعهدات قرارداد` article of پایگاه دانش, read by the whole team. Its percentages come from the
 * constants the finance math uses. It names no Toman figure: the retainer follows the contract schedule
 * (`تغییر نرخ قرارداد`), which a stored article could not follow, and figures stay inside فروش و مالی.
 * The demo data and a clean start both include it.
 */

export const CONTRACT_SUMMARY_TITLE = WIKI_CATEGORY_LABELS.contract

export const CONTRACT_SUMMARY_BODY = [
  'مرجع سریع تعهدات دو طرف؛ درصدها همان عددهایی است که «فروش و مالی» با آن‌ها حساب می‌کند.',
  '',
  '- حق‌الزحمه ثابت ماهانه: برای هر ماه شمسی، به نرخ جاری قرارداد که در «فروش و مالی» ثبت است؛ هر ماه جداگانه تسویه می‌شود.',
  toPersianDigits(`- پورسانت فروش پرینت غیرفلزی (FDM، رزین و ...): ${COMMISSION_RATES.standard}٪ مبلغ کل سفارش.`),
  toPersianDigits(`- پورسانت فروش پرینت فلز: ${COMMISSION_RATES.metal}٪ مبلغ کل سفارش.`),
  toPersianDigits(
    `- محتوا: ${MONTHLY_REELS_MIN} تا ${MONTHLY_REELS_MAX} ریلز در ماه، به‌علاوه پست‌های بله و تلگرام و استوری‌های اینستاگرام.`,
  ),
  '- فروش شرکتی: پیگیری شرکت‌هایی که جلسه چهارشنبه تایید می‌کند و کپی کارت ارجاع برای هر سفارش، به‌عنوان سند پورسانت.',
  `- پروژه سایت: پروژه‌ای مستقل با محدوده توافق‌شده؛ هر درخواست بیرون از آن با برچسب «${GLOSSARY.outOfContract}» و برآورد هزینه جدا ثبت می‌شود.`,
  '',
  'اطلاعات ورود پیج‌ها، هاست و دامنه نزد کارفرما می‌ماند و هرگز در پنل ثبت نمی‌شود.',
].join('\n')
