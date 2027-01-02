import {unstable_cache} from "next/cache";
import {z} from "zod";
import {getNoticeAlertValue} from "@/app/create/globalConfig";
import type {DOMPurify} from "dompurify";

/* 공지는 모든 페이지에 나오므로 매번 읽으면 Global Config의 Hobby 한도(월 5만 번)를 넘을 수 있다.
   300초면 접속자 수와 상관없이 31일에 8,928번 안팎이다. */
const NOTICE_CACHE_MAX_AGE = 300 as const;

/* 정화한 결과는 문구마다 따로 캐시된다. 문구가 그대로면 하루에 한 번만 다시 정화한다. */
const NOTICE_HTML_CACHE_MAX_AGE = 86400 as const;

const ALLOWED_TAGS: string[] = ["a", "b", "strong", "i", "em", "u", "s", "br", "span", "p", "ul", "ol", "li"];
const ALLOWED_ATTR: string[] = ["href", "target", "rel"];

const NOTICE_DATE: RegExp = /^(\d{4}-\d{2}-\d{2})(?: ((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d))?$/;

interface NoticeHTMLData {
	head: string;
	body: string;
}

interface NoticeHTML extends NoticeHTMLData {
	id: string;
}

/** "YYYY-MM-DD" 또는 "YYYY-MM-DD HH:MM:SS"(한국 시간)를 밀리초로 바꾼다. 시각이 없으면 timeIfDateOnly를 쓰고, 형식이 틀리거나 없는 날짜면 null. */
function toTime(value: string, timeIfDateOnly: string): number | null {
	const [, date, time] = NOTICE_DATE.exec(value) ?? [];

	/* Date.parse는 2월 30일을 3월 2일로 넘겨 버리므로 실제로 있는 날짜인지 따로 본다. */
	if (date === undefined || !z.iso.date().safeParse(date).success) {
		return null;
	}

	return Date.parse(`${date}T${time ?? timeIfDateOnly}+09:00`);
}

const noticeDate = z.string().refine((value) => toTime(value, "00:00:00") !== null, "YYYY-MM-DD 또는 YYYY-MM-DD HH:MM:SS 형식이 아님");

/** Global Config의 NOTICE_ALERT에 넣는 값 */
export const noticeAlertSchema = z.object({
	id: z.string().min(1),
	head: z.string().min(1),
	body: z.string().optional(),
	startDate: noticeDate.optional(),
	endDate: noticeDate.optional(),
	active: z.boolean(),
});

export type NoticeAlertType = z.infer<typeof noticeAlertSchema>;

/** 지금 공지를 보여 줄 기간인지. 날짜만 적은 endDate는 그날이 끝날 때까지로 본다. */
export function isNoticeOpen({active, startDate, endDate}: NoticeAlertType, now: number = Date.now()): boolean {
	const start: number | null = startDate === undefined ? null : toTime(startDate, "00:00:00");
	const end: number | null = endDate === undefined ? null : toTime(endDate, "23:59:59.999");

	return active && (start === null || start <= now) && (end === null || now <= end);
}

function sanitizeHTML(purify: DOMPurify, html: string): string {
	return purify.sanitize(html, {ALLOWED_TAGS, ALLOWED_ATTR});
}

/** 허용한 태그와 속성만 남긴다. DOMPurify는 DOM이 있어야 해서 서버에서는 jsdom을 쓴다.
 *  Vercel은 ES 모듈을 require()로 부르는 것을 막아 두는데, jsdom 31은 그 방식을 써서 26.1.0에 고정했다. */
export async function sanitizeNoticeHTML(head: string, body: string): Promise<NoticeHTMLData> {
	/* jsdom은 처음 불러올 때 1초 가까이 걸려서 캐시에 없을 때만 불러온다. */
	const [{default: createDOMPurify}, {JSDOM}] = await Promise.all([import("dompurify"), import("jsdom")]);

	const purify = createDOMPurify(new JSDOM("").window);

	return {
		head: sanitizeHTML(purify, head),
		body: sanitizeHTML(purify, body),
	};
}

/* 읽기에 실패하면 안에서 잡지 않고 던진다. 그래야 실패가 캐시에 저장되지 않는다. */
const cachedNoticeValue = unstable_cache(getNoticeAlertValue, ["notice-alert"], {revalidate: NOTICE_CACHE_MAX_AGE});

const cachedNoticeHTML = unstable_cache(sanitizeNoticeHTML, ["notice-html", ...ALLOWED_TAGS, ...ALLOWED_ATTR], {revalidate: NOTICE_HTML_CACHE_MAX_AGE});

/** 지금 보여 줄 공지. 없거나, 기간이 아니거나, 사용자가 닫은 공지면 null. 공지 때문에 페이지가 죽으면 안 되므로 오류도 null로 처리한다. */
export async function getNotice(closedId: string | undefined): Promise<NoticeHTML | null> {
	try {
		const value = await cachedNoticeValue();

		if (value === null) {
			return null;
		}

		const notice: NoticeAlertType = noticeAlertSchema.parse(value);

		if (!isNoticeOpen(notice) || notice.id === closedId) {
			return null;
		}

		const noticeHTML = await cachedNoticeHTML(notice.head, notice.body ?? "");

		return {
			id: notice.id,
			...noticeHTML,
		};
	} catch (err) {
		console.warn("[noticeAlert] NOTICE_ALERT를 읽지 못했거나 형식이 잘못됨 - 공지를 띄우지 않습니다.", err);

		return null;
	}
}
