import {afterAll, afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import db from "@/prisma/client";
import {NORMAL_PROVIDER} from "@/auth/provider";
import {getKstToday} from "@/app/create/validator";
import {requestPasswordReset} from "@/app/resetpw/action";
import {requestEmailChange} from "@/app/setting/setAccountInfo";
import {claimMail, MAIL_DAILY_LIMIT, MAIL_LIMIT_MESSAGE, refundMail} from "./mailLimit";

/* 상한은 updateMany의 where와 바뀐 행 수로 판단하므로 실제 DB로 확인한다.
   메일은 실제로 보내지 않고 sendMail이 불린 횟수만 본다.
   시각은 aiDraftUsage.db.test.ts와 같은 이유로 Date만 가짜로 바꾼다. */
const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	sendMail: vi.fn(async (): Promise<void> => {}),
}));

/* server-only는 Next가 번들할 때만 있는 모듈이라 Vitest에서는 찾지 못한다. */
vi.mock("server-only", () => ({}));

vi.mock("@/auth/auth", async () => ({
	auth: mocks.auth,
	NORMAL_PROVIDER: (await import("@/auth/provider")).NORMAL_PROVIDER,
}));

vi.mock("@/mail/mailer", () => ({sendMail: mocks.sendMail}));

vi.mock("@/mail/template", () => ({renderMailTemplate: vi.fn(async (): Promise<string> => "<p>test</p>")}));

/* 2026-12-22 정오(KST) */
const NOON_KST: Date = new Date("2026-12-22T03:00:00.000Z");
const BEFORE_MIDNIGHT_KST: Date = new Date("2026-12-22T14:59:50.000Z");
const AFTER_MIDNIGHT_KST: Date = new Date("2026-12-22T15:00:10.000Z");

const USER_NAME: string = "maillimituser";
const EMAIL: string = "mail-limit@example.com";
const NEW_EMAIL: string = "mail-limit-new@example.com";

let userId: string;

beforeEach(async () => {
	vi.useFakeTimers({toFake: ["Date"]});
	vi.setSystemTime(NOON_KST);

	const user = await db.user.create({
		data: {
			username: USER_NAME,
			email: EMAIL,
			accounts: {create: {type: "credentials", provider: NORMAL_PROVIDER, providerAccountId: USER_NAME}},
		},
	});

	userId = user.id;

	mocks.auth.mockResolvedValue(null);
	mocks.sendMail.mockResolvedValue(undefined);
});

afterEach(async () => {
	await db.verificationToken.deleteMany({where: {identifier: userId}});
	await db.account.deleteMany({where: {userId}});
	await db.user.delete({where: {id: userId}});

	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

afterAll(async () => {
	await db.$disconnect();
});

async function setCount(mailSentCount: number): Promise<void> {
	await db.user.update({where: {id: userId}, data: {mailSentOn: getKstToday(), mailSentCount}});
}

async function readCount(): Promise<number> {
	return (await db.user.findUniqueOrThrow({where: {id: userId}, select: {mailSentCount: true}})).mailSentCount;
}

describe("하루 상한", () => {
	it("상한의 두 배만큼 동시에 요청해도 상한만큼만 통과한다", async () => {
		const results = await Promise.all(Array.from({length: MAIL_DAILY_LIMIT * 2}, () => claimMail(userId)));

		expect(results.filter((result) => result !== null)).toHaveLength(MAIL_DAILY_LIMIT);
		await expect(readCount()).resolves.toBe(MAIL_DAILY_LIMIT);
	});

	it("한국 시간으로 자정이 지나면 0부터 다시 센다", async () => {
		vi.setSystemTime(BEFORE_MIDNIGHT_KST);
		await setCount(MAIL_DAILY_LIMIT);
		await expect(claimMail(userId)).resolves.toBeNull();

		vi.setSystemTime(AFTER_MIDNIGHT_KST);
		await expect(claimMail(userId)).resolves.toEqual(getKstToday());
		await expect(readCount()).resolves.toBe(1);
	});

	it("자정 전에 센 횟수를 자정 뒤에 돌려줘도 새 날짜의 횟수는 줄지 않는다", async () => {
		vi.setSystemTime(BEFORE_MIDNIGHT_KST);
		const claimedOn = await claimMail(userId);

		if (claimedOn === null) {
			throw new Error("첫 요청이 거절됐다");
		}

		vi.setSystemTime(AFTER_MIDNIGHT_KST);
		await claimMail(userId);
		await refundMail(userId, claimedOn);

		await expect(readCount()).resolves.toBe(1);
	});
});

describe.each([
	{
		label: "비밀번호 재설정",
		request: () => requestPasswordReset({email: EMAIL, userName: USER_NAME}),
	},
	{
		label: "이메일 변경",
		request: () => {
			mocks.auth.mockResolvedValue({user: {id: userId}});

			return requestEmailChange({email: NEW_EMAIL});
		},
	},
])("$label 요청", ({request}) => {
	it("메일을 보내면 횟수가 1 늘어난다", async () => {
		await expect(request()).resolves.toMatchObject({success: true});

		expect(mocks.sendMail).toHaveBeenCalledOnce();
		await expect(readCount()).resolves.toBe(1);
	});

	it("상한에 닿으면 메일을 보내지 않고 전용 메시지를 돌려준다", async () => {
		await setCount(MAIL_DAILY_LIMIT);

		await expect(request()).resolves.toMatchObject({success: false, message: MAIL_LIMIT_MESSAGE});

		expect(mocks.sendMail).not.toHaveBeenCalled();
		await expect(db.verificationToken.count({where: {identifier: userId}})).resolves.toBe(0);
	});

	it("보낸 지 5분이 안 됐으면 거절하고, 5분이 지나면 링크가 살아 있어도 새 링크를 보낸다", async () => {
		await request();
		const first = await db.verificationToken.findFirstOrThrow({where: {identifier: userId}});
		expect(first.expires).toEqual(new Date(NOON_KST.getTime() + 15 * 60 * 1000));

		vi.setSystemTime(new Date(NOON_KST.getTime() + 4 * 60 * 1000));
		await expect(request()).resolves.toMatchObject({success: false, message: expect.stringContaining("1분 0초 뒤에")});
		expect(mocks.sendMail).toHaveBeenCalledOnce();

		vi.setSystemTime(new Date(NOON_KST.getTime() + 5 * 60 * 1000));
		await expect(request()).resolves.toMatchObject({success: true});
		expect(mocks.sendMail).toHaveBeenCalledTimes(2);

		const second = await db.verificationToken.findFirstOrThrow({where: {identifier: userId}});
		expect(second.token).not.toBe(first.token);
	});

	it("발송에 실패하면 횟수에 포함하지 않는다", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		mocks.sendMail.mockRejectedValue(new Error("SMTP 오류"));

		await expect(request()).resolves.toMatchObject({success: false});

		expect(mocks.sendMail).toHaveBeenCalledOnce();
		await expect(readCount()).resolves.toBe(0);
	});
});

it("비밀번호 재설정과 이메일 변경은 횟수를 합쳐서 센다", async () => {
	await setCount(MAIL_DAILY_LIMIT - 1);

	await expect(requestPasswordReset({email: EMAIL, userName: USER_NAME})).resolves.toMatchObject({success: true});

	mocks.auth.mockResolvedValue({user: {id: userId}});
	await expect(requestEmailChange({email: NEW_EMAIL})).resolves.toMatchObject({success: false, message: MAIL_LIMIT_MESSAGE});

	expect(mocks.sendMail).toHaveBeenCalledOnce();
});
