import {beforeEach, describe, expect, it, vi} from "vitest";

const mocks = vi.hoisted(() => ({getNoticeAlertValue: vi.fn()}));

vi.mock("@/app/create/globalConfig", () => mocks);
/* 캐시는 Next 안에서만 동작하므로 함수를 그대로 부르게 한다. */
vi.mock("next/cache", () => ({unstable_cache: (fn: unknown) => fn}));

import {getNotice, isNoticeOpen, noticeAlertSchema, sanitizeNoticeHTML} from "./noticeAlert";
import {toNoticeClosedCookie} from "./noticeCookie";

const NOTICE = {id: "policy", head: "제목", active: true};

const at = (korean: string): number => Date.parse(`${korean}+09:00`);

beforeEach(() => {
	mocks.getNoticeAlertValue.mockReset().mockResolvedValue(NOTICE);
	vi.spyOn(console, "warn")
		.mockReset()
		.mockImplementation(() => {});
});

describe("공지 기간(한국 시간)", () => {
	it.each([
		["날짜 둘 다 없음", {}, "2027-01-05T00:00:00", true],
		["날짜만 적은 시작일 0시 직전", {startDate: "2027-01-02"}, "2027-01-01T23:59:59", false],
		["날짜만 적은 시작일 0시", {startDate: "2027-01-02"}, "2027-01-02T00:00:00", true],
		["날짜만 적은 종료일의 마지막 1초", {endDate: "2027-01-08"}, "2027-01-08T23:59:59.500", true],
		["날짜만 적은 종료일 다음 날 0시", {endDate: "2027-01-08"}, "2027-01-09T00:00:00", false],
		["시각까지 적은 시작 직전", {startDate: "2027-01-02 10:00:00"}, "2027-01-02T09:59:59", false],
		["시각까지 적은 종료 시각", {endDate: "2027-01-08 18:00:00"}, "2027-01-08T18:00:00", true],
		["시각까지 적은 종료 직후", {endDate: "2027-01-08 18:00:00"}, "2027-01-08T18:00:01", false],
		["기간 안이지만 active가 false", {active: false}, "2027-01-05T00:00:00", false],
	])("%s", (_, patch, now, expected) => {
		expect(isNoticeOpen({...NOTICE, ...patch}, at(now))).toBe(expected);
	});
});

describe("NOTICE_ALERT 형식", () => {
	it.each(["2027-02-30", "2027-1-2", "2027-01-02T10:00:00", "2027-01-02 24:00:00", "2027-01-02 10:00", ""])("날짜 '%s' 거절", (date) => {
		expect(noticeAlertSchema.safeParse({...NOTICE, startDate: date}).success).toBe(false);
		expect(noticeAlertSchema.safeParse({...NOTICE, endDate: date}).success).toBe(false);
	});

	it.each([{id: ""}, {head: undefined}, {active: "true"}])("%o 거절", (patch) => {
		expect(noticeAlertSchema.safeParse({...NOTICE, ...patch}).success).toBe(false);
	});
});

describe("HTML 정화", () => {
	/* jsdom을 처음 불러오는 테스트라 기본 제한 5초를 넘긴 적이 있어(6.1초) 30초로 늘렸다. */
	it("허용한 태그와 링크는 남긴다", async () => {
		const head = "1월 9일부터 <strong>처리방침</strong>이 바뀌어요.";
		const body = '<a href="/privacy">처리방침</a><br><a href="https://example.com" target="_blank" rel="noopener">밖</a>';

		await expect(sanitizeNoticeHTML(head, body)).resolves.toEqual({head, body});
	}, 30000);

	it("스크립트, 이벤트 속성, javascript 주소는 지운다", async () => {
		const result = await sanitizeNoticeHTML(
			'<b onclick="alert(1)">제목</b><script>alert(1)</script>',
			'<a href="javascript:alert(1)">링크</a><img src="x" onerror="alert(1)"><iframe src="https://example.com"></iframe>'
		);

		expect(result).toEqual({head: "<b>제목</b>", body: "<a>링크</a>"});
	});
});

describe("보여 줄 공지", () => {
	it("닫지 않은 공지는 보여 준다", async () => {
		await expect(getNotice(undefined)).resolves.toEqual({id: "policy", head: "제목", body: ""});
	});

	it("닫은 공지는 숨기고, id가 다른 새 공지는 보여 준다", async () => {
		await expect(getNotice("policy")).resolves.toBeNull();
		await expect(getNotice("old")).resolves.not.toBeNull();
	});

	it("항목이 없으면 경고 없이 숨긴다", async () => {
		mocks.getNoticeAlertValue.mockResolvedValue(null);

		await expect(getNotice(undefined)).resolves.toBeNull();
		expect(console.warn).not.toHaveBeenCalled();
	});

	it("읽기에 실패하거나 형식이 틀리면 페이지를 죽이지 않고 경고를 남긴다", async () => {
		mocks.getNoticeAlertValue.mockRejectedValueOnce(new Error("network"));
		await expect(getNotice(undefined)).resolves.toBeNull();

		mocks.getNoticeAlertValue.mockResolvedValueOnce({...NOTICE, endDate: "내일"});
		await expect(getNotice(undefined)).resolves.toBeNull();

		expect(console.warn).toHaveBeenCalledTimes(2);
	});
});

it("닫기 쿠키는 3일 동안 유지되고 id의 세미콜론과 한글을 인코딩한다", () => {
	expect(toNoticeClosedCookie("공지;1")).toBe(`notice_closed=${encodeURIComponent("공지;1")}; path=/; max-age=259200; samesite=lax`);
});
