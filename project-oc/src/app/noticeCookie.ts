/* 브라우저(닫기 버튼)와 서버(공지 출력)가 같이 쓴다. */

/** 마지막으로 닫은 공지의 id를 담는 쿠키 */
export const NOTICE_CLOSED_COOKIE = "notice_closed" as const;

const NOTICE_CLOSED_MAX_AGE: number = 60 * 60 * 24 * 3;

/** 공지를 3일 동안 숨기는 쿠키 문자열. id에는 한글이나 세미콜론이 올 수 있어 인코딩하고, 서버의 cookies()가 되돌린다. */
export function toNoticeClosedCookie(id: string): string {
	return `${NOTICE_CLOSED_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=${NOTICE_CLOSED_MAX_AGE}; samesite=lax`;
}
